import React, { useState } from 'react';
import type {
  ApplyApprovedJiraUpdatesResult,
  JiraChangeImpactProposal,
  JiraImpactProposalStatus,
  JiraSourceChangeDetail,
  JiraSyncRecord,
  StoredJiraChangeImpactSnapshot,
} from '../types';
import { formatTimestamp } from '../utils/statusPresentation';
import {
  AdsButton,
  AdsConfirmDialog,
  AdsDisclosure,
  AdsEmptyState,
  AdsIcon,
  AdsLozenge,
  AdsSectionMessage,
  AdsSectionSkeleton,
  type AdsLozengeAppearance,
} from './ads';

export interface JiraChangeImpactPanelProps {
  hasCreatedIssues: boolean;
  impactSnapshot: StoredJiraChangeImpactSnapshot | null;
  syncHistory: JiraSyncRecord[];
  hasSourceChanges: boolean;
  detectedSourceChanges: JiraSourceChangeDetail[];
  isLoading: boolean;
  isAnalyzing: boolean;
  isDecidingProposal: boolean;
  isApplyingSync: boolean;
  lastSyncResult: Extract<ApplyApprovedJiraUpdatesResult, { ok: true }> | null;
  onAnalyzeChangeImpact: () => Promise<boolean>;
  onDecideProposal: (params: {
    snapshotId: string;
    proposalId: string;
    decision: 'approved' | 'rejected';
  }) => Promise<boolean>;
  onApplyApprovedUpdates: (params: {
    snapshotId: string;
    proposalIds?: string[];
    forceOverwriteOnConflict?: boolean;
  }) => Promise<boolean>;
  onNavigateToRequirement?: (requirementId: string) => void;
  onOpenExternalUrl?: (url: string) => void;
  onOpenDeliveryPlanTab?: () => void;
}

const PROPOSAL_STATUS_META: Record<
  JiraImpactProposalStatus,
  { label: string; appearance: AdsLozengeAppearance }
> = {
  pending_review: { label: 'Pending review', appearance: 'moved' },
  approved: { label: 'Approved for sync', appearance: 'inprogress' },
  rejected: { label: 'Rejected', appearance: 'default' },
  applied: { label: 'Updated in Jira', appearance: 'success' },
  conflict: { label: 'Concurrent edit conflict', appearance: 'removed' },
  failed: { label: 'Update failed', appearance: 'removed' },
};

const SOURCE_TYPE_LABEL: Record<JiraSourceChangeDetail['sourceType'], string> = {
  prd: 'Confluence PRD',
  extraction: 'Requirements Extraction',
  intelligence: 'Requirements Intelligence',
  engineering: 'Engineering Lens',
  design: 'Design Lens',
  qa: 'QA Lens',
};

export const JiraChangeImpactPanel: React.FC<JiraChangeImpactPanelProps> = ({
  hasCreatedIssues,
  impactSnapshot,
  syncHistory,
  hasSourceChanges,
  detectedSourceChanges,
  isLoading,
  isAnalyzing,
  isDecidingProposal,
  isApplyingSync,
  lastSyncResult,
  onAnalyzeChangeImpact,
  onDecideProposal,
  onApplyApprovedUpdates,
  onNavigateToRequirement,
  onOpenExternalUrl,
  onOpenDeliveryPlanTab,
}) => {
  const [confirmActiveProposal, setConfirmActiveProposal] =
    useState<JiraChangeImpactProposal | null>(null);
  const [confirmOverwriteProposal, setConfirmOverwriteProposal] =
    useState<JiraChangeImpactProposal | null>(null);

  if (isLoading && !impactSnapshot) {
    return (
      <AdsSectionSkeleton
        label="Checking source change impact..."
        description="Comparing current Confluence PRD and approved team specifications against the linked Jira delivery plan."
      />
    );
  }

  if (!hasCreatedIssues) {
    return (
      <div className="ads-stack-lg">
        <AdsEmptyState
          icon="history"
          heading="No linked Jira issues to monitor yet"
          description="Generate a delivery plan, approve work items, and create Jira issues first. Once issues exist in Jira, PRD Lenses will detect PRD or specification changes here for manual review and approval."
          primaryAction={
            onOpenDeliveryPlanTab && (
              <AdsButton appearance="primary" onClick={onOpenDeliveryPlanTab}>
                Open Delivery Plan
              </AdsButton>
            )
          }
        />
        {syncHistory.length > 0 && renderSyncHistory(syncHistory, onOpenExternalUrl)}
      </div>
    );
  }

  const proposals = impactSnapshot?.proposals ?? [];
  const approvedCount = proposals.filter((p) => p.reviewStatus === 'approved').length;
  const pendingCount = proposals.filter(
    (p) => p.reviewStatus === 'pending_review',
  ).length;
  const conflictCount = proposals.filter((p) => p.reviewStatus === 'conflict').length;
  const appliedCount = proposals.filter((p) => p.reviewStatus === 'applied').length;

  const handleRequestApprove = (proposal: JiraChangeImpactProposal) => {
    if (!impactSnapshot) return;
    if (proposal.isActiveOrTerminalState) {
      setConfirmActiveProposal(proposal);
      return;
    }
    void onDecideProposal({
      snapshotId: impactSnapshot.snapshotId,
      proposalId: proposal.proposalId,
      decision: 'approved',
    });
  };

  return (
    <div className="ads-stack-lg">
      {/* Header & Source Drift Summary */}
      <div className="ads-surface ads-stack-md">
        <div className="ads-section-subhead">
          <div>
            <h3 className="ads-section-title">
              Change Impact & Manual Synchronization
            </h3>
            <p className="ads-section-subhead__desc">
              PRD changes never overwrite Jira automatically. Compare source
              updates against live Jira issues and explicitly approve each update.
            </p>
          </div>
          <div className="ads-inline-actions">
            <AdsButton
              appearance="primary"
              spacing="compact"
              iconBefore="refresh"
              isLoading={isAnalyzing}
              disabled={isApplyingSync}
              onClick={() => void onAnalyzeChangeImpact()}
            >
              {isAnalyzing ? 'Analyzing impact...' : 'Analyze Change Impact'}
            </AdsButton>
            {impactSnapshot && approvedCount > 0 && (
              <AdsButton
                appearance="default"
                spacing="compact"
                isLoading={isApplyingSync}
                disabled={isAnalyzing || isDecidingProposal}
                onClick={() =>
                  void onApplyApprovedUpdates({
                    snapshotId: impactSnapshot.snapshotId,
                  })
                }
              >
                {`Apply Approved Updates (${approvedCount})`}
              </AdsButton>
            )}
          </div>
        </div>

        {/* Detected Source Changes Banner */}
        {hasSourceChanges ? (
          <AdsSectionMessage
            appearance="warning"
            title={`Source changes detected (${detectedSourceChanges.length})`}
          >
            <p>
              One or more upstream sources have changed since the delivery plan
              was generated. Review the detected changes and run{' '}
              <strong>Analyze Change Impact</strong> to inspect potentially
              affected Jira issues.
            </p>
            <ul className="ads-jira-change-list">
              {detectedSourceChanges.map((change, idx) => (
                <li key={`${change.sourceType}-${idx}`}>
                  <strong>{SOURCE_TYPE_LABEL[change.sourceType]}:</strong>{' '}
                  {change.description}
                  {change.previousRef && change.currentRef && (
                    <span className="ads-text-subtle">
                      {' '}
                      ({change.previousRef} → {change.currentRef})
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </AdsSectionMessage>
        ) : (
          <AdsSectionMessage
            appearance="information"
            title="Source versions match the active delivery plan"
          >
            <p>
              The Confluence PRD, extracted requirements, intelligence findings,
              and team specifications currently match the baseline used to create
              your linked Jira issues. You can still run an on-demand impact check
              to verify live Jira states.
            </p>
          </AdsSectionMessage>
        )}

        {/* Sync result feedback */}
        {lastSyncResult && (
          <AdsSectionMessage
            appearance={
              lastSyncResult.conflictCount > 0 || lastSyncResult.failedCount > 0
                ? 'warning'
                : 'success'
            }
            title="Jira synchronization completed"
          >
            <p>
              Applied <strong>{lastSyncResult.appliedCount}</strong> update
              {lastSyncResult.appliedCount === 1 ? '' : 's'} ·{' '}
              <strong>{lastSyncResult.conflictCount}</strong> conflict
              {lastSyncResult.conflictCount === 1 ? '' : 's'} ·{' '}
              <strong>{lastSyncResult.failedCount}</strong> failed.
            </p>
          </AdsSectionMessage>
        )}
      </div>

      {/* Latest Analyzed Impact Proposals */}
      {impactSnapshot && (
        <div className="ads-surface ads-stack-md">
          <div className="ads-section-subhead">
            <div>
              <h4 className="ads-subsection-title">
                Proposed Jira Issue Updates ({proposals.length})
              </h4>
              <p className="ads-text-subtle">
                Analyzed {formatTimestamp(impactSnapshot.analyzedAt)} · Baseline
                PRD v{impactSnapshot.baselinePageVersion} vs Current PRD v
                {impactSnapshot.currentPageVersion}
                {impactSnapshot.model ? ` · Model: ${impactSnapshot.model}` : ''}
                {impactSnapshot.isMock ? ' (Mock provider)' : ''}
              </p>
            </div>
            <div className="ads-inline-meta">
              <AdsLozenge appearance="moved">{pendingCount} pending</AdsLozenge>
              <AdsLozenge appearance="inprogress">
                {approvedCount} approved
              </AdsLozenge>
              <AdsLozenge appearance="success">{appliedCount} applied</AdsLozenge>
              {conflictCount > 0 && (
                <AdsLozenge appearance="removed">
                  {conflictCount} conflict
                </AdsLozenge>
              )}
            </div>
          </div>

          {proposals.length === 0 ? (
            <AdsEmptyState
              icon="check-circle"
              heading="No Jira issue updates recommended"
              description={
                impactSnapshot.hasSourceChanges
                  ? 'No linked Jira issues appear to require modification for the detected source changes.'
                  : 'All linked Jira issues are aligned with current requirements and team specifications.'
              }
            />
          ) : (
            <div className="ads-stack-md">
              {proposals.map((proposal) => {
                const statusMeta = PROPOSAL_STATUS_META[proposal.reviewStatus];
                const canDecide =
                  proposal.reviewStatus === 'pending_review' ||
                  proposal.reviewStatus === 'rejected' ||
                  proposal.reviewStatus === 'failed';
                const isApplied = proposal.reviewStatus === 'applied';
                const isConflict = proposal.reviewStatus === 'conflict';

                return (
                  <article
                    key={proposal.proposalId}
                    className="ads-jira-impact-card ads-stack-sm"
                    aria-label={`Impact proposal for ${proposal.jiraIssueKey}`}
                  >
                    <div className="ads-jira-impact-card__head">
                      <div className="ads-inline-meta">
                        {onOpenExternalUrl ? (
                          <button
                            type="button"
                            className="ads-link-button"
                            onClick={() =>
                              onOpenExternalUrl(proposal.jiraIssueUrl)
                            }
                          >
                            <strong>{proposal.jiraIssueKey}</strong>
                          </button>
                        ) : (
                          <strong>{proposal.jiraIssueKey}</strong>
                        )}
                        {proposal.currentJiraStatus && (
                          <AdsLozenge appearance="default">
                            {`Jira: ${proposal.currentJiraStatus}`}
                          </AdsLozenge>
                        )}
                        <AdsLozenge appearance={statusMeta.appearance}>
                          {statusMeta.label}
                        </AdsLozenge>
                        <AdsLozenge appearance="default">
                          {`Confidence: ${proposal.confidence}`}
                        </AdsLozenge>
                      </div>

                      <div className="ads-inline-actions">
                        {!isApplied && !isConflict && (
                          <>
                            <AdsButton
                              appearance={
                                proposal.reviewStatus === 'approved'
                                  ? 'primary'
                                  : 'subtle'
                              }
                              spacing="compact"
                              disabled={
                                isDecidingProposal ||
                                isApplyingSync ||
                                proposal.reviewStatus === 'approved'
                              }
                              onClick={() => handleRequestApprove(proposal)}
                            >
                              {proposal.reviewStatus === 'approved'
                                ? 'Approved'
                                : 'Approve Update'}
                            </AdsButton>
                            {(canDecide || proposal.reviewStatus === 'approved') && (
                              <AdsButton
                                appearance="subtle"
                                spacing="compact"
                                disabled={isDecidingProposal || isApplyingSync}
                                onClick={() =>
                                  void onDecideProposal({
                                    snapshotId: impactSnapshot.snapshotId,
                                    proposalId: proposal.proposalId,
                                    decision: 'rejected',
                                  })
                                }
                              >
                                Reject
                              </AdsButton>
                            )}
                          </>
                        )}

                        {isConflict && (
                          <AdsButton
                            appearance="warning"
                            spacing="compact"
                            disabled={isApplyingSync}
                            onClick={() => setConfirmOverwriteProposal(proposal)}
                          >
                            Confirm & Overwrite Jira Issue
                          </AdsButton>
                        )}
                      </div>
                    </div>

                    {proposal.isActiveOrTerminalState && proposal.activeStateWarning && (
                      <AdsSectionMessage
                        appearance="warning"
                        title="Active or completed Jira issue"
                      >
                        <p>{proposal.activeStateWarning}</p>
                      </AdsSectionMessage>
                    )}

                    {proposal.failureDetails && (
                      <AdsSectionMessage
                        appearance={isConflict ? 'warning' : 'error'}
                        title={
                          isConflict
                            ? 'Concurrent Jira modification detected'
                            : 'Synchronization error'
                        }
                      >
                        <p>{proposal.failureDetails}</p>
                      </AdsSectionMessage>
                    )}

                    <div className="ads-jira-impact-card__reasons">
                      <p>
                        <strong>What changed:</strong> {proposal.whatChanged}
                      </p>
                      <p>
                        <strong>Why issue may be affected:</strong>{' '}
                        {proposal.whyAffected}
                      </p>
                      <p className="ads-text-subtle">
                        <strong>AI recommendation rationale:</strong>{' '}
                        {proposal.aiRationale}
                      </p>
                    </div>

                    {proposal.linkedRequirementIds.length > 0 && (
                      <div className="ads-inline-meta">
                        <span className="ads-text-subtle">
                          Linked requirements:
                        </span>
                        {proposal.linkedRequirementIds.map((reqId) =>
                          onNavigateToRequirement ? (
                            <button
                              key={reqId}
                              type="button"
                              className="ads-link-button"
                              onClick={() => onNavigateToRequirement(reqId)}
                            >
                              <code>{reqId}</code>
                            </button>
                          ) : (
                            <code key={reqId}>{reqId}</code>
                          ),
                        )}
                      </div>
                    )}

                    {/* Side-by-side comparison */}
                    <div className="ads-jira-diff-grid">
                      <div className="ads-jira-diff-col">
                        <div className="ads-jira-diff-col__head">
                          Current Jira Content (fetched{' '}
                          {formatTimestamp(proposal.lastRetrievedAt)})
                        </div>
                        <p>
                          <strong>Summary:</strong>{' '}
                          {proposal.currentJiraSummary}
                        </p>
                        {proposal.currentJiraDescriptionPreview && (
                          <p className="ads-text-subtle">
                            {proposal.currentJiraDescriptionPreview}
                          </p>
                        )}
                      </div>
                      <div className="ads-jira-diff-col ads-jira-diff-col--proposed">
                        <div className="ads-jira-diff-col__head">
                          Proposed Update
                        </div>
                        <p>
                          <strong>Summary:</strong> {proposal.proposedSummary}
                        </p>
                        <p className="ads-jira-diff-col__body">
                          {proposal.proposedDescription}
                        </p>
                        {proposal.proposedAcceptanceCriteria.length > 0 && (
                          <AdsDisclosure
                            title={`Proposed Acceptance Criteria (${proposal.proposedAcceptanceCriteria.length})`}
                          >
                            <ul>
                              {proposal.proposedAcceptanceCriteria.map(
                                (ac, idx) => (
                                  <li key={idx}>{ac}</li>
                                ),
                              )}
                            </ul>
                          </AdsDisclosure>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Synchronization History */}
      {renderSyncHistory(syncHistory, onOpenExternalUrl)}

      {/* Deliberate confirmation for active / terminal Jira issues */}
      <AdsConfirmDialog
        isOpen={Boolean(confirmActiveProposal)}
        title={`Approve update to ${confirmActiveProposal?.jiraIssueKey ?? 'Jira issue'} (${confirmActiveProposal?.currentJiraStatus ?? 'Active'})?`}
        description={
          confirmActiveProposal?.activeStateWarning ??
          'This Jira issue is currently in an active or completed workflow state. Confirm that your team has reviewed the impact before approving this update.'
        }
        confirmLabel="Approve Proposed Update"
        confirmAppearance="warning"
        cancelLabel="Keep in Review"
        onConfirm={() => {
          if (confirmActiveProposal && impactSnapshot) {
            void onDecideProposal({
              snapshotId: impactSnapshot.snapshotId,
              proposalId: confirmActiveProposal.proposalId,
              decision: 'approved',
            });
          }
          setConfirmActiveProposal(null);
        }}
        onCancel={() => setConfirmActiveProposal(null)}
      />

      {/* Deliberate confirmation when Jira issue was edited concurrently */}
      <AdsConfirmDialog
        isOpen={Boolean(confirmOverwriteProposal)}
        title={`Overwrite concurrent changes in ${confirmOverwriteProposal?.jiraIssueKey ?? 'Jira issue'}?`}
        description="This Jira issue was modified directly in Jira after the impact snapshot was retrieved. Continuing will overwrite the remote Jira summary/description fields with the approved PRD Lenses proposal."
        confirmLabel="Overwrite Jira Issue"
        confirmAppearance="warning"
        cancelLabel="Cancel"
        onConfirm={() => {
          if (confirmOverwriteProposal && impactSnapshot) {
            void onApplyApprovedUpdates({
              snapshotId: impactSnapshot.snapshotId,
              proposalIds: [confirmOverwriteProposal.proposalId],
              forceOverwriteOnConflict: true,
            });
          }
          setConfirmOverwriteProposal(null);
        }}
        onCancel={() => setConfirmOverwriteProposal(null)}
      />
    </div>
  );
};

function renderSyncHistory(
  syncHistory: JiraSyncRecord[],
  onOpenExternalUrl?: (url: string) => void,
) {
  if (syncHistory.length === 0) {
    return null;
  }
  const items = syncHistory.slice(0, 20);
  return (
    <div className="ads-surface ads-stack-md">
      <h4 className="ads-subsection-title">
        Synchronization History ({syncHistory.length})
      </h4>
      <ul className="ads-ov-activity">
        {items.map((record, idx) => {
          const isLast = idx === items.length - 1;
          const resultAppearance: AdsLozengeAppearance =
            record.appliedResult === 'applied'
              ? 'success'
              : record.appliedResult === 'rejected'
                ? 'default'
                : 'removed';
          return (
            <li key={record.syncRecordId} className="ads-ov-activity__item">
              <div className="ads-ov-activity__rail" aria-hidden="true">
                <span className="ads-ov-activity__icon">
                  <AdsIcon name="history" size="small" />
                </span>
                {!isLast && <span className="ads-ov-activity__line" />}
              </div>
              <div className="ads-ov-activity__body">
                <span className="ads-ov-activity__label ads-inline-meta">
                  {record.jiraIssueUrl && onOpenExternalUrl ? (
                    <button
                      type="button"
                      className="ads-link-button"
                      onClick={() => onOpenExternalUrl(record.jiraIssueUrl!)}
                    >
                      <strong>{record.jiraIssueKey}</strong>
                    </button>
                  ) : (
                    <strong>{record.jiraIssueKey}</strong>
                  )}
                  <AdsLozenge appearance={resultAppearance}>
                    {record.appliedResult.toUpperCase()}
                  </AdsLozenge>
                  <span className="ads-text-subtlest">
                    Decision: {record.userApprovalStatus}
                  </span>
                </span>
                <span className="ads-ov-activity__detail">
                  {record.previousSnapshot.summary} →{' '}
                  {record.proposedChanges.summary}
                </span>
                {record.failureDetails && (
                  <span className="ads-text-danger">{record.failureDetails}</span>
                )}
                <time
                  className="ads-ov-activity__time"
                  dateTime={record.timestamp}
                >
                  {formatTimestamp(record.timestamp)}
                </time>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
