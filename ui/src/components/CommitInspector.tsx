import { RotateCcw } from 'lucide-react';
import type { CheckoutState, Commit } from '../types';

interface CommitInspectorProps {
  commit: Commit | undefined;
  checkoutState: CheckoutState | null;
  isCheckingOut: boolean;
  onCheckout: () => void;
  onReturnCheckout: () => void;
  story: string;
  progressText: string;
  isGenerating: boolean;
  onGenerateStory: () => void;
}

export const CommitInspector = ({
  commit,
  checkoutState,
  isCheckingOut,
  onCheckout,
  onReturnCheckout,
  story,
  progressText,
  isGenerating,
  onGenerateStory,
}: CommitInspectorProps) => {
  if (!commit) {
    return <p className="text-muted">Loading timeline...</p>;
  }

  return (
    <>
      <div className="badge">{new Date(commit.date).toLocaleDateString()}</div>
      <h2 className="heading-2">{commit.message.split('\n')[0]}</h2>

      <div
        className="flex-between text-mono text-muted"
        style={{ borderTop: '1px solid var(--color-glass-border)', paddingTop: '16px' }}
      >
        <span style={{ color: 'var(--color-primary-500)' }}>#{commit.hash.substring(0, 7)}</span>
        <span>{commit.author}</span>
      </div>

      <button
        className="btn btn-primary"
        onClick={onCheckout}
        disabled={isCheckingOut}
      >
        ⏱ Time-Travel to this Era
      </button>

      {checkoutState?.isDetached && checkoutState.originalRef && (
        <button
          className="btn"
          onClick={onReturnCheckout}
          disabled={isCheckingOut}
          style={{
            marginTop: '8px',
            background: 'rgba(255, 136, 85, 0.15)',
            border: '1px solid rgba(255, 136, 85, 0.45)',
            color: '#ffb088',
            width: '100%',
          }}
        >
          <RotateCcw size={15} />
          Return to {checkoutState.originalIsBranch ? checkoutState.originalRef : checkoutState.originalRef.slice(0, 7)}
        </button>
      )}

      <div style={{ fontSize: '0.75rem', color: 'var(--color-neutral-100)', marginTop: '4px', textAlign: 'center' }}>
        {checkoutState?.isDetached
          ? `Detached HEAD at ${checkoutState.currentHash?.slice(0, 7) || 'commit'}`
          : 'Updates your physical files using git checkout'}
      </div>

      <details>
        <summary>✨ AI Lore Generator</summary>
        <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <button className="btn btn-primary" onClick={onGenerateStory} disabled={isGenerating}>
            {isGenerating ? 'Generating Story...' : 'Generate Story'}
          </button>

          {progressText && (
            <div className="text-muted" style={{ color: 'var(--color-primary-500)' }}>
              {progressText}
            </div>
          )}

          {story && (
            <div
              className="text-muted"
              style={{
                padding: '12px',
                background: 'var(--color-neutral-900)',
                borderRadius: 'var(--radius-md)',
                borderLeft: '2px solid var(--color-primary-500)',
                whiteSpace: 'pre-wrap',
              }}
            >
              {story}
            </div>
          )}
        </div>
      </details>
    </>
  );
};
