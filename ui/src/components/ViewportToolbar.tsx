import {
  HelpCircle,
  Lock,
  Maximize2,
  Pin,
  PinOff,
  SlidersHorizontal,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface ViewportToolbarProps {
  pinOnDrag: boolean;
  pinnedCount: number;
  freezePhysics: boolean;
  isStudioOpen: boolean;
  isHelpOpen: boolean;
  onTogglePinOnDrag: () => void;
  onUnpinAll: () => void;
  onToggleFreeze: () => void;
  onFitCamera: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleStudio: () => void;
  onToggleHelp: () => void;
}

export const ViewportToolbar = ({
  pinOnDrag,
  pinnedCount,
  freezePhysics,
  isStudioOpen,
  isHelpOpen,
  onTogglePinOnDrag,
  onUnpinAll,
  onToggleFreeze,
  onFitCamera,
  onZoomIn,
  onZoomOut,
  onToggleStudio,
  onToggleHelp,
}: ViewportToolbarProps) => {
  return (
    <div className="glass-panel viewport-toolbar">
      <div className="flex-row" style={{ gap: '2px' }}>
        <button
          type="button"
          className="btn-icon"
          onClick={onZoomIn}
          title="Zoom in"
          style={{ width: '26px', height: '26px' }}
        >
          <ZoomIn size={14} />
        </button>
        <button
          type="button"
          className="btn-icon"
          onClick={onZoomOut}
          title="Zoom out"
          style={{ width: '26px', height: '26px' }}
        >
          <ZoomOut size={14} />
        </button>
        <button
          type="button"
          className="btn-icon"
          onClick={onFitCamera}
          title="Fit repository in view (F)"
          style={{ width: '26px', height: '26px' }}
        >
          <Maximize2 size={14} />
        </button>
      </div>

      <div className="hud-divider" />

      <div className="pill-group">
        <button
          type="button"
          className={`pill-btn ${pinOnDrag ? 'active' : ''}`}
          onClick={onTogglePinOnDrag}
          title={
            pinOnDrag
              ? 'Pin Drag is active — dragging any node pins it in place (click to disable)'
              : 'Pin Drag is off — click to auto-pin nodes on drag'
          }
        >
          <Pin size={12} />
          Pin Drag
        </button>

        {pinnedCount > 0 && (
          <button
            type="button"
            className="pill-btn"
            onClick={onUnpinAll}
            title={`Unpin all ${pinnedCount} anchored nodes`}
            style={{ color: '#fbbf24' }}
          >
            <PinOff size={12} />
            {pinnedCount}
          </button>
        )}

        <button
          type="button"
          className={`pill-btn ${freezePhysics ? 'active' : ''}`}
          onClick={onToggleFreeze}
          title={freezePhysics ? 'Resume layout physics' : 'Freeze all nodes in current positions'}
        >
          {freezePhysics ? <Lock size={12} /> : <Unlock size={12} />}
          {freezePhysics ? 'Frozen' : 'Live'}
        </button>
      </div>

      <div className="hud-divider" />

      <button
        type="button"
        className={`pill-btn ${isStudioOpen ? 'active' : ''}`}
        onClick={onToggleStudio}
        title="3D Layout & Architecture Settings"
      >
        <SlidersHorizontal size={12} />
        Studio
      </button>

      <button
        type="button"
        className={`btn-icon ${isHelpOpen ? 'active' : ''}`}
        onClick={onToggleHelp}
        title="Controls and shortcuts"
        style={{ width: '26px', height: '26px' }}
      >
        <HelpCircle size={14} />
      </button>
    </div>
  );
};
