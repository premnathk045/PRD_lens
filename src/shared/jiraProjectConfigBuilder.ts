import {
  deriveFallbackProjectKeyFromTitle,
  findTemplateByKey,
  getDefaultTemplateForTypeAndStyle,
  getTemplatesForType,
  JIRA_PROJECT_DESCRIPTION_MAX_LENGTH,
  JIRA_PROJECT_NAME_MAX_LENGTH,
  JIRA_PROJECT_NAME_MIN_LENGTH,
  normalizeJiraLabel,
  pickAvailableJiraProjectKey,
} from './jiraProjectTemplates';
import type {
  JiraProjectCategoryInfo,
  JiraProjectConfigComponent,
  JiraProjectConfigLabel,
  JiraProjectEditedConfig,
  JiraProjectStyle,
  JiraProjectTypeInfo,
  JiraProjectUserRef,
  LegacyJiraProjectBlueprintLike,
} from './types';

export const DEFAULT_PHASE8_JIRA_LABEL = 'prd-lenses';

export interface DeterministicJiraProjectPrdInput {
  pageId: string;
  pageTitle: string;
  webUrl?: string;
  spaceId?: string;
  spaceKey?: string;
  spaceName?: string;
}

export interface BuildDeterministicJiraProjectConfigInput {
  prd: DeterministicJiraProjectPrdInput;
  projectTypes?: readonly JiraProjectTypeInfo[];
  categories?: readonly JiraProjectCategoryInfo[];
  existingProjectKeys?: readonly string[];
  currentUser?: JiraProjectUserRef | null;
  userOverrides?: Partial<JiraProjectEditedConfig> | null;
  defaultLabels?: readonly string[];
  now?: string;
}

export interface DeterministicJiraProjectConfigResult {
  config: JiraProjectEditedConfig;
  suggestedKey: string;
  keyAdjustedFrom?: string;
  supportedProjectTypes: Array<'software' | 'business'>;
}

function sanitizeHttpsOrHttpUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function deriveProjectNameFromPrdTitle(rawTitle: string | undefined): string {
  const cleaned = (rawTitle ?? '')
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < JIRA_PROJECT_NAME_MIN_LENGTH) {
    return 'New Jira Project';
  }
  return cleaned.slice(0, JIRA_PROJECT_NAME_MAX_LENGTH).trim();
}

export function buildDeterministicProjectDescription(params: {
  pageTitle: string;
  webUrl?: string;
}): string {
  const safeTitle = deriveProjectNameFromPrdTitle(params.pageTitle);
  const safeUrl = sanitizeHttpsOrHttpUrl(params.webUrl);
  const base = safeUrl
    ? `Jira project created from Confluence PRD: ${safeTitle}\nSource PRD: ${safeUrl}`
    : `Jira project created from Confluence PRD: ${safeTitle}`;
  return base.slice(0, JIRA_PROJECT_DESCRIPTION_MAX_LENGTH);
}

export function getSupportedProjectTypeKeys(
  projectTypes?: readonly JiraProjectTypeInfo[],
): Array<'software' | 'business'> {
  const live = new Set(
    (projectTypes ?? [])
      .map((t) => t.key.trim().toLowerCase())
      .filter((k): k is 'software' | 'business' => k === 'software' || k === 'business'),
  );
  if (live.size === 0) {
    return ['software', 'business'];
  }
  const ordered: Array<'software' | 'business'> = [];
  if (live.has('software')) ordered.push('software');
  if (live.has('business')) ordered.push('business');
  return ordered;
}

export function resolveSupportedTemplate(params: {
  preferredTypeKey?: string;
  preferredTemplateKey?: string;
  preferredStyle?: JiraProjectStyle;
  projectTypes?: readonly JiraProjectTypeInfo[];
}): {
  projectTypeKey: 'software' | 'business';
  projectTemplateKey: string;
  projectStyle: JiraProjectStyle;
  supportsClassicComponents: boolean;
} {
  const supportedTypes = getSupportedProjectTypeKeys(params.projectTypes);
  const supportedSet = new Set(supportedTypes);

  const explicitTemplate = findTemplateByKey(params.preferredTemplateKey);
  if (explicitTemplate && supportedSet.has(explicitTemplate.projectTypeKey)) {
    return {
      projectTypeKey: explicitTemplate.projectTypeKey,
      projectTemplateKey: explicitTemplate.key,
      projectStyle: explicitTemplate.style,
      supportsClassicComponents: explicitTemplate.supportsClassicComponents,
    };
  }

  const normalizedType = params.preferredTypeKey?.trim().toLowerCase();
  const chosenType: 'software' | 'business' =
    normalizedType === 'business' && supportedSet.has('business')
      ? 'business'
      : normalizedType === 'software' && supportedSet.has('software')
        ? 'software'
        : supportedTypes[0] ?? 'software';

  const fallback = getDefaultTemplateForTypeAndStyle(
    chosenType,
    params.preferredStyle ?? 'team-managed',
  );
  const typeTemplates = getTemplatesForType(chosenType);
  const resolved = typeTemplates.some((t) => t.key === fallback.key)
    ? fallback
    : typeTemplates[0] ?? fallback;

  return {
    projectTypeKey: resolved.projectTypeKey,
    projectTemplateKey: resolved.key,
    projectStyle: resolved.style,
    supportsClassicComponents: resolved.supportsClassicComponents,
  };
}

function buildDefaultLabels(
  rawLabels?: readonly string[],
  nowPrefix = 'LBL-DEFAULT',
): JiraProjectConfigLabel[] {
  const source =
    rawLabels && rawLabels.length > 0 ? rawLabels : [DEFAULT_PHASE8_JIRA_LABEL];
  const seen = new Set<string>();
  const labels: JiraProjectConfigLabel[] = [];
  for (const raw of source) {
    const normalized = normalizeJiraLabel(raw);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    labels.push({
      id: `${nowPrefix}-${labels.length + 1}`,
      label: normalized,
      rationale:
        normalized === DEFAULT_PHASE8_JIRA_LABEL
          ? 'Default Phase 8 label applied to issues created from PRD Lenses.'
          : 'Configured default label.',
      provenance: 'user_configured',
      accepted: true,
    });
    if (labels.length >= 20) break;
  }
  return labels;
}

/**
 * Pure, deterministic Jira project configuration builder.
 * Makes zero AI/LLM calls and never invents requirements, objectives, or components.
 */
export function buildDeterministicJiraProjectConfig(
  input: BuildDeterministicJiraProjectConfigInput,
): DeterministicJiraProjectConfigResult {
  const now = input.now ?? new Date().toISOString();
  const overrides = input.userOverrides ?? null;
  const supportedProjectTypes = getSupportedProjectTypeKeys(input.projectTypes);
  const safePrdUrl = sanitizeHttpsOrHttpUrl(input.prd.webUrl);

  const projectName =
    overrides?.projectName !== undefined
      ? overrides.projectName.trim().slice(0, JIRA_PROJECT_NAME_MAX_LENGTH)
      : deriveProjectNameFromPrdTitle(input.prd.pageTitle);

  const rawSuggestedKey = deriveFallbackProjectKeyFromTitle(
    input.prd.pageTitle || projectName,
  );
  const takenKeys = new Set(
    (input.existingProjectKeys ?? [])
      .map((k) => k.trim().toUpperCase())
      .filter(Boolean),
  );
  const keyPick = pickAvailableJiraProjectKey(rawSuggestedKey, takenKeys);
  const keyAdjustedFrom =
    keyPick.adjusted && rawSuggestedKey !== keyPick.key
      ? rawSuggestedKey
      : undefined;

  const projectKey =
    overrides?.projectKey !== undefined
      ? overrides.projectKey.trim().toUpperCase()
      : keyPick.key;

  const description =
    overrides?.description !== undefined
      ? overrides.description.trim().slice(0, JIRA_PROJECT_DESCRIPTION_MAX_LENGTH)
      : buildDeterministicProjectDescription({
          pageTitle: input.prd.pageTitle,
          webUrl: safePrdUrl,
        });

  const projectUrl =
    overrides?.projectUrl !== undefined
      ? sanitizeHttpsOrHttpUrl(overrides.projectUrl) ?? overrides.projectUrl.trim()
      : safePrdUrl;

  const templateChoice = resolveSupportedTemplate({
    preferredTypeKey: overrides?.projectTypeKey,
    preferredTemplateKey: overrides?.projectTemplateKey,
    preferredStyle: overrides?.projectStyle,
    projectTypes: input.projectTypes,
  });

  // Only keep category if explicitly set in userOverrides and valid (when live categories are available).
  let categoryId: string | null = overrides?.categoryId ?? null;
  let categoryName: string | null = overrides?.categoryName ?? null;
  if (categoryId && input.categories && input.categories.length > 0) {
    const match = input.categories.find((c) => c.id === categoryId);
    if (match) {
      categoryName = match.name;
    } else {
      categoryId = null;
      categoryName = null;
    }
  }

  const components: JiraProjectConfigComponent[] = overrides?.components
    ? overrides.components.map((c, idx) => ({
        ...c,
        id: c.id?.trim() || `CMP-${idx + 1}`,
        name: c.name.trim().slice(0, 80),
        description: (c.description ?? '').trim().slice(0, 400),
        rationale: c.rationale ?? 'Configured by user.',
        referencedRequirementIds: c.referencedRequirementIds ?? [],
        provenance: templateChoice.supportsClassicComponents
          ? c.provenance ?? 'user_configured'
          : 'manual_required',
        ...(templateChoice.supportsClassicComponents
          ? {}
          : {
              manualOnlyReason:
                'Team-managed and simplified business Jira projects do not support classic components via REST API.',
            }),
      }))
    : [];

  const labels: JiraProjectConfigLabel[] = overrides?.labels
    ? overrides.labels.map((l, idx) => ({
        ...l,
        id: l.id?.trim() || `LBL-${idx + 1}`,
        label: normalizeJiraLabel(l.label) || l.label.trim().slice(0, 50),
        rationale: l.rationale ?? 'Configured by user.',
        provenance: l.provenance ?? 'user_configured',
      }))
    : buildDefaultLabels(input.defaultLabels);

  const leadAccountId =
    overrides?.leadAccountId?.trim() ||
    input.currentUser?.accountId?.trim() ||
    undefined;
  const leadDisplayName =
    overrides?.leadDisplayName?.trim() ||
    (overrides?.leadAccountId ? undefined : input.currentUser?.displayName?.trim()) ||
    undefined;

  const config: JiraProjectEditedConfig = {
    projectName,
    projectKey,
    description,
    ...(projectUrl ? { projectUrl } : {}),
    projectTypeKey: templateChoice.projectTypeKey,
    projectTemplateKey: templateChoice.projectTemplateKey,
    projectStyle: templateChoice.projectStyle,
    assigneeType: overrides?.assigneeType ?? 'PROJECT_LEAD',
    ...(leadAccountId ? { leadAccountId } : {}),
    ...(leadDisplayName ? { leadDisplayName } : {}),
    categoryId,
    categoryName,
    components,
    labels,
    sourcePrdReference: {
      pageId: input.prd.pageId,
      title: input.prd.pageTitle,
      ...(safePrdUrl ? { webUrl: safePrdUrl } : {}),
      ...(input.prd.spaceId ? { spaceId: input.prd.spaceId } : {}),
      ...(input.prd.spaceKey ? { spaceKey: input.prd.spaceKey } : {}),
      ...(input.prd.spaceName ? { spaceName: input.prd.spaceName } : {}),
    },
    updatedAt: now,
  };

  return {
    config,
    suggestedKey: keyPick.key,
    ...(keyAdjustedFrom ? { keyAdjustedFrom } : {}),
    supportedProjectTypes,
  };
}

/**
 * Extracts user-editable configuration from a legacy stored blueprint record
 * without invoking any AI provider or regenerating anything.
 */
export function extractCompatibleConfigFromLegacyBlueprint(
  blueprint: LegacyJiraProjectBlueprintLike | null | undefined,
  defaults?: {
    prd?: DeterministicJiraProjectPrdInput;
    leadAccountId?: string;
    leadDisplayName?: string;
    now?: string;
  },
): JiraProjectEditedConfig | null {
  if (!blueprint || !blueprint.identity || !blueprint.configuration) {
    return null;
  }

  const now = defaults?.now ?? new Date().toISOString();
  const templateChoice = resolveSupportedTemplate({
    preferredTypeKey: blueprint.configuration.recommendedProjectTypeKey,
    preferredTemplateKey: blueprint.configuration.recommendedTemplateKey,
    preferredStyle: blueprint.configuration.recommendedProjectStyle,
  });

  const safePrdUrl = sanitizeHttpsOrHttpUrl(
    blueprint.identity.projectUrlSuggestion ?? defaults?.prd?.webUrl,
  );

  const components: JiraProjectConfigComponent[] = (
    blueprint.organization?.suggestedComponents ?? []
  )
    .filter((c) => c && typeof c.name === 'string' && c.name.trim().length > 0)
    .map((c, idx) => ({
      id: c.id || `CMP-${idx + 1}`,
      name: c.name.trim().slice(0, 80),
      description: (c.description ?? '').trim().slice(0, 400),
      rationale: c.rationale ?? 'Carried over from previous project draft.',
      referencedRequirementIds: Array.isArray(c.referencedRequirementIds)
        ? c.referencedRequirementIds
        : [],
      provenance: templateChoice.supportsClassicComponents
        ? c.provenance ?? 'user_configured'
        : 'manual_required',
      accepted: Boolean(c.accepted),
      ...(c.manualOnlyReason ? { manualOnlyReason: c.manualOnlyReason } : {}),
    }));

  const labels: JiraProjectConfigLabel[] = (
    blueprint.organization?.suggestedLabels ?? []
  )
    .filter((l) => l && typeof l.label === 'string' && l.label.trim().length > 0)
    .map((l, idx) => ({
      id: l.id || `LBL-${idx + 1}`,
      label: normalizeJiraLabel(l.label) || l.label.trim().slice(0, 50),
      rationale: l.rationale ?? 'Carried over from previous project draft.',
      provenance: l.provenance ?? 'user_configured',
      accepted: Boolean(l.accepted),
    }));

  return {
    projectName: (blueprint.identity.suggestedName ?? '').trim().slice(0, JIRA_PROJECT_NAME_MAX_LENGTH),
    projectKey: (blueprint.identity.suggestedKey ?? '').trim().toUpperCase(),
    description: (blueprint.identity.description ?? '')
      .trim()
      .slice(0, JIRA_PROJECT_DESCRIPTION_MAX_LENGTH),
    ...(safePrdUrl ? { projectUrl: safePrdUrl } : {}),
    projectTypeKey: templateChoice.projectTypeKey,
    projectTemplateKey: templateChoice.projectTemplateKey,
    projectStyle: templateChoice.projectStyle,
    assigneeType: blueprint.configuration.recommendedAssigneeType ?? 'PROJECT_LEAD',
    ...(defaults?.leadAccountId ? { leadAccountId: defaults.leadAccountId } : {}),
    ...(defaults?.leadDisplayName ? { leadDisplayName: defaults.leadDisplayName } : {}),
    categoryId: blueprint.identity.suggestedCategoryId ?? null,
    categoryName: blueprint.identity.suggestedCategoryName ?? null,
    components,
    labels,
    ...(defaults?.prd
      ? {
          sourcePrdReference: {
            pageId: defaults.prd.pageId,
            title: defaults.prd.pageTitle,
            ...(safePrdUrl ? { webUrl: safePrdUrl } : {}),
            ...(defaults.prd.spaceId ? { spaceId: defaults.prd.spaceId } : {}),
            ...(defaults.prd.spaceKey ? { spaceKey: defaults.prd.spaceKey } : {}),
            ...(defaults.prd.spaceName ? { spaceName: defaults.prd.spaceName } : {}),
          },
        }
      : {}),
    updatedAt: now,
  };
}
