#!/usr/bin/env node
import { Command } from 'commander';
import { analyzeGitHistory } from './gitAnalyzer';
import express, { Response } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { exec, execFile, execSync } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const HASH_REGEX = /^[a-f0-9]{4,40}$/i;
const SLUG_SEGMENT_REGEX = /^[a-zA-Z0-9_.-]+$/;

function isValidHash(hash: unknown): hash is string {
  return typeof hash === 'string' && HASH_REGEX.test(hash.trim());
}

function sanitizeRepoFilePath(rawPath: unknown): string | null {
  if (typeof rawPath !== 'string') return null;
  const normalized = rawPath.replace(/\\/g, '/').trim();
  if (!normalized || normalized.includes('\0') || normalized.startsWith('-')) {
    return null;
  }
  return normalized;
}

function parseGithubSlug(rawInput: string): string | null {
  const trimmed = rawInput.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!trimmed) return null;

  let pathPart = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname.toLowerCase() !== 'github.com') return null;
      pathPart = parsed.pathname.replace(/^\/+/, '');
    } catch {
      return null;
    }
  } else if (trimmed.startsWith('github.com/')) {
    pathPart = trimmed.slice('github.com/'.length);
  }

  const segments = pathPart.split('/').filter(Boolean);
  if (segments.length < 2) return null;

  const [owner, repo] = segments;
  if (
    !owner ||
    !repo ||
    owner === '.' ||
    owner === '..' ||
    repo === '.' ||
    repo === '..' ||
    !SLUG_SEGMENT_REGEX.test(owner) ||
    !SLUG_SEGMENT_REGEX.test(repo)
  ) {
    return null;
  }

  return `${owner}/${repo}`;
}

const program = new Command();

program
  .name('reporewind')
  .description('3D Git History Visualizer CLI')
  .version('1.0.0');

program
  .command('analyze')
  .description('Analyze a local git repository and launch the visualizer')
  .argument('[path]', 'Path to the git repository', '.')
  .option('-p, --port <number>', 'Port for the local web server', '3000')
  .action(async (repoPath, options) => {
    let currentRepoPath = path.resolve(repoPath);

    console.log('Starting visualizer...');

    const app = express();
    app.use(
      cors({
        origin: (origin, callback) => {
          if (!origin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
            callback(null, true);
          } else {
            callback(new Error('Blocked by CORS policy'));
          }
        },
      })
    );
    app.use(express.json({ limit: '2mb' }));

    // Serve UI build if it exists
    const uiPath = path.join(__dirname, '../ui/dist');
    if (!fs.existsSync(uiPath)) {
      console.log('Building UI for the first time... This might take a minute.');
      const uiRoot = path.join(__dirname, '../ui');
      const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      execSync(`${npmCmd} install`, { cwd: uiRoot, stdio: 'inherit' });
      execSync(`${npmCmd} run build`, { cwd: uiRoot, stdio: 'inherit' });
    }
    app.use(express.static(uiPath));

    const sseClients = new Set<Response>();
    let currentWatcher: fs.FSWatcher | null = null;
    let watchDebounceTimer: NodeJS.Timeout | null = null;

    const notifyWatchers = () => {
      if (watchDebounceTimer) clearTimeout(watchDebounceTimer);
      watchDebounceTimer = setTimeout(() => {
        for (const client of sseClients) {
          client.write('data: update\n\n');
        }
      }, 200);
    };

    const setupWatcher = (targetPath: string) => {
      if (currentWatcher) {
        currentWatcher.close();
        currentWatcher = null;
      }
      if (sseClients.size === 0) return;

      const logsHeadPath = path.join(targetPath, '.git', 'logs', 'HEAD');
      const headPath = path.join(targetPath, '.git', 'HEAD');
      const watchTarget = fs.existsSync(logsHeadPath) ? logsHeadPath : fs.existsSync(headPath) ? headPath : null;

      if (watchTarget) {
        currentWatcher = fs.watch(watchTarget, (eventType) => {
          if (eventType === 'change' || eventType === 'rename') {
            notifyWatchers();
          }
        });
      }
    };

    app.get('/api/browse', (_req, res) => {
      const script = `Add-Type -AssemblyName System.Windows.Forms
$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$dialog.Description = 'Select Git Repository'
$dialog.ShowNewFolderButton = $true

$form = New-Object System.Windows.Forms.Form
$form.TopMost = $true
$form.ShowInTaskbar = $false
$form.WindowState = 'Minimized'
$form.Show()
$form.Activate()
$form.TopMost = $true

if ($dialog.ShowDialog($form) -eq 'OK') {
    Write-Output $dialog.SelectedPath
}
$form.Dispose()`;
      const scriptPath = path.join(os.tmpdir(), 'reporewind-browse.ps1');
      fs.writeFileSync(scriptPath, script);

      execFile(
        'powershell',
        ['-Sta', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        { windowsHide: true },
        (error, stdout) => {
          if (error) {
            return res.status(500).json({ error: 'Failed to open directory picker' });
          }
          res.json({ path: stdout.trim() });
        }
      );
    });

    app.post('/api/analyze', async (req, res) => {
      const newPath = req.body?.path;
      if (typeof newPath !== 'string' || !newPath.trim()) {
        return res.status(400).json({ error: 'Missing path' });
      }
      try {
        currentRepoPath = path.resolve(newPath);
        const history = await analyzeGitHistory(currentRepoPath);
        setupWatcher(currentRepoPath);
        res.json(history);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to analyze repository';
        res.status(500).json({ error: message });
      }
    });

    app.post('/api/analyze-github', async (req, res) => {
      const rawUrl = req.body?.url;
      if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
        return res.status(400).json({ error: 'Missing URL' });
      }

      const repoSlug = parseGithubSlug(rawUrl);
      if (!repoSlug) {
        return res.status(400).json({ error: 'Invalid GitHub repository URL or owner/repo slug' });
      }

      try {
        const cacheRoot = path.resolve(os.tmpdir(), 'reporewind-cache');
        const cacheDir = path.resolve(cacheRoot, repoSlug);
        if (!cacheDir.startsWith(cacheRoot + path.sep)) {
          return res.status(400).json({ error: 'Invalid repository path' });
        }

        const cloneUrl = `https://github.com/${repoSlug}.git`;

        if (!fs.existsSync(cacheDir) || !fs.existsSync(path.join(cacheDir, '.git'))) {
          if (fs.existsSync(cacheDir)) {
            fs.rmSync(cacheDir, { recursive: true, force: true });
          }
          fs.mkdirSync(path.dirname(cacheDir), { recursive: true });
          await execFileAsync('git', ['clone', '--depth', '2000', cloneUrl, cacheDir], { windowsHide: true });
        } else {
          // Refresh existing cache so returning to a repo doesn't show stale history
          try {
            await execFileAsync('git', ['-C', cacheDir, 'fetch', '--depth', '2000', 'origin'], { windowsHide: true });
            await execFileAsync('git', ['-C', cacheDir, 'reset', '--hard', 'FETCH_HEAD'], { windowsHide: true });
          } catch {
            // Keep cached copy if offline or fetch temporarily fails
          }
        }

        currentRepoPath = cacheDir;
        const history = await analyzeGitHistory(currentRepoPath);
        setupWatcher(currentRepoPath);
        res.json(history);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to clone or analyze repository';
        res.status(500).json({ error: message });
      }
    });

    app.get('/api/history', async (_req, res) => {
      try {
        const updatedHistory = await analyzeGitHistory(currentRepoPath);
        res.json(updatedHistory);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to analyze repository';
        res.status(500).json({ error: message });
      }
    });

    app.get('/api/file', async (req, res) => {
      const hash = typeof req.query.hash === 'string' ? req.query.hash.trim() : '';
      const filePath = sanitizeRepoFilePath(req.query.path);
      if (!isValidHash(hash) || !filePath) {
        return res.status(400).json({ error: 'Invalid commit hash or file path.' });
      }
      try {
        // use buffer encoding to catch binary blobs cleanly before converting to utf8
        const { stdout } = await execFileAsync(
          'git',
          ['-C', currentRepoPath, 'show', `${hash}:${filePath}`],
          { encoding: 'buffer', maxBuffer: 20 * 1024 * 1024, windowsHide: true }
        );
        if (stdout.includes(0)) {
          return res.json({ content: '', isBinary: true, error: 'Binary file cannot be previewed as text.' });
        }
        res.json({ content: stdout.toString('utf8'), isBinary: false });
      } catch {
        res.status(404).json({ error: 'Failed to retrieve file content (might not exist in this commit).' });
      }
    });

    app.get('/api/diff', async (req, res) => {
      const hash = typeof req.query.hash === 'string' ? req.query.hash.trim() : '';
      const filePath = sanitizeRepoFilePath(req.query.path);
      if (!isValidHash(hash) || !filePath) {
        return res.status(400).json({ error: 'Invalid commit hash or file path.' });
      }
      try {
        const { stdout } = await execFileAsync(
          'git',
          ['-c', 'core.quotePath=false', '-C', currentRepoPath, 'show', hash, '--', filePath],
          { encoding: 'buffer', maxBuffer: 20 * 1024 * 1024, windowsHide: true }
        );
        if (stdout.includes(0)) {
          return res.json({ content: '', isDiff: true, isBinary: true, error: 'Binary file diff cannot be previewed as text.' });
        }
        res.json({ content: stdout.toString('utf8'), isDiff: true, isBinary: false });
      } catch {
        res.status(404).json({ error: 'Failed to retrieve file diff (might not exist in this commit).' });
      }
    });

    app.post('/api/checkout', async (req, res) => {
      const hash = typeof req.body?.hash === 'string' ? req.body.hash.trim() : '';
      if (!isValidHash(hash)) {
        return res.status(400).json({ error: 'Invalid commit hash.' });
      }
      try {
        await execFileAsync('git', ['-C', currentRepoPath, 'checkout', hash], { windowsHide: true });
        res.json({ success: true, message: `Checked out ${hash}` });
      } catch {
        res.status(500).json({ error: 'Failed to checkout commit. Make sure your working tree is clean.' });
      }
    });

    app.post('/api/log', (req, res) => {
      const message = req.body?.message;
      if (typeof message === 'string' && message.length > 0) {
        const logFile = path.join(os.tmpdir(), 'reporewind-client.log');
        fs.appendFileSync(logFile, message.slice(0, 10000) + '\n\n');
      }
      res.json({ success: true });
    });

    app.get('/api/watch', (req, res) => {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.write(': connected\n\n');

      sseClients.add(res);
      if (!currentWatcher) {
        setupWatcher(currentRepoPath);
      }

      req.on('close', () => {
        sseClients.delete(res);
        if (sseClients.size === 0 && currentWatcher) {
          currentWatcher.close();
          currentWatcher = null;
        }
      });
    });

    app.listen(options.port, () => {
      const url = `http://localhost:${options.port}`;
      console.log(`RepoRewind visualizer is running on ${url}`);

      const startCmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open';
      exec(`${startCmd} "${url}"`).on('error', () => {
        // silently fail if we can't open browser
      });
    });
  });

program.parse();
