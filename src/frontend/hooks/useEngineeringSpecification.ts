import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  decideEngineeringRecommendation,
  editEngineeringSpecItem,
  fetchEngineeringSpecStatus,
  fetchEngineeringSpecVersion,
  fetchSavedEngineeringSpec,
  triggerGenerateEngineeringSpec,
  updateEngineeringSpecReview,
  upsertEngineeringClarification,
} from '../services/forgeBridgeService';
import type {
  AnalysisJobStatus,
  ConfluencePageData,
  DecideEngineeringRecommendationRequest,
  EditEngineeringSpecItemRequest,
  EngineeringSpecError,
  EngineeringSpecHistoryEntry,
  SavedEngineeringSpecResult,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
  UpdateEngineeringSpecReviewRequest,
  UpsertEngineeringClarificationRequest,
} from '../types';
import type { ExtractionUiJobStatus } from './useRequirementsExtraction';

const POLL_INTERVAL_MS = 2_000;
const MAX_TRANSIENT_POLL_ERRORS = 4;
const MAX_POLL_BACKOFF_MS = 8_000;

export interface GenerateSpecTriggerOptions {
  forceRegenerate?: boolean;
  acknowledgeUnresolvedRisks?: boolean;
  isRetry?: boolean;
}

export interface UseEngineeringSpecificationOptions {
  page: ConfluencePageData | null;
  extractionAnalysis: StoredPrdAnalysis | null;
  intelligenceAnalysis: StoredRequirementsIntelligence | null;
  isGlobalMode?: boolean;
  targetPageId?: string | null;
  onPageSynced: (page: ConfluencePageData) => void;
  disableAutoFetch?: boolean;
  preloaded?: SavedEngineeringSpecResult | null;
}

export interface UseEngineeringSpecificationResult {
  specification: StoredEngineeringSpecification | null;
  latestSpecification: StoredEngineeringSpecification | null;
  history: EngineeringSpecHistoryEntry[];
  currentExtractionId: string | null;
  extractionPageVersion: number | null;
  currentIntelligenceAnalysisId: string | null;
  intelligencePageVersion: number | null;
  intelligenceExtractionId: string | null;
  unresolvedHighSeverityCount: number;
  isLoadingSaved: boolean;
  isGenerating: boolean;
  isRetrying: boolean;
  isPollDegraded: boolean;
  jobStatus: ExtractionUiJobStatus;
  jobStartedAt: string | null;
  isSavingMutation: boolean;
  viewingHistoricalVersion: boolean;
  error: EngineeringSpecError | null;
  reusedCached: boolean;
  generate: (options?: GenerateSpecTriggerOptions) => Promise<void>;
  editItem: (request: EditEngineeringSpecItemRequest) => Promise<boolean>;
  decideRecommendation: (
    request: DecideEngineeringRecommendationRequest,
  ) => Promise<boolean>;
  upsertClarification: (
    request: UpsertEngineeringClarificationRequest,
  ) => Promise<boolean>;
  updateReviewStatus: (
    request: UpdateEngineeringSpecReviewRequest,
  ) => Promise<boolean>;
  viewVersion: (specificationId: string | null) => Promise<void>;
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

export function useEngineeringSpecification({
  page,
  extractionAnalysis,
  intelligenceAnalysis,
  isGlobalMode = false,
  targetPageId = null,
  onPageSynced,
  disableAutoFetch = false,
  preloaded,
}: UseEngineeringSpecificationOptions): UseEngineeringSpecificationResult {
  const [latestSpecification, setLatestSpecification] =
    useState<StoredEngineeringSpecification | null>(null);
  const [inspectedSpecification, setInspectedSpecification] =
    useState<StoredEngineeringSpecification | null>(null);
  const [history, setHistory] = useState<EngineeringSpecHistoryEntry[]>([]);
  const [currentExtractionId, setCurrentExtractionId] = useState<string | null>(
    null,
  );
  const [extractionPageVersion, setExtractionPageVersion] = useState<
    number | null
  >(null);
  const [currentIntelligenceAnalysisId, setCurrentIntelligenceAnalysisId] =
    useState<string | null>(null);
  const [intelligencePageVersion, setIntelligencePageVersion] = useState<
    number | null
  >(null);
  const [intelligenceExtractionId, setIntelligenceExtractionId] = useState<
    string | null
  >(null);
  const [unresolvedHighSeverityCount, setUnresolvedHighSeverityCount] =
    useState(0);
  const [isLoadingSaved, setIsLoadingSaved] = useState(
    !isGlobalMode || Boolean(targetPageId),
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isPollDegraded, setIsPollDegraded] = useState(false);
  const [jobStatus, setJobStatus] = useState<ExtractionUiJobStatus>('idle');
  const [jobStartedAt, setJobStartedAt] = useState<string | null>(null);
  const [activeJobRunId, setActiveJobRunId] = useState<string | null>(null);
  const [isSavingMutation, setIsSavingMutation] = useState(false);
  const [error, setError] = useState<EngineeringSpecError | null>(null);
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
    setLatestSpecification(null);
    setInspectedSpecification(null);
    setHistory([]);
    setCurrentExtractionId(null);
    setExtractionPageVersion(null);
    setCurrentIntelligenceAnalysisId(null);
    setIntelligencePageVersion(null);
    setIntelligenceExtractionId(null);
    setUnresolvedHighSeverityCount(0);
    setError(null);
    setActiveJobRunId(null);
    setIsGenerating(false);
    setIsRetrying(false);
    setIsPollDegraded(false);
    setJobStatus('idle');
    setJobStartedAt(null);
    setReusedCached(false);
  }, [isGlobalMode, targetPageId]);

  const findingDecisionSignature = useMemo(
    () =>
      intelligenceAnalysis?.findings
        .map((f) => `${f.id}:${f.status}`)
        .join('|') ?? '',
    [intelligenceAnalysis],
  );

  const reloadSaved = useCallback(async () => {
    if (isGlobalMode && (!targetPageId || page?.id !== targetPageId)) {
      setIsLoadingSaved(false);
      return;
    }

    const requestedPageId = isGlobalMode ? targetPageId : null;
    setIsLoadingSaved(true);
    const result = await fetchSavedEngineeringSpec(
      isGlobalMode && requestedPageId ? { pageId: requestedPageId } : undefined,
    );

    if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
      return;
    }

    if (result.ok) {
      setLatestSpecification(result.specification);
      setHistory(result.history);
      setCurrentExtractionId(result.currentExtractionId);
      setExtractionPageVersion(result.extractionPageVersion);
      setCurrentIntelligenceAnalysisId(result.currentIntelligenceAnalysisId);
      setIntelligencePageVersion(result.intelligencePageVersion);
      setIntelligenceExtractionId(result.intelligenceExtractionId);
      setUnresolvedHighSeverityCount(result.unresolvedHighSeverityCount);
      setError(null);
      setReusedCached(Boolean(result.specification));
      if (result.activeJob) {
        setActiveJobRunId(result.activeJob.jobRunId);
        setJobStatus(mapActiveJobStatus(result.activeJob.status));
        setJobStartedAt(result.activeJob.startedAt);
        setIsGenerating(true);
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
      setLatestSpecification(preloaded.specification);
      setHistory(preloaded.history);
      setCurrentExtractionId(preloaded.currentExtractionId);
      setExtractionPageVersion(preloaded.extractionPageVersion);
      setCurrentIntelligenceAnalysisId(preloaded.currentIntelligenceAnalysisId);
      setIntelligencePageVersion(preloaded.intelligencePageVersion);
      setIntelligenceExtractionId(preloaded.intelligenceExtractionId);
      setUnresolvedHighSeverityCount(preloaded.unresolvedHighSeverityCount);
      setError(null);
      setReusedCached(Boolean(preloaded.specification));
      if (preloaded.activeJob) {
        setActiveJobRunId(preloaded.activeJob.jobRunId);
        setJobStatus(mapActiveJobStatus(preloaded.activeJob.status));
        setJobStartedAt(preloaded.activeJob.startedAt);
        setIsGenerating(true);
        setIsPollDegraded(false);
      } else {
        setActiveJobRunId(null);
        setJobStatus('idle');
        setJobStartedAt(null);
        setIsGenerating(false);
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
    intelligenceAnalysis?.analysisId,
    findingDecisionSignature,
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
      setIsGenerating(false);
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
      const statusResult = await fetchEngineeringSpecStatus(
        isGlobalMode && requestedPageId
          ? { pageId: requestedPageId }
          : undefined,
      );
      if (cancelled) {
        return;
      }

      if (!statusResult.ok) {
        if (statusResult.savedSpecification) {
          setLatestSpecification(statusResult.savedSpecification);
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
        if (statusResult.savedSpecification) {
          setLatestSpecification(statusResult.savedSpecification);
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
        if (statusResult.savedSpecification) {
          setLatestSpecification(statusResult.savedSpecification);
          setInspectedSpecification(null);
        }
        setHistory(statusResult.history);
        setReusedCached(false);
        setError(null);
        finishPolling();
        return;
      }

      if (job.status === 'failed') {
        if (statusResult.savedSpecification) {
          setLatestSpecification(statusResult.savedSpecification);
        }
        if (statusResult.history.length > 0) {
          setHistory(statusResult.history);
        }
        setError(
          job.error ?? {
            code: 'UNKNOWN_ERROR',
            message:
              'Background Engineering Specification generation failed. Any previously saved specification remains preserved.',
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

  const generate = useCallback(
    async (options?: GenerateSpecTriggerOptions) => {
      if (inFlightRef.current || isGenerating) {
        return;
      }

      const requestedPageId = isGlobalMode ? targetPageId : page?.id ?? null;
      const isRetryRun = Boolean(options?.isRetry || error);

      inFlightRef.current = true;
      consecutivePollErrorsRef.current = 0;
      setIsGenerating(true);
      setIsRetrying(isRetryRun);
      setIsPollDegraded(false);
      setJobStatus('submitting');
      setJobStartedAt(new Date().toISOString());
      setError(null);

      try {
        const result = await triggerGenerateEngineeringSpec({
          ...(isGlobalMode && requestedPageId
            ? { pageId: requestedPageId }
            : {}),
          forceRegenerate: options?.forceRegenerate ?? false,
          acknowledgeUnresolvedRisks:
            options?.acknowledgeUnresolvedRisks ?? false,
          ...(typeof page?.version.number === 'number'
            ? { expectedPageVersion: page.version.number }
            : {}),
          ...(currentExtractionId
            ? { expectedExtractionId: currentExtractionId }
            : {}),
          ...(currentIntelligenceAnalysisId
            ? { expectedIntelligenceAnalysisId: currentIntelligenceAnalysisId }
            : {}),
        });

        if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
          return;
        }

        if (result.ok) {
          onPageSynced(result.page);
          setHistory(result.history);

          if (result.status === 'completed') {
            setLatestSpecification(result.specification);
            setInspectedSpecification(null);
            setReusedCached(result.reusedCached);
            setError(null);
            setActiveJobRunId(null);
            setJobStatus('idle');
            setJobStartedAt(null);
            setIsGenerating(false);
            setIsRetrying(false);
            return;
          }

          if (result.savedSpecification) {
            setLatestSpecification(result.savedSpecification);
          }
          setJobStatus(mapActiveJobStatus(result.job.status));
          setJobStartedAt(result.job.startedAt);
          setActiveJobRunId(result.job.jobRunId);
          return;
        }

        if (result.savedSpecification) {
          setLatestSpecification(result.savedSpecification);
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
        setIsGenerating(false);
        setIsRetrying(false);
      } finally {
        inFlightRef.current = false;
      }
    },
    [
      currentExtractionId,
      currentIntelligenceAnalysisId,
      error,
      isGenerating,
      isGlobalMode,
      onPageSynced,
      page?.id,
      page?.version.number,
      targetPageId,
    ],
  );

  const applyMutationResult = useCallback(
    (result: {
      ok: true;
      specification: StoredEngineeringSpecification;
      history: EngineeringSpecHistoryEntry[];
    }) => {
      setHistory(result.history);
      if (
        !latestSpecification ||
        latestSpecification.specificationId ===
          result.specification.specificationId
      ) {
        setLatestSpecification(result.specification);
      }
      if (
        inspectedSpecification &&
        inspectedSpecification.specificationId ===
          result.specification.specificationId
      ) {
        setInspectedSpecification(result.specification);
      }
    },
    [inspectedSpecification, latestSpecification],
  );

  const withTargetPageId = useCallback(
    <T extends { pageId?: string }>(req: T): T => {
      if (isGlobalMode && targetPageId) {
        return { ...req, pageId: targetPageId };
      }
      return req;
    },
    [isGlobalMode, targetPageId],
  );

  const editItem = useCallback(
    async (request: EditEngineeringSpecItemRequest): Promise<boolean> => {
      const requestedPageId = isGlobalMode ? targetPageId : null;
      setIsSavingMutation(true);
      setError(null);
      try {
        const result = await editEngineeringSpecItem(withTargetPageId(request));
        if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
          return false;
        }
        if (result.ok) {
          applyMutationResult(result);
          return true;
        }
        setError(result.error);
        return false;
      } finally {
        setIsSavingMutation(false);
      }
    },
    [applyMutationResult, isGlobalMode, targetPageId, withTargetPageId],
  );

  const decideRecommendation = useCallback(
    async (
      request: DecideEngineeringRecommendationRequest,
    ): Promise<boolean> => {
      const requestedPageId = isGlobalMode ? targetPageId : null;
      setIsSavingMutation(true);
      setError(null);
      try {
        const result = await decideEngineeringRecommendation(
          withTargetPageId(request),
        );
        if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
          return false;
        }
        if (result.ok) {
          applyMutationResult(result);
          return true;
        }
        setError(result.error);
        return false;
      } finally {
        setIsSavingMutation(false);
      }
    },
    [applyMutationResult, isGlobalMode, targetPageId, withTargetPageId],
  );

  const upsertClarification = useCallback(
    async (
      request: UpsertEngineeringClarificationRequest,
    ): Promise<boolean> => {
      const requestedPageId = isGlobalMode ? targetPageId : null;
      setIsSavingMutation(true);
      setError(null);
      try {
        const result = await upsertEngineeringClarification(
          withTargetPageId(request),
        );
        if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
          return false;
        }
        if (result.ok) {
          applyMutationResult(result);
          return true;
        }
        setError(result.error);
        return false;
      } finally {
        setIsSavingMutation(false);
      }
    },
    [applyMutationResult, isGlobalMode, targetPageId, withTargetPageId],
  );

  const updateReviewStatus = useCallback(
    async (request: UpdateEngineeringSpecReviewRequest): Promise<boolean> => {
      const requestedPageId = isGlobalMode ? targetPageId : null;
      setIsSavingMutation(true);
      setError(null);
      try {
        const result = await updateEngineeringSpecReview(
          withTargetPageId(request),
        );
        if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
          return false;
        }
        if (result.ok) {
          applyMutationResult(result);
          return true;
        }
        setError(result.error);
        return false;
      } finally {
        setIsSavingMutation(false);
      }
    },
    [applyMutationResult, isGlobalMode, targetPageId, withTargetPageId],
  );

  const viewVersion = useCallback(
    async (specificationId: string | null) => {
      if (
        !specificationId ||
        specificationId === latestSpecification?.specificationId
      ) {
        setInspectedSpecification(null);
        return;
      }

      const requestedPageId = isGlobalMode ? targetPageId : null;
      setError(null);
      const result = await fetchEngineeringSpecVersion({
        specificationId,
        ...(isGlobalMode && requestedPageId ? { pageId: requestedPageId } : {}),
      });
      if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
        return;
      }
      if (result.ok && result.specification) {
        setInspectedSpecification(result.specification);
      } else if (!result.ok) {
        setError(result.error);
      }
    },
    [isGlobalMode, latestSpecification?.specificationId, targetPageId],
  );

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  const specification = inspectedSpecification ?? latestSpecification;
  const viewingHistoricalVersion = Boolean(
    inspectedSpecification &&
      latestSpecification &&
      inspectedSpecification.specificationId !==
        latestSpecification.specificationId,
  );

  return {
    specification,
    latestSpecification,
    history,
    currentExtractionId,
    extractionPageVersion,
    currentIntelligenceAnalysisId,
    intelligencePageVersion,
    intelligenceExtractionId,
    unresolvedHighSeverityCount,
    isLoadingSaved,
    isGenerating,
    isRetrying,
    isPollDegraded,
    jobStatus,
    jobStartedAt,
    isSavingMutation,
    viewingHistoricalVersion,
    error,
    reusedCached,
    generate,
    editItem,
    decideRecommendation,
    upsertClarification,
    updateReviewStatus,
    viewVersion,
    reloadSaved,
    dismissError,
  };
}
