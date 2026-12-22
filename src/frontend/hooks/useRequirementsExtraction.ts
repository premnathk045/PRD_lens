import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchAnalysisStatus,
  fetchSavedAnalysis,
  triggerPrdAnalysis,
} from '../services/forgeBridgeService';
import type {
  AnalysisJobStatus,
  ConfluencePageData,
  ExtractionError,
  SavedAnalysisResult,
  StoredPrdAnalysis,
} from '../types';

const POLL_INTERVAL_MS = 2_000;
const MAX_TRANSIENT_POLL_ERRORS = 4;
const MAX_POLL_BACKOFF_MS = 8_000;

export type ExtractionUiJobStatus =
  | 'idle'
  | 'submitting'
  | 'pending'
  | 'running';

export interface UseRequirementsExtractionOptions {
  page: ConfluencePageData | null;
  isGlobalMode?: boolean;
  targetPageId?: string | null;
  onPageSynced: (page: ConfluencePageData) => void;
  disableAutoFetch?: boolean;
  preloaded?: SavedAnalysisResult | null;
}

export interface AnalyseTriggerOptions {
  forceReanalyse?: boolean;
  isRetry?: boolean;
}

export interface UseRequirementsExtractionResult {
  analysis: StoredPrdAnalysis | null;
  isLoadingSaved: boolean;
  isAnalysing: boolean;
  isRetrying: boolean;
  isPollDegraded: boolean;
  jobStatus: ExtractionUiJobStatus;
  jobStartedAt: string | null;
  error: ExtractionError | null;
  reusedCached: boolean;
  analyse: (options?: AnalyseTriggerOptions) => Promise<void>;
  dismissError: () => void;
}

function mapActiveJobStatus(
  status: AnalysisJobStatus | undefined,
): ExtractionUiJobStatus {
  if (status === 'pending') {
    return 'pending';
  }
  if (status === 'running') {
    return 'running';
  }
  return 'idle';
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
  const [isRetrying, setIsRetrying] = useState(false);
  const [isPollDegraded, setIsPollDegraded] = useState(false);
  const [jobStatus, setJobStatus] = useState<ExtractionUiJobStatus>('idle');
  const [jobStartedAt, setJobStartedAt] = useState<string | null>(null);
  const [activeJobRunId, setActiveJobRunId] = useState<string | null>(null);
  const [error, setError] = useState<ExtractionError | null>(null);
  const [reusedCached, setReusedCached] = useState(false);

  const inFlightRef = useRef(false);
  const consecutivePollErrorsRef = useRef(0);
  const activeTargetRef = useRef<string | null>(effectivePageId);
  activeTargetRef.current = effectivePageId;

  // Immediately reset state whenever selected PRD changes in Global Page mode.
  useEffect(() => {
    if (!isGlobalMode) {
      return;
    }
    inFlightRef.current = false;
    consecutivePollErrorsRef.current = 0;
    setAnalysis(null);
    setError(null);
    setActiveJobRunId(null);
    setIsAnalysing(false);
    setIsRetrying(false);
    setIsPollDegraded(false);
    setJobStatus('idle');
    setJobStartedAt(null);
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
        setJobStatus(mapActiveJobStatus(preloaded.activeJob.status));
        setJobStartedAt(preloaded.activeJob.startedAt);
        setIsAnalysing(true);
        setIsPollDegraded(false);
      } else {
        setActiveJobRunId(null);
        setJobStatus('idle');
        setJobStartedAt(null);
        setIsAnalysing(false);
        setIsRetrying(false);
        setIsPollDegraded(false);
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
          setJobStatus(mapActiveJobStatus(result.activeJob.status));
          setJobStartedAt(result.activeJob.startedAt);
          setIsAnalysing(true);
          setIsPollDegraded(false);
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
    consecutivePollErrorsRef.current = 0;

    function finishPolling() {
      setIsAnalysing(false);
      setIsRetrying(false);
      setIsPollDegraded(false);
      setJobStatus('idle');
      setJobStartedAt(null);
      setActiveJobRunId(null);
      consecutivePollErrorsRef.current = 0;
    }

    function scheduleNext(delayMs: number) {
      timerId = setTimeout(() => {
        void pollStatus();
      }, delayMs);
    }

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

        // Retry transient poll/network hiccups without aborting the live job.
        consecutivePollErrorsRef.current += 1;
        const canRetryPoll =
          statusResult.error.retryable &&
          consecutivePollErrorsRef.current <= MAX_TRANSIENT_POLL_ERRORS;

        if (canRetryPoll) {
          setIsPollDegraded(true);
          const backoffMs = Math.min(
            MAX_POLL_BACKOFF_MS,
            POLL_INTERVAL_MS * consecutivePollErrorsRef.current,
          );
          scheduleNext(backoffMs);
          return;
        }

        setError(statusResult.error);
        finishPolling();
        return;
      }

      // Successful poll — clear any degraded indicator.
      if (consecutivePollErrorsRef.current > 0) {
        consecutivePollErrorsRef.current = 0;
        setIsPollDegraded(false);
      }

      const job = statusResult.job;
      if (!job || job.jobRunId !== activeJobRunId) {
        if (statusResult.savedAnalysis) {
          setAnalysis(statusResult.savedAnalysis);
        }
        finishPolling();
        return;
      }

      if (job.status === 'pending' || job.status === 'running') {
        setJobStatus(job.status);
        setJobStartedAt(job.startedAt);
        scheduleNext(POLL_INTERVAL_MS);
        return;
      }

      if (job.status === 'completed') {
        if (statusResult.savedAnalysis) {
          setAnalysis(statusResult.savedAnalysis);
        }
        setReusedCached(false);
        setError(null);
        finishPolling();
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
        finishPolling();
        return;
      }

      scheduleNext(POLL_INTERVAL_MS);
    }

    scheduleNext(POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (timerId !== null) {
        clearTimeout(timerId);
      }
    };
  }, [activeJobRunId, isGlobalMode, targetPageId]);

  const analyse = useCallback(
    async (options?: AnalyseTriggerOptions) => {
      if (inFlightRef.current || isAnalysing) {
        return;
      }

      const requestedPageId = isGlobalMode ? targetPageId : page?.id ?? null;
      const isRetryRun = Boolean(options?.isRetry || error);

      inFlightRef.current = true;
      consecutivePollErrorsRef.current = 0;
      setIsAnalysing(true);
      setIsRetrying(isRetryRun);
      setIsPollDegraded(false);
      setJobStatus('submitting');
      setJobStartedAt(new Date().toISOString());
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
            setJobStatus('idle');
            setJobStartedAt(null);
            setIsAnalysing(false);
            setIsRetrying(false);
            return;
          }

          if (result.savedAnalysis) {
            setAnalysis(result.savedAnalysis);
          }
          setJobStatus(mapActiveJobStatus(result.job.status));
          setJobStartedAt(result.job.startedAt);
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
        setJobStatus('idle');
        setJobStartedAt(null);
        setIsAnalysing(false);
        setIsRetrying(false);
      } finally {
        inFlightRef.current = false;
      }
    },
    [
      error,
      isAnalysing,
      isGlobalMode,
      onPageSynced,
      page?.id,
      page?.version.number,
      targetPageId,
    ],
  );

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  return {
    analysis,
    isLoadingSaved,
    isAnalysing,
    isRetrying,
    isPollDegraded,
    jobStatus,
    jobStartedAt,
    error,
    reusedCached,
    analyse,
    dismissError,
  };
}
