import {
  computePlanStatus,
  computePlanValidationSummary,
} from '../ai/schemas/deliveryPlanSchema';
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
import type {
  ConfluencePageContext,
  ConfluencePageData,
  CreateJiraIssuesRequest,
  CreateJiraIssuesResult,
  DeliveryPlanDocument,
  DeliveryPriorityRecommendation,
  DeliveryWorkItem,
  JiraFieldMetadata,
  JiraIssueCreationItemResult,
  JiraPriorityInfo,
  StoredJiraIssueMappingRecord,
  StoredJiraProjectAssociation,
} from '../types/index';
import {
  SHARED_CLASSIFICATION_BADGE,
  SharedAdfBuilder,
  validateAdfDocument,
  type AdfBlockNode,
  type AdfDocument,
} from './adfShared';
import { jiraService, type JiraService } from './jiraService';
import { getCreationEligibleWorkItems } from './WorkItemValidationService';

export interface JiraIssueServiceDependencies {
  jira?: JiraService;
  projectRepository?: JiraProjectRepository;
  planRepository?: DeliveryPlanRepository;
  mappingRepository?: JiraIssueMappingRepository;
}

export function buildJiraIssueAdfDescription(params: {
  item: DeliveryWorkItem;
  pageTitle: string;
  pageWebUrl?: string;
  includeAcceptanceCriteriaInDescription: boolean;
}): AdfDocument {
  const { item, pageTitle, pageWebUrl, includeAcceptanceCriteriaInDescription } =
    params;
  const b = new SharedAdfBuilder();
  const blocks: AdfBlockNode[] = [];

  for (const para of item.description
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)) {
    const p = b.textParagraph(para);
    if (p) blocks.push(p);
  }

  if (
    includeAcceptanceCriteriaInDescription &&
    item.acceptanceCriteria.length > 0
  ) {
    const h = b.heading(3, [b.text('Acceptance Criteria')]);
    if (h) blocks.push(h);
    const list = b.bulletList(
      item.acceptanceCriteria.map((ac) => b.textParagraph(ac)),
    );
    if (list) blocks.push(list);
  }

  blocks.push(b.rule());
  const traceH = b.heading(3, [b.text('PRD Lenses Traceability')]);
  if (traceH) blocks.push(traceH);

  const badge = SHARED_CLASSIFICATION_BADGE[item.evidenceClassification];
  const traceBullets = b.bulletList([
    b.paragraph([
      b.strong('Source PRD: '),
      pageWebUrl ? b.link(pageTitle, pageWebUrl) : b.text(pageTitle),
    ]),
    b.labeledParagraph('Work Item ID', item.workItemId),
    b.labeledParagraph(
      'Team Ownership',
      item.responsibleTeam.charAt(0).toUpperCase() +
        item.responsibleTeam.slice(1),
    ),
    b.paragraph([
      b.strong('Evidence Classification: '),
      b.status(badge.label, badge.color),
    ]),
    item.sourceRequirementIds.length > 0
      ? b.labeledParagraph(
          'Source Requirements',
          item.sourceRequirementIds.join(', '),
        )
      : null,
    item.sourceSpecRefs.length > 0
      ? b.labeledParagraph(
          'Originating Team Spec Items',
          item.sourceSpecRefs
            .map((r) => `${r.lens.toUpperCase()}: ${r.itemIds.join(', ')}`)
            .join(' | '),
        )
      : null,
    b.labeledParagraph('AI Rationale', item.aiRationale),
  ]);
  if (traceBullets) blocks.push(traceBullets);

  const doc: AdfDocument = {
    version: 1,
    type: 'doc',
    content: blocks,
  };
  const check = validateAdfDocument(doc);
  if (!check.valid) {
    return {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: item.description.trim() || item.summary }],
        },
      ],
    };
  }
  return doc;
}

export function buildAcceptanceCriteriaAdf(
  criteria: readonly string[],
): AdfDocument {
  const b = new SharedAdfBuilder();
  const list = b.bulletList(criteria.map((c) => b.textParagraph(c)));
  const doc: AdfDocument = {
    version: 1,
    type: 'doc',
    content: list ? [list] : [],
  };
  const check = validateAdfDocument(doc);
  return check.valid
    ? doc
    : {
        version: 1,
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: criteria.join('; ') }],
          },
        ],
      };
}

function resolvePriorityId(
  rec: DeliveryPriorityRecommendation,
  priorities: readonly JiraPriorityInfo[],
): string | undefined {
  if (priorities.length === 0) return undefined;
  const candidatesByRec: Record<DeliveryPriorityRecommendation, string[]> = {
    critical: ['highest', 'critical', 'blocker', 'p0', 'high'],
    high: ['high', 'p1', 'major'],
    medium: ['medium', 'normal', 'p2'],
    low: ['low', 'lowest', 'minor', 'p3'],
  };
  const candidates = candidatesByRec[rec];
  for (const name of candidates) {
    const found = priorities.find((p) => p.name.trim().toLowerCase() === name);
    if (found) return found.id;
  }
  return undefined;
}

function selectDependencyLinkTypeName(
  linkTypes: ReadonlyArray<{ id: string; name: string }>,
): string | null {
  if (linkTypes.length === 0) return null;
  const blocks = linkTypes.find(
    (t) => t.name.trim().toLowerCase() === 'blocks',
  );
  if (blocks) return blocks.name;
  const relates = linkTypes.find((t) =>
    t.name.trim().toLowerCase().includes('relat'),
  );
  return relates?.name ?? linkTypes[0]?.name ?? null;
}

export function createJiraIssueService(
  deps: JiraIssueServiceDependencies = {},
) {
  const jira = deps.jira ?? jiraService;
  const projectRepo = deps.projectRepository ?? jiraProjectRepository;
  const planRepo = deps.planRepository ?? deliveryPlanRepository;
  const mappingRepo = deps.mappingRepository ?? jiraIssueMappingRepository;

  function buildJiraIssueUrl(
    association: StoredJiraProjectAssociation,
    issueKey: string,
  ): string {
    const base = association.siteUrl.replace(/\/+$/, '');
    return `${base}/browse/${encodeURIComponent(issueKey)}`;
  }

  return {
    async createApprovedIssues(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
      payload: CreateJiraIssuesRequest,
    ): Promise<CreateJiraIssuesResult> {
      const [association, plan, existingMappings] = await Promise.all([
        projectRepo.getByPageId(page.id),
        planRepo.getLatestByPageId(page.id),
        mappingRepo.listByPageId(page.id),
      ]);

      if (!association) {
        return {
          ok: false,
          context,
          error: {
            code: 'JIRA_PROJECT_REQUIRED',
            retryable: false,
            message:
              'Connect a primary Jira project before creating Jira issues.',
          },
        };
      }

      if (!plan || plan.deliveryPlanId !== payload.deliveryPlanId) {
        return {
          ok: false,
          context,
          error: {
            code: 'PLAN_NOT_FOUND',
            retryable: false,
            message:
              'The target delivery plan was not found or is no longer the latest plan for this PRD.',
          },
        };
      }

      const permRes = await jira.getProjectPermissions(association.projectKey);
      if ('error' in permRes) {
        return {
          ok: false,
          plan,
          context,
          error: {
            code: permRes.error.code,
            retryable: permRes.error.retryable,
            httpStatus: permRes.error.httpStatus,
            message: permRes.error.message,
          },
        };
      }

      if (!permRes.permissions.createIssues) {
        return {
          ok: false,
          plan,
          context,
          error: {
            code: 'PERMISSION_DENIED',
            retryable: false,
            message: `Your Jira account lacks "Create Issues" permission in project "${association.projectKey}".`,
          },
        };
      }

      const eligibility = getCreationEligibleWorkItems(
        plan,
        association.issueTypeMappings,
      );
      const targetFilter = payload.workItemIds?.length
        ? new Set(payload.workItemIds)
        : null;

      const existingMappingMap = new Map(
        existingMappings
          .filter(
            (m) =>
              m.deliveryPlanId === plan.deliveryPlanId &&
              m.mappingStatus === 'created' &&
              Boolean(m.jiraIssueKey),
          )
          .map((m) => [m.workItemId, m]),
      );

      const approvedItems = plan.workItems.filter(
        (w) => w.reviewStatus === 'approved',
      );
      if (approvedItems.length === 0) {
        return {
          ok: false,
          plan,
          context,
          error: {
            code: 'VALIDATION_ERROR',
            retryable: false,
            message:
              'No approved work items found. Review and approve at least one work item before creating Jira issues.',
          },
        };
      }

      const blockedIds = new Set(eligibility.blocked.map((b) => b.item.workItemId));
      const blockedReasonsById = new Map(
        eligibility.blocked.map((b) => [b.item.workItemId, b.reasons]),
      );

      const [prioritiesRes, linkTypesRes] = await Promise.all([
        jira.getPriorities(),
        permRes.permissions.linkIssues
          ? jira.getIssueLinkTypes()
          : Promise.resolve({ ok: true as const, linkTypes: [] }),
      ]);
      const priorities = prioritiesRes.ok ? prioritiesRes.priorities : [];
      const linkTypes = linkTypesRes.ok ? linkTypesRes.linkTypes : [];

      // Cache field metadata per mapped issueTypeId to check supported fields dynamically
      const fieldMetaCache = new Map<string, JiraFieldMetadata[]>();
      const uniqueTypeIds = Array.from(
        new Set(
          eligibility.eligible
            .map((w) => association.issueTypeMappings[w.workItemKind].issueTypeId)
            .filter((id): id is string => Boolean(id)),
        ),
      );
      await Promise.all(
        uniqueTypeIds.map(async (typeId) => {
          const res = await jira.getIssueTypeFields(association.projectKey, typeId);
          if (res.ok) {
            fieldMetaCache.set(typeId, res.fieldSummary.supportedFields);
          }
        }),
      );

      // Sort eligible items strictly in safe dependency order: epics -> stories/tasks -> subtasks
      const rank: Record<string, number> = {
        epic: 0,
        story: 1,
        task: 1,
        subtask: 2,
      };
      const orderedEligible = [...eligibility.eligible]
        .filter((w) => (!targetFilter ? true : targetFilter.has(w.workItemId)))
        .filter((w) =>
          payload.retryFailedOnly ? w.jiraCreationStatus === 'failed' : true,
        )
        .sort(
          (a, b) =>
            (rank[a.workItemKind] ?? 1) - (rank[b.workItemKind] ?? 1),
        );

      const workItemsMap = new Map(
        plan.workItems.map((w) => [w.workItemId, { ...w }]),
      );
      const itemResults: JiraIssueCreationItemResult[] = [];
      const newMappingRecords: StoredJiraIssueMappingRecord[] = [];
      let createdNowCount = 0;
      let alreadyCreatedCount = 0;
      let failedCount = 0;
      let blockedCount = 0;

      // Mark already-created approved items as skipped (idempotency)
      for (const item of approvedItems) {
        const existingRec = existingMappingMap.get(item.workItemId);
        if (
          (item.jiraCreationStatus === 'created' && item.jiraIssueKey) ||
          existingRec
        ) {
          const resolvedKey = item.jiraIssueKey ?? existingRec?.jiraIssueKey;
          const resolvedId = item.jiraIssueId ?? existingRec?.jiraIssueId;
          const resolvedUrl =
            item.jiraIssueUrl ??
            existingRec?.jiraIssueUrl ??
            (resolvedKey
              ? buildJiraIssueUrl(association, resolvedKey)
              : undefined);
          const cur = workItemsMap.get(item.workItemId);
          if (cur && resolvedKey && resolvedId) {
            cur.jiraCreationStatus = 'created';
            cur.jiraIssueId = resolvedId;
            cur.jiraIssueKey = resolvedKey;
            cur.jiraIssueUrl = resolvedUrl;
            cur.jiraCreatedAt = cur.jiraCreatedAt ?? existingRec?.createdAt;
            delete cur.jiraLastError;
          }
          alreadyCreatedCount += 1;
          itemResults.push({
            workItemId: item.workItemId,
            summary: item.summary,
            status: 'skipped_already_created',
            jiraIssueId: resolvedId,
            jiraIssueKey: resolvedKey,
            jiraIssueUrl: resolvedUrl,
            createdAt: item.jiraCreatedAt ?? existingRec?.createdAt,
          });
          continue;
        }

        if (blockedIds.has(item.workItemId)) {
          blockedCount += 1;
          const reason = (blockedReasonsById.get(item.workItemId) ?? []).join(
            ' ',
          );
          itemResults.push({
            workItemId: item.workItemId,
            summary: item.summary,
            status: 'blocked',
            error: reason || 'Work item has validation errors.',
          });
        }
      }

      // Execute creation in order
      for (const item of orderedEligible) {
        const working = workItemsMap.get(item.workItemId)!;
        if (working.jiraCreationStatus === 'created' && working.jiraIssueKey) {
          continue;
        }

        // Verify required parent has been created in Jira first
        let parentJiraKey: string | undefined;
        if (working.parentWorkItemId) {
          const parentItem = workItemsMap.get(working.parentWorkItemId);
          if (!parentItem || parentItem.jiraCreationStatus !== 'created' || !parentItem.jiraIssueKey) {
            const msg = `Parent "${working.parentWorkItemId}" was not created in Jira; skipping child "${working.workItemId}".`;
            working.jiraCreationStatus = 'failed';
            working.jiraLastError = msg;
            blockedCount += 1;
            itemResults.push({
              workItemId: working.workItemId,
              summary: working.summary,
              status: 'blocked',
              error: msg,
            });
            continue;
          }
          parentJiraKey = parentItem.jiraIssueKey;
        }

        const mapping = association.issueTypeMappings[working.workItemKind];
        if (!mapping.supported || !mapping.issueTypeId) {
          const msg = `Issue type "${working.workItemKind}" is not mapped for project ${association.projectKey}.`;
          working.jiraCreationStatus = 'failed';
          working.jiraLastError = msg;
          failedCount += 1;
          itemResults.push({
            workItemId: working.workItemId,
            summary: working.summary,
            status: 'failed',
            error: msg,
          });
          continue;
        }

        const supportedFields = fieldMetaCache.get(mapping.issueTypeId) ?? [];
        const hasFieldInfo = supportedFields.length > 0;
        const supportsField = (fieldKey: string) =>
          !hasFieldInfo || supportedFields.some((f) => f.key === fieldKey);

        const acFieldMeta = association.acceptanceCriteriaFieldKey
          ? supportedFields.find(
              (f) => f.key === association.acceptanceCriteriaFieldKey,
            )
          : undefined;
        const useAcCustomField = Boolean(
          association.acceptanceCriteriaFieldKey &&
            (!hasFieldInfo || acFieldMeta) &&
            working.acceptanceCriteria.length > 0,
        );

        const fieldsPayload: Record<string, unknown> = {
          project: { id: association.projectId },
          issuetype: { id: mapping.issueTypeId },
          summary: working.summary.slice(0, 255),
          description: buildJiraIssueAdfDescription({
            item: working,
            pageTitle: page.title,
            pageWebUrl: page.webUrl,
            includeAcceptanceCriteriaInDescription: !useAcCustomField,
          }),
        };

        if (parentJiraKey && (working.workItemKind === 'subtask' || supportsField('parent'))) {
          fieldsPayload.parent = { key: parentJiraKey };
        }

        if (supportsField('priority')) {
          const priorityId = resolvePriorityId(working.priority, priorities);
          if (priorityId) {
            fieldsPayload.priority = { id: priorityId };
          }
        }

        if (
          association.defaultLabels &&
          association.defaultLabels.length > 0 &&
          supportsField('labels')
        ) {
          fieldsPayload.labels = association.defaultLabels;
        }

        if (useAcCustomField && association.acceptanceCriteriaFieldKey) {
          const isDocField = acFieldMeta?.schemaType === 'doc';
          fieldsPayload[association.acceptanceCriteriaFieldKey] = isDocField
            ? buildAcceptanceCriteriaAdf(working.acceptanceCriteria)
            : working.acceptanceCriteria.map((c) => `- ${c}`).join('\n');
        }

        const createRes = await jira.createIssue(fieldsPayload);
        if ('error' in createRes) {
          working.jiraCreationStatus = 'failed';
          working.jiraLastError = createRes.error.message;
          failedCount += 1;
          itemResults.push({
            workItemId: working.workItemId,
            summary: working.summary,
            status: 'failed',
            error: createRes.error.message,
          });
          newMappingRecords.push({
            workItemId: working.workItemId,
            deliveryPlanId: plan.deliveryPlanId,
            pageId: page.id,
            jiraIssueId: '',
            jiraIssueKey: '',
            jiraProjectId: association.projectId,
            jiraProjectKey: association.projectKey,
            jiraIssueUrl: '',
            summary: working.summary,
            issueTypeName: mapping.issueTypeName ?? working.proposedIssueTypeName,
            responsibleTeam: working.responsibleTeam,
            priority: working.priority,
            sourceRequirementIds: working.sourceRequirementIds,
            sourceSpecRefs: working.sourceSpecRefs,
            createdAt: new Date().toISOString(),
            mappingStatus: 'failed',
            lastError: createRes.error.message,
          });
          continue;
        }

        const now = new Date().toISOString();
        const issueUrl = buildJiraIssueUrl(association, createRes.key);
        working.jiraCreationStatus = 'created';
        working.jiraIssueId = createRes.id;
        working.jiraIssueKey = createRes.key;
        working.jiraIssueUrl = issueUrl;
        working.jiraCreatedAt = now;
        delete working.jiraLastError;

        createdNowCount += 1;
        itemResults.push({
          workItemId: working.workItemId,
          summary: working.summary,
          status: 'created',
          jiraIssueId: createRes.id,
          jiraIssueKey: createRes.key,
          jiraIssueUrl: issueUrl,
          createdAt: now,
        });

        newMappingRecords.push({
          workItemId: working.workItemId,
          deliveryPlanId: plan.deliveryPlanId,
          pageId: page.id,
          jiraIssueId: createRes.id,
          jiraIssueKey: createRes.key,
          jiraProjectId: association.projectId,
          jiraProjectKey: association.projectKey,
          jiraIssueUrl: issueUrl,
          summary: working.summary,
          issueTypeName: mapping.issueTypeName ?? working.proposedIssueTypeName,
          responsibleTeam: working.responsibleTeam,
          priority: working.priority,
          sourceRequirementIds: working.sourceRequirementIds,
          sourceSpecRefs: working.sourceSpecRefs,
          createdAt: now,
          lastRetrievedAt: now,
          mappingStatus: 'created',
        });
      }

      // Step 4: Create Jira issue links for dependencyWorkItemIds where both issues exist
      let linksCreatedCount = 0;
      const linkWarnings: string[] = [];
      const linkTypeName = permRes.permissions.linkIssues
        ? selectDependencyLinkTypeName(linkTypes)
        : null;

      if (linkTypeName) {
        const createdLinkPairs = new Set<string>();
        for (const working of Array.from(workItemsMap.values())) {
          if (working.jiraCreationStatus !== 'created' || !working.jiraIssueKey) {
            continue;
          }
          for (const depId of working.dependencyWorkItemIds) {
            const blocker = workItemsMap.get(depId);
            if (
              !blocker ||
              blocker.jiraCreationStatus !== 'created' ||
              !blocker.jiraIssueKey
            ) {
              continue;
            }
            const pairKey = `${blocker.jiraIssueKey}->${working.jiraIssueKey}`;
            if (createdLinkPairs.has(pairKey)) continue;
            createdLinkPairs.add(pairKey);

            const linkRes = await jira.createIssueLink({
              typeName: linkTypeName,
              outwardIssueKey: blocker.jiraIssueKey,
              inwardIssueKey: working.jiraIssueKey,
            });
            if ('error' in linkRes) {
              linkWarnings.push(
                `Could not link ${blocker.jiraIssueKey} -> ${working.jiraIssueKey}: ${linkRes.error.message}`,
              );
            } else {
              linksCreatedCount += 1;
            }
          }
        }
      }

      const nextWorkItems = plan.workItems.map(
        (orig) => workItemsMap.get(orig.workItemId) ?? orig,
      );
      const updatedPlan: DeliveryPlanDocument = {
        ...plan,
        workItems: nextWorkItems,
        lastUpdatedAt: new Date().toISOString(),
        planStatus: computePlanStatus(nextWorkItems),
        validationSummary: computePlanValidationSummary(nextWorkItems, {
          duplicatesMergedCount: plan.validationSummary.duplicatesMergedCount,
          removedUnknownRequirementIdsCount:
            plan.validationSummary.removedUnknownRequirementIdsCount,
        }),
      };

      const [history, mappings] = await Promise.all([
        planRepo.save(updatedPlan),
        newMappingRecords.length > 0
          ? mappingRepo.upsertMany(page.id, newMappingRecords)
          : mappingRepo.listByPageId(page.id),
      ]);

      return {
        ok: true,
        plan: updatedPlan,
        history,
        mappings,
        summary: {
          totalApproved: approvedItems.length,
          createdNowCount,
          alreadyCreatedCount,
          failedCount,
          blockedCount,
          linksCreatedCount,
          linkWarnings,
        },
        itemResults,
        context,
      };
    },
  };
}

export const jiraIssueService = createJiraIssueService();
