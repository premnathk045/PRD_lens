import React, { useEffect, useId, useState } from 'react';
import type { DeliveryPlanSourceReadiness } from '../hooks/useJiraIntegration';
import type {
  ApplyApprovedJiraUpdatesResult,
  BulkUpdateWorkItemReviewRequest,
  ConfluencePageData,
  CreateJiraIssuesResult,
  DeliveryPlanDocument,
  DeliveryPlanError,
  DeliveryPlanHistoryEntry,
  ExtractedRequirement,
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
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredJiraChangeImpactSnapshot,
  StoredJiraProjectAssociation,
  StoredJiraProjectCreationRecord,
  StoredQaSpecification,
  TeamLensId,
  UpdateDeliveryWorkItemRequest,
} from '../types';
import { formatTimestamp } from '../utils/statusPresentation';
import {
  AdsButton,
  AdsConfirmDialog,
  AdsDisclosure,
  AdsHelpHint,
  AdsLozenge,
  AdsMetadataStrip,
  AdsPageHeader,
  AdsSectionMessage,
  AdsSectionSkeleton,
  AdsTabs,
  type AdsLozengeAppearance,
  type AdsTabItem,
} from './ads';
import { DeliveryPlanReviewPanel } from './DeliveryPlanReviewPanel';
import { JiraChangeImpactPanel } from './JiraChangeImpactPanel';
import { JiraProjectCreationPanel } from './JiraProjectCreationPanel';
import { JiraTraceabilityPanel } from './JiraTraceabilityPanel';

export type JiraSubTabId =
  | 'overview'
  | 'delivery-plan'
  | 'traceability'
  | 'change-impact';

export interface JiraDeliverySectionProps {
  page: ConfluencePageData | null;
  engineeringSpec: StoredEngineeringSpecification | null;
  designSpec: StoredDesignSpecification | null;
  qaSpec: StoredQaSpecification | null;
  readiness: JiraConnectionReadiness;
  site: JiraSiteInfo | null;
  accessibleSites: JiraSiteInfo[];
  association: StoredJiraProjectAssociation | null;
  permissions: JiraProjectPermissions | null;
  warnings: string[];
  checkedAt: string | null;
  invalidatedAssociation?: InvalidatedJiraProjectAssociation | null;
  onDismissInvalidatedAssociation?: () => void;
  projects: JiraProjectSummary[];
  selectedProjectMetadata: JiraProjectMetadataBundle | null;
  isLoadingStatus: boolean;
  isDiscoveringProjects: boolean;
  isLoadingMetadata: boolean;
  isSavingProject: boolean;
  error: JiraError | null;
  onRefreshConnectionStatus: () => void;
  onSearchProjects: (query?: string) => void;
  onInspectProject: (projectIdOrKey: string) => void;
  onSaveProject: (params: {
    projectIdOrKey: string;
    issueTypeMappings?: Partial<
      Record<JiraWorkItemKind, { issueTypeId: string | null }>
    >;
    acceptanceCriteriaFieldKey?: string | null;
    defaultLabels?: string[];
  }) => Promise<boolean>;
  onDisconnectProject: () => Promise<boolean>;
  onDismissError: () => void;
  onOpenTeamLenses?: () => void;
  onOpenExternalUrl?: (url: string) => void;
  onOpenHelpCentre?: () => void;
  onNavigateToRequirement?: (requirementId: string) => void;
  onNotify?: (params: {
    appearance: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
  }) => void;
  // Stage 2 & 3: Delivery Plan (optional defaults for backward compatibility)
  extractedRequirements?: ExtractedRequirement[];
  deliveryPlan?: DeliveryPlanDocument | null;
  deliveryPlanHistory?: DeliveryPlanHistoryEntry[];
  sourceReadiness?: DeliveryPlanSourceReadiness | null;
  isLoadingPlan?: boolean;
  isGeneratingPlan?: boolean;
  isSavingPlanMutation?: boolean;
  viewingHistoricalPlan?: boolean;
  reusedCachedPlan?: boolean;
  planError?: DeliveryPlanError | null;
  planWarnings?: string[];
  isCreatingJiraIssues?: boolean;
  lastCreationResult?: Extract<CreateJiraIssuesResult, { ok: true }> | null;
  onGenerateDeliveryPlan?: (options?: {
    forceRegenerate?: boolean;
    selectedLenses?: TeamLensId[];
    allowPartialSpecs?: boolean;
  }) => void;
  onUpdateWorkItem?: (
    request: Omit<UpdateDeliveryWorkItemRequest, 'pageId'>,
  ) => Promise<boolean>;
  onBulkUpdateReview?: (
    request: Omit<BulkUpdateWorkItemReviewRequest, 'pageId'>,
  ) => Promise<boolean>;
  onViewPlanVersion?: (deliveryPlanId: string | null) => void;
  onDismissPlanError?: () => void;
  onClearPlanWarnings?: () => void;
  onCreateJiraIssues?: (options: {
    deliveryPlanId: string;
    retryFailedOnly?: boolean;
  }) => Promise<boolean>;
  // Stage 5: Traceability & Status
  traceability?: JiraTraceabilitySnapshot | null;
  isLoadingTraceability?: boolean;
  isRefreshingStatuses?: boolean;
  statusRefreshWarnings?: string[];
  onRefreshIssueStatuses?: () => void;
  // Stage 6: Change Impact & Manual Synchronization
  impactSnapshot?: StoredJiraChangeImpactSnapshot | null;
  syncHistory?: JiraSyncRecord[];
  hasSourceChanges?: boolean;
  detectedSourceChanges?: JiraSourceChangeDetail[];
  isLoadingChangeImpact?: boolean;
  isAnalyzingImpact?: boolean;
  isDecidingProposal?: boolean;
  isApplyingSync?: boolean;
  lastSyncResult?: Extract<ApplyApprovedJiraUpdatesResult, { ok: true }> | null;
  onAnalyzeChangeImpact?: () => Promise<boolean>;
  onDecideProposal?: (params: {
    snapshotId: string;
    proposalId: string;
    decision: 'approved' | 'rejected';
  }) => Promise<boolean>;
  onApplyApprovedUpdates?: (params: {
    snapshotId: string;
    proposalIds?: string[];
    forceOverwriteOnConflict?: boolean;
  }) => Promise<boolean>;
  requestedTab?: { tab: JiraSubTabId; nonce: number } | null;
  // Jira Project Creation from PRD (Deterministic Configuration)
  projectCreationRecord?: StoredJiraProjectCreationRecord | null;
  initialProjectConfig?: JiraProjectEditedConfig | null;
  reusedLegacyBlueprint?: boolean;
  creationOptions?: JiraProjectCreationOptions | null;
  leadSearchResults?: JiraUserSummary[];
  leadSearchRestrictedToSelf?: boolean;
  leadSearchNote?: string | null;
  keyCheckResult?: JiraProjectKeyCheckResult | null;
  isLoadingCreationOptions?: boolean;
  isSearchingLeads?: boolean;
  isCheckingKey?: boolean;
  isSavingProjectDraft?: boolean;
  isValidatingProjectCreation?: boolean;
  isCreatingJiraProject?: boolean;
  isRetryingProjectSetup?: boolean;
  creationError?: JiraError | null;
  recoveredExistingProject?: boolean;
  onLoadCreationOptions?: () => void;
  onSearchProjectLeads?: (query: string) => void;
  onCheckProjectKey?: (key: string) => void;
  onSaveProjectDraft?: (config: JiraProjectEditedConfig) => Promise<boolean>;
  onValidateProjectCreation?: (config: JiraProjectEditedConfig) => Promise<boolean>;
  onCreateNewJiraProject?: (params: {
    config: JiraProjectEditedConfig;
    replaceExistingAssociation?: boolean;
  }) => Promise<boolean>;
  onRetryProjectSetup?: () => Promise<boolean>;
  onDismissCreationError?: () => void;
}

const READINESS_META: Record<
  JiraConnectionReadiness,
  { label: string; appearance: AdsLozengeAppearance }
> = {
  connected: { label: 'Connected', appearance: 'success' },
  not_configured: { label: 'Not configured', appearance: 'default' },
  permission_limited: { label: 'Permission limited', appearance: 'moved' },
  unavailable: { label: 'Jira unavailable', appearance: 'removed' },
};

const WORK_ITEM_KIND_LABELS: Record<
  JiraWorkItemKind,
  { title: string; role: string }
> = {
  epic: { title: 'Major feature', role: 'Suggested: Epic' },
  story: { title: 'User-facing functionality', role: 'Suggested: Story' },
  task: { title: 'Team activity', role: 'Suggested: Task' },
  subtask: { title: 'Smaller implementation activity', role: 'Suggested: Sub-task' },
};

export const JiraDeliverySection: React.FC<JiraDeliverySectionProps> = ({
  page,
  engineeringSpec,
  designSpec,
  qaSpec,
  readiness,
  site,
  accessibleSites,
  association,
  permissions,
  warnings,
  checkedAt,
  invalidatedAssociation = null,
  onDismissInvalidatedAssociation = () => {},
  projects,
  selectedProjectMetadata,
  isLoadingStatus,
  isDiscoveringProjects,
  isLoadingMetadata,
  isSavingProject,
  error,
  onRefreshConnectionStatus,
  onSearchProjects,
  onInspectProject,
  onSaveProject,
  onDisconnectProject,
  onDismissError,
  onOpenTeamLenses,
  onOpenExternalUrl,
  onOpenHelpCentre,
  onNavigateToRequirement,
  onNotify,
  extractedRequirements = [],
  deliveryPlan = null,
  deliveryPlanHistory = [],
  sourceReadiness = null,
  isLoadingPlan = false,
  isGeneratingPlan = false,
  isSavingPlanMutation = false,
  viewingHistoricalPlan = false,
  reusedCachedPlan = false,
  planError = null,
  planWarnings = [],
  isCreatingJiraIssues = false,
  lastCreationResult = null,
  onGenerateDeliveryPlan = () => {},
  onUpdateWorkItem = async () => false,
  onBulkUpdateReview = async () => false,
  onViewPlanVersion = () => {},
  onDismissPlanError = () => {},
  onClearPlanWarnings = () => {},
  onCreateJiraIssues = async () => false,
  traceability = null,
  isLoadingTraceability = false,
  isRefreshingStatuses = false,
  statusRefreshWarnings = [],
  onRefreshIssueStatuses = () => {},
  impactSnapshot = null,
  syncHistory = [],
  hasSourceChanges = false,
  detectedSourceChanges = [],
  isLoadingChangeImpact = false,
  isAnalyzingImpact = false,
  isDecidingProposal = false,
  isApplyingSync = false,
  lastSyncResult = null,
  onAnalyzeChangeImpact = async () => false,
  onDecideProposal = async () => false,
  onApplyApprovedUpdates = async () => false,
  requestedTab = null,
  projectCreationRecord = null,
  initialProjectConfig = null,
  reusedLegacyBlueprint = false,
  creationOptions = null,
  leadSearchResults = [],
  leadSearchRestrictedToSelf = false,
  leadSearchNote = null,
  keyCheckResult = null,
  isLoadingCreationOptions = false,
  isSearchingLeads = false,
  isCheckingKey = false,
  isSavingProjectDraft = false,
  isValidatingProjectCreation = false,
  isCreatingJiraProject = false,
  isRetryingProjectSetup = false,
  creationError = null,
  recoveredExistingProject = false,
  onLoadCreationOptions = () => {},
  onSearchProjectLeads = () => {},
  onCheckProjectKey = () => {},
  onSaveProjectDraft = async () => false,
  onValidateProjectCreation = async () => false,
  onCreateNewJiraProject = async () => false,
  onRetryProjectSetup = async () => false,
  onDismissCreationError = () => {},
}) => {
  const [activeTab, setActiveTab] = useState<JiraSubTabId>('overview');

  useEffect(() => {
    if (requestedTab) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab?.nonce, requestedTab?.tab]);
  const [isSelectingProject, setIsSelectingProject] = useState(false);
  const [isCreatingProjectFlow, setIsCreatingProjectFlow] = useState(false);
  const [projectSearch, setProjectSearch] = useState('');
  const [draftProjectKey, setDraftProjectKey] = useState<string>('');
  const [mappingOverrides, setMappingOverrides] = useState<
    Partial<Record<JiraWorkItemKind, string>>
  >({});
  const [acFieldOverride, setAcFieldOverride] = useState<string>('');
  const [labelsInput, setLabelsInput] = useState<string>('prd-lenses');
  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false);

  // When a previously connected project is confirmed deleted or trashed, reset
  // the tab to its initial project selection state so the user can reconnect or create.
  useEffect(() => {
    if (invalidatedAssociation) {
      setActiveTab('overview');
      setIsSelectingProject(false);
      setIsCreatingProjectFlow(false);
      setDraftProjectKey('');
    }
  }, [invalidatedAssociation?.detectedAt, invalidatedAssociation?.projectId]);

  const searchInputId = useId();
  const labelsInputId = useId();
  const acFieldSelectId = useId();

  useEffect(() => {
    if (!selectedProjectMetadata) {
      return;
    }
    const nextOverrides: Partial<Record<JiraWorkItemKind, string>> = {};
    for (const kind of ['epic', 'story', 'task', 'subtask'] as const) {
      const existingMapped =
        association &&
        association.projectKey === selectedProjectMetadata.project.key
          ? association.issueTypeMappings[kind]
          : selectedProjectMetadata.suggestedMappings[kind];
      nextOverrides[kind] = existingMapped.issueTypeId ?? '';
    }
    setMappingOverrides(nextOverrides);

    const autoAc =
      (association &&
      association.projectKey === selectedProjectMetadata.project.key
        ? association.acceptanceCriteriaFieldKey
        : undefined) ??
      selectedProjectMetadata.issueTypeFields.find(
        (f) => f.candidateAcceptanceCriteriaField,
      )?.candidateAcceptanceCriteriaField?.key ??
      '';
    setAcFieldOverride(autoAc);

    if (
      association &&
      association.projectKey === selectedProjectMetadata.project.key &&
      association.defaultLabels?.length
    ) {
      setLabelsInput(association.defaultLabels.join(', '));
    }
  }, [association, selectedProjectMetadata]);

  const approvedSpecsCount = [engineeringSpec, designSpec, qaSpec].filter(
    (spec) => spec?.review.status === 'approved',
  ).length;

  const readinessMeta = READINESS_META[readiness];

  const pendingImpactCount = impactSnapshot
    ? impactSnapshot.proposals.filter(
        (p) =>
          p.reviewStatus === 'pending_review' ||
          p.reviewStatus === 'approved' ||
          p.reviewStatus === 'conflict',
      ).length
    : 0;

  const tabs: ReadonlyArray<AdsTabItem<JiraSubTabId>> = [
    { id: 'overview', label: 'Overview & Connection' },
    {
      id: 'delivery-plan',
      label: 'Delivery Plan',
      badge: deliveryPlan ? (
        <AdsLozenge appearance="default">
          {deliveryPlan.validationSummary.totalItems}
        </AdsLozenge>
      ) : undefined,
    },
    {
      id: 'traceability',
      label: 'Traceability & Status',
      badge:
        traceability && traceability.summary.createdIssuesCount > 0 ? (
          <AdsLozenge appearance="default">
            {traceability.summary.createdIssuesCount}
          </AdsLozenge>
        ) : undefined,
    },
    {
      id: 'change-impact',
      label: 'Change Impact & Sync',
      badge:
        pendingImpactCount > 0 ? (
          <AdsLozenge appearance="moved">{pendingImpactCount}</AdsLozenge>
        ) : hasSourceChanges ? (
          <AdsLozenge appearance="moved">Changes</AdsLozenge>
        ) : undefined,
    },
  ];

  const handleOpenProjectPicker = () => {
    setIsCreatingProjectFlow(false);
    setIsSelectingProject(true);
    if (projects.length === 0) {
      onSearchProjects(projectSearch);
    }
    if (association) {
      setDraftProjectKey(association.projectKey);
      onInspectProject(association.projectKey);
    }
  };

  const handleOpenCreateProjectFlow = () => {
    setIsSelectingProject(false);
    setIsCreatingProjectFlow(true);
  };

  const handleSelectProjectCard = (proj: JiraProjectSummary) => {
    setDraftProjectKey(proj.key);
    onInspectProject(proj.key);
  };

  const handleSaveConfiguration = async () => {
    if (!draftProjectKey) {
      return;
    }
    const issueTypeMappings: Partial<
      Record<JiraWorkItemKind, { issueTypeId: string | null }>
    > = {};
    for (const kind of ['epic', 'story', 'task', 'subtask'] as const) {
      const selectedId = mappingOverrides[kind];
      issueTypeMappings[kind] = {
        issueTypeId: selectedId && selectedId.trim() ? selectedId.trim() : null,
      };
    }

    const parsedLabels = labelsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const saved = await onSaveProject({
      projectIdOrKey: draftProjectKey,
      issueTypeMappings,
      acceptanceCriteriaFieldKey: acFieldOverride.trim()
        ? acFieldOverride.trim()
        : null,
      defaultLabels: parsedLabels,
    });

    if (saved) {
      setIsSelectingProject(false);
      onNotify?.({
        appearance: 'success',
        title: `Connected PRD to Jira project ${draftProjectKey}`,
        description:
          'Project configuration, issue type mappings, and permissions were verified and saved.',
      });
    }
  };

  const handleConfirmDisconnect = async () => {
    setConfirmDisconnectOpen(false);
    const ok = await onDisconnectProject();
    if (ok) {
      setIsSelectingProject(false);
      onNotify?.({
        appearance: 'info',
        title: 'Disconnected Jira project',
        description: 'This PRD workspace is no longer linked to a Jira project.',
      });
    }
  };

  const candidateAcFields = selectedProjectMetadata
    ? Array.from(
        new Map(
          selectedProjectMetadata.issueTypeFields
            .flatMap((f) => f.supportedFields)
            .filter(
              (f) =>
                f.isCustomField &&
                (f.schemaType === 'string' ||
                  f.schemaType === 'doc' ||
                  (f.schemaCustom?.includes('textarea') ?? false)),
            )
            .map((f) => [f.key, f]),
        ).values(),
      )
    : [];

  const renderPermissionLozenges = (perms: JiraProjectPermissions | null) => {
    if (!perms) {
      return null;
    }
    const items = [
      { key: 'browse', label: 'Browse projects', ok: perms.browseProjects, required: true },
      { key: 'create', label: 'Create issues', ok: perms.createIssues, required: true },
      { key: 'edit', label: 'Edit issues', ok: perms.editIssues, required: false },
      { key: 'link', label: 'Link issues', ok: perms.linkIssues, required: false },
    ];
    return (
      <div className="ads-jira2-perm-pills" aria-label="Jira project permissions">
        {items.map((item) => {
          const state = item.ok ? 'ok' : item.required ? 'error' : 'warn';
          return (
            <span
              key={item.key}
              className={`ads-jira2-perm-pill ads-jira2-perm-pill--${state}`}
            >
              <span className="ads-jira2-perm-dot" aria-hidden="true" />
              <span>{item.label}</span>
            </span>
          );
        })}
      </div>
    );
  };

  const createdCount =
    deliveryPlan?.validationSummary.createdCount ??
    traceability?.summary.createdIssuesCount ??
    0;
  const lifecycleSteps: Array<{
    num: number;
    key: string;
    label: string;
    detail: string;
    state: 'done' | 'active' | 'warning' | 'pending';
    onClick: () => void;
  }> = [
    {
      num: 1,
      key: 'connect',
      label: 'Connect',
      detail: association ? association.projectKey : 'Choose project',
      state: association ? 'done' : 'active',
      onClick: handleOpenProjectPicker,
    },
    {
      num: 2,
      key: 'plan',
      label: 'Plan',
      detail: deliveryPlan
        ? `${deliveryPlan.validationSummary.approvedCount}/${deliveryPlan.validationSummary.totalItems} approved`
        : `${approvedSpecsCount}/3 lenses ready`,
      state: deliveryPlan
        ? deliveryPlan.validationSummary.approvedCount > 0
          ? 'done'
          : 'active'
        : association
          ? 'active'
          : 'pending',
      onClick: () => setActiveTab('delivery-plan'),
    },
    {
      num: 3,
      key: 'create',
      label: 'Create',
      detail:
        createdCount > 0
          ? `${createdCount} created`
          : deliveryPlan
            ? 'Ready to push'
            : 'Pending plan',
      state:
        createdCount > 0
          ? 'done'
          : deliveryPlan && deliveryPlan.validationSummary.approvedCount > 0
            ? 'active'
            : 'pending',
      onClick: () => setActiveTab('delivery-plan'),
    },
    {
      num: 4,
      key: 'sync',
      label: 'Track & Sync',
      detail:
        hasSourceChanges && createdCount > 0
          ? 'Review changes'
          : createdCount > 0
            ? 'In sync'
            : 'After creation',
      state:
        hasSourceChanges && createdCount > 0
          ? 'warning'
          : createdCount > 0
            ? 'done'
            : 'pending',
      onClick: () =>
        setActiveTab(
          hasSourceChanges && createdCount > 0 ? 'change-impact' : 'traceability',
        ),
    },
  ];

  return (
    <section
      id="section-panel-jira"
      className="ads-workspace-section"
      aria-labelledby="section-jira-heading"
    >
      <AdsPageHeader
        title="Jira Delivery"
        titleId="section-jira-heading"
        lozenges={
          <>
            <AdsLozenge appearance={readinessMeta.appearance}>
              {readinessMeta.label}
            </AdsLozenge>
            {association && (
              <AdsLozenge appearance="inprogress">
                {`${association.projectKey} · ${association.projectName}`}
              </AdsLozenge>
            )}
          </>
        }
        subtitle="Connect this PRD workspace to a Jira project, generate a unified AI delivery plan from approved Engineering, Design, and QA specifications, and track requirement-to-issue traceability."
        actions={
          <>
            <AdsButton
              appearance="default"
              spacing="compact"
              iconBefore="refresh"
              isLoading={isLoadingStatus}
              onClick={onRefreshConnectionStatus}
            >
              {isLoadingStatus ? 'Checking...' : 'Check Jira connection'}
            </AdsButton>
            {association && !isSelectingProject && !isCreatingProjectFlow && (
              <>
                <AdsButton
                  appearance="default"
                  spacing="compact"
                  iconBefore="plus"
                  onClick={handleOpenCreateProjectFlow}
                >
                  Create New Project
                </AdsButton>
                <AdsButton
                  appearance="default"
                  spacing="compact"
                  iconBefore="edit"
                  onClick={handleOpenProjectPicker}
                >
                  Change project
                </AdsButton>
              </>
            )}
            {onOpenHelpCentre && (
              <AdsHelpHint
                topic="jira-delivery"
                label="Jira integration help"
                onOpenHelpCentre={onOpenHelpCentre}
              />
            )}
          </>
        }
        bottomBar={
          <AdsTabs
            tabs={tabs}
            selectedId={activeTab}
            onSelect={setActiveTab}
            ariaLabel="Jira delivery sections"
          />
        }
      />

      {error && (
        <AdsSectionMessage
          appearance="error"
          title={`Jira Error (${error.code})`}
          actions={
            <>
              {error.retryable && (
                <AdsButton
                  appearance="default"
                  spacing="compact"
                  onClick={onRefreshConnectionStatus}
                >
                  Retry
                </AdsButton>
              )}
              <AdsButton
                appearance="subtle"
                spacing="compact"
                onClick={onDismissError}
              >
                Dismiss
              </AdsButton>
            </>
          }
        >
          <p>{error.message}</p>
          {error.guidance && <p className="ads-text-subtle">{error.guidance}</p>}
        </AdsSectionMessage>
      )}

      {activeTab === 'overview' && (
        <div className="ads-stack-lg">
          {isLoadingStatus && !association && !site && (
            <AdsSectionSkeleton
              label="Checking Jira connection..."
              description="Discovering accessible Jira Cloud sites, projects, and permissions for your Atlassian account."
            />
          )}

          {/* Horizontal 4-Step Jira Lifecycle Stepper */}
          <ol className="ads-jira2-stepper" aria-label="Jira delivery lifecycle">
            {lifecycleSteps.map((step, idx) => (
              <li key={step.key} className="ads-jira2-step">
                <button
                  type="button"
                  className={`ads-jira2-step__btn ads-jira2-step__btn--${step.state}`}
                  onClick={step.onClick}
                >
                  <span
                    className={`ads-jira2-step__node ads-jira2-step__node--${step.state}`}
                    aria-hidden="true"
                  >
                    {step.state === 'done' ? (
                      <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                        <path
                          d="M2.5 6.2L4.9 8.6L9.5 3.6"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    ) : step.state === 'warning' ? (
                      '!'
                    ) : (
                      step.num
                    )}
                  </span>
                  <span className="ads-jira2-step__text">
                    <span className="ads-jira2-step__label">{step.label}</span>
                    <span className="ads-jira2-step__detail">{step.detail}</span>
                  </span>
                </button>
                {idx < lifecycleSteps.length - 1 && (
                  <span
                    className={`ads-jira2-step__connector ${
                      step.state === 'done'
                        ? 'ads-jira2-step__connector--done'
                        : ''
                    }`}
                    aria-hidden="true"
                  />
                )}
              </li>
            ))}
          </ol>

          {/* 4 Focused Clickable KPI Stat Tiles */}
          <div className="ads-ov-stats" aria-label="Jira delivery summary">
            <button
              type="button"
              className="ads-ov-stat"
              onClick={handleOpenProjectPicker}
            >
              <span className="ads-ov-stat__label">Connected project</span>
              <span className="ads-ov-stat__value ads-ov-stat__value--text">
                {association ? association.projectKey : 'None'}
              </span>
              <span className="ads-ov-stat__caption">
                {site?.siteName ?? association?.siteName ?? 'Not detected'}
              </span>
            </button>

            <button
              type="button"
              className="ads-ov-stat"
              onClick={() => onOpenTeamLenses?.()}
            >
              <span className="ads-ov-stat__label">Approved lenses</span>
              <span className="ads-ov-stat__value">
                {approvedSpecsCount}
                <span className="ads-ov-stat__denom">/3</span>
              </span>
              <span className="ads-ov-stat__caption">
                {approvedSpecsCount === 3
                  ? 'All lenses ready'
                  : 'Inputs for delivery plan'}
              </span>
            </button>

            <button
              type="button"
              className="ads-ov-stat"
              onClick={() => setActiveTab('delivery-plan')}
            >
              <span className="ads-ov-stat__label">Delivery plan</span>
              <span className="ads-ov-stat__value">
                {deliveryPlan
                  ? deliveryPlan.validationSummary.approvedCount
                  : '—'}
                {deliveryPlan && (
                  <span className="ads-ov-stat__denom">
                    /{deliveryPlan.validationSummary.totalItems}
                  </span>
                )}
              </span>
              <span className="ads-ov-stat__caption">
                {deliveryPlan
                  ? `${deliveryPlan.validationSummary.draftCount} draft remaining`
                  : 'Not generated yet'}
              </span>
            </button>

            <button
              type="button"
              className="ads-ov-stat"
              onClick={() =>
                setActiveTab(
                  hasSourceChanges && createdCount > 0
                    ? 'change-impact'
                    : 'traceability',
                )
              }
            >
              <span className="ads-ov-stat__label">Jira issues</span>
              <span className="ads-ov-stat__value">{createdCount}</span>
              <span
                className={`ads-ov-stat__caption ${
                  hasSourceChanges && createdCount > 0
                    ? 'ads-ov-stat__caption--warn'
                    : ''
                }`}
              >
                {hasSourceChanges && createdCount > 0
                  ? 'Source changes detected'
                  : traceability?.lastStatusRefreshAt
                    ? `Refreshed ${formatTimestamp(traceability.lastStatusRefreshAt)}`
                    : `Verified ${formatTimestamp(checkedAt ?? association?.lastVerifiedAt) ?? '—'}`}
              </span>
            </button>
          </div>

          {!isSelectingProject && !isCreatingProjectFlow && !invalidatedAssociation && (
            <AdsSectionMessage
              appearance={
                hasSourceChanges &&
                (traceability?.summary.createdIssuesCount ?? 0) > 0
                  ? 'warning'
                  : 'information'
              }
              title={
                !association
                  ? 'Next step: Connect a Jira project'
                  : !deliveryPlan
                    ? 'Next step: Generate unified delivery plan'
                    : hasSourceChanges &&
                        (traceability?.summary.createdIssuesCount ?? 0) > 0
                      ? 'Next step: Review source changes affecting Jira issues'
                      : deliveryPlan.validationSummary.approvedCount >
                          deliveryPlan.validationSummary.createdCount
                        ? 'Next step: Review & create approved Jira issues'
                        : 'Jira delivery workflow active'
              }
              actions={
                !association ? (
                  <AdsButton
                    appearance="primary"
                    spacing="compact"
                    onClick={handleOpenProjectPicker}
                  >
                    Select Jira Project
                  </AdsButton>
                ) : hasSourceChanges &&
                  (traceability?.summary.createdIssuesCount ?? 0) > 0 ? (
                  <AdsButton
                    appearance="primary"
                    spacing="compact"
                    onClick={() => setActiveTab('change-impact')}
                  >
                    Review Change Impact
                  </AdsButton>
                ) : (
                  <AdsButton
                    appearance="primary"
                    spacing="compact"
                    onClick={() => setActiveTab('delivery-plan')}
                  >
                    Open Delivery Plan
                  </AdsButton>
                )
              }
            >
              <p>
                {!association
                  ? 'Choose one primary Jira Cloud project for this PRD workspace to inspect issue types and permissions.'
                  : !deliveryPlan
                    ? `${approvedSpecsCount}/3 team lenses are currently approved. Open the Delivery Plan tab to generate proposed Epics, Stories, Tasks, and Sub-tasks.`
                    : hasSourceChanges &&
                        (traceability?.summary.createdIssuesCount ?? 0) > 0
                      ? `${detectedSourceChanges.length} upstream source change(s) detected since the delivery plan was created.`
                      : `${deliveryPlan.validationSummary.createdCount} issue(s) created in ${association.projectKey} · ${deliveryPlan.validationSummary.draftCount} awaiting review.`}
              </p>
            </AdsSectionMessage>
          )}

          {invalidatedAssociation && (
            <AdsSectionMessage
              appearance="warning"
              title={`Previously connected Jira project (${invalidatedAssociation.projectKey}) is no longer available`}
              actions={
                <>
                  <AdsButton
                    appearance="default"
                    spacing="compact"
                    onClick={handleOpenProjectPicker}
                  >
                    Connect Existing Project
                  </AdsButton>
                  <AdsButton
                    appearance="primary"
                    spacing="compact"
                    onClick={handleOpenCreateProjectFlow}
                  >
                    Create New Jira Project
                  </AdsButton>
                  <AdsButton
                    appearance="subtle"
                    spacing="compact"
                    onClick={onDismissInvalidatedAssociation}
                  >
                    Dismiss
                  </AdsButton>
                </>
              }
            >
              <p>{invalidatedAssociation.message}</p>
            </AdsSectionMessage>
          )}

          {warnings.length > 0 && !invalidatedAssociation && (
            <AdsSectionMessage
              appearance={
                readiness === 'unavailable' ? 'error' : 'warning'
              }
              title={
                readiness === 'unavailable'
                  ? 'Jira connection requires attention'
                  : 'Jira configuration notes'
              }
            >
              <ul className="ads-bullet-list">
                {warnings.map((w, idx) => (
                  <li key={`${idx}-${w.slice(0, 24)}`}>{w}</li>
                ))}
              </ul>
            </AdsSectionMessage>
          )}

          {/* Resume banner when a project creation workflow is in progress */}
          {!isCreatingProjectFlow &&
            !isSelectingProject &&
            projectCreationRecord &&
            projectCreationRecord.lifecycleStatus !== 'not_started' &&
            projectCreationRecord.lifecycleStatus !== 'created' && (
              <AdsSectionMessage
                appearance={
                  projectCreationRecord.lifecycleStatus === 'failed' ||
                  projectCreationRecord.lifecycleStatus === 'partially_configured'
                    ? 'warning'
                    : 'information'
                }
                title={`New Jira project workflow: ${projectCreationRecord.lifecycleStatus.replace(/_/g, ' ')}`}
                actions={
                  <AdsButton
                    appearance="default"
                    spacing="compact"
                    onClick={handleOpenCreateProjectFlow}
                  >
                    {projectCreationRecord.lifecycleStatus === 'partially_configured'
                      ? 'Review Setup'
                      : 'Resume Setup'}
                  </AdsButton>
                }
              >
                <p>
                  {projectCreationRecord.createdProject
                    ? `Project ${projectCreationRecord.createdProject.key} was created with some optional steps needing attention.`
                    : projectCreationRecord.editedConfig
                      ? `Draft configuration saved for "${projectCreationRecord.editedConfig.projectName}" (${projectCreationRecord.editedConfig.projectKey}). Review and confirm before creating in Jira.`
                      : 'A Jira project creation workflow is active for this PRD.'}
                </p>
              </AdsSectionMessage>
            )}

          {/* Connected Project Details */}
          {association && !isSelectingProject && !isCreatingProjectFlow && (
            <div className="ads-surface ads-stack-md">
              <div className="ads-section-subhead">
                <div>
                  <h3 className="ads-section-title">
                    Connected Jira Project: {association.projectName} (
                    <code>{association.projectKey}</code>)
                  </h3>
                  <p className="ads-section-subhead__desc">
                    Single primary Jira project linked to PRD{' '}
                    <strong>{page?.title ?? association.pageTitle}</strong>.
                  </p>
                </div>
                <div className="ads-inline-actions">
                  {association.projectWebUrl && onOpenExternalUrl && (
                    <AdsButton
                      appearance="subtle"
                      spacing="compact"
                      iconAfter="external-link"
                      onClick={() => onOpenExternalUrl(association.projectWebUrl!)}
                    >
                      Open project in Jira
                    </AdsButton>
                  )}
                  <AdsButton
                    appearance="subtle"
                    spacing="compact"
                    onClick={() => setConfirmDisconnectOpen(true)}
                  >
                    Disconnect
                  </AdsButton>
                </div>
              </div>

              <div>
                <h4 className="ads-subsection-title">User Permissions</h4>
                {renderPermissionLozenges(permissions)}
              </div>

              <div>
                <h4 className="ads-subsection-title">Issue Type Mappings</h4>
                <div className="ads-jira-mapping-grid">
                  {(['epic', 'story', 'task', 'subtask'] as const).map(
                    (kind) => {
                      const entry = association.issueTypeMappings[kind];
                      const meta = WORK_ITEM_KIND_LABELS[kind];
                      return (
                        <div key={kind} className="ads-jira-mapping-card">
                          <div className="ads-jira-mapping-card__head">
                            <strong>{meta.title}</strong>
                            <AdsLozenge
                              appearance={entry.supported ? 'success' : 'moved'}
                            >
                              {entry.supported
                                ? entry.issueTypeName ?? 'Mapped'
                                : 'Unsupported'}
                            </AdsLozenge>
                          </div>
                          <p className="ads-text-subtle">
                            {entry.limitationReason ??
                              `${meta.role} (${entry.suggestionSource.replace(/_/g, ' ')})`}
                          </p>
                        </div>
                      );
                    },
                  )}
                </div>
              </div>

              <AdsMetadataStrip
                collapsible={true}
                summaryLabel="Project technical details"
                defaultExpanded={false}
                items={[
                  {
                    label: 'Site URL',
                    value: <code>{association.siteUrl}</code>,
                  },
                  {
                    label: 'Project ID',
                    value: <code>{association.projectId}</code>,
                  },
                  {
                    label: 'Project Type',
                    value: (
                      <span>
                        {association.projectTypeKey}
                        {association.projectStyle
                          ? ` (${association.projectStyle})`
                          : ''}
                      </span>
                    ),
                  },
                  ...(association.acceptanceCriteriaFieldName
                    ? [
                        {
                          label: 'Acceptance Criteria Field',
                          value: (
                            <span>
                              {association.acceptanceCriteriaFieldName} (
                              <code>{association.acceptanceCriteriaFieldKey}</code>)
                            </span>
                          ),
                        },
                      ]
                    : []),
                ]}
              />

              {accessibleSites.length > 0 && (
                <AdsDisclosure title="Accessible Jira site & issue types">
                  <div className="ads-stack-sm">
                    <p>
                      <strong>Accessible sites:</strong>{' '}
                      {accessibleSites.map((s) => s.siteUrl).join(', ')}
                    </p>
                    <p>
                      <strong>Available issue types in {association.projectKey}:</strong>{' '}
                      {association.availableIssueTypes
                        .map((it) => `${it.name}${it.subtask ? ' (sub-task)' : ''}`)
                        .join(', ')}
                    </p>
                  </div>
                </AdsDisclosure>
              )}
            </div>
          )}

          {/* Two-path choice when no project is connected */}
          {!association &&
            !isSelectingProject &&
            !isCreatingProjectFlow &&
            !isLoadingStatus && (
              <div className="ads-surface ads-stack-md">
                <div>
                  <h3 className="ads-section-title">
                    Connect a Jira project to this PRD
                  </h3>
                  <p className="ads-section-subhead__desc">
                    Choose an existing Jira project or create a new project
                    configured from <strong>{page?.title ?? 'this PRD'}</strong>.
                  </p>
                </div>
                <div className="ads-jira-paths-grid">
                  <div className="ads-jira-path-card">
                    <div className="ads-jira-path-card__head">
                      <AdsLozenge appearance="default">Path A</AdsLozenge>
                      <h4 className="ads-subsection-title">
                        Connect an Existing Project
                      </h4>
                    </div>
                    <p className="ads-text-subtle">
                      Browse accessible Jira Cloud projects
                      {site ? ` on ${site.siteName ?? site.siteUrl}` : ''}, map
                      issue types, verify permissions, and link one primary project
                      to this PRD.
                    </p>
                    <div className="ads-jira-path-card__action">
                      <AdsButton
                        appearance="default"
                        onClick={handleOpenProjectPicker}
                      >
                        Select Existing Project
                      </AdsButton>
                    </div>
                  </div>

                  <div className="ads-jira-path-card ads-jira-path-card--accent">
                    <div className="ads-jira-path-card__head">
                      <AdsLozenge appearance="new">Path B</AdsLozenge>
                      <h4 className="ads-subsection-title">
                        Create a New Project from this PRD
                      </h4>
                    </div>
                    <p className="ads-text-subtle">
                      Configure a new Jira project prefilled from this PRD&apos;s
                      title and source link. Choose project type, template, lead,
                      and optional settings, then explicitly confirm creation.
                    </p>
                    <div className="ads-jira-path-card__action">
                      <AdsButton
                        appearance="primary"
                        iconBefore="plus"
                        onClick={handleOpenCreateProjectFlow}
                      >
                        Create New Project
                      </AdsButton>
                    </div>
                  </div>
                </div>
                {onOpenTeamLenses && (
                  <div>
                    <AdsButton appearance="subtle" spacing="compact" onClick={onOpenTeamLenses}>
                      Review Team Lenses first
                    </AdsButton>
                  </div>
                )}
              </div>
            )}

          {/* Path B: Deterministic Jira Project Creation Panel */}
          {isCreatingProjectFlow && (
            <JiraProjectCreationPanel
              pageId={page?.id}
              pageTitle={page?.title ?? 'Selected PRD'}
              prdWebUrl={page?.webUrl}
              spaceId={page?.space.id}
              spaceKey={page?.space.key}
              spaceName={page?.space.name}
              existingAssociation={association}
              record={projectCreationRecord}
              initialConfig={initialProjectConfig}
              reusedLegacyBlueprint={reusedLegacyBlueprint}
              options={creationOptions}
              leadResults={leadSearchResults}
              leadSearchRestrictedToSelf={leadSearchRestrictedToSelf}
              leadSearchNote={leadSearchNote}
              keyCheckResult={keyCheckResult}
              isLoadingOptions={isLoadingCreationOptions}
              isSearchingLeads={isSearchingLeads}
              isCheckingKey={isCheckingKey}
              isSavingDraft={isSavingProjectDraft}
              isValidating={isValidatingProjectCreation}
              isCreatingProject={isCreatingJiraProject}
              isRetryingSetup={isRetryingProjectSetup}
              error={creationError}
              recoveredExisting={recoveredExistingProject}
              onLoadOptions={onLoadCreationOptions}
              onSearchLeads={onSearchProjectLeads}
              onCheckKey={onCheckProjectKey}
              onSaveDraft={onSaveProjectDraft}
              onValidate={onValidateProjectCreation}
              onCreateProject={onCreateNewJiraProject}
              onRetrySetup={onRetryProjectSetup}
              onDismissError={onDismissCreationError}
              onClosePanel={() => setIsCreatingProjectFlow(false)}
              onOpenDeliveryPlan={() => {
                setIsCreatingProjectFlow(false);
                setActiveTab('delivery-plan');
              }}
              onOpenExternalUrl={onOpenExternalUrl}
              onNotify={onNotify}
            />
          )}

          {/* Project Selection & Configuration Panel */}
          {isSelectingProject && (
            <div className="ads-surface ads-stack-md">
              <div className="ads-section-subhead">
                <div>
                  <h3 className="ads-section-title">
                    Select Primary Jira Project
                  </h3>
                  <p className="ads-section-subhead__desc">
                    Each PRD workspace connects to one primary Jira project.
                    Issue types, required fields, and permissions are fetched live
                    from Jira Cloud.
                  </p>
                </div>
                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  onClick={() => setIsSelectingProject(false)}
                >
                  Cancel
                </AdsButton>
              </div>

              <div className="ads-jira-search-row">
                <label htmlFor={searchInputId} className="ads-sr-only">
                  Search Jira projects
                </label>
                <input
                  id={searchInputId}
                  type="search"
                  className="ads-input"
                  value={projectSearch}
                  placeholder="Search Jira projects by name or key..."
                  onChange={(e) => setProjectSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      onSearchProjects(projectSearch);
                    }
                  }}
                />
                <AdsButton
                  appearance="default"
                  isLoading={isDiscoveringProjects}
                  onClick={() => onSearchProjects(projectSearch)}
                >
                  {isDiscoveringProjects ? 'Searching...' : 'Search projects'}
                </AdsButton>
              </div>

              {projects.length > 0 && (
                <div className="ads-jira-project-list" role="listbox" aria-label="Accessible Jira projects">
                  {projects.map((proj) => {
                    const selected = draftProjectKey === proj.key;
                    return (
                      <button
                        key={proj.id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`ads-jira-project-option ${selected ? 'ads-jira-project-option--selected' : ''}`}
                        onClick={() => handleSelectProjectCard(proj)}
                      >
                        <div className="ads-jira-project-option__title">
                          <code>{proj.key}</code>
                          <span>{proj.name}</span>
                        </div>
                        <span className="ads-text-subtle">
                          {proj.projectTypeKey}
                          {proj.style ? ` · ${proj.style}` : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {isLoadingMetadata && (
                <AdsSectionSkeleton
                  label={`Inspecting project ${draftProjectKey}...`}
                  description="Loading project issue types, field metadata, priorities, and your Jira permissions."
                />
              )}

              {selectedProjectMetadata && !isLoadingMetadata && (
                <div className="ads-stack-md ads-jira-config-panel">
                  <div className="ads-section-subhead">
                    <div>
                      <h4 className="ads-subsection-title">
                        Project Configuration: {selectedProjectMetadata.project.name} (
                        <code>{selectedProjectMetadata.project.key}</code>)
                      </h4>
                    </div>
                  </div>

                  {renderPermissionLozenges(selectedProjectMetadata.permissions)}

                  {selectedProjectMetadata.warnings.length > 0 && (
                    <AdsSectionMessage
                      appearance="warning"
                      title="Project compatibility & permission notes"
                    >
                      <ul className="ads-bullet-list">
                        {selectedProjectMetadata.warnings.map((w, idx) => (
                          <li key={`${idx}-${w.slice(0, 24)}`}>{w}</li>
                        ))}
                      </ul>
                    </AdsSectionMessage>
                  )}

                  <div className="ads-jira-mapping-grid">
                    {(['epic', 'story', 'task', 'subtask'] as const).map(
                      (kind) => {
                        const meta = WORK_ITEM_KIND_LABELS[kind];
                        const suggested =
                          selectedProjectMetadata.suggestedMappings[kind];
                        const validChoices =
                          selectedProjectMetadata.issueTypes.filter((it) =>
                            kind === 'subtask'
                              ? it.subtask || it.hierarchyLevel === -1
                              : !it.subtask,
                          );
                        const selectId = `jira-map-${kind}`;

                        return (
                          <div key={kind} className="ads-jira-mapping-card">
                            <label
                              htmlFor={selectId}
                              className="ads-jira-mapping-card__label"
                            >
                              <strong>{meta.title}</strong>
                              <span className="ads-text-subtle">{meta.role}</span>
                            </label>
                            <select
                              id={selectId}
                              className="ads-select"
                              value={mappingOverrides[kind] ?? ''}
                              onChange={(e) =>
                                setMappingOverrides((prev) => ({
                                  ...prev,
                                  [kind]: e.target.value,
                                }))
                              }
                            >
                              <option value="">
                                Not mapped / Exclude or convert
                              </option>
                              {validChoices.map((it) => (
                                <option key={it.id} value={it.id}>
                                  {it.name}
                                  {typeof it.hierarchyLevel === 'number'
                                    ? ` (level ${it.hierarchyLevel})`
                                    : ''}
                                </option>
                              ))}
                            </select>
                            {suggested.limitationReason && (
                              <p className="ads-text-subtle">
                                {suggested.limitationReason}
                              </p>
                            )}
                          </div>
                        );
                      },
                    )}
                  </div>

                  <div className="ads-jira-extra-fields">
                    <div className="ads-field-group">
                      <label htmlFor={acFieldSelectId} className="ads-field-label">
                        Acceptance Criteria Jira Field (optional)
                      </label>
                      <select
                        id={acFieldSelectId}
                        className="ads-select"
                        value={acFieldOverride}
                        onChange={(e) => setAcFieldOverride(e.target.value)}
                      >
                        <option value="">
                          Include Acceptance Criteria in Issue Description (default)
                        </option>
                        {candidateAcFields.map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.name} ({f.key})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="ads-field-group">
                      <label htmlFor={labelsInputId} className="ads-field-label">
                        Default Labels (comma-separated, optional)
                      </label>
                      <input
                        id={labelsInputId}
                        type="text"
                        className="ads-input"
                        value={labelsInput}
                        onChange={(e) => setLabelsInput(e.target.value)}
                        placeholder="prd-lenses, q1-release"
                      />
                    </div>
                  </div>

                  <div className="ads-inline-actions">
                    <AdsButton
                      appearance="primary"
                      isLoading={isSavingProject}
                      disabled={
                        !selectedProjectMetadata.permissions.browseProjects ||
                        isSavingProject
                      }
                      onClick={() => void handleSaveConfiguration()}
                    >
                      {isSavingProject
                        ? 'Saving Project...'
                        : 'Save Jira Project Connection'}
                    </AdsButton>
                    <AdsButton
                      appearance="default"
                      onClick={() => setIsSelectingProject(false)}
                    >
                      Cancel
                    </AdsButton>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'delivery-plan' && (
        <DeliveryPlanReviewPanel
          association={association}
          plan={deliveryPlan}
          history={deliveryPlanHistory}
          sourceReadiness={sourceReadiness}
          extractedRequirements={extractedRequirements}
          isLoadingPlan={isLoadingPlan}
          isGeneratingPlan={isGeneratingPlan}
          isSavingMutation={isSavingPlanMutation}
          viewingHistoricalPlan={viewingHistoricalPlan}
          reusedCachedPlan={reusedCachedPlan}
          planError={planError}
          planWarnings={planWarnings}
          isCreatingJiraIssues={isCreatingJiraIssues}
          lastCreationResult={lastCreationResult}
          onGeneratePlan={onGenerateDeliveryPlan}
          onUpdateWorkItem={onUpdateWorkItem}
          onBulkUpdateReview={onBulkUpdateReview}
          onViewVersion={onViewPlanVersion}
          onDismissError={onDismissPlanError}
          onClearWarnings={onClearPlanWarnings}
          onCreateJiraIssues={onCreateJiraIssues}
          onOpenProjectSetup={() => {
            setActiveTab('overview');
            handleOpenProjectPicker();
          }}
          onOpenTeamLenses={onOpenTeamLenses}
          onNavigateToRequirement={onNavigateToRequirement}
          onOpenExternalUrl={onOpenExternalUrl}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'traceability' && (
        <JiraTraceabilityPanel
          traceability={traceability}
          isLoading={isLoadingTraceability}
          isRefreshingStatuses={isRefreshingStatuses}
          statusRefreshWarnings={statusRefreshWarnings}
          onRefreshStatuses={onRefreshIssueStatuses}
          onNavigateToRequirement={onNavigateToRequirement}
          onOpenExternalUrl={onOpenExternalUrl}
          onOpenDeliveryPlanTab={() => setActiveTab('delivery-plan')}
        />
      )}

      {activeTab === 'change-impact' && (
        <JiraChangeImpactPanel
          hasCreatedIssues={
            (traceability?.summary.createdIssuesCount ?? 0) > 0 ||
            (deliveryPlan?.validationSummary.createdCount ?? 0) > 0
          }
          impactSnapshot={impactSnapshot}
          syncHistory={syncHistory}
          hasSourceChanges={hasSourceChanges}
          detectedSourceChanges={detectedSourceChanges}
          isLoading={isLoadingChangeImpact}
          isAnalyzing={isAnalyzingImpact}
          isDecidingProposal={isDecidingProposal}
          isApplyingSync={isApplyingSync}
          lastSyncResult={lastSyncResult}
          onAnalyzeChangeImpact={onAnalyzeChangeImpact}
          onDecideProposal={onDecideProposal}
          onApplyApprovedUpdates={onApplyApprovedUpdates}
          onNavigateToRequirement={onNavigateToRequirement}
          onOpenExternalUrl={onOpenExternalUrl}
          onOpenDeliveryPlanTab={() => setActiveTab('delivery-plan')}
        />
      )}

      <AdsConfirmDialog
        isOpen={confirmDisconnectOpen}
        title="Disconnect Jira Project?"
        description="This removes the Jira project association for this PRD workspace. Existing issues already created in Jira will not be deleted."
        confirmLabel="Disconnect Jira Project"
        confirmAppearance="warning"
        cancelLabel="Keep Connection"
        onConfirm={() => void handleConfirmDisconnect()}
        onCancel={() => setConfirmDisconnectOpen(false)}
      />
    </section>
  );
};
