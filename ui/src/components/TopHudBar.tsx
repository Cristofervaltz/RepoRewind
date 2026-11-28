import { Activity, GitCompare, Palette, Video, Square } from 'lucide-react';
import type { ColorMode } from '../types';

interface TopHudBarProps {
  colorMode: ColorMode;
  onChangeColorMode: (mode: ColorMode) => void;
  commitPulse: boolean;
  onTogglePulse: () => void;
  compareEnabled: boolean;
  onToggleCompare: () => void;
  isRecording: boolean;
  onToggleRecord: () => void;
}

const MODES: { id: ColorMode; label: string }[] = [
  { id: 'structure', label: 'Structure' },
  { id: 'languages', label: 'Languages' },
  { id: 'hotspots', label: 'Hotspots' },
  { id: 'authors', label: 'Authors' },
];

export const TopHudBar = ({
  colorMode,
  onChangeColorMode,
  commitPulse,
  onTogglePulse,
  compareEnabled,
  onToggleCompare,
  isRecording,
  onToggleRecord,
}: TopHudBarProps) => {
  return (
    <div className="glass-panel panel-top-hud">
      <div className="flex-row" style={{ gap: '6px' }}>
        <Palette size={14} color="#00ffcc" />
        <div className="pill-group">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`pill-btn ${colorMode === m.id ? 'active' : ''}`}
              onClick={() => onChangeColorMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        className={`pill-btn ${commitPulse ? 'active' : ''}`}
        onClick={onTogglePulse}
        title="Pulse changed files & links when stepping commits"
        style={{ border: '1px solid var(--color-glass-border)', padding: '5px 10px' }}
      >
        <Activity size={13} />
        Pulse
      </button>

      <button
        type="button"
        className={`pill-btn ${compareEnabled ? 'active' : ''}`}
        onClick={onToggleCompare}
        title="Compare architecture between two commits"
        style={{ border: '1px solid var(--color-glass-border)', padding: '5px 10px' }}
      >
        <GitCompare size={13} />
        Compare
      </button>

      <button
        type="button"
        className="pill-btn"
        onClick={onToggleRecord}
        title={isRecording ? 'Stop WebM recording & download' : 'Record 3D canvas as WebM timelapse'}
        style={{
          border: isRecording
            ? '1px solid rgba(248, 113, 113, 0.7)'
            : '1px solid var(--color-glass-border)',
          background: isRecording ? 'rgba(248, 113, 113, 0.2)' : 'transparent',
          color: isRecording ? '#fca5a5' : 'var(--color-neutral-200)',
          padding: '5px 10px',
        }}
      >
        {isRecording ? <Square size={12} fill="#f87171" /> : <Video size={13} />}
        {isRecording ? 'Stop REC' : 'REC WebM'}
      </button>
    </div>
  );
};
