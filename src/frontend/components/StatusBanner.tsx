import React from 'react';
import type {
  AppHealthStatus,
  BridgeConnectionState,
  ConfluencePageContext,
} from '../types';
import { AdsButton } from './ads';

interface StatusBannerProps {
  connectionState: BridgeConnectionState;
  health?: AppHealthStatus;
  context?: ConfluencePageContext | null;
  errorMessage?: string;
  isRefreshing: boolean;
  onRefresh: () => void;
}

export const StatusBanner: React.FC<StatusBannerProps> = ({
  connectionState,
  health,
  context,
  errorMessage,
  isRefreshing,
  onRefresh,
}) => {
  const statusLabelMap: Record<BridgeConnectionState, string> = {
    loading: 'Connecting to Forge resolver...',
    connected: 'Forge Resolver Connected',
    standalone: 'Standalone Preview Mode',
    error: 'Resolver Check Failed',
  };

  return (
    <section
      className="ads-surface ads-status-banner"
      aria-label="Application status"
    >
      <div className="ads-status-banner__main">
        <div className="ads-connection-status">
          <span
            className={`ads-status-dot ads-status-dot--${connectionState}`}
            aria-hidden="true"
          />
          <strong>{statusLabelMap[connectionState]}</strong>
        </div>

        <p className="ads-status-banner__copy">
          Transform product requirements into actionable team specifications.
        </p>

        {errorMessage && <p className="ads-text-subtle">{errorMessage}</p>}

        <div className="ads-inline-meta">
          <span>
            Runtime: <code>{health?.runtime ?? 'pending'}</code>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Confluence Context:{' '}
            <code>
              {context?.contentId
                ? `Page ${context.contentId}${context.spaceKey ? ` (${context.spaceKey})` : ''}`
                : 'Not bound to a live Confluence page'}
            </code>
          </span>
        </div>
      </div>

      <div>
        <AdsButton
          appearance="default"
          spacing="compact"
          isLoading={isRefreshing}
          disabled={isRefreshing || connectionState === 'loading'}
          onClick={onRefresh}
        >
          {isRefreshing ? 'Checking...' : 'Check Backend Health'}
        </AdsButton>
      </div>
    </section>
  );
};
