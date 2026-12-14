import { useCallback, useEffect, useState } from 'react';
import {
  fetchForgeViewContext,
  fetchLauncherSummary,
} from '../services/forgeBridgeService';
import type {
  ConfluencePageContext,
  ConfluencePageError,
  PrdWorkflowStatusSummary,
} from '../types';

export interface UseLauncherSummaryResult {
  isLoading: boolean;
  isRefreshing: boolean;
  summary: PrdWorkflowStatusSummary | null;
  viewContext: ConfluencePageContext | null;
  error: ConfluencePageError | null;
  refreshSummary: () => Promise<void>;
}

export function useLauncherSummary(): UseLauncherSummaryResult {
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [summary, setSummary] = useState<PrdWorkflowStatusSummary | null>(null);
  const [viewContext, setViewContext] = useState<ConfluencePageContext | null>(
    null,
  );
  const [error, setError] = useState<ConfluencePageError | null>(null);

  const loadSummary = useCallback(async (isInitial: boolean) => {
    if (isInitial) {
      setIsLoading(true);
    } else {
      setIsRefreshing(true);
    }

    const [bridgeCtx, summaryRes] = await Promise.all([
      fetchForgeViewContext(),
      fetchLauncherSummary(),
    ]);

    if (bridgeCtx) {
      setViewContext(bridgeCtx);
    }

    if (summaryRes.ok) {
      setSummary(summaryRes.summary);
      if (summaryRes.summary.context) {
        setViewContext(summaryRes.summary.context);
      }
      setError(null);
    } else {
      setSummary(null);
      if (summaryRes.context) {
        setViewContext(summaryRes.context);
      }
      setError(summaryRes.error);
    }

    setIsLoading(false);
    setIsRefreshing(false);
  }, []);

  useEffect(() => {
    void loadSummary(true);
  }, [loadSummary]);

  const refreshSummary = useCallback(async () => {
    await loadSummary(false);
  }, [loadSummary]);

  return {
    isLoading,
    isRefreshing,
    summary,
    viewContext,
    error,
    refreshSummary,
  };
}
