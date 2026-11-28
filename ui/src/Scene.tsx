import { useRef, useCallback, useEffect, useState } from 'react';
import ForceGraph3D, { type ForceGraphMethods } from 'react-force-graph-3d';
import * as THREE from 'three';
import type {
  ColorMode,
  GraphLink,
  GraphLinkData,
  GraphNode,
  GraphNodeData,
  LabelMode,
  NodePosition,
  RepoGraphData,
  SceneSettings,
} from './types';
import { disposeThreeObject } from './utils/three';

interface FocusRequest {
  nodeId: string;
  seq: number;
}

interface CameraAction {
  type: 'fit' | 'zoomIn' | 'zoomOut';
  seq: number;
}

interface SceneProps {
  data: RepoGraphData;
  repoKey: string;
  colorMode: ColorMode;
  labelMode: LabelMode;
  sceneSettings: SceneSettings;
  commitPulse: boolean;
  pulseSeq: number;
  focusRequest: FocusRequest | null;
  cameraAction: CameraAction | null;
  hasSearchQuery?: boolean;
  selectedFile?: string | null;
  hoveredNodeId?: string | null;
  onNodeClick?: (node: GraphNode) => void;
  onNodeHover?: (node: GraphNode | null) => void;
  onNodeDragEnd?: (nodeId: string, pos: NodePosition, wasPinned: boolean) => void;
  onNodeContextMenu?: (node: GraphNode, x: number, y: number) => void;
}

type SpotArchetype = 'root' | 'dir' | 'collapsed' | 'file' | 'active';

interface ForceLike {
  strength?: (val: number | ((obj: unknown) => number)) => ForceLike;
  distance?: (val: number | ((obj: unknown) => number)) => ForceLike;
  distanceMax?: (val: number) => ForceLike;
}

interface ControlsLike {
  target?: THREE.Vector3;
  addEventListener?: (event: string, fn: () => void) => void;
  removeEventListener?: (event: string, fn: () => void) => void;
}

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

// Crisp precision circular reticle drawn once and shared across all pinned nodes
const createPinTexture = (): THREE.CanvasTexture => {
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.strokeStyle = 'rgba(255, 214, 102, 0.78)';
  ctx.lineWidth = 4.5;
  ctx.setLineDash([16, 14]);
  ctx.beginPath();
  ctx.arc(half, half, 86, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = 'rgba(255, 240, 180, 0.92)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(half + Math.cos(a) * 90, half + Math.sin(a) * 90);
    ctx.lineTo(half + Math.cos(a) * 110, half + Math.sin(a) * 110);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
};

const sharedPinMaterial = new THREE.SpriteMaterial({
  map: createPinTexture(),
  color: 0xffffff,
  transparent: true,
  opacity: 0.74,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

// Generate 256x256 procedural spot textures with thick bright cores and bold rings
// so mipmapping at far camera distances stays vivid instead of fading into dust.
const createSpotTexture = (archetype: SpotArchetype): THREE.CanvasTexture => {
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const drawSoftAura = (maxRadius: number, peakAlpha: number) => {
    const grad = ctx.createRadialGradient(half, half, 0, half, half, maxRadius);
    grad.addColorStop(0, `rgba(255, 255, 255, ${peakAlpha})`);
    grad.addColorStop(0.38, `rgba(255, 255, 255, ${(peakAlpha * 0.56).toFixed(3)})`);
    grad.addColorStop(0.72, `rgba(255, 255, 255, ${(peakAlpha * 0.16).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(half, half, maxRadius, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawCoreBead = (radius: number, innerAlpha = 1) => {
    const coreGrad = ctx.createRadialGradient(half, half, 0, half, half, radius);
    coreGrad.addColorStop(0, `rgba(255, 255, 255, ${innerAlpha})`);
    coreGrad.addColorStop(0.62, `rgba(255, 255, 255, ${(innerAlpha * 0.96).toFixed(3)})`);
    coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(half, half, radius, 0, Math.PI * 2);
    ctx.fill();
  };

  if (archetype === 'root') {
    drawSoftAura(126, 0.68);
    drawCoreBead(40, 1);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.arc(half, half, 56, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 5.5;
    ctx.setLineDash([18, 12]);
    ctx.beginPath();
    ctx.arc(half, half, 88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(half + Math.cos(a) * 96, half + Math.sin(a) * 96);
      ctx.lineTo(half + Math.cos(a) * 116, half + Math.sin(a) * 116);
      ctx.stroke();
    }
  } else if (archetype === 'dir') {
    drawSoftAura(118, 0.52);
    drawCoreBead(32, 1);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.arc(half, half, 58, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(half + Math.cos(a) * 58, half + Math.sin(a) * 58, 8.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (archetype === 'collapsed') {
    drawSoftAura(122, 0.58);
    drawCoreBead(34, 1);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.arc(half, half, 50, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 6.5;
    for (let i = 0; i < 4; i++) {
      const start = Math.PI / 4 + (i * Math.PI) / 2 - 0.36;
      ctx.beginPath();
      ctx.arc(half, half, 76, start, start + 0.72);
      ctx.stroke();
    }
  } else if (archetype === 'active') {
    drawSoftAura(122, 0.62);
    drawCoreBead(34, 1);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.98)';
    ctx.lineWidth = 8.5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const start = (i * Math.PI) / 2 + 0.24;
      const end = ((i + 1) * Math.PI) / 2 - 0.24;
      ctx.beginPath();
      ctx.arc(half, half, 62, start, end);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 5;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(half + Math.cos(a) * 72, half + Math.sin(a) * 72);
      ctx.lineTo(half + Math.cos(a) * 90, half + Math.sin(a) * 90);
      ctx.stroke();
    }
  } else {
    drawSoftAura(106, 0.48);
    drawCoreBead(32, 1);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.arc(half, half, 48, 0, Math.PI * 2);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
};

const spotTextures: Record<SpotArchetype, THREE.CanvasTexture> = {
  root: createSpotTexture('root'),
  dir: createSpotTexture('dir'),
  collapsed: createSpotTexture('collapsed'),
  file: createSpotTexture('file'),
  active: createSpotTexture('active'),
};

const tintedMaterialPool = new Map<string, THREE.SpriteMaterial>();

const getSpotMaterial = (
  archetype: SpotArchetype,
  hexColor: string,
  faded: boolean
): THREE.SpriteMaterial => {
  const key = `${archetype}:${hexColor}:${faded ? 'f' : 'n'}`;
  let mat = tintedMaterialPool.get(key);
  if (!mat) {
    mat = new THREE.SpriteMaterial({
      map: spotTextures[archetype],
      color: new THREE.Color(hexColor),
      opacity: faded ? 0.14 : 1.0,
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
  borderColor?: string;
  paddingX?: number;
  paddingY?: number;
  borderRadius?: number;
  leadingChevron?: boolean;
}

const createLabelSprite = ({
  text,
  textHeight,
  color,
  fontWeight = '400',
  backgroundColor = 'rgba(6, 8, 14, 0.78)',
  borderColor = 'rgba(255, 255, 255, 0.16)',
  paddingX = 12,
  paddingY = 6,
  borderRadius = 9,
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
    ctx.fillStyle = backgroundColor;
    ctx.fill();

    if (borderColor) {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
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
  sprite.userData.baseScaleX = sprite.scale.x;
  sprite.userData.baseScaleY = sprite.scale.y;
  return sprite;
};

const resolveNodeVisual = (node: GraphNode, colorMode: ColorMode) => {
  const isRoot = node.id === 'ROOT';
  const isDir = node.group === 1;
  const isCollapsed = Boolean(node.isCollapsed);
  const status = node.status;

  let archetype: SpotArchetype = 'file';
  let colorHex = '#00ffcc';
  let glowSize = 11;

  if (isRoot) {
    archetype = 'root';
    colorHex = '#ffc832';
    glowSize = 26;
  } else if (isCollapsed) {
    archetype = 'collapsed';
    colorHex = '#ff6432';
    glowSize = 20;
  } else if (colorMode !== 'structure' && !isDir && node.customColor) {
    archetype = status ? 'active' : 'file';
    colorHex = node.customColor;
    glowSize = 12 + (node.sizeBoost || 0);
    if (status) glowSize += 3;
  } else if (status === 'A') {
    archetype = isDir ? 'dir' : 'active';
    colorHex = '#4ade80';
    glowSize = isDir ? 19 : 15;
  } else if (status === 'M') {
    archetype = isDir ? 'dir' : 'active';
    colorHex = '#fbbf24';
    glowSize = isDir ? 19 : 15;
  } else if (status === 'R') {
    archetype = isDir ? 'dir' : 'active';
    colorHex = '#60a5fa';
    glowSize = isDir ? 19 : 15;
  } else if (status === 'D') {
    archetype = isDir ? 'dir' : 'active';
    colorHex = '#f87171';
    glowSize = isDir ? 19 : 15;
  } else if (isDir) {
    archetype = 'dir';
    colorHex = colorMode === 'structure' ? '#b200ff' : '#8b5cf6';
    glowSize = 17;
  }

  const displayName =
    isCollapsed && node.hiddenCount ? `${node.name} (${node.hiddenCount})` : node.name;
  const hintText = isCollapsed
    ? node.hiddenCount
      ? `${node.hiddenCount} hidden`
      : 'collapsed'
    : '';
  const labelBorder = isRoot
    ? 'rgba(255, 200, 50, 0.38)'
    : isDir
      ? 'rgba(178, 0, 255, 0.34)'
      : 'rgba(0, 255, 204, 0.24)';

  return {
    isRoot,
    isDir,
    isCollapsed,
    archetype,
    colorHex,
    glowSize,
    displayName,
    hintText,
    labelBorder,
  };
};

export const Scene: React.FC<SceneProps> = ({
  data,
  repoKey,
  colorMode,
  labelMode,
  sceneSettings,
  commitPulse,
  pulseSeq,
  focusRequest,
  cameraAction,
  hasSearchQuery = false,
  selectedFile = null,
  hoveredNodeId = null,
  onNodeClick,
  onNodeHover,
  onNodeDragEnd,
  onNodeContextMenu,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fgRef = useRef<ForceGraphMethods<GraphNode, GraphLink> | undefined>(undefined);
  const hasZoomedRef = useRef(false);
  const layoutReadyRef = useRef(false);
  const lastHandledFocusSeqRef = useRef(0);
  const lastHandledCameraSeqRef = useRef(0);
  const totalNodesRef = useRef(0);
  const colorModeRef = useRef<ColorMode>(colorMode);
  const labelModeRef = useRef<LabelMode>(labelMode);
  const sceneSettingsRef = useRef<SceneSettings>(sceneSettings);
  const hasSearchQueryRef = useRef(hasSearchQuery);
  const selectedFileRef = useRef(selectedFile);
  const hoveredNodeIdRef = useRef(hoveredNodeId);
  const dataRef = useRef(data);

  const pulseStartMapRef = useRef<Map<string, number>>(new Map());
  const pulseRafRef = useRef<number | null>(null);
  const lodRafRef = useRef<number | null>(null);

  const [viewport, setViewport] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  totalNodesRef.current = data?.nodes?.length || 0;
  colorModeRef.current = colorMode;
  labelModeRef.current = labelMode;
  sceneSettingsRef.current = sceneSettings;
  hasSearchQueryRef.current = hasSearchQuery;
  selectedFileRef.current = selectedFile;
  hoveredNodeIdRef.current = hoveredNodeId;
  dataRef.current = data;

  // Keep WebGL renderer & camera aspect synced when maximizing or resizing the window
  useEffect(() => {
    const updateSize = () => {
      const el = containerRef.current;
      const width = el ? Math.max(1, el.clientWidth) : window.innerWidth;
      const height = el ? Math.max(1, el.clientHeight) : window.innerHeight;
      setViewport((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height }
      );
    };

    updateSize();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      observer = new ResizeObserver(updateSize);
      observer.observe(containerRef.current);
    }
    window.addEventListener('resize', updateSize);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  // Only auto-fit camera when switching to a newly loaded repository
  useEffect(() => {
    hasZoomedRef.current = false;
    layoutReadyRef.current = false;
  }, [repoKey]);

  // Apply live physics settings (Spread, Link Length, Freeze) safely
  const { spread, linkDistance, freezePhysics, layoutMode } = sceneSettings;
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;

    const chargeForce = fg.d3Force('charge') as unknown as ForceLike | undefined;
    if (chargeForce?.strength) {
      chargeForce.strength(freezePhysics ? 0 : -spread);
    }
    if (chargeForce?.distanceMax) {
      chargeForce.distanceMax(Math.max(120, spread * 6.4));
    }

    const linkForce = fg.d3Force('link') as unknown as ForceLike | undefined;
    if (linkForce?.distance) {
      linkForce.distance((linkObj: unknown) => {
        const link = linkObj as GraphLink;
        const target = typeof link.target === 'object' ? link.target : null;
        return target?.group === 1 ? Math.round(linkDistance * 1.75) : linkDistance;
      });
    }
    if (linkForce?.strength) {
      linkForce.strength(freezePhysics ? 0 : 0.85);
    }

    if (freezePhysics) {
      for (const n of dataRef.current?.nodes || []) {
        n.vx = 0;
        n.vy = 0;
        n.vz = 0;
      }
    } else if (layoutReadyRef.current) {
      fg.d3ReheatSimulation();
    }
  }, [repoKey, spread, linkDistance, freezePhysics, layoutMode]);

  // Real-time distance-aware LOD: scales spots by nodeScale & camera distance and filters labels cleanly
  const applyDistanceLod = useCallback(() => {
    const fg = fgRef.current;
    const nodes = dataRef.current?.nodes;
    if (!fg || !nodes || nodes.length === 0) return;

    const camera = fg.camera();
    const controls = fg.controls() as ControlsLike | undefined;
    if (!camera) return;

    const camPos = camera.position;
    const targetPos = controls?.target || new THREE.Vector3(0, 0, 0);
    const camDist = camPos.distanceTo(targetPos);

    const mode = labelModeRef.current;
    const nodeScaleMult = sceneSettingsRef.current.nodeScale;
    const searchActive = hasSearchQueryRef.current;
    const activeSelected = selectedFileRef.current;
    const activeHovered = hoveredNodeIdRef.current;
    const totalNodes = nodes.length;

    let searchLabelsShown = 0;

    for (let i = 0; i < totalNodes; i++) {
      const node = nodes[i];
      const group = node.__threeObj as THREE.Group | undefined;
      if (!group) continue;

      const nx = node.x ?? 0;
      const ny = node.y ?? 0;
      const nz = node.z ?? 0;
      const nodeDist = Math.hypot(camPos.x - nx, camPos.y - ny, camPos.z - nz);

      const distBoost = clamp(Math.pow(nodeDist / 340, 0.56), 0.88, 3.3);
      const glow = group.getObjectByName('glow') as THREE.Sprite | undefined;
      let targetSpotSize = 12;
      if (glow) {
        const baseSize = Number(glow.userData.baseSize || 12) * nodeScaleMult;
        targetSpotSize = baseSize * distBoost;
        glow.userData.lodSize = targetSpotSize;
        if (!pulseStartMapRef.current.has(node.id)) {
          if (Math.abs(glow.scale.x - targetSpotSize) > 0.05) {
            glow.scale.set(targetSpotSize, targetSpotSize, 1);
          }
        }
      }

      const pinRing = group.getObjectByName('pinRing') as THREE.Sprite | undefined;
      if (pinRing) {
        const isPinned = Boolean(node.isPinned);
        pinRing.visible = isPinned;
        if (isPinned) {
          const pinSize = targetSpotSize * 1.06;
          pinRing.scale.set(pinSize, pinSize, 1);
        }
      }

      const label = group.getObjectByName('label') as THREE.Sprite | undefined;
      const hint = group.getObjectByName('hint') as THREE.Sprite | undefined;
      if (!label) continue;

      const isPinnedTarget = node.id === activeHovered || node.id === activeSelected;
      const isSearchMatch = searchActive && !node.isFaded;

      let showLabel = false;
      if (isPinnedTarget) {
        showLabel = true;
      } else if (mode === 'none') {
        showLabel = false;
      } else if (isSearchMatch) {
        if (searchLabelsShown < 24 || nodeDist < 500) {
          showLabel = true;
          searchLabelsShown++;
        }
      } else if (mode === 'all') {
        showLabel = !searchActive || !node.isFaded;
      } else {
        if (node.id === 'ROOT') {
          showLabel = camDist < 1850;
        } else if (node.isCollapsed) {
          showLabel = nodeDist < 620;
        } else if (totalNodes <= 60) {
          showLabel = nodeDist < 580;
        } else if (node.status) {
          showLabel = nodeDist < 390;
        } else if (node.group === 1 && (node.depth ?? 1) <= 1) {
          showLabel = nodeDist < 680;
        } else if (node.group === 1 && (node.depth ?? 1) <= 2) {
          showLabel = nodeDist < 380;
        } else {
          showLabel = nodeDist < 210;
        }
      }

      label.visible = showLabel;
      if (showLabel) {
        const labelScaleMult = clamp(Math.pow(nodeDist / 360, 0.35), 0.9, 1.85);
        const bx = Number(label.userData.baseScaleX || label.scale.x);
        const by = Number(label.userData.baseScaleY || label.scale.y);
        label.scale.set(bx * labelScaleMult, by * labelScaleMult, 1);
        const glowRadius = targetSpotSize / 2;
        label.position.set(0, -(glowRadius + 2.6 * labelScaleMult), 0);
      }

      if (hint) {
        hint.visible = showLabel && mode !== 'none' && nodeDist < 380;
      }
    }
  }, []);

  const scheduleDistanceLod = useCallback(() => {
    if (lodRafRef.current !== null) return;
    lodRafRef.current = requestAnimationFrame(() => {
      lodRafRef.current = null;
      applyDistanceLod();
    });
  }, [applyDistanceLod]);

  useEffect(() => {
    const fg = fgRef.current;
    const controls = fg?.controls() as ControlsLike | undefined;
    if (!controls?.addEventListener) return;

    const onControlChange = () => scheduleDistanceLod();
    controls.addEventListener('change', onControlChange);
    return () => {
      controls.removeEventListener?.('change', onControlChange);
      if (lodRafRef.current !== null) {
        cancelAnimationFrame(lodRafRef.current);
        lodRafRef.current = null;
      }
    };
  }, [scheduleDistanceLod]);

  const createNodeObject = useCallback((node: GraphNode) => {
    const {
      isRoot,
      isDir,
      isCollapsed,
      archetype,
      colorHex,
      glowSize,
      displayName,
      hintText,
      labelBorder,
    } = resolveNodeVisual(node, colorModeRef.current);
    const isFaded = Boolean(node.isFaded);

    const group = new THREE.Group();

    const glow = new THREE.Sprite(getSpotMaterial(archetype, colorHex, isFaded));
    glow.name = 'glow';
    glow.scale.set(glowSize, glowSize, 1);
    glow.userData.baseSize = glowSize;
    glow.userData.lodSize = glowSize;
    group.add(glow);

    const pinRing = new THREE.Sprite(sharedPinMaterial);
    pinRing.name = 'pinRing';
    pinRing.scale.set(glowSize * 1.18, glowSize * 1.18, 1);
    pinRing.visible = Boolean(node.isPinned);
    group.add(pinRing);

    const label = createLabelSprite({
      text: displayName,
      textHeight: isRoot ? 5.2 : isDir ? 3.8 : 2.9,
      color: isRoot ? '#ffc832' : isDir ? '#d8b4fe' : '#a7f3d0',
      fontWeight: isRoot || isDir ? '600' : '400',
      borderColor: labelBorder,
    });
    label.name = 'label';
    label.position.set(0, -(glowSize / 2 + 2.8), 0);
    label.material.opacity = isFaded ? 0.14 : 1.0;
    label.visible = false;
    group.add(label);

    if (isCollapsed) {
      const hint = createLabelSprite({
        text: hintText,
        textHeight: 2.3,
        color: '#ff9666',
        backgroundColor: 'rgba(6, 8, 14, 0.78)',
        borderColor: 'rgba(255, 100, 50, 0.35)',
        paddingX: 8,
        paddingY: 4,
        leadingChevron: true,
      });
      hint.name = 'hint';
      hint.position.set(0, -(glowSize / 2 + 6.4), 0);
      hint.visible = false;
      group.add(hint);
    }

    return group;
  }, []);

  // Sync node visual materials/labels/pins and re-evaluate distance LOD
  useEffect(() => {
    const nodes = data?.nodes;
    if (!nodes) return;
    const totalNodes = nodes.length;

    for (let i = 0; i < totalNodes; i++) {
      const node = nodes[i];
      const group = node.__threeObj as THREE.Group | undefined;
      if (!group) continue;

      const {
        isRoot,
        isDir,
        isCollapsed,
        archetype,
        colorHex,
        glowSize,
        displayName,
        hintText,
        labelBorder,
      } = resolveNodeVisual(node, colorMode);
      const isFaded = Boolean(node.isFaded);
      const targetOpacity = isFaded ? 0.14 : 1.0;

      const glow = group.getObjectByName('glow') as THREE.Sprite | undefined;
      if (glow) {
        const nextMat = getSpotMaterial(archetype, colorHex, isFaded);
        if (glow.material !== nextMat) glow.material = nextMat;
        glow.userData.baseSize = glowSize;
      }

      const oldLabel = group.getObjectByName('label') as THREE.Sprite | undefined;
      if (oldLabel) {
        if (oldLabel.userData.renderedText !== displayName) {
          group.remove(oldLabel);
          disposeThreeObject(oldLabel);
          const nextLabel = createLabelSprite({
            text: displayName,
            textHeight: isRoot ? 5.2 : isDir ? 3.8 : 2.9,
            color: isRoot ? '#ffc832' : isDir ? '#d8b4fe' : '#a7f3d0',
            fontWeight: isRoot || isDir ? '600' : '400',
            borderColor: labelBorder,
          });
          nextLabel.name = 'label';
          nextLabel.position.set(0, -(glowSize / 2 + 2.8), 0);
          nextLabel.material.opacity = targetOpacity;
          group.add(nextLabel);
        } else if (oldLabel.material.opacity !== targetOpacity) {
          oldLabel.material.opacity = targetOpacity;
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
          textHeight: 2.3,
          color: '#ff9666',
          backgroundColor: 'rgba(6, 8, 14, 0.78)',
          borderColor: 'rgba(255, 100, 50, 0.35)',
          paddingX: 8,
          paddingY: 4,
          leadingChevron: true,
        });
        newHint.name = 'hint';
        newHint.position.set(0, -(glowSize / 2 + 6.4), 0);
        group.add(newHint);
      } else if (!isCollapsed && hint) {
        group.remove(hint);
        disposeThreeObject(hint);
      }
    }

    scheduleDistanceLod();
  }, [
    data,
    colorMode,
    labelMode,
    sceneSettings.nodeScale,
    hasSearchQuery,
    selectedFile,
    hoveredNodeId,
    scheduleDistanceLod,
  ]);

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
        const lodSize = Number(glow?.userData.lodSize || glow?.userData.baseSize || 12);

        const elapsed = frameTime - start;
        if (elapsed >= durationMs) {
          pulseStartMapRef.current.delete(node.id);
          if (glow) glow.scale.set(lodSize, lodSize, 1);
        } else {
          hasActive = true;
          const progress = elapsed / durationMs;
          const boost = Math.sin(progress * Math.PI) * (1 - progress * 0.4) * 0.85;
          const s = lodSize * (1 + boost);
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

  // Smooth camera fly-to selected or searched node (runs once per focus sequence)
  useEffect(() => {
    if (!focusRequest || !fgRef.current) return;
    if (focusRequest.seq === lastHandledFocusSeqRef.current) return;

    const targetNode = data.nodes.find((n) => n.id === focusRequest.nodeId);
    if (!targetNode || targetNode.x == null || targetNode.y == null || targetNode.z == null) {
      return;
    }

    lastHandledFocusSeqRef.current = focusRequest.seq;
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

  // Camera toolbar actions (Fit, Zoom In, Zoom Out)
  useEffect(() => {
    if (!cameraAction || !fgRef.current) return;
    if (cameraAction.seq === lastHandledCameraSeqRef.current) return;
    lastHandledCameraSeqRef.current = cameraAction.seq;

    const fg = fgRef.current;

    if (cameraAction.type === 'fit') {
      fg.zoomToFit(550, 28, () => true);
      return;
    }

    const camera = fg.camera();
    const controls = fg.controls() as ControlsLike | undefined;
    if (!camera) return;

    const target = controls?.target || new THREE.Vector3(0, 0, 0);
    const offset = new THREE.Vector3().subVectors(camera.position, target);
    const factor = cameraAction.type === 'zoomIn' ? 0.72 : 1.38;
    const nextPos = new THREE.Vector3().copy(target).addScaledVector(offset, factor);
    fg.cameraPosition(
      { x: nextPos.x, y: nextPos.y, z: nextPos.z },
      { x: target.x, y: target.y, z: target.z },
      280
    );
  }, [cameraAction]);

  const handleNodeDragEndInternal = useCallback(
    (node: GraphNode) => {
      if (node.x == null || node.y == null || node.z == null) return;
      const shouldPin = sceneSettingsRef.current.pinOnDrag || Boolean(node.isPinned);
      if (shouldPin) {
        node.fx = node.x;
        node.fy = node.y;
        node.fz = node.z;
        onNodeDragEnd?.(node.id, { x: node.x, y: node.y, z: node.z }, true);
      }
    },
    [onNodeDragEnd]
  );

  const handleNodeRightClickInternal = useCallback(
    (node: GraphNode, event: MouseEvent) => {
      event.preventDefault();
      onNodeContextMenu?.(node, event.clientX, event.clientY);
    },
    [onNodeContextMenu]
  );

  const getLinkColor = useCallback((link: GraphLink) => {
    const target = typeof link.target === 'object' ? link.target : null;
    const targetStatus = target?.status;
    if (targetStatus === 'A') return 'rgba(74, 222, 128, 0.9)';
    if (targetStatus === 'M') return 'rgba(251, 191, 36, 0.9)';
    if (targetStatus === 'R') return 'rgba(96, 165, 250, 0.9)';
    if (targetStatus === 'D') return 'rgba(248, 113, 113, 0.9)';
    if (target?.group === 1) return 'rgba(176, 114, 255, 0.56)';
    return 'rgba(56, 224, 210, 0.36)';
  }, []);

  const getLinkWidth = useCallback((link: GraphLink) => {
    const target = typeof link.target === 'object' ? link.target : null;
    if (target?.status) return 2.2;
    if (target?.group === 1) return 1.5;
    return 1.0;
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
    return 'rgba(178, 0, 255, 0.8)';
  }, []);

  const handleEngineTick = useCallback(() => {
    layoutReadyRef.current = true;
    scheduleDistanceLod();
  }, [scheduleDistanceLod]);

  const handleEngineStop = useCallback(() => {
    layoutReadyRef.current = true;
    if (fgRef.current && !hasZoomedRef.current) {
      hasZoomedRef.current = true;
      fgRef.current.zoomToFit(650, 28, () => true);
    }
    scheduleDistanceLod();
  }, [scheduleDistanceLod]);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <ForceGraph3D<GraphNodeData, GraphLinkData>
        ref={fgRef}
        width={viewport.width}
        height={viewport.height}
        showNavInfo={false}
        dagMode={sceneSettings.layoutMode === 'free' ? undefined : sceneSettings.layoutMode}
        dagLevelDistance={Math.round(sceneSettings.linkDistance * 2.8 + sceneSettings.spread * 0.8)}
        graphData={data}
        nodeLabel=""
        backgroundColor="rgba(0,0,0,0)"
        d3AlphaDecay={0.07}
        d3VelocityDecay={0.5}
        cooldownTime={3500}
        nodeThreeObject={createNodeObject}
        nodeThreeObjectExtend={false}
        linkWidth={getLinkWidth}
        linkOpacity={sceneSettings.linkOpacity}
        linkColor={getLinkColor}
        linkDirectionalParticles={getLinkParticles}
        linkDirectionalParticleWidth={2.0}
        linkDirectionalParticleSpeed={0.006}
        linkDirectionalParticleColor={getLinkParticleColor}
        onNodeClick={onNodeClick}
        onNodeHover={onNodeHover}
        onNodeRightClick={handleNodeRightClickInternal}
        onNodeDragEnd={handleNodeDragEndInternal}
        enableNodeDrag={true}
        onEngineTick={handleEngineTick}
        onEngineStop={handleEngineStop}
      />
    </div>
  );
};
