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
        <Palette size={13} color="#00ffcc" style={{ marginLeft: '2px' }} />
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

      <div className="hud-divider" />

      <div className="pill-group">
        <button
          type="button"
          className={`pill-btn ${labelMode !== 'none' ? 'active' : ''}`}
          onClick={onCycleLabelMode}
          title={`${LABEL_MODE_TITLES[labelMode]} (click to cycle)`}
        >
          <Tags size={12} />
          {labelMode === 'auto' ? 'Labels: Auto' : labelMode === 'none' ? 'Labels: Off' : 'Labels: All'}
        </button>

        <button
          type="button"
          className={`pill-btn ${commitPulse ? 'active' : ''}`}
          onClick={onTogglePulse}
          title="Pulse changed files and links when stepping commits"
        >
          <Activity size={12} />
          Pulse
        </button>
      </div>

      <div className="hud-divider" />

      <div className="pill-group">
        <button
          type="button"
          className={`pill-btn ${compareEnabled ? 'active' : ''}`}
          onClick={onToggleCompare}
          title="Compare architecture between two commits"
        >
          <GitCompare size={12} />
          Compare
        </button>

        <button
          type="button"
          className="pill-btn"
          onClick={onToggleRecord}
          title={isRecording ? 'Stop WebM recording and download' : 'Record 3D canvas as WebM timelapse'}
          style={{
            background: isRecording ? 'rgba(248, 113, 113, 0.2)' : undefined,
            color: isRecording ? '#fca5a5' : undefined,
            boxShadow: isRecording ? 'inset 0 0 0 1px rgba(248, 113, 113, 0.55)' : undefined,
          }}
        >
          {isRecording ? <Square size={11} fill="#f87171" /> : <Video size={12} />}
          {isRecording ? 'Stop REC' : 'REC WebM'}
        </button>
      </div>
    </div>
  );
};
