import { useState, useEffect, useMemo, useRef, useCallback, useDeferredValue } from 'react';
import { motion } from 'framer-motion';
import { FolderOpen } from 'lucide-react';
import { Scene } from './Scene';
import { useWebLLM } from './hooks/useWebLLM';
import { CheckoutModal } from './components/CheckoutModal';
import { CommitInspector } from './components/CommitInspector';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FileViewer } from './components/FileViewer';
import { HoverTooltip } from './components/HoverTooltip';
import { LandingView } from './components/LandingView';
import { Legend } from './components/Legend';
import { TimelineBar } from './components/TimelineBar';
import { ToastContainer } from './components/Toast';
import type {
  CheckoutState,
  Commit,
  FileChange,
  GraphLink,
  GraphNode,
  RepoHistoryResponse,
  ToastItem,
} from './types';
import { disposeThreeObject } from './utils/three';
import './index.css';

const CHECKPOINT_STRIDE = 32;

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
  const [currentCommitIdx, setCurrentCommitIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [story, setStory] = useState('');
  const { progressText, isGenerating, generateStory } = useWebLLM();
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [isFileDiff, setIsFileDiff] = useState(false); // epta zabyl srazu dobavit

  // Landing state
  const [isAnalyzed, setIsAnalyzed] = useState(false);
  const [tab, setTab] = useState<'local' | 'github'>('local');
  const [inputPath, setInputPath] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const [repoName, setRepoName] = useState('Repository');
  const [repoKey, setRepoKey] = useState('initial');
  const [showLegend, setShowLegend] = useState(true);

  // Tree Interaction & Tooltip
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(new Set());
  const [hoverNode, setHoverNode] = useState<GraphNode | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const mousePosRef = useRef({ x: 0, y: 0 });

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

  const positionTooltip = (clientX: number, clientY: number) => {
    if (!tooltipRef.current) return;
    const x = Math.max(12, Math.min(clientX + 20, window.innerWidth - 320));
    const y = Math.max(12, Math.min(clientY + 20, window.innerHeight - 190));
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
    setSelectedFile(null);
    setHoverNode(null);
    setStory('');
    setSearchQuery('');
  }, []);

  const loadHistoryData = useCallback(
    (data: RepoHistoryResponse) => {
      if (data.commits && data.commits.length > 0) {
        resetGraphCaches();
        setCommits(data.commits);
        setBaseFiles(Array.isArray(data.baseFiles) ? data.baseFiles : []);
        setCurrentCommitIdx(data.commits.length - 1);
        if (data.repoName) setRepoName(data.repoName);
        if (data.checkoutState) setCheckoutState(data.checkoutState);
        setRepoKey(`${data.repoName || 'repo'}:${data.commits[0]?.hash || ''}:${Date.now()}`);
        setBrowseError(null);
        setIsAnalyzed(true);
      } else {
        showToast('No commits found or invalid repository.', 'error');
      }
    },
    [resetGraphCaches, showToast]
  );

  useEffect(() => {
    // Only try to fetch initial history ONCE on mount.
    // Do NOT depend on isAnalyzed, otherwise clicking "close" will instantly re-fetch and re-open.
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
              if (data.checkoutState) setCheckoutState(data.checkoutState);
            }
          })
          .catch(() => {});
      }
    };
    return () => eventSource.close();
  }, [isAnalyzed]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    if (isPlaying && currentCommitIdx < commits.length - 1) {
      interval = setInterval(() => {
        setCurrentCommitIdx((prev) => Math.min(prev + 1, commits.length - 1));
      }, 1000);
    } else if (currentCommitIdx >= commits.length - 1) {
      setIsPlaying(false);
    }
    return () => clearInterval(interval);
  }, [isPlaying, currentCommitIdx, commits.length]);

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

  const handleAnalyzeLocal = async () => {
    if (!inputPath) return;
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: inputPath }),
      });
      const data: RepoHistoryResponse = await res.json();
      if (!res.ok || data.error) {
        showToast(data.error || 'Failed to analyze repository.', 'error');
      } else {
        loadHistoryData(data);
      }
    } catch {
      showToast('Failed to analyze repository.', 'error');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAnalyzeGithub = async () => {
    if (!githubUrl) return;
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/analyze-github', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: githubUrl }),
      });
      const data: RepoHistoryResponse = await res.json();
      if (!res.ok || data.error) {
        showToast(data.error || 'Failed to clone or analyze GitHub repository.', 'error');
      } else {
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
  };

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

  const deferredCommitIdx = useDeferredValue(currentCommitIdx); // fix lagov polzunka

  const graphData = useMemo(() => {
    if (commits.length === 0 || fileCheckpoints.length === 0) return { nodes: [], links: [] };

    const clampedIdx = Math.max(0, Math.min(deferredCommitIdx, commits.length - 1));
    const cpIdx = Math.floor(clampedIdx / CHECKPOINT_STRIDE);
    const cpCommitIdx = cpIdx * CHECKPOINT_STRIDE;

    const activeFiles = new Set<string>(fileCheckpoints[cpIdx] || []);
    for (let i = cpCommitIdx + 1; i <= clampedIdx; i++) {
      applyCommitChanges(activeFiles, commits[i].changes);
    }

    const allNodesMap = new Map<string, GraphNode>();
    const allLinks: { source: string; target: string }[] = [];
    const parentMap = new Map<string, string>(); // child id -> parent id

    allNodesMap.set('ROOT', { id: 'ROOT', name: repoName, group: 1, depth: 0 });

    activeFiles.forEach((filepath) => {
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
    if (deferredSearchQuery) {
      const lowerQuery = deferredSearchQuery.toLowerCase();
      allNodesMap.forEach((node, id) => {
        if (node.name.toLowerCase().includes(lowerQuery)) {
          let current = id;
          while (current) {
            matchedPaths.add(current);
            current = parentMap.get(current) || '';
          }
        }
      });
    }

    const isMatched = (nodeId: string): boolean => {
      if (!deferredSearchQuery) return true;
      return matchedPaths.has(nodeId);
    };

    const changeStatusMap = new Map<string, string>();
    const targetCommit = commits[clampedIdx];
    if (targetCommit) {
      targetCommit.changes.forEach((c) => {
        changeStatusMap.set(c.path, c.status);
      });
    }

    const nodeCache = graphNodesCache.current;
    const linkCache = graphLinksCache.current;

    allNodesMap.forEach((node, id) => {
      if (isVisible(id)) {
        let graphNode = nodeCache.get(id);

        if (!graphNode) {
          // Creating this node object for the first time
          graphNode = { ...node };

          // Seed NEW nodes at their parent's current simulation position
          // so they physically grow out from the parent instead of teleporting.
          const parentId = parentMap.get(id);
          const parentNode = parentId ? nodeCache.get(parentId) : null;
          if (parentNode && parentNode.x != null && parentNode.y != null && parentNode.z != null) {
            graphNode.x = parentNode.x + (Math.random() - 0.5) * 8;
            graphNode.y = parentNode.y + (Math.random() - 0.5) * 8;
            graphNode.z = parentNode.z + (Math.random() - 0.5) * 8;
          }
          nodeCache.set(id, graphNode);
        }

        // Update properties that might have changed
        graphNode.name = node.name;
        graphNode.depth = node.depth;
        graphNode.isCollapsed = collapsedDirs.has(id);
        graphNode.isFaded = !isMatched(id);
        graphNode.status = changeStatusMap.get(id) || null;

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

    return { nodes: visibleNodes, links: visibleLinks };
  }, [commits, deferredCommitIdx, collapsedDirs, repoName, deferredSearchQuery, fileCheckpoints]);

  const currentCommit = commits[currentCommitIdx];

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
      setSelectedFile(node.id);
      setFileContent('Loading...');

      const encodedHash = encodeURIComponent(currentCommit.hash);
      const encodedPath = encodeURIComponent(node.id);
      // esli file menalsya tut - dergaem diff api chtob krasivo pokazat
      const apiEndpoint = node.status
        ? `/api/diff?hash=${encodedHash}&path=${encodedPath}`
        : `/api/file?hash=${encodedHash}&path=${encodedPath}`;

      fetch(apiEndpoint)
        .then((res) => res.json())
        .then((data) => {
          setFileContent(data.content || data.error || 'No content available.');
          setIsFileDiff(Boolean(data.isDiff) && !data.isBinary);
        })
        .catch(() => setFileContent('Failed to load file.'));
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
          onBrowse={handleBrowse}
          onAnalyzeLocal={handleAnalyzeLocal}
          onAnalyzeGithub={handleAnalyzeGithub}
        />
      ) : (
        <div className="app-container">
          <ErrorBoundary>
            <Scene
              data={graphData}
              repoKey={repoKey}
              hasSearchQuery={Boolean(deferredSearchQuery)}
              selectedFile={selectedFile}
              hoveredNodeId={hoverNode?.id || null}
              onNodeClick={handleNodeClick}
              onNodeHover={setHoverNode}
            />

            <CheckoutModal
              checkoutConfirm={checkoutConfirm}
              checkoutResult={checkoutResult}
              onCancelConfirm={() => setCheckoutConfirm(null)}
              onProceedConfirm={executeCheckout}
              onCloseResult={() => setCheckoutResult(null)}
            />
          </ErrorBoundary>

          <HoverTooltip tooltipRef={tooltipRef} hoverNode={hoverNode} />

          <Legend
            showLegend={showLegend}
            onShow={() => setShowLegend(true)}
            onHide={() => setShowLegend(false)}
          />

          {/* Left Info Panel */}
          <motion.div
            initial={{ opacity: 0, x: -50 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.8 }}
            className="glass-panel panel-left"
            style={{ width: selectedFile ? '500px' : '380px' }}
          >
            <div className="flex-between">
              <h1 className="brand-title" style={{ fontSize: '1.5rem', marginBottom: 0 }}>
                RepoRewind
              </h1>
              <button
                className="btn-icon"
                onClick={() => setIsAnalyzed(false)}
                title="Select a different repository"
              >
                <FolderOpen size={18} />
              </button>
            </div>

            <div style={{ marginTop: '16px' }}>
              <input
                type="text"
                placeholder="Search files or folders..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid var(--color-glass-border)',
                  padding: '10px 16px',
                  borderRadius: 'var(--radius-md)',
                  color: 'var(--color-neutral-0)',
                  outline: 'none',
                  marginBottom: '16px',
                  boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.5)',
                }}
              />
            </div>

            <div style={{ marginTop: '8px' }}>
              {selectedFile ? (
                <FileViewer
                  selectedFile={selectedFile}
                  fileContent={fileContent}
                  isFileDiff={isFileDiff}
                  onClose={() => setSelectedFile(null)}
                />
              ) : (
                <CommitInspector
                  commit={currentCommit}
                  checkoutState={checkoutState}
                  isCheckingOut={isCheckingOut}
                  onCheckout={handleCheckout}
                  onReturnCheckout={handleReturnCheckout}
                  story={story}
                  progressText={progressText}
                  isGenerating={isGenerating}
                  onGenerateStory={() =>
                    generateStory(commits.slice(0, currentCommitIdx + 1), setStory)
                  }
                />
              )}
            </div>
          </motion.div>

          <TimelineBar
            commits={commits}
            currentCommitIdx={currentCommitIdx}
            isPlaying={isPlaying}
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
