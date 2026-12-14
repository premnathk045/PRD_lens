import React from 'react';
import { AdsIcon, type AdsIconName } from './AdsIcon';

export type AdsToastAppearance = 'success' | 'info' | 'warning' | 'error';

export interface AdsToastItem {
  id: string;
  appearance: AdsToastAppearance;
  title: string;
  description?: string;
}

const TOAST_ICON: Record<AdsToastAppearance, AdsIconName> = {
  success: 'check-circle',
  info: 'info',
  warning: 'warning',
  error: 'error',
};

export const AdsToastRegion: React.FC<{
  toasts: AdsToastItem[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      className="ads-toast-region"
      aria-live="polite"
      aria-relevant="additions text"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`ads-toast ads-toast--${toast.appearance}`}
          role="status"
        >
          <span className="ads-toast__icon" aria-hidden="true">
            <AdsIcon name={TOAST_ICON[toast.appearance]} size="medium" />
          </span>
          <div className="ads-toast__content">
            <div className="ads-toast__title">{toast.title}</div>
            {toast.description && (
              <div className="ads-toast__desc">{toast.description}</div>
            )}
          </div>
          <button
            type="button"
            className="ads-toast__close"
            onClick={() => onDismiss(toast.id)}
            aria-label={`Dismiss ${toast.title}`}
          >
            <AdsIcon name="close" size="small" />
          </button>
        </div>
      ))}
    </div>
  );
};
