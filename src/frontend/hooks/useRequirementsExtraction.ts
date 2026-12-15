import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchAnalysisStatus,
  fetchSavedAnalysis,
  triggerPrdAnalysis,
} from '../services/forgeBridgeService';
import type {
  ConfluencePageData,
  ExtractionError,
  SavedAnalysisResult,
  StoredPrdAnalysis,
} from '../types';

const POLL_INTERVAL_MS = 2_000;

export interface UseRequirementsExtractionOptions {
  page: ConfluencePageData | null;
  isGlobalMode?: boolean;
  targetPageId?: string | null;
  onPageSynced: (page: ConfluencePageData) => void;
  disableAutoFetch?: boolean;
  preloaded?: SavedAnalysisResult | null;
}

export interface UseRequirementsExtractionResult {
  analysis: StoredPrdAnalysis | null;
  isLoadingSaved: boolean;
  isAnalysing: boolean;
  error: ExtractionError | null;
  reusedCached: boolean;
  analyse: (options?: { forceReanalyse?: boolean }) => Promise<void>;
  dismissError: () => void;
}

export function useRequirementsExtraction({
  page,
  isGlobalMode = false,
  targetPageId = null,
  onPageSynced,
  disableAutoFetch = false,
  preloaded,
}: UseRequirementsExtractionOptions): UseRequirementsExtractionResult {
  const effectivePageId = isGlobalMode ? targetPageId : page?.id ?? null;

  const [analysis, setAnalysis] = useState<StoredPrdAnalysis | null>(null);
  const [isLoadingSaved, setIsLoadingSaved] = useState(
    !isGlobalMode || Boolean(targetPageId),
  );
  const [isAnalysing, setIsAnalysing] = useState(false);
  const [activeJobRunId, setActiveJobRunId] = useState<string | null>(null);
  const [error, setError] = useState<ExtractionError | null>(null);
  const [reusedCached, setReusedCached] = useState(false);

  const inFlightRef = useRef(false);
  const activeTargetRef = useRef<string | null>(effectivePageId);
  activeTargetRef.current = effectivePageId;

  // Immediately reset state whenever selected PRD changes in Global Page mode.
  useEffect(() => {
    if (!isGlobalMode) {
      return;
    }
    inFlightRef.current = false;
    setAnalysis(null);
    setError(null);
    setActiveJobRunId(null);
    setIsAnalysing(false);
    setReusedCached(false);
  }, [isGlobalMode, targetPageId]);

  useEffect(() => {
    if (!preloaded) {
      return;
    }
    if (preloaded.ok) {
      setAnalysis(preloaded.analysis);
      setError(null);
      setReusedCached(Boolean(preloaded.analysis));
      if (preloaded.activeJob) {
        setActiveJobRunId(preloaded.activeJob.jobRunId);
        setIsAnalysing(true);
      }
    } else {
      setError(preloaded.error);
    }
    setIsLoadingSaved(false);
  }, [preloaded]);

  useEffect(() => {
    if (disableAutoFetch) {
      return;
    }
    if (isGlobalMode && (!targetPageId || page?.id !== targetPageId)) {
      setIsLoadingSaved(false);
      return;
    }

    let cancelled = false;
    const requestedPageId = targetPageId;

    async function loadSaved() {
      setIsLoadingSaved(true);
      const result = await fetchSavedAnalysis(
        isGlobalMode && requestedPageId
          ? { pageId: requestedPageId }
          : undefined,
      );
      if (cancelled) {
        return;
      }

      if (result.ok) {
        setAnalysis(result.analysis);
        setError(null);
        setReusedCached(Boolean(result.analysis));
        if (result.activeJob) {
          setActiveJobRunId(result.activeJob.jobRunId);
          setIsAnalysing(true);
        }
      } else {
        setError(result.error);
      }
      setIsLoadingSaved(false);
    }

    void loadSaved();

    return () => {
      cancelled = true;
    };
  }, [disableAutoFetch, isGlobalMode, page?.id, targetPageId]);

  useEffect(() => {
    if (!activeJobRunId) {
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const requestedPageId = isGlobalMode ? targetPageId : null;

    async function pollStatus() {
      const statusResult = await fetchAnalysisStatus(
        isGlobalMode && requestedPageId
          ? { pageId: requestedPageId }
          : undefined,
      );
      if (cancelled) {
        return;
      }

      if (!statusResult.ok) {
        if (statusResult.savedAnalysis) {
          setAnalysis(statusResult.savedAnalysis);
        }
        setError(statusResult.error);
        setIsAnalysing(false);
        setActiveJobRunId(null);
        return;
      }

      const job = statusResult.job;
      if (!job || job.jobRunId !== activeJobRunId) {
        if (statusResult.savedAnalysis) {
          setAnalysis(statusResult.savedAnalysis);
        }
        setIsAnalysing(false);
        setActiveJobRunId(null);
        return;
      }

      if (job.status === 'completed') {
        if (statusResult.savedAnalysis) {
          setAnalysis(statusResult.savedAnalysis);
        }
        setReusedCached(false);
        setError(null);
        setIsAnalysing(false);
        setActiveJobRunId(null);
        return;
      }

      if (job.status === 'failed') {
        if (statusResult.savedAnalysis) {
          setAnalysis(statusResult.savedAnalysis);
        }
        setError(
          job.error ?? {
            code: 'UNKNOWN_ERROR',
            message:
              'Background PRD analysis failed. Any previously saved analysis remains preserved.',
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
        const result = await triggerPrdAnalysis({
          ...(isGlobalMode && requestedPageId
            ? { pageId: requestedPageId }
            : {}),
          forceReanalyse: options?.forceReanalyse ?? false,
          ...(typeof page?.version.number === 'number'
            ? { expectedPageVersion: page.version.number }
            : {}),
        });

        if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
          return;
        }

        if (result.ok) {
          onPageSynced(result.page);

          if (result.status === 'completed') {
            setAnalysis(result.analysis);
            setReusedCached(result.reusedCached);
            setError(null);
            setActiveJobRunId(null);
            setIsAnalysing(false);
            return;
          }

          if (result.savedAnalysis) {
            setAnalysis(result.savedAnalysis);
          }
          setActiveJobRunId(result.job.jobRunId);
          return;
        }

        if (result.savedAnalysis) {
          setAnalysis(result.savedAnalysis);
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
    [isAnalysing, isGlobalMode, onPageSynced, page?.id, page?.version.number, targetPageId],
  );

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  return {
    analysis,
    isLoadingSaved,
    isAnalysing,
    error,
    reusedCached,
    analyse,
    dismissError,
  };
}
