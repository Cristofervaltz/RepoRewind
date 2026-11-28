import type { LinkObject, NodeObject } from 'react-force-graph-3d';
import type * as THREE from 'three';

export interface FileChange {
  status: string;
  path: string;
  oldPath?: string;
}

export interface Commit {
  hash: string;
  author: string;
  date: string;
  message: string;
  changes: FileChange[];
}

export interface GitRef {
  name: string;
  kind: 'branch' | 'tag';
  hash: string;
}

export interface CheckoutState {
  available: boolean;
  isDetached: boolean;
  currentBranch: string | null;
  currentHash: string | null;
  originalRef: string | null;
  originalIsBranch: boolean;
  isDirty: boolean;
}

export interface RepoHistoryResponse {
  hasRepo?: boolean;
  repoName?: string;
  commits?: Commit[];
  baseFiles?: string[];
  refs?: GitRef[];
  checkoutState?: CheckoutState;
  error?: string;
}

export interface ToastItem {
  id: number;
  type: 'info' | 'success' | 'error' | 'warning';
  message: string;
}

export type ColorMode = 'structure' | 'languages' | 'hotspots' | 'authors';

export type LabelMode = 'auto' | 'none' | 'all';

export type LayoutMode = 'free' | 'td' | 'lr' | 'radialout';

export interface SceneSettings {
  layoutMode: LayoutMode;
  pinOnDrag: boolean;
  freezePhysics: boolean;
  spread: number; // 15..85 (maps to charge strength & distanceMax)
  linkDistance: number; // 10..65
  nodeScale: number; // 0.6..1.8
  linkOpacity: number; // 0.15..0.95
}

export interface NodePosition {
  x: number;
  y: number;
  z: number;
}

export type PlaybackSpeed = 0.5 | 1 | 2 | 5;

export interface RecentRepo {
  type: 'local' | 'github';
  target: string;
  name: string;
  lastOpened: number;
}

export type AiProvider = 'webgpu' | 'ollama' | 'openai';

export interface AiSettings {
  provider: AiProvider;
  ollamaUrl: string;
  ollamaModel: string;
  openaiUrl: string;
  openaiModel: string;
  openaiKey: string;
}

export interface CompareState {
  enabled: boolean;
  idxA: number;
  idxB: number;
}

export interface GraphNodeData {
  id: string;
  name: string;
  group: 1 | 2;
  depth: number;
  isCollapsed?: boolean;
  isPinned?: boolean;
  isFaded?: boolean;
  status?: string | null;
  hiddenCount?: number;
  customColor?: string | null;
  sizeBoost?: number;
  language?: string;
  churnCount?: number;
  primaryAuthor?: string;
  authorCount?: number;
  __threeObj?: THREE.Object3D;
}

export type GraphNode = NodeObject<GraphNodeData>;

export interface GraphLinkData {
  source: string | GraphNode;
  target: string | GraphNode;
}

export type GraphLink = LinkObject<GraphNodeData, GraphLinkData>;

export interface RepoGraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

export interface DesktopAPI {
  isDesktop: boolean;
  getDroppedPath: (file: File) => string;
}

declare global {
  interface Window {
    desktopAPI?: DesktopAPI;
  }
}
