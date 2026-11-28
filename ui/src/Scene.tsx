import { useRef, useCallback, useEffect } from 'react';
import ForceGraph3D, { type ForceGraphMethods } from 'react-force-graph-3d';
import * as THREE from 'three';
import type {
  ColorMode,
  GraphLink,
  GraphLinkData,
  GraphNode,
  GraphNodeData,
  RepoGraphData,
} from './types';
import { disposeThreeObject } from './utils/three';

interface FocusRequest {
  nodeId: string;
  seq: number;
}

interface SceneProps {
  data: RepoGraphData;
  repoKey: string;
  colorMode: ColorMode;
  commitPulse: boolean;
  pulseSeq: number;
  focusRequest: FocusRequest | null;
  hasSearchQuery?: boolean;
  selectedFile?: string | null;
  hoveredNodeId?: string | null;
  onNodeClick?: (node: GraphNode) => void;
  onNodeHover?: (node: GraphNode | null) => void;
}

// Single shared white glow texture tinted per hex color in SpriteMaterial
const generateWhiteGlowTexture = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.4, 'rgba(255, 255, 255, 0.6)');
  gradient.addColorStop(0.7, 'rgba(255, 255, 255, 0.15)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);

  return new THREE.CanvasTexture(canvas);
};

const sharedGlowTexture = generateWhiteGlowTexture();
const tintedMaterialPool = new Map<string, THREE.SpriteMaterial>();

const getGlowMaterial = (hexColor: string, faded: boolean): THREE.SpriteMaterial => {
  const key = `${hexColor}:${faded ? 'f' : 'n'}`;
  let mat = tintedMaterialPool.get(key);
  if (!mat) {
    mat = new THREE.SpriteMaterial({
      map: sharedGlowTexture,
      color: new THREE.Color(hexColor),
      opacity: faded ? 0.15 : 1.0,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    tintedMaterialPool.set(key, mat);
  }
  return mat;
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
  leadingChevron?: boolean;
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
  leadingChevron = false,
}: LabelOptions): THREE.Sprite => {
  const fontSize = 36;
  const safeText = text || ' ';
  const font = `${fontWeight} ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = font;

  const chevronWidth = leadingChevron ? 22 : 0;
  const chevronGap = leadingChevron ? 8 : 0;
  const textWidth = Math.ceil(ctx.measureText(safeText).width);
  const width = Math.max(2, textWidth + paddingX * 2 + chevronWidth + chevronGap);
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
  if (leadingChevron) {
    const cx = paddingX + 4;
    const cy = height / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx + 15, cy);
    ctx.lineTo(cx, cy + 10);
    ctx.closePath();
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(safeText, paddingX + chevronWidth + chevronGap, height / 2 + 1);
  } else {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(safeText, width / 2, height / 2 + 1);
  }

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
  sprite.userData.renderedText = safeText;
  return sprite;
};

const resolveNodeVisual = (node: GraphNode, colorMode: ColorMode) => {
  const isRoot = node.id === 'ROOT';
  const isDir = node.group === 1;
  const isCollapsed = Boolean(node.isCollapsed);
  const status = node.status;

  let colorHex = '#00ffcc';
  let glowSize = 10;

  if (isRoot) {
    colorHex = '#ffc832';
    glowSize = 28;
  } else if (isCollapsed) {
    colorHex = '#ff6432';
    glowSize = 20;
  } else if (colorMode !== 'structure' && !isDir && node.customColor) {
    colorHex = node.customColor;
    glowSize = 11 + (node.sizeBoost || 0);
    if (status) glowSize += 2;
  } else if (status === 'A') {
    colorHex = '#4ade80';
    glowSize = isDir ? 20 : 14;
  } else if (status === 'M') {
    colorHex = '#fbbf24';
    glowSize = isDir ? 20 : 14;
  } else if (status === 'R') {
    colorHex = '#60a5fa';
    glowSize = isDir ? 20 : 14;
  } else if (status === 'D') {
    colorHex = '#f87171';
    glowSize = isDir ? 20 : 14;
  } else if (isDir) {
    colorHex = colorMode === 'structure' ? '#b200ff' : '#7c3aed';
    glowSize = 18;
  }

  const displayName =
    isCollapsed && node.hiddenCount ? `${node.name} (${node.hiddenCount})` : node.name;
  const hintText = isCollapsed
    ? node.hiddenCount
      ? `${node.hiddenCount} hidden`
      : 'collapsed'
    : '';

  return { isRoot, isDir, isCollapsed, colorHex, glowSize, displayName, hintText };
};

export const Scene: React.FC<SceneProps> = ({
  data,
  repoKey,
  colorMode,
  commitPulse,
  pulseSeq,
  focusRequest,
  hasSearchQuery = false,
  selectedFile = null,
  hoveredNodeId = null,
  onNodeClick,
  onNodeHover,
}) => {
  const fgRef = useRef<ForceGraphMethods<GraphNode, GraphLink> | undefined>(undefined);
  const hasZoomedRef = useRef(false);
  const totalNodesRef = useRef(0);
  const colorModeRef = useRef<ColorMode>(colorMode);
  const pulseStartMapRef = useRef<Map<string, number>>(new Map());
  const pulseRafRef = useRef<number | null>(null);

  totalNodesRef.current = data?.nodes?.length || 0;
  colorModeRef.current = colorMode;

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
    const { isRoot, isDir, isCollapsed, colorHex, glowSize, displayName, hintText } =
      resolveNodeVisual(node, colorModeRef.current);
    const isFaded = Boolean(node.isFaded);

    const group = new THREE.Group();

    const glow = new THREE.Sprite(getGlowMaterial(colorHex, isFaded));
    glow.name = 'glow';
    glow.scale.set(glowSize, glowSize, 1);
    glow.userData.baseSize = glowSize;
    group.add(glow);

    const label = createLabelSprite({
      text: displayName,
      textHeight: isRoot ? 6 : isDir ? 4.5 : 3.5,
      color: isRoot ? '#ffc832' : isDir ? '#d4a0ff' : '#a0f0e0',
      fontWeight: isRoot || isDir ? '600' : '400',
    });
    label.name = 'label';
    label.position.set(0, -(glowSize / 2 + 3), 0);
    label.material.opacity = isFaded ? 0.15 : 1.0;
    label.visible = computeLabelVisibleRef.current(node, totalNodesRef.current);
    group.add(label);

    if (isCollapsed) {
      const hint = createLabelSprite({
        text: hintText,
        textHeight: 2.5,
        color: '#ff8855',
        backgroundColor: 'rgba(0,0,0,0.55)',
        paddingX: 8,
        paddingY: 4,
        leadingChevron: true,
      });
      hint.name = 'hint';
      hint.position.set(0, -(glowSize / 2 + 7), 0);
      group.add(hint);
    }

    return group;
  }, []);

  // Sync visual state in place without recreating Three.js groups unnecessarily
  useEffect(() => {
    const nodes = data?.nodes;
    if (!nodes) return;
    const totalNodes = nodes.length;

    for (let i = 0; i < totalNodes; i++) {
      const node = nodes[i];
      const group = node.__threeObj as THREE.Group | undefined;
      if (!group) continue;

      const { isRoot, isDir, isCollapsed, colorHex, glowSize, displayName, hintText } =
        resolveNodeVisual(node, colorMode);
      const isFaded = Boolean(node.isFaded);
      const targetOpacity = isFaded ? 0.15 : 1.0;

      const glow = group.getObjectByName('glow') as THREE.Sprite | undefined;
      if (glow) {
        const nextMat = getGlowMaterial(colorHex, isFaded);
        if (glow.material !== nextMat) glow.material = nextMat;
        glow.userData.baseSize = glowSize;
        if (!pulseStartMapRef.current.has(node.id) && glow.scale.x !== glowSize) {
          glow.scale.set(glowSize, glowSize, 1);
        }
      }

      const oldLabel = group.getObjectByName('label') as THREE.Sprite | undefined;
      if (oldLabel) {
        if (oldLabel.userData.renderedText !== displayName) {
          group.remove(oldLabel);
          disposeThreeObject(oldLabel);
          const nextLabel = createLabelSprite({
            text: displayName,
            textHeight: isRoot ? 6 : isDir ? 4.5 : 3.5,
            color: isRoot ? '#ffc832' : isDir ? '#d4a0ff' : '#a0f0e0',
            fontWeight: isRoot || isDir ? '600' : '400',
          });
          nextLabel.name = 'label';
          nextLabel.position.set(0, -(glowSize / 2 + 3), 0);
          nextLabel.material.opacity = targetOpacity;
          nextLabel.visible = computeLabelVisible(node, totalNodes);
          group.add(nextLabel);
        } else {
          if (oldLabel.material.opacity !== targetOpacity) {
            oldLabel.material.opacity = targetOpacity;
          }
          oldLabel.visible = computeLabelVisible(node, totalNodes);
        }
      }

      const hint = group.getObjectByName('hint') as THREE.Sprite | undefined;
      if (isCollapsed && (!hint || hint.userData.renderedText !== hintText)) {
        if (hint) {
          group.remove(hint);
          disposeThreeObject(hint);
        }
        const newHint = createLabelSprite({
          text: hintText,
          textHeight: 2.5,
          color: '#ff8855',
          backgroundColor: 'rgba(0,0,0,0.55)',
          paddingX: 8,
          paddingY: 4,
          leadingChevron: true,
        });
        newHint.name = 'hint';
        newHint.position.set(0, -(glowSize / 2 + 7), 0);
        group.add(newHint);
      } else if (!isCollapsed && hint) {
        group.remove(hint);
        disposeThreeObject(hint);
      }
    }
  }, [data, colorMode, computeLabelVisible]);

  // Commit Pulse: emit link particles & animate brief glow bursts on changed files
  useEffect(() => {
    if (!commitPulse || pulseSeq === 0) return;

    const fg = fgRef.current;
    const now = performance.now();
    const changedNodes = data.nodes.filter((n) => Boolean(n.status));

    if (changedNodes.length === 0) return;

    for (const node of changedNodes) {
      pulseStartMapRef.current.set(node.id, now);
    }

    if (fg) {
      for (const link of data.links) {
        const target = typeof link.target === 'object' ? link.target : null;
        if (target?.status) {
          fg.emitParticle(link);
        }
      }
    }

    if (pulseRafRef.current !== null) {
      cancelAnimationFrame(pulseRafRef.current);
    }

    const durationMs = 650;
    const animatePulse = (frameTime: number) => {
      let hasActive = false;
      for (const node of data.nodes) {
        const start = pulseStartMapRef.current.get(node.id);
        if (start === undefined) continue;

        const group = node.__threeObj as THREE.Group | undefined;
        const glow = group?.getObjectByName('glow') as THREE.Sprite | undefined;
        const baseSize = Number(glow?.userData.baseSize || 12);

        const elapsed = frameTime - start;
        if (elapsed >= durationMs) {
          pulseStartMapRef.current.delete(node.id);
          if (glow) glow.scale.set(baseSize, baseSize, 1);
        } else {
          hasActive = true;
          const progress = elapsed / durationMs;
          // Sharp pop up followed by smooth exponential decay
          const boost = Math.sin(progress * Math.PI) * (1 - progress * 0.4) * 0.85;
          const s = baseSize * (1 + boost);
          if (glow) glow.scale.set(s, s, 1);
        }
      }

      if (hasActive) {
        pulseRafRef.current = requestAnimationFrame(animatePulse);
      } else {
        pulseRafRef.current = null;
      }
    };

    pulseRafRef.current = requestAnimationFrame(animatePulse);

    return () => {
      if (pulseRafRef.current !== null) {
        cancelAnimationFrame(pulseRafRef.current);
        pulseRafRef.current = null;
      }
    };
  }, [pulseSeq, commitPulse, data]);

  // Smooth camera fly-to selected or searched node
  useEffect(() => {
    if (!focusRequest || !fgRef.current) return;
    const targetNode = data.nodes.find((n) => n.id === focusRequest.nodeId);
    if (!targetNode || targetNode.x == null || targetNode.y == null || targetNode.z == null) {
      return;
    }

    const { x, y, z } = targetNode;
    const dist = Math.hypot(x, y, z);
    const camPos =
      dist < 1
        ? { x: x, y: y + 20, z: z + 95 }
        : {
            x: x * (1 + 95 / dist),
            y: y * (1 + 95 / dist),
            z: z * (1 + 95 / dist),
          };

    fgRef.current.cameraPosition(camPos, { x, y, z }, 750);
  }, [focusRequest, data.nodes]);

  const getLinkColor = useCallback((link: GraphLink) => {
    const targetStatus = typeof link.target === 'object' ? link.target?.status : null;
    if (targetStatus === 'A') return 'rgba(74, 222, 128, 0.75)';
    if (targetStatus === 'M') return 'rgba(251, 191, 36, 0.75)';
    if (targetStatus === 'R') return 'rgba(96, 165, 250, 0.75)';
    if (targetStatus === 'D') return 'rgba(248, 113, 113, 0.75)';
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
    if (targetStatus === 'D') return '#f87171';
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
