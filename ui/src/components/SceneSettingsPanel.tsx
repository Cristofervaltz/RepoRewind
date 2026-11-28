import { Pin, PinOff, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { LayoutMode, SceneSettings } from '../types';

interface SceneSettingsPanelProps {
  isOpen: boolean;
  settings: SceneSettings;
  pinnedCount: number;
  onChange: (next: SceneSettings) => void;
  onPinAllVisible: () => void;
  onUnpinAll: () => void;
  onResetDefaults: () => void;
  onClose: () => void;
}

const LAYOUT_OPTIONS: { id: LayoutMode; label: string }[] = [
  { id: 'free', label: 'Galaxy' },
  { id: 'radialout', label: 'Radial' },
  { id: 'td', label: 'Top-Down' },
  { id: 'lr', label: 'Left-Right' },
];

export const SceneSettingsPanel = ({
  isOpen,
  settings,
  pinnedCount,
  onChange,
  onPinAllVisible,
  onUnpinAll,
  onResetDefaults,
  onClose,
}: SceneSettingsPanelProps) => {
  if (!isOpen) return null;

  return (
    <div className="glass-panel studio-popover">
      <div className="flex-between">
        <div className="flex-row" style={{ gap: '6px' }}>
          <SlidersHorizontal size={15} color="#00ffcc" />
          <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>3D Architecture Studio</span>
        </div>
        <button
          type="button"
          className="btn-icon"
          onClick={onClose}
          style={{ width: '24px', height: '24px' }}
          aria-label="Close studio"
        >
          <X size={14} />
        </button>
      </div>

      {/* Layout Presets */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <span className="text-xs text-muted" style={{ fontWeight: 600 }}>
          LAYOUT MODE
        </span>
        <div className="pill-group" style={{ width: '100%', justifyContent: 'space-between' }}>
          {LAYOUT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`pill-btn ${settings.layoutMode === opt.id ? 'active' : ''}`}
              onClick={() => onChange({ ...settings, layoutMode: opt.id })}
              style={{ flex: 1, justifyContent: 'center', padding: '4px 6px' }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Physics & Visual Sliders */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div className="flex-between text-xs">
            <span className="text-muted">Cluster Spread</span>
            <span className="text-mono">{settings.spread}</span>
          </div>
          <input
            type="range"
            min="15"
            max="85"
            value={settings.spread}
            onChange={(e) => onChange({ ...settings, spread: Number(e.target.value) })}
            className="studio-slider"
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div className="flex-between text-xs">
            <span className="text-muted">Branch Length</span>
            <span className="text-mono">{settings.linkDistance}</span>
          </div>
          <input
            type="range"
            min="10"
            max="65"
            value={settings.linkDistance}
            onChange={(e) => onChange({ ...settings, linkDistance: Number(e.target.value) })}
            className="studio-slider"
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div className="flex-between text-xs">
            <span className="text-muted">Spot Scale</span>
            <span className="text-mono">{settings.nodeScale.toFixed(1)}x</span>
          </div>
          <input
            type="range"
            min="0.6"
            max="1.8"
            step="0.1"
            value={settings.nodeScale}
            onChange={(e) => onChange({ ...settings, nodeScale: Number(e.target.value) })}
            className="studio-slider"
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div className="flex-between text-xs">
            <span className="text-muted">Link Brightness</span>
            <span className="text-mono">{Math.round(settings.linkOpacity * 100)}%</span>
          </div>
          <input
            type="range"
            min="0.15"
            max="0.95"
            step="0.05"
            value={settings.linkOpacity}
            onChange={(e) => onChange({ ...settings, linkOpacity: Number(e.target.value) })}
            className="studio-slider"
          />
        </div>
      </div>

      {/* Node Pinning Actions */}
      <div
        style={{
          borderTop: '1px solid var(--color-glass-border)',
          paddingTop: '10px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        <div className="flex-between text-xs">
          <span className="text-muted">Pinned Nodes (saved per repo)</span>
          <span className="text-mono" style={{ color: 'var(--color-primary-500)' }}>
            {pinnedCount}
          </span>
        </div>

        <div className="flex-row" style={{ gap: '6px' }}>
          <button
            type="button"
            className="btn"
            style={{ flex: 1, padding: '7px 8px', fontSize: '0.76rem' }}
            onClick={onPinAllVisible}
          >
            <Pin size={13} /> Pin All
          </button>
          <button
            type="button"
            className="btn"
            style={{ flex: 1, padding: '7px 8px', fontSize: '0.76rem' }}
            onClick={onUnpinAll}
            disabled={pinnedCount === 0}
          >
            <PinOff size={13} /> Unpin All
          </button>
        </div>

        <button
          type="button"
          className="btn"
          style={{ width: '100%', padding: '7px 8px', fontSize: '0.76rem' }}
          onClick={onResetDefaults}
        >
          <RotateCcw size={13} /> Reset Studio Defaults
        </button>
      </div>
    </div>
  );
};
