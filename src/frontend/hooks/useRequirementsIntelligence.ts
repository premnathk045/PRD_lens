import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchIntelligenceStatus,
  fetchIntelligenceVersion,
  fetchSavedIntelligence,
  triggerIntelligenceAnalysis,
  updateIntelligenceFindingStatus,
} from '../services/forgeBridgeService';
import type {
  ConfluencePageData,
  FindingStatus,
  IntelligenceError,
  IntelligenceHistoryEntry,
  SavedIntelligenceResult,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../types';

const POLL_INTERVAL_MS = 2_000;

export interface UseRequirementsIntelligenceOptions {
  page: ConfluencePageData | null;
  extractionAnalysis: StoredPrdAnalysis | null;
  isGlobalMode?: boolean;
  targetPageId?: string | null;
  onPageSynced: (page: ConfluencePageData) => void;
  disableAutoFetch?: boolean;
  preloaded?: SavedIntelligenceResult | null;
}

export interface UseRequirementsIntelligenceResult {
  intelligence: StoredRequirementsIntelligence | null;
  latestIntelligence: StoredRequirementsIntelligence | null;
  history: IntelligenceHistoryEntry[];
  currentExtractionId: string | null;
  extractionPageVersion: number | null;
  isLoadingSaved: boolean;
  isAnalysing: boolean;
  updatingFindingId: string | null;
  viewingHistoricalVersion: boolean;
  error: IntelligenceError | null;
  reusedCached: boolean;
  analyse: (options?: { forceReanalyse?: boolean }) => Promise<void>;
  updateFindingStatus: (params: {
    analysisId: string;
    findingId: string;
    status: FindingStatus;
    note?: string;
  }) => Promise<boolean>;
  viewVersion: (analysisId: string | null) => Promise<void>;
  reloadSaved: () => Promise<void>;
  dismissError: () => void;
}

export function useRequirementsIntelligence({
  page,
  extractionAnalysis,
  isGlobalMode = false,
  targetPageId = null,
  onPageSynced,
  disableAutoFetch = false,
  preloaded,
}: UseRequirementsIntelligenceOptions): UseRequirementsIntelligenceResult {
  const [latestIntelligence, setLatestIntelligence] =
    useState<StoredRequirementsIntelligence | null>(null);
  const [inspectedIntelligence, setInspectedIntelligence] =
    useState<StoredRequirementsIntelligence | null>(null);
  const [history, setHistory] = useState<IntelligenceHistoryEntry[]>([]);
  const [currentExtractionId, setCurrentExtractionId] = useState<string | null>(
    null,
  );
  const [extractionPageVersion, setExtractionPageVersion] = useState<
    number | null
  >(null);
  const [isLoadingSaved, setIsLoadingSaved] = useState(
    !isGlobalMode || Boolean(targetPageId),
  );
  const [isAnalysing, setIsAnalysing] = useState(false);
  const [activeJobRunId, setActiveJobRunId] = useState<string | null>(null);
  const [updatingFindingId, setUpdatingFindingId] = useState<string | null>(
    null,
  );
  const [error, setError] = useState<IntelligenceError | null>(null);
  const [reusedCached, setReusedCached] = useState(false);

  const inFlightRef = useRef(false);
  const activeTargetRef = useRef<string | null>(
    isGlobalMode ? targetPageId : page?.id ?? null,
  );
  activeTargetRef.current = isGlobalMode ? targetPageId : page?.id ?? null;

  useEffect(() => {
    if (!isGlobalMode) {
      return;
    }
    inFlightRef.current = false;
    setLatestIntelligence(null);
    setInspectedIntelligence(null);
    setHistory([]);
    setCurrentExtractionId(null);
    setExtractionPageVersion(null);
    setError(null);
    setActiveJobRunId(null);
    setIsAnalysing(false);
    setReusedCached(false);
  }, [isGlobalMode, targetPageId]);

  const reloadSaved = useCallback(async () => {
    if (isGlobalMode && (!targetPageId || page?.id !== targetPageId)) {
      setIsLoadingSaved(false);
      return;
    }

    const requestedPageId = isGlobalMode ? targetPageId : null;
    setIsLoadingSaved(true);
    const result = await fetchSavedIntelligence(
      isGlobalMode && requestedPageId ? { pageId: requestedPageId } : undefined,
    );

    if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
      return;
    }

    if (result.ok) {
      setLatestIntelligence(result.intelligence);
      setHistory(result.history);
      setCurrentExtractionId(result.currentExtractionId);
      setExtractionPageVersion(result.extractionPageVersion);
      setError(null);
      setReusedCached(Boolean(result.intelligence));
      if (result.activeJob) {
        setActiveJobRunId(result.activeJob.jobRunId);
        setIsAnalysing(true);
      }
    } else if (result.error.code !== 'MISSING_PAGE_CONTEXT') {
      setError(result.error);
    }
    setIsLoadingSaved(false);
  }, [isGlobalMode, page?.id, targetPageId]);

  useEffect(() => {
    if (!preloaded) {
      return;
    }
    if (preloaded.ok) {
      setLatestIntelligence(preloaded.intelligence);
      setHistory(preloaded.history);
      setCurrentExtractionId(preloaded.currentExtractionId);
      setExtractionPageVersion(preloaded.extractionPageVersion);
      setError(null);
      setReusedCached(Boolean(preloaded.intelligence));
      if (preloaded.activeJob) {
        setActiveJobRunId(preloaded.activeJob.jobRunId);
        setIsAnalysing(true);
      }
    } else if (preloaded.error.code !== 'MISSING_PAGE_CONTEXT') {
      setError(preloaded.error);
    }
    setIsLoadingSaved(false);
  }, [preloaded]);

  useEffect(() => {
    if (disableAutoFetch) {
      return;
    }
    void reloadSaved();
  }, [
    disableAutoFetch,
    reloadSaved,
    extractionAnalysis?.analyzedAt,
    extractionAnalysis?.pageVersion,
  ]);

  useEffect(() => {
    if (!activeJobRunId) {
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const requestedPageId = isGlobalMode ? targetPageId : null;

    async function pollStatus() {
      const statusResult = await fetchIntelligenceStatus(
        isGlobalMode && requestedPageId
          ? { pageId: requestedPageId }
          : undefined,
      );
      if (cancelled) {
        return;
      }

      if (!statusResult.ok) {
        if (statusResult.savedIntelligence) {
          setLatestIntelligence(statusResult.savedIntelligence);
        }
        if (statusResult.history.length > 0) {
          setHistory(statusResult.history);
        }
        setError(statusResult.error);
        setIsAnalysing(false);
        setActiveJobRunId(null);
        return;
      }

      const job = statusResult.job;
      if (!job || job.jobRunId !== activeJobRunId) {
        if (statusResult.savedIntelligence) {
          setLatestIntelligence(statusResult.savedIntelligence);
        }
        if (statusResult.history.length > 0) {
          setHistory(statusResult.history);
        }
        setIsAnalysing(false);
        setActiveJobRunId(null);
        return;
      }

      if (job.status === 'completed') {
        if (statusResult.savedIntelligence) {
          setLatestIntelligence(statusResult.savedIntelligence);
          setInspectedIntelligence(null);
        }
        setHistory(statusResult.history);
        setReusedCached(false);
        setError(null);
        setIsAnalysing(false);
        setActiveJobRunId(null);
        return;
      }

      if (job.status === 'failed') {
        if (statusResult.savedIntelligence) {
          setLatestIntelligence(statusResult.savedIntelligence);
        }
        if (statusResult.history.length > 0) {
          setHistory(statusResult.history);
        }
        setError(
          job.error ?? {
            code: 'UNKNOWN_ERROR',
            message:
              'Background requirements intelligence failed. Any previously saved analysis remains preserved.',
            retryable: true,
          },
        );
        setIsAnalysing(false);
        setActiveJobRunId(null);
        return;
      }

      timerId = setTimeout(() => {
        void pollStatus();
      }, POLL_INTERVAL_MS);
    }

    timerId = setTimeout(() => {
      void pollStatus();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (timerId !== null) {
        clearTimeout(timerId);
      }
    };
  }, [activeJobRunId, isGlobalMode, targetPageId]);

  const analyse = useCallback(
    async (options?: { forceReanalyse?: boolean }) => {
      if (inFlightRef.current || isAnalysing) {
        return;
      }

      const requestedPageId = isGlobalMode ? targetPageId : page?.id ?? null;
      inFlightRef.current = true;
      setIsAnalysing(true);
      setError(null);

      try {
        const result = await triggerIntelligenceAnalysis({
          ...(isGlobalMode && requestedPageId
            ? { pageId: requestedPageId }
            : {}),
          forceReanalyse: options?.forceReanalyse ?? false,
          ...(typeof page?.version.number === 'number'
            ? { expectedPageVersion: page.version.number }
            : {}),
          ...(currentExtractionId
            ? { expectedExtractionId: currentExtractionId }
            : {}),
        });

        if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
          return;
        }

        if (result.ok) {
          onPageSynced(result.page);
          setHistory(result.history);

          if (result.status === 'completed') {
            setLatestIntelligence(result.intelligence);
            setInspectedIntelligence(null);
            setReusedCached(result.reusedCached);
            setError(null);
            setActiveJobRunId(null);
            setIsAnalysing(false);
            return;
          }

          if (result.savedIntelligence) {
            setLatestIntelligence(result.savedIntelligence);
          }
          setActiveJobRunId(result.job.jobRunId);
          return;
        }

        if (result.savedIntelligence) {
          setLatestIntelligence(result.savedIntelligence);
        }
        if (result.history.length > 0) {
          setHistory(result.history);
        }
        if (result.page) {
          onPageSynced(result.page);
        }
        setError(result.error);
        setActiveJobRunId(null);
        setIsAnalysing(false);
      } finally {
        inFlightRef.current = false;
      }
    },
    [
      currentExtractionId,
      isAnalysing,
      isGlobalMode,
      onPageSynced,
      page?.id,
      page?.version.number,
      targetPageId,
    ],
  );

  const updateFindingStatus = useCallback(
    async (params: {
      analysisId: string;
      findingId: string;
      status: FindingStatus;
      note?: string;
    }): Promise<boolean> => {
      const requestedPageId = isGlobalMode ? targetPageId : null;
      setUpdatingFindingId(params.findingId);
      setError(null);

      try {
        const result = await updateIntelligenceFindingStatus({
          ...params,
          ...(isGlobalMode && requestedPageId
            ? { pageId: requestedPageId }
            : {}),
        });
        if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
          return false;
        }
        if (result.ok) {
          setHistory(result.history);
          if (
            !latestIntelligence ||
            latestIntelligence.analysisId === result.intelligence.analysisId
          ) {
            setLatestIntelligence(result.intelligence);
          }
          if (
            inspectedIntelligence &&
            inspectedIntelligence.analysisId === result.intelligence.analysisId
          ) {
            setInspectedIntelligence(result.intelligence);
          }
          return true;
        }

        setError(result.error);
        return false;
      } finally {
        setUpdatingFindingId(null);
      }
    },
    [inspectedIntelligence, isGlobalMode, latestIntelligence, targetPageId],
  );

  const viewVersion = useCallback(
    async (analysisId: string | null) => {
      if (!analysisId || analysisId === latestIntelligence?.analysisId) {
        setInspectedIntelligence(null);
        return;
      }

      const requestedPageId = isGlobalMode ? targetPageId : null;
      setError(null);
      const result = await fetchIntelligenceVersion({
        analysisId,
        ...(isGlobalMode && requestedPageId ? { pageId: requestedPageId } : {}),
      });
      if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
        return;
      }
      if (result.ok && result.intelligence) {
        setInspectedIntelligence(result.intelligence);
      } else if (!result.ok) {
        setError(result.error);
      }
    },
    [isGlobalMode, latestIntelligence?.analysisId, targetPageId],
  );

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  const intelligence = inspectedIntelligence ?? latestIntelligence;
  const viewingHistoricalVersion = Boolean(
    inspectedIntelligence &&
      latestIntelligence &&
      inspectedIntelligence.analysisId !== latestIntelligence.analysisId,
  );

  return {
    intelligence,
    latestIntelligence,
    history,
    currentExtractionId,
    extractionPageVersion,
    isLoadingSaved,
    isAnalysing,
    updatingFindingId,
    viewingHistoricalVersion,
    error,
    reusedCached,
    analyse,
    updateFindingStatus,
    viewVersion,
    reloadSaved,
    dismissError,
  };
}
