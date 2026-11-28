import { Download, GitBranch, GitCompare, History, RefreshCw, RotateCcw, Sparkles, Tag, Zap } from 'lucide-react';
import type { AiProvider, AiSettings, CheckoutState, Commit, CompareState, GitRef } from '../types';

export interface CompareSummary {
  added: string[];
  modified: string[];
  removed: string[];
}

interface CommitInspectorProps {
  commit: Commit | undefined;
  commitIndex: number;
  commits: Commit[];
  refs: GitRef[];
  checkoutState: CheckoutState | null;
  isCheckingOut: boolean;
  compareState: CompareState;
  compareSummary: CompareSummary | null;
  onExitCompare: () => void;
  onSetCompareA: (idx: number) => void;
  onSetCompareB: (idx: number) => void;
  onSelectFile: (path: string, status: string) => void;
  onCheckout: () => void;
  onReturnCheckout: () => void;
  onExportSnapshot: () => void;
  story: string;
  storyFromCache: boolean;
  progressText: string;
  isGenerating: boolean;
  webGpuAvailable: boolean | null;
  webGpuReason: string | null;
  aiSettings: AiSettings;
  onChangeAiSettings: (next: AiSettings) => void;
  onGenerateStory: (forceRefresh?: boolean) => void;
}

const statusColors: Record<string, { fg: string; bg: string }> = {
  A: { fg: '#4ade80', bg: 'rgba(74, 222, 128, 0.16)' },
  M: { fg: '#fbbf24', bg: 'rgba(251, 191, 36, 0.16)' },
  D: { fg: '#f87171', bg: 'rgba(248, 113, 113, 0.16)' },
  R: { fg: '#60a5fa', bg: 'rgba(96, 165, 250, 0.16)' },
};

export const CommitInspector = ({
  commit,
  commitIndex,
  commits,
  refs,
  checkoutState,
  isCheckingOut,
  compareState,
  compareSummary,
  onExitCompare,
  onSetCompareA,
  onSetCompareB,
  onSelectFile,
  onCheckout,
  onReturnCheckout,
  onExportSnapshot,
  story,
  storyFromCache,
  progressText,
  isGenerating,
  webGpuAvailable,
  webGpuReason,
  aiSettings,
  onChangeAiSettings,
  onGenerateStory,
}: CommitInspectorProps) => {
  if (compareState.enabled && commits.length > 0) {
    const commitA = commits[compareState.idxA];
    const commitB = commits[compareState.idxB];
    const refOptions = refs
      .map((r) => ({ ref: r, idx: commits.findIndex((c) => c.hash === r.hash) }))
      .filter((item) => item.idx !== -1);

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div className="flex-between">
          <div className="flex-row" style={{ gap: '6px' }}>
            <GitCompare size={17} color="#00ffcc" />
            <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>Architecture Compare A ↔ B</span>
          </div>
          <button type="button" className="pill-btn active" onClick={onExitCompare}>
            Exit
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div className="flex-between">
              <span className="text-xs text-muted">Baseline A (#{compareState.idxA + 1})</span>
              <button
                type="button"
                className="pill-btn"
                onClick={() => onSetCompareA(commitIndex)}
                style={{ border: '1px solid var(--color-glass-border)' }}
              >
                Use Current
              </button>
            </div>
            <input
              type="range"
              min="0"
              max={commits.length - 1}
              value={compareState.idxA}
              onChange={(e) => onSetCompareA(Number(e.target.value))}
              className="timeline-slider"
            />
            <div className="text-xs text-mono" style={{ color: 'var(--color-neutral-200)' }}>
              #{commitA?.hash.slice(0, 7)} • {commitA?.message.split('\n')[0]}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div className="flex-between">
              <span className="text-xs text-muted">Target B (#{compareState.idxB + 1})</span>
              <button
                type="button"
                className="pill-btn"
                onClick={() => onSetCompareB(commitIndex)}
                style={{ border: '1px solid var(--color-glass-border)' }}
              >
                Use Current
              </button>
            </div>
            <input
              type="range"
              min="0"
              max={commits.length - 1}
              value={compareState.idxB}
              onChange={(e) => onSetCompareB(Number(e.target.value))}
              className="timeline-slider"
            />
            <div className="text-xs text-mono" style={{ color: 'var(--color-neutral-200)' }}>
              #{commitB?.hash.slice(0, 7)} • {commitB?.message.split('\n')[0]}
            </div>
          </div>

          {refOptions.length > 0 && (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {refOptions.slice(0, 6).map(({ ref, idx }) => (
                <button
                  key={`${ref.kind}:${ref.name}`}
                  type="button"
                  className="pill-btn"
                  style={{ border: '1px solid var(--color-glass-border)' }}
                  onClick={() => onSetCompareA(idx)}
                  title={`Set Baseline A to ${ref.name}`}
                >
                  A: {ref.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {compareSummary && (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '8px',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  padding: '8px',
                  borderRadius: '8px',
                  background: 'rgba(74, 222, 128, 0.12)',
                  color: '#4ade80',
                }}
              >
                <div style={{ fontWeight: 700 }}>+{compareSummary.added.length}</div>
                <div className="text-xs">Added</div>
              </div>
              <div
                style={{
                  padding: '8px',
                  borderRadius: '8px',
                  background: 'rgba(251, 191, 36, 0.12)',
                  color: '#fbbf24',
                }}
              >
                <div style={{ fontWeight: 700 }}>~{compareSummary.modified.length}</div>
                <div className="text-xs">Modified</div>
              </div>
              <div
                style={{
                  padding: '8px',
                  borderRadius: '8px',
                  background: 'rgba(248, 113, 113, 0.12)',
                  color: '#f87171',
                }}
              >
                <div style={{ fontWeight: 700 }}>-{compareSummary.removed.length}</div>
                <div className="text-xs">Removed</div>
              </div>
            </div>

            <div className="commit-files-list">
              {[
                ...compareSummary.added.map((p) => ({ path: p, status: 'A' })),
                ...compareSummary.modified.map((p) => ({ path: p, status: 'M' })),
                ...compareSummary.removed.map((p) => ({ path: p, status: 'D' })),
              ]
                .slice(0, 120)
                .map((item) => {
                  const tone = statusColors[item.status] || {
                    fg: '#9ca3af',
                    bg: 'rgba(255,255,255,0.08)',
                  };
                  return (
                    <button
                      key={`${item.status}:${item.path}`}
                      type="button"
                      className="commit-file-btn"
                      onClick={() => onSelectFile(item.path, item.status)}
                      title={item.path}
                    >
                      <span className="status-chip" style={{ color: tone.fg, background: tone.bg }}>
                        {item.status}
                      </span>
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.path}
                      </span>
                    </button>
                  );
                })}
            </div>
          </>
        )}
      </div>
    );
  }

  if (!commit) {
    return <p className="text-muted">Loading timeline...</p>;
  }

  const lines = commit.message.split('\n');
  const subject = lines[0] || '(No commit message)';
  const body = lines.slice(1).join('\n').trim();
  const matchingRefs = refs.filter((r) => r.hash === commit.hash);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div className="flex-between" style={{ flexWrap: 'wrap', gap: '6px' }}>
        <div className="flex-row" style={{ gap: '6px', flexWrap: 'wrap' }}>
          <span
            className="text-xs text-mono"
            style={{ color: 'var(--color-neutral-300)', fontWeight: 500 }}
          >
            {new Date(commit.date).toLocaleDateString()}
          </span>
          {matchingRefs.map((ref) => (
            <span
              key={`${ref.kind}:${ref.name}`}
              className="text-xs"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '2px 8px',
                borderRadius: 'var(--radius-full)',
                background:
                  ref.kind === 'tag' ? 'rgba(255, 200, 50, 0.1)' : 'rgba(0, 255, 204, 0.1)',
                border:
                  ref.kind === 'tag'
                    ? '1px solid rgba(255, 200, 50, 0.35)'
                    : '1px solid rgba(0, 255, 204, 0.35)',
                color: ref.kind === 'tag' ? '#ffc832' : '#00ffcc',
                fontWeight: 600,
              }}
            >
              {ref.kind === 'tag' ? <Tag size={10} /> : <GitBranch size={10} />}
              {ref.name}
            </span>
          ))}
        </div>
        <button
          type="button"
          className="pill-btn"
          onClick={onExportSnapshot}
          title="Download standalone HTML snapshot of this commit"
          style={{
            background: 'rgba(255, 255, 255, 0.05)',
            boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.1)',
          }}
        >
          <Download size={12} /> Snapshot
        </button>
      </div>

      <div>
        <h2 className="heading-2">{subject}</h2>
        {body && (
          <pre
            style={{
              margin: '8px 0 0',
              padding: '8px 10px',
              background: 'rgba(0, 0, 0, 0.3)',
              border: '1px solid rgba(255,255,255,0.06)',
              borderRadius: '8px',
              fontFamily: 'var(--font-sans)',
              fontSize: '0.8rem',
              color: 'var(--color-neutral-200)',
              whiteSpace: 'pre-wrap',
              maxHeight: '110px',
              overflowY: 'auto',
              lineHeight: 1.45,
            }}
          >
            {body}
          </pre>
        )}
      </div>

      <div
        className="flex-between text-mono text-muted"
        style={{ borderTop: '1px solid var(--color-glass-border)', paddingTop: '10px' }}
      >
        <span style={{ color: 'var(--color-primary-500)' }}>#{commit.hash.substring(0, 7)}</span>
        <span>{commit.author}</span>
      </div>

      {/* Clickable Changed Files List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <span className="text-xs text-muted" style={{ fontWeight: 600 }}>
          CHANGED FILES ({commit.changes.length})
        </span>
        <div className="commit-files-list">
          {commit.changes.map((ch, idx) => {
            const tone = statusColors[ch.status] || { fg: '#9ca3af', bg: 'rgba(255,255,255,0.08)' };
            return (
              <button
                key={`${ch.status}:${ch.path}:${idx}`}
                type="button"
                className="commit-file-btn"
                onClick={() => onSelectFile(ch.path, ch.status)}
                title={ch.oldPath ? `${ch.oldPath} → ${ch.path}` : ch.path}
              >
                <span className="status-chip" style={{ color: tone.fg, background: tone.bg }}>
                  {ch.status}
                </span>
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    textDecoration: ch.status === 'D' ? 'line-through' : 'none',
                    opacity: ch.status === 'D' ? 0.8 : 1,
                  }}
                >
                  {ch.oldPath ? `${ch.oldPath} → ${ch.path}` : ch.path}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <button
          className="btn"
          onClick={onCheckout}
          disabled={isCheckingOut}
          style={{
            width: '100%',
            borderColor: 'rgba(0, 255, 204, 0.35)',
            color: 'var(--color-primary-500)',
            background: 'rgba(0, 255, 204, 0.08)',
          }}
        >
          <History size={15} />
          Checkout This Commit
        </button>

        {checkoutState?.isDetached && checkoutState.originalRef && (
          <button
            className="btn"
            onClick={onReturnCheckout}
            disabled={isCheckingOut}
            style={{
              background: 'rgba(255, 136, 85, 0.15)',
              border: '1px solid rgba(255, 136, 85, 0.45)',
              color: '#ffb088',
              width: '100%',
            }}
          >
            <RotateCcw size={15} />
            Return to{' '}
            {checkoutState.originalIsBranch
              ? checkoutState.originalRef
              : checkoutState.originalRef.slice(0, 7)}
          </button>
        )}

        <div
          style={{
            fontSize: '0.73rem',
            color: 'var(--color-neutral-300)',
            textAlign: 'center',
          }}
        >
          {checkoutState?.isDetached
            ? `Detached HEAD at ${checkoutState.currentHash?.slice(0, 7) || 'commit'}`
            : 'Updates your physical files using git checkout'}
        </div>
      </div>

      <details>
        <summary>
          <span className="flex-row" style={{ gap: '6px', display: 'inline-flex' }}>
            <Sparkles size={15} color="#00ffcc" /> AI Era Summary
          </span>
        </summary>
        <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div className="pill-group" style={{ width: '100%', justifyContent: 'space-between' }}>
            {(['webgpu', 'ollama', 'openai'] as AiProvider[]).map((prov) => (
              <button
                key={prov}
                type="button"
                className={`pill-btn ${aiSettings.provider === prov ? 'active' : ''}`}
                onClick={() => onChangeAiSettings({ ...aiSettings, provider: prov })}
                style={{ flex: 1, justifyContent: 'center' }}
              >
                {prov === 'webgpu' ? 'WebGPU' : prov === 'ollama' ? 'Ollama' : 'OpenAI API'}
              </button>
            ))}
          </div>

          {aiSettings.provider === 'webgpu' && webGpuAvailable === false && (
            <div
              className="text-xs"
              style={{
                padding: '8px 10px',
                borderRadius: '8px',
                background: 'rgba(251, 191, 36, 0.12)',
                border: '1px solid rgba(251, 191, 36, 0.35)',
                color: '#fde68a',
              }}
            >
              {webGpuReason}
            </div>
          )}

          {aiSettings.provider === 'ollama' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <input
                type="text"
                value={aiSettings.ollamaUrl}
                onChange={(e) => onChangeAiSettings({ ...aiSettings, ollamaUrl: e.target.value })}
                placeholder="http://localhost:11434"
                style={{
                  padding: '7px 10px',
                  borderRadius: '6px',
                  background: 'rgba(0,0,0,0.35)',
                  border: '1px solid var(--color-glass-border)',
                  color: '#fff',
                  fontSize: '0.78rem',
                  fontFamily: 'var(--font-mono)',
                }}
              />
              <input
                type="text"
                value={aiSettings.ollamaModel}
                onChange={(e) => onChangeAiSettings({ ...aiSettings, ollamaModel: e.target.value })}
                placeholder="llama3.2"
                style={{
                  padding: '7px 10px',
                  borderRadius: '6px',
                  background: 'rgba(0,0,0,0.35)',
                  border: '1px solid var(--color-glass-border)',
                  color: '#fff',
                  fontSize: '0.78rem',
                  fontFamily: 'var(--font-mono)',
                }}
              />
            </div>
          )}

          {aiSettings.provider === 'openai' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <input
                type="text"
                value={aiSettings.openaiUrl}
                onChange={(e) => onChangeAiSettings({ ...aiSettings, openaiUrl: e.target.value })}
                placeholder="https://api.openai.com/v1"
                style={{
                  padding: '7px 10px',
                  borderRadius: '6px',
                  background: 'rgba(0,0,0,0.35)',
                  border: '1px solid var(--color-glass-border)',
                  color: '#fff',
                  fontSize: '0.78rem',
                  fontFamily: 'var(--font-mono)',
                }}
              />
              <input
                type="text"
                value={aiSettings.openaiModel}
                onChange={(e) => onChangeAiSettings({ ...aiSettings, openaiModel: e.target.value })}
                placeholder="gpt-4o-mini"
                style={{
                  padding: '7px 10px',
                  borderRadius: '6px',
                  background: 'rgba(0,0,0,0.35)',
                  border: '1px solid var(--color-glass-border)',
                  color: '#fff',
                  fontSize: '0.78rem',
                  fontFamily: 'var(--font-mono)',
                }}
              />
              <input
                type="password"
                value={aiSettings.openaiKey}
                onChange={(e) => onChangeAiSettings({ ...aiSettings, openaiKey: e.target.value })}
                placeholder="API key (optional for local servers)"
                style={{
                  padding: '7px 10px',
                  borderRadius: '6px',
                  background: 'rgba(0,0,0,0.35)',
                  border: '1px solid var(--color-glass-border)',
                  color: '#fff',
                  fontSize: '0.78rem',
                  fontFamily: 'var(--font-mono)',
                }}
              />
            </div>
          )}

          <div className="flex-row" style={{ gap: '6px' }}>
            <button
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={() => onGenerateStory(false)}
              disabled={isGenerating || (aiSettings.provider === 'webgpu' && webGpuAvailable === false)}
            >
              {isGenerating ? 'Generating...' : 'Generate Story'}
            </button>
            {story && (
              <button
                type="button"
                className="btn"
                onClick={() => onGenerateStory(true)}
                disabled={isGenerating}
                title="Regenerate bypassing cache"
                style={{ padding: '10px' }}
              >
                <RefreshCw size={15} />
              </button>
            )}
          </div>

          {progressText && (
            <div className="text-xs" style={{ color: 'var(--color-primary-500)' }}>
              {progressText}
            </div>
          )}

          {story && (
            <div
              className="text-muted"
              style={{
                padding: '10px 12px',
                background: 'var(--color-neutral-900)',
                borderRadius: 'var(--radius-md)',
                borderLeft: '2px solid var(--color-primary-500)',
                whiteSpace: 'pre-wrap',
                fontSize: '0.82rem',
              }}
            >
              {storyFromCache && (
                <div
                  className="text-xs"
                  style={{
                    color: 'var(--color-primary-500)',
                    marginBottom: '4px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <Zap size={12} /> Loaded from cache
                </div>
              )}
              {story}
            </div>
          )}
        </div>
      </details>
    </div>
  );
};
