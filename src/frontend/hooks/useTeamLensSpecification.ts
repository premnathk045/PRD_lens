import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ConfluencePageData,
  EngineeringSpecError,
  EngineeringSpecJobRecord,
  PrdTargetRequest,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
  UpdateEngineeringSpecReviewRequest,
  UpsertEngineeringClarificationRequest,
} from '../types';

const POLL_INTERVAL_MS = 2_000;

export interface LensHookTransport<
  TStored extends {
    specificationId: string;
    pageVersion: number;
    extractionId: string;
    intelligenceAnalysisId: string;
  },
  THistory,
  TEditReq extends { pageId?: string },
  TDecideReq extends { pageId?: string },
  TResolveQReq extends { pageId?: string },
> {
  lensLabel: string;
  fetchSaved: (req?: PrdTargetRequest) => Promise<
    | {
        ok: true;
        specification: TStored | null;
        history: THistory[];
        currentExtractionId: string | null;
        extractionPageVersion: number | null;
        currentIntelligenceAnalysisId: string | null;
        intelligencePageVersion: number | null;
        intelligenceExtractionId: string | null;
        currentEngineeringSpecId: string | null;
        activeJob?: EngineeringSpecJobRecord | null;
      }
    | { ok: false; error: EngineeringSpecError }
  >;
  triggerGenerate: (req?: {
    pageId?: string;
    forceRegenerate?: boolean;
    expectedPageVersion?: number;
    expectedExtractionId?: string;
    expectedIntelligenceAnalysisId?: string;
  }) => Promise<
    | {
        ok: true;
        status: 'completed';
        specification: TStored;
        history: THistory[];
        reusedCached: boolean;
        page: ConfluencePageData;
      }
    | {
        ok: true;
        status: 'pending';
        job: EngineeringSpecJobRecord;
        savedSpecification: TStored | null;
        history: THistory[];
        page: ConfluencePageData;
      }
    | {
        ok: false;
        error: EngineeringSpecError;
        savedSpecification: TStored | null;
        history: THistory[];
        page: ConfluencePageData | null;
      }
  >;
  fetchStatus: (req?: PrdTargetRequest) => Promise<
    | {
        ok: true;
        job: EngineeringSpecJobRecord | null;
        savedSpecification: TStored | null;
        history: THistory[];
      }
    | {
        ok: false;
        error: EngineeringSpecError;
        savedSpecification: TStored | null;
        history: THistory[];
      }
  >;
  editItem: (
    req: TEditReq,
  ) => Promise<
    | { ok: true; specification: TStored; history: THistory[] }
    | { ok: false; error: EngineeringSpecError }
  >;
  decideRecommendation: (
    req: TDecideReq,
  ) => Promise<
    | { ok: true; specification: TStored; history: THistory[] }
    | { ok: false; error: EngineeringSpecError }
  >;
  resolveOpenQuestion: (
    req: TResolveQReq,
  ) => Promise<
    | { ok: true; specification: TStored; history: THistory[] }
    | { ok: false; error: EngineeringSpecError }
  >;
  upsertClarification: (
    req: UpsertEngineeringClarificationRequest,
  ) => Promise<
    | { ok: true; specification: TStored; history: THistory[] }
    | { ok: false; error: EngineeringSpecError }
  >;
  updateReviewStatus: (
    req: UpdateEngineeringSpecReviewRequest,
  ) => Promise<
    | { ok: true; specification: TStored; history: THistory[] }
    | { ok: false; error: EngineeringSpecError }
  >;
  fetchVersion: (req: {
    pageId?: string;
    specificationId: string;
  }) => Promise<
    | { ok: true; specification: TStored | null }
    | { ok: false; error: EngineeringSpecError }
  >;
}

export interface UseTeamLensSpecificationOptions {
  page: ConfluencePageData | null;
  extractionAnalysis: StoredPrdAnalysis | null;
  intelligenceAnalysis: StoredRequirementsIntelligence | null;
  engineeringSpecId?: string | null;
  isGlobalMode?: boolean;
  targetPageId?: string | null;
  onPageSynced: (page: ConfluencePageData) => void;
  disableAutoFetch?: boolean;
  preloaded?: unknown;
}

export function useTeamLensSpecification<
  TStored extends {
    specificationId: string;
    pageVersion: number;
    extractionId: string;
    intelligenceAnalysisId: string;
  },
  THistory,
  TEditReq extends { pageId?: string },
  TDecideReq extends { pageId?: string },
  TResolveQReq extends { pageId?: string },
>(
  transport: LensHookTransport<
    TStored,
    THistory,
    TEditReq,
    TDecideReq,
    TResolveQReq
  >,
  {
    page,
    extractionAnalysis,
    intelligenceAnalysis,
    engineeringSpecId = null,
    isGlobalMode = false,
    targetPageId = null,
    onPageSynced,
    disableAutoFetch = false,
    preloaded,
  }: UseTeamLensSpecificationOptions,
) {
  const [latestSpecification, setLatestSpecification] =
    useState<TStored | null>(null);
  const [inspectedSpecification, setInspectedSpecification] =
    useState<TStored | null>(null);
  const [history, setHistory] = useState<THistory[]>([]);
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
  const [currentEngineeringSpecId, setCurrentEngineeringSpecId] = useState<
    string | null
  >(null);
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
    if (!isGlobalMode) return;
    inFlightRef.current = false;
    setLatestSpecification(null);
    setInspectedSpecification(null);
    setHistory([]);
    setCurrentExtractionId(null);
    setExtractionPageVersion(null);
    setCurrentIntelligenceAnalysisId(null);
    setIntelligencePageVersion(null);
    setIntelligenceExtractionId(null);
    setCurrentEngineeringSpecId(null);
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
    const result = await transport.fetchSaved(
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
      setCurrentEngineeringSpecId(result.currentEngineeringSpecId);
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
  }, [isGlobalMode, page?.id, targetPageId, transport]);

  useEffect(() => {
    if (!preloaded) {
      return;
    }
    const result = preloaded as Awaited<ReturnType<typeof transport.fetchSaved>>;
    if (result.ok) {
      setLatestSpecification(result.specification);
      setHistory(result.history);
      setCurrentExtractionId(result.currentExtractionId);
      setExtractionPageVersion(result.extractionPageVersion);
      setCurrentIntelligenceAnalysisId(result.currentIntelligenceAnalysisId);
      setIntelligencePageVersion(result.intelligencePageVersion);
      setIntelligenceExtractionId(result.intelligenceExtractionId);
      setCurrentEngineeringSpecId(result.currentEngineeringSpecId);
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
    engineeringSpecId,
    findingDecisionSignature,
  ]);

  useEffect(() => {
    if (!activeJobRunId) return;

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const requestedPageId = isGlobalMode ? targetPageId : null;

    async function pollStatus() {
      const statusResult = await transport.fetchStatus(
        isGlobalMode && requestedPageId
          ? { pageId: requestedPageId }
          : undefined,
      );
      if (cancelled) return;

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
            message: `Background ${transport.lensLabel} generation failed. Any previously saved specification remains preserved.`,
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
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [activeJobRunId, isGlobalMode, targetPageId, transport]);

  const generate = useCallback(
    async (options?: { forceRegenerate?: boolean }) => {
      if (inFlightRef.current || isGenerating) return;

      const requestedPageId = isGlobalMode ? targetPageId : page?.id ?? null;
      inFlightRef.current = true;
      setIsGenerating(true);
      setError(null);

      try {
        const result = await transport.triggerGenerate({
          ...(isGlobalMode && requestedPageId
            ? { pageId: requestedPageId }
            : {}),
          forceRegenerate: options?.forceRegenerate ?? false,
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

        if (isGlobalMode && activeTargetRef.current !== requestedPageId) return;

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
      transport,
    ],
  );

  const applyMutationResult = useCallback(
    (result: { ok: true; specification: TStored; history: THistory[] }) => {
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

  const runMutation = useCallback(
    async <TReq extends { pageId?: string }>(
      fn: (
        req: TReq,
      ) => Promise<
        | { ok: true; specification: TStored; history: THistory[] }
        | { ok: false; error: EngineeringSpecError }
      >,
      request: TReq,
    ): Promise<boolean> => {
      const requestedPageId = isGlobalMode ? targetPageId : null;
      setIsSavingMutation(true);
      setError(null);
      try {
        const result = await fn(withTargetPageId(request));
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

  const editItem = useCallback(
    (request: TEditReq) => runMutation(transport.editItem, request),
    [runMutation, transport],
  );

  const decideRecommendation = useCallback(
    (request: TDecideReq) =>
      runMutation(transport.decideRecommendation, request),
    [runMutation, transport],
  );

  const resolveOpenQuestion = useCallback(
    (request: TResolveQReq) =>
      runMutation(transport.resolveOpenQuestion, request),
    [runMutation, transport],
  );

  const upsertClarification = useCallback(
    (request: UpsertEngineeringClarificationRequest) =>
      runMutation(transport.upsertClarification, request),
    [runMutation, transport],
  );

  const updateReviewStatus = useCallback(
    (request: UpdateEngineeringSpecReviewRequest) =>
      runMutation(transport.updateReviewStatus, request),
    [runMutation, transport],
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
      const result = await transport.fetchVersion({
        specificationId,
        ...(isGlobalMode && requestedPageId ? { pageId: requestedPageId } : {}),
      });
      if (isGlobalMode && activeTargetRef.current !== requestedPageId) return;
      if (result.ok && result.specification) {
        setInspectedSpecification(result.specification);
      } else if (!result.ok) {
        setError(result.error);
      }
    },
    [isGlobalMode, latestSpecification?.specificationId, targetPageId, transport],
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
    currentEngineeringSpecId,
    isLoadingSaved,
    isGenerating,
    isSavingMutation,
    viewingHistoricalVersion,
    error,
    reusedCached,
    generate,
    editItem,
    decideRecommendation,
    resolveOpenQuestion,
    upsertClarification,
    updateReviewStatus,
    viewVersion,
    reloadSaved,
    dismissError,
  };
}
