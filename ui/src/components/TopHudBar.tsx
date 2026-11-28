import { Activity, GitCompare, Palette, Square, Tags, Video } from 'lucide-react';
import type { ColorMode, LabelMode } from '../types';

interface TopHudBarProps {
  colorMode: ColorMode;
  onChangeColorMode: (mode: ColorMode) => void;
  labelMode: LabelMode;
  onCycleLabelMode: () => void;
  commitPulse: boolean;
  onTogglePulse: () => void;
  compareEnabled: boolean;
  onToggleCompare: () => void;
  isRecording: boolean;
  onToggleRecord: () => void;
  layoutClass?: string;
}

const MODES: { id: ColorMode; label: string }[] = [
  { id: 'structure', label: 'Structure' },
  { id: 'languages', label: 'Languages' },
  { id: 'hotspots', label: 'Hotspots' },
  { id: 'authors', label: 'Authors' },
];

const LABEL_MODE_TITLES: Record<LabelMode, string> = {
  auto: 'Labels: Auto (distance LOD)',
  none: 'Labels: Hidden',
  all: 'Labels: All',
};

export const TopHudBar = ({
  colorMode,
  onChangeColorMode,
  labelMode,
  onCycleLabelMode,
  commitPulse,
  onTogglePulse,
  compareEnabled,
  onToggleCompare,
  isRecording,
  onToggleRecord,
  layoutClass = '',
}: TopHudBarProps) => {
  return (
    <div className={`glass-panel panel-top-hud ${layoutClass}`.trim()}>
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
        className={`pill-btn ${labelMode !== 'none' ? 'active' : ''}`}
        onClick={onCycleLabelMode}
        title={`${LABEL_MODE_TITLES[labelMode]} (click to cycle)`}
        style={{ border: '1px solid var(--color-glass-border)', padding: '5px 10px' }}
      >
        <Tags size={13} />
        {labelMode === 'auto' ? 'Labels: Auto' : labelMode === 'none' ? 'Labels: Off' : 'Labels: All'}
      </button>

      <button
        type="button"
        className={`pill-btn ${commitPulse ? 'active' : ''}`}
        onClick={onTogglePulse}
        title="Pulse changed files and links when stepping commits"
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
        title={isRecording ? 'Stop WebM recording and download' : 'Record 3D canvas as WebM timelapse'}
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
