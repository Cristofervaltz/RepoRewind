import { motion } from 'framer-motion';
import { FastForward, Pause, Play, Rewind } from 'lucide-react';
import type { Commit } from '../types';

interface TimelineBarProps {
  commits: Commit[];
  currentCommitIdx: number;
  isPlaying: boolean;
  onJumpToCommit: (idx: number) => void;
  onScrubCommit: (idx: number) => void;
  onTogglePlay: () => void;
}

export const TimelineBar = ({
  commits,
  currentCommitIdx,
  isPlaying,
  onJumpToCommit,
  onScrubCommit,
  onTogglePlay,
}: TimelineBarProps) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 50 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.8, delay: 0.2 }}
      className="glass-panel panel-bottom flex-row"
    >
      <div className="flex-row">
        <button className="btn-icon" onClick={() => onJumpToCommit(0)}>
          <Rewind size={20} />
        </button>
        <button className="btn-icon active" onClick={onTogglePlay}>
          {isPlaying ? <Pause size={20} /> : <Play size={20} />}
        </button>
        <button className="btn-icon" onClick={() => onJumpToCommit(commits.length - 1)}>
          <FastForward size={20} />
        </button>
      </div>
      <div className="slider-container">
        <input
          type="range"
          min="0"
          max={Math.max(0, commits.length - 1)}
          value={currentCommitIdx}
          onChange={(e) => onScrubCommit(Number(e.target.value))}
          className="timeline-slider"
        />
        <div className="timeline-labels">
          <span>{commits.length > 0 ? new Date(commits[0].date).toLocaleDateString() : 'Start'}</span>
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
