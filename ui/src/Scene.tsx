import { useRef, useCallback, useEffect } from 'react';
import ForceGraph3D, { type ForceGraphMethods } from 'react-force-graph-3d';
import * as THREE from 'three';
import type { GraphLink, GraphNode, GraphNodeData, GraphLinkData, RepoGraphData } from './types';
import { disposeThreeObject } from './utils/three';

interface SceneProps {
  data: RepoGraphData;
  repoKey: string;
  hasSearchQuery?: boolean;
  selectedFile?: string | null;
  hoveredNodeId?: string | null;
  onNodeClick?: (node: GraphNode) => void;
  onNodeHover?: (node: GraphNode | null) => void;
}

type GlowKind = 'root' | 'folder' | 'collapsed' | 'file' | 'added' | 'modified' | 'renamed';

// Generate a glowing circle texture using Canvas API
const generateGlowTexture = (color: [number, number, number]) => {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, `rgba(${color[0]}, ${color[1]}, ${color[2]}, 1)`);
  gradient.addColorStop(0.4, `rgba(${color[0]}, ${color[1]}, ${color[2]}, 0.6)`);
  gradient.addColorStop(0.7, `rgba(${color[0]}, ${color[1]}, ${color[2]}, 0.15)`);
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);

  return new THREE.CanvasTexture(canvas);
};

// Pre-generate textures (shared across all nodes)
const glowTextures: Record<GlowKind, THREE.CanvasTexture> = {
  root: generateGlowTexture([255, 200, 50]),
  folder: generateGlowTexture([178, 0, 255]),
  collapsed: generateGlowTexture([255, 100, 50]),
  file: generateGlowTexture([0, 255, 204]),
  added: generateGlowTexture([74, 222, 128]),
  modified: generateGlowTexture([251, 191, 36]),
  renamed: generateGlowTexture([96, 165, 250]),
};

const makeMaterialSet = (opacity: number): Record<GlowKind, THREE.SpriteMaterial> => ({
  root: new THREE.SpriteMaterial({ map: glowTextures.root, color: 0xffffff, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  folder: new THREE.SpriteMaterial({ map: glowTextures.folder, color: 0xffffff, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  collapsed: new THREE.SpriteMaterial({ map: glowTextures.collapsed, color: 0xffffff, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  file: new THREE.SpriteMaterial({ map: glowTextures.file, color: 0xffffff, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  added: new THREE.SpriteMaterial({ map: glowTextures.added, color: 0xffffff, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  modified: new THREE.SpriteMaterial({ map: glowTextures.modified, color: 0xffffff, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  renamed: new THREE.SpriteMaterial({ map: glowTextures.renamed, color: 0xffffff, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
});

// Two shared material pools (normal vs faded) so nodes don't stomp each other's opacity during search
const sharedMaterials = {
  normal: makeMaterialSet(1.0),
  faded: makeMaterialSet(0.15),
};

interface LabelOptions {
  text: string;
  textHeight: number;
  color: string;
  fontWeight?: string;
  backgroundColor?: string;
  paddingX?: number;
  paddingY?: number;
  borderRadius?: number;
}

// Single-pass text sprite to avoid three-spritetext redrawing canvas 8x on creation and on every color change
const createLabelSprite = ({
  text,
  textHeight,
  color,
  fontWeight = '400',
  backgroundColor = 'rgba(0,0,0,0.55)',
  paddingX = 12,
  paddingY = 6,
  borderRadius = 8,
}: LabelOptions): THREE.Sprite => {
  const fontSize = 36;
  const safeText = text || ' ';
  const font = `${fontWeight} ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = font;

  const textWidth = Math.ceil(ctx.measureText(safeText).width);
  const width = Math.max(2, textWidth + paddingX * 2);
  const height = Math.max(2, fontSize + paddingY * 2);

  canvas.width = width;
  canvas.height = height;
  ctx.font = font;

  if (backgroundColor) {
    ctx.fillStyle = backgroundColor;
    const r = Math.min(borderRadius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(width - r, 0);
    ctx.quadraticCurveTo(width, 0, width, r);
    ctx.lineTo(width, height - r);
    ctx.quadraticCurveTo(width, height, width - r, height);
    ctx.lineTo(r, height);
    ctx.quadraticCurveTo(0, height, 0, height - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(safeText, width / 2, height / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });

  const sprite = new THREE.Sprite(material);
  const worldHeight = textHeight * (height / fontSize);
  sprite.scale.set(worldHeight * (width / height), worldHeight, 1);
  return sprite;
};

const resolveNodeVisual = (node: GraphNode) => {
  const isRoot = node.id === 'ROOT';
  const isDir = node.group === 1;
  const isCollapsed = Boolean(node.isCollapsed);
  const status = node.status;

  let kind: GlowKind = 'file';
  let glowSize = 10;

  if (isRoot) {
    kind = 'root';
    glowSize = 28;
  } else if (isCollapsed) {
    kind = 'collapsed';
    glowSize = 20;
  } else if (status === 'A') {
    kind = 'added';
    glowSize = isDir ? 20 : 14;
  } else if (status === 'M') {
    kind = 'modified';
    glowSize = isDir ? 20 : 14;
  } else if (status === 'R') {
    kind = 'renamed';
    glowSize = isDir ? 20 : 14;
  } else if (isDir) {
    kind = 'folder';
    glowSize = 18;
  }

  return { isRoot, isDir, isCollapsed, kind, glowSize };
};

export const Scene: React.FC<SceneProps> = ({
  data,
  repoKey,
  hasSearchQuery = false,
  selectedFile = null,
  hoveredNodeId = null,
  onNodeClick,
  onNodeHover,
}) => {
  const fgRef = useRef<ForceGraphMethods<GraphNode, GraphLink> | undefined>(undefined);
  const hasZoomedRef = useRef(false);
  const totalNodesRef = useRef(0);
  totalNodesRef.current = data?.nodes?.length || 0;

  // Only auto-fit camera when switching to a newly loaded repository
  useEffect(() => {
    hasZoomedRef.current = false;
  }, [repoKey]);

  const computeLabelVisible = useCallback(
    (node: GraphNode, totalNodes: number) => {
      if (totalNodes <= 120) return true;
      if (node.id === 'ROOT' || node.isCollapsed || Boolean(node.status)) return true;
      if (node.id === selectedFile || node.id === hoveredNodeId) return true;
      if (hasSearchQuery && !node.isFaded) return true;
      if (node.group === 1 && (node.depth ?? 1) <= 2) return true;
      return false;
    },
    [hasSearchQuery, selectedFile, hoveredNodeId]
  );

  const computeLabelVisibleRef = useRef(computeLabelVisible);
  computeLabelVisibleRef.current = computeLabelVisible;

  const createNodeObject = useCallback((node: GraphNode) => {
    const { isRoot, isDir, isCollapsed, kind, glowSize } = resolveNodeVisual(node);
    const pool = node.isFaded ? sharedMaterials.faded : sharedMaterials.normal;

    const group = new THREE.Group();

    const glow = new THREE.Sprite(pool[kind]);
    glow.name = 'glow';
    glow.scale.set(glowSize, glowSize, 1);
    group.add(glow);

    const label = createLabelSprite({
      text: node.name,
      textHeight: isRoot ? 6 : isDir ? 4.5 : 3.5,
      color: isRoot ? '#ffc832' : isDir ? '#d4a0ff' : '#a0f0e0',
      fontWeight: isRoot || isDir ? '600' : '400',
    });
    label.name = 'label';
    label.position.set(0, -(glowSize / 2 + 3), 0);
    label.material.opacity = node.isFaded ? 0.15 : 1.0;
    label.visible = computeLabelVisibleRef.current(node, totalNodesRef.current);
    group.add(label);

    if (isCollapsed) {
      const hint = createLabelSprite({
        text: '▶ collapsed',
        textHeight: 2.5,
        color: '#ff8855',
        backgroundColor: 'rgba(0,0,0,0.5)',
        paddingX: 8,
        paddingY: 4,
      });
      hint.name = 'hint';
      hint.position.set(0, -(glowSize / 2 + 7), 0);
      group.add(hint);
    }

    return group;
  }, []);

  // Sync visual state in place without regenerating canvas textures
  useEffect(() => {
    const nodes = data?.nodes;
    if (!nodes) return;
    const totalNodes = nodes.length;

    for (let i = 0; i < totalNodes; i++) {
      const node = nodes[i];
      const group = node.__threeObj as THREE.Group | undefined;
      if (!group) continue;

      const { isCollapsed, kind, glowSize } = resolveNodeVisual(node);
      const isFaded = Boolean(node.isFaded);
      const pool = isFaded ? sharedMaterials.faded : sharedMaterials.normal;
      const targetOpacity = isFaded ? 0.15 : 1.0;

      const glow = group.getObjectByName('glow') as THREE.Sprite | undefined;
      if (glow) {
        const nextMat = pool[kind];
        if (glow.material !== nextMat) glow.material = nextMat;
        if (glow.scale.x !== glowSize) glow.scale.set(glowSize, glowSize, 1);
      }

      const label = group.getObjectByName('label') as THREE.Sprite | undefined;
      if (label) {
        if (label.material.opacity !== targetOpacity) {
          label.material.opacity = targetOpacity;
        }
        label.visible = computeLabelVisible(node, totalNodes);
      }

      const hint = group.getObjectByName('hint') as THREE.Sprite | undefined;
      if (isCollapsed && !hint) {
        const newHint = createLabelSprite({
          text: '▶ collapsed',
          textHeight: 2.5,
          color: '#ff8855',
          backgroundColor: 'rgba(0,0,0,0.5)',
          paddingX: 8,
          paddingY: 4,
        });
        newHint.name = 'hint';
        newHint.position.set(0, -(glowSize / 2 + 7), 0);
        group.add(newHint);
      } else if (!isCollapsed && hint) {
        group.remove(hint);
        disposeThreeObject(hint);
      }
    }
  }, [data, computeLabelVisible]);

  const getLinkColor = useCallback((link: GraphLink) => {
    const targetStatus = typeof link.target === 'object' ? link.target?.status : null;
    if (targetStatus === 'A') return 'rgba(74, 222, 128, 0.7)';
    if (targetStatus === 'M') return 'rgba(251, 191, 36, 0.7)';
    if (targetStatus === 'R') return 'rgba(96, 165, 250, 0.7)';
    return 'rgba(0, 255, 204, 0.25)';
  }, []);

  const getLinkParticles = useCallback((link: GraphLink) => {
    const targetStatus = typeof link.target === 'object' ? link.target?.status : null;
    return targetStatus ? 2 : 0;
  }, []);

  const getLinkParticleColor = useCallback((link: GraphLink) => {
    const targetStatus = typeof link.target === 'object' ? link.target?.status : null;
    if (targetStatus === 'A') return '#4ade80';
    if (targetStatus === 'M') return '#fbbf24';
    if (targetStatus === 'R') return '#60a5fa';
    return 'rgba(178, 0, 255, 0.7)';
  }, []);

  const handleEngineStop = useCallback(() => {
    if (fgRef.current && !hasZoomedRef.current) {
      hasZoomedRef.current = true;
      fgRef.current.zoomToFit(800, 80, () => true);
    }
  }, []);

  return (
    <ForceGraph3D<GraphNodeData, GraphLinkData>
      ref={fgRef}
      graphData={data}
      nodeLabel=""
      backgroundColor="rgba(0,0,0,0)"
      d3AlphaDecay={0.08}
      d3VelocityDecay={0.55}
      cooldownTime={3500}
      nodeThreeObject={createNodeObject}
      nodeThreeObjectExtend={false}
      linkWidth={1.5}
      linkOpacity={0.35}
      linkColor={getLinkColor}
      linkDirectionalParticles={getLinkParticles}
      linkDirectionalParticleWidth={1.8}
      linkDirectionalParticleSpeed={0.006}
      linkDirectionalParticleColor={getLinkParticleColor}
      onNodeClick={onNodeClick}
      onNodeHover={onNodeHover}
      enableNodeDrag={true}
      onEngineStop={handleEngineStop}
    />
  );
};
