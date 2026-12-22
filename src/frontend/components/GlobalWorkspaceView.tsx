import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAppSettings } from '../hooks/useAppSettings';
import { useAppStatus } from '../hooks/useAppStatus';
import { useCurrentPage } from '../hooks/useCurrentPage';
import { useDesignSpecification } from '../hooks/useDesignSpecification';
import { useEngineeringPublication } from '../hooks/useEngineeringPublication';
import { useEngineeringSpecification } from '../hooks/useEngineeringSpecification';
import { useJiraIntegration } from '../hooks/useJiraIntegration';
import { useLensPublication } from '../hooks/useLensPublication';
import { useQaSpecification } from '../hooks/useQaSpecification';
import { useRequirementsExtraction } from '../hooks/useRequirementsExtraction';
import { useRequirementsIntelligence } from '../hooks/useRequirementsIntelligence';
import { useSelectablePrds } from '../hooks/useSelectablePrds';
import { useToast } from '../hooks/useToast';
import { useWorkspaceRoute } from '../hooks/useWorkspaceRoute';
import { HelpCentrePage } from '../pages/HelpCentrePage';
import { SettingsPage } from '../pages/SettingsPage';
import { WelcomePage } from '../pages/WelcomePage';
import {
  fetchWorkspaceBundle,
  isRovoCoordinatorEnabled,
  openPublishedConfluencePage,
  openRovoCoordinator,
} from '../services/forgeBridgeService';
import type {
  ConfluenceErrorCode,
  ConfluencePageError,
  WorkspaceBundleResult,
  WorkspaceSectionId,
} from '../types';
import {
  AdsButton,
  AdsConfirmDialog,
  AdsEmptyState,
  AdsLozenge,
  AdsSectionMessage,
  AdsToastRegion,
  AdsWorkspaceSkeleton,
} from './ads';
import { CurrentPrdSection } from './CurrentPrdSection';
import { PrdExecutionMapSection } from './execution-map/PrdExecutionMapSection';
import { GlobalAppBar } from './GlobalAppBar';
import { JiraDeliverySection, type JiraSubTabId } from './JiraDeliverySection';
import { PrdSelectorPanel } from './PrdSelectorPanel';
import { PublicationsSection } from './PublicationsSection';
import { RequirementsExtractionSection } from './RequirementsExtractionSection';
import { RequirementsIntelligenceSection } from './RequirementsIntelligenceSection';
import {
  TeamLensesSection,
  type ActiveTeamLens,
} from './TeamLensesSection';
import { WorkspaceOverviewSection } from './WorkspaceOverviewSection';
import { WorkspacePrdHeader } from './WorkspacePrdHeader';
import {
  WorkspaceSidebar,
  type SidebarNavGroup,
} from './WorkspaceSidebar';

const PAGE_ERROR_HEADINGS: Record<ConfluenceErrorCode, string> = {
  MISSING_PAGE_CONTEXT: 'No Confluence PRD Selected',
  INVALID_PAGE_ID: 'Invalid Confluence Page ID',
  PAGE_ARCHIVED: 'Confluence Page Archived',
  UNSUPPORTED_CONTENT_TYPE: 'Unsupported Confluence Content Type',
  PAGE_NOT_FOUND: 'Confluence Page Not Found',
  PERMISSION_DENIED: 'Access Denied to Confluence Page',
  CONFLUENCE_API_ERROR: 'Unable to Reach Confluence Page',
  INVALID_RESPONSE: 'Unexpected Confluence Response',
  NETWORK_ERROR: 'Network Error Reaching Confluence',
};

interface ActivePrdMeta {
  id: string;
  title: string;
  version: number;
}

interface PrdWorkspaceBodyProps {
  pageId: string;
  section: WorkspaceSectionId;
  isSidebarCollapsed: boolean;
  isOpeningRovo: boolean;
  onToggleSidebarCollapse: () => void;
  onChangeSection: (section: WorkspaceSectionId) => void;
  onRequestReturnHome: () => void;
  onOpenHelpCentre: () => void;
  onOpenAiAgent: () => void;
  onUnsavedDraftChange: (dirty: boolean) => void;
  onActivePrdChange: (meta: ActivePrdMeta | null) => void;
  onNotify: (params: {
    appearance: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
  }) => void;
}

const PrdWorkspaceBody: React.FC<PrdWorkspaceBodyProps> = ({
  pageId,
  section,
  isSidebarCollapsed,
  isOpeningRovo,
  onToggleSidebarCollapse,
  onChangeSection,
  onRequestReturnHome,
  onOpenHelpCentre,
  onOpenAiAgent,
  onUnsavedDraftChange,
  onActivePrdChange,
  onNotify,
}) => {
  const [focusedRequirementId, setFocusedRequirementId] = useState<
    string | null
  >(null);
  const [focusedFindingId, setFocusedFindingId] = useState<string | null>(null);
  const [selectedTeamLens, setSelectedTeamLens] =
    useState<ActiveTeamLens>('engineering');
  const [requestedJiraTab, setRequestedJiraTab] = useState<{
    tab: JiraSubTabId;
    nonce: number;
  } | null>(null);

  const {
    status: pageStatus,
    page,
    context: pageContext,
    error: pageError,
    isRefreshing: isRefreshingPage,
    refreshPage,
    syncPageData,
  } = useCurrentPage({
    mode: 'global-page',
    pageId,
  });

  const [workspaceBundle, setWorkspaceBundle] = useState<Extract<
    WorkspaceBundleResult,
    { ok: true }
  > | null>(null);
  const [isLoadingBundle, setIsLoadingBundle] = useState(false);
  const [bundleError, setBundleError] = useState<ConfluencePageError | null>(
    null,
  );
  const bundleRequestSeqRef = useRef(0);

  const loadWorkspaceBundle = useCallback(async () => {
    if (!pageId || page?.id !== pageId) {
      return;
    }
    const seq = ++bundleRequestSeqRef.current;
    setIsLoadingBundle(true);
    setBundleError(null);
    const res = await fetchWorkspaceBundle({ pageId });
    if (bundleRequestSeqRef.current !== seq) {
      return;
    }
    setIsLoadingBundle(false);
    if (!res.ok) {
      setBundleError(res.error);
      return;
    }
    setWorkspaceBundle(res);
  }, [pageId, page?.id]);

  useEffect(() => {
    bundleRequestSeqRef.current += 1;
    setWorkspaceBundle(null);
    setBundleError(null);
    if (!pageId || page?.id !== pageId) {
      setIsLoadingBundle(false);
      return;
    }
    void loadWorkspaceBundle();
    return () => {
      bundleRequestSeqRef.current += 1;
    };
  }, [pageId, page?.id, loadWorkspaceBundle]);

  const {
    analysis,
    isLoadingSaved,
    isAnalysing,
    isRetrying: isRetryingExtraction,
    isPollDegraded: isExtractionPollDegraded,
    jobStatus: extractionJobStatus,
    jobStartedAt: extractionJobStartedAt,
    error: extractionError,
    reusedCached,
    analyse,
    dismissError,
  } = useRequirementsExtraction({
    page,
    isGlobalMode: true,
    targetPageId: pageId,
    onPageSynced: syncPageData,
    disableAutoFetch: true,
    preloaded: workspaceBundle?.extraction ?? null,
  });

  const {
    intelligence,
    latestIntelligence,
    history: intelligenceHistory,
    currentExtractionId,
    isLoadingSaved: isLoadingIntelligence,
    isAnalysing: isAnalysingIntelligence,
    isRetrying: isRetryingIntelligence,
    isPollDegraded: isIntelligencePollDegraded,
    jobStatus: intelligenceJobStatus,
    jobStartedAt: intelligenceJobStartedAt,
    updatingFindingId,
    viewingHistoricalVersion,
    error: intelligenceError,
    reusedCached: reusedCachedIntelligence,
    analyse: analyseIntelligence,
    updateFindingStatus,
    viewVersion: viewIntelligenceVersion,
    dismissError: dismissIntelligenceError,
  } = useRequirementsIntelligence({
    page,
    extractionAnalysis: analysis,
    isGlobalMode: true,
    targetPageId: pageId,
    onPageSynced: syncPageData,
    disableAutoFetch: true,
    preloaded: workspaceBundle?.intelligence ?? null,
  });

  const {
    specification: engineeringSpec,
    history: engineeringSpecHistory,
    currentExtractionId: engSpecCurrentExtractionId,
    currentIntelligenceAnalysisId,
    unresolvedHighSeverityCount,
    isLoadingSaved: isLoadingEngSpec,
    isGenerating: isGeneratingEngSpec,
    isRetrying: isRetryingEngSpec,
    isPollDegraded: isEngSpecPollDegraded,
    jobStatus: engSpecJobStatus,
    jobStartedAt: engSpecJobStartedAt,
    isSavingMutation: isSavingEngSpecMutation,
    viewingHistoricalVersion: viewingHistoricalEngSpec,
    error: engSpecError,
    reusedCached: reusedCachedEngSpec,
    generate: generateEngineeringSpec,
    editItem: editEngineeringSpecItem,
    decideRecommendation: decideEngineeringRecommendation,
    upsertClarification: upsertEngineeringClarification,
    updateReviewStatus: updateEngineeringSpecReview,
    viewVersion: viewEngineeringSpecVersion,
    dismissError: dismissEngSpecError,
  } = useEngineeringSpecification({
    page,
    extractionAnalysis: analysis,
    intelligenceAnalysis: latestIntelligence,
    isGlobalMode: true,
    targetPageId: pageId,
    onPageSynced: syncPageData,
    disableAutoFetch: true,
    preloaded: workspaceBundle?.engineeringSpec ?? null,
  });

  const {
    publication: engPublication,
    effectiveStatus: engPublicationStatus,
    eligibility: engPublicationEligibility,
    isLoadingStatus: isLoadingEngPublication,
    isPublishing: isPublishingEngSpec,
    lastSuccessAction: engPublicationSuccessAction,
    recoveredFromConfluence: engPublicationRecovered,
    error: engPublicationError,
    refreshStatus: refreshEngPublicationStatus,
    publishNew: publishEngSpec,
    updatePublished: updatePublishedEngSpec,
    dismissError: dismissEngPublicationError,
  } = useEngineeringPublication({
    page,
    specification: engineeringSpec,
    isGlobalMode: true,
    targetPageId: pageId,
    onPageSynced: syncPageData,
    disableAutoFetch: true,
    preloaded: workspaceBundle?.engPublication ?? null,
  });

  const {
    specification: designSpec,
    history: designSpecHistory,
    currentExtractionId: designSpecCurrentExtractionId,
    currentIntelligenceAnalysisId: designSpecCurrentIntelligenceId,
    isLoadingSaved: isLoadingDesignSpec,
    isGenerating: isGeneratingDesignSpec,
    isRetrying: isRetryingDesignSpec,
    isPollDegraded: isDesignPollDegraded,
    jobStatus: designJobStatus,
    jobStartedAt: designJobStartedAt,
    isSavingMutation: isSavingDesignMutation,
    viewingHistoricalVersion: viewingHistoricalDesignSpec,
    error: designSpecError,
    reusedCached: reusedCachedDesignSpec,
    generate: generateDesignSpec,
    editItem: editDesignSpecItem,
    decideRecommendation: decideDesignRecommendation,
    resolveOpenQuestion: resolveDesignOpenQuestion,
    upsertClarification: upsertDesignClarification,
    updateReviewStatus: updateDesignSpecReview,
    viewVersion: viewDesignSpecVersion,
    dismissError: dismissDesignSpecError,
  } = useDesignSpecification({
    page,
    extractionAnalysis: analysis,
    intelligenceAnalysis: latestIntelligence,
    isGlobalMode: true,
    targetPageId: pageId,
    onPageSynced: syncPageData,
    disableAutoFetch: true,
    preloaded: workspaceBundle?.designSpec ?? null,
  });

  const {
    publication: designPublication,
    effectiveStatus: designPublicationStatus,
    eligibility: designPublicationEligibility,
    isLoadingStatus: isLoadingDesignPublication,
    isPublishing: isPublishingDesignSpec,
    lastSuccessAction: designPublicationSuccessAction,
    recoveredFromConfluence: designPublicationRecovered,
    error: designPublicationError,
    refreshStatus: refreshDesignPublicationStatus,
    publishNew: publishDesignSpec,
    updatePublished: updatePublishedDesignSpec,
    dismissError: dismissDesignPublicationError,
  } = useLensPublication({
    lens: 'design',
    page,
    specification: designSpec,
    isGlobalMode: true,
    targetPageId: pageId,
    onPageSynced: syncPageData,
    disableAutoFetch: true,
    preloaded: workspaceBundle?.designPublication ?? null,
  });

  const {
    specification: qaSpec,
    history: qaSpecHistory,
    currentExtractionId: qaSpecCurrentExtractionId,
    currentIntelligenceAnalysisId: qaSpecCurrentIntelligenceId,
    isLoadingSaved: isLoadingQaSpec,
    isGenerating: isGeneratingQaSpec,
    isRetrying: isRetryingQaSpec,
    isPollDegraded: isQaPollDegraded,
    jobStatus: qaJobStatus,
    jobStartedAt: qaJobStartedAt,
    isSavingMutation: isSavingQaMutation,
    viewingHistoricalVersion: viewingHistoricalQaSpec,
    error: qaSpecError,
    reusedCached: reusedCachedQaSpec,
    generate: generateQaSpec,
    editItem: editQaSpecItem,
    decideRecommendation: decideQaRecommendation,
    resolveOpenQuestion: resolveQaOpenQuestion,
    upsertClarification: upsertQaClarification,
    updateReviewStatus: updateQaSpecReview,
    viewVersion: viewQaSpecVersion,
    dismissError: dismissQaSpecError,
  } = useQaSpecification({
    page,
    extractionAnalysis: analysis,
    intelligenceAnalysis: latestIntelligence,
    isGlobalMode: true,
    targetPageId: pageId,
    onPageSynced: syncPageData,
    disableAutoFetch: true,
    preloaded: workspaceBundle?.qaSpec ?? null,
  });

  const {
    publication: qaPublication,
    effectiveStatus: qaPublicationStatus,
    eligibility: qaPublicationEligibility,
    isLoadingStatus: isLoadingQaPublication,
    isPublishing: isPublishingQaSpec,
    lastSuccessAction: qaPublicationSuccessAction,
    recoveredFromConfluence: qaPublicationRecovered,
    error: qaPublicationError,
    refreshStatus: refreshQaPublicationStatus,
    publishNew: publishQaSpec,
    updatePublished: updatePublishedQaSpec,
    dismissError: dismissQaPublicationError,
  } = useLensPublication({
    lens: 'qa',
    page,
    specification: qaSpec,
    isGlobalMode: true,
    targetPageId: pageId,
    onPageSynced: syncPageData,
    disableAutoFetch: true,
    preloaded: workspaceBundle?.qaPublication ?? null,
  });

  const jiraSpecVersionsKey = [
    engineeringSpec?.specificationId,
    engineeringSpec?.review.status,
    designSpec?.specificationId,
    designSpec?.review.status,
    qaSpec?.specificationId,
    qaSpec?.review.status,
  ]
    .filter(Boolean)
    .join('|');

  const jiraIntegration = useJiraIntegration({
    page,
    isGlobalMode: true,
    targetPageId: pageId,
    specVersionsKey: jiraSpecVersionsKey,
    disableAutoFetch: true,
    preloaded: workspaceBundle?.jira ?? null,
  });

  // Check connected Jira project existence once per Jira tab load.
  // Skip the initial duplicate call when the workspace bundle just checked it
  // for this page load while already on the Jira tab.
  const jiraTabCheckRef = useRef<{ pageId: string | null; checkedOnEntry: boolean }>({
    pageId: null,
    checkedOnEntry: false,
  });
  const wasOnJiraTabRef = useRef(false);
  useEffect(() => {
    const isOnJira = section === 'jira';
    const enteringJira = isOnJira && !wasOnJiraTabRef.current;
    wasOnJiraTabRef.current = isOnJira;

    if (!pageId || page?.id !== pageId) {
      jiraTabCheckRef.current = { pageId: null, checkedOnEntry: false };
      return;
    }

    if (jiraTabCheckRef.current.pageId !== pageId) {
      jiraTabCheckRef.current = {
        pageId,
        checkedOnEntry: Boolean(isOnJira && workspaceBundle?.jira?.connection),
      };
      if (isOnJira && workspaceBundle?.jira?.connection) {
        return;
      }
    }

    if (enteringJira && workspaceBundle?.jira?.connection) {
      jiraTabCheckRef.current.checkedOnEntry = true;
      void jiraIntegration.refreshConnectionStatus();
    }
  }, [section, pageId, page?.id, workspaceBundle?.jira?.connection]);

  const handleNavigateToRequirement = useCallback(
    (requirementId: string) => {
      onChangeSection('requirements');
      setFocusedRequirementId(requirementId);
    },
    [onChangeSection],
  );

  const handleNavigateToFinding = useCallback(
    (findingId: string) => {
      onChangeSection('intelligence');
      setFocusedFindingId(findingId);
    },
    [onChangeSection],
  );

  const handleOverviewNavigate = useCallback(
    (
      target: WorkspaceSectionId,
      options?: { teamLens?: ActiveTeamLens | 'team-hub' },
    ) => {
      if (
        target === 'team-lenses' &&
        (options?.teamLens === 'engineering' ||
          options?.teamLens === 'design' ||
          options?.teamLens === 'qa')
      ) {
        setSelectedTeamLens(options.teamLens);
      }
      onChangeSection(target);
    },
    [onChangeSection],
  );

  useEffect(() => {
    if (page && page.id === pageId) {
      onActivePrdChange({
        id: page.id,
        title: page.title,
        version: page.version.number,
      });
    } else {
      onActivePrdChange(null);
    }
    return () => {
      onActivePrdChange(null);
    };
  }, [page, pageId, onActivePrdChange]);

  const handleExecutionMapNavigate = useCallback(
    (
      target: WorkspaceSectionId,
      options?: {
        teamLens?: 'engineering' | 'design' | 'qa';
        requirementId?: string;
        findingId?: string;
        jiraSubTab?: JiraSubTabId;
      },
    ) => {
      if (target === 'requirements' && options?.requirementId) {
        setFocusedRequirementId(options.requirementId);
      }
      if (target === 'intelligence' && options?.findingId) {
        setFocusedFindingId(options.findingId);
      }
      if (target === 'team-lenses' && options?.teamLens) {
        setSelectedTeamLens(options.teamLens);
      }
      if (target === 'jira' && options?.jiraSubTab) {
        setRequestedJiraTab((prev) => ({
          tab: options.jiraSubTab!,
          nonce: (prev?.nonce ?? 0) + 1,
        }));
      }
      onChangeSection(target);
    },
    [onChangeSection],
  );

  const executionMapRefreshSignature = [
    page?.id ?? '',
    page?.version.number ?? '',
    analysis?.analyzedAt ?? '',
    latestIntelligence?.analysisId ?? '',
    latestIntelligence?.findings.map((f) => `${f.id}:${f.status}`).join(',') ?? '',
    engineeringSpec?.specificationId ?? '',
    engineeringSpec?.lastUpdatedAt ?? '',
    engineeringSpec?.review.status ?? '',
    designSpec?.specificationId ?? '',
    designSpec?.lastUpdatedAt ?? '',
    designSpec?.review.status ?? '',
    qaSpec?.specificationId ?? '',
    qaSpec?.lastUpdatedAt ?? '',
    qaSpec?.review.status ?? '',
    engPublicationStatus,
    engPublication?.publishedPageVersion ?? '',
    designPublicationStatus,
    designPublication?.publishedPageVersion ?? '',
    qaPublicationStatus,
    qaPublication?.publishedPageVersion ?? '',
    jiraIntegration.association?.updatedAt ?? '',
    jiraIntegration.deliveryPlan?.lastUpdatedAt ?? '',
    jiraIntegration.traceability?.summary.createdIssuesCount ?? 0,
    jiraIntegration.traceability?.lastStatusRefreshAt ?? '',
    jiraIntegration.impactSnapshot?.snapshotId ?? '',
  ].join('|');

  if (pageStatus === 'loading' || pageStatus === 'idle') {
    return (
      <AdsWorkspaceSkeleton
        title="Loading Confluence PRD Workspace..."
        description={`Verifying Confluence access for page ${pageId} and loading saved requirements, intelligence findings, specifications, and publication history.`}
      />
    );
  }

  if (pageStatus === 'error' && pageError) {
    return (
      <section className="ads-surface ads-error-panel" role="alert">
        <AdsEmptyState
          icon="error"
          heading={PAGE_ERROR_HEADINGS[pageError.code]}
          description={pageError.message}
          meta={
            <div className="ads-inline-meta">
              <span>
                Requested Page ID: <code>{pageId}</code>
              </span>
              {typeof pageError.httpStatus === 'number' && (
                <AdsLozenge appearance="removed">
                  HTTP {pageError.httpStatus}
                </AdsLozenge>
              )}
            </div>
          }
          primaryAction={
            pageError.retryable ? (
              <AdsButton
                appearance="primary"
                iconBefore="refresh"
                isLoading={isRefreshingPage}
                onClick={() => void refreshPage()}
              >
                {isRefreshingPage ? 'Retrying...' : 'Retry'}
              </AdsButton>
            ) : (
              <AdsButton appearance="primary" onClick={onRequestReturnHome}>
                Back to workspaces
              </AdsButton>
            )
          }
          secondaryAction={
            <>
              {pageError.retryable && (
                <AdsButton appearance="default" onClick={onRequestReturnHome}>
                  Back to workspaces
                </AdsButton>
              )}
            </>
          }
        />
      </section>
    );
  }

  const requirementCount = analysis?.extraction.requirements.length ?? null;
  const findingCount = intelligence?.analysisSummary.totalFindings ?? null;

  const isExtractionStale = Boolean(
    page && analysis && analysis.pageVersion !== page.version.number,
  );
  const freshnessLabel = page?.body.isEmpty
    ? 'Empty source'
    : !analysis
      ? 'Not analysed'
      : isExtractionStale
        ? `Stale (analysed v${analysis.pageVersion})`
        : `Up to date (v${page?.version.number ?? ''})`;
  const freshnessPillClass = page?.body.isEmpty
    ? 'status-pill--warning'
    : !analysis
      ? 'status-pill--neutral'
      : isExtractionStale
        ? 'status-pill--warning'
        : 'status-pill--success';

  const allPubStatuses = [
    engPublicationStatus,
    designPublicationStatus,
    qaPublicationStatus,
  ];
  const publishedCount = allPubStatuses.filter(
    (s) => s === 'published' || s === 'update_available',
  ).length;
  const pubStatusBadge = allPubStatuses.includes('failed')
    ? 'Failed'
    : allPubStatuses.includes('update_available')
      ? 'Update'
      : publishedCount > 1
        ? `Published (${publishedCount})`
        : publishedCount === 1
          ? 'Published'
          : null;

  const navGroups: SidebarNavGroup[] = [
    {
      heading: 'Workspace',
      items: [
        {
          key: 'overview',
          section: 'overview',
          label: 'Overview',
          icon: 'overview',
        },
        {
          key: 'current-prd',
          section: 'current-prd',
          label: 'Current PRD',
          icon: 'page',
          badge: page ? `v${page.version.number}` : null,
        },
        {
          key: 'requirements',
          section: 'requirements',
          label: 'Requirements',
          icon: 'list',
          badge: requirementCount !== null ? String(requirementCount) : null,
        },
        {
          key: 'intelligence',
          section: 'intelligence',
          label: 'Intelligence',
          icon: 'discovery',
          badge: findingCount !== null ? String(findingCount) : null,
        },
      ],
    },
    {
      heading: 'Insights',
      items: [
        {
          key: 'execution-map',
          section: 'execution-map',
          label: 'PRD Execution Map',
          icon: 'network',
          badge: jiraIntegration.hasSourceChanges ? 'Impact' : null,
        },
        {
          key: 'ai-agent',
          label: 'AI Agent',
          icon: 'sparkle',
          disabled: isOpeningRovo,
          onClick: onOpenAiAgent,
        },
      ],
    },
    {
      heading: 'Specification',
      items: [
        {
          key: 'team-lenses',
          section: 'team-lenses',
          label: 'Team Lenses',
          icon: 'layers',
        },
      ],
    },
    {
      heading: 'Output',
      items: [
        {
          key: 'publications',
          section: 'publications',
          label: 'Publications',
          icon: 'publish',
          badge: pubStatusBadge,
        },
        {
          key: 'jira',
          section: 'jira',
          label: 'Jira',
          icon: 'layers',
          badge: jiraIntegration.hasSourceChanges
            ? 'Impact'
            : jiraIntegration.association
              ? jiraIntegration.association.projectKey
              : null,
        },
      ],
    },
  ];

  return (
    <div
      className={`ads-workspace-layout${
        isSidebarCollapsed ? ' ads-workspace-layout--collapsed' : ''
      }`}
    >
      <WorkspaceSidebar
        groups={navGroups}
        activeSection={section}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={onToggleSidebarCollapse}
        onSelectSection={onChangeSection}
      />

      <div className="ads-workspace-content">
        {page && section !== 'execution-map' && (
          <WorkspacePrdHeader
            page={page}
            context={pageContext}
            analysis={analysis}
            intelligence={latestIntelligence}
            specification={engineeringSpec}
            designSpec={designSpec}
            qaSpec={qaSpec}
            currentExtractionId={engSpecCurrentExtractionId ?? currentExtractionId}
            currentIntelligenceAnalysisId={currentIntelligenceAnalysisId}
            publicationStatus={engPublicationStatus}
            onReturnToWorkspaces={onRequestReturnHome}
            onOpenOriginalPage={(url) => void openPublishedConfluencePage(url)}
          />
        )}

        {bundleError && (
          <AdsSectionMessage
            appearance="error"
            title="Unable to Load Workspace Data"
            actions={
              <AdsButton
                appearance="default"
                spacing="compact"
                iconBefore="refresh"
                isLoading={isLoadingBundle}
                onClick={() => void loadWorkspaceBundle()}
              >
                {isLoadingBundle ? 'Retrying...' : 'Retry'}
              </AdsButton>
            }
          >
            {bundleError.message}
          </AdsSectionMessage>
        )}

        <div hidden={section !== 'overview'}>
          <WorkspaceOverviewSection
            page={page}
            analysis={analysis}
            intelligence={latestIntelligence}
            specification={engineeringSpec}
            currentExtractionId={engSpecCurrentExtractionId ?? currentExtractionId}
            currentIntelligenceAnalysisId={currentIntelligenceAnalysisId}
            publication={engPublication}
            publicationStatus={engPublicationStatus}
            publicationEligibility={engPublicationEligibility}
            isLoadingSaved={isLoadingSaved}
            isLoadingIntelligence={isLoadingIntelligence}
            isLoadingEngSpec={isLoadingEngSpec}
            isLoadingPublication={isLoadingEngPublication}
            isAnalysingExtraction={isAnalysing}
            extractionJobStatus={extractionJobStatus}
            extractionJobStartedAt={extractionJobStartedAt}
            onStartExtraction={(options) => void analyse(options)}
            isAnalysingIntelligence={isAnalysingIntelligence}
            intelligenceJobStatus={intelligenceJobStatus}
            intelligenceJobStartedAt={intelligenceJobStartedAt}
            onStartIntelligence={(options) => void analyseIntelligence(options)}
            isGeneratingEngSpec={isGeneratingEngSpec}
            engSpecJobStatus={engSpecJobStatus}
            engSpecJobStartedAt={engSpecJobStartedAt}
            unresolvedHighSeverityCount={unresolvedHighSeverityCount}
            onStartEngSpec={(options) => void generateEngineeringSpec(options)}
            isPublishing={isPublishingEngSpec}
            designSpec={designSpec}
            qaSpec={qaSpec}
            isLoadingDesignSpec={isLoadingDesignSpec}
            isLoadingQaSpec={isLoadingQaSpec}
            isGeneratingDesignSpec={isGeneratingDesignSpec}
            isGeneratingQaSpec={isGeneratingQaSpec}
            designPublicationStatus={designPublicationStatus}
            qaPublicationStatus={qaPublicationStatus}
            jiraAssociation={jiraIntegration.association}
            jiraDeliveryPlan={jiraIntegration.deliveryPlan}
            jiraHasSourceChanges={jiraIntegration.hasSourceChanges}
            isLoadingJira={jiraIntegration.isLoadingStatus}
            onNavigateSection={handleOverviewNavigate}
            onOpenOriginalPage={(url) => void openPublishedConfluencePage(url)}
          />
        </div>

        <div hidden={section !== 'current-prd'}>
          <CurrentPrdSection
            status={pageStatus}
            page={page}
            context={pageContext}
            error={pageError}
            isRefreshing={isRefreshingPage}
            sourceFreshnessLabel={freshnessLabel}
            sourceFreshnessPillClass={freshnessPillClass}
            analyzedPageVersion={analysis?.pageVersion ?? null}
            isAnalysisStale={isExtractionStale}
            onOpenRequirements={() => onChangeSection('requirements')}
            onOpenOriginalPage={(url) => void openPublishedConfluencePage(url)}
            onRefresh={() => void refreshPage()}
          />
        </div>

        <div hidden={section !== 'requirements'}>
          <RequirementsExtractionSection
            pageStatus={pageStatus}
            page={page}
            analysis={analysis}
            isLoadingSaved={isLoadingSaved}
            isAnalysing={isAnalysing}
            isRetrying={isRetryingExtraction}
            isPollDegraded={isExtractionPollDegraded}
            jobStatus={extractionJobStatus}
            jobStartedAt={extractionJobStartedAt}
            isRefreshingPage={isRefreshingPage}
            reusedCached={reusedCached}
            error={extractionError}
            focusedRequirementId={focusedRequirementId}
            onClearFocusedRequirement={() => setFocusedRequirementId(null)}
            onAnalyse={(options) => void analyse(options)}
            onRefreshSource={() => void refreshPage()}
            onDismissError={dismissError}
            onOpenHelpCentre={onOpenHelpCentre}
            jiraTraceability={jiraIntegration.traceability}
            onOpenJiraSection={() => onChangeSection('jira')}
            onOpenJiraIssueUrl={(url) => void openPublishedConfluencePage(url)}
          />
        </div>

        <div hidden={section !== 'intelligence'}>
          <RequirementsIntelligenceSection
            pageStatus={pageStatus}
            page={page}
            extractionAnalysis={analysis}
            intelligence={intelligence}
            history={intelligenceHistory}
            currentExtractionId={currentExtractionId}
            isLoadingSaved={isLoadingIntelligence}
            isAnalysing={isAnalysingIntelligence}
            isRetrying={isRetryingIntelligence}
            isPollDegraded={isIntelligencePollDegraded}
            jobStatus={intelligenceJobStatus}
            jobStartedAt={intelligenceJobStartedAt}
            isRefreshingPage={isRefreshingPage}
            updatingFindingId={updatingFindingId}
            viewingHistoricalVersion={viewingHistoricalVersion}
            reusedCached={reusedCachedIntelligence}
            error={intelligenceError}
            focusedFindingId={focusedFindingId}
            onClearFocusedFinding={() => setFocusedFindingId(null)}
            onAnalyse={(options) => void analyseIntelligence(options)}
            onRefreshSource={() => void refreshPage()}
            onUpdateFindingStatus={updateFindingStatus}
            onNavigateToRequirement={handleNavigateToRequirement}
            onViewVersion={(analysisId) =>
              void viewIntelligenceVersion(analysisId)
            }
            onDismissError={dismissIntelligenceError}
            onOpenHelpCentre={onOpenHelpCentre}
            onNotify={onNotify}
          />
        </div>

        {section === 'execution-map' && (
          <PrdExecutionMapSection
            pageId={page?.id ?? pageId}
            isActive={section === 'execution-map'}
            refreshSignature={executionMapRefreshSignature}
            sources={{
              page,
              analysis,
              intelligence: latestIntelligence,
              engineeringSpec,
              designSpec,
              qaSpec,
              engPublication,
              designPublication,
              qaPublication,
              deliveryPlan: jiraIntegration.deliveryPlan,
              traceability: jiraIntegration.traceability,
              impactSnapshot: jiraIntegration.impactSnapshot,
            }}
            onNavigateSection={handleExecutionMapNavigate}
            onOpenExternalUrl={(url) => void openPublishedConfluencePage(url)}
          />
        )}

        <div hidden={section !== 'team-lenses'}>
          <TeamLensesSection
            pageStatus={pageStatus}
            page={page}
            extractionAnalysis={analysis}
            intelligenceAnalysis={latestIntelligence}
            specification={engineeringSpec}
            history={engineeringSpecHistory}
            currentExtractionId={
              engSpecCurrentExtractionId ?? currentExtractionId
            }
            currentIntelligenceAnalysisId={currentIntelligenceAnalysisId}
            unresolvedHighSeverityCount={unresolvedHighSeverityCount}
            isLoadingSaved={isLoadingEngSpec}
            isGenerating={isGeneratingEngSpec}
            isRetrying={isRetryingEngSpec}
            isPollDegraded={isEngSpecPollDegraded}
            jobStatus={engSpecJobStatus}
            jobStartedAt={engSpecJobStartedAt}
            isSavingMutation={isSavingEngSpecMutation}
            isRefreshingPage={isRefreshingPage}
            viewingHistoricalVersion={viewingHistoricalEngSpec}
            reusedCached={reusedCachedEngSpec}
            error={engSpecError}
            onGenerate={(options) => void generateEngineeringSpec(options)}
            onRefreshSource={() => void refreshPage()}
            onEditItem={editEngineeringSpecItem}
            onDecideRecommendation={decideEngineeringRecommendation}
            onUpsertClarification={upsertEngineeringClarification}
            onUpdateReviewStatus={updateEngineeringSpecReview}
            onViewVersion={(specId) => void viewEngineeringSpecVersion(specId)}
            onNavigateToRequirement={handleNavigateToRequirement}
            onNavigateToFinding={handleNavigateToFinding}
            onDismissError={dismissEngSpecError}
            publication={engPublication}
            publicationStatus={engPublicationStatus}
            publicationEligibility={engPublicationEligibility}
            isLoadingPublication={isLoadingEngPublication}
            isPublishing={isPublishingEngSpec}
            publicationSuccessAction={engPublicationSuccessAction}
            publicationRecoveredFromConfluence={engPublicationRecovered}
            publicationError={engPublicationError}
            onPublishNew={publishEngSpec}
            onUpdatePublished={updatePublishedEngSpec}
            onRefreshPublicationStatus={() =>
              void refreshEngPublicationStatus()
            }
            onDismissPublicationError={dismissEngPublicationError}
            designSpec={designSpec}
            designHistory={designSpecHistory}
            designCurrentExtractionId={
              designSpecCurrentExtractionId ?? currentExtractionId
            }
            designCurrentIntelligenceAnalysisId={
              designSpecCurrentIntelligenceId ?? currentIntelligenceAnalysisId
            }
            isLoadingDesignSpec={isLoadingDesignSpec}
            isGeneratingDesignSpec={isGeneratingDesignSpec}
            isRetryingDesignSpec={isRetryingDesignSpec}
            isDesignPollDegraded={isDesignPollDegraded}
            designJobStatus={designJobStatus}
            designJobStartedAt={designJobStartedAt}
            isSavingDesignMutation={isSavingDesignMutation}
            viewingHistoricalDesignSpec={viewingHistoricalDesignSpec}
            reusedCachedDesignSpec={reusedCachedDesignSpec}
            designError={designSpecError}
            onGenerateDesignSpec={(options) => void generateDesignSpec(options)}
            onEditDesignItem={editDesignSpecItem}
            onDecideDesignRecommendation={decideDesignRecommendation}
            onResolveDesignOpenQuestion={resolveDesignOpenQuestion}
            onUpsertDesignClarification={upsertDesignClarification}
            onUpdateDesignReviewStatus={updateDesignSpecReview}
            onViewDesignVersion={(specId) => void viewDesignSpecVersion(specId)}
            onDismissDesignError={dismissDesignSpecError}
            designPublication={{
              publication: designPublication,
              publicationStatus: designPublicationStatus,
              publicationEligibility: designPublicationEligibility,
              isLoadingPublication: isLoadingDesignPublication,
              isPublishing: isPublishingDesignSpec,
              publicationSuccessAction: designPublicationSuccessAction,
              publicationRecoveredFromConfluence: designPublicationRecovered,
              publicationError: designPublicationError,
              onPublishNew: publishDesignSpec,
              onUpdatePublished: updatePublishedDesignSpec,
              onRefreshPublicationStatus: () =>
                void refreshDesignPublicationStatus(),
              onDismissPublicationError: dismissDesignPublicationError,
            }}
            qaSpec={qaSpec}
            qaHistory={qaSpecHistory}
            qaCurrentExtractionId={
              qaSpecCurrentExtractionId ?? currentExtractionId
            }
            qaCurrentIntelligenceAnalysisId={
              qaSpecCurrentIntelligenceId ?? currentIntelligenceAnalysisId
            }
            isLoadingQaSpec={isLoadingQaSpec}
            isGeneratingQaSpec={isGeneratingQaSpec}
            isRetryingQaSpec={isRetryingQaSpec}
            isQaPollDegraded={isQaPollDegraded}
            qaJobStatus={qaJobStatus}
            qaJobStartedAt={qaJobStartedAt}
            isSavingQaMutation={isSavingQaMutation}
            viewingHistoricalQaSpec={viewingHistoricalQaSpec}
            reusedCachedQaSpec={reusedCachedQaSpec}
            qaError={qaSpecError}
            onGenerateQaSpec={(options) => void generateQaSpec(options)}
            onEditQaItem={editQaSpecItem}
            onDecideQaRecommendation={decideQaRecommendation}
            onResolveQaOpenQuestion={resolveQaOpenQuestion}
            onUpsertQaClarification={upsertQaClarification}
            onUpdateQaReviewStatus={updateQaSpecReview}
            onViewQaVersion={(specId) => void viewQaSpecVersion(specId)}
            onDismissQaError={dismissQaSpecError}
            qaPublication={{
              publication: qaPublication,
              publicationStatus: qaPublicationStatus,
              publicationEligibility: qaPublicationEligibility,
              isLoadingPublication: isLoadingQaPublication,
              isPublishing: isPublishingQaSpec,
              publicationSuccessAction: qaPublicationSuccessAction,
              publicationRecoveredFromConfluence: qaPublicationRecovered,
              publicationError: qaPublicationError,
              onPublishNew: publishQaSpec,
              onUpdatePublished: updatePublishedQaSpec,
              onRefreshPublicationStatus: () =>
                void refreshQaPublicationStatus(),
              onDismissPublicationError: dismissQaPublicationError,
            }}
            onOpenPublishedPage={(url) => void openPublishedConfluencePage(url)}
            onUnsavedDraftChange={onUnsavedDraftChange}
            activeLens={selectedTeamLens}
            onSelectLens={(nextLens) => {
              setSelectedTeamLens(nextLens);
            }}
            onOpenHelpCentre={onOpenHelpCentre}
            onNotify={onNotify}
          />
        </div>

        <div hidden={section !== 'publications'}>
          <PublicationsSection
            page={page}
            specification={engineeringSpec}
            viewingHistoricalVersion={viewingHistoricalEngSpec}
            publication={engPublication}
            effectiveStatus={engPublicationStatus}
            eligibility={engPublicationEligibility}
            isLoadingStatus={isLoadingEngPublication}
            isPublishing={isPublishingEngSpec}
            lastSuccessAction={engPublicationSuccessAction}
            recoveredFromConfluence={engPublicationRecovered}
            error={engPublicationError}
            onPublishNew={publishEngSpec}
            onUpdatePublished={updatePublishedEngSpec}
            onRefreshStatus={() => void refreshEngPublicationStatus()}
            onDismissError={dismissEngPublicationError}
            onOpenEngineeringLens={() => {
              setSelectedTeamLens('engineering');
              onChangeSection('team-lenses');
            }}
            designPublication={{
              specification: designSpec,
              viewingHistoricalVersion: viewingHistoricalDesignSpec,
              publication: designPublication,
              effectiveStatus: designPublicationStatus,
              eligibility: designPublicationEligibility,
              isLoadingStatus: isLoadingDesignPublication,
              isPublishing: isPublishingDesignSpec,
              lastSuccessAction: designPublicationSuccessAction,
              recoveredFromConfluence: designPublicationRecovered,
              error: designPublicationError,
              onPublishNew: publishDesignSpec,
              onUpdatePublished: updatePublishedDesignSpec,
              onRefreshStatus: () => void refreshDesignPublicationStatus(),
              onDismissError: dismissDesignPublicationError,
            }}
            qaPublication={{
              specification: qaSpec,
              viewingHistoricalVersion: viewingHistoricalQaSpec,
              publication: qaPublication,
              effectiveStatus: qaPublicationStatus,
              eligibility: qaPublicationEligibility,
              isLoadingStatus: isLoadingQaPublication,
              isPublishing: isPublishingQaSpec,
              lastSuccessAction: qaPublicationSuccessAction,
              recoveredFromConfluence: qaPublicationRecovered,
              error: qaPublicationError,
              onPublishNew: publishQaSpec,
              onUpdatePublished: updatePublishedQaSpec,
              onRefreshStatus: () => void refreshQaPublicationStatus(),
              onDismissError: dismissQaPublicationError,
            }}
            onOpenDesignLens={() => {
              setSelectedTeamLens('design');
              onChangeSection('team-lenses');
            }}
            onOpenQaLens={() => {
              setSelectedTeamLens('qa');
              onChangeSection('team-lenses');
            }}
            onOpenPublishedPage={(url) => void openPublishedConfluencePage(url)}
            onOpenHelpCentre={onOpenHelpCentre}
          />
        </div>

        <div hidden={section !== 'jira'}>
          <JiraDeliverySection
            page={page}
            engineeringSpec={engineeringSpec}
            designSpec={designSpec}
            qaSpec={qaSpec}
            readiness={jiraIntegration.readiness}
            site={jiraIntegration.site}
            accessibleSites={jiraIntegration.accessibleSites}
            association={jiraIntegration.association}
            permissions={jiraIntegration.permissions}
            warnings={jiraIntegration.warnings}
            checkedAt={jiraIntegration.checkedAt}
            invalidatedAssociation={jiraIntegration.invalidatedAssociation}
            onDismissInvalidatedAssociation={
              jiraIntegration.dismissInvalidatedAssociation
            }
            projects={jiraIntegration.projects}
            selectedProjectMetadata={jiraIntegration.selectedProjectMetadata}
            isLoadingStatus={jiraIntegration.isLoadingStatus}
            isDiscoveringProjects={jiraIntegration.isDiscoveringProjects}
            isLoadingMetadata={jiraIntegration.isLoadingMetadata}
            isSavingProject={jiraIntegration.isSavingProject}
            error={jiraIntegration.error}
            onRefreshConnectionStatus={() =>
              void jiraIntegration.refreshConnectionStatus()
            }
            onSearchProjects={(q) => void jiraIntegration.searchProjects(q)}
            onInspectProject={(key) => void jiraIntegration.inspectProject(key)}
            onSaveProject={jiraIntegration.saveProject}
            onDisconnectProject={jiraIntegration.disconnectProject}
            onDismissError={jiraIntegration.dismissError}
            onOpenTeamLenses={() => onChangeSection('team-lenses')}
            onOpenExternalUrl={(url) => void openPublishedConfluencePage(url)}
            onOpenHelpCentre={onOpenHelpCentre}
            onNavigateToRequirement={handleNavigateToRequirement}
            onNotify={onNotify}
            extractedRequirements={analysis?.extraction.requirements ?? []}
            deliveryPlan={jiraIntegration.deliveryPlan}
            deliveryPlanHistory={jiraIntegration.deliveryPlanHistory}
            sourceReadiness={jiraIntegration.sourceReadiness}
            isLoadingPlan={jiraIntegration.isLoadingPlan}
            isGeneratingPlan={jiraIntegration.isGeneratingPlan}
            isSavingPlanMutation={jiraIntegration.isSavingPlanMutation}
            viewingHistoricalPlan={jiraIntegration.viewingHistoricalPlan}
            reusedCachedPlan={jiraIntegration.reusedCachedPlan}
            planError={jiraIntegration.planError}
            planWarnings={jiraIntegration.planWarnings}
            isCreatingJiraIssues={jiraIntegration.isCreatingJiraIssues}
            lastCreationResult={jiraIntegration.lastCreationResult}
            onGenerateDeliveryPlan={(opts) =>
              void jiraIntegration.generateDeliveryPlan(opts)
            }
            onUpdateWorkItem={jiraIntegration.updateWorkItem}
            onBulkUpdateReview={jiraIntegration.bulkUpdateReview}
            onViewPlanVersion={(id) => void jiraIntegration.viewPlanVersion(id)}
            onDismissPlanError={jiraIntegration.dismissPlanError}
            onClearPlanWarnings={jiraIntegration.clearPlanWarnings}
            onCreateJiraIssues={jiraIntegration.createJiraIssues}
            traceability={jiraIntegration.traceability}
            isLoadingTraceability={jiraIntegration.isLoadingTraceability}
            isRefreshingStatuses={jiraIntegration.isRefreshingStatuses}
            statusRefreshWarnings={jiraIntegration.statusRefreshWarnings}
            onRefreshIssueStatuses={() =>
              void jiraIntegration.refreshIssueStatuses()
            }
            impactSnapshot={jiraIntegration.impactSnapshot}
            syncHistory={jiraIntegration.syncHistory}
            hasSourceChanges={jiraIntegration.hasSourceChanges}
            detectedSourceChanges={jiraIntegration.detectedSourceChanges}
            isLoadingChangeImpact={jiraIntegration.isLoadingChangeImpact}
            isAnalyzingImpact={jiraIntegration.isAnalyzingImpact}
            isDecidingProposal={jiraIntegration.isDecidingProposal}
            isApplyingSync={jiraIntegration.isApplyingSync}
            lastSyncResult={jiraIntegration.lastSyncResult}
            onAnalyzeChangeImpact={jiraIntegration.analyzeChangeImpact}
            onDecideProposal={jiraIntegration.decideImpactProposal}
            onApplyApprovedUpdates={jiraIntegration.applyApprovedUpdates}
            requestedTab={requestedJiraTab}
            projectCreationRecord={jiraIntegration.projectCreationRecord}
            initialProjectConfig={jiraIntegration.initialProjectConfig}
            reusedLegacyBlueprint={jiraIntegration.reusedLegacyBlueprint}
            creationOptions={jiraIntegration.creationOptions}
            leadSearchResults={jiraIntegration.leadSearchResults}
            leadSearchRestrictedToSelf={jiraIntegration.leadSearchRestrictedToSelf}
            leadSearchNote={jiraIntegration.leadSearchNote}
            keyCheckResult={jiraIntegration.keyCheckResult}
            isLoadingCreationOptions={jiraIntegration.isLoadingCreationOptions}
            isSearchingLeads={jiraIntegration.isSearchingLeads}
            isCheckingKey={jiraIntegration.isCheckingKey}
            isSavingProjectDraft={jiraIntegration.isSavingProjectDraft}
            isValidatingProjectCreation={jiraIntegration.isValidatingProjectCreation}
            isCreatingJiraProject={jiraIntegration.isCreatingJiraProject}
            isRetryingProjectSetup={jiraIntegration.isRetryingProjectSetup}
            creationError={jiraIntegration.creationError}
            recoveredExistingProject={jiraIntegration.recoveredExistingProject}
            onLoadCreationOptions={() =>
              void jiraIntegration.loadProjectCreationOptions()
            }
            onSearchProjectLeads={(q) =>
              void jiraIntegration.searchProjectLeads(q)
            }
            onCheckProjectKey={(key) => void jiraIntegration.checkProjectKey(key)}
            onSaveProjectDraft={jiraIntegration.saveProjectDraft}
            onValidateProjectCreation={jiraIntegration.validateProjectCreation}
            onCreateNewJiraProject={jiraIntegration.createNewJiraProject}
            onRetryProjectSetup={jiraIntegration.retryProjectSetup}
            onDismissCreationError={jiraIntegration.dismissCreationError}
          />
        </div>
      </div>
    </div>
  );
};

export const GlobalWorkspaceView: React.FC = () => {
  const {
    isReady,
    view,
    pageId,
    section,
    setView,
    openWorkspace,
    selectPrd,
    setSection,
  } = useWorkspaceRoute();
  const {
    connectionState,
    overview,
    isRefreshing: isCheckingHealth,
    refreshHealthCheck,
  } = useAppStatus();
  const { toasts, showToast, dismissToast } = useToast();
  const appSettings = useAppSettings({
    enabled: isReady && view === 'settings',
    onNotify: showToast,
  });

  const [hasUnsavedDrafts, setHasUnsavedDrafts] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [activePrdMeta, setActivePrdMeta] = useState<ActivePrdMeta | null>(null);
  const [canOpenRovo, setCanOpenRovo] = useState(false);
  const [isOpeningRovo, setIsOpeningRovo] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void isRovoCoordinatorEnabled().then((enabled) => {
      if (!cancelled) {
        setCanOpenRovo(enabled);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!pageId) {
      setActivePrdMeta(null);
    }
  }, [pageId]);

  const handleOpenRovoCoordinator = useCallback(async () => {
    if (!activePrdMeta || isOpeningRovo) {
      return;
    }
    setIsOpeningRovo(true);
    try {
      const focusPrompt =
        view === 'workspace' && section === 'execution-map'
          ? 'Analyze traceability gaps, missing QA coverage, stale artifacts, and cross-team dependencies for this PRD.'
          : undefined;
      const result = await openRovoCoordinator({
        mode: 'auto-submit',
        pageId: activePrdMeta.id,
        pageTitle: activePrdMeta.title,
        pageVersion: activePrdMeta.version,
        focusPrompt,
      });
      if (!result.ok) {
        showToast({
          appearance: 'warning',
          title: 'Could not open Rovo Coordinator',
          description: result.message,
        });
      }
    } finally {
      setIsOpeningRovo(false);
    }
  }, [activePrdMeta, isOpeningRovo, view, section, showToast]);

  const handleOpenAiAgent = useCallback(async () => {
    if (isOpeningRovo) {
      return;
    }
    setIsOpeningRovo(true);
    try {
      const result = await openRovoCoordinator({ mode: 'open-only' });
      if (!result.ok) {
        showToast({
          appearance: 'warning',
          title: 'Could not open AI Agent',
          description: result.message,
        });
      }
    } finally {
      setIsOpeningRovo(false);
    }
  }, [isOpeningRovo, showToast]);
  const sidebarBeforeMapRef = React.useRef<boolean | null>(null);
  const prevSectionRef = React.useRef<WorkspaceSectionId | null>(null);
  const [pendingPrdNavigation, setPendingPrdNavigation] = useState<
    string | null | undefined
  >(undefined);

  // Auto-collapse the main sidebar on entering PRD Execution Map to maximize canvas space;
  // allow manual expansion while on the map, and restore prior state when leaving.
  useEffect(() => {
    if (!isReady || view !== 'workspace' || !pageId) {
      return;
    }
    const prev = prevSectionRef.current;
    if (section === 'execution-map' && prev !== 'execution-map') {
      if (sidebarBeforeMapRef.current === null) {
        sidebarBeforeMapRef.current = isSidebarCollapsed;
      }
      setIsSidebarCollapsed(true);
    } else if (section !== 'execution-map' && prev === 'execution-map') {
      if (sidebarBeforeMapRef.current !== null) {
        setIsSidebarCollapsed(sidebarBeforeMapRef.current);
        sidebarBeforeMapRef.current = null;
      }
    }
    prevSectionRef.current = section;
  }, [isReady, view, pageId, section, isSidebarCollapsed]);

  const {
    isLoading: isLoadingDirectory,
    recentPrds,
    accessiblePages,
    spaces,
    resolvedDirectPage,
    directLookupError,
    error: directoryError,
    search: searchDirectory,
  } = useSelectablePrds(isReady && view === 'workspace' && !pageId);

  useEffect(() => {
    if (
      isReady &&
      typeof window !== 'undefined' &&
      typeof window.scrollTo === 'function'
    ) {
      window.scrollTo({ top: 0 });
    }
  }, [isReady, view]);

  useEffect(() => {
    if (!hasUnsavedDrafts || typeof window === 'undefined') {
      return;
    }
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hasUnsavedDrafts]);

  const navigateToPrdTarget = useCallback(
    (nextPageId: string | null) => {
      if (hasUnsavedDrafts && nextPageId !== pageId) {
        setPendingPrdNavigation(nextPageId);
        return;
      }
      setHasUnsavedDrafts(false);
      selectPrd(nextPageId, 'overview');
    },
    [hasUnsavedDrafts, pageId, selectPrd],
  );

  const handleConfirmDiscardAndNavigate = () => {
    const target = pendingPrdNavigation;
    setPendingPrdNavigation(undefined);
    setHasUnsavedDrafts(false);
    selectPrd(target ?? null, 'overview');
  };

  const isCanvasMode =
    isReady && view === 'workspace' && Boolean(pageId) && section === 'execution-map';

  return (
    <div
      className={`ads-global-shell${
        isCanvasMode ? ' ads-global-shell--canvas' : ''
      }`}
    >
      <GlobalAppBar
        view={view}
        pageId={pageId}
        connectionState={connectionState}
        showHealthCheck={Boolean(overview?.health.runtime)}
        isCheckingHealth={isCheckingHealth}
        canOpenRovoCoordinator={canOpenRovo && Boolean(activePrdMeta)}
        isOpeningRovoCoordinator={isOpeningRovo}
        onOpenRovoCoordinator={() => void handleOpenRovoCoordinator()}
        onSelectView={setView}
        onRefreshHealthCheck={() => void refreshHealthCheck()}
        onBackToWorkspaces={() => navigateToPrdTarget(null)}
      />

      {connectionState === 'error' && (
        <AdsSectionMessage
          appearance="error"
          title="Backend Connection Issue"
          actions={
            <AdsButton
              appearance="default"
              spacing="compact"
              onClick={() => void refreshHealthCheck()}
            >
              Retry Connection
            </AdsButton>
          }
        >
          Unable to reach the Forge backend resolver. Verify your Confluence
          session and try again.
        </AdsSectionMessage>
      )}

      <main className="ads-global-main">
        {!isReady && (
          <AdsWorkspaceSkeleton
            title="Initialising PRD Lenses..."
            description="Reading workspace route and Confluence context."
          />
        )}

        {isReady && view === 'welcome' && (
          <WelcomePage
            hasActivePrd={Boolean(pageId)}
            onOpenWorkspace={openWorkspace}
            onOpenHelpCentre={() => setView('help')}
          />
        )}

        {isReady && view === 'help' && (
          <HelpCentrePage
            hasActivePrd={Boolean(pageId)}
            canOpenRovoCoordinator={canOpenRovo}
            isOpeningRovoCoordinator={isOpeningRovo}
            onOpenWorkspace={openWorkspace}
            onOpenWelcome={() => setView('welcome')}
            onNavigateToSection={(target) => {
              setSection(target);
              setView('workspace');
            }}
            onOpenRovoCoordinator={() => void handleOpenRovoCoordinator()}
            onOpenAiAgent={() => void handleOpenAiAgent()}
          />
        )}

        {isReady && view === 'settings' && (
          <SettingsPage
            hasActivePrd={Boolean(pageId)}
            settings={appSettings.settings}
            usage={appSettings.usage}
            isLoadingSettings={appSettings.isLoadingSettings}
            isLoadingUsage={appSettings.isLoadingUsage}
            isSaving={appSettings.isSaving}
            settingsError={appSettings.settingsError}
            usageError={appSettings.usageError}
            saveError={appSettings.saveError}
            onRefreshSettings={() => void appSettings.loadSettings()}
            onRefreshUsage={() => void appSettings.loadUsage()}
            onSaveModel={appSettings.updateModel}
            onDismissSaveError={appSettings.clearSaveError}
            onBackToWorkspace={openWorkspace}
          />
        )}

        {isReady && view === 'workspace' && !pageId && (
          <PrdSelectorPanel
            mode="workspace"
            currentPageId={null}
            isLoading={isLoadingDirectory}
            recentPrds={recentPrds}
            accessiblePages={accessiblePages}
            spaces={spaces}
            resolvedDirectPage={resolvedDirectPage}
            directLookupError={directLookupError}
            error={directoryError}
            onSearch={(params) => void searchDirectory(params)}
            onSelectPage={(nextId) => navigateToPrdTarget(nextId)}
            onOpenWelcome={() => setView('welcome')}
            onOpenHelpCentre={() => setView('help')}
          />
        )}

        {isReady && pageId && (
          <div hidden={view !== 'workspace'}>
            <PrdWorkspaceBody
              key={pageId}
              pageId={pageId}
              section={section}
              isSidebarCollapsed={isSidebarCollapsed}
              isOpeningRovo={isOpeningRovo}
              onToggleSidebarCollapse={() =>
                setIsSidebarCollapsed((prev) => !prev)
              }
              onChangeSection={setSection}
              onRequestReturnHome={() => navigateToPrdTarget(null)}
              onOpenHelpCentre={() => setView('help')}
              onOpenAiAgent={() => void handleOpenAiAgent()}
              onUnsavedDraftChange={setHasUnsavedDrafts}
              onActivePrdChange={setActivePrdMeta}
              onNotify={showToast}
            />
          </div>
        )}
      </main>

      <AdsConfirmDialog
        isOpen={pendingPrdNavigation !== undefined}
        title="Unsaved Engineering Specification Edits"
        description="You have an open edit or clarification draft in the current PRD. Switching PRDs now will discard those unsaved draft fields."
        confirmLabel="Discard Draft & Leave PRD"
        confirmAppearance="warning"
        cancelLabel="Keep Editing"
        onConfirm={handleConfirmDiscardAndNavigate}
        onCancel={() => setPendingPrdNavigation(undefined)}
      />

      <AdsToastRegion toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};
