import { z } from 'zod';
import type {
  DecideDesignRecommendationRequest,
  DesignDependencyCategory,
  DesignItemEdit,
  DesignRequirementTraceabilityEntry,
  DesignSpecificationDocument,
  DesignSpecSectionKey,
  DesignUiStateType,
  DesignUxCategory,
  EditDesignSpecItemRequest,
  EngineeringTraceabilitySummary,
  ResolveDesignOpenQuestionRequest,
  StoredDesignSpecification,
} from '../../types/index';
import type { RawDesignSpecPayload } from '../types/DesignSpecification.types';
import {
  clarificationApprovalStatusSchema,
  engineeringClarificationSchema,
  engineeringCoverageStatusSchema,
  engineeringEvidenceClassificationSchema,
  engineeringReviewMetadataSchema,
  engineeringReviewStatusSchema,
  engineeringSpecValidationSummarySchema,
  recommendationDecisionStatusSchema,
  traceabilitySummarySchema,
} from './engineeringSpecificationSchema';
import { findingSeveritySchema } from './intelligenceSchema';
import {
  requirementCategorySchema,
  type ValidationResult,
} from './requirementsSchema';

export const DESIGN_SPEC_SCHEMA_VERSION = '1.0' as const;

export const DESIGN_UI_STATE_TYPES = [
  'default',
  'loading',
  'empty',
  'success',
  'error',
  'disabled',
  'validation',
  'permission_restricted',
  'responsive',
] as const satisfies readonly DesignUiStateType[];

export const DESIGN_UX_CATEGORIES = [
  'navigation_hierarchy',
  'interaction_consistency',
  'form_usability',
  'keyboard_accessibility',
  'screen_reader',
  'color_contrast',
  'responsive_behaviour',
  'error_prevention_recovery',
  'other',
] as const satisfies readonly DesignUxCategory[];

export const DESIGN_DEPENDENCY_CATEGORIES = [
  'engineering',
  'api_or_data',
  'assets_or_integrations',
  'product_decision',
  'cross_team',
] as const satisfies readonly DesignDependencyCategory[];

export const DESIGN_SPEC_SECTION_KEYS = [
  'userJourneys',
  'screenRequirements',
  'uiStatesAndInteractions',
  'uxAndAccessibilityConsiderations',
  'designDependencies',
  'openDesignQuestions',
] as const satisfies readonly DesignSpecSectionKey[];

export const designSpecSectionKeySchema = z.enum(DESIGN_SPEC_SECTION_KEYS);
export const designUiStateTypeSchema = z.enum(DESIGN_UI_STATE_TYPES);
export const designUxCategorySchema = z.enum(DESIGN_UX_CATEGORIES);
export const designDependencyCategorySchema = z.enum(
  DESIGN_DEPENDENCY_CATEGORIES,
);

const rawSourceEvidenceSchema = z.object({
  quote: z.string().trim(),
  section: z.string().trim().optional(),
  requirementId: z.string().trim().optional(),
});

const rawDesignPersonaSchema = z.object({
  name: z.string().trim().min(1),
  role: z.string().trim().min(1),
  evidenceClassification: engineeringEvidenceClassificationSchema,
  note: z.string().trim().optional(),
});

const rawJourneyStepSchema = z.object({
  stepNumber: z.number().int().positive(),
  actor: z.string().trim().min(1),
  action: z.string().trim().min(1),
  systemResponse: z.string().trim().min(1),
  uiFeedback: z.string().trim().optional(),
});

const rawScreenUiElementSchema = z.object({
  element: z.string().trim().min(1),
  sourceStatus: z.enum(['explicit_in_prd', 'suggested_ui']),
  note: z.string().trim().optional(),
});

export const rawDesignSpecItemSchema = z.object({
  section: designSpecSectionKeySchema,
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  evidenceClassification: engineeringEvidenceClassificationSchema,
  relatedRequirementIds: z.array(z.string().trim()),
  relatedFindingIds: z.array(z.string().trim()),
  relatedEngineeringItemIds: z.array(z.string().trim()).optional(),
  sourceEvidence: z.array(rawSourceEvidenceSchema),
  rationale: z.string().trim().optional(),
  clarificationIds: z.array(z.string().trim()).optional(),
  // userJourneys
  journeyName: z.string().trim().optional(),
  personaOrRole: z.string().trim().optional(),
  userGoal: z.string().trim().optional(),
  entryPoint: z.string().trim().optional(),
  steps: z.array(rawJourneyStepSchema).optional(),
  expectedOutcome: z.string().trim().optional(),
  potentialFrictionPoints: z.array(z.string().trim()).optional(),
  // screenRequirements
  screenName: z.string().trim().optional(),
  purpose: z.string().trim().optional(),
  primaryUserActions: z.array(z.string().trim()).optional(),
  requiredUiElements: z.array(rawScreenUiElementSchema).optional(),
  importantInteractions: z.array(z.string().trim()).optional(),
  dependenciesOnOtherScreens: z.array(z.string().trim()).optional(),
  // uiStatesAndInteractions
  stateType: designUiStateTypeSchema.optional(),
  screenOrFeature: z.string().trim().optional(),
  triggerCondition: z.string().trim().optional(),
  expectedUiBehaviour: z.string().trim().optional(),
  userFeedback: z.string().trim().optional(),
  // uxAndAccessibilityConsiderations
  uxCategory: designUxCategorySchema.optional(),
  guidance: z.string().trim().optional(),
  // designDependencies
  dependencyCategory: designDependencyCategorySchema.optional(),
  dependencyTarget: z.string().trim().optional(),
  impactIfDelayed: z.string().trim().optional(),
  // openDesignQuestions
  question: z.string().trim().optional(),
  reasonItMatters: z.string().trim().optional(),
  potentialImpactIfUnresolved: z.string().trim().optional(),
  suggestedOwner: z.string().trim().optional(),
  priority: findingSeveritySchema.optional(),
});

export const rawDesignSpecPayloadSchema = z.object({
  executiveSummary: z.string().trim().min(1),
  designObjective: z.string().trim().min(1),
  userProblem: z.string().trim().min(1),
  targetPersonas: z.array(rawDesignPersonaSchema),
  primaryUxObjectives: z.array(z.string().trim()),
  keyDesignConsiderations: z.array(z.string().trim()),
  missingPersonaQuestion: z.string().trim().optional(),
  items: z.array(rawDesignSpecItemSchema),
  notApplicableRequirements: z
    .array(
      z.object({
        requirementId: z.string().trim().min(1),
        reason: z.string().trim().min(1),
      }),
    )
    .optional(),
});

function buildGeminiCompatibleDesignSpecSchema(): Record<string, unknown> {
  const generated = z.toJSONSchema(rawDesignSpecPayloadSchema, {
    reused: 'inline',
  }) as Record<string, unknown>;
  const { $schema: _ignored, ...rest } = generated;
  return rest;
}

export const DESIGN_SPEC_JSON_SCHEMA: Record<string, unknown> =
  buildGeminiCompatibleDesignSpecSchema();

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

export const designRequirementTraceabilityEntrySchema = z.object({
  originalRequirementId: z.string().trim().min(1),
  originalRequirementTitle: z.string().trim().min(1),
  originalRequirementCategory: requirementCategorySchema,
  designItemIds: z.array(z.string().trim().min(1)),
  relatedFindingIds: z.array(z.string().trim().min(1)),
  relatedEngineeringItemIds: z.array(z.string().trim().min(1)),
  evidenceClassifications: z.array(engineeringEvidenceClassificationSchema),
  coverageStatus: engineeringCoverageStatusSchema,
  coverageNotes: z.string().trim().min(1).optional(),
});

export function calculateDesignTraceabilitySummary(
  entries: readonly DesignRequirementTraceabilityEntry[],
): EngineeringTraceabilitySummary {
  let fullyAddressed = 0;
  let partiallyAddressed = 0;
  let requiresClarification = 0;
  let notApplicable = 0;
  let unmappedRequirements = 0;

  for (const entry of entries) {
    switch (entry.coverageStatus) {
      case 'fully_addressed':
        fullyAddressed += 1;
        break;
      case 'partially_addressed':
        partiallyAddressed += 1;
        break;
      case 'requires_clarification':
        requiresClarification += 1;
        break;
      case 'not_applicable':
        notApplicable += 1;
        break;
    }

    if (
      entry.designItemIds.length === 0 &&
      entry.coverageStatus !== 'not_applicable'
    ) {
      unmappedRequirements += 1;
    }
  }

  return {
    totalRequirements: entries.length,
    fullyAddressed,
    partiallyAddressed,
    requiresClarification,
    notApplicable,
    unmappedRequirements,
  };
}

export const designSpecificationDocumentSchema = z
  .object({
    schemaVersion: z.literal(DESIGN_SPEC_SCHEMA_VERSION),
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
      team: z.literal('design'),
      provider: z.enum(['gemini', 'mock']),
      model: z.string().trim().min(1),
      generatedAt: z.string().trim().min(1),
      generationStatus: z.literal('draft'),
    }),
    executiveSummary: z.string().trim().min(1),
    designOverview: z.object({
      designObjective: z.string().trim().min(1),
      userProblem: z.string().trim().min(1),
      targetPersonas: z.array(
        z.object({
          name: z.string().trim().min(1),
          role: z.string().trim().min(1),
          evidenceClassification: engineeringEvidenceClassificationSchema,
          note: z.string().trim().min(1).optional(),
        }),
      ),
      primaryUxObjectives: z.array(z.string().trim().min(1)),
      keyDesignConsiderations: z.array(z.string().trim().min(1)),
      missingPersonaQuestion: z.string().trim().min(1).optional(),
    }),
    userJourneys: z.array(
      z.object({
        ...verifiedBaseFields,
        journeyName: z.string().trim().min(1),
        personaOrRole: z.string().trim().min(1),
        userGoal: z.string().trim().min(1),
        entryPoint: z.string().trim().min(1),
        steps: z.array(
          z.object({
            stepNumber: z.number().int().positive(),
            actor: z.string().trim().min(1),
            action: z.string().trim().min(1),
            systemResponse: z.string().trim().min(1),
            uiFeedback: z.string().trim().min(1).optional(),
          }),
        ),
        expectedOutcome: z.string().trim().min(1),
        potentialFrictionPoints: z.array(z.string().trim().min(1)),
      }),
    ),
    screenRequirements: z.array(
      z.object({
        ...verifiedBaseFields,
        screenName: z.string().trim().min(1),
        purpose: z.string().trim().min(1),
        primaryUserActions: z.array(z.string().trim().min(1)),
        requiredUiElements: z.array(
          z.object({
            element: z.string().trim().min(1),
            sourceStatus: z.enum(['explicit_in_prd', 'suggested_ui']),
            note: z.string().trim().min(1).optional(),
          }),
        ),
        importantInteractions: z.array(z.string().trim().min(1)),
        dependenciesOnOtherScreens: z.array(z.string().trim().min(1)),
      }),
    ),
    uiStatesAndInteractions: z.array(
      z.object({
        ...verifiedBaseFields,
        stateType: designUiStateTypeSchema,
        screenOrFeature: z.string().trim().min(1),
        triggerCondition: z.string().trim().min(1),
        expectedUiBehaviour: z.string().trim().min(1),
        userFeedback: z.string().trim().min(1),
      }),
    ),
    uxAndAccessibilityConsiderations: z.array(
      z.object({
        ...verifiedBaseFields,
        category: designUxCategorySchema,
        guidance: z.string().trim().min(1),
      }),
    ),
    designDependencies: z.array(
      z.object({
        ...verifiedBaseFields,
        dependencyCategory: designDependencyCategorySchema,
        target: z.string().trim().min(1),
        impactIfDelayed: z.string().trim().min(1),
      }),
    ),
    openDesignQuestions: z.array(
      z.object({
        ...verifiedBaseFields,
        question: z.string().trim().min(1),
        reasonItMatters: z.string().trim().min(1),
        potentialImpactIfUnresolved: z.string().trim().min(1),
        suggestedOwner: z.string().trim().min(1).optional(),
        priority: findingSeveritySchema,
        resolved: z.boolean(),
        resolutionNote: z.string().trim().min(1).optional(),
        resolvedAt: z.string().trim().min(1).optional(),
        resolvedByAccountId: z.string().trim().min(1).optional(),
      }),
    ),
    requirementTraceability: z.array(designRequirementTraceabilityEntrySchema),
    traceabilitySummary: traceabilitySummarySchema,
  })
  .superRefine((doc, ctx) => {
    const seenIds = new Set<string>();
    for (const sectionKey of DESIGN_SPEC_SECTION_KEYS) {
      const items = doc[sectionKey];
      items.forEach((item, idx) => {
        if (seenIds.has(item.id)) {
          ctx.addIssue({
            code: 'custom',
            path: [sectionKey, idx, 'id'],
            message: `Duplicate design specification item ID "${item.id}" detected.`,
          });
        }
        seenIds.add(item.id);
      });
    }

    const expected = calculateDesignTraceabilitySummary(
      doc.requirementTraceability,
    );
    if (
      doc.traceabilitySummary.totalRequirements !== expected.totalRequirements ||
      doc.traceabilitySummary.fullyAddressed !== expected.fullyAddressed ||
      doc.traceabilitySummary.partiallyAddressed !==
        expected.partiallyAddressed ||
      doc.traceabilitySummary.requiresClarification !==
        expected.requiresClarification ||
      doc.traceabilitySummary.notApplicable !== expected.notApplicable ||
      doc.traceabilitySummary.unmappedRequirements !==
        expected.unmappedRequirements
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['traceabilitySummary'],
        message:
          'Design traceabilitySummary counts do not match requirementTraceability entries.',
      });
    }
  });

export const DESIGN_EDITABLE_SECTION_KEYS = [
  ...DESIGN_SPEC_SECTION_KEYS,
  'executiveSummary',
] as const;

export const designEditableSectionKeySchema = z.enum(
  DESIGN_EDITABLE_SECTION_KEYS,
);

export const designItemEditSchema = z.object({
  itemId: z.string().trim().min(1),
  sectionKey: designEditableSectionKeySchema,
  originalTitle: z.string().trim().min(1),
  originalDescription: z.string().trim().min(1),
  originalRationale: z.string().trim().optional(),
  editedTitle: z.string().trim().min(1),
  editedDescription: z.string().trim().min(1),
  editedRationale: z.string().trim().optional(),
  updatedAt: z.string().trim().min(1),
  updatedByAccountId: z.string().trim().optional(),
});

export const designRecommendationDecisionSchema = z.object({
  itemId: z.string().trim().min(1),
  sectionKey: designSpecSectionKeySchema,
  status: recommendationDecisionStatusSchema,
  note: z.string().trim().optional(),
  decidedAt: z.string().trim().min(1),
  decidedByAccountId: z.string().trim().optional(),
});

export const storedDesignSpecificationSchema = z.object({
  specificationId: z.string().trim().min(1),
  specificationVersion: z.number().int().positive(),
  pageId: z.string().trim().min(1),
  pageTitle: z.string().trim().min(1),
  spaceId: z.string().trim().min(1),
  pageVersion: z.number().int().nonnegative(),
  extractionId: z.string().trim().min(1),
  intelligenceAnalysisId: z.string().trim().min(1),
  engineeringSpecificationId: z.string().trim().min(1).optional(),
  schemaVersion: z.literal(DESIGN_SPEC_SCHEMA_VERSION),
  originalSpecification: designSpecificationDocumentSchema,
  editedSpecification: designSpecificationDocumentSchema,
  itemEdits: z.array(designItemEditSchema),
  recommendationDecisions: z.array(designRecommendationDecisionSchema),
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

export const editDesignSpecItemRequestSchema = z.object({
  specificationId: z.string().trim().min(1, 'specificationId is required.'),
  sectionKey: designEditableSectionKeySchema,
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

export const decideDesignRecommendationRequestSchema = z.object({
  specificationId: z.string().trim().min(1, 'specificationId is required.'),
  sectionKey: designSpecSectionKeySchema,
  itemId: z.string().trim().min(1, 'itemId is required.'),
  status: recommendationDecisionStatusSchema,
  note: z
    .string()
    .trim()
    .max(1000, 'Decision note must be 1,000 characters or fewer.')
    .optional(),
});

export const resolveDesignOpenQuestionRequestSchema = z.object({
  specificationId: z.string().trim().min(1, 'specificationId is required.'),
  itemId: z.string().trim().min(1, 'itemId is required.'),
  resolved: z.boolean(),
  resolutionNote: z
    .string()
    .trim()
    .max(2000, 'Resolution note must be 2,000 characters or fewer.')
    .optional(),
});

export {
  clarificationApprovalStatusSchema,
  engineeringReviewStatusSchema,
};

function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const pathLabel = issue.path.length > 0 ? issue.path.join('.') : 'root';
    return `${pathLabel}: ${issue.message}`;
  });
}

export function validateRawDesignSpecPayload(
  input: unknown,
): ValidationResult<RawDesignSpecPayload> {
  const parsed = rawDesignSpecPayloadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

export function validateDesignSpecificationDocument(
  input: unknown,
): ValidationResult<DesignSpecificationDocument> {
  const parsed = designSpecificationDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

export function validateStoredDesignSpecification(
  input: unknown,
): ValidationResult<StoredDesignSpecification> {
  const parsed = storedDesignSpecificationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

export function validateEditDesignSpecItemRequest(
  input: unknown,
): ValidationResult<EditDesignSpecItemRequest> {
  const parsed = editDesignSpecItemRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

export function validateDecideDesignRecommendationRequest(
  input: unknown,
): ValidationResult<DecideDesignRecommendationRequest> {
  const parsed = decideDesignRecommendationRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

export function validateResolveDesignOpenQuestionRequest(
  input: unknown,
): ValidationResult<ResolveDesignOpenQuestionRequest> {
  const parsed = resolveDesignOpenQuestionRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

export function applyEditsToDesignSpecDocument(
  original: DesignSpecificationDocument,
  edits: readonly DesignItemEdit[],
): DesignSpecificationDocument {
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
      journeyName?: string;
      screenName?: string;
      question?: string;
    }>;

    const target = items.find((item) => item.id === edit.itemId);
    if (!target) {
      continue;
    }

    target.title = edit.editedTitle;
    target.description = edit.editedDescription;
    if (typeof target.journeyName === 'string' && edit.sectionKey === 'userJourneys') {
      target.journeyName = edit.editedTitle;
    }
    if (typeof target.screenName === 'string' && edit.sectionKey === 'screenRequirements') {
      target.screenName = edit.editedTitle;
    }
    if (typeof target.question === 'string' && edit.sectionKey === 'openDesignQuestions') {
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
