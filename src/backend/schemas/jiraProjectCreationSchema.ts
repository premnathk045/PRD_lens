import { z } from 'zod';
import {
  JIRA_PROJECT_DESCRIPTION_MAX_LENGTH,
  JIRA_PROJECT_NAME_MAX_LENGTH,
} from '../../shared/jiraProjectTemplates';

/**
 * Accepts current deterministic provenance values as well as legacy stored values
 * so existing KVS records remain readable without migration or AI calls.
 */
export const jiraConfigProvenanceSchema = z.enum([
  'user_configured',
  'default_config',
  'confirmed_from_prd',
  'ai_recommendation',
  'manual_required',
]);

export const jiraProjectConfigComponentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  description: z.string().max(400),
  rationale: z.string().default(''),
  referencedRequirementIds: z.array(z.string()).default([]),
  provenance: jiraConfigProvenanceSchema.default('user_configured'),
  accepted: z.boolean(),
  manualOnlyReason: z.string().optional(),
});

export const jiraProjectConfigLabelSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(50),
  rationale: z.string().default(''),
  provenance: jiraConfigProvenanceSchema.default('user_configured'),
  accepted: z.boolean(),
});

export const jiraProjectSourcePrdRefSchema = z.object({
  pageId: z.string().min(1),
  title: z.string(),
  webUrl: z.string().optional(),
  spaceId: z.string().optional(),
  spaceKey: z.string().optional(),
  spaceName: z.string().optional(),
});

export const jiraProjectEditedConfigSchema = z.object({
  projectName: z.string().trim().max(JIRA_PROJECT_NAME_MAX_LENGTH),
  projectKey: z.string().trim().max(20),
  description: z.string().trim().max(JIRA_PROJECT_DESCRIPTION_MAX_LENGTH),
  projectUrl: z.string().trim().max(500).optional(),
  projectTypeKey: z.enum(['software', 'business']),
  projectTemplateKey: z.string().trim().min(1).max(200),
  projectStyle: z.enum(['team-managed', 'company-managed']),
  assigneeType: z.enum(['PROJECT_LEAD', 'UNASSIGNED']),
  leadAccountId: z.string().trim().max(200).optional(),
  leadDisplayName: z.string().trim().max(200).optional(),
  categoryId: z.string().trim().nullable(),
  categoryName: z.string().trim().nullable(),
  components: z.array(jiraProjectConfigComponentSchema).max(20),
  labels: z.array(jiraProjectConfigLabelSchema).max(20),
  sourcePrdReference: jiraProjectSourcePrdRefSchema.optional(),
  updatedAt: z.string().min(1),
});

/**
 * Permissive reader schema solely for backward compatibility with legacy
 * pre-refactor blueprint records already persisted in Forge KVS.
 */
export const legacyStoredBlueprintSchema = z
  .object({
    schemaVersion: z.string().optional(),
    identity: z
      .object({
        suggestedName: z.string().optional(),
        suggestedKey: z.string().optional(),
        description: z.string().optional(),
        projectUrlSuggestion: z.string().optional(),
        suggestedCategoryId: z.string().nullable().optional(),
        suggestedCategoryName: z.string().nullable().optional(),
      })
      .passthrough()
      .optional(),
    configuration: z
      .object({
        recommendedProjectTypeKey: z.enum(['software', 'business']).optional(),
        recommendedTemplateKey: z.string().optional(),
        recommendedProjectStyle: z
          .enum(['team-managed', 'company-managed'])
          .optional(),
        recommendedAssigneeType: z.enum(['PROJECT_LEAD', 'UNASSIGNED']).optional(),
      })
      .passthrough()
      .optional(),
    organization: z
      .object({
        suggestedComponents: z
          .array(
            z
              .object({
                id: z.string().optional(),
                name: z.string(),
                description: z.string().optional(),
                rationale: z.string().optional(),
                referencedRequirementIds: z.array(z.string()).optional(),
                provenance: jiraConfigProvenanceSchema.optional(),
                accepted: z.boolean().optional(),
                manualOnlyReason: z.string().optional(),
              })
              .passthrough(),
          )
          .optional(),
        suggestedLabels: z
          .array(
            z
              .object({
                id: z.string().optional(),
                label: z.string(),
                rationale: z.string().optional(),
                provenance: jiraConfigProvenanceSchema.optional(),
                accepted: z.boolean().optional(),
              })
              .passthrough(),
          )
          .optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();
