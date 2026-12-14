import React from 'react';
import {
  PrdIllustration,
  type PrdIllustrationName,
} from '../illustrations/UndrawIllustrations';
import { AdsIcon, type AdsIconName } from './AdsIcon';

export interface AdsEmptyStateProps {
  icon?: AdsIconName;
  illustration?: PrdIllustrationName;
  illustrationTitle?: string;
  heading: string;
  description: React.ReactNode;
  primaryAction?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  meta?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

export const AdsEmptyState: React.FC<AdsEmptyStateProps> = ({
  icon = 'page',
  illustration,
  illustrationTitle,
  heading,
  description,
  primaryAction,
  secondaryAction,
  meta,
  compact = false,
  className = '',
}) => {
  return (
    <div
      className={`ads-empty-state ${compact ? 'ads-empty-state--compact' : ''} ${className}`.trim()}
    >
      {illustration ? (
        <div className="ads-empty-state__illustration" aria-hidden={!illustrationTitle}>
          <PrdIllustration
            name={illustration}
            title={illustrationTitle}
            className="ads-empty-state__svg"
          />
        </div>
      ) : (
        <div className="ads-empty-state__icon" aria-hidden="true">
          <AdsIcon name={icon} size="large" />
        </div>
      )}
      <h3 className="ads-empty-state__heading">{heading}</h3>
      <div className="ads-empty-state__description">{description}</div>
      {meta && <div className="ads-empty-state__meta">{meta}</div>}
      {(primaryAction || secondaryAction) && (
        <div className="ads-empty-state__actions">
          {primaryAction}
          {secondaryAction}
        </div>
      )}
    </div>
  );
};
