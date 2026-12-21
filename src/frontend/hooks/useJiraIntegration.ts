import { useCallback, useEffect, useRef, useState } from 'react';
import {
  analyzeJiraChangeImpact,
  applyApprovedJiraUpdates,
  bulkUpdateWorkItemReview,
  checkJiraProjectKey,
  createApprovedJiraIssues,
  createJiraProject,
  decideJiraImpactProposal,
  disconnectJiraProject,
  discoverJiraProjects,
  fetchDeliveryPlanStatus,
  fetchDeliveryPlanVersion,
  fetchJiraChangeImpact,
  fetchJiraConnectionStatus,
  fetchJiraProjectCreationOptions,
  fetchJiraProjectCreationState,
  fetchJiraProjectMetadata,
  fetchJiraTraceability,
  fetchSavedDeliveryPlan,
  refreshJiraIssueStatuses,
  retryJiraProjectSetup,
  saveJiraProjectAssociation,
  saveJiraProjectDraft,
  searchJiraProjectLeads,
  triggerGenerateDeliveryPlan,
  updateDeliveryWorkItem,
  validateJiraProjectCreation,
} from '../services/forgeBridgeService';
import type {
  ApplyApprovedJiraUpdatesResult,
  BulkUpdateWorkItemReviewRequest,
  ConfluencePageData,
  CreateJiraIssuesResult,
  DeliveryPlanDocument,
  DeliveryPlanError,
  DeliveryPlanHistoryEntry,
  DeliveryPlanSourceSpecMetadata,
  GetJiraChangeImpactResult,
  GetJiraConnectionStatusResult,
  GetJiraProjectCreationStateResult,
  GetJiraTraceabilityResult,
  GetSavedDeliveryPlanResult,
  InvalidatedJiraProjectAssociation,
  JiraConnectionReadiness,
  JiraError,
  JiraProjectCreationOptions,
  JiraProjectEditedConfig,
  JiraProjectKeyCheckResult,
  JiraProjectMetadataBundle,
  JiraProjectPermissions,
  JiraProjectSummary,
  JiraSiteInfo,
  JiraSourceChangeDetail,
  JiraSyncRecord,
  JiraTraceabilitySnapshot,
  JiraUserSummary,
  JiraWorkItemKind,
  StoredJiraChangeImpactSnapshot,
  StoredJiraProjectAssociation,
  StoredJiraProjectCreationRecord,
  TeamLensId,
  UpdateDeliveryWorkItemRequest,
} from '../types';

const POLL_INTERVAL_MS = 2_000;

export interface DeliveryPlanSourceReadiness {
  hasProjectAssociation: boolean;
  engineering: DeliveryPlanSourceSpecMetadata;
  design: DeliveryPlanSourceSpecMetadata;
  qa: DeliveryPlanSourceSpecMetadata;
  allApprovedAndCurrent: boolean;
  anyApprovedAndCurrent: boolean;
}

export interface UseJiraIntegrationPreloaded {
  connection: GetJiraConnectionStatusResult;
  deliveryPlan: GetSavedDeliveryPlanResult;
  traceability: GetJiraTraceabilityResult;
  changeImpact: GetJiraChangeImpactResult;
  projectCreation?: GetJiraProjectCreationStateResult;
}

export interface UseJiraIntegrationOptions {
  page: ConfluencePageData | null;
  isGlobalMode?: boolean;
  targetPageId?: string | null;
  specVersionsKey?: string;
  disableAutoFetch?: boolean;
  preloaded?: UseJiraIntegrationPreloaded | null;
}

export interface UseJiraIntegrationResult {
  readiness: JiraConnectionReadiness;
  site: JiraSiteInfo | null;
  accessibleSites: JiraSiteInfo[];
  association: StoredJiraProjectAssociation | null;
  permissions: JiraProjectPermissions | null;
  warnings: string[];
  checkedAt: string | null;
  invalidatedAssociation: InvalidatedJiraProjectAssociation | null;
  dismissInvalidatedAssociation: () => void;
  projects: JiraProjectSummary[];
  selectedProjectMetadata: JiraProjectMetadataBundle | null;
  isLoadingStatus: boolean;
  isDiscoveringProjects: boolean;
  isLoadingMetadata: boolean;
  isSavingProject: boolean;
  error: JiraError | null;
  // Stage 2 & 3: Delivery Plan
  deliveryPlan: DeliveryPlanDocument | null;
  latestDeliveryPlan: DeliveryPlanDocument | null;
  deliveryPlanHistory: DeliveryPlanHistoryEntry[];
  sourceReadiness: DeliveryPlanSourceReadiness | null;
  isLoadingPlan: boolean;
  isGeneratingPlan: boolean;
  isSavingPlanMutation: boolean;
  viewingHistoricalPlan: boolean;
  reusedCachedPlan: boolean;
  planError: DeliveryPlanError | null;
  planWarnings: string[];
  // Stage 4: Jira Issue Creation
  isCreatingJiraIssues: boolean;
  lastCreationResult: Extract<CreateJiraIssuesResult, { ok: true }> | null;
  // Stage 5: Traceability & Status Visibility
  traceability: JiraTraceabilitySnapshot | null;
  isLoadingTraceability: boolean;
  isRefreshingStatuses: boolean;
  statusRefreshWarnings: string[];
  // Stage 6: Change Impact & Manual Synchronization
  impactSnapshot: StoredJiraChangeImpactSnapshot | null;
  syncHistory: JiraSyncRecord[];
  hasSourceChanges: boolean;
  detectedSourceChanges: JiraSourceChangeDetail[];
  isLoadingChangeImpact: boolean;
  isAnalyzingImpact: boolean;
  isDecidingProposal: boolean;
  isApplyingSync: boolean;
  lastSyncResult: Extract<ApplyApprovedJiraUpdatesResult, { ok: true }> | null;
  // Jira Project Creation (Deterministic Configuration)
  projectCreationRecord: StoredJiraProjectCreationRecord | null;
  initialProjectConfig: JiraProjectEditedConfig | null;
  reusedLegacyBlueprint: boolean;
  creationOptions: JiraProjectCreationOptions | null;
  leadSearchResults: JiraUserSummary[];
  leadSearchRestrictedToSelf: boolean;
  leadSearchNote: string | null;
  keyCheckResult: JiraProjectKeyCheckResult | null;
  isLoadingCreationOptions: boolean;
  isSearchingLeads: boolean;
  isCheckingKey: boolean;
  isSavingProjectDraft: boolean;
  isValidatingProjectCreation: boolean;
  isCreatingJiraProject: boolean;
  isRetryingProjectSetup: boolean;
  creationError: JiraError | null;
  recoveredExistingProject: boolean;
  refreshProjectCreationState: () => Promise<void>;
  loadProjectCreationOptions: () => Promise<void>;
  searchProjectLeads: (query: string) => Promise<void>;
  checkProjectKey: (key: string) => Promise<void>;
  saveProjectDraft: (config: JiraProjectEditedConfig) => Promise<boolean>;
  validateProjectCreation: (config: JiraProjectEditedConfig) => Promise<boolean>;
  createNewJiraProject: (params: {
    config: JiraProjectEditedConfig;
    replaceExistingAssociation?: boolean;
  }) => Promise<boolean>;
  retryProjectSetup: () => Promise<boolean>;
  dismissCreationError: () => void;
  refreshConnectionStatus: () => Promise<void>;
  searchProjects: (query?: string) => Promise<void>;
  inspectProject: (projectIdOrKey: string) => Promise<void>;
  saveProject: (params: {
    projectIdOrKey: string;
    issueTypeMappings?: Partial<
      Record<JiraWorkItemKind, { issueTypeId: string | null }>
    >;
    acceptanceCriteriaFieldKey?: string | null;
    defaultLabels?: string[];
  }) => Promise<boolean>;
  disconnectProject: () => Promise<boolean>;
  dismissError: () => void;
  refreshDeliveryPlan: () => Promise<void>;
  generateDeliveryPlan: (options?: {
    forceRegenerate?: boolean;
    selectedLenses?: TeamLensId[];
    allowPartialSpecs?: boolean;
  }) => Promise<void>;
  updateWorkItem: (
    request: Omit<UpdateDeliveryWorkItemRequest, 'pageId'>,
  ) => Promise<boolean>;
  bulkUpdateReview: (
    request: Omit<BulkUpdateWorkItemReviewRequest, 'pageId'>,
  ) => Promise<boolean>;
  viewPlanVersion: (deliveryPlanId: string | null) => Promise<void>;
  dismissPlanError: () => void;
  clearPlanWarnings: () => void;
  createJiraIssues: (options?: {
    deliveryPlanId: string;
    workItemIds?: string[];
    retryFailedOnly?: boolean;
  }) => Promise<boolean>;
  refreshTraceability: () => Promise<void>;
  refreshIssueStatuses: () => Promise<void>;
  refreshChangeImpact: () => Promise<void>;
  analyzeChangeImpact: () => Promise<boolean>;
  decideImpactProposal: (params: {
    snapshotId: string;
    proposalId: string;
    decision: 'approved' | 'rejected';
  }) => Promise<boolean>;
  applyApprovedUpdates: (params: {
    snapshotId: string;
    proposalIds?: string[];
    forceOverwriteOnConflict?: boolean;
  }) => Promise<boolean>;
}

export function useJiraIntegration({
  page,
  isGlobalMode = false,
  targetPageId = null,
  specVersionsKey = '',
  disableAutoFetch = false,
  preloaded,
}: UseJiraIntegrationOptions): UseJiraIntegrationResult {
  const hydratedPageIdRef = useRef<string | null>(null);
  const hydratedSpecVersionsKeyRef = useRef<string | null>(null);
  const [readiness, setReadiness] =
    useState<JiraConnectionReadiness>('not_configured');
  const [site, setSite] = useState<JiraSiteInfo | null>(null);
  const [accessibleSites, setAccessibleSites] = useState<JiraSiteInfo[]>([]);
  const [association, setAssociation] =
    useState<StoredJiraProjectAssociation | null>(null);
  const [permissions, setPermissions] =
    useState<JiraProjectPermissions | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [invalidatedAssociation, setInvalidatedAssociation] =
    useState<InvalidatedJiraProjectAssociation | null>(null);
  const [projects, setProjects] = useState<JiraProjectSummary[]>([]);
  const [selectedProjectMetadata, setSelectedProjectMetadata] =
    useState<JiraProjectMetadataBundle | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(false);
  const [isDiscoveringProjects, setIsDiscoveringProjects] = useState(false);
  const [isLoadingMetadata, setIsLoadingMetadata] = useState(false);
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [error, setError] = useState<JiraError | null>(null);

  // Delivery Plan state
  const [latestDeliveryPlan, setLatestDeliveryPlan] =
    useState<DeliveryPlanDocument | null>(null);
  const [inspectedPlan, setInspectedPlan] =
    useState<DeliveryPlanDocument | null>(null);
  const [deliveryPlanHistory, setDeliveryPlanHistory] = useState<
    DeliveryPlanHistoryEntry[]
  >([]);
  const [sourceReadiness, setSourceReadiness] =
    useState<DeliveryPlanSourceReadiness | null>(null);
  const [isLoadingPlan, setIsLoadingPlan] = useState(false);
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [activeJobRunId, setActiveJobRunId] = useState<string | null>(null);
  const [isSavingPlanMutation, setIsSavingPlanMutation] = useState(false);
  const [reusedCachedPlan, setReusedCachedPlan] = useState(false);
  const [planError, setPlanError] = useState<DeliveryPlanError | null>(null);
  const [planWarnings, setPlanWarnings] = useState<string[]>([]);
  const [isCreatingJiraIssues, setIsCreatingJiraIssues] = useState(false);
  const [lastCreationResult, setLastCreationResult] = useState<
    Extract<CreateJiraIssuesResult, { ok: true }> | null
  >(null);
  const [traceability, setTraceability] =
    useState<JiraTraceabilitySnapshot | null>(null);
  const [isLoadingTraceability, setIsLoadingTraceability] = useState(false);
  const [isRefreshingStatuses, setIsRefreshingStatuses] = useState(false);
  const [statusRefreshWarnings, setStatusRefreshWarnings] = useState<string[]>(
    [],
  );
  const [impactSnapshot, setImpactSnapshot] =
    useState<StoredJiraChangeImpactSnapshot | null>(null);
  const [syncHistory, setSyncHistory] = useState<JiraSyncRecord[]>([]);
  const [hasSourceChanges, setHasSourceChanges] = useState(false);
  const [detectedSourceChanges, setDetectedSourceChanges] = useState<
    JiraSourceChangeDetail[]
  >([]);
  const [isLoadingChangeImpact, setIsLoadingChangeImpact] = useState(false);
  const [isAnalyzingImpact, setIsAnalyzingImpact] = useState(false);
  const [isDecidingProposal, setIsDecidingProposal] = useState(false);
  const [isApplyingSync, setIsApplyingSync] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<
    Extract<ApplyApprovedJiraUpdatesResult, { ok: true }> | null
  >(null);

  // Jira Project Creation state (Deterministic Configuration)
  const [projectCreationRecord, setProjectCreationRecord] =
    useState<StoredJiraProjectCreationRecord | null>(null);
  const [initialProjectConfig, setInitialProjectConfig] =
    useState<JiraProjectEditedConfig | null>(null);
  const [reusedLegacyBlueprint, setReusedLegacyBlueprint] = useState(false);
  const [creationOptions, setCreationOptions] =
    useState<JiraProjectCreationOptions | null>(null);
  const [leadSearchResults, setLeadSearchResults] = useState<JiraUserSummary[]>([]);
  const [leadSearchRestrictedToSelf, setLeadSearchRestrictedToSelf] = useState(false);
  const [leadSearchNote, setLeadSearchNote] = useState<string | null>(null);
  const [keyCheckResult, setKeyCheckResult] = useState<JiraProjectKeyCheckResult | null>(null);
  const [isLoadingCreationOptions, setIsLoadingCreationOptions] = useState(false);
  const [isSearchingLeads, setIsSearchingLeads] = useState(false);
  const [isCheckingKey, setIsCheckingKey] = useState(false);
  const [isSavingProjectDraft, setIsSavingProjectDraft] = useState(false);
  const [isValidatingProjectCreation, setIsValidatingProjectCreation] = useState(false);
  const [isCreatingJiraProject, setIsCreatingJiraProject] = useState(false);
  const [isRetryingProjectSetup, setIsRetryingProjectSetup] = useState(false);
  const [creationError, setCreationError] = useState<JiraError | null>(null);
  const [recoveredExistingProject, setRecoveredExistingProject] = useState(false);

  const effectivePageId = isGlobalMode ? targetPageId : (page?.id ?? null);
  const activePageIdRef = useRef<string | null>(effectivePageId);
  activePageIdRef.current = effectivePageId;
  const planInFlightRef = useRef(false);
  const createProjectInFlightRef = useRef(false);

  useEffect(() => {
    planInFlightRef.current = false;
    setReadiness('not_configured');
    setSite(null);
    setAccessibleSites([]);
    setAssociation(null);
    setPermissions(null);
    setWarnings([]);
    setCheckedAt(null);
    setInvalidatedAssociation(null);
    setProjects([]);
    setSelectedProjectMetadata(null);
    setError(null);
    setLatestDeliveryPlan(null);
    setInspectedPlan(null);
    setDeliveryPlanHistory([]);
    setSourceReadiness(null);
    setIsGeneratingPlan(false);
    setActiveJobRunId(null);
    setIsSavingPlanMutation(false);
    setReusedCachedPlan(false);
    setPlanError(null);
    setPlanWarnings([]);
    setIsCreatingJiraIssues(false);
    setLastCreationResult(null);
    setTraceability(null);
    setIsLoadingTraceability(false);
    setIsRefreshingStatuses(false);
    setStatusRefreshWarnings([]);
    setImpactSnapshot(null);
    setSyncHistory([]);
    setHasSourceChanges(false);
    setDetectedSourceChanges([]);
    setIsLoadingChangeImpact(false);
    setIsAnalyzingImpact(false);
    setIsDecidingProposal(false);
    setIsApplyingSync(false);
    setLastSyncResult(null);
    createProjectInFlightRef.current = false;
    setProjectCreationRecord(null);
    setInitialProjectConfig(null);
    setReusedLegacyBlueprint(false);
    setCreationOptions(null);
    setLeadSearchResults([]);
    setLeadSearchRestrictedToSelf(false);
    setLeadSearchNote(null);
    setKeyCheckResult(null);
    setIsLoadingCreationOptions(false);
    setIsSearchingLeads(false);
    setIsCheckingKey(false);
    setIsSavingProjectDraft(false);
    setIsValidatingProjectCreation(false);
    setIsCreatingJiraProject(false);
    setIsRetryingProjectSetup(false);
    setCreationError(null);
    setRecoveredExistingProject(false);
  }, [effectivePageId]);

  const refreshConnectionStatus = useCallback(async () => {
    const reqPageId = activePageIdRef.current;
    if (!reqPageId) {
      return;
    }
    setIsLoadingStatus(true);
    setError(null);

    const res = await fetchJiraConnectionStatus(
      isGlobalMode ? { pageId: reqPageId } : undefined,
    );

    if (activePageIdRef.current !== reqPageId) {
      return;
    }

    setIsLoadingStatus(false);

    if (!res.ok) {
      setAssociation(res.association);
      setError(res.error);
      return;
    }

    setReadiness(res.readiness);
    setSite(res.site);
    setAccessibleSites(res.accessibleSites);
    setAssociation(res.association);
    setPermissions(res.permissions);
    setWarnings(res.warnings);
    setCheckedAt(res.checkedAt);

    if (res.invalidatedAssociation) {
      setInvalidatedAssociation(res.invalidatedAssociation);
      setSelectedProjectMetadata(null);
      setSourceReadiness((prev) =>
        prev ? { ...prev, hasProjectAssociation: false } : prev,
      );
    } else if (res.association) {
      setInvalidatedAssociation(null);
    }
  }, [isGlobalMode]);

  const refreshDeliveryPlan = useCallback(async () => {
    const reqPageId = activePageIdRef.current;
    if (!reqPageId) {
      return;
    }
    setIsLoadingPlan(true);

    const res = await fetchSavedDeliveryPlan(
      isGlobalMode ? { pageId: reqPageId } : undefined,
    );

    if (activePageIdRef.current !== reqPageId) {
      return;
    }

    setIsLoadingPlan(false);

    if (!res.ok) {
      setPlanError(res.error);
      return;
    }

    setLatestDeliveryPlan(res.plan);
    setDeliveryPlanHistory(res.history);
    setSourceReadiness(res.sourceReadiness);

    if (
      res.activeJob &&
      (res.activeJob.status === 'pending' || res.activeJob.status === 'running')
    ) {
      setActiveJobRunId(res.activeJob.jobRunId);
      setIsGeneratingPlan(true);
    } else {
      setActiveJobRunId(null);
      setIsGeneratingPlan(false);
    }
  }, [isGlobalMode]);

  const refreshTraceability = useCallback(async () => {
    const reqPageId = activePageIdRef.current;
    if (!reqPageId) return;
    setIsLoadingTraceability(true);

    const res = await fetchJiraTraceability(
      isGlobalMode ? { pageId: reqPageId } : undefined,
    );
    if (activePageIdRef.current !== reqPageId) return;
    setIsLoadingTraceability(false);
    if (res.ok) {
      setTraceability(res.traceability);
    }
  }, [isGlobalMode]);

  const refreshChangeImpact = useCallback(async () => {
    const reqPageId = activePageIdRef.current;
    if (!reqPageId) return;
    setIsLoadingChangeImpact(true);

    const res = await fetchJiraChangeImpact(
      isGlobalMode ? { pageId: reqPageId } : undefined,
    );
    if (activePageIdRef.current !== reqPageId) return;
    setIsLoadingChangeImpact(false);
    if (res.ok) {
      setImpactSnapshot(res.snapshot);
      setSyncHistory(res.syncHistory);
      setHasSourceChanges(res.hasSourceChanges);
      setDetectedSourceChanges(res.detectedChanges);
    }
  }, [isGlobalMode]);

  useEffect(() => {
    if (!preloaded) {
      return;
    }
    hydratedPageIdRef.current = effectivePageId ?? null;
    hydratedSpecVersionsKeyRef.current = specVersionsKey;

    const connRes = preloaded.connection;
    if (connRes.ok) {
      setReadiness(connRes.readiness);
      setSite(connRes.site);
      setAccessibleSites(connRes.accessibleSites);
      setAssociation(connRes.association);
      setPermissions(connRes.permissions);
      setWarnings(connRes.warnings);
      setCheckedAt(connRes.checkedAt);
      setError(null);
      if (connRes.invalidatedAssociation) {
        setInvalidatedAssociation(connRes.invalidatedAssociation);
        setSelectedProjectMetadata(null);
      } else {
        setInvalidatedAssociation(null);
      }
    } else {
      setAssociation(connRes.association);
      if (connRes.error.code !== 'MISSING_PAGE_CONTEXT') {
        setError(connRes.error);
      }
    }
    setIsLoadingStatus(false);

    const planRes = preloaded.deliveryPlan;
    if (planRes.ok) {
      setLatestDeliveryPlan(planRes.plan);
      setDeliveryPlanHistory(planRes.history);
      setSourceReadiness(planRes.sourceReadiness);
      setPlanError(null);
      if (planRes.activeJob) {
        setActiveJobRunId(planRes.activeJob.jobRunId);
        setIsGeneratingPlan(true);
      }
    } else if (planRes.error.code !== 'MISSING_PAGE_CONTEXT') {
      setPlanError(planRes.error);
    }
    setIsLoadingPlan(false);

    const traceRes = preloaded.traceability;
    if (traceRes.ok) {
      setTraceability(traceRes.traceability);
    }

    const impactRes = preloaded.changeImpact;
    if (impactRes.ok) {
      setImpactSnapshot(impactRes.snapshot);
      setSyncHistory(impactRes.syncHistory);
      setHasSourceChanges(impactRes.hasSourceChanges);
      setDetectedSourceChanges(impactRes.detectedChanges);
    }

    const createRes = preloaded.projectCreation;
    if (createRes?.ok) {
      setProjectCreationRecord(createRes.record);
      setInitialProjectConfig(createRes.initialConfig ?? null);
      setReusedLegacyBlueprint(Boolean(createRes.reusedLegacyBlueprint));
    }
  }, [preloaded]);

  useEffect(() => {
    if (disableAutoFetch || !effectivePageId || !page) {
      return;
    }
    hydratedPageIdRef.current = effectivePageId;
    hydratedSpecVersionsKeyRef.current = specVersionsKey;
    void refreshConnectionStatus();
    void refreshDeliveryPlan();
    void refreshTraceability();
    void refreshChangeImpact();
    void refreshProjectCreationState();
  }, [
    disableAutoFetch,
    effectivePageId,
    page?.id,
    refreshConnectionStatus,
    refreshDeliveryPlan,
    refreshTraceability,
    refreshChangeImpact,
  ]);

  useEffect(() => {
    if (!effectivePageId || !page) {
      return;
    }
    if (hydratedPageIdRef.current !== effectivePageId) {
      return;
    }
    if (
      hydratedSpecVersionsKeyRef.current === null ||
      specVersionsKey === hydratedSpecVersionsKeyRef.current
    ) {
      return;
    }
    hydratedSpecVersionsKeyRef.current = specVersionsKey;
    void refreshDeliveryPlan();
    void refreshChangeImpact();
  }, [
    effectivePageId,
    page?.id,
    specVersionsKey,
    refreshDeliveryPlan,
    refreshChangeImpact,
  ]);

  useEffect(() => {
    if (!activeJobRunId || !effectivePageId) {
      return;
    }
    let cancelled = false;
    const poll = async () => {
      const res = await fetchDeliveryPlanStatus(
        isGlobalMode ? { pageId: effectivePageId } : undefined,
      );
      if (cancelled || activePageIdRef.current !== effectivePageId) {
        return;
      }
      if (!res.ok) {
        setPlanError(res.error);
        setIsGeneratingPlan(false);
        setActiveJobRunId(null);
        return;
      }
      if (res.savedPlan) {
        setLatestDeliveryPlan(res.savedPlan);
      }
      if (res.history.length > 0 || res.job?.status === 'completed') {
        setDeliveryPlanHistory(res.history);
      }

      if (!res.job) {
        setIsGeneratingPlan(false);
        setActiveJobRunId(null);
        return;
      }

      if (res.job.status === 'completed') {
        setIsGeneratingPlan(false);
        setActiveJobRunId(null);
        setInspectedPlan(null);
        if (!res.savedPlan) {
          void refreshDeliveryPlan();
        }
        void refreshTraceability();
      } else if (res.job.status === 'failed') {
        setIsGeneratingPlan(false);
        setActiveJobRunId(null);
        setPlanError(
          res.job.error ?? {
            code: 'AI_UNAVAILABLE',
            retryable: true,
            message: 'Delivery plan generation failed.',
          },
        );
      }
    };

    const interval = setInterval(() => {
      void poll();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [activeJobRunId, effectivePageId, isGlobalMode, refreshDeliveryPlan]);

  const searchProjects = useCallback(
    async (query?: string) => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId) return;
      setIsDiscoveringProjects(true);
      setError(null);

      const res = await discoverJiraProjects({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        ...(query?.trim() ? { query: query.trim() } : {}),
      });

      if (activePageIdRef.current !== reqPageId) return;
      setIsDiscoveringProjects(false);

      if (!res.ok) {
        if (res.site) setSite(res.site);
        setError(res.error);
        return;
      }
      setSite(res.site);
      setAccessibleSites(res.accessibleSites);
      setProjects(res.projects);
    },
    [isGlobalMode],
  );

  const inspectProject = useCallback(
    async (projectIdOrKey: string) => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId) return;
      setIsLoadingMetadata(true);
      setError(null);

      const res = await fetchJiraProjectMetadata({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        projectIdOrKey,
      });

      if (activePageIdRef.current !== reqPageId) return;
      setIsLoadingMetadata(false);

      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSite(res.site);
      setSelectedProjectMetadata(res.metadata);
    },
    [isGlobalMode],
  );

  const saveProject = useCallback(
    async (params: {
      projectIdOrKey: string;
      issueTypeMappings?: Partial<
        Record<JiraWorkItemKind, { issueTypeId: string | null }>
      >;
      acceptanceCriteriaFieldKey?: string | null;
      defaultLabels?: string[];
    }): Promise<boolean> => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId) return false;
      setIsSavingProject(true);
      setError(null);

      const res = await saveJiraProjectAssociation({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        projectIdOrKey: params.projectIdOrKey,
        ...(params.issueTypeMappings
          ? { issueTypeMappings: params.issueTypeMappings }
          : {}),
        ...(params.acceptanceCriteriaFieldKey !== undefined
          ? { acceptanceCriteriaFieldKey: params.acceptanceCriteriaFieldKey }
          : {}),
        ...(params.defaultLabels ? { defaultLabels: params.defaultLabels } : {}),
      });

      if (activePageIdRef.current !== reqPageId) return false;
      setIsSavingProject(false);

      if (!res.ok) {
        setError(res.error);
        return false;
      }

      setAssociation(res.association);
      setInvalidatedAssociation(null);
      setSelectedProjectMetadata(res.metadata);
      setPermissions(res.metadata.permissions);
      setWarnings(res.association.warnings);
      setReadiness(
        res.metadata.permissions.browseProjects &&
          res.metadata.permissions.createIssues
          ? 'connected'
          : 'permission_limited',
      );
      setCheckedAt(res.association.lastVerifiedAt);
      void refreshDeliveryPlan();
      return true;
    },
    [isGlobalMode, refreshDeliveryPlan],
  );

  const disconnectProject = useCallback(async (): Promise<boolean> => {
    const reqPageId = activePageIdRef.current;
    if (!reqPageId) return false;
    setIsSavingProject(true);
    setError(null);

    const res = await disconnectJiraProject(
      isGlobalMode ? { pageId: reqPageId } : undefined,
    );

    if (activePageIdRef.current !== reqPageId) return false;
    setIsSavingProject(false);

    if (!res.ok) {
      setError(res.error);
      return false;
    }

    setAssociation(null);
    setSelectedProjectMetadata(null);
    setPermissions(null);
    setWarnings([]);
    setReadiness(site ? 'not_configured' : 'unavailable');
    void refreshDeliveryPlan();
    return true;
  }, [isGlobalMode, site, refreshDeliveryPlan]);

  const generateDeliveryPlan = useCallback(
    async (options?: {
      forceRegenerate?: boolean;
      selectedLenses?: TeamLensId[];
      allowPartialSpecs?: boolean;
    }) => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId || planInFlightRef.current) return;
      planInFlightRef.current = true;
      setIsGeneratingPlan(true);
      setPlanError(null);
      setReusedCachedPlan(false);

      const res = await triggerGenerateDeliveryPlan({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        ...(options?.forceRegenerate ? { forceRegenerate: true } : {}),
        ...(options?.selectedLenses
          ? { selectedLenses: options.selectedLenses }
          : {}),
        ...(options?.allowPartialSpecs ? { allowPartialSpecs: true } : {}),
        ...(page ? { expectedPageVersion: page.version.number } : {}),
      });

      planInFlightRef.current = false;
      if (activePageIdRef.current !== reqPageId) return;

      if (!res.ok) {
        setIsGeneratingPlan(false);
        setPlanError(res.error);
        if (res.savedPlan) setLatestDeliveryPlan(res.savedPlan);
        setDeliveryPlanHistory(res.history);
        return;
      }

      setDeliveryPlanHistory(res.history);
      if (res.status === 'completed') {
        setLatestDeliveryPlan(res.plan);
        setInspectedPlan(null);
        setReusedCachedPlan(res.reusedCached);
        setIsGeneratingPlan(false);
        setActiveJobRunId(null);
        return;
      }

      if (res.savedPlan) setLatestDeliveryPlan(res.savedPlan);
      setActiveJobRunId(res.job.jobRunId);
    },
    [isGlobalMode, page],
  );

  const updateWorkItem = useCallback(
    async (
      request: Omit<UpdateDeliveryWorkItemRequest, 'pageId'>,
    ): Promise<boolean> => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId) return false;
      setIsSavingPlanMutation(true);
      setPlanError(null);

      const res = await updateDeliveryWorkItem({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        ...request,
      });

      if (activePageIdRef.current !== reqPageId) return false;
      setIsSavingPlanMutation(false);

      if (!res.ok) {
        setPlanError(res.error);
        return false;
      }

      setLatestDeliveryPlan(res.plan);
      setInspectedPlan(null);
      setDeliveryPlanHistory(res.history);
      setPlanWarnings(res.warnings);
      void refreshTraceability();
      return true;
    },
    [isGlobalMode, refreshTraceability],
  );

  const bulkUpdateReview = useCallback(
    async (
      request: Omit<BulkUpdateWorkItemReviewRequest, 'pageId'>,
    ): Promise<boolean> => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId) return false;
      setIsSavingPlanMutation(true);
      setPlanError(null);

      const res = await bulkUpdateWorkItemReview({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        ...request,
      });

      if (activePageIdRef.current !== reqPageId) return false;
      setIsSavingPlanMutation(false);

      if (!res.ok) {
        setPlanError(res.error);
        return false;
      }

      setLatestDeliveryPlan(res.plan);
      setInspectedPlan(null);
      setDeliveryPlanHistory(res.history);
      setPlanWarnings(res.warnings);
      void refreshTraceability();
      return true;
    },
    [isGlobalMode, refreshTraceability],
  );

  const viewPlanVersion = useCallback(
    async (deliveryPlanId: string | null) => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId) return;
      if (!deliveryPlanId || deliveryPlanId === latestDeliveryPlan?.deliveryPlanId) {
        setInspectedPlan(null);
        return;
      }
      setIsLoadingPlan(true);
      const res = await fetchDeliveryPlanVersion({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        deliveryPlanId,
      });
      if (activePageIdRef.current !== reqPageId) return;
      setIsLoadingPlan(false);
      if (!res.ok) {
        setPlanError(res.error);
        return;
      }
      setInspectedPlan(res.plan);
    },
    [isGlobalMode, latestDeliveryPlan?.deliveryPlanId],
  );

  const createJiraIssues = useCallback(
    async (options?: {
      deliveryPlanId: string;
      workItemIds?: string[];
      retryFailedOnly?: boolean;
    }): Promise<boolean> => {
      const reqPageId = activePageIdRef.current;
      const planId =
        options?.deliveryPlanId ?? latestDeliveryPlan?.deliveryPlanId;
      if (!reqPageId || !planId) return false;

      setIsCreatingJiraIssues(true);
      setPlanError(null);

      const res = await createApprovedJiraIssues({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        deliveryPlanId: planId,
        ...(options?.workItemIds ? { workItemIds: options.workItemIds } : {}),
        ...(options?.retryFailedOnly ? { retryFailedOnly: true } : {}),
      });

      if (activePageIdRef.current !== reqPageId) return false;
      setIsCreatingJiraIssues(false);

      if (!res.ok) {
        setPlanError(res.error);
        if (res.plan) {
          setLatestDeliveryPlan(res.plan);
        }
        return false;
      }

      setLatestDeliveryPlan(res.plan);
      setInspectedPlan(null);
      setDeliveryPlanHistory(res.history);
      setLastCreationResult(res);
      void refreshTraceability();
      void refreshChangeImpact();
      return true;
    },
    [
      isGlobalMode,
      latestDeliveryPlan?.deliveryPlanId,
      refreshChangeImpact,
      refreshTraceability,
    ],
  );

  const refreshIssueStatuses = useCallback(async () => {
    const reqPageId = activePageIdRef.current;
    if (!reqPageId) return;
    setIsRefreshingStatuses(true);
    setError(null);

    const res = await refreshJiraIssueStatuses(
      isGlobalMode ? { pageId: reqPageId } : undefined,
    );
    if (activePageIdRef.current !== reqPageId) return;
    setIsRefreshingStatuses(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setTraceability(res.traceability);
    setStatusRefreshWarnings(res.warnings);
  }, [isGlobalMode]);

  const analyzeChangeImpact = useCallback(async (): Promise<boolean> => {
    const reqPageId = activePageIdRef.current;
    if (!reqPageId) return false;
    setIsAnalyzingImpact(true);
    setError(null);
    setLastSyncResult(null);

    const res = await analyzeJiraChangeImpact(
      isGlobalMode ? { pageId: reqPageId } : undefined,
    );
    if (activePageIdRef.current !== reqPageId) return false;
    setIsAnalyzingImpact(false);
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    setImpactSnapshot(res.snapshot);
    setSyncHistory(res.syncHistory);
    setHasSourceChanges(res.snapshot.hasSourceChanges);
    setDetectedSourceChanges(res.snapshot.sourceChanges);
    return true;
  }, [isGlobalMode]);

  const decideImpactProposal = useCallback(
    async (params: {
      snapshotId: string;
      proposalId: string;
      decision: 'approved' | 'rejected';
    }): Promise<boolean> => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId) return false;
      setIsDecidingProposal(true);
      setError(null);

      const res = await decideJiraImpactProposal({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        snapshotId: params.snapshotId,
        proposalId: params.proposalId,
        decision: params.decision,
      });
      if (activePageIdRef.current !== reqPageId) return false;
      setIsDecidingProposal(false);
      if (!res.ok) {
        setError(res.error);
        return false;
      }
      setImpactSnapshot(res.snapshot);
      setSyncHistory(res.syncHistory);
      return true;
    },
    [isGlobalMode],
  );

  const applyApprovedUpdates = useCallback(
    async (params: {
      snapshotId: string;
      proposalIds?: string[];
      forceOverwriteOnConflict?: boolean;
    }): Promise<boolean> => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId) return false;
      setIsApplyingSync(true);
      setError(null);

      const res = await applyApprovedJiraUpdates({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        snapshotId: params.snapshotId,
        ...(params.proposalIds ? { proposalIds: params.proposalIds } : {}),
        ...(params.forceOverwriteOnConflict
          ? { forceOverwriteOnConflict: true }
          : {}),
      });
      if (activePageIdRef.current !== reqPageId) return false;
      setIsApplyingSync(false);
      if (!res.ok) {
        setError(res.error);
        return false;
      }
      setImpactSnapshot(res.snapshot);
      setSyncHistory(res.syncHistory);
      setLastSyncResult(res);
      void refreshTraceability();
      return true;
    },
    [isGlobalMode, refreshTraceability],
  );

  const deliveryPlan = inspectedPlan ?? latestDeliveryPlan;
  const viewingHistoricalPlan = Boolean(
    inspectedPlan &&
      latestDeliveryPlan &&
      inspectedPlan.deliveryPlanId !== latestDeliveryPlan.deliveryPlanId,
  );

  const refreshProjectCreationState = useCallback(async () => {
    const reqPageId = activePageIdRef.current;
    if (!reqPageId) return;
    const res = await fetchJiraProjectCreationState(
      isGlobalMode ? { pageId: reqPageId } : undefined,
    );
    if (activePageIdRef.current !== reqPageId) return;
    if (!res.ok) {
      setCreationError(res.error);
      return;
    }
    setProjectCreationRecord(res.record);
    setInitialProjectConfig(res.initialConfig ?? null);
    setReusedLegacyBlueprint(Boolean(res.reusedLegacyBlueprint));
  }, [isGlobalMode]);

  // When a previously connected Jira project is confirmed deleted/trashed,
  // refresh delivery plan readiness and project creation state once so stale
  // UI states do not linger.
  const syncedInvalidatedAtRef = useRef<string | null>(null);
  useEffect(() => {
    if (!invalidatedAssociation) {
      syncedInvalidatedAtRef.current = null;
      return;
    }
    const key = `${invalidatedAssociation.projectId}:${invalidatedAssociation.detectedAt}`;
    if (syncedInvalidatedAtRef.current === key) {
      return;
    }
    syncedInvalidatedAtRef.current = key;
    void refreshDeliveryPlan();
    void refreshProjectCreationState();
  }, [invalidatedAssociation, refreshDeliveryPlan, refreshProjectCreationState]);

  const loadProjectCreationOptions = useCallback(async () => {
    const reqPageId = activePageIdRef.current;
    if (!reqPageId) return;
    setIsLoadingCreationOptions(true);
    const res = await fetchJiraProjectCreationOptions(
      isGlobalMode ? { pageId: reqPageId } : undefined,
    );
    if (activePageIdRef.current !== reqPageId) return;
    setIsLoadingCreationOptions(false);
    if (!res.ok) {
      setCreationError(res.error);
      return;
    }
    setCreationOptions(res.options);
    if (!site && res.options.site) {
      setSite(res.options.site);
    }
  }, [isGlobalMode, site]);

  const searchProjectLeads = useCallback(
    async (query: string) => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId) return;
      setIsSearchingLeads(true);
      const res = await searchJiraProjectLeads({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        query,
      });
      if (activePageIdRef.current !== reqPageId) return;
      setIsSearchingLeads(false);
      if (!res.ok) {
        setCreationError(res.error);
        return;
      }
      setLeadSearchResults(res.users);
      setLeadSearchRestrictedToSelf(res.restrictedToSelf);
      setLeadSearchNote(res.note ?? null);
    },
    [isGlobalMode],
  );

  const checkProjectKey = useCallback(
    async (key: string) => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId) return;
      setIsCheckingKey(true);
      const res = await checkJiraProjectKey({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        key,
      });
      if (activePageIdRef.current !== reqPageId) return;
      setIsCheckingKey(false);
      if (!res.ok) {
        setCreationError(res.error);
        return;
      }
      setKeyCheckResult(res.result);
    },
    [isGlobalMode],
  );

  const saveProjectDraft = useCallback(
    async (config: JiraProjectEditedConfig): Promise<boolean> => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId) return false;
      setIsSavingProjectDraft(true);
      setCreationError(null);
      const res = await saveJiraProjectDraft({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        config,
      });
      if (activePageIdRef.current !== reqPageId) return false;
      setIsSavingProjectDraft(false);
      if (!res.ok) {
        setCreationError(res.error);
        return false;
      }
      setProjectCreationRecord(res.record);
      return true;
    },
    [isGlobalMode],
  );

  const validateProjectCreation = useCallback(
    async (config: JiraProjectEditedConfig): Promise<boolean> => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId) return false;
      setIsValidatingProjectCreation(true);
      setCreationError(null);
      const res = await validateJiraProjectCreation({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        config,
      });
      if (activePageIdRef.current !== reqPageId) return false;
      setIsValidatingProjectCreation(false);
      if (!res.ok) {
        setCreationError(res.error);
        return false;
      }
      setProjectCreationRecord(res.record);
      return res.validation.canCreate;
    },
    [isGlobalMode],
  );

    const applyCreatedAssociation = useCallback(
    (
      assoc: StoredJiraProjectAssociation | null,
      meta: JiraProjectMetadataBundle | null,
    ) => {
      if (!assoc) return;
      setAssociation(assoc);
      setInvalidatedAssociation(null);
      if (meta) {
        setSelectedProjectMetadata(meta);
        setPermissions(meta.permissions);
        setReadiness(
          meta.permissions.browseProjects && meta.permissions.createIssues
            ? 'connected'
            : 'permission_limited',
        );
      } else {
        setPermissions(assoc.permissionsSnapshot);
        setReadiness(
          assoc.permissionsSnapshot.browseProjects &&
            assoc.permissionsSnapshot.createIssues
            ? 'connected'
            : 'permission_limited',
        );
      }
      setWarnings(assoc.warnings);
      setCheckedAt(assoc.lastVerifiedAt);
      void refreshDeliveryPlan();
    },
    [refreshDeliveryPlan],
  );

  const createNewJiraProject = useCallback(
    async (params: {
      config: JiraProjectEditedConfig;
      replaceExistingAssociation?: boolean;
    }): Promise<boolean> => {
      const reqPageId = activePageIdRef.current;
      if (!reqPageId || createProjectInFlightRef.current) return false;
      createProjectInFlightRef.current = true;
      setIsCreatingJiraProject(true);
      setCreationError(null);
      setRecoveredExistingProject(false);

      const res = await createJiraProject({
        ...(isGlobalMode ? { pageId: reqPageId } : {}),
        config: params.config,
        confirmed: true,
        ...(params.replaceExistingAssociation
          ? { replaceExistingAssociation: true }
          : {}),
      });

      createProjectInFlightRef.current = false;
      if (activePageIdRef.current !== reqPageId) return false;
      setIsCreatingJiraProject(false);

      if (!res.ok) {
        setCreationError(res.error);
        if (res.record) setProjectCreationRecord(res.record);
        return false;
      }
      setProjectCreationRecord(res.record);
      setRecoveredExistingProject(res.recoveredExisting);
      applyCreatedAssociation(res.association, res.metadata);
      return true;
    },
    [applyCreatedAssociation, isGlobalMode],
  );

  const retryProjectSetup = useCallback(async (): Promise<boolean> => {
    const reqPageId = activePageIdRef.current;
    if (!reqPageId || createProjectInFlightRef.current) return false;
    createProjectInFlightRef.current = true;
    setIsRetryingProjectSetup(true);
    setCreationError(null);

    const res = await retryJiraProjectSetup(
      isGlobalMode ? { pageId: reqPageId } : undefined,
    );

    createProjectInFlightRef.current = false;
    if (activePageIdRef.current !== reqPageId) return false;
    setIsRetryingProjectSetup(false);

    if (!res.ok) {
      setCreationError(res.error);
      if (res.record) setProjectCreationRecord(res.record);
      return false;
    }
    setProjectCreationRecord(res.record);
    applyCreatedAssociation(res.association, res.metadata);
    return true;
  }, [applyCreatedAssociation, isGlobalMode]);

  return {
    readiness,
    site,
    accessibleSites,
    association,
    permissions,
    warnings,
    checkedAt,
    invalidatedAssociation,
    dismissInvalidatedAssociation: () => setInvalidatedAssociation(null),
    projects,
    selectedProjectMetadata,
    isLoadingStatus,
    isDiscoveringProjects,
    isLoadingMetadata,
    isSavingProject,
    error,
    deliveryPlan,
    latestDeliveryPlan,
    deliveryPlanHistory,
    sourceReadiness,
    isLoadingPlan,
    isGeneratingPlan,
    isSavingPlanMutation,
    viewingHistoricalPlan,
    reusedCachedPlan,
    planError,
    planWarnings,
    isCreatingJiraIssues,
    lastCreationResult,
    traceability,
    isLoadingTraceability,
    isRefreshingStatuses,
    statusRefreshWarnings,
    impactSnapshot,
    syncHistory,
    hasSourceChanges,
    detectedSourceChanges,
    isLoadingChangeImpact,
    isAnalyzingImpact,
    isDecidingProposal,
    isApplyingSync,
    lastSyncResult,
    projectCreationRecord,
    initialProjectConfig,
    reusedLegacyBlueprint,
    creationOptions,
    leadSearchResults,
    leadSearchRestrictedToSelf,
    leadSearchNote,
    keyCheckResult,
    isLoadingCreationOptions,
    isSearchingLeads,
    isCheckingKey,
    isSavingProjectDraft,
    isValidatingProjectCreation,
    isCreatingJiraProject,
    isRetryingProjectSetup,
    creationError,
    recoveredExistingProject,
    refreshProjectCreationState,
    loadProjectCreationOptions,
    searchProjectLeads,
    checkProjectKey,
    saveProjectDraft,
    validateProjectCreation,
    createNewJiraProject,
    retryProjectSetup,
    dismissCreationError: () => setCreationError(null),
    refreshConnectionStatus,
    searchProjects,
    inspectProject,
    saveProject,
    disconnectProject,
    dismissError: () => setError(null),
    refreshDeliveryPlan,
    generateDeliveryPlan,
    updateWorkItem,
    bulkUpdateReview,
    viewPlanVersion,
    dismissPlanError: () => setPlanError(null),
    clearPlanWarnings: () => setPlanWarnings([]),
    createJiraIssues,
    refreshTraceability,
    refreshIssueStatuses,
    refreshChangeImpact,
    analyzeChangeImpact,
    decideImpactProposal,
    applyApprovedUpdates,
  };
}
