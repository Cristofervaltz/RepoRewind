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
  checkoutState?: CheckoutState;
  error?: string;
}

export interface ToastItem {
  id: number;
  type: 'info' | 'success' | 'error' | 'warning';
  message: string;
}

export interface GraphNodeData {
  id: string;
  name: string;
  group: 1 | 2;
  depth: number;
  isCollapsed?: boolean;
  isFaded?: boolean;
  status?: string | null;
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
