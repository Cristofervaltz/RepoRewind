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

export interface GitRef {
  name: string;
  kind: 'branch' | 'tag';
  hash: string;
}

export interface RepoHistory {
  repoName: string;
  commits: Commit[];
  baseFiles: string[];
  refs: GitRef[];
}

const parseCommitRecord = (record: string): Commit | null => {
  const clean = record.trim();
  if (!clean) return null;

  const metaEndIdx = clean.indexOf('\x1d');
  const headerPart = metaEndIdx === -1 ? clean : clean.slice(0, metaEndIdx);
  const filesPart = metaEndIdx === -1 ? '' : clean.slice(metaEndIdx + 1);

  const parts = headerPart.split('\x1f');
  const hash = (parts[0] || '').trim();
  if (!hash) return null;

  const author = (parts[1] || 'Unknown').trim();
  const date = (parts[2] || '').trim();
  const message = parts.slice(3).join('\x1f').replace(/\r\n/g, '\n').trim();

  const changes: FileChange[] = [];
  if (filesPart) {
    const fileLines = filesPart.split(/\r?\n/);
    for (const rawLine of fileLines) {
      const line = rawLine.trim();
      if (!line) continue;

      const cols = line.split('\t');
      const rawStatus = cols[0];
      if (!rawStatus || cols.length < 2) continue;

      const code = rawStatus.charAt(0);
      if (code === 'R' && cols.length >= 3) {
        // Track oldPath too so renamed files don't leave ghosts in the tree
        changes.push({
          status: 'R',
          oldPath: cols[1],
          path: cols[2],
        });
      } else if (code === 'C' && cols.length >= 3) {
        changes.push({
          status: 'A',
          path: cols[2],
        });
      } else {
        changes.push({
          status: code,
          path: cols[1],
        });
      }
    }
  }

  return { hash, author, date, message, changes };
};

export async function analyzeGitHistory(repoPath: string, maxCommits = 2000): Promise<RepoHistory> {
  const absolutePath = path.resolve(repoPath);

  if (!fs.existsSync(path.join(absolutePath, '.git'))) {
    throw new Error('Not a git repository. Missing .git directory.');
  }

  // Stream git log via spawn so large repos don't block the event loop or hit execSync buffer caps.
  // \x1eCOMMIT\x1f separates commits cleanly even when commit messages (%B) span multiple lines.
  const args = [
    '-c', 'core.quotePath=false',
    '--no-pager',
    '-C', absolutePath,
    'log',
    '-n', String(maxCommits),
    '--name-status',
    '--date=iso',
    '--pretty=format:%x1eCOMMIT%x1f%H%x1f%an%x1f%ad%x1f%B%x1d',
  ];

  const commits: Commit[] = await new Promise((resolve, reject) => {
    const child = spawn('git', args, { windowsHide: true });
    const parsedCommits: Commit[] = [];
    const marker = '\x1eCOMMIT\x1f';
    let buffer = '';
    let stderr = '';

    const drainBuffer = (flushAll: boolean) => {
      let startIdx = buffer.indexOf(marker);
      if (startIdx === -1) {
        if (flushAll) buffer = '';
        return;
      }

      if (startIdx > 0) {
        buffer = buffer.slice(startIdx);
      }

      while (true) {
        const nextIdx = buffer.indexOf(marker, marker.length);
        if (nextIdx === -1) break;

        const record = buffer.slice(marker.length, nextIdx);
        const parsed = parseCommitRecord(record);
        if (parsed) parsedCommits.push(parsed);

        buffer = buffer.slice(nextIdx);
      }

      if (flushAll && buffer.startsWith(marker)) {
        const record = buffer.slice(marker.length);
        const parsed = parseCommitRecord(record);
        if (parsed) parsedCommits.push(parsed);
        buffer = '';
      }
    };

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      drainBuffer(false);
    });

    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });

    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      drainBuffer(true);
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
      await execFileAsync('git', ['-C', absolutePath, 'rev-parse', '--verify', '--quiet', oldestParent], {
        windowsHide: true,
      });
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

  // Load branches and tags (dereferencing annotated tags) for timeline markers
  const refs: GitRef[] = [];
  try {
    const { stdout: refOut } = await execFileAsync(
      'git',
      [
        '-C',
        absolutePath,
        'for-each-ref',
        '--format=%(refname)%09%(*objectname)%09%(objectname)',
        'refs/heads',
        'refs/tags',
      ],
      { maxBuffer: 10 * 1024 * 1024, windowsHide: true }
    );
    for (const line of refOut.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const [fullRef, derefHash, objHash] = line.split('\t');
      const hash = (derefHash || objHash || '').trim();
      if (!fullRef || !hash) continue;
      if (fullRef.startsWith('refs/heads/')) {
        refs.push({ name: fullRef.slice('refs/heads/'.length), kind: 'branch', hash });
      } else if (fullRef.startsWith('refs/tags/')) {
        refs.push({ name: fullRef.slice('refs/tags/'.length), kind: 'tag', hash });
      }
    }
  } catch {
    // Refs are optional decoration
  }

  return { repoName: path.basename(absolutePath), commits, baseFiles, refs };
}
