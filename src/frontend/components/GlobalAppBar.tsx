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
  onOpenSwitchModal?: () => void;
}

export const GlobalAppBar: React.FC<GlobalAppBarProps> = ({
  view,
  pageId,
  connectionState,
  showHealthCheck = false,
  isCheckingHealth = false,
  onSelectView,
  onRefreshHealthCheck,
  onOpenSwitchModal,
}) => {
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
        <span className="ads-connection-status">
          <span
            className={`ads-status-dot ads-status-dot--${connectionState}`}
            aria-hidden="true"
          />
          <span>
            {connectionState === 'connected'
              ? 'Connected'
              : connectionState === 'loading'
                ? 'Connecting...'
                : connectionState === 'standalone'
                  ? 'Preview Mode'
                  : 'Connection Issue'}
          </span>
        </span>

        {showHealthCheck && onRefreshHealthCheck && (
          <AdsButton
            appearance="subtle"
            spacing="compact"
            disabled={isCheckingHealth || connectionState === 'loading'}
            isLoading={isCheckingHealth}
            onClick={onRefreshHealthCheck}
          >
            {isCheckingHealth ? 'Checking...' : 'Check Health'}
          </AdsButton>
        )}

        {pageId && view === 'workspace' && onOpenSwitchModal && (
          <AdsButton
            appearance="default"
            spacing="compact"
            onClick={onOpenSwitchModal}
          >
            Switch PRD
          </AdsButton>
        )}
      </div>
    </header>
  );
};
