import { describe, it, expect, afterEach } from 'vitest';
import { analyzeGitHistory } from './gitAnalyzer';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const tempDirs: string[] = [];

function createTempRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reporewind-test-'));
  tempDirs.push(dir);

  const git = (...args: string[]) =>
    execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe', windowsHide: true });

  git('init');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test User');

  fs.writeFileSync(path.join(dir, 'README.md'), '# Test\n');
  git('add', 'README.md');
  git('commit', '-m', 'Init');

  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src/old.ts'), 'export const x = 1;\n');
  git('add', 'src/old.ts');
  git('commit', '-m', 'Add old file');

  git('mv', 'src/old.ts', 'src/new.ts');
  fs.appendFileSync(path.join(dir, 'README.md'), 'updated\n');
  git('add', 'README.md');
  git('commit', '-m', 'Rename file', '-m', 'Detailed body line 1\nDetailed body line 2');
  git('tag', 'v1.0.0');

  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('analyzeGitHistory', () => {
  it('parses multiline commit messages, refs, and rename oldPath', async () => {
    const repoDir = createTempRepo();
    const history = await analyzeGitHistory(repoDir);

    expect(history.repoName).toBe(path.basename(repoDir));
    expect(history.commits).toHaveLength(3);
    expect(history.baseFiles).toEqual([]);

    expect(history.commits[0].message).toBe('Init');
    expect(history.commits[0].changes).toEqual([{ status: 'A', path: 'README.md' }]);

    const renameCommit = history.commits[2];
    expect(renameCommit.message).toBe('Rename file\n\nDetailed body line 1\nDetailed body line 2');
    expect(renameCommit.changes).toContainEqual({
      status: 'R',
      oldPath: 'src/old.ts',
      path: 'src/new.ts',
    });

    expect(history.refs.some((r) => r.kind === 'tag' && r.name === 'v1.0.0')).toBe(true);
    expect(history.refs.some((r) => r.kind === 'branch')).toBe(true);
  });

  it('seeds baseFiles from parent tree when maxCommits truncates history', async () => {
    const repoDir = createTempRepo();
    const history = await analyzeGitHistory(repoDir, 2);

    expect(history.commits).toHaveLength(2);
    expect(history.commits[0].message).toBe('Add old file');
    expect(history.baseFiles).toEqual(['README.md']);
  });
});
