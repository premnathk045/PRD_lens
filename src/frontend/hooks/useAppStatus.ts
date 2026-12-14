import { useCallback, useEffect, useState } from 'react';
import {
  fetchWorkspaceOverview,
  runHealthCheck,
} from '../services/forgeBridgeService';
import type {
  AppHealthStatus,
  BridgeConnectionState,
  WorkspaceOverview,
} from '../types';

export interface UseAppStatusResult {
  connectionState: BridgeConnectionState;
  overview: WorkspaceOverview | null;
  errorMessage?: string;
  isRefreshing: boolean;
  refreshHealthCheck: () => Promise<void>;
}

export function useAppStatus(): UseAppStatusResult {
  const [connectionState, setConnectionState] =
    useState<BridgeConnectionState>('loading');
  const [overview, setOverview] = useState<WorkspaceOverview | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadOverview = useCallback(async () => {
    setConnectionState('loading');
    const result = await fetchWorkspaceOverview();
    setConnectionState(result.connectionState);
    setOverview(result.overview);
    setErrorMessage(result.errorMessage);
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const refreshHealthCheck = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const latestHealth: AppHealthStatus = await runHealthCheck();
      setOverview((prev) =>
        prev ? { ...prev, health: latestHealth } : prev,
      );
      setConnectionState('connected');
      setErrorMessage(undefined);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to reach Forge backend resolver.',
      );
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  return {
    connectionState,
    overview,
    errorMessage,
    isRefreshing,
    refreshHealthCheck,
  };
}
