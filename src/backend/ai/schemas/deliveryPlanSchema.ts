import { z } from 'zod';
import type {
  DeliveryPlanDocument,
  DeliveryPlanStatus,
  DeliveryPlanValidationSummary,
  DeliveryPriorityRecommendation,
  DeliveryTeam,
  DeliveryWorkItem,
  JiraWorkItemKind,
  WorkItemJiraCreationStatus,
  WorkItemReviewStatus,
} from '../../types/index';
import {
  engineeringEvidenceClassificationSchema,
} from './engineeringSpecificationSchema';
import type { ValidationResult } from './requirementsSchema';

export const DELIVERY_PLAN_SCHEMA_VERSION = '1.0' as const;

export const DELIVERY_TEAMS = [
  'engineering',
  'design',
  'qa',
] as const satisfies readonly DeliveryTeam[];

export const DELIVERY_WORK_ITEM_KINDS = [
  'epic',
  'story',
  'task',
  'subtask',
] as const satisfies readonly JiraWorkItemKind[];

export const DELIVERY_PRIORITIES = [
  'critical',
  'high',
  'medium',
  'low',
] as const satisfies readonly DeliveryPriorityRecommendation[];

export const WORK_ITEM_REVIEW_STATUSES = [
  'draft',
  'approved',
  'excluded',
] as const satisfies readonly WorkItemReviewStatus[];

export const WORK_ITEM_CREATION_STATUSES = [
  'not_created',
  'created',
  'failed',
] as const satisfies readonly WorkItemJiraCreationStatus[];

export const rawDeliveryWorkItemSchema = z.object({
  tempId: z.string().trim().min(1),
  summary: z.string().trim().min(1).max(255),
  description: z.string().trim().min(1),
  workItemKind: z.enum(DELIVERY_WORK_ITEM_KINDS),
  responsibleTeam: z.enum(DELIVERY_TEAMS),
  priority: z.enum(DELIVERY_PRIORITIES),
  parentTempId: z.string().trim().nullable().optional(),
  dependencyTempIds: z.array(z.string().trim()).optional(),
  acceptanceCriteria: z.array(z.string().trim()).optional(),
  sourceRequirementIds: z.array(z.string().trim()),
  sourceFindingIds: z.array(z.string().trim()).optional(),
  sourceSpecItemIds: z.array(z.string().trim()),
  evidenceClassification: engineeringEvidenceClassificationSchema,
  aiRationale: z.string().trim().min(1),
});

export const rawDeliveryPlanPayloadSchema = z.object({
  executiveSummary: z.string().trim().min(1),
  deduplicationNotes: z.array(z.string().trim()).optional(),
  unresolvedQuestions: z.array(z.string().trim()).optional(),
  workItems: z.array(rawDeliveryWorkItemSchema).min(1),
});

export type RawDeliveryWorkItem = z.infer<typeof rawDeliveryWorkItemSchema>;
export type RawDeliveryPlanPayload = z.infer<typeof rawDeliveryPlanPayloadSchema>;

/**
 * Gemini-compatible JSON Schema generated directly from Zod with inline reuse
 * (no `$schema`, `$defs`, or `$ref`).
 */
export const DELIVERY_PLAN_JSON_SCHEMA: Record<string, unknown> = (() => {
  const generated = z.toJSONSchema(rawDeliveryPlanPayloadSchema, {
    reused: 'inline',
  }) as Record<string, unknown>;
  delete generated.$schema;
  return generated;
})();

const deliverySourceSpecRefSchema = z.object({
  lens: z.enum(DELIVERY_TEAMS),
  specificationId: z.string().min(1),
  specificationVersion: z.number().int().positive().optional(),
  itemIds: z.array(z.string().min(1)),
  sectionKeys: z.array(z.string().min(1)),
});

export const deliveryWorkItemSchema = z.object({
  workItemId: z.string().min(1),
  summary: z.string().min(1).max(255),
  description: z.string().min(1),
  workItemKind: z.enum(DELIVERY_WORK_ITEM_KINDS),
  proposedIssueTypeId: z.string().nullable(),
  proposedIssueTypeName: z.string().min(1),
  responsibleTeam: z.enum(DELIVERY_TEAMS),
  priority: z.enum(DELIVERY_PRIORITIES),
  parentWorkItemId: z.string().nullable(),
  dependencyWorkItemIds: z.array(z.string().min(1)),
  acceptanceCriteria: z.array(z.string().min(1)),
  sourceRequirementIds: z.array(z.string().min(1)),
  sourceFindingIds: z.array(z.string().min(1)),
  sourceSpecRefs: z.array(deliverySourceSpecRefSchema),
  evidenceClassification: engineeringEvidenceClassificationSchema,
  aiRationale: z.string().min(1),
  reviewStatus: z.enum(WORK_ITEM_REVIEW_STATUSES),
  jiraCreationStatus: z.enum(WORK_ITEM_CREATION_STATUSES),
  jiraIssueId: z.string().optional(),
  jiraIssueKey: z.string().optional(),
  jiraIssueUrl: z.string().optional(),
  jiraCreatedAt: z.string().optional(),
  jiraLastError: z.string().optional(),
  validationErrors: z.array(z.string()),
  editedByUser: z.boolean().optional(),
  lastEditedAt: z.string().optional(),
});

const sourceSpecMetaSchema = z.object({
  lens: z.enum(DELIVERY_TEAMS),
  included: z.boolean(),
  specificationId: z.string().optional(),
  specificationVersion: z.number().optional(),
  reviewStatus: z.enum(['draft', 'in_review', 'approved', 'missing']).optional(),
  isStale: z.boolean(),
  approvedAt: z.string().optional(),
  lastUpdatedAt: z.string().optional(),
  unavailableReason: z.string().optional(),
});

export const deliveryPlanDocumentSchema = z.object({
  schemaVersion: z.literal(DELIVERY_PLAN_SCHEMA_VERSION),
  deliveryPlanId: z.string().min(1),
  version: z.number().int().positive(),
  pageId: z.string().min(1),
  pageTitle: z.string().min(1),
  spaceId: z.string().min(1),
  pageVersion: z.number().int().nonnegative(),
  extractionId: z.string().min(1),
  intelligenceAnalysisId: z.string().min(1),
  projectAssociation: z.object({
    projectId: z.string().min(1),
    projectKey: z.string().min(1),
    projectName: z.string().min(1),
    siteUrl: z.string().min(1),
  }),
  sourceSpecs: z.object({
    engineering: sourceSpecMetaSchema,
    design: sourceSpecMetaSchema,
    qa: sourceSpecMetaSchema,
  }),
  includedLenses: z.array(z.enum(DELIVERY_TEAMS)).min(1),
  subsetDisclosure: z.string().optional(),
  relevantFindingIds: z.array(z.string()),
  approvedClarificationIds: z.array(z.string()),
  executiveSummary: z.string().min(1),
  deduplicationNotes: z.array(z.string()),
  unresolvedQuestions: z.array(z.string()),
  workItems: z.array(deliveryWorkItemSchema).min(1),
  requirementCoverage: z.array(
    z.object({
      requirementId: z.string().min(1),
      requirementTitle: z.string().min(1),
      workItemIds: z.array(z.string()),
      teams: z.array(z.enum(DELIVERY_TEAMS)),
      coverageNote: z.string().optional(),
    }),
  ),
  provider: z.enum(['gemini', 'mock']),
  model: z.string().min(1),
  isMock: z.boolean(),
  usage: z
    .object({
      inputTokens: z.number().nonnegative().optional(),
      outputTokens: z.number().nonnegative().optional(),
      totalTokens: z.number().nonnegative().optional(),
      thoughtsTokens: z.number().nonnegative().optional(),
    })
    .optional(),
  generatedAt: z.string().min(1),
  lastUpdatedAt: z.string().min(1),
  previousDeliveryPlanId: z.string().optional(),
  planStatus: z.enum([
    'draft',
    'partially_approved',
    'approved',
    'partially_created',
    'created',
  ]),
  validationSummary: z.object({
    totalItems: z.number().int().nonnegative(),
    draftCount: z.number().int().nonnegative(),
    approvedCount: z.number().int().nonnegative(),
    excludedCount: z.number().int().nonnegative(),
    createdCount: z.number().int().nonnegative(),
    failedCount: z.number().int().nonnegative(),
    invalidCount: z.number().int().nonnegative(),
    duplicatesMergedCount: z.number().int().nonnegative(),
    removedUnknownRequirementIdsCount: z.number().int().nonnegative(),
  }),
});

export function computePlanValidationSummary(
  workItems: readonly DeliveryWorkItem[],
  counters?: {
    duplicatesMergedCount?: number;
    removedUnknownRequirementIdsCount?: number;
  },
): DeliveryPlanValidationSummary {
  let draftCount = 0;
  let approvedCount = 0;
  let excludedCount = 0;
  let createdCount = 0;
  let failedCount = 0;
  let invalidCount = 0;

  for (const item of workItems) {
    if (item.reviewStatus === 'draft') draftCount += 1;
    else if (item.reviewStatus === 'approved') approvedCount += 1;
    else if (item.reviewStatus === 'excluded') excludedCount += 1;

    if (item.jiraCreationStatus === 'created') createdCount += 1;
    else if (item.jiraCreationStatus === 'failed') failedCount += 1;

    if (item.validationErrors.length > 0 && item.reviewStatus !== 'excluded') {
      invalidCount += 1;
    }
  }

  return {
    totalItems: workItems.length,
    draftCount,
    approvedCount,
    excludedCount,
    createdCount,
    failedCount,
    invalidCount,
    duplicatesMergedCount: counters?.duplicatesMergedCount ?? 0,
    removedUnknownRequirementIdsCount:
      counters?.removedUnknownRequirementIdsCount ?? 0,
  };
}

export function computePlanStatus(
  workItems: readonly DeliveryWorkItem[],
): DeliveryPlanStatus {
  const active = workItems.filter((w) => w.reviewStatus !== 'excluded');
  if (active.length === 0) {
    return 'draft';
  }
  const approved = active.filter((w) => w.reviewStatus === 'approved');
  const created = approved.filter((w) => w.jiraCreationStatus === 'created');

  if (approved.length > 0 && created.length === approved.length) {
    return 'created';
  }
  if (created.length > 0) {
    return 'partially_created';
  }
  if (approved.length === active.length) {
    return 'approved';
  }
  if (approved.length > 0) {
    return 'partially_approved';
  }
  return 'draft';
}

function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const pathLabel = issue.path.length > 0 ? issue.path.join('.') : 'root';
    return `${pathLabel}: ${issue.message}`;
  });
}

export function validateRawDeliveryPlanPayload(
  input: unknown,
): ValidationResult<RawDeliveryPlanPayload> {
  const parsed = rawDeliveryPlanPayloadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data as RawDeliveryPlanPayload };
}

export function validateDeliveryPlanDocument(
  input: unknown,
): ValidationResult<DeliveryPlanDocument> {
  const parsed = deliveryPlanDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data as DeliveryPlanDocument };
}
