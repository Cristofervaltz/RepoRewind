import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import fs from 'fs';

const execFileAsync = promisify(execFile);

export interface FileChange {
  status: 'A' | 'M' | 'D' | 'R' | string;
  path: string;
  oldPath?: string;
}

export interface Commit {
  hash: string;
  author: string;
  date: string;
  message: string;
  changes: FileChange[];
}

export interface RepoHistory {
  repoName: string;
  commits: Commit[];
  baseFiles: string[];
}

export async function analyzeGitHistory(repoPath: string, maxCommits = 2000): Promise<RepoHistory> {
  const absolutePath = path.resolve(repoPath);

  if (!fs.existsSync(path.join(absolutePath, '.git'))) {
    throw new Error('Not a git repository. Missing .git directory.');
  }

  // Stream git log via spawn so large repos don't block the event loop or hit execSync buffer caps
  const args = [
    '-c', 'core.quotePath=false',
    '--no-pager',
    '-C', absolutePath,
    'log',
    '-n', String(maxCommits),
    '--name-status',
    '--date=iso',
    '--pretty=format:COMMIT%x1f%H%x1f%an%x1f%ad%x1f%s',
  ];

  const commits: Commit[] = await new Promise((resolve, reject) => {
    const child = spawn('git', args, { windowsHide: true });
    const parsedCommits: Commit[] = [];
    let currentCommit: Commit | null = null;
    let buffer = '';
    let stderr = '';

    const processLine = (rawLine: string) => {
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
      if (line.startsWith('COMMIT\x1f')) {
        const parts = line.split('\x1f');
        currentCommit = {
          hash: parts[1] || '',
          author: parts[2] || 'Unknown',
          date: parts[3] || '',
          message: parts.slice(4).join('\x1f'),
          changes: [],
        };
        parsedCommits.push(currentCommit);
      } else if (line.trim() !== '' && currentCommit) {
        const cols = line.split('\t');
        const rawStatus = cols[0];
        if (!rawStatus || cols.length < 2) return;

        const code = rawStatus.charAt(0);
        if (code === 'R' && cols.length >= 3) {
          // Track oldPath too so renamed files don't leave ghosts in the tree
          currentCommit.changes.push({
            status: 'R',
            oldPath: cols[1],
            path: cols[2],
          });
        } else if (code === 'C' && cols.length >= 3) {
          currentCommit.changes.push({
            status: 'A',
            path: cols[2],
          });
        } else {
          currentCommit.changes.push({
            status: code,
            path: cols[1],
          });
        }
      }
    };

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      let idx = buffer.indexOf('\n');
      while (idx !== -1) {
        processLine(buffer.slice(0, idx));
        buffer = buffer.slice(idx + 1);
        idx = buffer.indexOf('\n');
      }
    });

    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });

    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (buffer.length > 0) {
        processLine(buffer);
      }
      if (code !== 0) {
        // Empty repo with no commits yet shouldn't crash the whole analyzer
        if (stderr.includes('does not have any commits yet')) {
          resolve([]);
          return;
        }
        reject(new Error(stderr.trim() || `git log exited with code ${code}`));
        return;
      }
      resolve(parsedCommits);
    });
  });

  // Commits come out newest first, reverse to oldest first for timeline playback
  commits.reverse();

  // Seed files that already existed before the loaded commit window so untouched files don't vanish
  let baseFiles: string[] = [];
  if (commits.length > 0) {
    const oldestParent = `${commits[0].hash}^`;
    try {
      await execFileAsync('git', ['-C', absolutePath, 'rev-parse', '--verify', '--quiet', oldestParent], { windowsHide: true });
      const { stdout } = await execFileAsync(
        'git',
        ['-c', 'core.quotePath=false', '-C', absolutePath, 'ls-tree', '-r', '--name-only', oldestParent],
        { maxBuffer: 50 * 1024 * 1024, windowsHide: true }
      );
      baseFiles = stdout.split(/\r?\n/).filter(Boolean);
    } catch {
      // Initial commit or shallow clone boundary: no parent tree exists
    }
  }

  return { repoName: path.basename(absolutePath), commits, baseFiles };
}
