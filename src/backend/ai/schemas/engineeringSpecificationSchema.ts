import { z } from 'zod';
import type {
  ArchitectureArea,
  ClarificationApprovalStatus,
  DecideEngineeringRecommendationRequest,
  EditEngineeringSpecItemRequest,
  EngineeringCoverageStatus,
  EngineeringEvidenceClassification,
  EngineeringItemEdit,
  EngineeringRequirementTraceabilityEntry,
  EngineeringReviewStatus,
  EngineeringSpecificationDocument,
  EngineeringSpecSectionKey,
  EngineeringTraceabilitySummary,
  ErrorScenarioType,
  ImplementationConsiderationType,
  NonFunctionalCategory,
  PerformanceMetricType,
  RecommendationDecisionStatus,
  SecurityDomain,
  StoredEngineeringSpecification,
  TechnicalConstraintCategory,
  UpdateEngineeringSpecReviewRequest,
  UpsertEngineeringClarificationRequest,
} from '../../types/index';
import type { RawEngineeringSpecPayload } from '../types/EngineeringSpecification.types';
import { findingSeveritySchema } from './intelligenceSchema';
import {
  requirementCategorySchema,
  type ValidationResult,
} from './requirementsSchema';

export const ENGINEERING_SPEC_SCHEMA_VERSION = '1.0' as const;

export const ENGINEERING_EVIDENCE_CLASSIFICATIONS = [
  'confirmed_requirement',
  'derived_requirement',
  'recommended_approach',
  'assumption',
  'unresolved_question',
] as const satisfies readonly EngineeringEvidenceClassification[];

export const ENGINEERING_COVERAGE_STATUSES = [
  'fully_addressed',
  'partially_addressed',
  'requires_clarification',
  'not_applicable',
] as const satisfies readonly EngineeringCoverageStatus[];

export const ENGINEERING_REVIEW_STATUSES = [
  'draft',
  'in_review',
  'approved',
] as const satisfies readonly EngineeringReviewStatus[];

export const RECOMMENDATION_DECISION_STATUSES = [
  'pending',
  'accepted',
  'rejected',
] as const satisfies readonly RecommendationDecisionStatus[];

export const CLARIFICATION_APPROVAL_STATUSES = [
  'pending_approval',
  'approved',
  'rejected',
] as const satisfies readonly ClarificationApprovalStatus[];

export const NON_FUNCTIONAL_CATEGORIES = [
  'performance',
  'availability',
  'scalability',
  'security',
  'reliability',
  'accessibility',
  'maintainability',
  'observability',
  'other',
] as const satisfies readonly NonFunctionalCategory[];

export const ARCHITECTURE_AREAS = [
  'application_structure',
  'backend_frontend_responsibilities',
  'data_flow',
  'service_boundaries',
  'event_flows',
  'integration_boundaries',
  'error_propagation',
  'state_management',
  'other',
] as const satisfies readonly ArchitectureArea[];

export const SECURITY_DOMAINS = [
  'authentication',
  'authorisation',
  'roles_permissions',
  'data_protection',
  'sensitive_information',
  'auditability',
  'external_integrations',
  'other',
] as const satisfies readonly SecurityDomain[];

export const PERFORMANCE_METRIC_TYPES = [
  'response_time',
  'throughput',
  'concurrent_users',
  'processing_limits',
  'background_processing',
  'other',
] as const satisfies readonly PerformanceMetricType[];

export const ERROR_SCENARIO_TYPES = [
  'invalid_user_input',
  'failed_operation',
  'external_service_failure',
  'permission_failure',
  'timeout',
  'data_validation_failure',
  'recovery_retry',
  'other',
] as const satisfies readonly ErrorScenarioType[];

export const TECHNICAL_CONSTRAINT_CATEGORIES = [
  'technology_stack',
  'platform',
  'browser_device',
  'api_restriction',
  'compatibility',
  'hosting',
  'other',
] as const satisfies readonly TechnicalConstraintCategory[];

export const IMPLEMENTATION_CONSIDERATION_TYPES = [
  'implementation_sequence',
  'technical_complexity',
  'technical_investigation',
  'edge_case',
  'testing',
  'other',
] as const satisfies readonly ImplementationConsiderationType[];

export const ENGINEERING_SPEC_SECTION_KEYS = [
  'engineeringObjectives',
  'functionalRequirements',
  'nonFunctionalRequirements',
  'systemComponents',
  'architectureConsiderations',
  'apiRequirements',
  'dataRequirements',
  'businessLogic',
  'securityRequirements',
  'performanceRequirements',
  'errorHandling',
  'integrationRequirements',
  'technicalConstraints',
  'dependencies',
  'engineeringAssumptions',
  'engineeringRisks',
  'openQuestions',
  'engineeringAcceptanceCriteria',
  'implementationConsiderations',
] as const satisfies readonly EngineeringSpecSectionKey[];

export const engineeringEvidenceClassificationSchema = z.enum(
  ENGINEERING_EVIDENCE_CLASSIFICATIONS,
);
export const engineeringCoverageStatusSchema = z.enum(
  ENGINEERING_COVERAGE_STATUSES,
);
export const engineeringReviewStatusSchema = z.enum(
  ENGINEERING_REVIEW_STATUSES,
);
export const recommendationDecisionStatusSchema = z.enum(
  RECOMMENDATION_DECISION_STATUSES,
);
export const clarificationApprovalStatusSchema = z.enum(
  CLARIFICATION_APPROVAL_STATUSES,
);
export const engineeringSpecSectionKeySchema = z.enum(
  ENGINEERING_SPEC_SECTION_KEYS,
);

const rawSourceEvidenceSchema = z.object({
  quote: z.string().trim(),
  section: z.string().trim().optional(),
  requirementId: z.string().trim().optional(),
});

export const rawEngineeringSpecItemSchema = z.object({
  section: engineeringSpecSectionKeySchema,
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  evidenceClassification: engineeringEvidenceClassificationSchema,
  relatedRequirementIds: z.array(z.string().trim()),
  relatedFindingIds: z.array(z.string().trim()),
  sourceEvidence: z.array(rawSourceEvidenceSchema),
  rationale: z.string().trim().optional(),
  clarificationIds: z.array(z.string().trim()).optional(),
  originalRequirementId: z.string().trim().optional(),
  expectedBehaviour: z.string().trim().optional(),
  implementationNotes: z.string().trim().optional(),
  subCategory: z.string().trim().optional(),
  targetMetric: z.string().trim().optional(),
  missingTargetNote: z.string().trim().optional(),
  componentStatus: z.enum(['existing', 'proposed']).optional(),
  responsibility: z.string().trim().optional(),
  confirmedConstraint: z.string().trim().optional(),
  recommendedApproach: z.string().trim().optional(),
  operation: z.string().trim().optional(),
  purpose: z.string().trim().optional(),
  resourceOrEntity: z.string().trim().optional(),
  inputConsiderations: z.string().trim().optional(),
  outputConsiderations: z.string().trim().optional(),
  authRequirements: z.string().trim().optional(),
  errorScenarios: z.array(z.string().trim()).optional(),
  contractStatus: z.enum(['confirmed_in_prd', 'requires_api_design']).optional(),
  entityName: z.string().trim().optional(),
  importantAttributes: z.array(z.string().trim()).optional(),
  relationships: z.array(z.string().trim()).optional(),
  dataOwnership: z.string().trim().optional(),
  validationRequirements: z.array(z.string().trim()).optional(),
  lifecycleConsiderations: z.string().trim().optional(),
  retentionAndDeletion: z.string().trim().optional(),
  sensitiveDataConsiderations: z.string().trim().optional(),
  modellingStatus: z
    .enum(['source_supported', 'proposed_modelling'])
    .optional(),
  triggerOrCondition: z.string().trim().optional(),
  expectedOutcome: z.string().trim().optional(),
  unresolvedDecision: z.string().trim().optional(),
  recoveryStrategy: z.string().trim().optional(),
  systemName: z.string().trim().optional(),
  informationExchanged: z.string().trim().optional(),
  communicationDirection: z
    .enum(['inbound', 'outbound', 'bidirectional', 'unspecified'])
    .optional(),
  knownConstraints: z.array(z.string().trim()).optional(),
  unresolvedQuestions: z.array(z.string().trim()).optional(),
  dependencyType: z
    .enum(['explicit', 'derived', 'recommended', 'unresolved'])
    .optional(),
  dependencyTarget: z.string().trim().optional(),
  technicalConsequence: z.string().trim().optional(),
  severityOrPriority: findingSeveritySchema.optional(),
  suggestedMitigation: z.string().trim().optional(),
  question: z.string().trim().optional(),
  whyItMatters: z.string().trim().optional(),
  blocksImplementation: z.boolean().optional(),
  approvalStatus: z
    .enum(['grounded_in_source', 'candidate_requires_approval'])
    .optional(),
  gapIdentified: z.string().trim().optional(),
});

export const rawEngineeringSpecPayloadSchema = z.object({
  executiveSummary: z.string().trim().min(1),
  featureOverview: z.string().trim().min(1),
  productBehaviourToImplement: z.array(z.string().trim()),
  majorEngineeringConsiderations: z.array(z.string().trim()),
  knownTechnicalUnknowns: z.array(z.string().trim()),
  items: z.array(rawEngineeringSpecItemSchema),
  notApplicableRequirements: z
    .array(
      z.object({
        requirementId: z.string().trim().min(1),
        reason: z.string().trim().min(1),
      }),
    )
    .optional(),
});

function buildGeminiCompatibleEngineeringSpecSchema(): Record<string, unknown> {
  const generated = z.toJSONSchema(rawEngineeringSpecPayloadSchema, {
    reused: 'inline',
  }) as Record<string, unknown>;
  const { $schema: _ignored, ...rest } = generated;
  return rest;
}

export const ENGINEERING_SPEC_JSON_SCHEMA: Record<string, unknown> =
  buildGeminiCompatibleEngineeringSpecSchema();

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
  sourceEvidence: z.array(verifiedSourceEvidenceSchema),
  rationale: z.string().trim().min(1).optional(),
  clarificationIds: z.array(z.string().trim().min(1)).optional(),
  validationNotes: z.array(z.string().trim().min(1)).optional(),
};

export const requirementTraceabilityEntrySchema = z.object({
  originalRequirementId: z.string().trim().min(1),
  originalRequirementTitle: z.string().trim().min(1),
  originalRequirementCategory: requirementCategorySchema,
  engineeringItemIds: z.array(z.string().trim().min(1)),
  relatedFindingIds: z.array(z.string().trim().min(1)),
  evidenceClassifications: z.array(engineeringEvidenceClassificationSchema),
  coverageStatus: engineeringCoverageStatusSchema,
  coverageNotes: z.string().trim().min(1).optional(),
});

export const traceabilitySummarySchema = z.object({
  totalRequirements: z.number().int().nonnegative(),
  fullyAddressed: z.number().int().nonnegative(),
  partiallyAddressed: z.number().int().nonnegative(),
  requiresClarification: z.number().int().nonnegative(),
  notApplicable: z.number().int().nonnegative(),
  unmappedRequirements: z.number().int().nonnegative(),
});

export function calculateTraceabilitySummary(
  entries: readonly EngineeringRequirementTraceabilityEntry[],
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
      entry.engineeringItemIds.length === 0 &&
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

export const engineeringSpecificationDocumentSchema = z
  .object({
    schemaVersion: z.literal(ENGINEERING_SPEC_SCHEMA_VERSION),
    specificationId: z.string().trim().min(1),
    source: z.object({
      pageId: z.string().trim().min(1),
      pageTitle: z.string().trim().min(1),
      pageVersion: z.number().int().nonnegative(),
      extractionId: z.string().trim().min(1),
      intelligenceAnalysisId: z.string().trim().min(1),
    }),
    metadata: z.object({
      team: z.literal('engineering'),
      provider: z.enum(['gemini', 'mock']),
      model: z.string().trim().min(1),
      generatedAt: z.string().trim().min(1),
      generationStatus: z.literal('draft'),
    }),
    executiveSummary: z.string().trim().min(1),
    engineeringOverview: z.object({
      featureOverview: z.string().trim().min(1),
      productBehaviourToImplement: z.array(z.string().trim().min(1)),
      majorEngineeringConsiderations: z.array(z.string().trim().min(1)),
      knownTechnicalUnknowns: z.array(z.string().trim().min(1)),
    }),
    engineeringObjectives: z.array(z.object(verifiedBaseFields)),
    functionalRequirements: z.array(
      z.object({
        ...verifiedBaseFields,
        originalRequirementId: z.string().trim().min(1).optional(),
        expectedBehaviour: z.string().trim().min(1),
        implementationNotes: z.string().trim().min(1).optional(),
      }),
    ),
    nonFunctionalRequirements: z.array(
      z.object({
        ...verifiedBaseFields,
        category: z.enum(NON_FUNCTIONAL_CATEGORIES),
        targetMetric: z.string().trim().min(1).optional(),
        missingTargetQuestion: z.string().trim().min(1).optional(),
      }),
    ),
    systemComponents: z.array(
      z.object({
        ...verifiedBaseFields,
        name: z.string().trim().min(1),
        responsibility: z.string().trim().min(1),
        componentStatus: z.enum(['existing', 'proposed']),
      }),
    ),
    architectureConsiderations: z.array(
      z.object({
        ...verifiedBaseFields,
        area: z.enum(ARCHITECTURE_AREAS),
        confirmedConstraint: z.string().trim().min(1).optional(),
        recommendedApproach: z.string().trim().min(1).optional(),
      }),
    ),
    apiRequirements: z.array(
      z.object({
        ...verifiedBaseFields,
        operation: z.string().trim().min(1),
        purpose: z.string().trim().min(1),
        resourceOrEntity: z.string().trim().min(1),
        inputConsiderations: z.string().trim(),
        outputConsiderations: z.string().trim(),
        authRequirements: z.string().trim(),
        errorScenarios: z.array(z.string().trim().min(1)),
        contractStatus: z.enum(['confirmed_in_prd', 'requires_api_design']),
      }),
    ),
    dataRequirements: z.array(
      z.object({
        ...verifiedBaseFields,
        entityName: z.string().trim().min(1),
        importantAttributes: z.array(z.string().trim().min(1)),
        relationships: z.array(z.string().trim().min(1)),
        dataOwnership: z.string().trim(),
        validationRequirements: z.array(z.string().trim().min(1)),
        lifecycleConsiderations: z.string().trim(),
        retentionAndDeletion: z.string().trim(),
        sensitiveDataConsiderations: z.string().trim(),
        modellingStatus: z.enum(['source_supported', 'proposed_modelling']),
      }),
    ),
    businessLogic: z.array(
      z.object({
        ...verifiedBaseFields,
        triggerOrCondition: z.string().trim().min(1).optional(),
        expectedOutcome: z.string().trim().min(1),
      }),
    ),
    securityRequirements: z.array(
      z.object({
        ...verifiedBaseFields,
        domain: z.enum(SECURITY_DOMAINS),
        unresolvedDecision: z.string().trim().min(1).optional(),
      }),
    ),
    performanceRequirements: z.array(
      z.object({
        ...verifiedBaseFields,
        metricType: z.enum(PERFORMANCE_METRIC_TYPES),
        confirmedTarget: z.string().trim().min(1).optional(),
        missingTargetNote: z.string().trim().min(1).optional(),
      }),
    ),
    errorHandling: z.array(
      z.object({
        ...verifiedBaseFields,
        scenarioType: z.enum(ERROR_SCENARIO_TYPES),
        expectedBehaviour: z.string().trim().min(1),
        recoveryStrategy: z.string().trim().min(1).optional(),
      }),
    ),
    integrationRequirements: z.array(
      z.object({
        ...verifiedBaseFields,
        systemName: z.string().trim().min(1),
        purpose: z.string().trim().min(1),
        informationExchanged: z.string().trim(),
        communicationDirection: z.enum([
          'inbound',
          'outbound',
          'bidirectional',
          'unspecified',
        ]),
        knownConstraints: z.array(z.string().trim().min(1)),
        unresolvedQuestions: z.array(z.string().trim().min(1)),
      }),
    ),
    technicalConstraints: z.array(
      z.object({
        ...verifiedBaseFields,
        constraintCategory: z.enum(TECHNICAL_CONSTRAINT_CATEGORIES),
      }),
    ),
    dependencies: z.array(
      z.object({
        ...verifiedBaseFields,
        dependencyType: z.enum([
          'explicit',
          'derived',
          'recommended',
          'unresolved',
        ]),
        target: z.string().trim().min(1),
      }),
    ),
    engineeringAssumptions: z.array(z.object(verifiedBaseFields)),
    engineeringRisks: z.array(
      z.object({
        ...verifiedBaseFields,
        technicalConsequence: z.string().trim().min(1),
        severity: findingSeveritySchema,
        suggestedMitigation: z.string().trim().min(1),
      }),
    ),
    openQuestions: z.array(
      z.object({
        ...verifiedBaseFields,
        question: z.string().trim().min(1),
        whyItMatters: z.string().trim().min(1),
        priority: findingSeveritySchema,
        blocksImplementation: z.boolean(),
      }),
    ),
    engineeringAcceptanceCriteria: z.array(
      z.object({
        ...verifiedBaseFields,
        approvalStatus: z.enum([
          'grounded_in_source',
          'candidate_requires_approval',
        ]),
        gapIdentified: z.string().trim().min(1).optional(),
      }),
    ),
    implementationConsiderations: z.array(
      z.object({
        ...verifiedBaseFields,
        considerationType: z.enum(IMPLEMENTATION_CONSIDERATION_TYPES),
      }),
    ),
    requirementTraceability: z.array(requirementTraceabilityEntrySchema),
    traceabilitySummary: traceabilitySummarySchema,
  })
  .superRefine((doc, ctx) => {
    const seenIds = new Set<string>();
    for (const sectionKey of ENGINEERING_SPEC_SECTION_KEYS) {
      const items = doc[sectionKey];
      items.forEach((item, idx) => {
        if (seenIds.has(item.id)) {
          ctx.addIssue({
            code: 'custom',
            path: [sectionKey, idx, 'id'],
            message: `Duplicate engineering specification item ID "${item.id}" detected.`,
          });
        }
        seenIds.add(item.id);
      });
    }

    doc.engineeringAcceptanceCriteria.forEach((ac, idx) => {
      if (
        ac.approvalStatus === 'candidate_requires_approval' &&
        ac.evidenceClassification === 'confirmed_requirement'
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['engineeringAcceptanceCriteria', idx, 'evidenceClassification'],
          message:
            'Candidate acceptance criteria requiring approval must not be classified as confirmed_requirement.',
        });
      }
    });

    const expectedTraceability = calculateTraceabilitySummary(
      doc.requirementTraceability,
    );
    if (
      doc.traceabilitySummary.totalRequirements !==
        expectedTraceability.totalRequirements ||
      doc.traceabilitySummary.fullyAddressed !==
        expectedTraceability.fullyAddressed ||
      doc.traceabilitySummary.partiallyAddressed !==
        expectedTraceability.partiallyAddressed ||
      doc.traceabilitySummary.requiresClarification !==
        expectedTraceability.requiresClarification ||
      doc.traceabilitySummary.notApplicable !==
        expectedTraceability.notApplicable ||
      doc.traceabilitySummary.unmappedRequirements !==
        expectedTraceability.unmappedRequirements
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['traceabilitySummary'],
        message:
          'traceabilitySummary counts do not match requirementTraceability entries.',
      });
    }
  });

export const EDITABLE_SECTION_KEYS = [
  ...ENGINEERING_SPEC_SECTION_KEYS,
  'executiveSummary',
] as const;

export const editableSectionKeySchema = z.enum(EDITABLE_SECTION_KEYS);

export const engineeringItemEditSchema = z.object({
  itemId: z.string().trim().min(1),
  sectionKey: editableSectionKeySchema,
  originalTitle: z.string().trim().min(1),
  originalDescription: z.string().trim().min(1),
  originalRationale: z.string().trim().optional(),
  editedTitle: z.string().trim().min(1),
  editedDescription: z.string().trim().min(1),
  editedRationale: z.string().trim().optional(),
  updatedAt: z.string().trim().min(1),
  updatedByAccountId: z.string().trim().optional(),
});

export const engineeringRecommendationDecisionSchema = z.object({
  itemId: z.string().trim().min(1),
  sectionKey: engineeringSpecSectionKeySchema,
  status: recommendationDecisionStatusSchema,
  note: z.string().trim().optional(),
  decidedAt: z.string().trim().min(1),
  decidedByAccountId: z.string().trim().optional(),
});

export const engineeringClarificationSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(1),
  question: z.string().trim().min(1),
  answer: z.string().trim().min(1),
  approvalStatus: clarificationApprovalStatusSchema,
  relatedRequirementIds: z.array(z.string().trim().min(1)),
  relatedFindingIds: z.array(z.string().trim().min(1)),
  createdAt: z.string().trim().min(1),
  updatedAt: z.string().trim().min(1),
  authorAccountId: z.string().trim().optional(),
  approvedAt: z.string().trim().optional(),
  approvedByAccountId: z.string().trim().optional(),
  carriedOverFromSpecId: z.string().trim().optional(),
});

export const engineeringReviewMetadataSchema = z.object({
  status: engineeringReviewStatusSchema,
  lastModifiedAt: z.string().trim().min(1),
  lastModifiedByAccountId: z.string().trim().optional(),
  approvedAt: z.string().trim().optional(),
  approvedByAccountId: z.string().trim().optional(),
  reviewNotes: z.string().trim().optional(),
});

export const engineeringSpecValidationSummarySchema = z.object({
  removedUnknownRequirementIdsCount: z.number().int().nonnegative(),
  removedUnknownFindingIdsCount: z.number().int().nonnegative(),
  removedUnsupportedQuotesCount: z.number().int().nonnegative(),
  classificationAdjustmentsCount: z.number().int().nonnegative(),
  synthesizedHighSeverityItemsCount: z.number().int().nonnegative(),
  missingTraceabilityCount: z.number().int().nonnegative(),
  unmappedRequirementIds: z.array(z.string().trim().min(1)),
});

export const storedEngineeringSpecificationSchema = z.object({
  specificationId: z.string().trim().min(1),
  pageId: z.string().trim().min(1),
  pageTitle: z.string().trim().min(1),
  spaceId: z.string().trim().min(1),
  pageVersion: z.number().int().nonnegative(),
  extractionId: z.string().trim().min(1),
  intelligenceAnalysisId: z.string().trim().min(1),
  schemaVersion: z.literal(ENGINEERING_SPEC_SCHEMA_VERSION),
  originalSpecification: engineeringSpecificationDocumentSchema,
  editedSpecification: engineeringSpecificationDocumentSchema,
  itemEdits: z.array(engineeringItemEditSchema),
  recommendationDecisions: z.array(engineeringRecommendationDecisionSchema),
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
  acknowledgedUnresolvedRisks: z.boolean(),
  validationSummary: engineeringSpecValidationSummarySchema.optional(),
});

export const editEngineeringSpecItemRequestSchema = z.object({
  specificationId: z.string().trim().min(1, 'specificationId is required.'),
  sectionKey: editableSectionKeySchema,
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

export const decideEngineeringRecommendationRequestSchema = z.object({
  specificationId: z.string().trim().min(1, 'specificationId is required.'),
  sectionKey: engineeringSpecSectionKeySchema,
  itemId: z.string().trim().min(1, 'itemId is required.'),
  status: recommendationDecisionStatusSchema,
  note: z
    .string()
    .trim()
    .max(1000, 'Decision note must be 1,000 characters or fewer.')
    .optional(),
});

export const upsertEngineeringClarificationRequestSchema = z.object({
  specificationId: z.string().trim().min(1, 'specificationId is required.'),
  clarificationId: z.string().trim().optional(),
  title: z
    .string()
    .trim()
    .min(1, 'Clarification title must not be empty.')
    .max(240, 'Clarification title must be 240 characters or fewer.'),
  question: z
    .string()
    .trim()
    .min(1, 'Question must not be empty.')
    .max(1000, 'Question must be 1,000 characters or fewer.'),
  answer: z
    .string()
    .trim()
    .min(1, 'Clarification answer must not be empty.')
    .max(3000, 'Clarification answer must be 3,000 characters or fewer.'),
  approvalStatus: clarificationApprovalStatusSchema,
  relatedRequirementIds: z.array(z.string().trim()),
  relatedFindingIds: z.array(z.string().trim()),
});

export const updateEngineeringSpecReviewRequestSchema = z.object({
  specificationId: z.string().trim().min(1, 'specificationId is required.'),
  status: engineeringReviewStatusSchema,
  reviewNotes: z
    .string()
    .trim()
    .max(2000, 'Review notes must be 2,000 characters or fewer.')
    .optional(),
});

export const getEngineeringSpecVersionRequestSchema = z.object({
  specificationId: z.string().trim().min(1, 'specificationId is required.'),
});

function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const pathLabel =
      issue.path.length > 0 ? issue.path.join('.') : 'root';
    return `${pathLabel}: ${issue.message}`;
  });
}

export function validateRawEngineeringSpecPayload(
  input: unknown,
): ValidationResult<RawEngineeringSpecPayload> {
  const parsed = rawEngineeringSpecPayloadSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: formatZodIssues(parsed.error),
    };
  }
  return {
    ok: true,
    data: parsed.data,
  };
}

export function validateEngineeringSpecificationDocument(
  input: unknown,
): ValidationResult<EngineeringSpecificationDocument> {
  const parsed = engineeringSpecificationDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: formatZodIssues(parsed.error),
    };
  }
  return {
    ok: true,
    data: parsed.data,
  };
}

export function validateStoredEngineeringSpecification(
  input: unknown,
): ValidationResult<StoredEngineeringSpecification> {
  const parsed = storedEngineeringSpecificationSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: formatZodIssues(parsed.error),
    };
  }
  return {
    ok: true,
    data: parsed.data,
  };
}

export function validateEditEngineeringSpecItemRequest(
  input: unknown,
): ValidationResult<EditEngineeringSpecItemRequest> {
  const parsed = editEngineeringSpecItemRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: formatZodIssues(parsed.error),
    };
  }
  return {
    ok: true,
    data: parsed.data,
  };
}

export function validateDecideEngineeringRecommendationRequest(
  input: unknown,
): ValidationResult<DecideEngineeringRecommendationRequest> {
  const parsed = decideEngineeringRecommendationRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: formatZodIssues(parsed.error),
    };
  }
  return {
    ok: true,
    data: parsed.data,
  };
}

export function validateUpsertEngineeringClarificationRequest(
  input: unknown,
): ValidationResult<UpsertEngineeringClarificationRequest> {
  const parsed = upsertEngineeringClarificationRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: formatZodIssues(parsed.error),
    };
  }
  return {
    ok: true,
    data: parsed.data,
  };
}

export function validateUpdateEngineeringSpecReviewRequest(
  input: unknown,
): ValidationResult<UpdateEngineeringSpecReviewRequest> {
  const parsed = updateEngineeringSpecReviewRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: formatZodIssues(parsed.error),
    };
  }
  return {
    ok: true,
    data: parsed.data,
  };
}

export function applyEditsToSpecificationDocument(
  original: EngineeringSpecificationDocument,
  edits: readonly EngineeringItemEdit[],
): EngineeringSpecificationDocument {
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
      name?: string;
      question?: string;
    }>;

    const target = items.find((item) => item.id === edit.itemId);
    if (!target) {
      continue;
    }

    target.title = edit.editedTitle;
    target.description = edit.editedDescription;
    if (typeof target.name === 'string') {
      target.name = edit.editedTitle;
    }
    if (typeof target.question === 'string' && edit.sectionKey === 'openQuestions') {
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
