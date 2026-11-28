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
      <button
        type="button"
        className="btn-icon"
        onClick={onZoomIn}
        title="Zoom in"
        style={{ width: '30px', height: '30px' }}
      >
        <ZoomIn size={15} />
      </button>
      <button
        type="button"
        className="btn-icon"
        onClick={onZoomOut}
        title="Zoom out"
        style={{ width: '30px', height: '30px' }}
      >
        <ZoomOut size={15} />
      </button>
      <button
        type="button"
        className="btn-icon"
        onClick={onFitCamera}
        title="Fit repository in view (F)"
        style={{ width: '30px', height: '30px' }}
      >
        <Maximize2 size={15} />
      </button>

      <div style={{ width: '1px', height: '18px', background: 'var(--color-glass-border)' }} />

      <button
        type="button"
        className={`pill-btn ${pinOnDrag ? 'active' : ''}`}
        onClick={onTogglePinOnDrag}
        title="When active, dragging any node pins it in place"
      >
        <Pin size={12} />
        {pinOnDrag ? 'Pin Drag: On' : 'Pin Drag: Off'}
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
        style={{ width: '28px', height: '28px' }}
      >
        <HelpCircle size={15} />
      </button>
    </div>
  );
};
