import { z } from 'zod';
import type {
  FindingCategory,
  FindingConfidence,
  FindingSeverity,
  FindingStatus,
  IntelligenceAnalysisSummary,
  IntelligenceCategorySummary,
  IntelligenceFinding,
  RequirementsIntelligenceDocument,
  StoredRequirementsIntelligence,
  UpdateFindingStatusRequest,
} from '../../types/index';
import type { RawIntelligencePayload } from '../types/Intelligence.types';
import type { ValidationResult } from './requirementsSchema';

export const INTELLIGENCE_SCHEMA_VERSION = '1.0' as const;

export const FINDING_CATEGORIES = [
  'missing_requirement',
  'ambiguity',
  'conflict',
  'incomplete_acceptance_criteria',
  'unanswered_question',
  'risk',
] as const satisfies readonly FindingCategory[];

export const FINDING_SEVERITIES = [
  'critical',
  'high',
  'medium',
  'low',
] as const satisfies readonly FindingSeverity[];

export const FINDING_CONFIDENCES = [
  'high',
  'medium',
  'low',
] as const satisfies readonly FindingConfidence[];

export const FINDING_STATUSES = [
  'open',
  'accepted',
  'dismissed',
  'resolved',
] as const satisfies readonly FindingStatus[];

export const findingCategorySchema = z.enum(FINDING_CATEGORIES);
export const findingSeveritySchema = z.enum(FINDING_SEVERITIES);
export const findingConfidenceSchema = z.enum(FINDING_CONFIDENCES);
export const findingStatusSchema = z.enum(FINDING_STATUSES);

// Raw schema allows empty quote/sourceEvidence arrays so per-finding evidence
// validation can strip or flag individual malformed findings without failing
// the entire batch.
export const rawFindingSourceEvidenceSchema = z.object({
  quote: z.string().trim(),
  section: z.string().trim().optional(),
  requirementId: z.string().trim().optional(),
});

export const rawIntelligenceFindingSchema = z.object({
  category: findingCategorySchema,
  title: z.string().trim().min(1, 'Finding title must not be empty.'),
  description: z
    .string()
    .trim()
    .min(1, 'Finding description must not be empty.'),
  whyItMatters: z
    .string()
    .trim()
    .min(1, 'Finding whyItMatters must not be empty.'),
  possibleInterpretations: z.array(z.string().trim().min(1)).optional(),
  severity: findingSeveritySchema,
  confidence: findingConfidenceSchema,
  relatedRequirementIds: z.array(z.string().trim()),
  sourceEvidence: z.array(rawFindingSourceEvidenceSchema),
  impact: z.string().trim().min(1, 'Finding impact must not be empty.'),
  recommendation: z
    .string()
    .trim()
    .min(1, 'Finding recommendation must not be empty.'),
  clarificationQuestion: z
    .string()
    .trim()
    .min(1, 'Finding clarificationQuestion must not be empty.'),
});

export const rawIntelligencePayloadSchema = z.object({
  overview: z.string().trim().min(1, 'Analysis overview must not be empty.'),
  findings: z.array(rawIntelligenceFindingSchema),
});

// Stricter JSON Schema sent to Gemini to encourage non-empty evidence quotes.
const geminiIntelligenceSchemaSource = z.object({
  overview: z.string().trim().min(1),
  findings: z.array(
    rawIntelligenceFindingSchema.extend({
      sourceEvidence: z
        .array(
          z.object({
            quote: z.string().trim().min(1),
            section: z.string().trim().optional(),
            requirementId: z.string().trim().optional(),
          }),
        )
        .min(1),
    }),
  ),
});

function buildGeminiCompatibleIntelligenceSchema(): Record<string, unknown> {
  const generated = z.toJSONSchema(geminiIntelligenceSchemaSource) as Record<
    string,
    unknown
  >;
  const { $schema: _ignored, ...rest } = generated;
  return rest;
}

export const INTELLIGENCE_JSON_SCHEMA: Record<string, unknown> =
  buildGeminiCompatibleIntelligenceSchema();

export const findingSourceEvidenceSchema = z.object({
  quote: z.string().trim().min(1, 'Verified source quote must not be empty.'),
  section: z.string().trim().optional(),
  requirementId: z.string().trim().optional(),
});

export const previousFindingDecisionSchema = z.object({
  analysisId: z.string().trim().min(1),
  pageVersion: z.number().int().nonnegative(),
  extractionId: z.string().trim().min(1),
  status: findingStatusSchema,
  dismissalReason: z.string().trim().optional(),
  resolutionNote: z.string().trim().optional(),
  updatedAt: z.string().trim().optional(),
});

export const intelligenceFindingSchema = z.object({
  id: z.string().trim().min(1),
  category: findingCategorySchema,
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  whyItMatters: z.string().trim().min(1),
  possibleInterpretations: z.array(z.string().trim().min(1)).optional(),
  severity: findingSeveritySchema,
  confidence: findingConfidenceSchema,
  status: findingStatusSchema,
  relatedRequirementIds: z.array(z.string().trim().min(1)),
  sourceEvidence: z.array(findingSourceEvidenceSchema),
  impact: z.string().trim().min(1),
  recommendation: z.string().trim().min(1),
  clarificationQuestion: z.string().trim().min(1),
  evidenceVerification: z.enum(['verified', 'partial', 'unverified']).optional(),
  validationNotes: z.array(z.string().trim().min(1)).optional(),
  statusUpdatedAt: z.string().trim().optional(),
  dismissalReason: z.string().trim().optional(),
  resolutionNote: z.string().trim().optional(),
  previousDecision: previousFindingDecisionSchema.optional(),
});

export const intelligenceSourceSchema = z.object({
  pageId: z.string().trim().min(1),
  pageVersion: z.number().int().nonnegative(),
  extractionId: z.string().trim().min(1),
});

export const intelligenceAnalysisSummarySchema = z.object({
  overview: z.string().trim().min(1),
  totalFindings: z.number().int().nonnegative(),
  criticalFindings: z.number().int().nonnegative(),
  highFindings: z.number().int().nonnegative(),
  mediumFindings: z.number().int().nonnegative(),
  lowFindings: z.number().int().nonnegative(),
});

export const intelligenceCategorySummarySchema = z.object({
  missing_requirements: z.number().int().nonnegative(),
  ambiguities: z.number().int().nonnegative(),
  conflicts: z.number().int().nonnegative(),
  incomplete_acceptance_criteria: z.number().int().nonnegative(),
  unanswered_questions: z.number().int().nonnegative(),
  risks: z.number().int().nonnegative(),
});

export const intelligenceValidationSummarySchema = z.object({
  rawFindingsCount: z.number().int().nonnegative(),
  deduplicatedCount: z.number().int().nonnegative(),
  droppedUnsupportedCount: z.number().int().nonnegative(),
  removedUnknownRequirementIdsCount: z.number().int().nonnegative(),
  removedUnsupportedQuotesCount: z.number().int().nonnegative(),
  severityAdjustmentsCount: z.number().int().nonnegative(),
});

export function calculateCategorySummary(
  findings: readonly Pick<IntelligenceFinding, 'category'>[],
): IntelligenceCategorySummary {
  const summary: IntelligenceCategorySummary = {
    missing_requirements: 0,
    ambiguities: 0,
    conflicts: 0,
    incomplete_acceptance_criteria: 0,
    unanswered_questions: 0,
    risks: 0,
  };

  for (const finding of findings) {
    switch (finding.category) {
      case 'missing_requirement':
        summary.missing_requirements += 1;
        break;
      case 'ambiguity':
        summary.ambiguities += 1;
        break;
      case 'conflict':
        summary.conflicts += 1;
        break;
      case 'incomplete_acceptance_criteria':
        summary.incomplete_acceptance_criteria += 1;
        break;
      case 'unanswered_question':
        summary.unanswered_questions += 1;
        break;
      case 'risk':
        summary.risks += 1;
        break;
    }
  }

  return summary;
}

export function calculateAnalysisSummary(
  overview: string,
  findings: readonly Pick<IntelligenceFinding, 'severity'>[],
): IntelligenceAnalysisSummary {
  let criticalFindings = 0;
  let highFindings = 0;
  let mediumFindings = 0;
  let lowFindings = 0;

  for (const finding of findings) {
    switch (finding.severity) {
      case 'critical':
        criticalFindings += 1;
        break;
      case 'high':
        highFindings += 1;
        break;
      case 'medium':
        mediumFindings += 1;
        break;
      case 'low':
        lowFindings += 1;
        break;
    }
  }

  return {
    overview: overview.trim(),
    totalFindings: findings.length,
    criticalFindings,
    highFindings,
    mediumFindings,
    lowFindings,
  };
}

export const requirementsIntelligenceDocumentSchema = z
  .object({
    schemaVersion: z.literal(INTELLIGENCE_SCHEMA_VERSION),
    source: intelligenceSourceSchema,
    analysisSummary: intelligenceAnalysisSummarySchema,
    findings: z.array(intelligenceFindingSchema),
    categorySummary: intelligenceCategorySummarySchema,
    generatedAt: z.string().trim().min(1),
    provider: z.enum(['gemini', 'mock']),
    model: z.string().trim().min(1),
  })
  .superRefine((doc, ctx) => {
    const seenIds = new Set<string>();
    doc.findings.forEach((finding, index) => {
      if (seenIds.has(finding.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['findings', index, 'id'],
          message: `Duplicate finding ID "${finding.id}" detected.`,
        });
      }
      seenIds.add(finding.id);

      if (
        finding.sourceEvidence.length === 0 &&
        finding.relatedRequirementIds.length === 0
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['findings', index, 'sourceEvidence'],
          message:
            'Finding must include at least one sourceEvidence item or relatedRequirementId.',
        });
      }
    });

    const expectedAnalysisSummary = calculateAnalysisSummary(
      doc.analysisSummary.overview,
      doc.findings,
    );
    if (
      doc.analysisSummary.totalFindings !== expectedAnalysisSummary.totalFindings ||
      doc.analysisSummary.criticalFindings !==
        expectedAnalysisSummary.criticalFindings ||
      doc.analysisSummary.highFindings !== expectedAnalysisSummary.highFindings ||
      doc.analysisSummary.mediumFindings !==
        expectedAnalysisSummary.mediumFindings ||
      doc.analysisSummary.lowFindings !== expectedAnalysisSummary.lowFindings
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['analysisSummary'],
        message: 'analysisSummary counts do not match findings array.',
      });
    }

    const expectedCategorySummary = calculateCategorySummary(doc.findings);
    if (
      doc.categorySummary.missing_requirements !==
        expectedCategorySummary.missing_requirements ||
      doc.categorySummary.ambiguities !== expectedCategorySummary.ambiguities ||
      doc.categorySummary.conflicts !== expectedCategorySummary.conflicts ||
      doc.categorySummary.incomplete_acceptance_criteria !==
        expectedCategorySummary.incomplete_acceptance_criteria ||
      doc.categorySummary.unanswered_questions !==
        expectedCategorySummary.unanswered_questions ||
      doc.categorySummary.risks !== expectedCategorySummary.risks
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['categorySummary'],
        message: 'categorySummary counts do not match findings array.',
      });
    }
  });

export const storedRequirementsIntelligenceSchema =
  requirementsIntelligenceDocumentSchema.safeExtend({
    analysisId: z.string().trim().min(1),
    pageTitle: z.string().trim().min(1),
    spaceId: z.string().trim().min(1),
    isMock: z.boolean(),
    usage: z
      .object({
        inputTokens: z.number().nonnegative().optional(),
        outputTokens: z.number().nonnegative().optional(),
        totalTokens: z.number().nonnegative().optional(),
        thoughtsTokens: z.number().nonnegative().optional(),
      })
      .optional(),
    batchCount: z.number().int().positive().optional(),
    previousAnalysisId: z.string().trim().min(1).optional(),
    validationSummary: intelligenceValidationSummarySchema.optional(),
  });

export const updateFindingStatusRequestSchema = z.object({
  analysisId: z.string().trim().min(1, 'analysisId is required.'),
  findingId: z.string().trim().min(1, 'findingId is required.'),
  status: findingStatusSchema,
  note: z
    .string()
    .trim()
    .max(1000, 'Note must be 1,000 characters or fewer.')
    .optional(),
});

export const getIntelligenceVersionRequestSchema = z.object({
  analysisId: z.string().trim().min(1, 'analysisId is required.'),
});

function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const pathLabel =
      issue.path.length > 0 ? issue.path.join('.') : 'root';
    return `${pathLabel}: ${issue.message}`;
  });
}

export function validateRawIntelligencePayload(
  input: unknown,
): ValidationResult<RawIntelligencePayload> {
  const parsed = rawIntelligencePayloadSchema.safeParse(input);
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

export function validateRequirementsIntelligenceDocument(
  input: unknown,
): ValidationResult<RequirementsIntelligenceDocument> {
  const parsed = requirementsIntelligenceDocumentSchema.safeParse(input);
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

export function validateStoredRequirementsIntelligence(
  input: unknown,
): ValidationResult<StoredRequirementsIntelligence> {
  const parsed = storedRequirementsIntelligenceSchema.safeParse(input);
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

export function validateUpdateFindingStatusRequest(
  input: unknown,
): ValidationResult<UpdateFindingStatusRequest> {
  const parsed = updateFindingStatusRequestSchema.safeParse(input);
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
