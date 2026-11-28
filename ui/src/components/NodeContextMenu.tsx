import { useEffect, useRef } from 'react';
import {
  Crosshair,
  FileCode,
  Folder,
  FolderMinus,
  FolderOpen,
  Pin,
  PinOff,
} from 'lucide-react';
import type { GraphNode } from '../types';

export interface NodeContextMenuState {
  node: GraphNode;
  x: number;
  y: number;
}

interface NodeContextMenuProps {
  menu: NodeContextMenuState | null;
  onClose: () => void;
  onTogglePin: (node: GraphNode) => void;
  onPinBranch: (node: GraphNode) => void;
  onUnpinBranch: (node: GraphNode) => void;
  onToggleCollapse: (node: GraphNode) => void;
  onInspectFile: (node: GraphNode) => void;
  onFocusNode: (node: GraphNode) => void;
}

export const NodeContextMenu = ({
  menu,
  onClose,
  onTogglePin,
  onPinBranch,
  onUnpinBranch,
  onToggleCollapse,
  onInspectFile,
  onFocusNode,
}: NodeContextMenuProps) => {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const { node, x, y } = menu;
  const clampedX = Math.max(12, Math.min(x, window.innerWidth - 250));
  const clampedY = Math.max(12, Math.min(y, window.innerHeight - 230));
  const isDir = node.group === 1;
  const isRoot = node.id === 'ROOT';

  return (
    <div
      ref={menuRef}
      className="context-menu"
      style={{ left: `${clampedX}px`, top: `${clampedY}px` }}
      role="menu"
    >
      <div
        style={{
          padding: '6px 10px 8px',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          marginBottom: '2px',
          display: 'flex',
          alignItems: 'center',
          gap: '7px',
        }}
      >
        {isDir ? (
          <Folder size={14} color={isRoot ? '#ffc832' : '#b200ff'} style={{ flexShrink: 0 }} />
        ) : (
          <FileCode size={14} color="#00ffcc" style={{ flexShrink: 0 }} />
        )}
        <span
          className="text-xs text-mono"
          style={{
            color: 'var(--color-neutral-100)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {node.name}
        </span>
      </div>

      <button
        type="button"
        className="context-menu-btn"
        onClick={() => {
          onTogglePin(node);
          onClose();
        }}
      >
        {node.isPinned ? <PinOff size={14} color="#fbbf24" /> : <Pin size={14} color="#00ffcc" />}
        <span>{node.isPinned ? 'Unpin Position' : 'Pin Position Here'}</span>
      </button>

      {isDir && (
        <>
          <button
            type="button"
            className="context-menu-btn"
            onClick={() => {
              onPinBranch(node);
              onClose();
            }}
          >
            <Pin size={14} color="#ffc832" />
            <span>Pin Entire Branch</span>
          </button>
          <button
            type="button"
            className="context-menu-btn"
            onClick={() => {
              onUnpinBranch(node);
              onClose();
            }}
          >
            <PinOff size={14} />
            <span>Unpin Branch</span>
          </button>
        </>
      )}

      {isDir && !isRoot && (
        <button
          type="button"
          className="context-menu-btn"
          onClick={() => {
            onToggleCollapse(node);
            onClose();
          }}
        >
          {node.isCollapsed ? <FolderOpen size={14} /> : <FolderMinus size={14} />}
          <span>{node.isCollapsed ? 'Expand Folder' : 'Collapse Folder'}</span>
        </button>
      )}

      {!isDir && (
        <button
          type="button"
          className="context-menu-btn"
          onClick={() => {
            onInspectFile(node);
            onClose();
          }}
        >
          <FileCode size={14} />
          <span>Inspect File / Diff</span>
        </button>
      )}

      <button
        type="button"
        className="context-menu-btn"
        onClick={() => {
          onFocusNode(node);
          onClose();
        }}
      >
        <Crosshair size={14} />
        <span>Focus Camera Here</span>
      </button>
    </div>
  );
};
