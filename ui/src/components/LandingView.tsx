import { ChevronRight, FolderOpen, Github } from 'lucide-react';

interface LandingViewProps {
  tab: 'local' | 'github';
  onTabChange: (tab: 'local' | 'github') => void;
  inputPath: string;
  onInputPathChange: (value: string) => void;
  githubUrl: string;
  onGithubUrlChange: (value: string) => void;
  isAnalyzing: boolean;
  browseError: string | null;
  onBrowse: () => void;
  onAnalyzeLocal: () => void;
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
  onBrowse,
  onAnalyzeLocal,
  onAnalyzeGithub,
}: LandingViewProps) => {
  return (
    <div
      className="app-container"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: '24px',
        padding: '16px',
      }}
    >
      <h1 className="brand-title" style={{ fontSize: '3rem', marginBottom: '0' }}>
        RepoRewind
      </h1>
      <p
        className="text-muted"
        style={{ fontSize: '1.2rem', maxWidth: '400px', textAlign: 'center', marginBottom: '20px' }}
      >
        Explore your Git history in 3D space. Select a repository to begin.
      </p>

      <div
        className="glass-panel"
        style={{
          display: 'flex',
          flexDirection: 'column',
          padding: '0',
          width: '500px',
          maxWidth: '100%',
          overflow: 'hidden',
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

        <div style={{ padding: '32px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {tab === 'local' ? (
            <>
              <label style={{ fontSize: '0.9rem', color: 'var(--color-neutral-300)' }}>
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
                    padding: '12px 16px',
                    background: 'rgba(0,0,0,0.3)',
                    border: '1px solid var(--color-glass-border)',
                    borderRadius: '8px',
                    color: 'white',
                    fontFamily: 'monospace',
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
                  marginTop: '16px',
                  display: 'flex',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '14px',
                }}
              >
                {isAnalyzing ? 'Analyzing...' : 'Launch Visualizer'}
                {!isAnalyzing && <ChevronRight size={20} />}
              </button>
            </>
          ) : (
            <>
              <label style={{ fontSize: '0.9rem', color: 'var(--color-neutral-300)' }}>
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
                    padding: '12px 16px',
                    background: 'rgba(0,0,0,0.3)',
                    border: '1px solid var(--color-glass-border)',
                    borderRadius: '8px',
                    color: 'white',
                    fontFamily: 'monospace',
                  }}
                />
              </div>

              <button
                className="btn btn-primary"
                onClick={onAnalyzeGithub}
                disabled={!githubUrl || isAnalyzing}
                style={{
                  marginTop: '16px',
                  display: 'flex',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '14px',
                }}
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
};
