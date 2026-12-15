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

const POLL_INTERVAL_MS = 2_000;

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
  isSavingMutation: boolean;
  viewingHistoricalVersion: boolean;
  error: EngineeringSpecError | null;
  reusedCached: boolean;
  generate: (options?: {
    forceRegenerate?: boolean;
    acknowledgeUnresolvedRisks?: boolean;
  }) => Promise<void>;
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
  const [activeJobRunId, setActiveJobRunId] = useState<string | null>(null);
  const [isSavingMutation, setIsSavingMutation] = useState(false);
  const [error, setError] = useState<EngineeringSpecError | null>(null);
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
        setIsGenerating(true);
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
        setIsGenerating(true);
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
        setError(statusResult.error);
        setIsGenerating(false);
        setActiveJobRunId(null);
        return;
      }

      const job = statusResult.job;
      if (!job || job.jobRunId !== activeJobRunId) {
        if (statusResult.savedSpecification) {
          setLatestSpecification(statusResult.savedSpecification);
        }
        if (statusResult.history.length > 0) {
          setHistory(statusResult.history);
        }
        setIsGenerating(false);
        setActiveJobRunId(null);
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
        setIsGenerating(false);
        setActiveJobRunId(null);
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
        setIsGenerating(false);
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

  const generate = useCallback(
    async (options?: {
      forceRegenerate?: boolean;
      acknowledgeUnresolvedRisks?: boolean;
    }) => {
      if (inFlightRef.current || isGenerating) {
        return;
      }

      const requestedPageId = isGlobalMode ? targetPageId : page?.id ?? null;
      inFlightRef.current = true;
      setIsGenerating(true);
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
            setIsGenerating(false);
            return;
          }

          if (result.savedSpecification) {
            setLatestSpecification(result.savedSpecification);
          }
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
        setIsGenerating(false);
      } finally {
        inFlightRef.current = false;
      }
    },
    [
      currentExtractionId,
      currentIntelligenceAnalysisId,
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
