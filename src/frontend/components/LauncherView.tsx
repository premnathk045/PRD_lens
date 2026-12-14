import React, { useState } from 'react';
import { useLauncherSummary } from '../hooks/useLauncherSummary';
import { navigateToGlobalWorkspace } from '../services/forgeBridgeService';
import { LauncherCard } from './LauncherCard';

export { LauncherCard, type LauncherCardProps } from './LauncherCard';

export const LauncherView: React.FC = () => {
  const {
    isLoading,
    isRefreshing,
    summary,
    viewContext,
    error,
    refreshSummary,
  } = useLauncherSummary();
  const [isNavigating, setIsNavigating] = useState(false);
  const [navigationError, setNavigationError] = useState<string | null>(null);

  const handleOpenWorkspace = async (pageId?: string | null) => {
    setIsNavigating(true);
    setNavigationError(null);
    const res = await navigateToGlobalWorkspace({
      pageId: pageId ?? null,
      section: 'overview',
    });
    if (!res.ok) {
      setNavigationError(
        res.errorMessage ??
          'Unable to navigate to the PRD Lenses global page.',
      );
      setIsNavigating(false);
    }
  };

  return (
    <LauncherCard
      isLoading={isLoading}
      isRefreshing={isRefreshing}
      isNavigating={isNavigating}
      summary={summary}
      viewContext={viewContext}
      error={error}
      navigationError={navigationError}
      onOpenWorkspace={(pageId) => void handleOpenWorkspace(pageId)}
      onRefresh={() => void refreshSummary()}
    />
  );
};
