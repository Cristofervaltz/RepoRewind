import { X } from 'lucide-react';

interface FileViewerProps {
  selectedFile: string;
  fileContent: string;
  isFileDiff: boolean;
  onClose: () => void;
}

export const FileViewer = ({
  selectedFile,
  fileContent,
  isFileDiff,
  onClose,
}: FileViewerProps) => {
  return (
    <div>
      <div className="flex-between">
        <h3
          className="heading-2"
          style={{ wordBreak: 'break-all', fontSize: '1rem', color: 'var(--color-primary-500)' }}
        >
          {selectedFile}
        </h3>
        <button className="btn-icon" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <div className="code-viewer">
        {isFileDiff ? (
          <div style={{ fontFamily: 'monospace', whiteSpace: 'pre-wrap', fontSize: '0.85rem' }}>
            {fileContent.split('\n').map((line, i) => {
              // pacany skazali krasit stroki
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
              }

              return (
                <div key={i} style={{ color, backgroundColor: bg, padding: '0 4px', minHeight: '1.2em' }}>
                  {line}
                </div>
              );
            })}
          </div>
        ) : (
          <pre>{fileContent}</pre>
        )}
      </div>
    </div>
  );
};
