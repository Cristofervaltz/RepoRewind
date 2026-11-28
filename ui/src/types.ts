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

export interface RepoHistoryResponse {
  repoName?: string;
  commits?: Commit[];
  baseFiles?: string[];
  error?: string;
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
