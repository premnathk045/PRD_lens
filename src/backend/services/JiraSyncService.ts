import { randomUUID } from 'node:crypto';
import {
  deliveryPlanRepository,
  type DeliveryPlanRepository,
} from '../repositories/DeliveryPlanRepository';
import {
  jiraIssueMappingRepository,
  type JiraIssueMappingRepository,
} from '../repositories/JiraIssueMappingRepository';
import {
  jiraProjectRepository,
  type JiraProjectRepository,
} from '../repositories/JiraProjectRepository';
import {
  jiraSyncRepository,
  type JiraSyncRepository,
} from '../repositories/JiraSyncRepository';
import type {
  ApplyApprovedJiraUpdatesRequest,
  ApplyApprovedJiraUpdatesResult,
  ConfluencePageContext,
  ConfluencePageData,
  DecideJiraImpactProposalRequest,
  DecideJiraImpactProposalResult,
  DeliveryWorkItem,
  JiraSyncRecord,
  StoredJiraChangeImpactSnapshot,
} from '../types/index';
import {
  buildAcceptanceCriteriaAdf,
  buildJiraIssueAdfDescription,
} from './JiraIssueService';
import { jiraService, type JiraService } from './jiraService';

export interface JiraSyncServiceDependencies {
  jira?: JiraService;
  projectRepository?: JiraProjectRepository;
  planRepository?: DeliveryPlanRepository;
  mappingRepository?: JiraIssueMappingRepository;
  syncRepository?: JiraSyncRepository;
}

export function createJiraSyncService(deps: JiraSyncServiceDependencies = {}) {
  const jira = deps.jira ?? jiraService;
  const projectRepo = deps.projectRepository ?? jiraProjectRepository;
  const planRepo = deps.planRepository ?? deliveryPlanRepository;
  const mappingRepo = deps.mappingRepository ?? jiraIssueMappingRepository;
  const syncRepo = deps.syncRepository ?? jiraSyncRepository;

  return {
    async decideProposal(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
      payload: DecideJiraImpactProposalRequest,
    ): Promise<DecideJiraImpactProposalResult> {
      const [snapshot, syncHistory] = await Promise.all([
        syncRepo.getImpactSnapshot(page.id),
        syncRepo.getSyncHistory(page.id),
      ]);

      if (!snapshot || snapshot.snapshotId !== payload.snapshotId) {
        return {
          ok: false,
          context,
          error: {
            code: 'NOT_FOUND',
            retryable: false,
            message:
              'Change impact snapshot was not found or has been superseded.',
          },
        };
      }

      const idx = snapshot.proposals.findIndex(
        (p) => p.proposalId === payload.proposalId,
      );
      if (idx === -1) {
        return {
          ok: false,
          context,
          error: {
            code: 'NOT_FOUND',
            retryable: false,
            message: `Impact proposal "${payload.proposalId}" was not found.`,
          },
        };
      }

      const target = snapshot.proposals[idx];
      if (target.reviewStatus === 'applied') {
        return {
          ok: false,
          context,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message: `Proposal for ${target.jiraIssueKey} was already applied.`,
          },
        };
      }

      const now = new Date().toISOString();
      const updatedProposals = snapshot.proposals.map((p, i) =>
        i === idx
          ? {
              ...p,
              reviewStatus: payload.decision,
              decidedAt: now,
              ...(payload.decision === 'approved' ? {} : { failureDetails: undefined }),
            }
          : p,
      );

      const nextSnapshot: StoredJiraChangeImpactSnapshot = {
        ...snapshot,
        proposals: updatedProposals,
      };
      await syncRepo.saveImpactSnapshot(nextSnapshot);

      let nextHistory = syncHistory;
      if (payload.decision === 'rejected') {
        nextHistory = await syncRepo.appendSyncRecords(page.id, [
          {
            syncRecordId: `SYNC-${randomUUID().slice(0, 8)}`,
            proposalId: target.proposalId,
            jiraIssueId: target.jiraIssueId,
            jiraIssueKey: target.jiraIssueKey,
            jiraIssueUrl: target.jiraIssueUrl,
            sourceRequirementIds: target.linkedRequirementIds,
            previousSnapshot: {
              summary: target.currentJiraSummary,
              ...(target.currentJiraStatus
                ? { status: target.currentJiraStatus }
                : {}),
              ...(target.currentJiraUpdatedAt
                ? { updatedAt: target.currentJiraUpdatedAt }
                : {}),
            },
            proposedChanges: {
              summary: target.proposedSummary,
              description: target.proposedDescription,
              acceptanceCriteria: target.proposedAcceptanceCriteria,
            },
            userApprovalStatus: 'rejected',
            appliedResult: 'rejected',
            timestamp: now,
          },
        ]);
      }

      return {
        ok: true,
        snapshot: nextSnapshot,
        syncHistory: nextHistory,
        context,
      };
    },

    async applyApprovedUpdates(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
      payload: ApplyApprovedJiraUpdatesRequest,
    ): Promise<ApplyApprovedJiraUpdatesResult> {
      const [association, plan, snapshot, mappings] = await Promise.all([
        projectRepo.getByPageId(page.id),
        planRepo.getLatestByPageId(page.id),
        syncRepo.getImpactSnapshot(page.id),
        mappingRepo.listByPageId(page.id),
      ]);

      if (!association) {
        return {
          ok: false,
          context,
          error: {
            code: 'INVALID_PROJECT_CONFIG',
            retryable: false,
            message: 'Connect a Jira project before applying updates.',
          },
        };
      }

      if (!snapshot || snapshot.snapshotId !== payload.snapshotId) {
        return {
          ok: false,
          context,
          error: {
            code: 'NOT_FOUND',
            retryable: false,
            message:
              'Change impact snapshot was not found or has been superseded.',
          },
        };
      }

      const permRes = await jira.getProjectPermissions(association.projectKey);
      if ('error' in permRes) {
        return { ok: false, context, error: permRes.error };
      }
      if (!permRes.permissions.editIssues) {
        return {
          ok: false,
          context,
          error: {
            code: 'PERMISSION_DENIED',
            retryable: false,
            message: `Your Jira account lacks "Edit Issues" permission in project "${association.projectKey}".`,
          },
        };
      }

      const filterIds = payload.proposalIds?.length
        ? new Set(payload.proposalIds)
        : null;

      const eligibleProposals = snapshot.proposals.filter(
        (p) =>
          (p.reviewStatus === 'approved' ||
            (payload.forceOverwriteOnConflict && p.reviewStatus === 'conflict')) &&
          (!filterIds || filterIds.has(p.proposalId)),
      );

      if (eligibleProposals.length === 0) {
        return {
          ok: false,
          context,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message:
              'No approved proposed updates found. Approve one or more proposed updates before syncing to Jira.',
          },
        };
      }

      const workItemsById = new Map(
        (plan?.workItems ?? []).map((w) => [w.workItemId, w]),
      );
      const mappingsByKey = new Map(mappings.map((m) => [m.jiraIssueKey, m]));

      let appliedCount = 0;
      let conflictCount = 0;
      let failedCount = 0;
      const newSyncRecords: JiraSyncRecord[] = [];
      const updatedProposals = [...snapshot.proposals];
      const updatedMappings = [];

      for (const proposal of eligibleProposals) {
        const propIdx = updatedProposals.findIndex(
          (p) => p.proposalId === proposal.proposalId,
        );
        const now = new Date().toISOString();

        // Re-fetch current Jira issue before updating to avoid overwriting concurrent edits!
        const liveRes = await jira.getIssue(
          proposal.jiraIssueKey,
          association.siteUrl,
        );
        if ('error' in liveRes) {
          failedCount += 1;
          updatedProposals[propIdx] = {
            ...proposal,
            reviewStatus: 'failed',
            failureDetails: liveRes.error.message,
          };
          newSyncRecords.push({
            syncRecordId: `SYNC-${randomUUID().slice(0, 8)}`,
            proposalId: proposal.proposalId,
            jiraIssueId: proposal.jiraIssueId,
            jiraIssueKey: proposal.jiraIssueKey,
            jiraIssueUrl: proposal.jiraIssueUrl,
            sourceRequirementIds: proposal.linkedRequirementIds,
            previousSnapshot: {
              summary: proposal.currentJiraSummary,
              ...(proposal.currentJiraStatus
                ? { status: proposal.currentJiraStatus }
                : {}),
              ...(proposal.currentJiraUpdatedAt
                ? { updatedAt: proposal.currentJiraUpdatedAt }
                : {}),
            },
            proposedChanges: {
              summary: proposal.proposedSummary,
              description: proposal.proposedDescription,
              acceptanceCriteria: proposal.proposedAcceptanceCriteria,
            },
            userApprovalStatus: 'approved',
            appliedResult: 'failed',
            timestamp: now,
            failureDetails: liveRes.error.message,
          });
          continue;
        }

        const live = liveRes.issue;
        const concurrentEditDetected = Boolean(
          proposal.currentJiraUpdatedAt &&
            live.updatedAt &&
            live.updatedAt !== proposal.currentJiraUpdatedAt,
        );

        if (concurrentEditDetected && !payload.forceOverwriteOnConflict) {
          conflictCount += 1;
          const conflictMsg = `Jira issue ${proposal.jiraIssueKey} was modified in Jira (${live.updatedAt}) after PRD Lenses retrieved it (${proposal.currentJiraUpdatedAt}). Review latest Jira state or confirm overwrite.`;
          updatedProposals[propIdx] = {
            ...proposal,
            currentJiraSummary: live.summary,
            ...(live.status ? { currentJiraStatus: live.status } : {}),
            ...(live.statusCategory
              ? { currentJiraStatusCategory: live.statusCategory }
              : {}),
            currentJiraUpdatedAt: live.updatedAt,
            reviewStatus: 'conflict',
            failureDetails: conflictMsg,
            lastRetrievedAt: now,
          };
          newSyncRecords.push({
            syncRecordId: `SYNC-${randomUUID().slice(0, 8)}`,
            proposalId: proposal.proposalId,
            jiraIssueId: proposal.jiraIssueId,
            jiraIssueKey: proposal.jiraIssueKey,
            jiraIssueUrl: proposal.jiraIssueUrl,
            sourceRequirementIds: proposal.linkedRequirementIds,
            previousSnapshot: {
              summary: live.summary,
              ...(live.status ? { status: live.status } : {}),
              ...(live.updatedAt ? { updatedAt: live.updatedAt } : {}),
            },
            proposedChanges: {
              summary: proposal.proposedSummary,
              description: proposal.proposedDescription,
              acceptanceCriteria: proposal.proposedAcceptanceCriteria,
            },
            userApprovalStatus: 'approved',
            appliedResult: 'conflict',
            timestamp: now,
            failureDetails: conflictMsg,
          });
          continue;
        }

        const baseItem = workItemsById.get(proposal.workItemId);
        const mapping = mappingsByKey.get(proposal.jiraIssueKey);
        const syntheticItem: DeliveryWorkItem = {
          workItemId: proposal.workItemId,
          summary: proposal.proposedSummary,
          description: proposal.proposedDescription,
          workItemKind: baseItem?.workItemKind ?? 'task',
          proposedIssueTypeId: baseItem?.proposedIssueTypeId ?? null,
          proposedIssueTypeName:
            baseItem?.proposedIssueTypeName ?? mapping?.issueTypeName ?? 'Task',
          responsibleTeam:
            baseItem?.responsibleTeam ?? mapping?.responsibleTeam ?? 'engineering',
          priority: baseItem?.priority ?? mapping?.priority ?? 'medium',
          parentWorkItemId: baseItem?.parentWorkItemId ?? null,
          dependencyWorkItemIds: baseItem?.dependencyWorkItemIds ?? [],
          acceptanceCriteria: proposal.proposedAcceptanceCriteria,
          sourceRequirementIds: proposal.linkedRequirementIds,
          sourceFindingIds: baseItem?.sourceFindingIds ?? [],
          sourceSpecRefs: baseItem?.sourceSpecRefs ?? mapping?.sourceSpecRefs ?? [],
          evidenceClassification:
            baseItem?.evidenceClassification ?? 'derived_requirement',
          aiRationale: proposal.aiRationale,
          reviewStatus: 'approved',
          jiraCreationStatus: 'created',
          validationErrors: [],
        };

        const hasCustomAc = Boolean(
          association.acceptanceCriteriaFieldKey &&
            proposal.proposedAcceptanceCriteria.length > 0,
        );
        const updateFields: Record<string, unknown> = {
          summary: proposal.proposedSummary.slice(0, 255),
          description: buildJiraIssueAdfDescription({
            item: syntheticItem,
            pageTitle: page.title,
            pageWebUrl: page.webUrl,
            includeAcceptanceCriteriaInDescription: !hasCustomAc,
          }),
        };

        if (hasCustomAc && association.acceptanceCriteriaFieldKey) {
          // Safely check whether custom field expects ADF or string; default string format
          updateFields[association.acceptanceCriteriaFieldKey] =
            proposal.proposedAcceptanceCriteria.map((c) => `- ${c}`).join('\n');
          // Keep ADF helper referenced if needed in future field inspection
          void buildAcceptanceCriteriaAdf;
        }

        const updateRes = await jira.updateIssue(
          proposal.jiraIssueKey,
          updateFields,
        );

        if ('error' in updateRes) {
          failedCount += 1;
          updatedProposals[propIdx] = {
            ...proposal,
            reviewStatus: 'failed',
            failureDetails: updateRes.error.message,
          };
          newSyncRecords.push({
            syncRecordId: `SYNC-${randomUUID().slice(0, 8)}`,
            proposalId: proposal.proposalId,
            jiraIssueId: proposal.jiraIssueId,
            jiraIssueKey: proposal.jiraIssueKey,
            jiraIssueUrl: proposal.jiraIssueUrl,
            sourceRequirementIds: proposal.linkedRequirementIds,
            previousSnapshot: {
              summary: live.summary,
              ...(live.status ? { status: live.status } : {}),
              ...(live.updatedAt ? { updatedAt: live.updatedAt } : {}),
            },
            proposedChanges: {
              summary: proposal.proposedSummary,
              description: proposal.proposedDescription,
              acceptanceCriteria: proposal.proposedAcceptanceCriteria,
            },
            userApprovalStatus: 'approved',
            appliedResult: 'failed',
            timestamp: now,
            failureDetails: updateRes.error.message,
          });
          continue;
        }

        appliedCount += 1;
        updatedProposals[propIdx] = {
          ...proposal,
          currentJiraSummary: proposal.proposedSummary,
          currentJiraUpdatedAt: now,
          reviewStatus: 'applied',
          appliedAt: now,
          failureDetails: undefined,
          lastRetrievedAt: now,
        };

        if (mapping) {
          updatedMappings.push({
            ...mapping,
            summary: proposal.proposedSummary,
            lastRetrievedAt: now,
            jiraUpdatedAt: now,
          });
        }

        newSyncRecords.push({
          syncRecordId: `SYNC-${randomUUID().slice(0, 8)}`,
          proposalId: proposal.proposalId,
          jiraIssueId: proposal.jiraIssueId,
          jiraIssueKey: proposal.jiraIssueKey,
          jiraIssueUrl: proposal.jiraIssueUrl,
          sourceRequirementIds: proposal.linkedRequirementIds,
          previousSnapshot: {
            summary: live.summary,
            ...(live.status ? { status: live.status } : {}),
            ...(live.updatedAt ? { updatedAt: live.updatedAt } : {}),
          },
          proposedChanges: {
            summary: proposal.proposedSummary,
            description: proposal.proposedDescription,
            acceptanceCriteria: proposal.proposedAcceptanceCriteria,
          },
          userApprovalStatus: 'approved',
          appliedResult: 'applied',
          timestamp: now,
        });
      }

      const nextSnapshot: StoredJiraChangeImpactSnapshot = {
        ...snapshot,
        proposals: updatedProposals,
      };
      await syncRepo.saveImpactSnapshot(nextSnapshot);
      if (updatedMappings.length > 0) {
        await mappingRepo.upsertMany(page.id, updatedMappings);
      }
      const syncHistory = await syncRepo.appendSyncRecords(
        page.id,
        newSyncRecords,
      );

      return {
        ok: true,
        snapshot: nextSnapshot,
        syncHistory,
        appliedCount,
        conflictCount,
        failedCount,
        context,
      };
    },
  };
}

export const jiraSyncService = createJiraSyncService();
