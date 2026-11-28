import { Keyboard, MousePointerClick, X } from 'lucide-react';

interface ControlsHelpPopoverProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ControlsHelpPopover = ({ isOpen, onClose }: ControlsHelpPopoverProps) => {
  if (!isOpen) return null;

  return (
    <div className="glass-panel studio-popover" style={{ width: '310px' }}>
      <div className="flex-between">
        <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Controls &amp; Shortcuts</span>
        <button
          type="button"
          className="btn-icon"
          onClick={onClose}
          style={{ width: '24px', height: '24px' }}
          aria-label="Close help"
        >
          <X size={14} />
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div className="flex-row" style={{ gap: '6px', color: 'var(--color-primary-500)' }}>
          <MousePointerClick size={14} />
          <span className="text-xs" style={{ fontWeight: 600 }}>
            3D MOUSE &amp; PINNING
          </span>
        </div>
        <div className="text-xs text-muted" style={{ display: 'grid', gap: '4px' }}>
          <div><strong>Left-drag background:</strong> Orbit camera</div>
          <div><strong>Right-drag background:</strong> Pan camera</div>
          <div><strong>Scroll wheel:</strong> Zoom in / out</div>
          <div><strong>Drag any node:</strong> Move &amp; pin in place</div>
          <div><strong>Right-click node:</strong> Pin, branch pin, collapse, focus</div>
          <div><strong>Click folder / file:</strong> Collapse or inspect code</div>
        </div>
      </div>

      <div
        style={{
          borderTop: '1px solid var(--color-glass-border)',
          paddingTop: '8px',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
        }}
      >
        <div className="flex-row" style={{ gap: '6px', color: 'var(--color-primary-500)' }}>
          <Keyboard size={14} />
          <span className="text-xs" style={{ fontWeight: 600 }}>
            KEYBOARD SHORTCUTS
          </span>
        </div>
        <div className="text-xs text-muted" style={{ display: 'grid', gap: '4px' }}>
          <div><code>Space</code> Play / pause timeline</div>
          <div><code>Left</code> / <code>Right</code> Previous / next commit</div>
          <div><code>F</code> Fit full repository in view</div>
          <div><code>/</code> or <code>Ctrl+K</code> Search files and folders</div>
          <div><code>Esc</code> Close panel, menu, or search</div>
        </div>
      </div>
    </div>
  );
};
