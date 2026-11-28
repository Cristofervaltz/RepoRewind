import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { FastForward, GitBranch, Pause, Play, Rewind, Tag } from 'lucide-react';
import type { Commit, GitRef, PlaybackSpeed } from '../types';

interface TimelineBarProps {
  commits: Commit[];
  refs: GitRef[];
  currentCommitIdx: number;
  isPlaying: boolean;
  playbackSpeed: PlaybackSpeed;
  onChangeSpeed: (speed: PlaybackSpeed) => void;
  onJumpToCommit: (idx: number) => void;
  onScrubCommit: (idx: number) => void;
  onTogglePlay: () => void;
}

const SPEEDS: PlaybackSpeed[] = [0.5, 1, 2, 5];

export const TimelineBar = ({
  commits,
  refs,
  currentCommitIdx,
  isPlaying,
  playbackSpeed,
  onChangeSpeed,
  onJumpToCommit,
  onScrubCommit,
  onTogglePlay,
}: TimelineBarProps) => {
  const [hoveredMarkerIdx, setHoveredMarkerIdx] = useState<number | null>(null);

  const sparklinePath = useMemo(() => {
    if (commits.length === 0) return '';
    const bins = Math.min(80, commits.length);
    const counts = new Array<number>(bins).fill(0);

    for (let i = 0; i < commits.length; i++) {
      const bin = Math.min(bins - 1, Math.floor((i / commits.length) * bins));
      counts[bin] += Math.max(1, commits[i].changes.length);
    }

    const maxVal = Math.max(1, ...counts);
    const width = 100;
    const height = 20;

    const points = counts.map((val, idx) => {
      const x = bins === 1 ? 50 : (idx / (bins - 1)) * width;
      const y = height - Math.max(2, (val / maxVal) * (height - 2));
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    });

    return `M 0,${height} L ${points.join(' L ')} L ${width},${height} Z`;
  }, [commits]);

  const refMarkers = useMemo(() => {
    if (commits.length <= 1 || refs.length === 0) return [];
    const hashToIdx = new Map<string, number>();
    commits.forEach((c, i) => hashToIdx.set(c.hash, i));

    const grouped = new Map<number, GitRef[]>();
    for (const ref of refs) {
      const idx = hashToIdx.get(ref.hash);
      if (idx === undefined) continue;
      const list = grouped.get(idx) || [];
      list.push(ref);
      grouped.set(idx, list);
    }

    return [...grouped.entries()].map(([idx, groupRefs]) => ({
      idx,
      pct: (idx / (commits.length - 1)) * 100,
      hasTag: groupRefs.some((r) => r.kind === 'tag'),
      refs: groupRefs,
      label: groupRefs.map((r) => `[${r.kind}] ${r.name}`).join(', '),
    }));
  }, [commits, refs]);

  const hoveredMarker =
    hoveredMarkerIdx !== null ? refMarkers.find((m) => m.idx === hoveredMarkerIdx) : null;

  return (
    <div className="panel-bottom-wrap">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="glass-panel panel-bottom flex-row"
      >
      <div className="flex-row" style={{ gap: '6px', flexShrink: 0 }}>
        <button
          className="btn-icon"
          onClick={() => onJumpToCommit(0)}
          title="Jump to first commit"
          style={{ width: '28px', height: '28px' }}
        >
          <Rewind size={15} />
        </button>
        <button
          className="btn-icon active"
          onClick={onTogglePlay}
          title="Play / Pause (Space)"
          style={{ width: '32px', height: '32px' }}
        >
          {isPlaying ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button
          className="btn-icon"
          onClick={() => onJumpToCommit(Math.max(0, commits.length - 1))}
          title="Jump to latest commit"
          style={{ width: '28px', height: '28px' }}
        >
          <FastForward size={15} />
        </button>

        <div className="pill-group" style={{ marginLeft: '2px' }}>
          {SPEEDS.map((spd) => (
            <button
              key={spd}
              type="button"
              className={`pill-btn ${playbackSpeed === spd ? 'active' : ''}`}
              onClick={() => onChangeSpeed(spd)}
              style={{ height: '24px', padding: '0 6px' }}
            >
              {spd}x
            </button>
          ))}
        </div>
      </div>

      <div className="slider-container">
        <div className="timeline-track-wrap">
          {hoveredMarker && (
            <div
              className="text-xs"
              style={{
                position: 'absolute',
                bottom: '30px',
                left: `${hoveredMarker.pct}%`,
                transform: 'translateX(-50%)',
                background: 'rgba(10, 12, 18, 0.96)',
                border: '1px solid var(--color-glass-border)',
                borderRadius: '6px',
                padding: '4px 8px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                whiteSpace: 'nowrap',
                zIndex: 5,
                pointerEvents: 'none',
              }}
            >
              {hoveredMarker.refs.map((r) => (
                <span
                  key={`${r.kind}:${r.name}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px',
                    color: r.kind === 'tag' ? '#ffc832' : '#00ffcc',
                  }}
                >
                  {r.kind === 'tag' ? <Tag size={11} /> : <GitBranch size={11} />}
                  {r.name}
                </span>
              ))}
            </div>
          )}

          {sparklinePath && (
            <svg
              className="timeline-sparkline"
              viewBox="0 0 100 20"
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient id="rr-spark" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#00ffcc" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#00ffcc" stopOpacity="0.03" />
                </linearGradient>
              </defs>
              <path d={sparklinePath} fill="url(#rr-spark)" />
            </svg>
          )}

          {refMarkers.map((marker) => (
            <button
              key={marker.idx}
              type="button"
              className="timeline-ref-marker"
              style={{
                left: `${marker.pct}%`,
                background: marker.hasTag ? '#ffc832' : '#00ffcc',
              }}
              aria-label={marker.label}
              onMouseEnter={() => setHoveredMarkerIdx(marker.idx)}
              onMouseLeave={() => setHoveredMarkerIdx(null)}
              onFocus={() => setHoveredMarkerIdx(marker.idx)}
              onBlur={() => setHoveredMarkerIdx(null)}
              onClick={() => onScrubCommit(marker.idx)}
            />
          ))}

          <input
            type="range"
            min="0"
            max={Math.max(0, commits.length - 1)}
            value={currentCommitIdx}
            onChange={(e) => onScrubCommit(Number(e.target.value))}
            className="timeline-slider"
          />
        </div>

        <div className="timeline-labels">
          <span>
            {commits.length > 0 ? new Date(commits[0].date).toLocaleDateString() : 'Start'}
          </span>
          <span style={{ color: 'var(--color-primary-500)', fontWeight: 700 }}>
            {commits.length > 0 ? `${currentCommitIdx + 1} / ${commits.length}` : '0 / 0'}
          </span>
          <span>
            {commits.length > 0
              ? new Date(commits[commits.length - 1].date).toLocaleDateString()
              : 'Today'}
          </span>
        </div>
      </div>
      </motion.div>
    </div>
  );
};
