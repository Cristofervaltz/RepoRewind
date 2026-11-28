import { useState, useMemo } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, Crosshair, History, X } from 'lucide-react';
import { getFileExtension, tokenizeCodeLine } from '../utils/syntaxHighlight';

export interface FileHistoryEntry {
  idx: number;
  hash: string;
  date: string;
  message: string;
  status: string;
  path: string;
}

interface FileViewerProps {
  selectedFile: string;
  fileContent: string;
  isFileDiff: boolean;
  canViewDiff: boolean;
  isDeletedInCommit: boolean;
  isImage: boolean;
  isSvg: boolean;
  imageMimeType: string | null;
  imageBase64: string | null;
  fromParent: boolean;
  fileHistory: FileHistoryEntry[];
  currentCommitIdx: number;
  onToggleDiff: (showDiff: boolean) => void;
  onJumpToHistory: (idx: number, pathAtCommit: string) => void;
  onFocusIn3D: () => void;
  onCopy: (content: string) => void;
  onClose: () => void;
}

export const FileViewer = ({
  selectedFile,
  fileContent,
  isFileDiff,
  canViewDiff,
  isDeletedInCommit,
  isImage,
  isSvg,
  imageMimeType,
  imageBase64,
  fromParent,
  fileHistory,
  currentCommitIdx,
  onToggleDiff,
  onJumpToHistory,
  onFocusIn3D,
  onCopy,
  onClose,
}: FileViewerProps) => {
  const [copied, setCopied] = useState(false);
  const [svgMode, setSvgMode] = useState<'preview' | 'code'>('preview');

  const ext = useMemo(() => getFileExtension(selectedFile), [selectedFile]);
  const lines = useMemo(() => fileContent.split('\n'), [fileContent]);

  const historyPosition = useMemo(
    () => fileHistory.findIndex((entry) => entry.idx === currentCommitIdx),
    [fileHistory, currentCommitIdx]
  );

  // Find nearest prev/next revisions touching this file even if currently on an unrelated commit
  const prevHistory = useMemo(() => {
    for (let i = fileHistory.length - 1; i >= 0; i--) {
      if (fileHistory[i].idx < currentCommitIdx) return fileHistory[i];
    }
    return null;
  }, [fileHistory, currentCommitIdx]);

  const nextHistory = useMemo(() => {
    for (let i = 0; i < fileHistory.length; i++) {
      if (fileHistory[i].idx > currentCommitIdx) return fileHistory[i];
    }
    return null;
  }, [fileHistory, currentCommitIdx]);

  const handleCopyClick = () => {
    if (!fileContent) return;
    onCopy(fileContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const renderCodeLines = () => {
    const highlightLimit = 1800;
    return lines.map((line, i) => {
      if (isFileDiff) {
        let color = 'var(--color-neutral-100)';
        let bg = 'transparent';
        if (line.startsWith('+') && !line.startsWith('+++')) {
          color = '#4ade80';
          bg = 'rgba(74, 222, 128, 0.1)';
        } else if (line.startsWith('-') && !line.startsWith('---')) {
          color = '#f87171';
          bg = 'rgba(248, 113, 113, 0.1)';
        } else if (line.startsWith('@@')) {
          color = '#60a5fa';
          bg = 'rgba(96, 165, 250, 0.1)';
        } else if (line.startsWith('diff --git') || line.startsWith('index ')) {
          color = 'var(--color-neutral-300)';
        }

        return (
          <div key={i} className="code-line" style={{ backgroundColor: bg }}>
            <span className="code-line-num">{i + 1}</span>
            <span className="code-line-text" style={{ color }}>
              {line || ' '}
            </span>
          </div>
        );
      }

      const tokens = i < highlightLimit ? tokenizeCodeLine(line, ext) : null;
      return (
        <div key={i} className="code-line">
          <span className="code-line-num">{i + 1}</span>
          <span className="code-line-text">
            {tokens
              ? tokens.map((tok, j) => (
                  <span key={j} style={{ color: tok.color }}>
                    {tok.text}
                  </span>
                ))
              : line || ' '}
          </span>
        </div>
      );
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div className="flex-between">
        <h3
          className="heading-2"
          style={{
            wordBreak: 'break-all',
            fontSize: '0.96rem',
            color: 'var(--color-primary-500)',
            margin: 0,
            flex: 1,
          }}
        >
          {selectedFile}
        </h3>
        <div className="flex-row" style={{ gap: '4px', flexShrink: 0 }}>
          {!isDeletedInCommit && (
            <button
              className="btn-icon"
              onClick={onFocusIn3D}
              title="Focus node in 3D"
              style={{ width: '30px', height: '30px' }}
            >
              <Crosshair size={16} />
            </button>
          )}
          {!isImage && fileContent && (
            <button
              className="btn-icon"
              onClick={handleCopyClick}
              title="Copy content"
              style={{ width: '30px', height: '30px' }}
            >
              {copied ? <Check size={16} color="#4ade80" /> : <Copy size={16} />}
            </button>
          )}
          <button
            className="btn-icon"
            onClick={onClose}
            title="Close file viewer"
            style={{ width: '30px', height: '30px' }}
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex-between" style={{ flexWrap: 'wrap', gap: '8px' }}>
        <div className="pill-group">
          <button
            type="button"
            className={`pill-btn ${isFileDiff ? 'active' : ''}`}
            disabled={!canViewDiff}
            onClick={() => onToggleDiff(true)}
            title={canViewDiff ? 'Show commit diff' : 'File did not change in this commit'}
          >
            Diff
          </button>
          <button
            type="button"
            className={`pill-btn ${!isFileDiff ? 'active' : ''}`}
            onClick={() => onToggleDiff(false)}
          >
            {isDeletedInCommit ? 'Before Deletion' : 'Full File'}
          </button>
        </div>

        {isSvg && !isFileDiff && (
          <div className="pill-group">
            <button
              type="button"
              className={`pill-btn ${svgMode === 'preview' ? 'active' : ''}`}
              onClick={() => setSvgMode('preview')}
            >
              SVG Preview
            </button>
            <button
              type="button"
              className={`pill-btn ${svgMode === 'code' ? 'active' : ''}`}
              onClick={() => setSvgMode('code')}
            >
              Source
            </button>
          </div>
        )}

        {fromParent && !isFileDiff && (
          <span className="badge" style={{ color: '#f87171', borderColor: 'rgba(248,113,113,0.35)' }}>
            Parent Rev (Deleted)
          </span>
        )}
      </div>

      {/* File Time-Travel bar */}
      {fileHistory.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            padding: '7px 10px',
            borderRadius: 'var(--radius-md)',
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid var(--color-glass-border)',
          }}
        >
          <div className="flex-row" style={{ gap: '6px', minWidth: 0 }}>
            <History size={14} color="#00ffcc" />
            <span className="text-xs text-mono" style={{ color: 'var(--color-neutral-200)' }}>
              File History:{' '}
              {historyPosition !== -1
                ? `${historyPosition + 1} / ${fileHistory.length}`
                : `${fileHistory.length} changes`}
            </span>
          </div>
          <div className="flex-row" style={{ gap: '4px' }}>
            <button
              type="button"
              className="pill-btn"
              disabled={!prevHistory}
              onClick={() => prevHistory && onJumpToHistory(prevHistory.idx, prevHistory.path)}
              title={prevHistory ? `Prev: ${prevHistory.message.split('\n')[0]}` : 'No earlier change'}
              style={{ border: '1px solid rgba(255,255,255,0.1)' }}
            >
              <ChevronLeft size={13} /> Prev
            </button>
            <button
              type="button"
              className="pill-btn"
              disabled={!nextHistory}
              onClick={() => nextHistory && onJumpToHistory(nextHistory.idx, nextHistory.path)}
              title={nextHistory ? `Next: ${nextHistory.message.split('\n')[0]}` : 'No later change'}
              style={{ border: '1px solid rgba(255,255,255,0.1)' }}
            >
              Next <ChevronRight size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Viewer body */}
      {isImage && imageBase64 && imageMimeType && !isFileDiff ? (
        <div
          className="code-viewer"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            background:
              'repeating-conic-gradient(rgba(255,255,255,0.06) 0% 25%, transparent 0% 50%) 50% / 16px 16px',
          }}
        >
          <img
            src={`data:${imageMimeType};base64,${imageBase64}`}
            alt={selectedFile}
            style={{ maxWidth: '100%', maxHeight: '38vh', objectFit: 'contain', borderRadius: '6px' }}
          />
        </div>
      ) : isSvg && !isFileDiff && svgMode === 'preview' && fileContent ? (
        <div
          className="code-viewer"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            background:
              'repeating-conic-gradient(rgba(255,255,255,0.06) 0% 25%, transparent 0% 50%) 50% / 16px 16px',
          }}
        >
          <img
            src={`data:image/svg+xml;utf8,${encodeURIComponent(fileContent)}`}
            alt={selectedFile}
            style={{ maxWidth: '100%', maxHeight: '38vh', objectFit: 'contain' }}
          />
        </div>
      ) : (
        <div className="code-viewer">{renderCodeLines()}</div>
      )}
    </div>
  );
};
