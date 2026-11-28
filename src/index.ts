#!/usr/bin/env node
import { Command } from 'commander';
import { analyzeGitHistory } from './gitAnalyzer';
import express, { Response } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { execFile, execFileSync } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const HASH_REGEX = /^[a-f0-9]{4,40}$/i;
const SLUG_SEGMENT_REGEX = /^[a-zA-Z0-9_.-]+$/;

const IMAGE_MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.bmp': 'image/bmp',
};

function getImageMimeType(filePath: string): string | null {
  const ext = path.extname(filePath).toLowerCase();
  return IMAGE_MIME_MAP[ext] || null;
}

export interface CheckoutState {
  available: boolean;
  isDetached: boolean;
  currentBranch: string | null;
  currentHash: string | null;
  originalRef: string | null;
  originalIsBranch: boolean;
  isDirty: boolean;
}

interface CliOptions {
  port?: string;
  open?: boolean;
}

interface BrowseResult {
  path: string;
  canceled?: boolean;
  unsupported?: boolean;
  error?: string;
}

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

function ensureUiBundle(): string {
  const uiPath = path.resolve(__dirname, '../ui/dist');
  const uiIndexPath = path.join(uiPath, 'index.html');

  if (fs.existsSync(uiIndexPath)) {
    return uiPath;
  }

  // Never run npm install inside node_modules when distributed via npm/npx
  const isInsideNodeModules = __dirname.split(path.sep).includes('node_modules');
  const uiRoot = path.resolve(__dirname, '../ui');

  if (!isInsideNodeModules && fs.existsSync(path.join(uiRoot, 'package.json'))) {
    console.log('UI bundle not found. Building UI for local development...');
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const execOpts = {
      cwd: uiRoot,
      stdio: 'inherit' as const,
      shell: process.platform === 'win32',
    };

    if (!fs.existsSync(path.join(uiRoot, 'node_modules'))) {
      execFileSync(npmCmd, ['install'], execOpts);
    }
    execFileSync(npmCmd, ['run', 'build'], execOpts);
  }

  if (!fs.existsSync(uiIndexPath)) {
    console.error(
      'Error: RepoRewind UI bundle (ui/dist) is missing. Run "npm run build" in a local checkout or reinstall the package.'
    );
    process.exit(1);
  }

  return uiPath;
}

async function pickDirectoryNative(): Promise<BrowseResult> {
  if (process.platform === 'win32') {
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
    const scriptPath = path.join(os.tmpdir(), `reporewind-browse-${process.pid}.ps1`);
    fs.writeFileSync(scriptPath, script, 'utf8');

    try {
      const { stdout } = await execFileAsync(
        'powershell',
        ['-Sta', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        { windowsHide: true }
      );
      const selected = stdout.trim();
      return selected ? { path: selected } : { path: '', canceled: true };
    } catch {
      return { path: '', error: 'Failed to open Windows folder picker.' };
    } finally {
      try {
        fs.unlinkSync(scriptPath);
      } catch {
        // Ignore temp file cleanup errors
      }
    }
  }

  if (process.platform === 'darwin') {
    try {
      const { stdout } = await execFileAsync('osascript', [
        '-e',
        'POSIX path of (choose folder with prompt "Select Git Repository")',
      ]);
      const selected = stdout.trim().replace(/\/+$/, '') || '/';
      return { path: selected };
    } catch (err: unknown) {
      const execErr = err as { stderr?: string; code?: number };
      const stderr = String(execErr?.stderr || '');
      if (stderr.includes('User canceled') || stderr.includes('-128')) {
        return { path: '', canceled: true };
      }
      return { path: '', error: 'Failed to open macOS folder picker.' };
    }
  }

  // Linux / BSD: try zenity first, then kdialog
  try {
    const { stdout } = await execFileAsync('zenity', [
      '--file-selection',
      '--directory',
      '--title=Select Git Repository',
    ]);
    const selected = stdout.trim();
    return selected ? { path: selected } : { path: '', canceled: true };
  } catch (err: unknown) {
    const execErr = err as { code?: number | string; stderr?: string };
    const stderr = String(execErr?.stderr || '');
    const isDisplayErr = /cannot open display|no display|unable to open display/i.test(stderr);
    if (!isDisplayErr && (execErr?.code === 1 || execErr?.code === 5)) {
      return { path: '', canceled: true };
    }
  }

  try {
    const { stdout } = await execFileAsync('kdialog', [
      '--getexistingdirectory',
      '.',
      '--title',
      'Select Git Repository',
    ]);
    const selected = stdout.trim();
    return selected ? { path: selected } : { path: '', canceled: true };
  } catch (err: unknown) {
    const execErr = err as { code?: number | string; stderr?: string };
    const stderr = String(execErr?.stderr || '');
    const isDisplayErr = /cannot connect to X server|cannot open display|no display/i.test(stderr);
    if (!isDisplayErr && execErr?.code === 1) {
      return { path: '', canceled: true };
    }
  }

  return {
    path: '',
    unsupported: true,
    error: 'Native folder picker unavailable (install zenity or kdialog, or enter the path manually).',
  };
}

async function listenWithPortFallback(
  app: express.Express,
  requestedPort: number,
  maxAttempts = 20
): Promise<number> {
  let port =
    Number.isInteger(requestedPort) && requestedPort > 0 && requestedPort <= 65535
      ? requestedPort
      : 3000;

  for (let attempt = 0; attempt < maxAttempts; attempt++, port++) {
    try {
      const boundPort = await new Promise<number>((resolve, reject) => {
        const server = app.listen(port, () => {
          const addr = server.address();
          resolve(typeof addr === 'object' && addr ? addr.port : port);
        });
        server.on('error', (err: NodeJS.ErrnoException) => {
          reject(err);
        });
      });
      return boundPort;
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code === 'EADDRINUSE' && attempt < maxAttempts - 1) {
        console.warn(`Port ${port} is already in use, trying ${port + 1}...`);
        continue;
      }
      throw err;
    }
  }

  throw new Error(`Could not find an available port starting from ${requestedPort}.`);
}

function openBrowser(url: string) {
  if (process.env.REPOREWIND_NO_OPEN === '1') return;
  try {
    if (process.platform === 'darwin') {
      execFile('open', [url]).on('error', () => {});
    } else if (process.platform === 'win32') {
      execFile('cmd', ['/c', 'start', '', url], { windowsHide: true }).on('error', () => {});
    } else {
      execFile('xdg-open', [url]).on('error', () => {});
    }
  } catch {
    // silently fail if we can't open browser
  }
}

async function startServer(repoPath: string, options: CliOptions) {
  let currentRepoPath = path.resolve(repoPath || '.');
  console.log('Starting visualizer...');

  const uiPath = ensureUiBundle();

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
  app.use(express.static(uiPath));

  const originalRefsByRepo = new Map<string, { ref: string; isBranch: boolean }>();
  const sseClients = new Set<Response>();
  let currentWatcher: fs.FSWatcher | null = null;
  let watchDebounceTimer: NodeJS.Timeout | null = null;

  const inspectGitHead = async (targetPath: string): Promise<CheckoutState> => {
    if (!fs.existsSync(path.join(targetPath, '.git'))) {
      return {
        available: false,
        isDetached: false,
        currentBranch: null,
        currentHash: null,
        originalRef: null,
        originalIsBranch: false,
        isDirty: false,
      };
    }

    let isDirty = false;
    try {
      const { stdout } = await execFileAsync('git', ['-C', targetPath, 'status', '--porcelain'], {
        windowsHide: true,
      });
      isDirty = stdout.trim().length > 0;
    } catch {
      isDirty = false;
    }

    let currentHash: string | null = null;
    try {
      const { stdout } = await execFileAsync('git', ['-C', targetPath, 'rev-parse', 'HEAD'], {
        windowsHide: true,
      });
      currentHash = stdout.trim() || null;
    } catch {
      currentHash = null;
    }

    let currentBranch: string | null = null;
    try {
      const { stdout } = await execFileAsync(
        'git',
        ['-C', targetPath, 'symbolic-ref', '--short', '-q', 'HEAD'],
        { windowsHide: true }
      );
      currentBranch = stdout.trim() || null;
    } catch {
      currentBranch = null;
    }

    const isDetached = Boolean(currentHash && !currentBranch);

    // Remember the branch before detaching so the user can always hop back cleanly
    if (currentBranch) {
      originalRefsByRepo.set(targetPath, { ref: currentBranch, isBranch: true });
    } else if (currentHash && !originalRefsByRepo.has(targetPath)) {
      originalRefsByRepo.set(targetPath, { ref: currentHash, isBranch: false });
    }

    const saved = originalRefsByRepo.get(targetPath);
    return {
      available: true,
      isDetached,
      currentBranch,
      currentHash,
      originalRef: saved?.ref || null,
      originalIsBranch: saved?.isBranch ?? false,
      isDirty,
    };
  };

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
    const watchTarget = fs.existsSync(logsHeadPath)
      ? logsHeadPath
      : fs.existsSync(headPath)
        ? headPath
        : null;

    if (watchTarget) {
      currentWatcher = fs.watch(watchTarget, (eventType) => {
        if (eventType === 'change' || eventType === 'rename') {
          notifyWatchers();
        }
      });
    }
  };

  app.get('/api/browse', async (_req, res) => {
    const result = await pickDirectoryNative();
    if (result.unsupported) {
      return res.status(501).json(result);
    }
    if (result.error) {
      return res.status(500).json(result);
    }
    res.json(result);
  });

  app.post('/api/analyze', async (req, res) => {
    const newPath = req.body?.path;
    if (typeof newPath !== 'string' || !newPath.trim()) {
      return res.status(400).json({ error: 'Missing path' });
    }
    try {
      currentRepoPath = path.resolve(newPath);
      const history = await analyzeGitHistory(currentRepoPath);
      const checkoutState = await inspectGitHead(currentRepoPath);
      setupWatcher(currentRepoPath);
      res.json({ ...history, checkoutState });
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
        try {
          // Blobless partial clone skips downloading historical file contents until a file is actually opened
          await execFileAsync(
            'git',
            ['clone', '--filter=blob:none', '--no-checkout', '--depth', '2000', cloneUrl, cacheDir],
            { windowsHide: true }
          );
        } catch {
          if (fs.existsSync(cacheDir)) {
            fs.rmSync(cacheDir, { recursive: true, force: true });
          }
          await execFileAsync('git', ['clone', '--depth', '2000', cloneUrl, cacheDir], {
            windowsHide: true,
          });
        }
      } else {
        // Refresh existing cache without checking out blobs so returning to a repo stays fast and fresh
        try {
          await execFileAsync(
            'git',
            ['-C', cacheDir, 'fetch', '--filter=blob:none', '--depth', '2000', 'origin'],
            { windowsHide: true }
          );
          await execFileAsync('git', ['-C', cacheDir, 'reset', '--soft', 'FETCH_HEAD'], {
            windowsHide: true,
          });
        } catch {
          try {
            await execFileAsync('git', ['-C', cacheDir, 'fetch', '--depth', '2000', 'origin'], {
              windowsHide: true,
            });
            await execFileAsync('git', ['-C', cacheDir, 'reset', '--soft', 'FETCH_HEAD'], {
              windowsHide: true,
            });
          } catch {
            // Keep cached copy if offline or fetch temporarily fails
          }
        }
      }

      currentRepoPath = cacheDir;
      const history = await analyzeGitHistory(currentRepoPath);
      const checkoutState = await inspectGitHead(currentRepoPath);
      setupWatcher(currentRepoPath);
      res.json({ ...history, checkoutState });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Failed to clone or analyze repository';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/history', async (_req, res) => {
    if (!fs.existsSync(path.join(currentRepoPath, '.git'))) {
      return res.json({ hasRepo: false, repoName: '', commits: [], baseFiles: [] });
    }
    try {
      const updatedHistory = await analyzeGitHistory(currentRepoPath);
      const checkoutState = await inspectGitHead(currentRepoPath);
      res.json({ hasRepo: true, ...updatedHistory, checkoutState });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to analyze repository';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/checkout-status', async (_req, res) => {
    const state = await inspectGitHead(currentRepoPath);
    res.json(state);
  });

  app.get('/api/file', async (req, res) => {
    const hash = typeof req.query.hash === 'string' ? req.query.hash.trim() : '';
    const filePath = sanitizeRepoFilePath(req.query.path);
    const useParent = req.query.rev === 'parent';
    if (!isValidHash(hash) || !filePath) {
      return res.status(400).json({ error: 'Invalid commit hash or file path.' });
    }
    try {
      const targetRev = useParent ? `${hash}^` : hash;
      // use buffer encoding to catch binary blobs cleanly before converting to utf8
      const { stdout } = await execFileAsync(
        'git',
        ['-C', currentRepoPath, 'show', `${targetRev}:${filePath}`],
        { encoding: 'buffer', maxBuffer: 20 * 1024 * 1024, windowsHide: true }
      );
      const mimeType = getImageMimeType(filePath);
      if (mimeType) {
        if (stdout.length > 5 * 1024 * 1024) {
          return res.json({
            content: '',
            isBinary: true,
            error: 'Image exceeds 5MB preview limit.',
          });
        }
        return res.json({
          content: '',
          isBinary: true,
          isImage: true,
          mimeType,
          contentBase64: stdout.toString('base64'),
          fromParent: useParent,
        });
      }
      if (stdout.includes(0)) {
        return res.json({
          content: '',
          isBinary: true,
          error: 'Binary file cannot be previewed as text.',
        });
      }
      const isSvg = path.extname(filePath).toLowerCase() === '.svg';
      res.json({
        content: stdout.toString('utf8'),
        isBinary: false,
        isSvg,
        fromParent: useParent,
      });
    } catch {
      res.status(404).json({
        error: 'Failed to retrieve file content (might not exist in this commit).',
      });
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
        return res.json({
          content: '',
          isDiff: true,
          isBinary: true,
          error: 'Binary file diff cannot be previewed as text.',
        });
      }
      res.json({ content: stdout.toString('utf8'), isDiff: true, isBinary: false });
    } catch {
      res.status(404).json({
        error: 'Failed to retrieve file diff (might not exist in this commit).',
      });
    }
  });

  app.post('/api/checkout', async (req, res) => {
    const hash = typeof req.body?.hash === 'string' ? req.body.hash.trim() : '';
    if (!isValidHash(hash)) {
      return res.status(400).json({ error: 'Invalid commit hash.' });
    }

    try {
      const preState = await inspectGitHead(currentRepoPath);
      if (!preState.available) {
        return res.status(400).json({ error: 'Active path is not a git repository.' });
      }
      if (preState.isDirty) {
        return res.status(409).json({
          dirty: true,
          error:
            'Working tree has uncommitted changes. Commit or stash your changes before time-traveling.',
          state: preState,
        });
      }

      await execFileAsync('git', ['-C', currentRepoPath, 'checkout', hash], { windowsHide: true });
      const postState = await inspectGitHead(currentRepoPath);
      res.json({
        success: true,
        message: `Checked out ${hash.slice(0, 7)}`,
        state: postState,
      });
    } catch {
      res.status(500).json({
        error: 'Failed to checkout commit. Make sure the commit exists and your working tree is clean.',
      });
    }
  });

  app.post('/api/checkout-return', async (_req, res) => {
    try {
      const preState = await inspectGitHead(currentRepoPath);
      if (!preState.available) {
        return res.status(400).json({ error: 'Active path is not a git repository.' });
      }
      if (preState.isDirty) {
        return res.status(409).json({
          dirty: true,
          error:
            'Working tree has uncommitted changes. Commit or stash them before returning to the original branch.',
          state: preState,
        });
      }

      const targetRef = preState.originalRef;
      if (!targetRef) {
        return res.status(400).json({ error: 'No original branch or HEAD recorded to return to.' });
      }

      await execFileAsync('git', ['-C', currentRepoPath, 'checkout', targetRef], {
        windowsHide: true,
      });
      const postState = await inspectGitHead(currentRepoPath);
      res.json({
        success: true,
        message: `Returned to ${targetRef}`,
        state: postState,
      });
    } catch {
      res.status(500).json({
        error: 'Failed to return to original branch/HEAD.',
      });
    }
  });

  app.post('/api/ai/story', async (req, res) => {
    const provider = req.body?.provider;
    const rawBaseUrl = typeof req.body?.baseUrl === 'string' ? req.body.baseUrl.trim() : '';
    const model = typeof req.body?.model === 'string' ? req.body.model.trim() : '';
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const systemPrompt =
      typeof req.body?.systemPrompt === 'string' ? req.body.systemPrompt : '';
    const userPrompt = typeof req.body?.userPrompt === 'string' ? req.body.userPrompt : '';

    if ((provider !== 'ollama' && provider !== 'openai') || !rawBaseUrl || !model || !userPrompt) {
      return res.status(400).json({ error: 'Missing AI provider, base URL, model, or prompt.' });
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawBaseUrl);
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        return res.status(400).json({ error: 'Only http/https AI endpoint URLs are supported.' });
      }
    } catch {
      return res.status(400).json({ error: 'Invalid AI endpoint URL.' });
    }

    const cleanBase = parsedUrl.toString().replace(/\/+$/, '');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);

    try {
      if (provider === 'ollama') {
        const endpoint = cleanBase.endsWith('/api/chat') ? cleanBase : `${cleanBase}/api/chat`;
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            stream: false,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
          signal: controller.signal,
        });
        if (!response.ok) {
          const text = await response.text().catch(() => '');
          return res.status(response.status).json({
            error: `Ollama error (${response.status}): ${text.slice(0, 200) || response.statusText}`,
          });
        }
        const data = (await response.json()) as { message?: { content?: string } };
        return res.json({ content: data.message?.content?.trim() || '' });
      }

      const endpoint = cleanBase.endsWith('/chat/completions')
        ? cleanBase
        : `${cleanBase}/chat/completions`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          temperature: 0.6,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        return res.status(response.status).json({
          error: `AI API error (${response.status}): ${text.slice(0, 200) || response.statusText}`,
        });
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return res.json({ content: data.choices?.[0]?.message?.content?.trim() || '' });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to query external AI endpoint';
      return res.status(502).json({ error: msg });
    } finally {
      clearTimeout(timeout);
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

  const requestedPort = Number.parseInt(options.port || '3000', 10);
  const actualPort = await listenWithPortFallback(app, requestedPort);
  const url = `http://localhost:${actualPort}`;
  console.log(`RepoRewind visualizer is running on ${url}`);

  if (options.open !== false) {
    openBrowser(url);
  }
}

const program = new Command();

program
  .name('reporewind')
  .description('3D Git History Visualizer CLI')
  .version('1.0.0')
  .argument('[path]', 'Path to the git repository', '.')
  .option('-p, --port <number>', 'Port for the local web server', '3000')
  .option('--no-open', 'Do not automatically open the browser')
  .action(async (repoPath: string, options: CliOptions) => {
    await startServer(repoPath, options);
  });

program
  .command('analyze')
  .description('Analyze a local git repository and launch the visualizer')
  .argument('[path]', 'Path to the git repository', '.')
  .option('-p, --port <number>', 'Port for the local web server', '3000')
  .option('--no-open', 'Do not automatically open the browser')
  .action(async (repoPath: string, options: CliOptions) => {
    await startServer(repoPath, options);
  });

program.parse();
