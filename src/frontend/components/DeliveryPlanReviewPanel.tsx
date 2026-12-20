import React, { useMemo, useState } from 'react';
import type { DeliveryPlanSourceReadiness } from '../hooks/useJiraIntegration';
import type {
  CreateJiraIssuesResult,
  DeliveryPlanDocument,
  DeliveryPlanError,
  DeliveryPlanHistoryEntry,
  DeliveryPriorityRecommendation,
  DeliveryTeam,
  DeliveryWorkItem,
  ExtractedRequirement,
  JiraWorkItemKind,
  StoredJiraProjectAssociation,
  TeamLensId,
  UpdateDeliveryWorkItemRequest,
} from '../types';
import {
  formatTimestamp,
  formatTokenUsage,
  getClassificationPresentation,
} from '../utils/statusPresentation';
import {
  AdsButton,
  AdsConfirmDialog,
  AdsDisclosure,
  AdsEmptyState,
  AdsLozenge,
  AdsSectionMessage,
  AdsSectionSkeleton,
  type AdsLozengeAppearance,
} from './ads';

export interface DeliveryPlanReviewPanelProps {
  association: StoredJiraProjectAssociation | null;
  plan: DeliveryPlanDocument | null;
  history: DeliveryPlanHistoryEntry[];
  sourceReadiness: DeliveryPlanSourceReadiness | null;
  extractedRequirements: ExtractedRequirement[];
  isLoadingPlan: boolean;
  isGeneratingPlan: boolean;
  isSavingMutation: boolean;
  viewingHistoricalPlan: boolean;
  reusedCachedPlan: boolean;
  planError: DeliveryPlanError | null;
  planWarnings: string[];
  isCreatingJiraIssues?: boolean;
  lastCreationResult?: Extract<CreateJiraIssuesResult, { ok: true }> | null;
  onGeneratePlan: (options?: {
    forceRegenerate?: boolean;
    selectedLenses?: TeamLensId[];
    allowPartialSpecs?: boolean;
  }) => void;
  onUpdateWorkItem: (
    request: Omit<UpdateDeliveryWorkItemRequest, 'pageId'>,
  ) => Promise<boolean>;
  onBulkUpdateReview: (params: {
    deliveryPlanId: string;
    workItemIds: string[];
    reviewStatus: 'draft' | 'approved' | 'excluded';
  }) => Promise<boolean>;
  onViewVersion: (deliveryPlanId: string | null) => void;
  onDismissError: () => void;
  onClearWarnings: () => void;
  onOpenProjectSetup: () => void;
  onOpenTeamLenses?: () => void;
  onNavigateToRequirement?: (requirementId: string) => void;
  onOpenExternalUrl?: (url: string) => void;
  onCreateJiraIssues?: (options: {
    deliveryPlanId: string;
    retryFailedOnly?: boolean;
  }) => Promise<boolean>;
  onOpenJiraCreationTab?: () => void;
  onNotify?: (params: {
    appearance: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
  }) => void;
}

const TEAM_LABELS: Record<DeliveryTeam, string> = {
  engineering: 'Engineering',
  design: 'Design',
  qa: 'QA',
};

const TEAM_LOZENGE: Record<DeliveryTeam, AdsLozengeAppearance> = {
  engineering: 'inprogress',
  design: 'new',
  qa: 'moved',
};

const REVIEW_META: Record<
  DeliveryWorkItem['reviewStatus'],
  { label: string; appearance: AdsLozengeAppearance }
> = {
  draft: { label: 'Draft', appearance: 'default' },
  approved: { label: 'Approved', appearance: 'success' },
  excluded: { label: 'Excluded', appearance: 'removed' },
};

const CREATION_META: Record<
  DeliveryWorkItem['jiraCreationStatus'],
  { label: string; appearance: AdsLozengeAppearance }
> = {
  not_created: { label: 'Not created', appearance: 'default' },
  created: { label: 'Created in Jira', appearance: 'success' },
  failed: { label: 'Creation failed', appearance: 'removed' },
};

const KIND_LABELS: Record<JiraWorkItemKind, string> = {
  epic: 'Epic',
  story: 'Story',
  task: 'Task',
  subtask: 'Sub-task',
};

export const DeliveryPlanReviewPanel: React.FC<DeliveryPlanReviewPanelProps> = ({
  association,
  plan,
  history,
  sourceReadiness,
  extractedRequirements,
  isLoadingPlan,
  isGeneratingPlan,
  isSavingMutation,
  viewingHistoricalPlan,
  reusedCachedPlan,
  planError,
  planWarnings,
  isCreatingJiraIssues = false,
  lastCreationResult = null,
  onGeneratePlan,
  onUpdateWorkItem,
  onBulkUpdateReview,
  onViewVersion,
  onDismissError,
  onClearWarnings,
  onOpenProjectSetup,
  onOpenTeamLenses,
  onNavigateToRequirement,
  onOpenExternalUrl,
  onCreateJiraIssues,
  onNotify,
}) => {
  const [collapsedNodes, setCollapsedNodes] = useState<Record<string, boolean>>({});
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [teamFilter, setTeamFilter] = useState<'all' | DeliveryTeam>('all');
  const [reviewFilter, setReviewFilter] = useState<
    'all' | DeliveryWorkItem['reviewStatus']
  >('all');
  const [allowPartialCheckbox, setAllowPartialCheckbox] = useState(false);
  const [confirmCreateMode, setConfirmCreateMode] = useState<
    null | 'all_approved' | 'retry_failed'
  >(null);

  // Draft editor state
  const [editSummary, setEditSummary] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editKind, setEditKind] = useState<JiraWorkItemKind>('task');
  const [editTeam, setEditTeam] = useState<DeliveryTeam>('engineering');
  const [editPriority, setEditPriority] =
    useState<DeliveryPriorityRecommendation>('medium');
  const [editParentId, setEditParentId] = useState<string>('');
  const [editDepIds, setEditDepIds] = useState<string[]>([]);
  const [editAcText, setEditAcText] = useState('');
  const [editReqIds, setEditReqIds] = useState<string[]>([]);

  const itemsById = useMemo(
    () => new Map((plan?.workItems ?? []).map((w) => [w.workItemId, w])),
    [plan?.workItems],
  );

  const selectedItem = useMemo(() => {
    if (!plan) return null;
    if (selectedItemId && itemsById.has(selectedItemId)) {
      return itemsById.get(selectedItemId) ?? null;
    }
    return plan.workItems[0] ?? null;
  }, [plan, selectedItemId, itemsById]);

  const filteredItems = useMemo(() => {
    if (!plan) return [];
    return plan.workItems.filter((item) => {
      if (teamFilter !== 'all' && item.responsibleTeam !== teamFilter) {
        return false;
      }
      if (reviewFilter !== 'all' && item.reviewStatus !== reviewFilter) {
        return false;
      }
      return true;
    });
  }, [plan, teamFilter, reviewFilter]);

  // Build hierarchical tree structure for display
  const treeRows = useMemo(() => {
    const visibleSet = new Set(filteredItems.map((i) => i.workItemId));
    const allItems = plan?.workItems ?? [];
    const childrenByParent = new Map<string | null, DeliveryWorkItem[]>();

    for (const item of allItems) {
      if (!visibleSet.has(item.workItemId)) continue;
      const parentKey =
        item.parentWorkItemId && visibleSet.has(item.parentWorkItemId)
          ? item.parentWorkItemId
          : null;
      const list = childrenByParent.get(parentKey) ?? [];
      list.push(item);
      childrenByParent.set(parentKey, list);
    }

    const rows: Array<{
      item: DeliveryWorkItem;
      depth: number;
      hasChildren: boolean;
    }> = [];
    const visited = new Set<string>();

    const walk = (parentId: string | null, depth: number) => {
      const children = childrenByParent.get(parentId) ?? [];
      for (const child of children) {
        if (visited.has(child.workItemId)) continue;
        visited.add(child.workItemId);
        const subChildren = childrenByParent.get(child.workItemId) ?? [];
        rows.push({
          item: child,
          depth,
          hasChildren: subChildren.length > 0,
        });
        if (!collapsedNodes[child.workItemId]) {
          walk(child.workItemId, depth + 1);
        }
      }
    };

    walk(null, 0);
    // Catch any cyclic/orphaned items so none are hidden
    for (const item of filteredItems) {
      if (!visited.has(item.workItemId)) {
        rows.push({ item, depth: 0, hasChildren: false });
      }
    }
    return rows;
  }, [filteredItems, plan?.workItems, collapsedNodes]);

  const startEditing = (item: DeliveryWorkItem) => {
    setSelectedItemId(item.workItemId);
    setEditingItemId(item.workItemId);
    setEditSummary(item.summary);
    setEditDescription(item.description);
    setEditKind(item.workItemKind);
    setEditTeam(item.responsibleTeam);
    setEditPriority(item.priority);
    setEditParentId(item.parentWorkItemId ?? '');
    setEditDepIds(item.dependencyWorkItemIds);
    setEditAcText(item.acceptanceCriteria.join('\n'));
    setEditReqIds(item.sourceRequirementIds);
  };

  const handleSaveEdit = async () => {
    if (!plan || !editingItemId) return;
    const acList = editAcText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const ok = await onUpdateWorkItem({
      deliveryPlanId: plan.deliveryPlanId,
      workItemId: editingItemId,
      summary: editSummary,
      description: editDescription,
      workItemKind: editKind,
      responsibleTeam: editTeam,
      priority: editPriority,
      parentWorkItemId: editParentId.trim() ? editParentId.trim() : null,
      dependencyWorkItemIds: editDepIds,
      acceptanceCriteria: acList,
      sourceRequirementIds: editReqIds,
    });

    if (ok) {
      setEditingItemId(null);
      onNotify?.({
        appearance: 'success',
        title: `Updated ${editingItemId}`,
        description: 'Work item edits and traceability were saved.',
      });
    }
  };

  const handleReviewChange = async (
    item: DeliveryWorkItem,
    nextStatus: 'draft' | 'approved' | 'excluded',
  ) => {
    if (!plan) return;
    const ok = await onUpdateWorkItem({
      deliveryPlanId: plan.deliveryPlanId,
      workItemId: item.workItemId,
      reviewStatus: nextStatus,
    });
    if (ok) {
      onNotify?.({
        appearance: nextStatus === 'approved' ? 'success' : 'info',
        title: `${item.workItemId} marked ${nextStatus}`,
      });
    }
  };

  const handleApproveAllValid = async () => {
    if (!plan) return;
    const eligibleIds = plan.workItems
      .filter(
        (w) =>
          w.reviewStatus !== 'excluded' &&
          w.jiraCreationStatus !== 'created',
      )
      .map((w) => w.workItemId);
    if (eligibleIds.length === 0) return;

    const ok = await onBulkUpdateReview({
      deliveryPlanId: plan.deliveryPlanId,
      workItemIds: eligibleIds,
      reviewStatus: 'approved',
    });
    if (ok) {
      onNotify?.({
        appearance: 'success',
        title: 'Bulk approval complete',
        description: 'Valid work items were approved for Jira creation.',
      });
    }
  };

  const approvedUncreatedCount = plan
    ? plan.workItems.filter(
        (w) =>
          w.reviewStatus === 'approved' && w.jiraCreationStatus !== 'created',
      ).length
    : 0;
  const approvedFailedCount = plan
    ? plan.workItems.filter(
        (w) =>
          w.reviewStatus === 'approved' && w.jiraCreationStatus === 'failed',
      ).length
    : 0;

  const handleConfirmCreateIssues = async () => {
    if (!plan || !onCreateJiraIssues || !confirmCreateMode) return;
    const retryFailedOnly = confirmCreateMode === 'retry_failed';
    setConfirmCreateMode(null);
    const ok = await onCreateJiraIssues({
      deliveryPlanId: plan.deliveryPlanId,
      retryFailedOnly,
    });
    if (ok) {
      onNotify?.({
        appearance: 'success',
        title: 'Jira creation completed',
        description: 'Review created issue keys and any remaining errors below.',
      });
    }
  };

  if (!association) {
    return (
      <AdsEmptyState
        icon="layers"
        heading="Connect a Jira project first"
        description="Select a primary Jira project for this PRD workspace before generating or reviewing a delivery plan."
        primaryAction={
          <AdsButton appearance="primary" onClick={onOpenProjectSetup}>
            Connect Jira Project
          </AdsButton>
        }
      />
    );
  }

  return (
    <div className="ads-stack-lg">
      {/* Source Specification Readiness Card */}
      <div className="ads-surface ads-stack-md">
        <div className="ads-section-subhead">
          <div>
            <h3 className="ads-section-title">
              Team Specification Inputs ({association.projectKey})
            </h3>
            <p className="ads-section-subhead__desc">
              Only current, explicitly approved team specifications are used to
              generate the unified Jira delivery plan.
            </p>
          </div>
          <div className="ads-inline-actions">
            {onOpenTeamLenses && (
              <AdsButton
                appearance="subtle"
                spacing="compact"
                onClick={onOpenTeamLenses}
              >
                Open Team Lenses
              </AdsButton>
            )}
            <AdsButton
              appearance="primary"
              isLoading={isGeneratingPlan}
              disabled={
                isGeneratingPlan ||
                !sourceReadiness?.anyApprovedAndCurrent ||
                (!sourceReadiness?.allApprovedAndCurrent && !allowPartialCheckbox)
              }
              onClick={() =>
                onGeneratePlan({
                  forceRegenerate: Boolean(plan),
                  allowPartialSpecs:
                    !sourceReadiness?.allApprovedAndCurrent &&
                    allowPartialCheckbox,
                })
              }
            >
              {isGeneratingPlan
                ? 'Generating Delivery Plan...'
                : plan
                  ? 'Regenerate Delivery Plan'
                  : 'Generate Unified Delivery Plan'}
            </AdsButton>
          </div>
        </div>

        {sourceReadiness && (
          <div className="ads-jira-mapping-grid">
            {(['engineering', 'design', 'qa'] as const).map((lens) => {
              const meta = sourceReadiness[lens];
              return (
                <div key={lens} className="ads-jira-mapping-card">
                  <div className="ads-jira-mapping-card__head">
                    <strong>{TEAM_LABELS[lens]} Lens</strong>
                    <AdsLozenge
                      appearance={
                        meta.included
                          ? 'success'
                          : meta.isStale
                            ? 'moved'
                            : 'default'
                      }
                    >
                      {meta.included
                        ? 'Approved & current'
                        : meta.isStale
                          ? 'Stale'
                          : meta.reviewStatus === 'missing'
                            ? 'Not generated'
                            : meta.reviewStatus ?? 'Unapproved'}
                    </AdsLozenge>
                  </div>
                  <p className="ads-text-subtle">
                    {meta.included
                      ? `Spec ${meta.specificationId ?? ''}`
                      : meta.unavailableReason}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {sourceReadiness &&
          !sourceReadiness.allApprovedAndCurrent &&
          sourceReadiness.anyApprovedAndCurrent && (
            <label className="ads-checkbox-row">
              <input
                type="checkbox"
                checked={allowPartialCheckbox}
                onChange={(e) => setAllowPartialCheckbox(e.target.checked)}
              />
              <span>
                Generate using only the currently approved specification(s) and
                disclose missing/unapproved team specs (missing team work will not
                be fabricated).
              </span>
            </label>
          )}
      </div>

      {planError && (
        <AdsSectionMessage
          appearance="error"
          title={`Delivery Plan Error (${planError.code})`}
          actions={
            <AdsButton
              appearance="subtle"
              spacing="compact"
              onClick={onDismissError}
            >
              Dismiss
            </AdsButton>
          }
        >
          <p>{planError.message}</p>
          {planError.unavailableLenses &&
            planError.unavailableLenses.length > 0 && (
              <ul className="ads-bullet-list">
                {planError.unavailableLenses.map((u) => (
                  <li key={u.lens}>
                    <strong>{TEAM_LABELS[u.lens as DeliveryTeam] ?? u.lens}:</strong>{' '}
                    {u.reason}
                  </li>
                ))}
              </ul>
            )}
        </AdsSectionMessage>
      )}

      {planWarnings.length > 0 && (
        <AdsSectionMessage
          appearance="warning"
          title="Relationship & Review Warnings"
          actions={
            <AdsButton
              appearance="subtle"
              spacing="compact"
              onClick={onClearWarnings}
            >
              Dismiss
            </AdsButton>
          }
        >
          <ul className="ads-bullet-list">
            {planWarnings.map((w, i) => (
              <li key={`${i}-${w.slice(0, 20)}`}>{w}</li>
            ))}
          </ul>
        </AdsSectionMessage>
      )}

      {isGeneratingPlan && (
        <AdsSectionSkeleton
          label="Synthesizing unified Jira delivery plan..."
          description="Normalizing approved Engineering, Design, and QA specifications, deduplicating overlapping work, identifying cross-team dependencies, and mapping requirement traceability."
        />
      )}

      {isLoadingPlan && !plan && !isGeneratingPlan && (
        <AdsSectionSkeleton
          label="Loading delivery plan..."
          description="Retrieving saved Jira delivery plan and history."
        />
      )}

      {!plan && !isLoadingPlan && !isGeneratingPlan && (
        <AdsEmptyState
          icon="sparkle"
          heading="No delivery plan generated yet"
          description="Once your team specifications are approved, generate a unified delivery plan to review Epics, Stories, Tasks, and Sub-tasks before anything is created in Jira."
        />
      )}

      {plan && (
        <div className="ads-stack-lg">
          {plan.subsetDisclosure && (
            <AdsSectionMessage
              appearance="warning"
              title="Partial Team Specification Input"
            >
              <p>{plan.subsetDisclosure}</p>
            </AdsSectionMessage>
          )}

          {reusedCachedPlan && (
            <AdsSectionMessage
              appearance="information"
              title="Reused Saved Delivery Plan"
            >
              <p>
                An up-to-date delivery plan already exists for the current PRD,
                specifications, and Jira project.
              </p>
            </AdsSectionMessage>
          )}

          {viewingHistoricalPlan && (
            <AdsSectionMessage
              appearance="information"
              title={`Viewing Historical Delivery Plan v${plan.version}`}
              actions={
                <AdsButton
                  appearance="default"
                  spacing="compact"
                  onClick={() => onViewVersion(null)}
                >
                  Return to latest plan
                </AdsButton>
              }
            >
              <p>
                Historical plan snapshots are read-only. Return to the latest
                version to edit, approve, or create Jira issues.
              </p>
            </AdsSectionMessage>
          )}

          {/* 4 Clickable Plan KPI Stat Tiles */}
          <div className="ads-ov-stats" aria-label="Delivery plan counters">
            <button
              type="button"
              className={`ads-ov-stat ${
                teamFilter === 'all' && reviewFilter === 'all'
                  ? 'ads-req-stat--active'
                  : ''
              }`}
              onClick={() => {
                setTeamFilter('all');
                setReviewFilter('all');
              }}
            >
              <span className="ads-ov-stat__label">Total work items</span>
              <span className="ads-ov-stat__value">
                {plan.validationSummary.totalItems}
              </span>
              <span className="ads-ov-stat__caption">Show all items</span>
            </button>

            <button
              type="button"
              className={`ads-ov-stat ${
                reviewFilter === 'approved' ? 'ads-req-stat--active' : ''
              }`}
              onClick={() =>
                setReviewFilter((prev) =>
                  prev === 'approved' ? 'all' : 'approved',
                )
              }
            >
              <span className="ads-ov-stat__label">Approved / Pending</span>
              <span className="ads-ov-stat__value">
                {plan.validationSummary.approvedCount}
                <span className="ads-ov-stat__denom">
                  /{plan.validationSummary.totalItems}
                </span>
              </span>
              <span className="ads-ov-stat__caption">
                {plan.validationSummary.draftCount} draft awaiting review
              </span>
            </button>

            <button
              type="button"
              className={`ads-ov-stat ${
                reviewFilter === 'excluded' ? 'ads-req-stat--active' : ''
              }`}
              onClick={() =>
                setReviewFilter((prev) =>
                  prev === 'excluded' ? 'all' : 'excluded',
                )
              }
            >
              <span className="ads-ov-stat__label">Excluded / Invalid</span>
              <span className="ads-ov-stat__value">
                {plan.validationSummary.excludedCount}
              </span>
              <span
                className={`ads-ov-stat__caption ${
                  plan.validationSummary.invalidCount > 0
                    ? 'ads-ov-stat__caption--warn'
                    : ''
                }`}
              >
                {plan.validationSummary.invalidCount} invalid
              </span>
            </button>

            <div className="ads-ov-stat ads-jira2-stat-static">
              <span className="ads-ov-stat__label">Created in Jira</span>
              <span className="ads-ov-stat__value">
                {plan.validationSummary.createdCount}
              </span>
              <span
                className={`ads-ov-stat__caption ${
                  plan.validationSummary.failedCount > 0
                    ? 'ads-ov-stat__caption--warn'
                    : ''
                }`}
              >
                {plan.validationSummary.failedCount > 0
                  ? `${plan.validationSummary.failedCount} failed`
                  : `${approvedUncreatedCount} ready to create`}
              </span>
            </div>
          </div>

          <div className="ads-surface ads-stack-md">
            <div className="ads-section-subhead">
              <div>
                <h3 className="ads-section-title">
                  Delivery Plan v{plan.version} — Executive Summary
                </h3>
                <p className="ads-text-subtle">
                  Generated {formatTimestamp(plan.generatedAt) ?? plan.generatedAt}{' '}
                  · Model: <code>{plan.model}</code>
                  {plan.usage ? ` · ${formatTokenUsage(plan.usage) ?? ''}` : ''}
                </p>
              </div>
              {!viewingHistoricalPlan && (
                <div className="ads-inline-actions">
                  <AdsButton
                    appearance="default"
                    spacing="compact"
                    disabled={isSavingMutation || isCreatingJiraIssues}
                    onClick={() => void handleApproveAllValid()}
                  >
                    Approve all valid items
                  </AdsButton>
                  {onCreateJiraIssues && approvedFailedCount > 0 && (
                    <AdsButton
                      appearance="default"
                      spacing="compact"
                      isLoading={isCreatingJiraIssues}
                      disabled={isCreatingJiraIssues || isSavingMutation}
                      onClick={() => setConfirmCreateMode('retry_failed')}
                    >
                      Retry {approvedFailedCount} failed item(s)
                    </AdsButton>
                  )}
                  {onCreateJiraIssues && (
                    <AdsButton
                      appearance="primary"
                      spacing="compact"
                      isLoading={isCreatingJiraIssues}
                      disabled={
                        isCreatingJiraIssues ||
                        isSavingMutation ||
                        approvedUncreatedCount === 0
                      }
                      onClick={() => setConfirmCreateMode('all_approved')}
                    >
                      {isCreatingJiraIssues
                        ? 'Creating in Jira...'
                        : `Create ${approvedUncreatedCount} Approved Issue(s) in Jira`}
                    </AdsButton>
                  )}
                </div>
              )}
            </div>

            <p>{plan.executiveSummary}</p>

            {/* Compact Plan Approval & Creation Progress Bar */}
            {plan.validationSummary.totalItems > 0 && (
              <div className="ads-jira2-plan-progress">
                <span className="ads-jira2-plan-progress__label">
                  Approval progress:{' '}
                  <strong>
                    {plan.validationSummary.approvedCount}/
                    {plan.validationSummary.totalItems}
                  </strong>{' '}
                  (
                  {Math.round(
                    (plan.validationSummary.approvedCount /
                      plan.validationSummary.totalItems) *
                      100,
                  )}
                  %)
                </span>
                <progress
                  className={`ads-ov-progress-bar ${
                    plan.validationSummary.approvedCount ===
                    plan.validationSummary.totalItems
                      ? 'ads-ov-progress-bar--complete'
                      : ''
                  }`}
                  value={plan.validationSummary.approvedCount}
                  max={plan.validationSummary.totalItems}
                  aria-label="Delivery plan approval progress"
                />
              </div>
            )}

            {lastCreationResult && (
              <AdsSectionMessage
                appearance={
                  lastCreationResult.summary.failedCount > 0 ||
                  lastCreationResult.summary.blockedCount > 0
                    ? 'warning'
                    : 'success'
                }
                title={`Jira Creation Summary (${lastCreationResult.summary.createdNowCount} created, ${lastCreationResult.summary.failedCount} failed, ${lastCreationResult.summary.alreadyCreatedCount} skipped as existing)`}
              >
                <div className="ads-stack-sm">
                  <p>
                    Total approved: {lastCreationResult.summary.totalApproved} ·
                    Created now: {lastCreationResult.summary.createdNowCount} ·
                    Previously created:{' '}
                    {lastCreationResult.summary.alreadyCreatedCount} · Failed:{' '}
                    {lastCreationResult.summary.failedCount} · Blocked:{' '}
                    {lastCreationResult.summary.blockedCount} · Dependency links
                    created: {lastCreationResult.summary.linksCreatedCount}
                  </p>
                  {lastCreationResult.summary.linkWarnings.length > 0 && (
                    <ul className="ads-bullet-list">
                      {lastCreationResult.summary.linkWarnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  )}
                  <ul className="ads-bullet-list">
                    {lastCreationResult.itemResults.map((r) => (
                      <li key={r.workItemId}>
                        <code>{r.workItemId}</code> — {r.summary}:{' '}
                        <strong>{r.status.replace(/_/g, ' ')}</strong>
                        {r.jiraIssueKey && (
                          <>
                            {' '}
                            (
                            {r.jiraIssueUrl && onOpenExternalUrl ? (
                              <AdsButton
                                appearance="link"
                                spacing="compact"
                                onClick={() => onOpenExternalUrl(r.jiraIssueUrl!)}
                              >
                                {r.jiraIssueKey}
                              </AdsButton>
                            ) : (
                              <code>{r.jiraIssueKey}</code>
                            )}
                            )
                          </>
                        )}
                        {r.createdAt
                          ? ` · ${formatTimestamp(r.createdAt) ?? r.createdAt}`
                          : ''}
                        {r.error ? ` — ${r.error}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              </AdsSectionMessage>
            )}

            {(plan.deduplicationNotes.length > 0 ||
              plan.unresolvedQuestions.length > 0) && (
              <AdsDisclosure title="Deduplication notes & unresolved questions">
                <div className="ads-stack-sm">
                  {plan.deduplicationNotes.length > 0 && (
                    <div>
                      <strong>Cross-team deduplication:</strong>
                      <ul className="ads-bullet-list">
                        {plan.deduplicationNotes.map((n, i) => (
                          <li key={`dedup-${i}`}>{n}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {plan.unresolvedQuestions.length > 0 && (
                    <div>
                      <strong>Unresolved questions surfaced:</strong>
                      <ul className="ads-bullet-list">
                        {plan.unresolvedQuestions.map((q, i) => (
                          <li key={`uq-${i}`}>{q}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </AdsDisclosure>
            )}
          </div>

          {/* Sleek Pill Filter Toolbar */}
          <div className="ads-jira2-filter-bar">
            <div className="ads-tab-pills" role="group" aria-label="Filter by team">
              {(['all', 'engineering', 'design', 'qa'] as const).map((t) => {
                const isSelected = teamFilter === t;
                const count =
                  t === 'all'
                    ? plan.workItems.length
                    : plan.workItems.filter((w) => w.responsibleTeam === t).length;
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={isSelected}
                    className={`ads-tab-pill ${
                      isSelected ? 'ads-tab-pill--active' : ''
                    } ${count === 0 && t !== 'all' ? 'ads-tab-pill--zero' : ''}`}
                    onClick={() => setTeamFilter(t)}
                  >
                    <span>{t === 'all' ? 'All teams' : TEAM_LABELS[t]}</span>
                    <span className="ads-tab-pill__count">{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="ads-jira2-filter-right">
              <div className="ads-tab-pills" role="group" aria-label="Filter by review status">
                {(['all', 'draft', 'approved', 'excluded'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={reviewFilter === st}
                    className={`ads-tab-pill ${
                      reviewFilter === st ? 'ads-tab-pill--active' : ''
                    }`}
                    onClick={() => setReviewFilter(st)}
                  >
                    <span>{st === 'all' ? 'All' : REVIEW_META[st].label}</span>
                  </button>
                ))}
              </div>
              <AdsButton
                appearance="subtle"
                spacing="compact"
                onClick={() => setCollapsedNodes({})}
              >
                Expand all
              </AdsButton>
              <AdsButton
                appearance="subtle"
                spacing="compact"
                onClick={() => {
                  const next: Record<string, boolean> = {};
                  for (const item of plan.workItems) {
                    next[item.workItemId] = true;
                  }
                  setCollapsedNodes(next);
                }}
              >
                Collapse
              </AdsButton>
            </div>
          </div>

          {/* Hierarchical Work Breakdown + Detail Inspector Split */}
          <div className="ads-jira-plan-split">
            <div className="ads-jira-tree" role="tree" aria-label="Delivery work breakdown">
              {treeRows.map(({ item, depth, hasChildren }) => {
                const isSelected = selectedItem?.workItemId === item.workItemId;
                const isCollapsed = Boolean(collapsedNodes[item.workItemId]);
                const reviewMeta = REVIEW_META[item.reviewStatus];
                const creationMeta = CREATION_META[item.jiraCreationStatus];
                const hasErrors =
                  item.validationErrors.length > 0 &&
                  item.reviewStatus !== 'excluded';

                return (
                  <div
                    key={item.workItemId}
                    role="treeitem"
                    aria-selected={isSelected}
                    className={`ads-jira-tree-row ${
                      isSelected ? 'ads-jira-tree-row--selected' : ''
                    } ${
                      item.reviewStatus === 'excluded'
                        ? 'ads-jira-tree-row--excluded'
                        : ''
                    }`}
                    style={{ paddingLeft: `${12 + depth * 22}px` }}
                    onClick={() => setSelectedItemId(item.workItemId)}
                  >
                    <div className="ads-jira-tree-row__top">
                      <div className="ads-jira-tree-row__title">
                        {hasChildren && (
                          <button
                            type="button"
                            className="ads-tree-toggle"
                            aria-label={
                              isCollapsed ? 'Expand children' : 'Collapse children'
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              setCollapsedNodes((prev) => ({
                                ...prev,
                                [item.workItemId]: !prev[item.workItemId],
                              }));
                            }}
                          >
                            {isCollapsed ? '▸' : '▾'}
                          </button>
                        )}
                        <code className="ads-id-tag">{item.workItemId}</code>
                        <span
                          className={`ads-jira2-team-dot ads-jira2-team-dot--${item.responsibleTeam}`}
                          title={TEAM_LABELS[item.responsibleTeam]}
                          aria-label={TEAM_LABELS[item.responsibleTeam]}
                        />
                        <span className="ads-jira2-kind-chip">
                          {item.proposedIssueTypeName}
                        </span>
                        <span className="ads-jira-tree-row__summary">
                          {item.summary}
                        </span>
                      </div>

                      <div className="ads-jira-tree-row__badges">
                        {hasErrors && (
                          <AdsLozenge appearance="removed">Invalid</AdsLozenge>
                        )}
                        <AdsLozenge appearance={reviewMeta.appearance}>
                          {reviewMeta.label}
                        </AdsLozenge>
                        {item.jiraCreationStatus !== 'not_created' && (
                          <AdsLozenge appearance={creationMeta.appearance}>
                            {item.jiraIssueKey ?? creationMeta.label}
                          </AdsLozenge>
                        )}
                      </div>
                    </div>

                    <div className="ads-jira-tree-row__meta">
                      <span>Priority: {item.priority}</span>
                      {item.sourceRequirementIds.length > 0 && (
                        <span>
                          Reqs: {item.sourceRequirementIds.join(', ')}
                        </span>
                      )}
                      {item.dependencyWorkItemIds.length > 0 && (
                        <span>
                          Depends on: {item.dependencyWorkItemIds.join(', ')}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Selected Work Item Detail & Editor */}
            {selectedItem && (
              <aside
                className="ads-surface ads-jira-detail"
                aria-label={`Details for ${selectedItem.workItemId}`}
              >
                <div className="ads-section-subhead">
                  <div>
                    <div className="ads-inline-meta">
                      <code>{selectedItem.workItemId}</code>
                      <AdsLozenge appearance={TEAM_LOZENGE[selectedItem.responsibleTeam]}>
                        {TEAM_LABELS[selectedItem.responsibleTeam]}
                      </AdsLozenge>
                      <AdsLozenge appearance={REVIEW_META[selectedItem.reviewStatus].appearance}>
                        {REVIEW_META[selectedItem.reviewStatus].label}
                      </AdsLozenge>
                    </div>
                    <h4 className="ads-subsection-title">
                      {selectedItem.summary}
                    </h4>
                  </div>

                  {selectedItem.jiraIssueUrl && onOpenExternalUrl && (
                    <AdsButton
                      appearance="subtle"
                      spacing="compact"
                      iconAfter="external-link"
                      onClick={() => onOpenExternalUrl(selectedItem.jiraIssueUrl!)}
                    >
                      {selectedItem.jiraIssueKey ?? 'Open in Jira'}
                    </AdsButton>
                  )}
                </div>

                {selectedItem.validationErrors.length > 0 && (
                  <AdsSectionMessage
                    appearance="error"
                    title="Validation Errors"
                  >
                    <ul className="ads-bullet-list">
                      {selectedItem.validationErrors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </AdsSectionMessage>
                )}

                {!viewingHistoricalPlan &&
                  selectedItem.jiraCreationStatus !== 'created' && (
                    <div className="ads-inline-actions">
                      {selectedItem.reviewStatus !== 'approved' && (
                        <AdsButton
                          appearance="primary"
                          spacing="compact"
                          isLoading={isSavingMutation}
                          onClick={() =>
                            void handleReviewChange(selectedItem, 'approved')
                          }
                        >
                          Approve
                        </AdsButton>
                      )}
                      {selectedItem.reviewStatus !== 'excluded' && (
                        <AdsButton
                          appearance="default"
                          spacing="compact"
                          isLoading={isSavingMutation}
                          onClick={() =>
                            void handleReviewChange(selectedItem, 'excluded')
                          }
                        >
                          Exclude
                        </AdsButton>
                      )}
                      {selectedItem.reviewStatus !== 'draft' && (
                        <AdsButton
                          appearance="subtle"
                          spacing="compact"
                          isLoading={isSavingMutation}
                          onClick={() =>
                            void handleReviewChange(selectedItem, 'draft')
                          }
                        >
                          Revert to draft
                        </AdsButton>
                      )}
                      {editingItemId !== selectedItem.workItemId && (
                        <AdsButton
                          appearance="default"
                          spacing="compact"
                          iconBefore="edit"
                          onClick={() => startEditing(selectedItem)}
                        >
                          Edit item
                        </AdsButton>
                      )}
                    </div>
                  )}

                {editingItemId === selectedItem.workItemId ? (
                  <div className="ads-stack-md ads-jira-editor">
                    <div className="ads-field-group">
                      <label className="ads-field-label">Summary</label>
                      <input
                        type="text"
                        className="ads-input"
                        value={editSummary}
                        maxLength={255}
                        onChange={(e) => setEditSummary(e.target.value)}
                      />
                    </div>

                    <div className="ads-field-group">
                      <label className="ads-field-label">Description</label>
                      <textarea
                        className="ads-textarea"
                        rows={5}
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                      />
                    </div>

                    <div className="ads-jira-extra-fields">
                      <div className="ads-field-group">
                        <label className="ads-field-label">Work Item Type</label>
                        <select
                          className="ads-select"
                          value={editKind}
                          onChange={(e) =>
                            setEditKind(e.target.value as JiraWorkItemKind)
                          }
                        >
                          {(['epic', 'story', 'task', 'subtask'] as const).map(
                            (k) => (
                              <option key={k} value={k}>
                                {KIND_LABELS[k]} (
                                {association.issueTypeMappings[k].supported
                                  ? association.issueTypeMappings[k]
                                      .issueTypeName
                                  : 'Unsupported in project'}
                                )
                              </option>
                            ),
                          )}
                        </select>
                      </div>

                      <div className="ads-field-group">
                        <label className="ads-field-label">Responsible Team</label>
                        <select
                          className="ads-select"
                          value={editTeam}
                          onChange={(e) =>
                            setEditTeam(e.target.value as DeliveryTeam)
                          }
                        >
                          <option value="engineering">Engineering</option>
                          <option value="design">Design</option>
                          <option value="qa">QA</option>
                        </select>
                      </div>

                      <div className="ads-field-group">
                        <label className="ads-field-label">Priority</label>
                        <select
                          className="ads-select"
                          value={editPriority}
                          onChange={(e) =>
                            setEditPriority(
                              e.target.value as DeliveryPriorityRecommendation,
                            )
                          }
                        >
                          <option value="critical">Critical</option>
                          <option value="high">High</option>
                          <option value="medium">Medium</option>
                          <option value="low">Low</option>
                        </select>
                      </div>

                      <div className="ads-field-group">
                        <label className="ads-field-label">Parent Work Item</label>
                        <select
                          className="ads-select"
                          value={editParentId}
                          onChange={(e) => setEditParentId(e.target.value)}
                        >
                          <option value="">None (top-level)</option>
                          {plan.workItems
                            .filter(
                              (w) =>
                                w.workItemId !== selectedItem.workItemId &&
                                w.workItemKind !== 'subtask',
                            )
                            .map((w) => (
                              <option key={w.workItemId} value={w.workItemId}>
                                {w.workItemId}: {w.summary} ({w.workItemKind})
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    <div className="ads-field-group">
                      <label className="ads-field-label">
                        Acceptance Criteria (one per line)
                      </label>
                      <textarea
                        className="ads-textarea"
                        rows={3}
                        value={editAcText}
                        onChange={(e) => setEditAcText(e.target.value)}
                      />
                    </div>

                    <div className="ads-field-group">
                      <span className="ads-field-label">
                        Dependencies (blocked by)
                      </span>
                      <div className="ads-jira-checkbox-grid">
                        {plan.workItems
                          .filter(
                            (w) => w.workItemId !== selectedItem.workItemId,
                          )
                          .map((w) => (
                            <label key={w.workItemId} className="ads-checkbox-row">
                              <input
                                type="checkbox"
                                checked={editDepIds.includes(w.workItemId)}
                                onChange={(e) =>
                                  setEditDepIds((prev) =>
                                    e.target.checked
                                      ? [...prev, w.workItemId]
                                      : prev.filter((id) => id !== w.workItemId),
                                  )
                                }
                              />
                              <span>
                                <code>{w.workItemId}</code> {w.summary}
                              </span>
                            </label>
                          ))}
                      </div>
                    </div>

                    {extractedRequirements.length > 0 && (
                      <div className="ads-field-group">
                        <span className="ads-field-label">
                          Source Requirements
                        </span>
                        <div className="ads-jira-checkbox-grid">
                          {extractedRequirements.map((req) => (
                            <label key={req.id} className="ads-checkbox-row">
                              <input
                                type="checkbox"
                                checked={editReqIds.includes(req.id)}
                                onChange={(e) =>
                                  setEditReqIds((prev) =>
                                    e.target.checked
                                      ? [...prev, req.id]
                                      : prev.filter((id) => id !== req.id),
                                  )
                                }
                              />
                              <span>
                                <code>{req.id}</code> {req.title}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="ads-inline-actions">
                      <AdsButton
                        appearance="primary"
                        spacing="compact"
                        isLoading={isSavingMutation}
                        onClick={() => void handleSaveEdit()}
                      >
                        Save changes
                      </AdsButton>
                      <AdsButton
                        appearance="subtle"
                        spacing="compact"
                        onClick={() => setEditingItemId(null)}
                      >
                        Cancel
                      </AdsButton>
                    </div>
                  </div>
                ) : (
                  <div className="ads-stack-md">
                    <p>{selectedItem.description}</p>

                    <div className="ads-inline-meta">
                      <AdsLozenge
                        appearance={
                          getClassificationPresentation(
                            selectedItem.evidenceClassification,
                          ).appearance
                        }
                      >
                        {
                          getClassificationPresentation(
                            selectedItem.evidenceClassification,
                          ).label
                        }
                      </AdsLozenge>
                      <span>
                        Issue type: <strong>{selectedItem.proposedIssueTypeName}</strong>
                      </span>
                      <span>
                        Priority: <strong>{selectedItem.priority}</strong>
                      </span>
                    </div>

                    <div>
                      <strong className="ads-field-label">AI Rationale</strong>
                      <p className="ads-text-subtle">{selectedItem.aiRationale}</p>
                    </div>

                    {selectedItem.acceptanceCriteria.length > 0 && (
                      <div>
                        <strong className="ads-field-label">
                          Acceptance Criteria
                        </strong>
                        <ul className="ads-bullet-list">
                          {selectedItem.acceptanceCriteria.map((ac, i) => (
                            <li key={i}>{ac}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div>
                      <strong className="ads-field-label">
                        Source Requirements ({selectedItem.sourceRequirementIds.length})
                      </strong>
                      {selectedItem.sourceRequirementIds.length === 0 ? (
                        <p className="ads-text-subtle">None linked.</p>
                      ) : (
                        <div className="ads-inline-actions">
                          {selectedItem.sourceRequirementIds.map((reqId) => (
                            <AdsButton
                              key={reqId}
                              appearance="link"
                              spacing="compact"
                              onClick={() => onNavigateToRequirement?.(reqId)}
                            >
                              {reqId}
                            </AdsButton>
                          ))}
                        </div>
                      )}
                    </div>

                    {selectedItem.sourceSpecRefs.length > 0 && (
                      <div>
                        <strong className="ads-field-label">
                          Originating Team Specifications
                        </strong>
                        <ul className="ads-bullet-list">
                          {selectedItem.sourceSpecRefs.map((ref) => (
                            <li key={ref.lens}>
                              <strong>{TEAM_LABELS[ref.lens]}:</strong>{' '}
                              <code>{ref.itemIds.join(', ')}</code> (
                              {ref.sectionKeys.join(', ')})
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </aside>
            )}
          </div>

          {history.length > 1 && (
            <AdsDisclosure title={`Delivery Plan Version History (${history.length})`}>
              <ul className="ads-bullet-list">
                {history.map((entry) => (
                  <li key={entry.deliveryPlanId} className="ads-inline-actions">
                    <span>
                      v{entry.version} · PRD v{entry.pageVersion} ·{' '}
                      {entry.totalItems} items ({entry.approvedCount} approved,{' '}
                      {entry.createdCount} created) ·{' '}
                      {formatTimestamp(entry.generatedAt) ?? entry.generatedAt}
                    </span>
                    <AdsButton
                      appearance="link"
                      spacing="compact"
                      onClick={() => onViewVersion(entry.deliveryPlanId)}
                    >
                      {entry.deliveryPlanId === plan.deliveryPlanId
                        ? 'Viewing'
                        : 'Inspect'}
                    </AdsButton>
                  </li>
                ))}
              </ul>
            </AdsDisclosure>
          )}
        </div>
      )}

      <AdsConfirmDialog
        isOpen={confirmCreateMode !== null}
        title={
          confirmCreateMode === 'retry_failed'
            ? `Retry ${approvedFailedCount} Failed Jira Issue(s)?`
            : `Create ${approvedUncreatedCount} Approved Issue(s) in Jira (${association.projectKey})?`
        }
        description={
          confirmCreateMode === 'retry_failed'
            ? 'Only approved items whose previous Jira creation failed will be retried. Already-created Jira issues will not be duplicated.'
            : `Approved work items will be created in ${association.projectName} (${association.projectKey}) in Epic → Story/Task → Sub-task order. Excluded and draft items will not be sent.`
        }
        confirmLabel={
          confirmCreateMode === 'retry_failed'
            ? 'Retry Failed Issues'
            : 'Create Approved Issues in Jira'
        }
        confirmAppearance="primary"
        cancelLabel="Cancel"
        onConfirm={() => void handleConfirmCreateIssues()}
        onCancel={() => setConfirmCreateMode(null)}
      />
    </div>
  );
};
