import { useState, useEffect, useMemo, useRef, useCallback, useDeferredValue } from 'react';
import { motion } from 'framer-motion';
import {
  Crosshair,
  FileCode,
  Folder,
  FolderOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Search,
  X,
} from 'lucide-react';
import { Scene } from './Scene';
import { useWebLLM } from './hooks/useWebLLM';
import { CheckoutModal } from './components/CheckoutModal';
import { CommitInspector, type CompareSummary } from './components/CommitInspector';
import { ControlsHelpPopover } from './components/ControlsHelpPopover';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FileViewer, type FileHistoryEntry } from './components/FileViewer';
import { HoverTooltip } from './components/HoverTooltip';
import { LandingView } from './components/LandingView';
import { Legend } from './components/Legend';
import { NodeContextMenu, type NodeContextMenuState } from './components/NodeContextMenu';
import { SceneSettingsPanel } from './components/SceneSettingsPanel';
import { TimelineBar } from './components/TimelineBar';
import { ToastContainer } from './components/Toast';
import { TopHudBar } from './components/TopHudBar';
import { ViewportToolbar } from './components/ViewportToolbar';
import type {
  AiSettings,
  CheckoutState,
  ColorMode,
  Commit,
  CompareState,
  FileChange,
  GitRef,
  GraphLink,
  GraphNode,
  LabelMode,
  NodePosition,
  PlaybackSpeed,
  RecentRepo,
  RepoHistoryResponse,
  SceneSettings,
  ToastItem,
} from './types';
import {
  getAuthorColor,
  getChurnColor,
  getLanguageForPath,
} from './utils/syntaxHighlight';
import { downloadCommitSnapshotHtml } from './utils/snapshotExport';
import { disposeThreeObject } from './utils/three';
import './index.css';

const CHECKPOINT_STRIDE = 32;
const RECENT_REPOS_KEY = 'reporewind_recent_repos_v1';
const AI_SETTINGS_KEY = 'reporewind_ai_settings_v1';
const SCENE_SETTINGS_KEY = 'reporewind_scene_settings_v1';
const PINS_KEY_PREFIX = 'reporewind_pins_v1:';

const DEFAULT_SCENE_SETTINGS: SceneSettings = {
  layoutMode: 'free',
  pinOnDrag: true,
  freezePhysics: false,
  spread: 34,
  linkDistance: 18,
  nodeScale: 1.0,
  linkOpacity: 0.58,
};

const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: 'webgpu',
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  openaiUrl: 'https://api.openai.com/v1',
  openaiModel: 'gpt-4o-mini',
  openaiKey: '',
};

const loadSceneSettings = (): SceneSettings => {
  try {
    const raw = localStorage.getItem(SCENE_SETTINGS_KEY);
    if (!raw) return DEFAULT_SCENE_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SCENE_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_SCENE_SETTINGS;
  }
};

const loadPinsForRepo = (repo: string): Record<string, NodePosition> => {
  if (!repo) return {};
  try {
    const raw = localStorage.getItem(`${PINS_KEY_PREFIX}${repo}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, NodePosition> = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (value && typeof value === 'object') {
        const candidate = value as Partial<NodePosition>;
        if (
          typeof candidate.x === 'number' &&
          Number.isFinite(candidate.x) &&
          typeof candidate.y === 'number' &&
          Number.isFinite(candidate.y) &&
          typeof candidate.z === 'number' &&
          Number.isFinite(candidate.z)
        ) {
          clean[id] = { x: candidate.x, y: candidate.y, z: candidate.z };
        }
      }
    }
    return clean;
  } catch {
    return {};
  }
};

const savePinsForRepo = (repo: string, pins: Record<string, NodePosition>) => {
  if (!repo) return;
  try {
    const key = `${PINS_KEY_PREFIX}${repo}`;
    if (Object.keys(pins).length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(pins));
    }
  } catch {
    // ignore storage quota errors
  }
};

const loadRecentRepos = (): RecentRepo[] => {
  try {
    const raw = localStorage.getItem(RECENT_REPOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RecentRepo[]) : [];
  } catch {
    return [];
  }
};

const loadAiSettings = (): AiSettings => {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_KEY);
    if (!raw) return DEFAULT_AI_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_AI_SETTINGS,
      ...parsed,
      openaiKey: '',
    };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
};

const applyCommitChanges = (active: Set<string>, changes: FileChange[]) => {
  for (let i = 0; i < changes.length; i++) {
    const change = changes[i];
    if (change.status === 'D') {
      active.delete(change.path);
    } else if (change.status === 'R') {
      if (change.oldPath) active.delete(change.oldPath);
      active.add(change.path);
    } else {
      active.add(change.path);
    }
  }
};

const App = () => {
  const [commits, setCommits] = useState<Commit[]>([]);
  const [baseFiles, setBaseFiles] = useState<string[]>([]);
  const [refs, setRefs] = useState<GitRef[]>([]);
  const [currentCommitIdx, setCurrentCommitIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(1);

  // AI state
  const [story, setStory] = useState('');
  const [storyFromCache, setStoryFromCache] = useState(false);
  const [aiSettings, setAiSettings] = useState<AiSettings>(loadAiSettings);
  const {
    progressText,
    isGenerating,
    webGpuAvailable,
    webGpuReason,
    getCachedStory,
    generateStory,
  } = useWebLLM();

  // File inspector state
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [isFileDiff, setIsFileDiff] = useState(false); // epta zabyl srazu dobavit
  const [fileImageMime, setFileImageMime] = useState<string | null>(null);
  const [fileImageBase64, setFileImageBase64] = useState<string | null>(null);
  const [fileIsImage, setFileIsImage] = useState(false);
  const [fileIsSvg, setFileIsSvg] = useState(false);
  const [fileFromParent, setFileFromParent] = useState(false);

  // Landing & repo state
  const [isAnalyzed, setIsAnalyzed] = useState(false);
  const [tab, setTab] = useState<'local' | 'github'>('local');
  const [inputPath, setInputPath] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const [recentRepos, setRecentRepos] = useState<RecentRepo[]>(loadRecentRepos);
  const [repoName, setRepoName] = useState('Repository');
  const [repoKey, setRepoKey] = useState('initial');
  const [showLegend, setShowLegend] = useState(true);

  // 3D visualization & Studio controls
  const [colorMode, setColorMode] = useState<ColorMode>('structure');
  const [labelMode, setLabelMode] = useState<LabelMode>('auto');
  const [sceneSettings, setSceneSettings] = useState<SceneSettings>(loadSceneSettings);
  const [pinnedPositions, setPinnedPositions] = useState<Record<string, NodePosition>>({});
  const [commitPulse, setCommitPulse] = useState(true);
  const [pulseSeq, setPulseSeq] = useState(0);
  const [focusRequest, setFocusRequest] = useState<{ nodeId: string; seq: number } | null>(null);
  const [cameraAction, setCameraAction] = useState<{
    type: 'fit' | 'zoomIn' | 'zoomOut';
    seq: number;
  } | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<NodeContextMenuState | null>(null);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [compareState, setCompareState] = useState<CompareState>({
    enabled: false,
    idxA: 0,
    idxB: 0,
  });

  // Tree Interaction & Tooltip
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(new Set());
  const [hoverNode, setHoverNode] = useState<GraphNode | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const mousePosRef = useRef({ x: 0, y: 0 });
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const appContainerRef = useRef<HTMLDivElement | null>(null);

  // Search State
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);

  // Persistent cache of node and link objects so react-force-graph-3d preserves physics state
  const graphNodesCache = useRef(new Map<string, GraphNode>());
  const graphLinksCache = useRef(new Map<string, GraphLink>());

  // Checkout / Time-Travel State
  const [checkoutState, setCheckoutState] = useState<CheckoutState | null>(null);
  const [checkoutConfirm, setCheckoutConfirm] = useState<{
    hash: string;
    originalRef?: string | null;
  } | null>(null);
  const [checkoutResult, setCheckoutResult] = useState<string | null>(null);
  const [isCheckingOut, setIsCheckingOut] = useState(false);

  // WebM recording state
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Toast State
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(1);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastItem['type'] = 'info') => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const saveRecentRepo = useCallback((type: 'local' | 'github', target: string, name: string) => {
    setRecentRepos((prev) => {
      const filtered = prev.filter((r) => !(r.type === type && r.target === target));
      const updated = [{ type, target, name, lastOpened: Date.now() }, ...filtered].slice(0, 6);
      try {
        localStorage.setItem(RECENT_REPOS_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage errors
      }
      return updated;
    });
  }, []);

  const removeRecentRepo = useCallback((repo: RecentRepo) => {
    setRecentRepos((prev) => {
      const updated = prev.filter((r) => !(r.type === repo.type && r.target === repo.target));
      try {
        localStorage.setItem(RECENT_REPOS_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage errors
      }
      return updated;
    });
  }, []);

  const handleChangeAiSettings = useCallback((next: AiSettings) => {
    setAiSettings(next);
    try {
      const toStore = { ...next, openaiKey: '' };
      localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(toStore));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const positionTooltip = (clientX: number, clientY: number) => {
    if (!tooltipRef.current) return;
    const x = Math.max(12, Math.min(clientX + 20, window.innerWidth - 320));
    const y = Math.max(12, Math.min(clientY + 20, window.innerHeight - 230));
    tooltipRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };

  useEffect(() => {
    if (hoverNode) {
      positionTooltip(mousePosRef.current.x, mousePosRef.current.y);
    }
  }, [hoverNode]);

  // Track mouse globally via ref/DOM transform so hovering doesn't re-render the whole React tree
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      mousePosRef.current.x = e.clientX;
      mousePosRef.current.y = e.clientY;
      positionTooltip(e.clientX, e.clientY);
    };
    window.addEventListener('mousemove', handleMouseMove);

    const handleGlobalError = (event: ErrorEvent) => {
      fetch('/api/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Global Error: ${event.message}\nStack: ${event.error?.stack}`,
        }),
      }).catch(() => {});
    };
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      fetch('/api/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Unhandled Promise: ${event.reason?.stack || event.reason}`,
        }),
      }).catch(() => {});
    };
    window.addEventListener('error', handleGlobalError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('error', handleGlobalError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  const resetGraphCaches = useCallback(() => {
    graphNodesCache.current.forEach((node) => {
      disposeThreeObject(node.__threeObj);
    });
    graphNodesCache.current.clear();
    graphLinksCache.current.clear();
    setCollapsedDirs(new Set());
    setPinnedPositions({});
    setContextMenu(null);
    setIsStudioOpen(false);
    setIsHelpOpen(false);
    setSelectedFile(null);
    setHoverNode(null);
    setStory('');
    setStoryFromCache(false);
    setSearchQuery('');
    setCompareState({ enabled: false, idxA: 0, idxB: 0 });
  }, []);

  const loadHistoryData = useCallback(
    (data: RepoHistoryResponse) => {
      if (data.commits && data.commits.length > 0) {
        resetGraphCaches();
        setCommits(data.commits);
        setBaseFiles(Array.isArray(data.baseFiles) ? data.baseFiles : []);
        setRefs(Array.isArray(data.refs) ? data.refs : []);
        const latestIdx = data.commits.length - 1;
        setCurrentCommitIdx(latestIdx);
        setCompareState({
          enabled: false,
          idxA: Math.max(0, latestIdx - Math.min(20, latestIdx)),
          idxB: latestIdx,
        });
        const nextRepoName = data.repoName || 'Repository';
        setRepoName(nextRepoName);
        setPinnedPositions(loadPinsForRepo(nextRepoName));
        if (data.checkoutState) setCheckoutState(data.checkoutState);
        setRepoKey(`${nextRepoName}:${data.commits[0]?.hash || ''}:${Date.now()}`);
        setBrowseError(null);
        setIsAnalyzed(true);
      } else {
        showToast('No commits found or invalid repository.', 'error');
      }
    },
    [resetGraphCaches, showToast]
  );

  // Persist user-pinned 3D node positions per repository
  useEffect(() => {
    if (!isAnalyzed || !repoName) return;
    savePinsForRepo(repoName, pinnedPositions);
  }, [isAnalyzed, repoName, pinnedPositions]);

  useEffect(() => {
    fetch('/api/history')
      .then((res) => res.json())
      .then((data: RepoHistoryResponse) => {
        if (!data.error && data.commits && data.commits.length > 0) {
          loadHistoryData(data);
        }
      })
      .catch(() => {});
  }, [loadHistoryData]);

  useEffect(() => {
    const eventSource = new EventSource('/api/watch');
    eventSource.onmessage = () => {
      if (isAnalyzed) {
        fetch('/api/history')
          .then((res) => res.json())
          .then((data: RepoHistoryResponse) => {
            if (!data.error && data.commits && data.commits.length > 0) {
              setCommits(data.commits);
              setBaseFiles(Array.isArray(data.baseFiles) ? data.baseFiles : []);
              setRefs(Array.isArray(data.refs) ? data.refs : []);
              if (data.checkoutState) setCheckoutState(data.checkoutState);
            }
          })
          .catch(() => {});
      }
    };
    return () => eventSource.close();
  }, [isAnalyzed]);

  // Playback timer respecting selected playbackSpeed
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    if (isPlaying && currentCommitIdx < commits.length - 1) {
      const delayMs = Math.max(120, Math.round(1000 / playbackSpeed));
      interval = setInterval(() => {
        setCurrentCommitIdx((prev) => Math.min(prev + 1, commits.length - 1));
      }, delayMs);
    } else if (currentCommitIdx >= commits.length - 1) {
      setIsPlaying(false);
    }
    return () => clearInterval(interval);
  }, [isPlaying, playbackSpeed, currentCommitIdx, commits.length]);

  // Trigger Commit Pulse whenever timeline steps forward/backward
  useEffect(() => {
    if (!isAnalyzed || commits.length === 0 || !commitPulse || compareState.enabled) return;
    setPulseSeq((s) => s + 1);
  }, [currentCommitIdx, isAnalyzed, commits.length, commitPulse, compareState.enabled]);

  // Auto-load cached story when scrubbing commits or switching AI provider
  const currentCommit = commits[currentCommitIdx];
  useEffect(() => {
    if (!currentCommit) return;
    const cached = getCachedStory(repoName, currentCommit.hash, aiSettings);
    if (cached) {
      setStory(cached);
      setStoryFromCache(true);
    } else {
      setStory('');
      setStoryFromCache(false);
    }
  }, [currentCommit, repoName, aiSettings, getCachedStory]);

  // Keyboard shortcuts: Space, Left/Right, /, Ctrl+K, Esc
  useEffect(() => {
    if (!isAnalyzed) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSidebarOpen(true);
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
        return;
      }

      if (isEditable) {
        if (e.key === 'Escape') {
          target?.blur();
          setIsSearchFocused(false);
        }
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        setIsSidebarOpen(true);
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
        });
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setCameraAction((prev) => ({ type: 'fit', seq: (prev?.seq || 0) + 1 }));
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentCommitIdx((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentCommitIdx((prev) => Math.min(Math.max(0, commits.length - 1), prev + 1));
      } else if (e.key === 'Escape') {
        if (contextMenu) {
          setContextMenu(null);
        } else if (isStudioOpen || isHelpOpen) {
          setIsStudioOpen(false);
          setIsHelpOpen(false);
        } else if (checkoutConfirm) {
          setCheckoutConfirm(null);
        } else if (checkoutResult) {
          setCheckoutResult(null);
        } else if (selectedFile) {
          setSelectedFile(null);
        } else if (compareState.enabled) {
          setCompareState((prev) => ({ ...prev, enabled: false }));
        } else if (searchQuery) {
          setSearchQuery('');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isAnalyzed,
    commits.length,
    contextMenu,
    isStudioOpen,
    isHelpOpen,
    checkoutConfirm,
    checkoutResult,
    selectedFile,
    compareState.enabled,
    searchQuery,
  ]);

  // Clean up MediaRecorder on unmount
  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const handleBrowse = async () => {
    setBrowseError(null);
    try {
      const res = await fetch('/api/browse');
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Folder picker unavailable on this system.';
        setBrowseError(msg);
        showToast(msg, 'warning');
        return;
      }
      if (data.path) {
        setInputPath(data.path);
      }
    } catch {
      const msg = 'Failed to open directory picker. Please enter the repository path manually.';
      setBrowseError(msg);
      showToast(msg, 'error');
    }
  };

  const analyzeLocalPath = useCallback(
    async (targetPath: string) => {
      if (!targetPath) return;
      setIsAnalyzing(true);
      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: targetPath }),
        });
        const data: RepoHistoryResponse = await res.json();
        if (!res.ok || data.error) {
          showToast(data.error || 'Failed to analyze repository.', 'error');
        } else {
          saveRecentRepo('local', targetPath, data.repoName || targetPath);
          loadHistoryData(data);
        }
      } catch {
        showToast('Failed to analyze repository.', 'error');
      } finally {
        setIsAnalyzing(false);
      }
    },
    [loadHistoryData, saveRecentRepo, showToast]
  );

  const analyzeGithubTarget = useCallback(
    async (targetUrl: string) => {
      if (!targetUrl) return;
      setIsAnalyzing(true);
      try {
        const res = await fetch('/api/analyze-github', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: targetUrl }),
        });
        const data: RepoHistoryResponse = await res.json();
        if (!res.ok || data.error) {
          showToast(data.error || 'Failed to clone or analyze GitHub repository.', 'error');
        } else {
          saveRecentRepo('github', targetUrl, data.repoName || targetUrl);
          loadHistoryData(data);
        }
      } catch {
        showToast(
          'Failed to clone or analyze repository. Make sure it is public and git is installed.',
          'error'
        );
      } finally {
        setIsAnalyzing(false);
      }
    },
    [loadHistoryData, saveRecentRepo, showToast]
  );

  // Store periodic checkpoints instead of N full Set snapshots to keep memory & GC light on large repos
  const fileCheckpoints = useMemo(() => {
    if (commits.length === 0) return [];
    const checkpoints: Set<string>[] = [];
    const active = new Set<string>(baseFiles);

    for (let i = 0; i < commits.length; i++) {
      applyCommitChanges(active, commits[i].changes);
      if (i % CHECKPOINT_STRIDE === 0) {
        checkpoints.push(new Set(active));
      }
    }
    return checkpoints;
  }, [commits, baseFiles]);

  const getActiveFilesAt = useCallback(
    (commitIdx: number): Set<string> => {
      if (commits.length === 0 || fileCheckpoints.length === 0) return new Set();
      const clamped = Math.max(0, Math.min(commitIdx, commits.length - 1));
      const cpIdx = Math.floor(clamped / CHECKPOINT_STRIDE);
      const cpCommitIdx = cpIdx * CHECKPOINT_STRIDE;

      const active = new Set<string>(fileCheckpoints[cpIdx] || []);
      for (let i = cpCommitIdx + 1; i <= clamped; i++) {
        applyCommitChanges(active, commits[i].changes);
      }
      return active;
    },
    [commits, fileCheckpoints]
  );

  const deferredCommitIdx = useDeferredValue(currentCommitIdx); // fix lagov polzunka

  // Compute churn & author ownership up to active commit for Hotspots / Authors lenses
  const repoMetrics = useMemo(() => {
    const churnMap = new Map<string, number>();
    const authorMap = new Map<string, Map<string, number>>();
    const globalAuthorCounts = new Map<string, number>();

    if (commits.length === 0) {
      return { churnMap, authorMap, maxChurn: 1, topAuthors: [] };
    }

    const endIdx = compareState.enabled
      ? Math.max(compareState.idxA, compareState.idxB)
      : Math.max(0, Math.min(deferredCommitIdx, commits.length - 1));

    for (let i = 0; i <= endIdx; i++) {
      const c = commits[i];
      for (let j = 0; j < c.changes.length; j++) {
        const ch = c.changes[j];
        if (ch.status === 'R' && ch.oldPath) {
          const prevChurn = churnMap.get(ch.oldPath) || 0;
          if (prevChurn > 0) {
            churnMap.set(ch.path, (churnMap.get(ch.path) || 0) + prevChurn);
            churnMap.delete(ch.oldPath);
          }
          const prevAuthors = authorMap.get(ch.oldPath);
          if (prevAuthors) {
            authorMap.set(ch.path, prevAuthors);
            authorMap.delete(ch.oldPath);
          }
        }
        if (ch.status !== 'D') {
          churnMap.set(ch.path, (churnMap.get(ch.path) || 0) + 1);
          let fileAuthors = authorMap.get(ch.path);
          if (!fileAuthors) {
            fileAuthors = new Map<string, number>();
            authorMap.set(ch.path, fileAuthors);
          }
          fileAuthors.set(c.author, (fileAuthors.get(c.author) || 0) + 1);
          globalAuthorCounts.set(c.author, (globalAuthorCounts.get(c.author) || 0) + 1);
        }
      }
    }

    let maxChurn = 1;
    churnMap.forEach((cnt) => {
      if (cnt > maxChurn) maxChurn = cnt;
    });

    const topAuthors = [...globalAuthorCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count, color: getAuthorColor(name) }));

    return { churnMap, authorMap, maxChurn, topAuthors };
  }, [commits, deferredCommitIdx, compareState.enabled, compareState.idxA, compareState.idxB]);

  const { graphData, compareSummary, activeFilesList, firstSearchMatchId, matchCount, searchMatches } =
    useMemo(() => {
      if (commits.length === 0 || fileCheckpoints.length === 0) {
        return {
          graphData: { nodes: [], links: [] },
          compareSummary: null as CompareSummary | null,
          activeFilesList: [] as string[],
          firstSearchMatchId: null as string | null,
          matchCount: 0,
          searchMatches: [] as { id: string; name: string; group: number }[],
        };
      }

    const clampedIdx = Math.max(0, Math.min(deferredCommitIdx, commits.length - 1));
    const changeStatusMap = new Map<string, string>();
    let filesToRender: Set<string>;
    let computedCompareSummary: CompareSummary | null = null;

    if (compareState.enabled) {
      const filesA = getActiveFilesAt(compareState.idxA);
      const filesB = getActiveFilesAt(compareState.idxB);
      const low = Math.min(compareState.idxA, compareState.idxB);
      const high = Math.max(compareState.idxA, compareState.idxB);

      const touchedBetween = new Set<string>();
      for (let i = low + 1; i <= high; i++) {
        for (const ch of commits[i].changes) {
          touchedBetween.add(ch.path);
        }
      }

      filesToRender = new Set<string>([...filesA, ...filesB]);
      const added: string[] = [];
      const modified: string[] = [];
      const removed: string[] = [];

      filesToRender.forEach((fp) => {
        const inA = filesA.has(fp);
        const inB = filesB.has(fp);
        if (!inA && inB) {
          changeStatusMap.set(fp, 'A');
          added.push(fp);
        } else if (inA && !inB) {
          changeStatusMap.set(fp, 'D');
          removed.push(fp);
        } else if (touchedBetween.has(fp)) {
          changeStatusMap.set(fp, 'M');
          modified.push(fp);
        }
      });

      computedCompareSummary = { added, modified, removed };
    } else {
      filesToRender = getActiveFilesAt(clampedIdx);
      const targetCommit = commits[clampedIdx];
      if (targetCommit) {
        targetCommit.changes.forEach((c) => {
          changeStatusMap.set(c.path, c.status);
        });
      }
    }

    const allNodesMap = new Map<string, GraphNode>();
    const allLinks: { source: string; target: string }[] = [];
    const parentMap = new Map<string, string>();

    allNodesMap.set('ROOT', { id: 'ROOT', name: repoName, group: 1, depth: 0 });

    filesToRender.forEach((filepath) => {
      const parts = filepath.split('/');
      let currentPath = '';

      for (let index = 0; index < parts.length; index++) {
        const part = parts[index];
        const isFile = index === parts.length - 1;
        const prevPath = currentPath || 'ROOT';
        currentPath = currentPath ? `${currentPath}/${part}` : part;

        if (!allNodesMap.has(currentPath)) {
          allNodesMap.set(currentPath, {
            id: currentPath,
            name: part,
            group: isFile ? 2 : 1,
            depth: index + 1,
          });
          allLinks.push({ source: prevPath, target: currentPath });
          parentMap.set(currentPath, prevPath);
        }
      }
    });

    // Count hidden descendant items inside every collapsed directory so folders show badges like src (42)
    const hiddenCountMap = new Map<string, number>();
    if (collapsedDirs.size > 0) {
      allNodesMap.forEach((_node, id) => {
        if (id === 'ROOT') return;
        let curr = parentMap.get(id);
        while (curr) {
          if (collapsedDirs.has(curr)) {
            hiddenCountMap.set(curr, (hiddenCountMap.get(curr) || 0) + 1);
          }
          curr = parentMap.get(curr);
        }
      });
    }

    const visibleNodes: GraphNode[] = [];
    const visibleLinks: GraphLink[] = [];
    const visibilityMemo = new Map<string, boolean>();
    visibilityMemo.set('ROOT', true);

    const isVisible = (nodeId: string): boolean => {
      const cached = visibilityMemo.get(nodeId);
      if (cached !== undefined) return cached;

      const parentId = parentMap.get(nodeId);
      if (!parentId) {
        visibilityMemo.set(nodeId, true);
        return true;
      }

      const visible = !collapsedDirs.has(parentId) && isVisible(parentId);
      visibilityMemo.set(nodeId, visible);
      return visible;
    };

    const matchedPaths = new Set<string>();
    const allMatchedNodes: { id: string; name: string; group: number }[] = [];
    let firstMatch: string | null = null;
    let directMatches = 0;

    if (deferredSearchQuery) {
      const lowerQuery = deferredSearchQuery.toLowerCase();
      allNodesMap.forEach((node, id) => {
        if (
          id !== 'ROOT' &&
          (node.name.toLowerCase().includes(lowerQuery) || id.toLowerCase().includes(lowerQuery))
        ) {
          directMatches++;
          allMatchedNodes.push({ id, name: node.name, group: node.group });
          let current = id;
          while (current) {
            matchedPaths.add(current);
            current = parentMap.get(current) || '';
          }
        }
      });

      allMatchedNodes.sort((a, b) => {
        const aNameHit = a.name.toLowerCase().includes(lowerQuery) ? 0 : 1;
        const bNameHit = b.name.toLowerCase().includes(lowerQuery) ? 0 : 1;
        if (aNameHit !== bNameHit) return aNameHit - bNameHit;
        if (a.group !== b.group) return a.group - b.group;
        return a.id.length - b.id.length || a.id.localeCompare(b.id);
      });
      firstMatch = allMatchedNodes[0]?.id || null;
    }

    const topSearchMatches = allMatchedNodes.slice(0, 10);

    const isMatched = (nodeId: string): boolean => {
      if (!deferredSearchQuery) return true;
      return matchedPaths.has(nodeId);
    };

    const nodeCache = graphNodesCache.current;
    const linkCache = graphLinksCache.current;

    allNodesMap.forEach((node, id) => {
      if (isVisible(id)) {
        let graphNode = nodeCache.get(id);

        if (!graphNode) {
          graphNode = { ...node };
          const parentId = parentMap.get(id);
          const parentNode = parentId ? nodeCache.get(parentId) : null;
          if (parentNode && parentNode.x != null && parentNode.y != null && parentNode.z != null) {
            graphNode.x = parentNode.x + (Math.random() - 0.5) * 8;
            graphNode.y = parentNode.y + (Math.random() - 0.5) * 8;
            graphNode.z = parentNode.z + (Math.random() - 0.5) * 8;
          }
          nodeCache.set(id, graphNode);
        }

        graphNode.name = node.name;
        graphNode.depth = node.depth;
        graphNode.isCollapsed = collapsedDirs.has(id);
        graphNode.hiddenCount = hiddenCountMap.get(id) || 0;
        graphNode.isFaded = !isMatched(id);
        graphNode.status = changeStatusMap.get(id) || null;

        const pinPos = pinnedPositions[id];
        if (pinPos) {
          graphNode.fx = pinPos.x;
          graphNode.fy = pinPos.y;
          graphNode.fz = pinPos.z;
          graphNode.isPinned = true;
        } else {
          delete graphNode.fx;
          delete graphNode.fy;
          delete graphNode.fz;
          graphNode.isPinned = false;
        }

        if (node.group === 2) {
          const lang = getLanguageForPath(id);
          const churn = repoMetrics.churnMap.get(id) || 0;
          const fileAuthors = repoMetrics.authorMap.get(id);
          let primaryAuthor = '';
          let topCount = -1;
          if (fileAuthors) {
            fileAuthors.forEach((cnt, authorName) => {
              if (cnt > topCount) {
                topCount = cnt;
                primaryAuthor = authorName;
              }
            });
          }

          graphNode.language = lang.label;
          graphNode.churnCount = churn;
          graphNode.primaryAuthor = primaryAuthor || undefined;
          graphNode.authorCount = fileAuthors?.size || 0;

          if (compareState.enabled || colorMode === 'structure') {
            graphNode.customColor = null;
            graphNode.sizeBoost = 0;
          } else if (colorMode === 'languages') {
            graphNode.customColor = lang.color;
            graphNode.sizeBoost = 0;
          } else if (colorMode === 'hotspots') {
            graphNode.customColor = getChurnColor(churn, repoMetrics.maxChurn);
            graphNode.sizeBoost = Math.min(10, (churn / repoMetrics.maxChurn) * 10);
          } else if (colorMode === 'authors') {
            graphNode.customColor = primaryAuthor ? getAuthorColor(primaryAuthor) : '#94a3b8';
            graphNode.sizeBoost = 0;
          }
        } else {
          graphNode.customColor = null;
          graphNode.sizeBoost = 0;
        }

        visibleNodes.push(graphNode);
      }
    });

    for (let i = 0; i < allLinks.length; i++) {
      const link = allLinks[i];
      if (isVisible(link.source) && isVisible(link.target)) {
        const linkId = `${link.source}->${link.target}`;
        let graphLink = linkCache.get(linkId);
        if (!graphLink) {
          graphLink = { ...link };
          linkCache.set(linkId, graphLink);
        }
        visibleLinks.push(graphLink);
      }
    }

    return {
      graphData: { nodes: visibleNodes, links: visibleLinks },
      compareSummary: computedCompareSummary,
      activeFilesList: [...filesToRender].sort(),
      firstSearchMatchId: firstMatch,
      matchCount: directMatches,
      searchMatches: topSearchMatches,
    };
  }, [
    commits,
    deferredCommitIdx,
    collapsedDirs,
    pinnedPositions,
    repoName,
    deferredSearchQuery,
    fileCheckpoints,
    compareState,
    getActiveFilesAt,
    colorMode,
    repoMetrics,
  ]);

  // Compute full rename-aware File Time-Travel history for selectedFile
  const fileHistory = useMemo<FileHistoryEntry[]>(() => {
    if (!selectedFile || commits.length === 0) return [];
    const entries: FileHistoryEntry[] = [];
    const safeIdx = Math.max(0, Math.min(currentCommitIdx, commits.length - 1));

    // Walk backward to trace previous names across renames
    let backwardPath = selectedFile;
    const backwardMatches: FileHistoryEntry[] = [];
    for (let i = safeIdx; i >= 0; i--) {
      const c = commits[i];
      const match = c.changes.find((ch) => ch.path === backwardPath);
      if (match) {
        backwardMatches.push({
          idx: i,
          hash: c.hash,
          date: c.date,
          message: c.message,
          status: match.status,
          path: match.path,
        });
        if (match.status === 'R' && match.oldPath) {
          backwardPath = match.oldPath;
        }
      }
    }
    backwardMatches.reverse();
    entries.push(...backwardMatches);

    // Walk forward to trace renames after currentCommitIdx
    let forwardPath = selectedFile;
    for (let i = safeIdx + 1; i < commits.length; i++) {
      const c = commits[i];
      const match = c.changes.find(
        (ch) => ch.path === forwardPath || (ch.status === 'R' && ch.oldPath === forwardPath)
      );
      if (match) {
        entries.push({
          idx: i,
          hash: c.hash,
          date: c.date,
          message: c.message,
          status: match.status,
          path: match.path,
        });
        if (match.status === 'R') {
          forwardPath = match.path;
        }
      }
    }

    return entries;
  }, [selectedFile, commits, currentCommitIdx]);

  const fetchFileInspection = useCallback(
    (filePath: string, commit: Commit, preferDiff: boolean, isDeleted: boolean) => {
      setSelectedFile(filePath);
      setFileContent('Loading...');
      setFileIsImage(false);
      setFileIsSvg(false);
      setFileImageMime(null);
      setFileImageBase64(null);
      setFileFromParent(false);

      const encodedHash = encodeURIComponent(commit.hash);
      const encodedPath = encodeURIComponent(filePath);

      const apiEndpoint = preferDiff
        ? `/api/diff?hash=${encodedHash}&path=${encodedPath}`
        : `/api/file?hash=${encodedHash}&path=${encodedPath}${isDeleted ? '&rev=parent' : ''}`;

      fetch(apiEndpoint)
        .then((res) => res.json())
        .then((data) => {
          setIsFileDiff(Boolean(data.isDiff) && !data.isBinary);
          setFileIsImage(Boolean(data.isImage));
          setFileIsSvg(Boolean(data.isSvg));
          setFileImageMime(data.mimeType || null);
          setFileImageBase64(data.contentBase64 || null);
          setFileFromParent(Boolean(data.fromParent));
          setFileContent(data.content || data.error || (data.isImage ? '' : 'No content available.'));
        })
        .catch(() => setFileContent('Failed to load file.'));
    },
    []
  );

  const selectedFileChange = useMemo(() => {
    if (!selectedFile || !currentCommit) return null;
    return currentCommit.changes.find((ch) => ch.path === selectedFile) || null;
  }, [selectedFile, currentCommit]);

  const handleNodeClick = (node: GraphNode) => {
    if (!currentCommit) return;

    if (node.group === 1) {
      if (node.id === 'ROOT') return; // don't collapse the whole repo into one dot
      setCollapsedDirs((prev) => {
        const next = new Set(prev);
        if (next.has(node.id)) next.delete(node.id);
        else next.add(node.id);
        return next;
      });
    } else if (node.group === 2) {
      if (compareState.enabled) {
        const targetCommit =
          node.status === 'D' ? commits[compareState.idxA] : commits[compareState.idxB];
        if (targetCommit) {
          fetchFileInspection(node.id, targetCommit, false, false);
        }
        return;
      }
      const isChanged = Boolean(node.status);
      const isDeleted = node.status === 'D';
      fetchFileInspection(node.id, currentCommit, isChanged, isDeleted);
    }
  };

  const pinnedCount = useMemo(() => Object.keys(pinnedPositions).length, [pinnedPositions]);

  const handleChangeSceneSettings = useCallback((next: SceneSettings) => {
    setSceneSettings(next);
    try {
      localStorage.setItem(SCENE_SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const handleNodeDragEnd = useCallback((nodeId: string, pos: NodePosition) => {
    setPinnedPositions((prev) => ({
      ...prev,
      [nodeId]: { x: pos.x, y: pos.y, z: pos.z },
    }));
  }, []);

  const handleNodeContextMenu = useCallback((node: GraphNode, x: number, y: number) => {
    setContextMenu({ node, x, y });
  }, []);

  const handleTogglePin = useCallback(
    (node: GraphNode) => {
      const wasPinned = Boolean(pinnedPositions[node.id]);
      if (wasPinned) {
        setPinnedPositions((prev) => {
          const next = { ...prev };
          delete next[node.id];
          return next;
        });
        showToast(`Unpinned "${node.name}".`, 'info');
        return;
      }

      const cached = graphNodesCache.current.get(node.id);
      const x = node.x ?? cached?.x ?? 0;
      const y = node.y ?? cached?.y ?? 0;
      const z = node.z ?? cached?.z ?? 0;
      setPinnedPositions((prev) => ({
        ...prev,
        [node.id]: { x, y, z },
      }));
      showToast(`Pinned "${node.name}" at its current 3D position.`, 'success');
    },
    [pinnedPositions, showToast]
  );

  const handlePinBranch = useCallback(
    (node: GraphNode) => {
      const additions: Record<string, NodePosition> = {};
      let count = 0;
      for (const n of graphData.nodes) {
        if (node.id === 'ROOT' || n.id === node.id || n.id.startsWith(`${node.id}/`)) {
          const cached = graphNodesCache.current.get(n.id);
          const x = n.x ?? cached?.x ?? 0;
          const y = n.y ?? cached?.y ?? 0;
          const z = n.z ?? cached?.z ?? 0;
          additions[n.id] = { x, y, z };
          count++;
        }
      }
      if (count > 0) {
        setPinnedPositions((prev) => ({ ...prev, ...additions }));
        showToast(`Pinned ${count} node(s) in "${node.name}".`, 'success');
      }
    },
    [graphData.nodes, showToast]
  );

  const handleUnpinBranch = useCallback(
    (node: GraphNode) => {
      let removed = 0;
      const next: Record<string, NodePosition> = {};
      for (const [id, pos] of Object.entries(pinnedPositions)) {
        if (node.id === 'ROOT' || id === node.id || id.startsWith(`${node.id}/`)) {
          removed++;
        } else {
          next[id] = pos;
        }
      }
      if (removed > 0) {
        setPinnedPositions(next);
        showToast(`Unpinned ${removed} node(s) in "${node.name}".`, 'info');
      }
    },
    [pinnedPositions, showToast]
  );

  const handlePinAllVisible = useCallback(() => {
    const additions: Record<string, NodePosition> = {};
    for (const n of graphData.nodes) {
      const cached = graphNodesCache.current.get(n.id);
      additions[n.id] = {
        x: n.x ?? cached?.x ?? 0,
        y: n.y ?? cached?.y ?? 0,
        z: n.z ?? cached?.z ?? 0,
      };
    }
    setPinnedPositions((prev) => ({ ...prev, ...additions }));
    showToast(`Pinned all ${graphData.nodes.length} visible node(s).`, 'success');
  }, [graphData.nodes, showToast]);

  const handleUnpinAll = useCallback(() => {
    setPinnedPositions({});
    showToast('Cleared all pinned node positions.', 'info');
  }, [showToast]);

  const handleFitCamera = useCallback(() => {
    setCameraAction((prev) => ({ type: 'fit', seq: (prev?.seq || 0) + 1 }));
  }, []);

  const expandAncestors = useCallback((nodeId: string) => {
    if (!nodeId || nodeId === 'ROOT') return;
    const parts = nodeId.split('/');
    if (parts.length <= 1) return;
    setCollapsedDirs((prev) => {
      let changed = false;
      const next = new Set(prev);
      let acc = '';
      for (let i = 0; i < parts.length - 1; i++) {
        acc = acc ? `${acc}/${parts[i]}` : parts[i];
        if (next.has(acc)) {
          next.delete(acc);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const revealAndFocusNode = useCallback(
    (nodeId: string, inspectIfFile: boolean) => {
      expandAncestors(nodeId);
      setIsSearchFocused(false);
      searchInputRef.current?.blur();
      setFocusRequest((prev) => ({ nodeId, seq: (prev?.seq || 0) + 1 }));

      if (inspectIfFile && currentCommit) {
        if (compareState.enabled) {
          const targetCommit = commits[compareState.idxB];
          if (targetCommit) {
            fetchFileInspection(nodeId, targetCommit, false, false);
          }
        } else {
          const ch = currentCommit.changes.find((c) => c.path === nodeId);
          fetchFileInspection(nodeId, currentCommit, Boolean(ch), ch?.status === 'D');
        }
      }
    },
    [expandAncestors, currentCommit, compareState.enabled, compareState.idxB, commits, fetchFileInspection]
  );

  const handleSelectFileFromInspector = (filePath: string, status: string) => {
    if (!currentCommit) return;
    expandAncestors(filePath);
    if (compareState.enabled) {
      const targetCommit =
        status === 'D' ? commits[compareState.idxA] : commits[compareState.idxB];
      if (targetCommit) {
        fetchFileInspection(filePath, targetCommit, false, false);
      }
      setFocusRequest((prev) => ({ nodeId: filePath, seq: (prev?.seq || 0) + 1 }));
      return;
    }
    const isDeleted = status === 'D';
    fetchFileInspection(filePath, currentCommit, true, isDeleted);
    if (!isDeleted) {
      setFocusRequest((prev) => ({ nodeId: filePath, seq: (prev?.seq || 0) + 1 }));
    }
  };

  const handleToggleFileDiff = (showDiff: boolean) => {
    if (!selectedFile || !currentCommit) return;
    const isDeleted = selectedFileChange?.status === 'D';
    fetchFileInspection(selectedFile, currentCommit, showDiff, isDeleted);
  };

  const handleJumpToFileHistory = (idx: number, pathAtCommit: string) => {
    const targetCommit = commits[idx];
    if (!targetCommit) return;
    setIsPlaying(false);
    setCurrentCommitIdx(idx);
    const ch = targetCommit.changes.find((c) => c.path === pathAtCommit);
    fetchFileInspection(pathAtCommit, targetCommit, Boolean(ch), ch?.status === 'D');
  };

  const handleCopyFileContent = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      showToast('Copied to clipboard.', 'success');
    } catch {
      showToast('Clipboard write permission denied.', 'error');
    }
  };

  const handleExportSnapshot = () => {
    if (!currentCommit) return;
    downloadCommitSnapshotHtml({
      repoName,
      commit: currentCommit,
      commitIndex: currentCommitIdx,
      totalCommits: commits.length,
      activeFiles: activeFilesList,
      story: story || undefined,
    });
    showToast('Downloaded commit snapshot HTML.', 'success');
  };

  const handleToggleRecord = () => {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      return;
    }

    const canvas = appContainerRef.current?.querySelector('canvas');
    if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      showToast('WebM canvas recording is not supported in this browser.', 'error');
      return;
    }

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';

    try {
      const stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType });
      recordedChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        setIsRecording(false);
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `reporewind-${repoName.replace(/[^a-z0-9_-]+/gi, '-')}-timelapse.webm`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          showToast('Saved WebM timelapse.', 'success');
        }
        stream.getTracks().forEach((t) => t.stop());
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      showToast('Recording 3D timelapse (WebM)... Click Stop REC when done.', 'info');
    } catch {
      showToast('Could not start WebM recording.', 'error');
    }
  };

  const handleCheckout = async () => {
    if (!currentCommit) return;
    try {
      const res = await fetch('/api/checkout-status');
      if (res.ok) {
        const latestState: CheckoutState = await res.json();
        setCheckoutState(latestState);
        if (latestState.isDirty) {
          showToast(
            'Working tree has uncommitted changes. Commit or stash them before checking out.',
            'warning'
          );
          return;
        }
        setCheckoutConfirm({
          hash: currentCommit.hash,
          originalRef: latestState.originalRef,
        });
        return;
      }
    } catch {
      // Fallback to modal if status check fails transiently
    }
    setCheckoutConfirm({
      hash: currentCommit.hash,
      originalRef: checkoutState?.originalRef,
    });
  };

  const executeCheckout = () => {
    if (!checkoutConfirm) return;
    const targetHash = checkoutConfirm.hash;
    setCheckoutConfirm(null);
    setIsCheckingOut(true);

    fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hash: targetHash }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.state) setCheckoutState(data.state);
        if (data.error) {
          setCheckoutResult(data.error);
          showToast(data.error, 'error');
        } else {
          setCheckoutResult(data.message);
          showToast(data.message, 'success');
        }
      })
      .catch(() => {
        setCheckoutResult('Network error while checking out.');
        showToast('Network error while checking out.', 'error');
      })
      .finally(() => setIsCheckingOut(false));
  };

  const handleReturnCheckout = () => {
    setIsCheckingOut(true);
    fetch('/api/checkout-return', { method: 'POST' })
      .then((res) => res.json())
      .then((data) => {
        if (data.state) setCheckoutState(data.state);
        if (data.error) {
          showToast(data.error, 'error');
        } else {
          showToast(data.message, 'success');
        }
      })
      .catch(() => showToast('Network error while returning to original branch.', 'error'))
      .finally(() => setIsCheckingOut(false));
  };

  const handleOpenRecent = (repo: RecentRepo) => {
    if (repo.type === 'local') {
      setTab('local');
      setInputPath(repo.target);
      analyzeLocalPath(repo.target);
    } else {
      setTab('github');
      setGithubUrl(repo.target);
      analyzeGithubTarget(repo.target);
    }
  };

  return (
    <>
      {!isAnalyzed ? (
        <LandingView
          tab={tab}
          onTabChange={setTab}
          inputPath={inputPath}
          onInputPathChange={setInputPath}
          githubUrl={githubUrl}
          onGithubUrlChange={setGithubUrl}
          isAnalyzing={isAnalyzing}
          browseError={browseError}
          recentRepos={recentRepos}
          onOpenRecent={handleOpenRecent}
          onRemoveRecent={removeRecentRepo}
          onBrowse={handleBrowse}
          onAnalyzeLocal={() => analyzeLocalPath(inputPath)}
          onAnalyzeLocalPath={(droppedPath) => analyzeLocalPath(droppedPath)}
          onAnalyzeGithub={() => analyzeGithubTarget(githubUrl)}
        />
      ) : (
        <div
          className={`app-container ${isStudioOpen || isHelpOpen ? 'popover-open' : ''}`.trim()}
          ref={appContainerRef}
        >
          <ErrorBoundary>
            <Scene
              data={graphData}
              repoKey={repoKey}
              colorMode={compareState.enabled ? 'structure' : colorMode}
              labelMode={labelMode}
              sceneSettings={sceneSettings}
              commitPulse={commitPulse}
              pulseSeq={pulseSeq}
              focusRequest={focusRequest}
              cameraAction={cameraAction}
              hasSearchQuery={Boolean(deferredSearchQuery)}
              selectedFile={selectedFile}
              hoveredNodeId={hoverNode?.id || null}
              onNodeClick={handleNodeClick}
              onNodeHover={setHoverNode}
              onNodeDragEnd={handleNodeDragEnd}
              onNodeContextMenu={handleNodeContextMenu}
            />

            <CheckoutModal
              checkoutConfirm={checkoutConfirm}
              checkoutResult={checkoutResult}
              onCancelConfirm={() => setCheckoutConfirm(null)}
              onProceedConfirm={executeCheckout}
              onCloseResult={() => setCheckoutResult(null)}
            />
          </ErrorBoundary>

          <TopHudBar
            colorMode={colorMode}
            onChangeColorMode={setColorMode}
            labelMode={labelMode}
            onCycleLabelMode={() =>
              setLabelMode((prev) =>
                prev === 'auto' ? 'none' : prev === 'none' ? 'all' : 'auto'
              )
            }
            commitPulse={commitPulse}
            onTogglePulse={() => setCommitPulse((prev) => !prev)}
            compareEnabled={compareState.enabled}
            onToggleCompare={() =>
              setCompareState((prev) => ({
                ...prev,
                enabled: !prev.enabled,
                idxB: prev.enabled ? prev.idxB : currentCommitIdx,
              }))
            }
            isRecording={isRecording}
            onToggleRecord={handleToggleRecord}
            layoutClass={!isSidebarOpen ? 'sidebar-collapsed' : selectedFile ? 'sidebar-wide' : ''}
          />

          <HoverTooltip tooltipRef={tooltipRef} hoverNode={hoverNode} />

          <Legend
            showLegend={showLegend}
            colorMode={colorMode}
            compareEnabled={compareState.enabled}
            topAuthors={repoMetrics.topAuthors}
            onShow={() => setShowLegend(true)}
            onHide={() => setShowLegend(false)}
          />

          <ViewportToolbar
            pinOnDrag={sceneSettings.pinOnDrag}
            pinnedCount={pinnedCount}
            freezePhysics={sceneSettings.freezePhysics}
            isStudioOpen={isStudioOpen}
            isHelpOpen={isHelpOpen}
            onTogglePinOnDrag={() =>
              handleChangeSceneSettings({
                ...sceneSettings,
                pinOnDrag: !sceneSettings.pinOnDrag,
              })
            }
            onUnpinAll={handleUnpinAll}
            onToggleFreeze={() =>
              handleChangeSceneSettings({
                ...sceneSettings,
                freezePhysics: !sceneSettings.freezePhysics,
              })
            }
            onFitCamera={handleFitCamera}
            onZoomIn={() =>
              setCameraAction((prev) => ({ type: 'zoomIn', seq: (prev?.seq || 0) + 1 }))
            }
            onZoomOut={() =>
              setCameraAction((prev) => ({ type: 'zoomOut', seq: (prev?.seq || 0) + 1 }))
            }
            onToggleStudio={() => {
              setIsStudioOpen((prev) => !prev);
              setIsHelpOpen(false);
            }}
            onToggleHelp={() => {
              setIsHelpOpen((prev) => !prev);
              setIsStudioOpen(false);
            }}
          />

          <SceneSettingsPanel
            isOpen={isStudioOpen}
            settings={sceneSettings}
            pinnedCount={pinnedCount}
            onChange={handleChangeSceneSettings}
            onPinAllVisible={handlePinAllVisible}
            onUnpinAll={handleUnpinAll}
            onResetDefaults={() => {
              handleChangeSceneSettings(DEFAULT_SCENE_SETTINGS);
              showToast('Reset 3D Studio settings to defaults.', 'info');
            }}
            onClose={() => setIsStudioOpen(false)}
          />

          <ControlsHelpPopover isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />

          <NodeContextMenu
            menu={contextMenu}
            onClose={() => setContextMenu(null)}
            onTogglePin={handleTogglePin}
            onPinBranch={handlePinBranch}
            onUnpinBranch={handleUnpinBranch}
            onToggleCollapse={(node) => {
              if (node.group === 1 && node.id !== 'ROOT') handleNodeClick(node);
            }}
            onInspectFile={(node) => {
              if (node.group === 2) handleNodeClick(node);
            }}
            onFocusNode={(node) => revealAndFocusNode(node.id, false)}
          />

          {/* Left Info Panel (collapsible for unobstructed 3D architecture editing) */}
          {isSidebarOpen ? (
            <motion.div
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.18 }}
              className={`glass-panel panel-left ${selectedFile ? 'wide' : ''}`}
            >
              <div className="flex-between">
                <h1 className="brand-title" style={{ fontSize: '1.1rem', marginBottom: 0 }}>
                  RepoRewind
                </h1>
                <div className="pill-group">
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ width: '26px', height: '26px' }}
                    onClick={() => setIsSidebarOpen(false)}
                    title="Collapse inspector panel for full 3D canvas"
                    aria-label="Collapse inspector panel"
                  >
                    <PanelLeftClose size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ width: '26px', height: '26px' }}
                    onClick={() => {
                      setIsPlaying(false);
                      setIsAnalyzed(false);
                    }}
                    title="Select a different repository"
                    aria-label="Select a different repository"
                  >
                    <FolderOpen size={14} />
                  </button>
                </div>
              </div>

              <div style={{ position: 'relative' }}>
                <Search
                  size={14}
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--color-neutral-300)',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Search files (/ or Ctrl+K)..."
                  value={searchQuery}
                  onFocus={() => setIsSearchFocused(true)}
                  onBlur={() => setIsSearchFocused(false)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setIsSearchFocused(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && firstSearchMatchId) {
                      const firstItem = searchMatches[0];
                      revealAndFocusNode(firstSearchMatchId, firstItem?.group === 2);
                    }
                  }}
                  style={{
                    width: '100%',
                    background: 'rgba(0, 0, 0, 0.34)',
                    border: '1px solid rgba(255, 255, 255, 0.09)',
                    padding: '7px 62px 7px 30px',
                    borderRadius: 'var(--radius-md)',
                    color: 'var(--color-neutral-0)',
                    outline: 'none',
                    boxShadow: 'inset 0 1px 2px rgba(0, 0, 0, 0.45)',
                    fontSize: '0.8rem',
                  }}
                />
                {searchQuery && (
                  <div
                    style={{
                      position: 'absolute',
                      right: '8px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    {firstSearchMatchId && (
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ width: '24px', height: '24px' }}
                        title={`Focus first match (${matchCount} found)`}
                        onClick={() => revealAndFocusNode(firstSearchMatchId, false)}
                      >
                        <Crosshair size={13} color="#00ffcc" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-icon"
                      style={{ width: '24px', height: '24px' }}
                      title="Clear search"
                      onClick={() => {
                        setSearchQuery('');
                        setIsSearchFocused(false);
                      }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}

                {isSearchFocused && searchMatches.length > 0 && (
                  <div className="search-dropdown" role="listbox" aria-label="Search matches">
                    {searchMatches.map((match) => (
                      <button
                        key={match.id}
                        type="button"
                        className="search-result-btn"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          revealAndFocusNode(match.id, match.group === 2);
                        }}
                      >
                        {match.group === 1 ? (
                          <Folder size={13} color="#b200ff" style={{ flexShrink: 0 }} />
                        ) : (
                          <FileCode size={13} color="#00ffcc" style={{ flexShrink: 0 }} />
                        )}
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            flex: 1,
                          }}
                          title={match.id}
                        >
                          {match.id}
                        </span>
                        {pinnedPositions[match.id] && (
                          <Pin size={11} color="#ffc832" style={{ flexShrink: 0 }} />
                        )}
                      </button>
                    ))}
                    {matchCount > searchMatches.length && (
                      <div
                        className="text-xs text-muted"
                        style={{ padding: '4px 8px', textAlign: 'right' }}
                      >
                        +{matchCount - searchMatches.length} more matching node(s)
                      </div>
                    )}
                  </div>
                )}
              </div>

            <div>
              {selectedFile ? (
                <FileViewer
                  selectedFile={selectedFile}
                  fileContent={fileContent}
                  isFileDiff={isFileDiff}
                  canViewDiff={Boolean(selectedFileChange)}
                  isDeletedInCommit={selectedFileChange?.status === 'D'}
                  isImage={fileIsImage}
                  isSvg={fileIsSvg}
                  imageMimeType={fileImageMime}
                  imageBase64={fileImageBase64}
                  fromParent={fileFromParent}
                  fileHistory={fileHistory}
                  currentCommitIdx={currentCommitIdx}
                  onToggleDiff={handleToggleFileDiff}
                  onJumpToHistory={handleJumpToFileHistory}
                  onFocusIn3D={() =>
                    setFocusRequest((prev) => ({
                      nodeId: selectedFile,
                      seq: (prev?.seq || 0) + 1,
                    }))
                  }
                  onCopy={handleCopyFileContent}
                  onClose={() => setSelectedFile(null)}
                />
              ) : (
                <CommitInspector
                  commit={currentCommit}
                  commitIndex={currentCommitIdx}
                  commits={commits}
                  refs={refs}
                  checkoutState={checkoutState}
                  isCheckingOut={isCheckingOut}
                  compareState={compareState}
                  compareSummary={compareSummary}
                  onExitCompare={() =>
                    setCompareState((prev) => ({ ...prev, enabled: false }))
                  }
                  onSetCompareA={(idx) => setCompareState((prev) => ({ ...prev, idxA: idx }))}
                  onSetCompareB={(idx) => setCompareState((prev) => ({ ...prev, idxB: idx }))}
                  onSelectFile={handleSelectFileFromInspector}
                  onCheckout={handleCheckout}
                  onReturnCheckout={handleReturnCheckout}
                  onExportSnapshot={handleExportSnapshot}
                  story={story}
                  storyFromCache={storyFromCache}
                  progressText={progressText}
                  isGenerating={isGenerating}
                  webGpuAvailable={webGpuAvailable}
                  webGpuReason={webGpuReason}
                  aiSettings={aiSettings}
                  onChangeAiSettings={handleChangeAiSettings}
                  onGenerateStory={(forceRefresh) =>
                    generateStory({
                      commits,
                      targetIdx: currentCommitIdx,
                      repoName,
                      aiSettings,
                      forceRefresh,
                      onUpdate: (text, fromCache) => {
                        setStory(text);
                        setStoryFromCache(fromCache);
                      },
                    })
                  }
                />
              )}
            </div>
          </motion.div>
          ) : (
            <button
              type="button"
              className="glass-panel btn"
              onClick={() => setIsSidebarOpen(true)}
              title="Open commit & file inspector"
              style={{
                position: 'absolute',
                top: 'var(--hud-edge)',
                left: 'var(--hud-edge)',
                zIndex: 16,
                padding: '0 12px',
                height: '36px',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.76rem',
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <PanelLeftOpen size={14} color="#00ffcc" />
              <span>Inspector</span>
            </button>
          )}

          <TimelineBar
            commits={commits}
            refs={refs}
            currentCommitIdx={currentCommitIdx}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            onChangeSpeed={setPlaybackSpeed}
            onJumpToCommit={(idx) => setCurrentCommitIdx(idx)}
            onScrubCommit={(idx) => {
              setCurrentCommitIdx(idx);
              setIsPlaying(false);
            }}
            onTogglePlay={() => setIsPlaying((prev) => !prev)}
          />
        </div>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
};

export default App;
