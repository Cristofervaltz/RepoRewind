import { useState, type DragEvent } from 'react';
import { ChevronRight, Clock, FolderOpen, Github, Upload, X } from 'lucide-react';
import type { RecentRepo } from '../types';

interface LandingViewProps {
  tab: 'local' | 'github';
  onTabChange: (tab: 'local' | 'github') => void;
  inputPath: string;
  onInputPathChange: (value: string) => void;
  githubUrl: string;
  onGithubUrlChange: (value: string) => void;
  isAnalyzing: boolean;
  browseError: string | null;
  recentRepos: RecentRepo[];
  onOpenRecent: (repo: RecentRepo) => void;
  onRemoveRecent: (repo: RecentRepo) => void;
  onBrowse: () => void;
  onAnalyzeLocal: () => void;
  onAnalyzeLocalPath: (path: string) => void;
  onAnalyzeGithub: () => void;
}

export const LandingView = ({
  tab,
  onTabChange,
  inputPath,
  onInputPathChange,
  githubUrl,
  onGithubUrlChange,
  isAnalyzing,
  browseError,
  recentRepos,
  onOpenRecent,
  onRemoveRecent,
  onBrowse,
  onAnalyzeLocal,
  onAnalyzeLocalPath,
  onAnalyzeGithub,
}: LandingViewProps) => {
  const [isDragging, setIsDragging] = useState(false);
  const canDropPath = Boolean(window.desktopAPI?.isDesktop);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!canDropPath) return;
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    if (!canDropPath) return;
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!canDropPath) return;
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    const droppedPath = window.desktopAPI?.getDroppedPath(file) || '';
    if (droppedPath) {
      onTabChange('local');
      onInputPathChange(droppedPath);
      onAnalyzeLocalPath(droppedPath);
    }
  };

  return (
    <div
      className="app-container"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: '20px',
        padding: '16px',
        overflowY: 'auto',
      }}
    >
      <div className="flex-row" style={{ gap: '14px' }}>
        <img src="/icon.svg" alt="RepoRewind" width={46} height={46} />
        <h1 className="brand-title" style={{ fontSize: '2.8rem', marginBottom: '0' }}>
          RepoRewind
        </h1>
      </div>
      <p
        className="text-muted"
        style={{ fontSize: '1.05rem', maxWidth: '440px', textAlign: 'center', margin: '0 0 8px' }}
      >
        Explore Git commit history as an interactive 3D repository graph.
      </p>

      <div
        className="glass-panel"
        style={{
          display: 'flex',
          flexDirection: 'column',
          padding: '0',
          width: '520px',
          maxWidth: '100%',
          overflow: 'hidden',
          gap: 0,
          borderColor: isDragging ? 'var(--color-primary-500)' : undefined,
        }}
      >
        <div style={{ display: 'flex', borderBottom: '1px solid var(--color-glass-border)' }}>
          <button
            style={{
              flex: 1,
              padding: '16px',
              background: tab === 'local' ? 'rgba(255,255,255,0.05)' : 'transparent',
              border: 'none',
              color: tab === 'local' ? 'white' : 'var(--color-neutral-400)',
              fontWeight: tab === 'local' ? 600 : 400,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
            }}
            onClick={() => onTabChange('local')}
          >
            <FolderOpen size={18} />
            Local Folder
          </button>
          <button
            style={{
              flex: 1,
              padding: '16px',
              background: tab === 'github' ? 'rgba(255,255,255,0.05)' : 'transparent',
              border: 'none',
              color: tab === 'github' ? 'white' : 'var(--color-neutral-400)',
              fontWeight: tab === 'github' ? 600 : 400,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
            }}
            onClick={() => onTabChange('github')}
          >
            <Github size={18} />
            GitHub
          </button>
        </div>

        <div style={{ padding: '28px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {tab === 'local' ? (
            <>
              <label style={{ fontSize: '0.88rem', color: 'var(--color-neutral-300)' }}>
                Repository Path
              </label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  value={inputPath}
                  onChange={(e) => onInputPathChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && inputPath && !isAnalyzing) onAnalyzeLocal();
                  }}
                  placeholder="e.g. C:\Projects\MyRepo or /home/user/repo"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '12px 14px',
                    background: 'rgba(0,0,0,0.35)',
                    border: '1px solid var(--color-glass-border)',
                    borderRadius: '8px',
                    color: 'white',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.88rem',
                  }}
                />
                <button
                  className="btn btn-primary"
                  onClick={onBrowse}
                  title="Browse for folder"
                  type="button"
                >
                  <FolderOpen size={20} />
                </button>
              </div>

              {canDropPath && (
                <div
                  className="text-xs text-muted"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Upload size={13} color="#00ffcc" />
                  <span>Tip: drop any Git repository folder directly onto this window.</span>
                </div>
              )}

              {browseError && (
                <div style={{ fontSize: '0.8rem', color: '#fbbf24', lineHeight: 1.4 }}>
                  {browseError}
                </div>
              )}

              <button
                className="btn btn-primary"
                onClick={onAnalyzeLocal}
                disabled={!inputPath || isAnalyzing}
                style={{
                  marginTop: '8px',
                  display: 'flex',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '13px',
                }}
              >
                {isAnalyzing ? 'Analyzing...' : 'Launch Visualizer'}
                {!isAnalyzing && <ChevronRight size={20} />}
              </button>
            </>
          ) : (
            <>
              <label style={{ fontSize: '0.88rem', color: 'var(--color-neutral-300)' }}>
                GitHub Repository URL or Slug
              </label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  value={githubUrl}
                  onChange={(e) => onGithubUrlChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && githubUrl && !isAnalyzing) onAnalyzeGithub();
                  }}
                  placeholder="e.g. facebook/react"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '12px 14px',
                    background: 'rgba(0,0,0,0.35)',
                    border: '1px solid var(--color-glass-border)',
                    borderRadius: '8px',
                    color: 'white',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.88rem',
                  }}
                />
              </div>

              <button
                className="btn btn-primary"
                onClick={onAnalyzeGithub}
                disabled={!githubUrl || isAnalyzing}
                style={{
                  marginTop: '8px',
                  display: 'flex',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '13px',
                }}
              >
                {isAnalyzing ? 'Fetching tree & analyzing...' : 'Clone & Analyze'}
                {!isAnalyzing && <ChevronRight size={20} />}
              </button>
            </>
          )}

          {recentRepos.length > 0 && (
            <div
              style={{
                borderTop: '1px solid var(--color-glass-border)',
                paddingTop: '16px',
                marginTop: '6px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div className="flex-row" style={{ gap: '6px', color: 'var(--color-neutral-300)' }}>
                <Clock size={14} />
                <span className="text-xs" style={{ fontWeight: 600, letterSpacing: '0.04em' }}>
                  RECENT REPOSITORIES
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {recentRepos.map((repo) => (
                  <div
                    key={`${repo.type}:${repo.target}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      borderRadius: '8px',
                      padding: '8px 10px',
                    }}
                  >
                    <button
                      type="button"
                      disabled={isAnalyzing}
                      onClick={() => onOpenRecent(repo)}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        background: 'transparent',
                        border: 'none',
                        color: 'white',
                        cursor: isAnalyzing ? 'not-allowed' : 'pointer',
                        textAlign: 'left',
                        padding: 0,
                      }}
                    >
                      {repo.type === 'github' ? (
                        <Github size={15} color="#00ffcc" style={{ flexShrink: 0 }} />
                      ) : (
                        <FolderOpen size={15} color="#b200ff" style={{ flexShrink: 0 }} />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>{repo.name}</div>
                        <div
                          className="text-xs text-mono"
                          style={{
                            color: 'var(--color-neutral-300)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {repo.target}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => onRemoveRecent(repo)}
                      title="Remove from recents"
                      style={{ width: '24px', height: '24px', flexShrink: 0 }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
