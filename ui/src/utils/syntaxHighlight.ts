export interface SyntaxToken {
  text: string;
  color: string;
}

const LANGUAGE_MAP: Record<string, { label: string; color: string }> = {
  ts: { label: 'TypeScript', color: '#38bdf8' },
  tsx: { label: 'TSX', color: '#38bdf8' },
  js: { label: 'JavaScript', color: '#facc15' },
  jsx: { label: 'JSX', color: '#facc15' },
  mjs: { label: 'JavaScript', color: '#facc15' },
  cjs: { label: 'JavaScript', color: '#facc15' },
  py: { label: 'Python', color: '#34d399' },
  rs: { label: 'Rust', color: '#fb923c' },
  go: { label: 'Go', color: '#22d3ee' },
  css: { label: 'CSS', color: '#f472b6' },
  scss: { label: 'SCSS', color: '#f472b6' },
  html: { label: 'HTML', color: '#f87171' },
  svg: { label: 'SVG', color: '#f87171' },
  json: { label: 'JSON', color: '#a78bfa' },
  yml: { label: 'YAML', color: '#c084fc' },
  yaml: { label: 'YAML', color: '#c084fc' },
  md: { label: 'Markdown', color: '#cbd5e1' },
  sh: { label: 'Shell', color: '#4ade80' },
  ps1: { label: 'PowerShell', color: '#60a5fa' },
  java: { label: 'Java', color: '#f97316' },
  cpp: { label: 'C++', color: '#818cf8' },
  c: { label: 'C', color: '#818cf8' },
  cs: { label: 'C#', color: '#a855f7' },
};

export function getFileExtension(filePath: string): string {
  const base = filePath.split('/').pop() || '';
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx <= 0) return '';
  return base.slice(dotIdx + 1).toLowerCase();
}

export function getLanguageForPath(filePath: string): { label: string; color: string } {
  const ext = getFileExtension(filePath);
  return LANGUAGE_MAP[ext] || { label: ext ? ext.toUpperCase() : 'File', color: '#94a3b8' };
}

export function getChurnColor(count: number, maxCount: number): string {
  if (count <= 0 || maxCount <= 0) return '#38bdf8';
  const ratio = Math.min(1, count / maxCount);
  if (ratio < 0.25) return '#2dd4bf';
  if (ratio < 0.5) return '#facc15';
  if (ratio < 0.75) return '#fb923c';
  return '#ef4444';
}

const AUTHOR_PALETTE = [
  '#38bdf8',
  '#4ade80',
  '#facc15',
  '#f472b6',
  '#a78bfa',
  '#fb923c',
  '#22d3ee',
  '#f87171',
  '#a3e635',
  '#e879f9',
];

export function getAuthorColor(author: string): string {
  let hash = 0;
  for (let i = 0; i < author.length; i++) {
    hash = (hash * 31 + author.charCodeAt(i)) >>> 0;
  }
  return AUTHOR_PALETTE[hash % AUTHOR_PALETTE.length];
}

const KEYWORDS = new Set([
  'import', 'export', 'from', 'as', 'default', 'const', 'let', 'var', 'function',
  'return', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue',
  'try', 'catch', 'finally', 'throw', 'new', 'class', 'extends', 'implements',
  'interface', 'type', 'enum', 'async', 'await', 'true', 'false', 'null',
  'undefined', 'void', 'def', 'fn', 'pub', 'struct', 'impl', 'use', 'match',
  'package', 'func', 'go', 'defer', 'in', 'of', 'typeof', 'instanceof', 'private',
  'public', 'readonly', 'static', 'yield',
]);

const TOKEN_REGEX =
  /(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm;

export function tokenizeCodeLine(line: string, ext: string): SyntaxToken[] {
  if (!line) return [{ text: ' ', color: '#eaeaea' }];

  // Comments in CSS or HTML line prefixes
  const trimmed = line.trimStart();
  if (trimmed.startsWith('/*') || trimmed.startsWith('*') || trimmed.startsWith('<!--')) {
    return [{ text: line, color: '#6b7280' }];
  }

  const tokens: SyntaxToken[] = [];
  let lastIdx = 0;
  const isPythonOrShell = ext === 'py' || ext === 'sh' || ext === 'yml' || ext === 'yaml' || ext === 'ps1';

  TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ text: line.slice(lastIdx, match.index), color: '#e5e7eb' });
    }

    const token = match[0];
    let color = '#e5e7eb';

    if (token.startsWith('//') || (isPythonOrShell && token.startsWith('#'))) {
      color = '#6b7280';
    } else if (token.startsWith('"') || token.startsWith("'") || token.startsWith('`')) {
      color = '#86efac';
    } else if (/^\d/.test(token)) {
      color = '#fda4af';
    } else if (KEYWORDS.has(token)) {
      color = '#c084fc';
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(token)) {
      color = '#67e8f9';
    }

    tokens.push({ text: token, color });
    lastIdx = match.index + token.length;
  }

  if (lastIdx < line.length) {
    tokens.push({ text: line.slice(lastIdx), color: '#e5e7eb' });
  }

  return tokens;
}
