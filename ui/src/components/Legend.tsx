import { AnimatePresence, motion } from 'framer-motion';
import { Info, Keyboard, MousePointerClick, X } from 'lucide-react';
import type { ColorMode } from '../types';

interface LegendProps {
  showLegend: boolean;
  colorMode: ColorMode;
  compareEnabled: boolean;
  topAuthors: { name: string; color: string; count: number }[];
  onShow: () => void;
  onHide: () => void;
}

const Dot = ({ color }: { color: string }) => (
  <div
    style={{
      width: '8px',
      height: '8px',
      borderRadius: '50%',
      background: color,
      boxShadow: `0 0 6px ${color}`,
      flexShrink: 0,
    }}
  />
);

export const Legend = ({
  showLegend,
  colorMode,
  compareEnabled,
  topAuthors,
  onShow,
  onHide,
}: LegendProps) => {
  return (
    <>
      <AnimatePresence>
        {showLegend && (
          <motion.div
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={{ duration: 0.18 }}
            className="glass-panel panel-legend"
          >
            <div className="flex-between">
              <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                {compareEnabled
                  ? 'Compare Legend'
                  : colorMode === 'structure'
                    ? 'Legend'
                    : colorMode === 'languages'
                      ? 'Languages'
                      : colorMode === 'hotspots'
                        ? 'Hotspots (Churn)'
                        : 'Authors (Bus Factor)'}
              </span>
              <button
                className="btn-icon"
                onClick={onHide}
                style={{ width: '24px', height: '24px' }}
                aria-label="Hide legend"
              >
                <X size={14} />
              </button>
            </div>

            {compareEnabled ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#4ade80" />
                  <span className="text-xs">Added in Target B</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#fbbf24" />
                  <span className="text-xs">Modified A to B</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#f87171" />
                  <span className="text-xs">Removed from A</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#00ffcc" />
                  <span className="text-xs">Unchanged file</span>
                </div>
              </div>
            ) : colorMode === 'structure' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#ffc832" />
                  <span className="text-xs">Root (repo name)</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#b200ff" />
                  <span className="text-xs">Folder: click to collapse</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#ff6432" />
                  <span className="text-xs">Collapsed folder</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#00ffcc" />
                  <span className="text-xs">File: click to view</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#4ade80" />
                  <span className="text-xs">Added / Modified / Renamed</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <div
                    style={{
                      width: '9px',
                      height: '9px',
                      borderRadius: '50%',
                      border: '1.5px dashed #ffd666',
                      flexShrink: 0,
                    }}
                  />
                  <span className="text-xs">Pinned node</span>
                </div>
              </div>
            ) : colorMode === 'languages' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#38bdf8" />
                  <span className="text-xs">TypeScript / TSX</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#facc15" />
                  <span className="text-xs">JavaScript / JSX</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#34d399" />
                  <span className="text-xs">Python / Shell</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#f472b6" />
                  <span className="text-xs">CSS / SCSS</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#a78bfa" />
                  <span className="text-xs">JSON / YAML</span>
                </div>
              </div>
            ) : colorMode === 'hotspots' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#38bdf8" />
                  <span className="text-xs">Cold (0-1 edits)</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#2dd4bf" />
                  <span className="text-xs">Low churn</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#facc15" />
                  <span className="text-xs">Medium churn</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#fb923c" />
                  <span className="text-xs">Warm hotspot</span>
                </div>
                <div className="flex-row" style={{ gap: '8px' }}>
                  <Dot color="#ef4444" />
                  <span className="text-xs">High churn hotspot</span>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {topAuthors.slice(0, 6).map((author) => (
                  <div key={author.name} className="flex-row" style={{ gap: '8px' }}>
                    <Dot color={author.color} />
                    <span
                      className="text-xs"
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {author.name} ({author.count})
                    </span>
                  </div>
                ))}
                {topAuthors.length === 0 && (
                  <span className="text-xs text-muted">No author metrics yet</span>
                )}
              </div>
            )}

            <div
              className="text-xs text-muted"
              style={{
                borderTop: '1px solid rgba(255,255,255,0.08)',
                paddingTop: '7px',
                display: 'flex',
                flexDirection: 'column',
                gap: '3px',
                fontSize: '0.7rem',
              }}
            >
              <div className="flex-row" style={{ gap: '6px' }}>
                <MousePointerClick size={11} color="#00ffcc" style={{ flexShrink: 0 }} />
                <span>Orbit, pan, drag-to-pin</span>
              </div>
              <div className="flex-row" style={{ gap: '6px' }}>
                <Keyboard size={11} color="#00ffcc" style={{ flexShrink: 0 }} />
                <span>Space, Left/Right, F, /</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!showLegend && (
        <button
          className="btn-icon"
          onClick={onShow}
          style={{
            position: 'absolute',
            top: 'var(--hud-edge)',
            right: 'var(--hud-edge)',
            zIndex: 12,
            background: 'rgba(13, 16, 24, 0.78)',
            border: '1px solid var(--color-glass-border)',
          }}
          title="Show legend"
        >
          <Info size={16} />
        </button>
      )}
    </>
  );
};
