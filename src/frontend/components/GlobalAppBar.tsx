import React from 'react';
import type { AppViewId } from '../routing/workspaceRouting';
import type { BridgeConnectionState } from '../types';
import { AdsButton, AdsIcon } from './ads';

const PRIMARY_NAV_ITEMS: ReadonlyArray<{
  id: AppViewId;
  label: string;
}> = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'welcome', label: 'Welcome' },
  { id: 'help', label: 'Help Centre' },
];

export interface GlobalAppBarProps {
  view: AppViewId;
  pageId: string | null;
  connectionState: BridgeConnectionState;
  showHealthCheck?: boolean;
  isCheckingHealth?: boolean;
  onSelectView: (view: AppViewId) => void;
  onRefreshHealthCheck?: () => void;
  onBackToWorkspaces?: () => void;
}

function getConnectionLabel(
  connectionState: BridgeConnectionState,
  isCheckingHealth: boolean,
): string {
  if (isCheckingHealth) {
    return 'Checking...';
  }
  switch (connectionState) {
    case 'connected':
      return 'Connected';
    case 'loading':
      return 'Connecting...';
    case 'standalone':
      return 'Preview';
    case 'error':
      return 'Issue';
  }
}

export const GlobalAppBar: React.FC<GlobalAppBarProps> = ({
  view,
  pageId,
  connectionState,
  showHealthCheck = false,
  isCheckingHealth = false,
  onSelectView,
  onRefreshHealthCheck,
  onBackToWorkspaces,
}) => {
  const statusLabel = getConnectionLabel(connectionState, isCheckingHealth);
  const canCheckHealth = Boolean(showHealthCheck && onRefreshHealthCheck);

  return (
    <header className="ads-app-bar">
      <div className="ads-app-bar__left">
        <div className="ads-app-bar__identity">
          <span className="ads-app-mark ads-app-mark--sm" aria-hidden="true">
            <AdsIcon name="layers" size="small" />
          </span>
          <span className="ads-app-bar__name">PRD Lenses</span>
        </div>

        <nav className="ads-app-bar__nav" aria-label="Primary navigation">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const isActive = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                className={`ads-app-nav-item ${
                  isActive ? 'ads-app-nav-item--active' : ''
                }`}
                onClick={() => onSelectView(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="ads-app-bar__controls">
        {canCheckHealth ? (
          <button
            type="button"
            className="ads-connection-status ads-connection-status--interactive"
            disabled={isCheckingHealth || connectionState === 'loading'}
            title="Check backend health"
            aria-label={`${statusLabel} — check backend health`}
            onClick={onRefreshHealthCheck}
          >
            <span
              className={`ads-status-dot ads-status-dot--${connectionState}`}
              aria-hidden="true"
            />
            <span>{statusLabel}</span>
          </button>
        ) : (
          <span className="ads-connection-status">
            <span
              className={`ads-status-dot ads-status-dot--${connectionState}`}
              aria-hidden="true"
            />
            <span>{statusLabel}</span>
          </span>
        )}

        {pageId && view === 'workspace' && onBackToWorkspaces && (
          <AdsButton
            appearance="default"
            spacing="compact"
            iconBefore="arrow-left"
            onClick={onBackToWorkspaces}
          >
            Back
          </AdsButton>
        )}
      </div>
    </header>
  );
};
