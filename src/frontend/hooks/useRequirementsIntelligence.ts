import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchIntelligenceStatus,
  fetchIntelligenceVersion,
  fetchSavedIntelligence,
  triggerIntelligenceAnalysis,
  updateIntelligenceFindingStatus,
} from '../services/forgeBridgeService';
import type {
  AnalysisJobStatus,
  ConfluencePageData,
  FindingStatus,
  IntelligenceError,
  IntelligenceHistoryEntry,
  SavedIntelligenceResult,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../types';
import type {
  AnalyseTriggerOptions,
  ExtractionUiJobStatus,
} from './useRequirementsExtraction';

const POLL_INTERVAL_MS = 2_000;
const MAX_TRANSIENT_POLL_ERRORS = 4;
const MAX_POLL_BACKOFF_MS = 8_000;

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
  isRetrying: boolean;
  isPollDegraded: boolean;
  jobStatus: ExtractionUiJobStatus;
  jobStartedAt: string | null;
  updatingFindingId: string | null;
  viewingHistoricalVersion: boolean;
  error: IntelligenceError | null;
  reusedCached: boolean;
  analyse: (options?: AnalyseTriggerOptions) => Promise<void>;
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
  const [isRetrying, setIsRetrying] = useState(false);
  const [isPollDegraded, setIsPollDegraded] = useState(false);
  const [jobStatus, setJobStatus] = useState<ExtractionUiJobStatus>('idle');
  const [jobStartedAt, setJobStartedAt] = useState<string | null>(null);
  const [activeJobRunId, setActiveJobRunId] = useState<string | null>(null);
  const [updatingFindingId, setUpdatingFindingId] = useState<string | null>(
    null,
  );
  const [error, setError] = useState<IntelligenceError | null>(null);
  const [reusedCached, setReusedCached] = useState(false);

  const inFlightRef = useRef(false);
  const consecutivePollErrorsRef = useRef(0);
  const activeTargetRef = useRef<string | null>(
    isGlobalMode ? targetPageId : page?.id ?? null,
  );
  activeTargetRef.current = isGlobalMode ? targetPageId : page?.id ?? null;

  useEffect(() => {
    if (!isGlobalMode) {
      return;
    }
    inFlightRef.current = false;
    consecutivePollErrorsRef.current = 0;
    setLatestIntelligence(null);
    setInspectedIntelligence(null);
    setHistory([]);
    setCurrentExtractionId(null);
    setExtractionPageVersion(null);
    setError(null);
    setActiveJobRunId(null);
    setIsAnalysing(false);
    setIsRetrying(false);
    setIsPollDegraded(false);
    setJobStatus('idle');
    setJobStartedAt(null);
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
        setJobStatus(mapActiveJobStatus(result.activeJob.status));
        setJobStartedAt(result.activeJob.startedAt);
        setIsAnalysing(true);
        setIsPollDegraded(false);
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

      if (consecutivePollErrorsRef.current > 0) {
        consecutivePollErrorsRef.current = 0;
        setIsPollDegraded(false);
      }

      const job = statusResult.job;
      if (!job || job.jobRunId !== activeJobRunId) {
        if (statusResult.savedIntelligence) {
          setLatestIntelligence(statusResult.savedIntelligence);
        }
        if (statusResult.history.length > 0) {
          setHistory(statusResult.history);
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
        if (statusResult.savedIntelligence) {
          setLatestIntelligence(statusResult.savedIntelligence);
          setInspectedIntelligence(null);
        }
        setHistory(statusResult.history);
        setReusedCached(false);
        setError(null);
        finishPolling();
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
            setJobStatus('idle');
            setJobStartedAt(null);
            setIsAnalysing(false);
            setIsRetrying(false);
            return;
          }

          if (result.savedIntelligence) {
            setLatestIntelligence(result.savedIntelligence);
          }
          setJobStatus(mapActiveJobStatus(result.job.status));
          setJobStartedAt(result.job.startedAt);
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
        setJobStatus('idle');
        setJobStartedAt(null);
        setIsAnalysing(false);
        setIsRetrying(false);
      } finally {
        inFlightRef.current = false;
      }
    },
    [
      currentExtractionId,
      error,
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
    isRetrying,
    isPollDegraded,
    jobStatus,
    jobStartedAt,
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
