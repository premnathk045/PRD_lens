import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ConfluencePageError,
  PrdExecutionGraph,
} from '../types';
import { fetchPrdExecutionGraph } from '../services/forgeBridgeService';

export interface UsePrdExecutionGraphOptions {
  pageId: string | null;
  isActive: boolean;
  refreshSignature: string;
}

export interface UsePrdExecutionGraphResult {
  graph: PrdExecutionGraph | null;
  isLoading: boolean;
  isRefreshing: boolean;
  error: ConfluencePageError | null;
  lastRefreshedAt: string | null;
  refreshGraph: () => Promise<boolean>;
  dismissError: () => void;
}

/**
 * Loads the persisted PRD Execution Map graph lazily when the section is first opened,
 * preserves the last successful graph on partial/failed refreshes, and performs a single
 * debounced refresh when upstream workflow state changes while the map is viewed.
 */
export function usePrdExecutionGraph(
  options: UsePrdExecutionGraphOptions,
): UsePrdExecutionGraphResult {
  const { pageId, isActive, refreshSignature } = options;

  const [graph, setGraph] = useState<PrdExecutionGraph | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<ConfluencePageError | null>(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);

  const hasLoadedRef = useRef(false);
  const loadedSignatureRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);
  const activePageIdRef = useRef<string | null>(pageId);

  useEffect(() => {
    if (activePageIdRef.current !== pageId) {
      activePageIdRef.current = pageId;
      hasLoadedRef.current = false;
      loadedSignatureRef.current = null;
      requestIdRef.current += 1;
      setGraph(null);
      setIsLoading(false);
      setIsRefreshing(false);
      setError(null);
      setLastRefreshedAt(null);
    }
  }, [pageId]);

  const executeFetch = useCallback(
    async (mode: 'initial' | 'refresh'): Promise<boolean> => {
      if (!pageId) {
        return false;
      }
      const reqId = ++requestIdRef.current;
      const targetSignature = refreshSignature;

      if (mode === 'initial' && !hasLoadedRef.current) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setError(null);

      const res = await fetchPrdExecutionGraph({ pageId });
      if (reqId !== requestIdRef.current) {
        return false;
      }

      if (res.ok) {
        hasLoadedRef.current = true;
        loadedSignatureRef.current = targetSignature;
        setGraph(res.graph);
        setLastRefreshedAt(res.graph.refreshedAt);
        setError(null);
        setIsLoading(false);
        setIsRefreshing(false);
        return true;
      }

      // Preserve any previously loaded graph so a failed refresh never blanks the canvas.
      setError(res.error);
      setIsLoading(false);
      setIsRefreshing(false);
      return false;
    },
    [pageId, refreshSignature],
  );

  // Lazy load on first open, or re-sync if upstream persisted data changed while away.
  useEffect(() => {
    if (!isActive || !pageId) {
      return;
    }

    if (!hasLoadedRef.current) {
      void executeFetch('initial');
      return;
    }

    if (loadedSignatureRef.current === refreshSignature) {
      return;
    }

    const timer = window.setTimeout(() => {
      void executeFetch('refresh');
    }, 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isActive, pageId, refreshSignature, executeFetch]);

  const refreshGraph = useCallback(async (): Promise<boolean> => {
    return executeFetch(hasLoadedRef.current ? 'refresh' : 'initial');
  }, [executeFetch]);

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  return {
    graph,
    isLoading,
    isRefreshing,
    error,
    lastRefreshedAt,
    refreshGraph,
    dismissError,
  };
}
