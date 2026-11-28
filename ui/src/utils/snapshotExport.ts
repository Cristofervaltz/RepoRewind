import type { Commit } from '../types';

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function downloadCommitSnapshotHtml(params: {
  repoName: string;
  commit: Commit;
  commitIndex: number;
  totalCommits: number;
  activeFiles: string[];
  story?: string;
}) {
  const { repoName, commit, commitIndex, totalCommits, activeFiles, story } = params;
  const shortHash = commit.hash.slice(0, 7);

  const changesHtml = commit.changes
    .map((ch) => {
      const label = ch.oldPath ? `${ch.oldPath} -> ${ch.path}` : ch.path;
      return `<li><span class="tag tag-${escapeHtml(ch.status)}">${escapeHtml(ch.status)}</span> <code>${escapeHtml(label)}</code></li>`;
    })
    .join('\n');

  const filesPreview = activeFiles.slice(0, 400).map((f) => escapeHtml(f)).join('\n');
  const overflowNote =
    activeFiles.length > 400 ? `\n... and ${activeFiles.length - 400} more files` : '';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>RepoRewind Snapshot — ${escapeHtml(repoName)} (${escapeHtml(shortHash)})</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #07090f; color: #eaeaea; padding: 32px; line-height: 1.6; }
    .card { max-width: 900px; margin: 0 auto 20px; background: #101420; border: 1px solid rgba(255,255,255,0.12); border-radius: 16px; padding: 24px; }
    h1 { margin: 0 0 8px; color: #00ffcc; font-size: 1.6rem; }
    h2 { margin: 0 0 12px; font-size: 1.1rem; color: #ffffff; }
    .meta { color: #9ca3af; font-family: monospace; font-size: 0.9rem; margin-bottom: 16px; }
    pre { background: #080a10; padding: 14px; border-radius: 10px; overflow-x: auto; font-size: 0.85rem; border: 1px solid rgba(255,255,255,0.08); }
    ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; }
    .tag { display: inline-block; width: 20px; text-align: center; border-radius: 4px; font-weight: 700; font-size: 0.75rem; margin-right: 6px; }
    .tag-A { background: rgba(74,222,128,0.2); color: #4ade80; }
    .tag-M { background: rgba(251,191,36,0.2); color: #fbbf24; }
    .tag-D { background: rgba(248,113,113,0.2); color: #f87171; }
    .tag-R { background: rgba(96,165,250,0.2); color: #60a5fa; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(repoName)} — Commit Snapshot</h1>
    <div class="meta">Commit ${commitIndex + 1} / ${totalCommits} • #${escapeHtml(shortHash)} • ${escapeHtml(commit.author)} • ${escapeHtml(new Date(commit.date).toLocaleString())}</div>
    <pre>${escapeHtml(commit.message)}</pre>
  </div>
  ${story ? `<div class="card"><h2>AI Era Summary</h2><pre>${escapeHtml(story)}</pre></div>` : ''}
  <div class="card">
    <h2>Changes in this Commit (${commit.changes.length})</h2>
    <ul>${changesHtml}</ul>
  </div>
  <div class="card">
    <h2>Repository Tree (${activeFiles.length} files)</h2>
    <pre>${filesPreview}${overflowNote}</pre>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `reporewind-${repoName.replace(/[^a-z0-9_-]+/gi, '-')}-${shortHash}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
