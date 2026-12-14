import { z } from 'zod';
import type {
  DecideQaRecommendationRequest,
  EditQaSpecItemRequest,
  EngineeringCoverageStatus,
  QaEdgeCaseCategory,
  QaItemEdit,
  QaNonFunctionalCategory,
  QaQuestionGapCategory,
  QaRequirementCoverageEntry,
  QaSpecificationDocument,
  QaSpecSectionKey,
  QaTestCoverageSummary,
  QaVerificationMethod,
  ResolveQaOpenQuestionRequest,
  StoredQaSpecification,
} from '../../types/index';
import type { RawQaSpecPayload } from '../types/QaSpecification.types';
import {
  engineeringClarificationSchema,
  engineeringCoverageStatusSchema,
  engineeringEvidenceClassificationSchema,
  engineeringReviewMetadataSchema,
  engineeringSpecValidationSummarySchema,
  recommendationDecisionStatusSchema,
} from './engineeringSpecificationSchema';
import { findingSeveritySchema } from './intelligenceSchema';
import {
  requirementCategorySchema,
  requirementPrioritySchema,
  type ValidationResult,
} from './requirementsSchema';

export const QA_SPEC_SCHEMA_VERSION = '1.0' as const;

export const QA_VERIFICATION_METHODS = [
  'manual_functional',
  'automated_unit',
  'automated_integration',
  'automated_e2e',
  'security_review',
  'accessibility_audit',
  'performance_test',
  'unspecified',
] as const satisfies readonly QaVerificationMethod[];

export const QA_EDGE_CASE_CATEGORIES = [
  'missing_invalid_input',
  'boundary_value',
  'duplicate_submission',
  'unexpected_user_action',
  'interrupted_workflow',
  'permission_restriction',
  'invalid_state_transition',
  'dependent_service_failure',
  'other',
] as const satisfies readonly QaEdgeCaseCategory[];

export const QA_NON_FUNCTIONAL_CATEGORIES = [
  'performance',
  'security',
  'accessibility',
  'compatibility',
  'reliability',
  'scalability',
  'data_integrity',
] as const satisfies readonly QaNonFunctionalCategory[];

export const QA_QUESTION_GAP_CATEGORIES = [
  'undefined_behaviour',
  'unspecified_error_handling',
  'missing_boundary',
  'unclear_permissions',
  'missing_performance_target',
  'other',
] as const satisfies readonly QaQuestionGapCategory[];

export const QA_SPEC_SECTION_KEYS = [
  'acceptanceCriteria',
  'functionalTestScenarios',
  'edgeCasesAndNegativeTests',
  'validationAndErrorHandling',
  'nonFunctionalTesting',
  'regressionTesting',
  'openQaQuestions',
] as const satisfies readonly QaSpecSectionKey[];

export const qaSpecSectionKeySchema = z.enum(QA_SPEC_SECTION_KEYS);
export const qaVerificationMethodSchema = z.enum(QA_VERIFICATION_METHODS);
export const qaEdgeCaseCategorySchema = z.enum(QA_EDGE_CASE_CATEGORIES);
export const qaNonFunctionalCategorySchema = z.enum(
  QA_NON_FUNCTIONAL_CATEGORIES,
);
export const qaQuestionGapCategorySchema = z.enum(QA_QUESTION_GAP_CATEGORIES);

const rawSourceEvidenceSchema = z.object({
  quote: z.string().trim(),
  section: z.string().trim().optional(),
  requirementId: z.string().trim().optional(),
});

export const rawQaSpecItemSchema = z.object({
  section: qaSpecSectionKeySchema,
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  evidenceClassification: engineeringEvidenceClassificationSchema,
  relatedRequirementIds: z.array(z.string().trim()),
  relatedFindingIds: z.array(z.string().trim()),
  relatedEngineeringItemIds: z.array(z.string().trim()).optional(),
  sourceEvidence: z.array(rawSourceEvidenceSchema),
  rationale: z.string().trim().optional(),
  clarificationIds: z.array(z.string().trim()).optional(),
  // acceptanceCriteria
  given: z.string().trim().optional(),
  when: z.string().trim().optional(),
  then: z.string().trim().optional(),
  priority: requirementPrioritySchema.optional(),
  verificationMethod: qaVerificationMethodSchema.optional(),
  isDerived: z.boolean().optional(),
  // functionalTestScenarios & edgeCasesAndNegativeTests
  scenarioType: z.enum(['positive', 'negative']).optional(),
  preconditions: z.array(z.string().trim()).optional(),
  testSteps: z.array(z.string().trim()).optional(),
  expectedResult: z.string().trim().optional(),
  relatedAcceptanceCriteriaIds: z.array(z.string().trim()).optional(),
  edgeCaseCategory: qaEdgeCaseCategorySchema.optional(),
  // validationAndErrorHandling
  validationTarget: z.string().trim().optional(),
  expectedErrorBehaviour: z.string().trim().optional(),
  recoveryPath: z.string().trim().optional(),
  dataConsistencyExpectation: z.string().trim().optional(),
  specSourceStatus: z
    .enum(['explicit_in_prd', 'recommended_validation'])
    .optional(),
  // nonFunctionalTesting
  nfrCategory: qaNonFunctionalCategorySchema.optional(),
  testFocus: z.string().trim().optional(),
  missingThresholdQuestion: z.string().trim().optional(),
  // regressionTesting
  affectedFeatureOrWorkflow: z.string().trim().optional(),
  reasonForImpact: z.string().trim().optional(),
  suggestedRegressionScenario: z.string().trim().optional(),
  // openQaQuestions
  question: z.string().trim().optional(),
  gapCategory: qaQuestionGapCategorySchema.optional(),
  impact: z.string().trim().optional(),
  questionPriority: findingSeveritySchema.optional(),
  blocksTestDesign: z.boolean().optional(),
});

export const rawQaSpecPayloadSchema = z.object({
  executiveSummary: z.string().trim().min(1),
  featureArea: z.string().trim().min(1),
  testingObjectives: z.array(z.string().trim()),
  scopeOfTesting: z.array(z.string().trim()),
  outOfScopeForTesting: z.array(z.string().trim()),
  keyQualityRisks: z.array(z.string().trim()),
  relevantDependencies: z.array(z.string().trim()),
  items: z.array(rawQaSpecItemSchema),
  insufficientInfoRequirements: z
    .array(
      z.object({
        requirementId: z.string().trim().min(1),
        reason: z.string().trim().min(1),
      }),
    )
    .optional(),
});

function buildGeminiCompatibleQaSpecSchema(): Record<string, unknown> {
  const generated = z.toJSONSchema(rawQaSpecPayloadSchema, {
    reused: 'inline',
  }) as Record<string, unknown>;
  const { $schema: _ignored, ...rest } = generated;
  return rest;
}

export const QA_SPEC_JSON_SCHEMA: Record<string, unknown> =
  buildGeminiCompatibleQaSpecSchema();

const verifiedSourceEvidenceSchema = z.object({
  quote: z.string().trim().min(1),
  section: z.string().trim().min(1).optional(),
  requirementId: z.string().trim().min(1).optional(),
});

const verifiedBaseFields = {
  id: z.string().trim().min(1),
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  evidenceClassification: engineeringEvidenceClassificationSchema,
  relatedRequirementIds: z.array(z.string().trim().min(1)),
  relatedFindingIds: z.array(z.string().trim().min(1)),
  relatedEngineeringItemIds: z
    .array(z.string().trim().min(1))
    .optional(),
  sourceEvidence: z.array(verifiedSourceEvidenceSchema),
  rationale: z.string().trim().min(1).optional(),
  clarificationIds: z.array(z.string().trim().min(1)).optional(),
  validationNotes: z.array(z.string().trim().min(1)).optional(),
};

export const qaRequirementCoverageEntrySchema = z.object({
  originalRequirementId: z.string().trim().min(1),
  originalRequirementTitle: z.string().trim().min(1),
  originalRequirementCategory: requirementCategorySchema,
  qaItemIds: z.array(z.string().trim().min(1)),
  relatedFindingIds: z.array(z.string().trim().min(1)),
  relatedEngineeringItemIds: z.array(z.string().trim().min(1)),
  hasAcceptanceCriteria: z.boolean(),
  hasFunctionalScenarios: z.boolean(),
  hasEdgeCases: z.boolean(),
  hasInsufficientInfo: z.boolean(),
  coverageStatus: engineeringCoverageStatusSchema,
  evidenceClassifications: z.array(engineeringEvidenceClassificationSchema),
  coverageNotes: z.string().trim().min(1).optional(),
});

export const qaTestCoverageSummarySchema = z.object({
  totalRequirementsConsidered: z.number().int().nonnegative(),
  requirementsWithAcceptanceCriteria: z.number().int().nonnegative(),
  requirementsWithFunctionalScenarios: z.number().int().nonnegative(),
  requirementsWithEdgeCases: z.number().int().nonnegative(),
  requirementsWithInsufficientInfo: z.number().int().nonnegative(),
  uncoveredRequirements: z.number().int().nonnegative(),
});

export function calculateQaTestCoverageSummary(
  entries: readonly QaRequirementCoverageEntry[],
): QaTestCoverageSummary {
  let requirementsWithAcceptanceCriteria = 0;
  let requirementsWithFunctionalScenarios = 0;
  let requirementsWithEdgeCases = 0;
  let requirementsWithInsufficientInfo = 0;
  let uncoveredRequirements = 0;

  for (const entry of entries) {
    if (entry.hasAcceptanceCriteria) requirementsWithAcceptanceCriteria += 1;
    if (entry.hasFunctionalScenarios) requirementsWithFunctionalScenarios += 1;
    if (entry.hasEdgeCases) requirementsWithEdgeCases += 1;
    if (entry.hasInsufficientInfo) requirementsWithInsufficientInfo += 1;
    if (
      entry.qaItemIds.length === 0 &&
      entry.coverageStatus !== ('not_applicable' satisfies EngineeringCoverageStatus)
    ) {
      uncoveredRequirements += 1;
    }
  }

  return {
    totalRequirementsConsidered: entries.length,
    requirementsWithAcceptanceCriteria,
    requirementsWithFunctionalScenarios,
    requirementsWithEdgeCases,
    requirementsWithInsufficientInfo,
    uncoveredRequirements,
  };
}

export const qaSpecificationDocumentSchema = z
  .object({
    schemaVersion: z.literal(QA_SPEC_SCHEMA_VERSION),
    specificationId: z.string().trim().min(1),
    source: z.object({
      pageId: z.string().trim().min(1),
      pageTitle: z.string().trim().min(1),
      pageVersion: z.number().int().nonnegative(),
      extractionId: z.string().trim().min(1),
      intelligenceAnalysisId: z.string().trim().min(1),
      engineeringSpecificationId: z.string().trim().min(1).optional(),
    }),
    metadata: z.object({
      team: z.literal('qa'),
      provider: z.enum(['gemini', 'mock']),
      model: z.string().trim().min(1),
      generatedAt: z.string().trim().min(1),
      generationStatus: z.literal('draft'),
    }),
    executiveSummary: z.string().trim().min(1),
    qaOverview: z.object({
      featureArea: z.string().trim().min(1),
      testingObjectives: z.array(z.string().trim().min(1)),
      scopeOfTesting: z.array(z.string().trim().min(1)),
      outOfScopeForTesting: z.array(z.string().trim().min(1)),
      keyQualityRisks: z.array(z.string().trim().min(1)),
      relevantDependencies: z.array(z.string().trim().min(1)),
    }),
    acceptanceCriteria: z.array(
      z.object({
        ...verifiedBaseFields,
        given: z.string().trim().min(1).optional(),
        when: z.string().trim().min(1).optional(),
        then: z.string().trim().min(1).optional(),
        priority: requirementPrioritySchema,
        verificationMethod: qaVerificationMethodSchema,
        isDerived: z.boolean(),
      }),
    ),
    functionalTestScenarios: z.array(
      z.object({
        ...verifiedBaseFields,
        scenarioType: z.enum(['positive', 'negative']),
        preconditions: z.array(z.string().trim().min(1)),
        testSteps: z.array(z.string().trim().min(1)),
        expectedResult: z.string().trim().min(1),
        priority: requirementPrioritySchema,
        relatedAcceptanceCriteriaIds: z.array(z.string().trim().min(1)),
      }),
    ),
    edgeCasesAndNegativeTests: z.array(
      z.object({
        ...verifiedBaseFields,
        edgeCaseCategory: qaEdgeCaseCategorySchema,
        preconditions: z.array(z.string().trim().min(1)),
        testSteps: z.array(z.string().trim().min(1)),
        expectedResult: z.string().trim().min(1),
        priority: requirementPrioritySchema,
      }),
    ),
    validationAndErrorHandling: z.array(
      z.object({
        ...verifiedBaseFields,
        validationTarget: z.string().trim().min(1),
        expectedErrorBehaviour: z.string().trim().min(1),
        recoveryPath: z.string().trim().min(1),
        dataConsistencyExpectation: z.string().trim().min(1),
        specSourceStatus: z.enum([
          'explicit_in_prd',
          'recommended_validation',
        ]),
      }),
    ),
    nonFunctionalTesting: z.array(
      z.object({
        ...verifiedBaseFields,
        nfrCategory: qaNonFunctionalCategorySchema,
        testFocus: z.string().trim().min(1),
        missingThresholdQuestion: z.string().trim().min(1).optional(),
        priority: requirementPrioritySchema,
      }),
    ),
    regressionTesting: z.array(
      z.object({
        ...verifiedBaseFields,
        affectedFeatureOrWorkflow: z.string().trim().min(1),
        reasonForImpact: z.string().trim().min(1),
        suggestedRegressionScenario: z.string().trim().min(1),
        priority: requirementPrioritySchema,
      }),
    ),
    openQaQuestions: z.array(
      z.object({
        ...verifiedBaseFields,
        question: z.string().trim().min(1),
        gapCategory: qaQuestionGapCategorySchema,
        impact: z.string().trim().min(1),
        priority: findingSeveritySchema,
        blocksTestDesign: z.boolean(),
        resolved: z.boolean(),
        resolutionNote: z.string().trim().min(1).optional(),
        resolvedAt: z.string().trim().min(1).optional(),
        resolvedByAccountId: z.string().trim().min(1).optional(),
      }),
    ),
    requirementCoverage: z.array(qaRequirementCoverageEntrySchema),
    testCoverageSummary: qaTestCoverageSummarySchema,
  })
  .superRefine((doc, ctx) => {
    const seenIds = new Set<string>();
    for (const sectionKey of QA_SPEC_SECTION_KEYS) {
      const items = doc[sectionKey];
      items.forEach((item, idx) => {
        if (seenIds.has(item.id)) {
          ctx.addIssue({
            code: 'custom',
            path: [sectionKey, idx, 'id'],
            message: `Duplicate QA specification item ID "${item.id}" detected.`,
          });
        }
        seenIds.add(item.id);
      });
    }

    doc.acceptanceCriteria.forEach((ac, idx) => {
      if (ac.isDerived && ac.evidenceClassification === 'confirmed_requirement') {
        ctx.addIssue({
          code: 'custom',
          path: ['acceptanceCriteria', idx, 'evidenceClassification'],
          message:
            'Derived acceptance criteria must not be classified as confirmed_requirement.',
        });
      }
    });

    const expected = calculateQaTestCoverageSummary(doc.requirementCoverage);
    if (
      doc.testCoverageSummary.totalRequirementsConsidered !==
        expected.totalRequirementsConsidered ||
      doc.testCoverageSummary.requirementsWithAcceptanceCriteria !==
        expected.requirementsWithAcceptanceCriteria ||
      doc.testCoverageSummary.requirementsWithFunctionalScenarios !==
        expected.requirementsWithFunctionalScenarios ||
      doc.testCoverageSummary.requirementsWithEdgeCases !==
        expected.requirementsWithEdgeCases ||
      doc.testCoverageSummary.requirementsWithInsufficientInfo !==
        expected.requirementsWithInsufficientInfo ||
      doc.testCoverageSummary.uncoveredRequirements !==
        expected.uncoveredRequirements
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['testCoverageSummary'],
        message:
          'QA testCoverageSummary counts do not match requirementCoverage entries.',
      });
    }
  });

export const QA_EDITABLE_SECTION_KEYS = [
  ...QA_SPEC_SECTION_KEYS,
  'executiveSummary',
] as const;

export const qaEditableSectionKeySchema = z.enum(QA_EDITABLE_SECTION_KEYS);

export const qaItemEditSchema = z.object({
  itemId: z.string().trim().min(1),
  sectionKey: qaEditableSectionKeySchema,
  originalTitle: z.string().trim().min(1),
  originalDescription: z.string().trim().min(1),
  originalRationale: z.string().trim().optional(),
  editedTitle: z.string().trim().min(1),
  editedDescription: z.string().trim().min(1),
  editedRationale: z.string().trim().optional(),
  updatedAt: z.string().trim().min(1),
  updatedByAccountId: z.string().trim().optional(),
});

export const qaRecommendationDecisionSchema = z.object({
  itemId: z.string().trim().min(1),
  sectionKey: qaSpecSectionKeySchema,
  status: recommendationDecisionStatusSchema,
  note: z.string().trim().optional(),
  decidedAt: z.string().trim().min(1),
  decidedByAccountId: z.string().trim().optional(),
});

export const storedQaSpecificationSchema = z.object({
  specificationId: z.string().trim().min(1),
  specificationVersion: z.number().int().positive(),
  pageId: z.string().trim().min(1),
  pageTitle: z.string().trim().min(1),
  spaceId: z.string().trim().min(1),
  pageVersion: z.number().int().nonnegative(),
  extractionId: z.string().trim().min(1),
  intelligenceAnalysisId: z.string().trim().min(1),
  engineeringSpecificationId: z.string().trim().min(1).optional(),
  schemaVersion: z.literal(QA_SPEC_SCHEMA_VERSION),
  originalSpecification: qaSpecificationDocumentSchema,
  editedSpecification: qaSpecificationDocumentSchema,
  itemEdits: z.array(qaItemEditSchema),
  recommendationDecisions: z.array(qaRecommendationDecisionSchema),
  clarifications: z.array(engineeringClarificationSchema),
  review: engineeringReviewMetadataSchema,
  provider: z.enum(['gemini', 'mock']),
  model: z.string().trim().min(1),
  isMock: z.boolean(),
  generatedAt: z.string().trim().min(1),
  lastUpdatedAt: z.string().trim().min(1),
  usage: z
    .object({
      inputTokens: z.number().nonnegative().optional(),
      outputTokens: z.number().nonnegative().optional(),
      totalTokens: z.number().nonnegative().optional(),
      thoughtsTokens: z.number().nonnegative().optional(),
    })
    .optional(),
  batchCount: z.number().int().positive().optional(),
  previousSpecificationId: z.string().trim().min(1).optional(),
  validationSummary: engineeringSpecValidationSummarySchema.optional(),
});

export const editQaSpecItemRequestSchema = z.object({
  specificationId: z.string().trim().min(1, 'specificationId is required.'),
  sectionKey: qaEditableSectionKeySchema,
  itemId: z.string().trim().min(1, 'itemId is required.'),
  title: z
    .string()
    .trim()
    .min(1, 'Title must not be empty.')
    .max(300, 'Title must be 300 characters or fewer.'),
  description: z
    .string()
    .trim()
    .min(1, 'Description must not be empty.')
    .max(4000, 'Description must be 4,000 characters or fewer.'),
  rationale: z
    .string()
    .trim()
    .max(2000, 'Rationale must be 2,000 characters or fewer.')
    .optional(),
  resetToOriginal: z.boolean().optional(),
});

export const decideQaRecommendationRequestSchema = z.object({
  specificationId: z.string().trim().min(1, 'specificationId is required.'),
  sectionKey: qaSpecSectionKeySchema,
  itemId: z.string().trim().min(1, 'itemId is required.'),
  status: recommendationDecisionStatusSchema,
  note: z
    .string()
    .trim()
    .max(1000, 'Decision note must be 1,000 characters or fewer.')
    .optional(),
});

export const resolveQaOpenQuestionRequestSchema = z.object({
  specificationId: z.string().trim().min(1, 'specificationId is required.'),
  itemId: z.string().trim().min(1, 'itemId is required.'),
  resolved: z.boolean(),
  resolutionNote: z
    .string()
    .trim()
    .max(2000, 'Resolution note must be 2,000 characters or fewer.')
    .optional(),
});

function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const pathLabel = issue.path.length > 0 ? issue.path.join('.') : 'root';
    return `${pathLabel}: ${issue.message}`;
  });
}

export function validateRawQaSpecPayload(
  input: unknown,
): ValidationResult<RawQaSpecPayload> {
  const parsed = rawQaSpecPayloadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

export function validateQaSpecificationDocument(
  input: unknown,
): ValidationResult<QaSpecificationDocument> {
  const parsed = qaSpecificationDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

export function validateStoredQaSpecification(
  input: unknown,
): ValidationResult<StoredQaSpecification> {
  const parsed = storedQaSpecificationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

export function validateEditQaSpecItemRequest(
  input: unknown,
): ValidationResult<EditQaSpecItemRequest> {
  const parsed = editQaSpecItemRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

export function validateDecideQaRecommendationRequest(
  input: unknown,
): ValidationResult<DecideQaRecommendationRequest> {
  const parsed = decideQaRecommendationRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

export function validateResolveQaOpenQuestionRequest(
  input: unknown,
): ValidationResult<ResolveQaOpenQuestionRequest> {
  const parsed = resolveQaOpenQuestionRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

export function applyEditsToQaSpecDocument(
  original: QaSpecificationDocument,
  edits: readonly QaItemEdit[],
): QaSpecificationDocument {
  const cloned = structuredClone(original);

  for (const edit of edits) {
    if (edit.sectionKey === 'executiveSummary') {
      cloned.executiveSummary = edit.editedDescription;
      continue;
    }

    const items = cloned[edit.sectionKey] as Array<{
      id: string;
      title: string;
      description: string;
      rationale?: string;
      question?: string;
    }>;

    const target = items.find((item) => item.id === edit.itemId);
    if (!target) {
      continue;
    }

    target.title = edit.editedTitle;
    target.description = edit.editedDescription;
    if (typeof target.question === 'string' && edit.sectionKey === 'openQaQuestions') {
      target.question = edit.editedDescription;
    }
    if (edit.editedRationale !== undefined) {
      const trimmed = edit.editedRationale.trim();
      if (trimmed) {
        target.rationale = trimmed;
      } else {
        delete target.rationale;
      }
    }
  }

  return cloned;
}
