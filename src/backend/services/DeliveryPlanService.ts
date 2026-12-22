import { randomUUID } from 'node:crypto';
import type {
  DeliveryPlanHistoryEntry,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredJiraProjectAssociation,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
} from '../types/index';
import { Queue } from '@forge/events';
import {
  deliveryPlanGenerator,
  DeliveryPlanGeneratorError,
  evaluateLensSourceReadiness,
  type DeliveryPlanGenerator,
} from '../ai/services/DeliveryPlanGenerator';
import { cleanStringArray } from '../ai/services/lensGroundingUtils';
import {
  computePlanStatus,
  computePlanValidationSummary,
} from '../ai/schemas/deliveryPlanSchema';
import { deriveExtractionId } from '../ai/services/RequirementsIntelligenceService';
import {
  analysisRepository,
  type AnalysisRepository,
} from '../repositories/analysisRepository';
import {
  deliveryPlanRepository,
  DeliveryPlanStorageError,
  type DeliveryPlanRepository,
} from '../repositories/DeliveryPlanRepository';
import {
  designSpecificationRepository,
  type DesignSpecificationRepository,
} from '../repositories/DesignSpecificationRepository';
import {
  engineeringSpecificationRepository,
  type EngineeringSpecificationRepository,
} from '../repositories/EngineeringSpecificationRepository';
import {
  jiraProjectRepository,
  type JiraProjectRepository,
} from '../repositories/JiraProjectRepository';
import {
  qaSpecificationRepository,
  type QaSpecificationRepository,
} from '../repositories/QaSpecificationRepository';
import {
  requirementsIntelligenceRepository,
  type RequirementsIntelligenceRepository,
} from '../repositories/RequirementsIntelligenceRepository';
import {
  userSettingsRepository,
  type UserSettingsRepository,
} from '../repositories/UserSettingsRepository';
import type {
  AnalysisJobRecord,
  BulkUpdateWorkItemReviewRequest,
  ConfluencePageContext,
  ConfluencePageData,
  DeliveryPlanDocument,
  DeliveryPlanError,
  DeliveryPlanJobRecord,
  DeliveryPlanRequirementCoverageEntry,
  DeliveryPlanStatusResult,
  DeliveryWorkItem,
  GenerateDeliveryPlanRequest,
  GenerateDeliveryPlanResult,
  GetDeliveryPlanVersionRequest,
  GetDeliveryPlanVersionResult,
  GetSavedDeliveryPlanResult,
  TeamLensId,
  UpdateDeliveryWorkItemRequest,
  UpdateDeliveryWorkItemResult,
} from '../types/index';
import type { AnalysisQueuePayload } from '../workers/analysisConsumer';
import {
  canApproveWorkItem,
  validateDeliveryWorkItems,
} from './WorkItemValidationService';

const ANALYSIS_QUEUE_NAME = 'prd-analysis-queue';
const STALE_JOB_TIMEOUT_MS = 320_000;

export interface DeliveryPlanQueueClient {
  enqueue(payload: AnalysisQueuePayload): Promise<string>;
}

const defaultQueueClient: DeliveryPlanQueueClient = {
  async enqueue(payload: AnalysisQueuePayload): Promise<string> {
    const queue = new Queue({ key: ANALYSIS_QUEUE_NAME });
    const result = await queue.push({ body: payload });
    return result.jobId;
  },
};

export interface DeliveryPlanServiceDependencies {
  projectRepository?: JiraProjectRepository;
  planRepository?: DeliveryPlanRepository;
  extractionRepository?: AnalysisRepository;
  intelligenceRepository?: RequirementsIntelligenceRepository;
  engineeringSpecRepository?: EngineeringSpecificationRepository;
  designSpecRepository?: DesignSpecificationRepository;
  qaSpecRepository?: QaSpecificationRepository;
  generator?: DeliveryPlanGenerator;
  queueClient?: DeliveryPlanQueueClient;
  userSettingsRepository?: UserSettingsRepository;
}

function isJobActive<
  T extends Pick<AnalysisJobRecord, 'status' | 'updatedAt' | 'startedAt'>,
>(job: T | null): job is T {
  if (!job) return false;
  return job.status === 'pending' || job.status === 'running';
}

function isJobTimedOut(
  job: Pick<AnalysisJobRecord, 'updatedAt' | 'startedAt'>,
  nowMs = Date.now(),
): boolean {
  const updatedMs = Date.parse(job.updatedAt || job.startedAt);
  if (!Number.isFinite(updatedMs)) return false;
  return nowMs - updatedMs > STALE_JOB_TIMEOUT_MS;
}

export function toDeliveryPlanError(
  error: unknown,
  fallbackMessage: string,
): DeliveryPlanError {
  if (error instanceof DeliveryPlanGeneratorError) {
    return error.toDeliveryPlanError();
  }
  if (error instanceof DeliveryPlanStorageError) {
    return error.toDeliveryPlanError();
  }
  return {
    code: 'STORAGE_ERROR',
    message: fallbackMessage,
    retryable: true,
  };
}

export function createDeliveryPlanService(
  deps: DeliveryPlanServiceDependencies = {},
) {
  const projectRepo = deps.projectRepository ?? jiraProjectRepository;
  const planRepo = deps.planRepository ?? deliveryPlanRepository;
  const extractionRepo = deps.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;
  const designSpecRepo =
    deps.designSpecRepository ?? designSpecificationRepository;
  const qaSpecRepo = deps.qaSpecRepository ?? qaSpecificationRepository;
  const queueClient = deps.queueClient ?? defaultQueueClient;
  const generator = deps.generator ?? deliveryPlanGenerator;
  const settingsRepo = deps.userSettingsRepository ?? userSettingsRepository;

  return {
    async getSavedPlan(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
      preloaded?: {
        association?: StoredJiraProjectAssociation | null;
        plan?: DeliveryPlanDocument | null;
        history?: DeliveryPlanHistoryEntry[];
        savedExtraction?: StoredPrdAnalysis | null;
        savedIntelligence?: StoredRequirementsIntelligence | null;
        engSpec?: StoredEngineeringSpecification | null;
        designSpec?: StoredDesignSpecification | null;
        qaSpec?: StoredQaSpecification | null;
        existingJob?: DeliveryPlanJobRecord | null;
      },
    ): Promise<GetSavedDeliveryPlanResult> {
      try {
        const [
          association,
          plan,
          history,
          savedExtraction,
          savedIntelligence,
          engSpec,
          designSpec,
          qaSpec,
          existingJob,
        ] = await Promise.all([
          preloaded && 'association' in preloaded
            ? Promise.resolve(preloaded.association ?? null)
            : projectRepo.getByPageId(page.id),
          preloaded && 'plan' in preloaded
            ? Promise.resolve(preloaded.plan ?? null)
            : planRepo.getLatestByPageId(page.id),
          preloaded && 'history' in preloaded
            ? Promise.resolve(preloaded.history ?? [])
            : planRepo.getHistoryByPageId(page.id),
          preloaded && 'savedExtraction' in preloaded
            ? Promise.resolve(preloaded.savedExtraction ?? null)
            : extractionRepo.getByPageId(page.id),
          preloaded && 'savedIntelligence' in preloaded
            ? Promise.resolve(preloaded.savedIntelligence ?? null)
            : intelligenceRepo.getLatestByPageId(page.id),
          preloaded && 'engSpec' in preloaded
            ? Promise.resolve(preloaded.engSpec ?? null)
            : engSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
          preloaded && 'designSpec' in preloaded
            ? Promise.resolve(preloaded.designSpec ?? null)
            : designSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
          preloaded && 'qaSpec' in preloaded
            ? Promise.resolve(preloaded.qaSpec ?? null)
            : qaSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
          preloaded && 'existingJob' in preloaded
            ? Promise.resolve(preloaded.existingJob ?? null)
            : planRepo.getJobByPageId(page.id),
        ]);

        const extractionId = savedExtraction
          ? deriveExtractionId(savedExtraction)
          : null;
        const readiness = evaluateLensSourceReadiness({
          pageVersion: page.version.number,
          extractionId,
          intelligenceAnalysisId: savedIntelligence?.analysisId ?? null,
          engineeringSpec: engSpec,
          designSpec,
          qaSpec,
        });

        let activeJob: DeliveryPlanJobRecord | null = null;
        if (existingJob && isJobActive(existingJob)) {
          if (isJobTimedOut(existingJob)) {
            await planRepo.saveJob({
              ...existingJob,
              status: 'failed',
              updatedAt: new Date().toISOString(),
              error: {
                code: 'AI_TIMEOUT',
                message:
                  'Delivery plan generation timed out before completing. Any previously saved plan remains preserved.',
                retryable: true,
              },
            });
          } else {
            activeJob = existingJob;
          }
        }

        return {
          ok: true,
          plan,
          history,
          sourceReadiness: {
            hasProjectAssociation: Boolean(association),
            ...readiness,
          },
          activeJob,
          context,
        };
      } catch (error) {
        return {
          ok: false,
          context,
          error: toDeliveryPlanError(
            error,
            'Unable to retrieve saved Jira delivery plan.',
          ),
        };
      }
    },

    async generatePlan(
      page: ConfluencePageData,
      context: ConfluencePageContext,
      payload?: GenerateDeliveryPlanRequest,
      options?: { accountId?: string },
    ): Promise<GenerateDeliveryPlanResult> {
      let association = null;
      let savedPlan = null;
      let history = [];
      let savedExtraction = null;
      let savedIntelligence = null;
      let engineeringSpec = null;
      let designSpec = null;
      let qaSpec = null;
      let existingJob: DeliveryPlanJobRecord | null = null;

      try {
        [
          association,
          savedPlan,
          history,
          savedExtraction,
          savedIntelligence,
          engineeringSpec,
          designSpec,
          qaSpec,
          existingJob,
        ] = await Promise.all([
          projectRepo.getByPageId(page.id),
          planRepo.getLatestByPageId(page.id),
          planRepo.getHistoryByPageId(page.id),
          extractionRepo.getByPageId(page.id),
          intelligenceRepo.getLatestByPageId(page.id),
          engSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
          designSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
          qaSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
          planRepo.getJobByPageId(page.id),
        ]);
      } catch (error) {
        return {
          ok: false,
          error: toDeliveryPlanError(
            error,
            'Unable to load delivery plan prerequisites.',
          ),
          savedPlan: null,
          history: [],
          context,
        };
      }

      if (!association) {
        return {
          ok: false,
          error: {
            code: 'JIRA_PROJECT_REQUIRED',
            retryable: false,
            message:
              'Connect a primary Jira project to this PRD before generating a delivery plan.',
          },
          savedPlan,
          history,
          context,
        };
      }

      if (
        typeof payload?.expectedPageVersion === 'number' &&
        payload.expectedPageVersion !== page.version.number
      ) {
        return {
          ok: false,
          error: {
            code: 'VERSION_CONFLICT',
            retryable: true,
            message: `Confluence page updated from v${payload.expectedPageVersion} to v${page.version.number}. Refresh upstream extraction, intelligence, and team specs before generating.`,
          },
          savedPlan,
          history,
          context,
        };
      }

      if (!savedExtraction) {
        return {
          ok: false,
          error: {
            code: 'EXTRACTION_REQUIRED',
            retryable: false,
            message:
              'Complete Phase 3 Requirements Extraction before generating a delivery plan.',
          },
          savedPlan,
          history,
          context,
        };
      }

      if (savedExtraction.pageVersion !== page.version.number) {
        return {
          ok: false,
          error: {
            code: 'STALE_EXTRACTION',
            retryable: true,
            message: `Saved extraction is from PRD v${savedExtraction.pageVersion}, while current PRD is v${page.version.number}.`,
          },
          savedPlan,
          history,
          context,
        };
      }

      const extractionId = deriveExtractionId(savedExtraction);
      if (!savedIntelligence) {
        return {
          ok: false,
          error: {
            code: 'INTELLIGENCE_REQUIRED',
            retryable: false,
            message:
              'Complete Phase 4 Requirements Intelligence before generating a delivery plan.',
          },
          savedPlan,
          history,
          context,
        };
      }

      if (
        savedIntelligence.source.pageVersion !== page.version.number ||
        savedIntelligence.source.extractionId !== extractionId
      ) {
        return {
          ok: false,
          error: {
            code: 'STALE_INTELLIGENCE',
            retryable: true,
            message:
              'Requirements Intelligence is stale relative to the current PRD extraction.',
          },
          savedPlan,
          history,
          context,
        };
      }

      const readiness = evaluateLensSourceReadiness({
        pageVersion: page.version.number,
        extractionId,
        intelligenceAnalysisId: savedIntelligence.analysisId,
        engineeringSpec,
        designSpec,
        qaSpec,
      });

      const requestedLenses: TeamLensId[] = payload?.selectedLenses?.length
        ? Array.from(new Set(payload.selectedLenses))
        : ['engineering', 'design', 'qa'];

      const unavailable = requestedLenses
        .map((l) => readiness[l])
        .filter((m) => !m.included);

      if (!payload?.allowPartialSpecs && unavailable.length > 0) {
        return {
          ok: false,
          error: {
            code: unavailable.some((u) => u.isStale)
              ? 'SPEC_STALE_OR_UNAPPROVED'
              : 'APPROVED_SPECS_REQUIRED',
            retryable: false,
            message: `All three team specifications (Engineering, Design, QA) must be current and approved. Unavailable: ${unavailable.map((u) => `${u.lens}: ${u.unavailableReason}`).join(' ')}`,
            unavailableLenses: unavailable.map((u) => ({
              lens: u.lens,
              reason: u.unavailableReason ?? 'Not approved',
              reviewStatus: u.reviewStatus,
              isStale: u.isStale,
            })),
          },
          savedPlan,
          history,
          context,
        };
      }

      const includedLenses = requestedLenses.filter(
        (l) => readiness[l].included,
      );
      if (includedLenses.length === 0) {
        return {
          ok: false,
          error: {
            code: 'APPROVED_SPECS_REQUIRED',
            retryable: false,
            message:
              'No current, approved team specifications are available for delivery plan generation.',
            unavailableLenses: (['engineering', 'design', 'qa'] as const).map(
              (l) => ({
                lens: l,
                reason: readiness[l].unavailableReason ?? 'Unavailable',
                reviewStatus: readiness[l].reviewStatus,
                isStale: readiness[l].isStale,
              }),
            ),
          },
          savedPlan,
          history,
          context,
        };
      }

      // Reuse cached plan if inputs & project match and not forced
      if (
        !payload?.forceRegenerate &&
        savedPlan &&
        savedPlan.pageVersion === page.version.number &&
        savedPlan.extractionId === extractionId &&
        savedPlan.intelligenceAnalysisId === savedIntelligence.analysisId &&
        savedPlan.projectAssociation.projectKey === association.projectKey &&
        savedPlan.includedLenses.length === includedLenses.length &&
        includedLenses.every((l) => savedPlan.includedLenses.includes(l))
      ) {
        return {
          ok: true,
          status: 'completed',
          plan: savedPlan,
          history,
          reusedCached: true,
          context,
        };
      }

      if (
        !payload?.forceRegenerate &&
        isJobActive(existingJob) &&
        existingJob.pageVersion === page.version.number &&
        existingJob.extractionId === extractionId &&
        existingJob.intelligenceAnalysisId === savedIntelligence.analysisId &&
        !isJobTimedOut(existingJob)
      ) {
        return {
          ok: true,
          status: 'pending',
          job: existingJob,
          savedPlan,
          history,
          context,
        };
      }

      // Synchronous fast path when explicitly injecting generator without queue (optional) or queue via @forge/events
      const jobRunId = randomUUID();
      const now = new Date().toISOString();
      const job: DeliveryPlanJobRecord = {
        jobRunId,
        pageId: page.id,
        pageVersion: page.version.number,
        extractionId,
        intelligenceAnalysisId: savedIntelligence.analysisId,
        includedLenses,
        status: 'pending',
        startedAt: now,
        updatedAt: now,
      };

      try {
        const selectedModel = await settingsRepo.getEffectiveGeminiModel(
          options?.accountId,
        );
        await planRepo.saveJobInput(jobRunId, {
          page,
          selectedLenses: includedLenses,
          allowPartialSpecs: Boolean(payload?.allowPartialSpecs),
          expectedPageVersion: page.version.number,
        });
        await planRepo.saveJob(job);
        await queueClient.enqueue({
          jobType: 'delivery_plan',
          jobRunId,
          pageId: page.id,
          pageVersion: page.version.number,
          extractionId,
          intelligenceAnalysisId: savedIntelligence.analysisId,
          selectedModel,
          ...(options?.accountId ? { accountId: options.accountId } : {}),
        });
      } catch (error) {
        await planRepo.deleteJobInput(jobRunId);
        return {
          ok: false,
          error: toDeliveryPlanError(
            error,
            'Unable to queue Jira delivery plan generation.',
          ),
          savedPlan,
          history,
          context,
        };
      }

      return {
        ok: true,
        status: 'pending',
        job,
        savedPlan,
        history,
        context,
      };
    },

    async getPlanStatus(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
    ): Promise<DeliveryPlanStatusResult> {
      try {
        const job = await planRepo.getJobByPageId(page.id);

        if (job && (job.status === 'pending' || job.status === 'running')) {
          if (isJobTimedOut(job)) {
            const timedOut: DeliveryPlanJobRecord = {
              ...job,
              status: 'failed',
              updatedAt: new Date().toISOString(),
              error: {
                code: 'AI_TIMEOUT',
                message:
                  'Delivery plan generation timed out before completing. Any previously saved plan remains preserved.',
                retryable: true,
              },
            };
            await planRepo.saveJob(timedOut);
            const [savedPlan, history] = await Promise.all([
              planRepo.getLatestByPageId(page.id),
              planRepo.getHistoryByPageId(page.id),
            ]);
            return {
              ok: true,
              job: timedOut,
              savedPlan,
              history,
              context,
            };
          }
          return {
            ok: true,
            job,
            savedPlan: null,
            history: [],
            context,
          };
        }

        const [savedPlan, history] = await Promise.all([
          planRepo.getLatestByPageId(page.id),
          planRepo.getHistoryByPageId(page.id),
        ]);

        return {
          ok: true,
          job,
          savedPlan,
          history,
          context,
        };
      } catch (error) {
        return {
          ok: false,
          error: toDeliveryPlanError(
            error,
            'Unable to check delivery plan generation status.',
          ),
          savedPlan: null,
          history: [],
          context,
        };
      }
    },

    async getPlanVersion(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
      payload: GetDeliveryPlanVersionRequest,
    ): Promise<GetDeliveryPlanVersionResult> {
      if (!payload?.deliveryPlanId?.trim()) {
        return {
          ok: false,
          context,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message: 'deliveryPlanId is required.',
          },
        };
      }
      try {
        const plan = await planRepo.getVersion(
          page.id,
          payload.deliveryPlanId.trim(),
        );
        return {
          ok: true,
          plan,
          context,
        };
      } catch (error) {
        return {
          ok: false,
          context,
          error: toDeliveryPlanError(
            error,
            'Unable to load requested delivery plan version.',
          ),
        };
      }
    },

    async updateWorkItem(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
      payload: UpdateDeliveryWorkItemRequest,
    ): Promise<UpdateDeliveryWorkItemResult> {
      try {
        const [latestPlan, association, savedExtraction] = await Promise.all([
          planRepo.getLatestByPageId(page.id),
          projectRepo.getByPageId(page.id),
          extractionRepo.getByPageId(page.id),
        ]);

        if (!latestPlan || latestPlan.deliveryPlanId !== payload.deliveryPlanId) {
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

        if (!association) {
          return {
            ok: false,
            context,
            error: {
              code: 'JIRA_PROJECT_REQUIRED',
              retryable: false,
              message:
                'Connect a Jira project before editing or approving delivery work items.',
            },
          };
        }

        const idx = latestPlan.workItems.findIndex(
          (w) => w.workItemId === payload.workItemId,
        );
        if (idx === -1) {
          return {
            ok: false,
            context,
            error: {
              code: 'WORK_ITEM_NOT_FOUND',
              retryable: false,
              message: `Work item "${payload.workItemId}" was not found in this delivery plan.`,
            },
          };
        }

        const currentItem = latestPlan.workItems[idx];
        if (currentItem.jiraCreationStatus === 'created') {
          return {
            ok: false,
            context,
            error: {
              code: 'VALIDATION_ERROR',
              retryable: false,
              message: `Work item "${currentItem.workItemId}" has already been created in Jira (${currentItem.jiraIssueKey ?? ''}) and cannot be modified in the draft plan.`,
            },
          };
        }

        const validReqIds = new Set(
          savedExtraction?.extraction.requirements.map((r) => r.id) ?? [],
        );
        const nextKind = payload.workItemKind ?? currentItem.workItemKind;
        const mappedType = association.issueTypeMappings[nextKind];
        const now = new Date().toISOString();

        const nextSourceReqIds =
          payload.sourceRequirementIds !== undefined
            ? Array.from(
                new Set(
                  payload.sourceRequirementIds
                    .map((id) => id.trim())
                    .filter((id) => validReqIds.has(id)),
                ),
              )
            : currentItem.sourceRequirementIds;

        const nextItem: DeliveryWorkItem = {
          ...currentItem,
          ...(payload.summary !== undefined
            ? { summary: payload.summary.trim() }
            : {}),
          ...(payload.description !== undefined
            ? { description: payload.description.trim() }
            : {}),
          workItemKind: nextKind,
          proposedIssueTypeId: mappedType.issueTypeId,
          proposedIssueTypeName:
            mappedType.issueTypeName ??
            nextKind.charAt(0).toUpperCase() + nextKind.slice(1),
          ...(payload.responsibleTeam !== undefined
            ? { responsibleTeam: payload.responsibleTeam }
            : {}),
          ...(payload.priority !== undefined
            ? { priority: payload.priority }
            : {}),
          ...(payload.parentWorkItemId !== undefined
            ? { parentWorkItemId: payload.parentWorkItemId }
            : {}),
          ...(payload.dependencyWorkItemIds !== undefined
            ? {
                dependencyWorkItemIds: Array.from(
                  new Set(
                    payload.dependencyWorkItemIds
                      .map((d) => d.trim())
                      .filter((d) => d && d !== currentItem.workItemId),
                  ),
                ),
              }
            : {}),
          ...(payload.acceptanceCriteria !== undefined
            ? { acceptanceCriteria: cleanStringArray(payload.acceptanceCriteria) }
            : {}),
          sourceRequirementIds: nextSourceReqIds,
          ...(payload.reviewStatus !== undefined
            ? { reviewStatus: payload.reviewStatus }
            : {}),
          editedByUser: true,
          lastEditedAt: now,
        };

        const updatedList = latestPlan.workItems.map((item, i) =>
          i === idx ? nextItem : item,
        );

        if (nextItem.reviewStatus === 'approved') {
          const approveCheck = canApproveWorkItem(
            nextItem,
            updatedList,
            association.issueTypeMappings,
          );
          if ('reasons' in approveCheck) {
            return {
              ok: false,
              context,
              error: {
                code: 'VALIDATION_ERROR',
                retryable: false,
                message: `Cannot approve "${nextItem.summary}": ${approveCheck.reasons.join(' ')}`,
              },
            };
          }
        }

        const warnings: string[] = [];
        const children = updatedList.filter(
          (w) => w.parentWorkItemId === nextItem.workItemId,
        );
        if (children.length > 0 && nextItem.reviewStatus === 'excluded') {
          warnings.push(
            `Excluding "${nextItem.workItemId}" affects ${children.length} child work item(s): ${children.map((c) => c.workItemId).join(', ')}. Reassign or exclude those children before creating issues in Jira.`,
          );
        }
        if (children.length > 0 && nextItem.workItemKind !== currentItem.workItemKind) {
          warnings.push(
            `Changing "${nextItem.workItemId}" to ${nextItem.workItemKind} may affect ${children.length} child work item(s).`,
          );
        }

        const validation = validateDeliveryWorkItems(
          updatedList,
          association.issueTypeMappings,
        );

        const requirementCoverage: DeliveryPlanRequirementCoverageEntry[] = (
          savedExtraction?.extraction.requirements ?? []
        ).map((req) => {
          const linked = validation.workItems.filter(
            (w) =>
              w.reviewStatus !== 'excluded' &&
              w.sourceRequirementIds.includes(req.id),
          );
          return {
            requirementId: req.id,
            requirementTitle: req.title,
            workItemIds: linked.map((w) => w.workItemId),
            teams: Array.from(new Set(linked.map((w) => w.responsibleTeam))),
          };
        });

        const updatedPlan: DeliveryPlanDocument = {
          ...latestPlan,
          workItems: validation.workItems,
          requirementCoverage:
            requirementCoverage.length > 0
              ? requirementCoverage
              : latestPlan.requirementCoverage,
          lastUpdatedAt: now,
          planStatus: computePlanStatus(validation.workItems),
          validationSummary: computePlanValidationSummary(validation.workItems, {
            duplicatesMergedCount:
              latestPlan.validationSummary.duplicatesMergedCount,
            removedUnknownRequirementIdsCount:
              latestPlan.validationSummary.removedUnknownRequirementIdsCount,
          }),
        };

        const history = await planRepo.save(updatedPlan);
        return {
          ok: true,
          plan: updatedPlan,
          history,
          warnings,
          context,
        };
      } catch (error) {
        return {
          ok: false,
          context,
          error: toDeliveryPlanError(
            error,
            'Unable to update delivery plan work item.',
          ),
        };
      }
    },

    async bulkUpdateWorkItemReview(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
      payload: BulkUpdateWorkItemReviewRequest,
    ): Promise<UpdateDeliveryWorkItemResult> {
      try {
        const [latestPlan, association] = await Promise.all([
          planRepo.getLatestByPageId(page.id),
          projectRepo.getByPageId(page.id),
        ]);

        if (!latestPlan || latestPlan.deliveryPlanId !== payload.deliveryPlanId) {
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

        if (!association) {
          return {
            ok: false,
            context,
            error: {
              code: 'JIRA_PROJECT_REQUIRED',
              retryable: false,
              message: 'Connect a Jira project first.',
            },
          };
        }

        const targetIds = new Set(payload.workItemIds);
        const now = new Date().toISOString();
        const warnings: string[] = [];

        // Apply in hierarchy order (epic -> story/task -> subtask) when approving so children see approved parents
        const orderRank: Record<string, number> = {
          epic: 0,
          story: 1,
          task: 1,
          subtask: 2,
        };
        const orderedIndices = latestPlan.workItems
          .map((item, i) => ({ item, i }))
          .filter(
            ({ item }) =>
              targetIds.has(item.workItemId) &&
              item.jiraCreationStatus !== 'created',
          )
          .sort(
            (a, b) =>
              (orderRank[a.item.workItemKind] ?? 1) -
              (orderRank[b.item.workItemKind] ?? 1),
          );

        const nextItems = latestPlan.workItems.map((w) => ({ ...w }));
        for (const { i } of orderedIndices) {
          const item = nextItems[i];
          if (payload.reviewStatus === 'approved') {
            const check = canApproveWorkItem(
              item,
              nextItems,
              association.issueTypeMappings,
            );
            if ('reasons' in check) {
              warnings.push(
                `Skipped approving "${item.workItemId} (${item.summary})": ${check.reasons.join(' ')}`,
              );
              continue;
            }
          }
          nextItems[i] = {
            ...item,
            reviewStatus: payload.reviewStatus,
            editedByUser: true,
            lastEditedAt: now,
          };
        }

        const validation = validateDeliveryWorkItems(
          nextItems,
          association.issueTypeMappings,
        );

        const updatedPlan: DeliveryPlanDocument = {
          ...latestPlan,
          workItems: validation.workItems,
          lastUpdatedAt: now,
          planStatus: computePlanStatus(validation.workItems),
          validationSummary: computePlanValidationSummary(validation.workItems, {
            duplicatesMergedCount:
              latestPlan.validationSummary.duplicatesMergedCount,
            removedUnknownRequirementIdsCount:
              latestPlan.validationSummary.removedUnknownRequirementIdsCount,
          }),
        };

        const history = await planRepo.save(updatedPlan);
        return {
          ok: true,
          plan: updatedPlan,
          history,
          warnings,
          context,
        };
      } catch (error) {
        return {
          ok: false,
          context,
          error: toDeliveryPlanError(
            error,
            'Unable to bulk-update delivery plan work items.',
          ),
        };
      }
    },

    generator,
  };
}

export const deliveryPlanService = createDeliveryPlanService();
