import { AnimatePresence, motion } from 'framer-motion';
import { Info, X } from 'lucide-react';

interface LegendProps {
  showLegend: boolean;
  onShow: () => void;
  onHide: () => void;
}

export const Legend = ({ showLegend, onShow, onHide }: LegendProps) => {
  return (
    <>
      <AnimatePresence>
        {showLegend && (
          <motion.div
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 50 }}
            transition={{ duration: 0.5 }}
            className="glass-panel"
            style={{
              position: 'absolute',
              top: 'var(--space-4)',
              right: 'var(--space-4)',
              zIndex: 10,
              padding: '16px 20px',
              width: '220px',
              gap: '12px',
            }}
          >
            <div className="flex-between">
              <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Legend</span>
              <button
                className="btn-icon"
                onClick={onHide}
                style={{ width: '24px', height: '24px' }}
              >
                <X size={14} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '12px',
                    height: '12px',
                    borderRadius: '50%',
                    background: '#ffc832',
                    boxShadow: '0 0 8px #ffc832',
                  }}
                />
                <span className="text-xs">Root (repo name)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '12px',
                    height: '12px',
                    borderRadius: '50%',
                    background: '#b200ff',
                    boxShadow: '0 0 8px #b200ff',
                  }}
                />
                <span className="text-xs">Folder — click to collapse</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '12px',
                    height: '12px',
                    borderRadius: '50%',
                    background: '#ff6432',
                    boxShadow: '0 0 8px #ff6432',
                  }}
                />
                <span className="text-xs">Collapsed folder</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '12px',
                    height: '12px',
                    borderRadius: '50%',
                    background: '#00ffcc',
                    boxShadow: '0 0 8px #00ffcc',
                  }}
                />
                <span className="text-xs">File — click to view</span>
              </div>
            </div>
            <div
              className="text-xs text-muted"
              style={{
                borderTop: '1px solid rgba(255,255,255,0.08)',
                paddingTop: '8px',
                lineHeight: '1.5',
              }}
            >
              🖱️ Drag to rotate • Scroll to zoom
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
            top: 'var(--space-4)',
            right: 'var(--space-4)',
            zIndex: 10,
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.1)',
          }}
          title="Show legend"
        >
          <Info size={18} />
        </button>
      )}
    </>
  );
};
