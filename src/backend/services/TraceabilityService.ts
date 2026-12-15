import { deriveExtractionId } from '../ai/services/RequirementsIntelligenceService';
import {
  analysisRepository,
  type AnalysisRepository,
} from '../repositories/analysisRepository';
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
  requirementsIntelligenceRepository,
  type RequirementsIntelligenceRepository,
} from '../repositories/RequirementsIntelligenceRepository';
import type {
  ConfluencePageContext,
  ConfluencePageData,
  DeliveryPlanDocument,
  DeliverySourceSpecRef,
  GetJiraTraceabilityResult,
  JiraIssueTraceabilityView,
  JiraTraceabilitySnapshot,
  RefreshJiraIssueStatusesResult,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
  RequirementJiraCoverageEntry,
  RequirementJiraCoverageState,
  RequirementLinkedJiraWorkItem,
  StoredJiraIssueMappingRecord,
} from '../types/index';
import { jiraService, type JiraService } from './jiraService';

export interface TraceabilityServiceDependencies {
  jira?: JiraService;
  extractionRepository?: AnalysisRepository;
  intelligenceRepository?: RequirementsIntelligenceRepository;
  projectRepository?: JiraProjectRepository;
  planRepository?: DeliveryPlanRepository;
  mappingRepository?: JiraIssueMappingRepository;
}

function mergeSpecRefs(
  refs: readonly DeliverySourceSpecRef[],
): DeliverySourceSpecRef[] {
  const byLens = new Map<
    DeliverySourceSpecRef['lens'],
    {
      specificationId: string;
      specificationVersion?: number;
      itemIds: Set<string>;
      sectionKeys: Set<string>;
    }
  >();

  for (const r of refs) {
    let bucket = byLens.get(r.lens);
    if (!bucket) {
      bucket = {
        specificationId: r.specificationId,
        specificationVersion: r.specificationVersion,
        itemIds: new Set(),
        sectionKeys: new Set(),
      };
      byLens.set(r.lens, bucket);
    }
    for (const id of r.itemIds) bucket.itemIds.add(id);
    for (const sk of r.sectionKeys) bucket.sectionKeys.add(sk);
  }

  return Array.from(byLens.entries()).map(([lens, b]) => ({
    lens,
    specificationId: b.specificationId,
    ...(typeof b.specificationVersion === 'number'
      ? { specificationVersion: b.specificationVersion }
      : {}),
    itemIds: Array.from(b.itemIds),
    sectionKeys: Array.from(b.sectionKeys),
  }));
}

export function computeTraceabilitySnapshot(params: {
  page: ConfluencePageData;
  plan: DeliveryPlanDocument | null;
  mappings: readonly StoredJiraIssueMappingRecord[];
  requirements: Array<{
    id: string;
    title: string;
    type: RequirementJiraCoverageEntry['requirementCategory'];
    priority: RequirementJiraCoverageEntry['requirementPriority'];
  }>;
  findings: Array<{ id: string; relatedRequirementIds: string[] }>;
  currentExtractionId: string | null;
  currentIntelligenceAnalysisId: string | null;
}): JiraTraceabilitySnapshot {
  const { page, plan, mappings, requirements, findings } = params;

  const isPlanStale = Boolean(
    plan &&
      (plan.pageVersion !== page.version.number ||
        (params.currentExtractionId &&
          plan.extractionId !== params.currentExtractionId) ||
        (params.currentIntelligenceAnalysisId &&
          plan.intelligenceAnalysisId !== params.currentIntelligenceAnalysisId)),
  );

  const mappingByWorkItemKey = new Map<string, StoredJiraIssueMappingRecord>();
  for (const m of mappings) {
    mappingByWorkItemKey.set(`${m.deliveryPlanId}:${m.workItemId}`, m);
  }

  const workItems = plan?.workItems ?? [];
  const createdMappings = mappings.filter(
    (m) => m.mappingStatus === 'created' && Boolean(m.jiraIssueKey),
  );

  const requirementCoverage: RequirementJiraCoverageEntry[] = requirements.map(
    (req) => {
      const linkedItems = workItems.filter(
        (w) =>
          w.reviewStatus !== 'excluded' &&
          w.sourceRequirementIds.includes(req.id),
      );

      const linkedWorkItems: RequirementLinkedJiraWorkItem[] = linkedItems.map(
        (w) => {
          const mapping = plan
            ? mappingByWorkItemKey.get(`${plan.deliveryPlanId}:${w.workItemId}`)
            : undefined;
          const jiraKey = w.jiraIssueKey ?? mapping?.jiraIssueKey;
          const jiraId = w.jiraIssueId ?? mapping?.jiraIssueId;
          const jiraUrl = w.jiraIssueUrl ?? mapping?.jiraIssueUrl;

          return {
            workItemId: w.workItemId,
            summary: w.summary,
            workItemKind: w.workItemKind,
            issueTypeName: w.proposedIssueTypeName,
            responsibleTeam: w.responsibleTeam,
            reviewStatus: w.reviewStatus,
            jiraCreationStatus: w.jiraCreationStatus,
            ...(jiraId ? { jiraIssueId: jiraId } : {}),
            ...(jiraKey ? { jiraIssueKey: jiraKey } : {}),
            ...(jiraUrl ? { jiraIssueUrl: jiraUrl } : {}),
            ...(mapping?.jiraStatus ? { jiraStatus: mapping.jiraStatus } : {}),
            ...(mapping?.jiraStatusCategory
              ? { jiraStatusCategory: mapping.jiraStatusCategory }
              : {}),
            ...(mapping?.jiraAssignee
              ? { jiraAssignee: mapping.jiraAssignee }
              : {}),
            ...(mapping?.jiraPriority
              ? { jiraPriority: mapping.jiraPriority }
              : {}),
            ...(mapping?.lastRetrievedAt
              ? { lastRetrievedAt: mapping.lastRetrievedAt }
              : {}),
          };
        },
      );

      const createdCount = linkedWorkItems.filter(
        (lw) => lw.jiraCreationStatus === 'created' && Boolean(lw.jiraIssueKey),
      ).length;
      const hasFailedOrInvalid = linkedItems.some(
        (w) =>
          w.jiraCreationStatus === 'failed' || w.validationErrors.length > 0,
      );

      let coverageState: RequirementJiraCoverageState;
      let coverageReason: string;

      if (linkedWorkItems.length === 0) {
        coverageState = 'not_mapped';
        coverageReason = 'No active delivery work items are linked to this requirement.';
      } else if (isPlanStale || hasFailedOrInvalid) {
        coverageState = 'needs_review';
        coverageReason = isPlanStale
          ? 'Source PRD or upstream analysis changed since this delivery plan was generated.'
          : 'One or more linked work items failed Jira creation or have validation errors.';
      } else if (createdCount === linkedWorkItems.length) {
        coverageState = 'mapped';
        coverageReason = `All ${createdCount} linked work item(s) have corresponding Jira issues.`;
      } else if (createdCount > 0) {
        coverageState = 'partially_mapped';
        coverageReason = `${createdCount} of ${linkedWorkItems.length} linked work item(s) created in Jira; remaining items await approval or creation.`;
      } else {
        coverageState = 'partially_mapped';
        coverageReason = `${linkedWorkItems.length} delivery work item(s) proposed in plan, not yet created in Jira.`;
      }

      const linkedFindingIds = findings
        .filter((f) => f.relatedRequirementIds.includes(req.id))
        .map((f) => f.id);

      const linkedSpecRefs = mergeSpecRefs(
        linkedItems.flatMap((w) => w.sourceSpecRefs),
      );

      return {
        requirementId: req.id,
        requirementTitle: req.title,
        requirementCategory: req.type,
        requirementPriority: req.priority,
        coverageState,
        coverageReason,
        linkedWorkItems,
        linkedJiraIssuesCount: createdCount,
        linkedFindingIds,
        linkedSpecRefs,
      };
    },
  );

  // Build Jira issue traceability view (for all created issues across latest plan or persisted mappings)
  const workItemById = new Map(workItems.map((w) => [w.workItemId, w]));
  const jiraIssues: JiraIssueTraceabilityView[] = createdMappings.map((m) => {
    const planItem =
      plan?.deliveryPlanId === m.deliveryPlanId
        ? workItemById.get(m.workItemId)
        : undefined;
    const relatedIds = planItem
      ? Array.from(
          new Set([
            ...(planItem.parentWorkItemId ? [planItem.parentWorkItemId] : []),
            ...planItem.dependencyWorkItemIds,
            ...workItems
              .filter((w) => w.parentWorkItemId === planItem.workItemId)
              .map((w) => w.workItemId),
          ]),
        )
      : [];

    return {
      workItemId: m.workItemId,
      deliveryPlanId: m.deliveryPlanId,
      jiraIssueId: m.jiraIssueId,
      jiraIssueKey: m.jiraIssueKey,
      jiraIssueUrl: m.jiraIssueUrl,
      summary: planItem?.summary ?? m.summary,
      issueTypeName: m.issueTypeName,
      responsibleTeam: m.responsibleTeam,
      priority: m.priority,
      ...(m.jiraStatus ? { jiraStatus: m.jiraStatus } : {}),
      ...(m.jiraStatusCategory
        ? { jiraStatusCategory: m.jiraStatusCategory }
        : {}),
      ...(m.jiraAssignee ? { jiraAssignee: m.jiraAssignee } : {}),
      ...(m.jiraPriority ? { jiraPriority: m.jiraPriority } : {}),
      createdAt: m.createdAt,
      ...(m.lastRetrievedAt ? { lastRetrievedAt: m.lastRetrievedAt } : {}),
      sourcePrdTitle: page.title,
      sourcePageId: page.id,
      sourceRequirementIds:
        planItem?.sourceRequirementIds ?? m.sourceRequirementIds,
      sourceFindingIds: planItem?.sourceFindingIds ?? [],
      sourceSpecRefs: planItem?.sourceSpecRefs ?? m.sourceSpecRefs,
      relatedWorkItemIds: relatedIds,
      aiRationale:
        planItem?.aiRationale ??
        'Created from PRD Lenses approved delivery plan.',
    };
  });

  const refreshTimestamps = createdMappings
    .map((m) => m.lastRetrievedAt)
    .filter((t): t is string => Boolean(t))
    .sort((a, b) => Date.parse(b) - Date.parse(a));

  return {
    pageId: page.id,
    pageTitle: page.title,
    pageVersion: page.version.number,
    isPlanStale,
    ...(refreshTimestamps[0] ? { lastStatusRefreshAt: refreshTimestamps[0] } : {}),
    summary: {
      totalRequirements: requirementCoverage.length,
      mappedCount: requirementCoverage.filter((r) => r.coverageState === 'mapped')
        .length,
      partiallyMappedCount: requirementCoverage.filter(
        (r) => r.coverageState === 'partially_mapped',
      ).length,
      notMappedCount: requirementCoverage.filter(
        (r) => r.coverageState === 'not_mapped',
      ).length,
      needsReviewCount: requirementCoverage.filter(
        (r) => r.coverageState === 'needs_review',
      ).length,
      createdIssuesCount: jiraIssues.length,
    },
    requirementCoverage,
    jiraIssues,
  };
}

export function createTraceabilityService(
  deps: TraceabilityServiceDependencies = {},
) {
  const jira = deps.jira ?? jiraService;
  const extractionRepo = deps.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const projectRepo = deps.projectRepository ?? jiraProjectRepository;
  const planRepo = deps.planRepository ?? deliveryPlanRepository;
  const mappingRepo = deps.mappingRepository ?? jiraIssueMappingRepository;

  async function loadSnapshot(
    page: ConfluencePageData,
    preloaded?: {
      savedExtraction?: StoredPrdAnalysis | null;
      savedIntelligence?: StoredRequirementsIntelligence | null;
      plan?: DeliveryPlanDocument | null;
      mappings?: StoredJiraIssueMappingRecord[];
    },
  ): Promise<JiraTraceabilitySnapshot> {
    const [savedExtraction, savedIntelligence, plan, mappings] =
      await Promise.all([
        preloaded && 'savedExtraction' in preloaded
          ? Promise.resolve(preloaded.savedExtraction ?? null)
          : extractionRepo.getByPageId(page.id),
        preloaded && 'savedIntelligence' in preloaded
          ? Promise.resolve(preloaded.savedIntelligence ?? null)
          : intelligenceRepo.getLatestByPageId(page.id),
        preloaded && 'plan' in preloaded
          ? Promise.resolve(preloaded.plan ?? null)
          : planRepo.getLatestByPageId(page.id),
        preloaded && 'mappings' in preloaded
          ? Promise.resolve(preloaded.mappings ?? [])
          : mappingRepo.listByPageId(page.id),
      ]);

    const currentExtractionId = savedExtraction
      ? deriveExtractionId(savedExtraction)
      : null;

    return computeTraceabilitySnapshot({
      page,
      plan,
      mappings,
      requirements: savedExtraction?.extraction.requirements ?? [],
      findings: savedIntelligence?.findings ?? [],
      currentExtractionId,
      currentIntelligenceAnalysisId: savedIntelligence?.analysisId ?? null,
    });
  }

  return {
    async getTraceability(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
      preloaded?: {
        savedExtraction?: StoredPrdAnalysis | null;
        savedIntelligence?: StoredRequirementsIntelligence | null;
        plan?: DeliveryPlanDocument | null;
        mappings?: StoredJiraIssueMappingRecord[];
      },
    ): Promise<GetJiraTraceabilityResult> {
      try {
        const traceability = await loadSnapshot(page, preloaded);
        return { ok: true, traceability, context };
      } catch (error) {
        return {
          ok: false,
          context,
          error: {
            code: 'STORAGE_ERROR',
            retryable: true,
            message:
              error instanceof Error
                ? error.message
                : 'Unable to load Jira traceability data.',
          },
        };
      }
    },

    async refreshIssueStatuses(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
    ): Promise<RefreshJiraIssueStatusesResult> {
      const [association, mappings] = await Promise.all([
        projectRepo.getByPageId(page.id),
        mappingRepo.listByPageId(page.id),
      ]);

      const createdMappings = mappings.filter(
        (m) => m.mappingStatus === 'created' && Boolean(m.jiraIssueKey),
      );
      const now = new Date().toISOString();

      if (createdMappings.length === 0) {
        const traceability = await loadSnapshot(page);
        return {
          ok: true,
          traceability,
          refreshedCount: 0,
          warnings: [],
          refreshedAt: now,
          context,
        };
      }

      const siteUrl = association?.siteUrl;
      const keys = createdMappings.map((m) => m.jiraIssueKey);
      const warnings: string[] = [];
      const liveByKey = new Map<
        string,
        {
          summary: string;
          status?: string;
          statusCategory?: string;
          assigneeDisplayName?: string;
          priorityName?: string;
          updatedAt?: string;
        }
      >();

      // Batch query in chunks of 40 keys via /rest/api/3/search/jql
      for (let i = 0; i < keys.length; i += 40) {
        const batchKeys = keys.slice(i, i + 40);
        const jql = `key in (${batchKeys.join(',')})`;
        const searchRes = await jira.searchIssuesByJql({
          jql,
          maxResults: 50,
          siteUrl,
        });

        if (!('error' in searchRes)) {
          for (const issue of searchRes.issues) {
            liveByKey.set(issue.key, issue);
          }
        } else {
          // Fallback to individual GET /issue if JQL search fails due to query limits
          warnings.push(
            `Batch Jira status search returned ${searchRes.error.code}; attempting individual issue lookups.`,
          );
          for (const key of batchKeys) {
            const single = await jira.getIssue(key, siteUrl);
            if ('error' in single) {
              warnings.push(`Could not refresh ${key}: ${single.error.message}`);
            } else {
              liveByKey.set(single.issue.key, single.issue);
            }
          }
        }
      }

      const updatedRecords: StoredJiraIssueMappingRecord[] = [];
      for (const rec of createdMappings) {
        const live = liveByKey.get(rec.jiraIssueKey);
        if (!live) {
          continue;
        }
        updatedRecords.push({
          ...rec,
          summary: live.summary || rec.summary,
          lastRetrievedAt: now,
          ...(live.status ? { jiraStatus: live.status } : {}),
          ...(live.statusCategory
            ? { jiraStatusCategory: live.statusCategory }
            : {}),
          ...(live.assigneeDisplayName
            ? { jiraAssignee: live.assigneeDisplayName }
            : {}),
          ...(live.priorityName ? { jiraPriority: live.priorityName } : {}),
          ...(live.updatedAt ? { jiraUpdatedAt: live.updatedAt } : {}),
        });
      }

      if (updatedRecords.length > 0) {
        await mappingRepo.upsertMany(page.id, updatedRecords);
      }

      const traceability = await loadSnapshot(page);
      return {
        ok: true,
        traceability,
        refreshedCount: updatedRecords.length,
        warnings: Array.from(new Set(warnings)),
        refreshedAt: now,
        context,
      };
    },
  };
}

export const traceabilityService = createTraceabilityService();
