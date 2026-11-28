import { AlertTriangle } from 'lucide-react';

interface CheckoutModalProps {
  checkoutConfirm: { hash: string; originalRef?: string | null } | null;
  checkoutResult: string | null;
  onCancelConfirm: () => void;
  onProceedConfirm: () => void;
  onCloseResult: () => void;
}

export const CheckoutModal = ({
  checkoutConfirm,
  checkoutResult,
  onCancelConfirm,
  onProceedConfirm,
  onCloseResult,
}: CheckoutModalProps) => {
  return (
    <>
      {checkoutConfirm && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
              }}
            >
              <AlertTriangle size={20} color="#fbbf24" />
              Checkout Confirmation
            </h3>
            <p>
              This will execute <code>git checkout {checkoutConfirm.hash.substring(0, 7)}</code> on
              your local machine (detached HEAD).
            </p>
            <p>
              All physical files in this repository will be switched to this commit.
              {checkoutConfirm.originalRef
                ? ` You can return to ${checkoutConfirm.originalRef} anytime using the Return button.`
                : ''}
            </p>
            <div className="modal-actions">
              <button className="btn" onClick={onCancelConfirm}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={onProceedConfirm}>
                Proceed
              </button>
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
              <button className="btn btn-primary" onClick={onCloseResult}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
