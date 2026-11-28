import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { FastForward, Pause, Play, Rewind } from 'lucide-react';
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
      label: groupRefs.map((r) => `${r.kind === 'tag' ? '🏷' : '🌿'} ${r.name}`).join(', '),
    }));
  }, [commits, refs]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 50 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.8, delay: 0.2 }}
      className="glass-panel panel-bottom flex-row"
    >
      <div className="flex-row" style={{ gap: '8px', flexShrink: 0 }}>
        <button
          className="btn-icon"
          onClick={() => onJumpToCommit(0)}
          title="Jump to first commit"
        >
          <Rewind size={18} />
        </button>
        <button
          className="btn-icon active"
          onClick={onTogglePlay}
          title="Play / Pause (Space)"
        >
          {isPlaying ? <Pause size={18} /> : <Play size={18} />}
        </button>
        <button
          className="btn-icon"
          onClick={() => onJumpToCommit(Math.max(0, commits.length - 1))}
          title="Jump to latest commit"
        >
          <FastForward size={18} />
        </button>

        <div className="pill-group">
          {SPEEDS.map((spd) => (
            <button
              key={spd}
              type="button"
              className={`pill-btn ${playbackSpeed === spd ? 'active' : ''}`}
              onClick={() => onChangeSpeed(spd)}
              style={{ padding: '3px 7px' }}
            >
              {spd}x
            </button>
          ))}
        </div>
      </div>

      <div className="slider-container">
        <div className="timeline-track-wrap">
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
              title={marker.label}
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
  );
};
