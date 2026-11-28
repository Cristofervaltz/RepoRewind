import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from 'lucide-react';
import type { ToastItem } from '../types';

interface ToastProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

const toneMap = {
  info: { color: '#60a5fa', border: 'rgba(96, 165, 250, 0.35)', Icon: Info },
  success: { color: '#4ade80', border: 'rgba(74, 222, 128, 0.35)', Icon: CheckCircle2 },
  warning: { color: '#fbbf24', border: 'rgba(251, 191, 36, 0.35)', Icon: AlertTriangle },
  error: { color: '#f87171', border: 'rgba(248, 113, 113, 0.35)', Icon: AlertCircle },
};

export const ToastContainer = ({ toasts, onDismiss }: ToastProps) => {
  return (
    <div
      style={{
        position: 'fixed',
        top: '62px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 10000,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '8px',
        maxWidth: '400px',
        pointerEvents: 'none',
      }}
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          const { color, border, Icon } = toneMap[toast.type];
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ duration: 0.16 }}
              className="glass-panel"
              style={{
                pointerEvents: 'auto',
                padding: '12px 16px',
                borderRadius: '12px',
                border: `1px solid ${border}`,
                background: 'rgba(12, 16, 24, 0.92)',
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: '10px',
              }}
            >
              <Icon size={18} color={color} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span style={{ fontSize: '0.85rem', color: '#eaeaea', lineHeight: 1.4, flex: 1 }}>
                {toast.message}
              </span>
              <button
                className="btn-icon"
                onClick={() => onDismiss(toast.id)}
                style={{ width: '22px', height: '22px', flexShrink: 0 }}
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
