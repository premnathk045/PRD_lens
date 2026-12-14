import { z } from 'zod';
import type { ExtractedPrdDocument } from '../../types/index';
import type { RawExtractionPayload } from '../types/Extraction.types';

export const EXTRACTION_SCHEMA_VERSION = '1.0' as const;

export const REQUIREMENT_CATEGORIES = [
  'functional',
  'non_functional',
  'business_rule',
  'technical_constraint',
  'data_requirement',
  'integration',
] as const;

export const EVIDENCE_CLASSIFICATIONS = ['explicit', 'inferred'] as const;

export const REQUIREMENT_PRIORITIES = [
  'critical',
  'high',
  'medium',
  'low',
  'unspecified',
] as const;

export const REQUIREMENT_CONFIDENCES = ['high', 'medium', 'low'] as const;

export const requirementCategorySchema = z.enum(REQUIREMENT_CATEGORIES);
export const evidenceClassificationSchema = z.enum(EVIDENCE_CLASSIFICATIONS);
export const requirementPrioritySchema = z.enum(REQUIREMENT_PRIORITIES);
export const requirementConfidenceSchema = z.enum(REQUIREMENT_CONFIDENCES);

export const sourceEvidenceSchema = z.object({
  quote: z.string().trim().min(1, 'Source evidence quote must not be empty.'),
  section: z.string().trim().optional(),
});

export const rawExtractedRequirementSchema = z.object({
  id: z.string().trim().optional(),
  type: requirementCategorySchema,
  title: z.string().trim().min(1, 'Requirement title must not be empty.'),
  description: z
    .string()
    .trim()
    .min(1, 'Requirement description must not be empty.'),
  sourceEvidence: sourceEvidenceSchema,
  evidenceClassification: evidenceClassificationSchema,
  priority: requirementPrioritySchema,
  confidence: requirementConfidenceSchema,
});

export const rawExtractionPayloadSchema = z.object({
  executiveSummary: z.string().trim(),
  problemStatement: z.string().trim(),
  objectives: z.array(z.string().trim().min(1)),
  personas: z.array(z.string().trim().min(1)),
  requirements: z.array(rawExtractedRequirementSchema),
  constraints: z.array(z.string().trim().min(1)),
  assumptions: z.array(z.string().trim().min(1)),
  successMetrics: z.array(z.string().trim().min(1)),
  acceptanceCriteria: z.array(z.string().trim().min(1)),
  integrations: z.array(z.string().trim().min(1)),
  outOfScope: z.array(z.string().trim().min(1)),
});

export const extractedRequirementSchema = rawExtractedRequirementSchema.extend({
  id: z.string().trim().min(1, 'Requirement ID must not be empty.'),
});

export const extractedPrdSourceSchema = z.object({
  pageId: z.string().trim().min(1),
  pageTitle: z.string().trim().min(1),
  spaceId: z.string().trim().min(1),
  pageVersion: z.number().int().nonnegative(),
});

export const extractedPrdDocumentSchema = z
  .object({
    schemaVersion: z.literal(EXTRACTION_SCHEMA_VERSION),
    source: extractedPrdSourceSchema,
    executiveSummary: z.string().trim(),
    problemStatement: z.string().trim(),
    objectives: z.array(z.string().trim().min(1)),
    personas: z.array(z.string().trim().min(1)),
    requirements: z.array(extractedRequirementSchema),
    constraints: z.array(z.string().trim().min(1)),
    assumptions: z.array(z.string().trim().min(1)),
    successMetrics: z.array(z.string().trim().min(1)),
    acceptanceCriteria: z.array(z.string().trim().min(1)),
    integrations: z.array(z.string().trim().min(1)),
    outOfScope: z.array(z.string().trim().min(1)),
  })
  .superRefine((doc, ctx) => {
    const seenIds = new Set<string>();
    doc.requirements.forEach((req, index) => {
      if (seenIds.has(req.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['requirements', index, 'id'],
          message: `Duplicate requirement ID "${req.id}" detected.`,
        });
      }
      seenIds.add(req.id);
    });
  });

function buildGeminiCompatibleJsonSchema(): Record<string, unknown> {
  const generated = z.toJSONSchema(rawExtractionPayloadSchema) as Record<
    string,
    unknown
  >;
  // Strip JSON Schema meta-header that some API validators reject inside responseJsonSchema.
  const { $schema: _ignored, ...rest } = generated;
  return rest;
}

export const EXTRACTION_JSON_SCHEMA: Record<string, unknown> =
  buildGeminiCompatibleJsonSchema();

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; issues: string[] };

function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const pathLabel =
      issue.path.length > 0 ? issue.path.join('.') : 'root';
    return `${pathLabel}: ${issue.message}`;
  });
}

export function validateRawExtractionPayload(
  input: unknown,
): ValidationResult<RawExtractionPayload> {
  const parsed = rawExtractionPayloadSchema.safeParse(input);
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

export function validateExtractedPrdDocument(
  input: unknown,
): ValidationResult<ExtractedPrdDocument> {
  const parsed = extractedPrdDocumentSchema.safeParse(input);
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
