import type { RefObject } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FileCode, Folder, MousePointerClick, User } from 'lucide-react';
import type { GraphNode } from '../types';

interface HoverTooltipProps {
  tooltipRef: RefObject<HTMLDivElement>;
  hoverNode: GraphNode | null;
}

export const HoverTooltip = ({ tooltipRef, hoverNode }: HoverTooltipProps) => {
  return (
    <div
      ref={tooltipRef}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        pointerEvents: 'none',
        zIndex: 100,
        willChange: 'transform',
      }}
    >
      <AnimatePresence>
        {hoverNode && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.15 }}
            className="hover-tooltip glass-panel"
            style={{
              padding: '12px 16px',
              width: '300px',
              gap: '8px',
            }}
          >
            <div className="flex-row" style={{ gap: '8px' }}>
              {hoverNode.group === 1 ? (
                <Folder size={18} color="#b200ff" />
              ) : (
                <FileCode size={18} color="#00ffcc" />
              )}
              <span style={{ fontWeight: 600, wordBreak: 'break-all' }}>
                {hoverNode.name}
                {hoverNode.isCollapsed && hoverNode.hiddenCount
                  ? ` (${hoverNode.hiddenCount})`
                  : ''}
              </span>
            </div>
            <div
              className="text-xs"
              style={{
                color: 'var(--color-neutral-300)',
                fontFamily: 'var(--font-mono)',
                wordBreak: 'break-all',
              }}
            >
              {hoverNode.id === 'ROOT' ? '/' : hoverNode.id}
            </div>

            {hoverNode.status && (
              <div
                style={{
                  marginTop: '2px',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  fontSize: '12px',
                  fontWeight: 600,
                  color:
                    hoverNode.status === 'A'
                      ? '#4ade80'
                      : hoverNode.status === 'D'
                        ? '#f87171'
                        : hoverNode.status === 'M'
                          ? '#fbbf24'
                          : '#60a5fa',
                  backgroundColor:
                    hoverNode.status === 'A'
                      ? 'rgba(74,222,128,0.15)'
                      : hoverNode.status === 'D'
                        ? 'rgba(248,113,113,0.15)'
                        : hoverNode.status === 'M'
                          ? 'rgba(251,191,36,0.15)'
                          : 'rgba(96,165,250,0.15)',
                  display: 'inline-block',
                  alignSelf: 'flex-start',
                }}
              >
                {hoverNode.status === 'A'
                  ? '[+] Added'
                  : hoverNode.status === 'D'
                    ? '[-] Removed / Deleted'
                    : hoverNode.status === 'M'
                      ? '[*] Modified'
                      : '[R] Renamed'}
              </div>
            )}

            {hoverNode.group === 2 && (hoverNode.language || hoverNode.churnCount !== undefined) && (
              <div
                className="text-xs"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '6px',
                  color: 'var(--color-neutral-200)',
                }}
              >
                {hoverNode.language && (
                  <span className="badge" style={{ padding: '2px 8px', textTransform: 'none' }}>
                    {hoverNode.language}
                  </span>
                )}
                {hoverNode.churnCount !== undefined && (
                  <span className="badge" style={{ padding: '2px 8px', textTransform: 'none' }}>
                    {hoverNode.churnCount} edits
                  </span>
                )}
                {hoverNode.primaryAuthor && (
                  <span
                    className="badge"
                    style={{
                      padding: '2px 8px',
                      textTransform: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <User size={11} />
                    {hoverNode.primaryAuthor}
                    {hoverNode.authorCount && hoverNode.authorCount > 1
                      ? ` (+${hoverNode.authorCount - 1})`
                      : ' (Bus factor: 1)'}
                  </span>
                )}
              </div>
            )}

            <div
              style={{
                marginTop: '2px',
                padding: '6px 10px',
                background: 'rgba(255,255,255,0.05)',
                borderRadius: '6px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <MousePointerClick size={14} color="#00ffcc" style={{ flexShrink: 0 }} />
              <span className="text-xs" style={{ color: '#fff', fontWeight: 500 }}>
                {hoverNode.id === 'ROOT'
                  ? 'Repository root'
                  : hoverNode.group === 1
                    ? hoverNode.isCollapsed
                      ? `Click to expand (${hoverNode.hiddenCount || 0} hidden)`
                      : 'Click to collapse folder'
                    : 'Click to view file contents'}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
