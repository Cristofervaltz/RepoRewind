import { useState, useEffect, useMemo, useRef, useCallback, Component, ErrorInfo, ReactNode, useDeferredValue } from 'react';
import { Scene } from './Scene';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, Pause, FastForward, Rewind, X, Folder, FileCode, FolderOpen, ChevronRight, Github, Info } from 'lucide-react';
import { useWebLLM } from './hooks/useWebLLM';
import type { Commit, FileChange, GraphLink, GraphNode, RepoHistoryResponse } from './types';
import { disposeThreeObject } from './utils/three';
import './index.css';

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean, errorMsg: string }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMsg: error.message };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    fetch('/api/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: `React Error: ${error.message}\nStack: ${error.stack}\nComponent Stack: ${errorInfo.componentStack}` })
    });
  }

  render() {
    if (this.state.hasError) {
      return <div style={{ color: 'red', padding: '20px' }}>Something went wrong. Check reporewind-client.log</div>;
    }
    return this.props.children;
  }
}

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
  const [repoName, setRepoName] = useState('Repository');
  const [repoKey, setRepoKey] = useState('initial');
  const [showLegend, setShowLegend] = useState(true);

  // New States for Tree Interaction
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

  // UI Modal State
  const [checkoutConfirm, setCheckoutConfirm] = useState<{hash: string} | null>(null);
  const [checkoutResult, setCheckoutResult] = useState<string | null>(null);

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
        body: JSON.stringify({ message: `Global Error: ${event.message}\nStack: ${event.error?.stack}` })
      });
    };
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      fetch('/api/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: `Unhandled Promise: ${event.reason?.stack || event.reason}` })
      });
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

  const loadHistoryData = useCallback((data: RepoHistoryResponse) => {
    if (data.commits && data.commits.length > 0) {
      resetGraphCaches();
      setCommits(data.commits);
      setBaseFiles(Array.isArray(data.baseFiles) ? data.baseFiles : []);
      setCurrentCommitIdx(data.commits.length - 1);
      if (data.repoName) setRepoName(data.repoName);
      setRepoKey(`${data.repoName || 'repo'}:${data.commits[0]?.hash || ''}:${Date.now()}`);
      setIsAnalyzed(true);
    } else {
      alert("No commits found or invalid repository");
    }
  }, [resetGraphCaches]);

  useEffect(() => {
    // Only try to fetch initial history ONCE on mount.
    // Do NOT depend on isAnalyzed, otherwise clicking "close" will instantly re-fetch and re-open.
    fetch('/api/history')
      .then(res => res.json())
      .then((data: RepoHistoryResponse) => {
        if (!data.error && data.commits && data.commits.length > 0) {
          loadHistoryData(data);
        }
      })
      .catch(() => {}); // ignore, user will use landing page
  }, [loadHistoryData]);

  useEffect(() => {
    const eventSource = new EventSource('/api/watch');
    eventSource.onmessage = () => {
      // Only auto-update if we are currently looking at a repo
      if (isAnalyzed) {
        fetch('/api/history').then(res => res.json()).then(data => {
          if (!data.error && data.commits && data.commits.length > 0) {
            setCommits(data.commits);
            setBaseFiles(Array.isArray(data.baseFiles) ? data.baseFiles : []);
          }
        });
      }
    };
    return () => eventSource.close();
  }, [isAnalyzed]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    if (isPlaying && currentCommitIdx < commits.length - 1) {
      interval = setInterval(() => {
        setCurrentCommitIdx(prev => Math.min(prev + 1, commits.length - 1));
      }, 1000);
    } else if (currentCommitIdx >= commits.length - 1) {
      setIsPlaying(false);
    }
    return () => clearInterval(interval);
  }, [isPlaying, currentCommitIdx, commits.length]);

  const handleBrowse = async () => {
    try {
      const res = await fetch('/api/browse');
      const data = await res.json();
      if (data.path) {
        setInputPath(data.path);
      }
    } catch (e) {
      console.error("Browse failed", e);
    }
  };

  const handleAnalyzeLocal = async () => {
    if (!inputPath) return;
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: inputPath })
      });
      const data = await res.json();
      if (data.error) {
        alert("Error: " + data.error);
      } else {
        loadHistoryData(data);
      }
    } catch (e) {
      alert("Failed to analyze repository");
    }
    setIsAnalyzing(false);
  };

  const handleAnalyzeGithub = async () => {
    if (!githubUrl) return;
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/analyze-github', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: githubUrl })
      });
      const data = await res.json();
      if (data.error) {
        alert("Error: " + data.error);
      } else {
        loadHistoryData(data);
      }
    } catch (e) {
      alert("Failed to clone or analyze repository. Make sure the repository is public and git is installed.");
    }
    setIsAnalyzing(false);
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

    activeFiles.forEach(filepath => {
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
      targetCommit.changes.forEach(c => {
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
      setCollapsedDirs(prev => {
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
        .then(res => res.json())
        .then(data => {
          setFileContent(data.content || data.error || 'No content available.');
          setIsFileDiff(Boolean(data.isDiff) && !data.isBinary);
        })
        .catch(() => setFileContent('Failed to load file.'));
    }
  };

  const handleCheckout = () => {
    if (!currentCommit) return;
    setCheckoutConfirm({ hash: currentCommit.hash });
  };

  const executeCheckout = () => {
    if (!checkoutConfirm) return;
    const targetHash = checkoutConfirm.hash;
    setCheckoutConfirm(null);
    
    fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hash: targetHash })
    })
      .then(res => res.json())
      .then(data => setCheckoutResult(data.error || data.message))
      .catch(() => setCheckoutResult('Network error while checking out.'));
  };

  if (!isAnalyzed) {
    return (
      <div className="app-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '24px' }}>
        <h1 className="brand-title" style={{ fontSize: '3rem', marginBottom: '0' }}>RepoRewind</h1>
        <p className="text-muted" style={{ fontSize: '1.2rem', maxWidth: '400px', textAlign: 'center', marginBottom: '20px' }}>
          Explore your Git history in 3D space. Select a repository to begin.
        </p>
        
        <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', padding: '0', width: '500px', overflow: 'hidden' }}>
          
          <div style={{ display: 'flex', borderBottom: '1px solid var(--color-glass-border)' }}>
            <button 
              style={{ flex: 1, padding: '16px', background: tab === 'local' ? 'rgba(255,255,255,0.05)' : 'transparent', border: 'none', color: tab === 'local' ? 'white' : 'var(--color-neutral-400)', fontWeight: tab === 'local' ? 600 : 400, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              onClick={() => setTab('local')}
            >
              <FolderOpen size={18} />
              Local Folder
            </button>
            <button 
              style={{ flex: 1, padding: '16px', background: tab === 'github' ? 'rgba(255,255,255,0.05)' : 'transparent', border: 'none', color: tab === 'github' ? 'white' : 'var(--color-neutral-400)', fontWeight: tab === 'github' ? 600 : 400, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              onClick={() => setTab('github')}
            >
              <Github size={18} />
              GitHub
            </button>
          </div>

          <div style={{ padding: '32px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {tab === 'local' ? (
              <>
                <label style={{ fontSize: '0.9rem', color: 'var(--color-neutral-300)' }}>Repository Path</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input 
                    type="text" 
                    value={inputPath}
                    onChange={(e) => setInputPath(e.target.value)}
                    placeholder="e.g. C:\Projects\MyRepo"
                    style={{ flex: 1, padding: '12px 16px', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--color-glass-border)', borderRadius: '8px', color: 'white', fontFamily: 'monospace' }}
                  />
                  <button className="btn btn-primary" onClick={handleBrowse} title="Browse for folder">
                    <FolderOpen size={20} />
                  </button>
                </div>
                
                <button 
                  className="btn btn-primary" 
                  onClick={handleAnalyzeLocal} 
                  disabled={!inputPath || isAnalyzing}
                  style={{ marginTop: '16px', display: 'flex', justifyContent: 'center', gap: '8px', padding: '14px' }}
                >
                  {isAnalyzing ? 'Analyzing...' : 'Launch Visualizer'}
                  {!isAnalyzing && <ChevronRight size={20} />}
                </button>
              </>
            ) : (
              <>
                <label style={{ fontSize: '0.9rem', color: 'var(--color-neutral-300)' }}>GitHub Repository URL or Slug</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input 
                    type="text" 
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    placeholder="e.g. facebook/react"
                    style={{ flex: 1, padding: '12px 16px', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--color-glass-border)', borderRadius: '8px', color: 'white', fontFamily: 'monospace' }}
                  />
                </div>
                
                <button 
                  className="btn btn-primary" 
                  onClick={handleAnalyzeGithub} 
                  disabled={!githubUrl || isAnalyzing}
                  style={{ marginTop: '16px', display: 'flex', justifyContent: 'center', gap: '8px', padding: '14px' }}
                >
                  {isAnalyzing ? 'Cloning & Analyzing (This might take a minute)...' : 'Clone & Analyze'}
                  {!isAnalyzing && <ChevronRight size={20} />}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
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
        
        {/* Checkout Modals */}
        {checkoutConfirm && (
          <div className="modal-overlay">
            <div className="modal-content">
              <h3>⚠️ Time-Travel Warning</h3>
              <p>This will execute <code>git checkout {checkoutConfirm.hash.substring(0, 7)}</code> on your local machine.</p>
              <p>All physical files in this repository will be rolled back to this exact moment in history.</p>
              <div className="modal-actions">
                <button className="btn" onClick={() => setCheckoutConfirm(null)}>Cancel</button>
                <button className="btn btn-primary" onClick={executeCheckout}>Proceed</button>
              </div>
            </div>
          </div>
        )}

        {checkoutResult && (
          <div className="modal-overlay">
            <div className="modal-content">
              <h3>Git Checkout Result</h3>
              <p>{checkoutResult}</p>
              <div className="modal-actions">
                <button className="btn btn-primary" onClick={() => setCheckoutResult(null)}>Close</button>
              </div>
            </div>
          </div>
        )}
      </ErrorBoundary>
      
      {/* Dynamic Hover Tooltip */}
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
                gap: '8px'
              }}
            >
              <div className="flex-row" style={{ gap: '8px' }}>
                {hoverNode.group === 1 ? <Folder size={18} color="#b200ff" /> : <FileCode size={18} color="#00ffcc" />}
                <span style={{ fontWeight: 600, wordBreak: 'break-all' }}>{hoverNode.name}</span>
              </div>
              <div className="text-xs" style={{ color: 'var(--color-neutral-300)', fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>
                {hoverNode.id === 'ROOT' ? '/' : hoverNode.id}
              </div>
              
              {/* status file chtob bylo vidno chto menalos */}
              {hoverNode.status && (
                <div style={{
                  marginTop: '4px',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: hoverNode.status === 'A' ? '#4ade80' : hoverNode.status === 'D' ? '#f87171' : hoverNode.status === 'M' ? '#fbbf24' : '#60a5fa',
                  backgroundColor: hoverNode.status === 'A' ? 'rgba(74,222,128,0.15)' : hoverNode.status === 'D' ? 'rgba(248,113,113,0.15)' : hoverNode.status === 'M' ? 'rgba(251,191,36,0.15)' : 'rgba(96,165,250,0.15)',
                  display: 'inline-block',
                  alignSelf: 'flex-start'
                }}>
                  {hoverNode.status === 'A' ? '[+] Added' : hoverNode.status === 'D' ? '[-] Deleted' : hoverNode.status === 'M' ? '[*] Modified' : '[→] Renamed'}
                </div>
              )}

              <div style={{ marginTop: '4px', padding: '6px 10px', background: 'rgba(255,255,255,0.05)', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '14px' }}>🖱️</span>
                <span className="text-xs" style={{ color: '#fff', fontWeight: 500 }}>
                  {hoverNode.id === 'ROOT'
                    ? 'Repository root'
                    : hoverNode.group === 1
                      ? (hoverNode.isCollapsed ? 'Click to expand folder' : 'Click to collapse folder')
                      : 'Click to view file contents'
                  }
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Legend */}
      <AnimatePresence>
        {showLegend && (
          <motion.div
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 50 }}
            transition={{ duration: 0.5 }}
            className="glass-panel"
            style={{
              position: 'absolute',
              top: 'var(--space-4)',
              right: 'var(--space-4)',
              zIndex: 10,
              padding: '16px 20px',
              width: '220px',
              gap: '12px',
            }}
          >
            <div className="flex-between">
              <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Legend</span>
              <button className="btn-icon" onClick={() => setShowLegend(false)} style={{ width: '24px', height: '24px' }}>
                <X size={14} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#ffc832', boxShadow: '0 0 8px #ffc832' }} />
                <span className="text-xs">Root (repo name)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#b200ff', boxShadow: '0 0 8px #b200ff' }} />
                <span className="text-xs">Folder — click to collapse</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#ff6432', boxShadow: '0 0 8px #ff6432' }} />
                <span className="text-xs">Collapsed folder</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#00ffcc', boxShadow: '0 0 8px #00ffcc' }} />
                <span className="text-xs">File — click to view</span>
              </div>
            </div>
            <div className="text-xs text-muted" style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '8px', lineHeight: '1.5' }}>
              🖱️ Drag to rotate • Scroll to zoom
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Legend toggle when hidden */}
      {!showLegend && (
        <button
          className="btn-icon"
          onClick={() => setShowLegend(true)}
          style={{
            position: 'absolute',
            top: 'var(--space-4)',
            right: 'var(--space-4)',
            zIndex: 10,
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.1)',
          }}
          title="Show legend"
        >
          <Info size={18} />
        </button>
      )}

      {/* Left Info Panel */}
      <motion.div 
        initial={{ opacity: 0, x: -50 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.8 }}
        className="glass-panel panel-left"
        style={{ width: selectedFile ? '500px' : '380px' }}
      >
        <div className="flex-between">
          <h1 className="brand-title" style={{ fontSize: '1.5rem', marginBottom: 0 }}>RepoRewind</h1>
          <button className="btn-icon" onClick={() => { setIsAnalyzed(false); }} title="Select a different repository">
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
              boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.5)'
            }}
          />
        </div>

        <div style={{ marginTop: '8px' }}>
          {selectedFile ? (
            <div>
              <div className="flex-between">
                <h3 className="heading-2" style={{ wordBreak: 'break-all', fontSize: '1rem', color: 'var(--color-primary-500)' }}>
                  {selectedFile}
                </h3>
                <button className="btn-icon" onClick={() => setSelectedFile(null)}>
                  <X size={20} />
                </button>
              </div>
              <div className="code-viewer">
                {isFileDiff ? (
                  <div style={{ fontFamily: 'monospace', whiteSpace: 'pre-wrap', fontSize: '0.85rem' }}>
                    {fileContent.split('\n').map((line, i) => {
                      // pacany skazali krasit stroki
                      let color = 'var(--color-neutral-100)';
                      let bg = 'transparent';
                      if (line.startsWith('+') && !line.startsWith('+++')) { color = '#4ade80'; bg = 'rgba(74, 222, 128, 0.1)'; }
                      else if (line.startsWith('-') && !line.startsWith('---')) { color = '#f87171'; bg = 'rgba(248, 113, 113, 0.1)'; }
                      else if (line.startsWith('@@')) { color = '#60a5fa'; bg = 'rgba(96, 165, 250, 0.1)'; }
                      
                      return (
                        <div key={i} style={{ color, backgroundColor: bg, padding: '0 4px', minHeight: '1.2em' }}>
                          {line}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <pre>{fileContent}</pre>
                )}
              </div>
            </div>
          ) : currentCommit ? (
            <>
              <div className="badge">{new Date(currentCommit.date).toLocaleDateString()}</div>
              <h2 className="heading-2">{currentCommit.message.split('\n')[0]}</h2>
              
              <div className="flex-between text-mono text-muted" style={{ borderTop: '1px solid var(--color-glass-border)', paddingTop: '16px' }}>
                <span style={{ color: 'var(--color-primary-500)' }}>#{currentCommit.hash.substring(0, 7)}</span>
                <span>{currentCommit.author}</span>
              </div>
              
              <button className="btn btn-primary" onClick={handleCheckout}>
                ⏱ Time-Travel to this Era
              </button>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-neutral-100)', marginTop: '4px', textAlign: 'center' }}>
                Updates your physical files using git checkout
              </div>
              
              <details>
                <summary>✨ AI Lore Generator</summary>
                <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <button 
                    className="btn btn-primary"
                    onClick={() => generateStory(commits.slice(0, currentCommitIdx + 1), setStory)}
                    disabled={isGenerating}
                  >
                    {isGenerating ? 'Generating Story...' : 'Generate Story'}
                  </button>
                  
                  {progressText && <div className="text-muted" style={{ color: 'var(--color-primary-500)' }}>{progressText}</div>}
                  
                  {story && (
                    <div className="text-muted" style={{ 
                      padding: '12px', 
                      background: 'var(--color-neutral-900)', 
                      borderRadius: 'var(--radius-md)',
                      borderLeft: '2px solid var(--color-primary-500)',
                      whiteSpace: 'pre-wrap'
                    }}>
                      {story}
                    </div>
                  )}
                </div>
              </details>
            </>
          ) : (
            <p className="text-muted">Loading timeline...</p>
          )}
        </div>
      </motion.div>

      {/* Bottom Timeline Panel */}
      <motion.div 
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.2 }}
        className="glass-panel panel-bottom flex-row"
      >
        <div className="flex-row">
          <button className="btn-icon" onClick={() => setCurrentCommitIdx(0)}><Rewind size={20} /></button>
          <button className="btn-icon active" onClick={() => setIsPlaying(!isPlaying)}>
            {isPlaying ? <Pause size={20} /> : <Play size={20} />}
          </button>
          <button className="btn-icon" onClick={() => setCurrentCommitIdx(commits.length - 1)}><FastForward size={20} /></button>
        </div>
        <div className="slider-container">
          <input 
            type="range" 
            min="0" 
            max={Math.max(0, commits.length - 1)} 
            value={currentCommitIdx}
            onChange={(e) => {
              setCurrentCommitIdx(Number(e.target.value));
              setIsPlaying(false);
            }}
            className="timeline-slider"
          />
          <div className="timeline-labels">
            <span>{commits.length > 0 ? new Date(commits[0].date).toLocaleDateString() : 'Start'}</span>
            <span>{commits.length > 0 ? new Date(commits[commits.length - 1].date).toLocaleDateString() : 'Today'}</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default App;
