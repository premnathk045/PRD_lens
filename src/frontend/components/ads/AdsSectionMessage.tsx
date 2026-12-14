import React from 'react';
import { AdsButton } from './AdsButton';
import { AdsIcon, type AdsIconName } from './AdsIcon';

export type AdsSectionMessageAppearance =
  | 'information'
  | 'success'
  | 'warning'
  | 'error'
  | 'discovery';

export interface AdsSectionMessageProps {
  appearance?: AdsSectionMessageAppearance;
  title?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
  onDismiss?: () => void;
  role?: 'status' | 'alert' | 'region' | 'note';
  className?: string;
}

const APPEARANCE_ICON: Record<AdsSectionMessageAppearance, AdsIconName> = {
  information: 'info',
  success: 'check-circle',
  warning: 'warning',
  error: 'error',
  discovery: 'discovery',
};

export const AdsSectionMessage: React.FC<AdsSectionMessageProps> = ({
  appearance = 'information',
  title,
  children,
  actions,
  onDismiss,
  role = appearance === 'error' ? 'alert' : 'status',
  className = '',
}) => {
  return (
    <div
      className={`ads-section-message ads-section-message--${appearance} ${className}`.trim()}
      role={role}
    >
      <span className="ads-section-message__icon" aria-hidden="true">
        <AdsIcon name={APPEARANCE_ICON[appearance]} size="medium" />
      </span>

      <div className="ads-section-message__body">
        {title && <div className="ads-section-message__title">{title}</div>}
        <div className="ads-section-message__content">{children}</div>
        {actions && <div className="ads-section-message__actions">{actions}</div>}
      </div>

      {onDismiss && (
        <div className="ads-section-message__dismiss">
          <AdsButton
            appearance="subtle"
            spacing="compact"
            onClick={onDismiss}
            aria-label="Dismiss message"
          >
            Dismiss
          </AdsButton>
        </div>
      )}
    </div>
  );
};
