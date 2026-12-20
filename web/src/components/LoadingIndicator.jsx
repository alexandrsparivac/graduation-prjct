import { t } from '../lib/legacy.js';
import { createPortal } from 'react-dom';

export default function LoadingIndicator({ className = '', label = null }) {
  return (
    <span role="status" aria-label={label || t('search.loading')} className={`inline-grid place-items-center ${className}`}>
      <span aria-hidden="true" className="loading-spinner h-5 w-5 animate-spin rounded-full border-2 border-[var(--border-secondary)] border-t-[var(--primary)]" />
    </span>
  );
}

export function LoadingOverlay({ children, label = null, message = '' }) {
  return createPortal(
    <div className="app-loading-overlay pointer-events-none fixed inset-0 z-40 box-border grid place-items-center">
      {children || (
        <span role="status" aria-label={label || t('search.loading')} className="grid justify-items-center gap-3">
          <span aria-hidden="true" className="loading-spinner h-5 w-5 motion-safe:animate-spin rounded-full border-2 border-[var(--border-secondary)] border-t-[var(--text)]" />
          {message && <span className="max-w-xs text-center text-sm text-[var(--text-secondary)]">{message}</span>}
        </span>
      )}
    </div>,
    document.body,
  );
}
