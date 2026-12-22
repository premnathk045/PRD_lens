import React, { useId } from 'react';
import type { AppViewId } from '../routing/workspaceRouting';
import type { BridgeConnectionState } from '../types';
import { AdsButton, AdsIcon, AdsSpinner } from './ads';

const PRIMARY_NAV_ITEMS: ReadonlyArray<{
  id: AppViewId;
  label: string;
}> = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'welcome', label: 'Welcome' },
  { id: 'help', label: 'Help Centre' },
  { id: 'settings', label: 'Settings' },
];

export interface GlobalAppBarProps {
  view: AppViewId;
  pageId: string | null;
  connectionState: BridgeConnectionState;
  showHealthCheck?: boolean;
  isCheckingHealth?: boolean;
  canOpenRovoCoordinator?: boolean;
  isOpeningRovoCoordinator?: boolean;
  onOpenRovoCoordinator?: () => void;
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
  canOpenRovoCoordinator = false,
  isOpeningRovoCoordinator = false,
  onOpenRovoCoordinator,
  onSelectView,
  onRefreshHealthCheck,
  onBackToWorkspaces,
}) => {
  const sparkleGradientId = useId();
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
        {canOpenRovoCoordinator && onOpenRovoCoordinator && (
          <button
            type="button"
            className="ads-coordinator-btn"
            disabled={isOpeningRovoCoordinator}
            title="Open PRD Lenses Coordinator in Rovo chat with this PRD's context prompt"
            aria-label="Ask Coordinator — open PRD Lenses Coordinator in Rovo chat with this PRD's context"
            onClick={onOpenRovoCoordinator}
          >
            <span className="ads-coordinator-btn__border" aria-hidden="true">
              <span className="ads-coordinator-btn__spinner" />
            </span>
            <span className="ads-coordinator-btn__halo" aria-hidden="true" />
            <span className="ads-coordinator-btn__content">
              {isOpeningRovoCoordinator ? (
                <AdsSpinner size="xsmall" label="Opening Rovo Coordinator" />
              ) : (
                <svg
                  className="ads-coordinator-btn__icon"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient
                      id={sparkleGradientId}
                      x1="1"
                      y1="1"
                      x2="15"
                      y2="15"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop offset="0%" stopColor="#4285F4" />
                      <stop offset="50%" stopColor="#9B72CB" />
                      <stop offset="100%" stopColor="#D96570" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M8 1C8.35 4.85 11.15 7.65 15 8C11.15 8.35 8.35 11.15 8 15C7.65 11.15 4.85 8.35 1 8C4.85 7.65 7.65 4.85 8 1Z"
                    fill={`url(#${sparkleGradientId})`}
                  />
                </svg>
              )}
              <span className="ads-coordinator-btn__label">Ask Coordinator</span>
            </span>
          </button>
        )}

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
