import {
  jiraProjectRepository,
  JiraProjectStorageError,
  type JiraProjectRepository,
} from '../repositories/JiraProjectRepository';
import {
  jiraProjectCreationRepository,
  type JiraProjectCreationRepository,
} from '../repositories/JiraProjectCreationRepository';
import type {
  ConfluencePageContext,
  ConfluencePageData,
  ConfluencePageError,
  DisconnectJiraProjectResult,
  DiscoverJiraProjectsRequest,
  DiscoverJiraProjectsResult,
  ForgeResolverContext,
  GetJiraConnectionStatusResult,
  GetJiraProjectMetadataRequest,
  GetJiraProjectMetadataResult,
  InvalidatedJiraProjectAssociation,
  JiraConnectionReadiness,
  JiraError,
  JiraIssueTypeFieldSummary,
  JiraIssueTypeInfo,
  JiraIssueTypeMappingConfig,
  JiraIssueTypeMappingEntry,
  JiraProjectMetadataBundle,
  JiraProjectPermissions,
  JiraProjectSummary,
  JiraWorkItemKind,
  SaveJiraProjectAssociationRequest,
  SaveJiraProjectAssociationResult,
  StoredJiraProjectAssociation,
} from '../types/index';
import { type ConfluenceService } from './confluenceService';
import {
  isSafeJiraIdentifier,
  jiraService,
  type JiraService,
} from './jiraService';

export const STALE_JIRA_PROJECT_MESSAGE =
  'The previously connected Jira project no longer exists or has been moved to the trash. You can connect an existing project or create a new Jira project.';

export interface JiraProjectServiceDependencies {
  confluence?: ConfluenceService;
  jira?: JiraService;
  projectRepository?: JiraProjectRepository;
  creationRepository?: JiraProjectCreationRepository;
}

export interface JiraProjectService {
  getConnectionStatus(
    page: ConfluencePageData,
    context: ConfluencePageContext | null,
    resolverContext?: ForgeResolverContext,
    preloaded?: { association?: StoredJiraProjectAssociation | null },
  ): Promise<GetJiraConnectionStatusResult>;
  discoverProjects(
    page: ConfluencePageData,
    context: ConfluencePageContext | null,
    resolverContext: ForgeResolverContext | undefined,
    payload?: DiscoverJiraProjectsRequest,
  ): Promise<DiscoverJiraProjectsResult>;
  getProjectMetadata(
    page: ConfluencePageData,
    context: ConfluencePageContext | null,
    resolverContext: ForgeResolverContext | undefined,
    payload: GetJiraProjectMetadataRequest,
  ): Promise<GetJiraProjectMetadataResult>;
  saveProjectAssociation(
    page: ConfluencePageData,
    context: ConfluencePageContext | null,
    resolverContext: ForgeResolverContext | undefined,
    payload: SaveJiraProjectAssociationRequest,
  ): Promise<SaveJiraProjectAssociationResult>;
  disconnectProject(
    page: ConfluencePageData,
    context: ConfluencePageContext | null,
  ): Promise<DisconnectJiraProjectResult>;
}

function findMatchingIssueType(
  issueTypes: JiraIssueTypeInfo[],
  kind: JiraWorkItemKind,
): {
  match: JiraIssueTypeInfo | null;
  source: 'exact_default' | 'hierarchy_fallback' | 'unsupported';
  limitationReason?: string;
  alternativeKind?: JiraWorkItemKind;
} {
  const lowerMatch = (names: string[], filter?: (t: JiraIssueTypeInfo) => boolean) =>
    issueTypes.find(
      (t) =>
        (!filter || filter(t)) &&
        names.some((n) => t.name.trim().toLowerCase() === n),
    ) ?? null;

  if (kind === 'epic') {
    const exact =
      lowerMatch(['epic']) ??
      issueTypes.find((t) => !t.subtask && t.hierarchyLevel === 1) ??
      null;
    if (exact) {
      const isExactName = exact.name.trim().toLowerCase() === 'epic';
      return {
        match: exact,
        source: isExactName ? 'exact_default' : 'hierarchy_fallback',
        ...(isExactName
          ? {}
          : {
              limitationReason: `Project uses "${exact.name}" at the Epic hierarchy level instead of "Epic".`,
            }),
      };
    }
    return {
      match: null,
      source: 'unsupported',
      limitationReason:
        'This Jira project does not expose an Epic issue type. Epics will need to be mapped to a standard issue type or excluded.',
      alternativeKind: 'task',
    };
  }

  if (kind === 'story') {
    const exact = lowerMatch(['story', 'user story'], (t) => !t.subtask);
    if (exact) {
      return { match: exact, source: 'exact_default' };
    }
    const featureFallback =
      lowerMatch(['feature', 'new feature', 'requirement'], (t) => !t.subtask) ??
      issueTypes.find(
        (t) =>
          !t.subtask &&
          (t.hierarchyLevel === 0 || t.hierarchyLevel === undefined) &&
          t.name.trim().toLowerCase() !== 'task' &&
          t.name.trim().toLowerCase() !== 'bug',
      ) ??
      lowerMatch(['task'], (t) => !t.subtask) ??
      issueTypes.find((t) => !t.subtask && (t.hierarchyLevel ?? 0) === 0) ??
      null;

    if (featureFallback) {
      return {
        match: featureFallback,
        source: 'hierarchy_fallback',
        limitationReason: `Project does not have a "Story" issue type; defaulting to "${featureFallback.name}".`,
        alternativeKind: 'task',
      };
    }
    return {
      match: null,
      source: 'unsupported',
      limitationReason:
        'This Jira project does not have a Story or standard work item issue type.',
      alternativeKind: 'task',
    };
  }

  if (kind === 'task') {
    const exact = lowerMatch(['task'], (t) => !t.subtask);
    if (exact) {
      return { match: exact, source: 'exact_default' };
    }
    const fallback =
      issueTypes.find(
        (t) => !t.subtask && (t.hierarchyLevel === 0 || t.hierarchyLevel === undefined),
      ) ??
      issueTypes.find((t) => !t.subtask) ??
      null;
    if (fallback) {
      return {
        match: fallback,
        source: 'hierarchy_fallback',
        limitationReason: `Project does not have a "Task" issue type; defaulting to "${fallback.name}".`,
      };
    }
    return {
      match: null,
      source: 'unsupported',
      limitationReason: 'This Jira project has no standard (non-subtask) issue types.',
    };
  }

  // kind === 'subtask'
  const exactSubtask =
    lowerMatch(['sub-task', 'subtask', 'sub task'], (t) => t.subtask) ??
    issueTypes.find((t) => t.subtask || t.hierarchyLevel === -1) ??
    null;
  if (exactSubtask) {
    const isExact = ['sub-task', 'subtask', 'sub task'].includes(
      exactSubtask.name.trim().toLowerCase(),
    );
    return {
      match: exactSubtask,
      source: isExact ? 'exact_default' : 'hierarchy_fallback',
      ...(isExact
        ? {}
        : {
            limitationReason: `Project uses "${exactSubtask.name}" for sub-tasks.`,
          }),
    };
  }
  return {
    match: null,
    source: 'unsupported',
    limitationReason:
      'This Jira project does not support Sub-tasks. Smaller items should be created as standard Tasks or Stories.',
    alternativeKind: 'task',
  };
}

export function buildSuggestedIssueTypeMappings(
  issueTypes: JiraIssueTypeInfo[],
): JiraIssueTypeMappingConfig {
  const kinds: JiraWorkItemKind[] = ['epic', 'story', 'task', 'subtask'];
  const entries = {} as JiraIssueTypeMappingConfig;

  for (const kind of kinds) {
    const resolved = findMatchingIssueType(issueTypes, kind);
    entries[kind] = {
      kind,
      issueTypeId: resolved.match?.id ?? null,
      issueTypeName: resolved.match?.name ?? null,
      subtask: resolved.match?.subtask ?? kind === 'subtask',
      ...(resolved.match?.hierarchyLevel !== undefined
        ? { hierarchyLevel: resolved.match.hierarchyLevel }
        : {}),
      supported: Boolean(resolved.match),
      suggestionSource: resolved.source,
      ...(resolved.limitationReason
        ? { limitationReason: resolved.limitationReason }
        : {}),
      ...(resolved.alternativeKind
        ? { alternativeKind: resolved.alternativeKind }
        : {}),
    };
  }

  return entries;
}

export function applyIssueTypeMappingOverrides(
  suggested: JiraIssueTypeMappingConfig,
  issueTypes: JiraIssueTypeInfo[],
  overrides?: Partial<Record<JiraWorkItemKind, { issueTypeId: string | null }>>,
): { ok: true; mappings: JiraIssueTypeMappingConfig } | { ok: false; error: JiraError } {
  if (!overrides) {
    return { ok: true, mappings: suggested };
  }

  const byId = new Map(issueTypes.map((it) => [it.id, it]));
  const result: JiraIssueTypeMappingConfig = {
    epic: { ...suggested.epic },
    story: { ...suggested.story },
    task: { ...suggested.task },
    subtask: { ...suggested.subtask },
  };

  for (const kind of ['epic', 'story', 'task', 'subtask'] as const) {
    const override = overrides[kind];
    if (!override) {
      continue;
    }

    if (override.issueTypeId === null) {
      result[kind] = {
        kind,
        issueTypeId: null,
        issueTypeName: null,
        subtask: kind === 'subtask',
        supported: false,
        suggestionSource: 'unsupported',
        limitationReason: `Disabled manually for ${kind} items.`,
        ...(kind !== 'task' ? { alternativeKind: 'task' } : {}),
      };
      continue;
    }

    const found = byId.get(override.issueTypeId.trim());
    if (!found) {
      return {
        ok: false,
        error: {
          code: 'UNSUPPORTED_ISSUE_TYPE',
          retryable: false,
          message: `Selected issue type ID "${override.issueTypeId}" is not available in this Jira project.`,
        },
      };
    }

    if (kind === 'subtask' && !found.subtask && found.hierarchyLevel !== -1) {
      return {
        ok: false,
        error: {
          code: 'INVALID_PROJECT_CONFIG',
          retryable: false,
          message: `Issue type "${found.name}" is not a Jira sub-task type and cannot be mapped to Sub-task.`,
        },
      };
    }

    if (kind !== 'subtask' && found.subtask) {
      return {
        ok: false,
        error: {
          code: 'INVALID_PROJECT_CONFIG',
          retryable: false,
          message: `Sub-task issue type "${found.name}" cannot be mapped to ${kind}.`,
        },
      };
    }

    const nextEntry: JiraIssueTypeMappingEntry = {
      kind,
      issueTypeId: found.id,
      issueTypeName: found.name,
      subtask: found.subtask,
      ...(found.hierarchyLevel !== undefined
        ? { hierarchyLevel: found.hierarchyLevel }
        : {}),
      supported: true,
      suggestionSource: 'manual',
    };
    result[kind] = nextEntry;
  }

  return { ok: true, mappings: result };
}

function buildMetadataWarnings(params: {
  permissions: JiraProjectPermissions;
  mappings: JiraIssueTypeMappingConfig;
  issueTypeFields: JiraIssueTypeFieldSummary[];
}): string[] {
  const warnings: string[] = [];
  if (!params.permissions.browseProjects) {
    warnings.push(
      'Your Jira account lacks Browse Projects permission in this project.',
    );
  }
  if (!params.permissions.createIssues) {
    warnings.push(
      'Your Jira account does not have Create Issues permission in this project. You can review plans, but issue creation will be blocked until Jira permissions are granted.',
    );
  }
  if (!params.permissions.linkIssues) {
    warnings.push(
      'Your Jira account lacks Link Issues permission. Dependencies will be recorded inside issue descriptions instead of Jira issue links.',
    );
  }

  for (const entry of Object.values(params.mappings)) {
    if (entry.limitationReason) {
      warnings.push(entry.limitationReason);
    }
  }

  for (const summary of params.issueTypeFields) {
    if (summary.unsupportedRequiredFields.length > 0) {
      const names = summary.unsupportedRequiredFields
        .map((f) => `${f.name} (${f.key})`)
        .join(', ');
      warnings.push(
        `Issue type "${summary.issueTypeName}" has required custom/project fields without defaults: ${names}. Jira creation for this type may fail unless those fields are made optional or given defaults in Jira.`,
      );
    }
  }

  return Array.from(new Set(warnings));
}

export async function loadProjectMetadataBundleWithClient(
  jira: JiraService,
  projectIdOrKey: string,
  siteUrl?: string,
): Promise<
  | { ok: true; metadata: JiraProjectMetadataBundle }
  | { ok: false; error: JiraError }
> {
  const projectRes = await jira.getProject(projectIdOrKey, siteUrl);
  if ('error' in projectRes) {
    return { ok: false, error: projectRes.error };
  }

  const [issueTypesRes, permissionsRes, prioritiesRes, linkTypesRes] =
    await Promise.all([
      jira.getProjectIssueTypes(projectRes.project.key),
      jira.getProjectPermissions(projectRes.project.key),
      jira.getPriorities(),
      jira.getIssueLinkTypes(),
    ]);

  const issueTypes = !('error' in issueTypesRes)
    ? issueTypesRes.issueTypes
    : projectRes.fallbackIssueTypes;

  if ('error' in issueTypesRes && issueTypes.length === 0) {
    return {
      ok: false,
      error: issueTypesRes.error,
    };
  }

  const permissions: JiraProjectPermissions = !('error' in permissionsRes)
    ? permissionsRes.permissions
    : {
        browseProjects: true,
        createIssues: false,
        editIssues: false,
        linkIssues: false,
        checkedAt: new Date().toISOString(),
      };

  const suggestedMappings = buildSuggestedIssueTypeMappings(issueTypes);

  // Fetch create-field metadata for unique mapped issue types (up to 4 calls)
  const uniqueMappedTypes = new Map<string, JiraIssueTypeInfo>();
  for (const mapping of Object.values(suggestedMappings)) {
    if (mapping.issueTypeId) {
      const meta = issueTypes.find((t) => t.id === mapping.issueTypeId);
      if (meta) {
        uniqueMappedTypes.set(meta.id, meta);
      }
    }
  }

  const fieldResults = await Promise.all(
    Array.from(uniqueMappedTypes.values()).map((it) =>
      jira.getIssueTypeFields(projectRes.project.key, it.id, it),
    ),
  );
  const issueTypeFields: JiraIssueTypeFieldSummary[] = fieldResults
    .filter(
      (res): res is { ok: true; fieldSummary: JiraIssueTypeFieldSummary } =>
        res.ok,
    )
    .map((res) => res.fieldSummary);

  const warnings = buildMetadataWarnings({
    permissions,
    mappings: suggestedMappings,
    issueTypeFields,
  });
  if ('error' in permissionsRes) {
    warnings.unshift(
      `Unable to verify full Jira permissions: ${permissionsRes.error.message}`,
    );
  }

  return {
    ok: true,
    metadata: {
      project: projectRes.project,
      issueTypes,
      suggestedMappings,
      issueTypeFields,
      priorities: prioritiesRes.ok ? prioritiesRes.priorities : [],
      issueLinkTypes: linkTypesRes.ok ? linkTypesRes.linkTypes : [],
      permissions,
      warnings: Array.from(new Set(warnings)),
      retrievedAt: new Date().toISOString(),
    },
  };
}

type ProjectExistenceCheck =
  | { status: 'exists'; project: JiraProjectSummary }
  | { status: 'archived'; project?: JiraProjectSummary }
  | { status: 'deleted' }
  | { status: 'trashed' }
  | { status: 'permission_denied'; error: JiraError }
  | { status: 'unavailable'; error: JiraError };

async function verifyConnectedProjectExistence(
  jira: JiraService,
  association: StoredJiraProjectAssociation,
  siteUrl: string,
): Promise<ProjectExistenceCheck> {
  const projectRes = await jira.getProject(association.projectKey, siteUrl);
  if (!('error' in projectRes)) {
    if (projectRes.project.deleted === true) {
      return { status: 'trashed' };
    }
    if (projectRes.project.archived === true) {
      return { status: 'archived', project: projectRes.project };
    }
    return { status: 'exists', project: projectRes.project };
  }

  if (projectRes.error.code === 'PERMISSION_DENIED') {
    return { status: 'permission_denied', error: projectRes.error };
  }

  if (projectRes.error.code !== 'PROJECT_NOT_FOUND') {
    return { status: 'unavailable', error: projectRes.error };
  }

  // Jira Cloud returns 404 for both deleted/trashed projects and hidden/restricted
  // projects, so confirm via /project/search (live/archived/deleted) before invalidating.
  const searchRes = await jira.checkProjectKeyAvailability(association.projectKey);
  if ('error' in searchRes) {
    if (searchRes.error.code === 'PERMISSION_DENIED') {
      return { status: 'permission_denied', error: searchRes.error };
    }
    return { status: 'unavailable', error: searchRes.error };
  }

  if (searchRes.result.existingProjectStatus === 'deleted') {
    return { status: 'trashed' };
  }
  if (searchRes.result.existingProjectStatus === 'archived') {
    return { status: 'archived' };
  }
  if (searchRes.result.existingProjectStatus === 'live') {
    // Exists in search, so direct lookup 404 is permission/visibility related.
    return { status: 'permission_denied', error: projectRes.error };
  }

  // If the project was renamed to a new key, check lookup by numeric projectId.
  if (
    association.projectId &&
    association.projectId.toUpperCase() !== association.projectKey.toUpperCase()
  ) {
    const byIdRes = await jira.getProject(association.projectId, siteUrl);
    if (!('error' in byIdRes)) {
      if (byIdRes.project.deleted === true) {
        return { status: 'trashed' };
      }
      if (byIdRes.project.archived === true) {
        return { status: 'archived', project: byIdRes.project };
      }
      return { status: 'exists', project: byIdRes.project };
    }
    if (byIdRes.error.code === 'PERMISSION_DENIED') {
      return { status: 'permission_denied', error: byIdRes.error };
    }
    if (byIdRes.error.code !== 'PROJECT_NOT_FOUND') {
      return { status: 'unavailable', error: byIdRes.error };
    }
  }

  return { status: 'deleted' };
}

export function createJiraProjectService(
  deps: JiraProjectServiceDependencies = {},
): JiraProjectService {
  const jira = deps.jira ?? jiraService;
  const projectRepo = deps.projectRepository ?? jiraProjectRepository;
  const creationRepo = deps.creationRepository ?? jiraProjectCreationRepository;

  const loadProjectMetadataBundle = (
    projectIdOrKey: string,
    siteUrl?: string,
  ) => loadProjectMetadataBundleWithClient(jira, projectIdOrKey, siteUrl);

  async function clearMatchingCreationRecord(
    pageId: string,
    association: StoredJiraProjectAssociation,
  ): Promise<void> {
    try {
      const creationRecord = await creationRepo.getByPageId(pageId);
      if (!creationRecord?.createdProject) {
        return;
      }
      const matchesId =
        creationRecord.createdProject.id === association.projectId;
      const matchesKey =
        creationRecord.createdProject.key.toUpperCase() ===
        association.projectKey.toUpperCase();
      if (!matchesId && !matchesKey) {
        return;
      }
      // Clear only the stale active creation state so the user can create a
      // replacement project; preserve history for auditability.
      await creationRepo.save({
        ...creationRecord,
        lifecycleStatus: 'not_started',
        reviewStatus: 'not_reviewed',
        editedConfig: null,
        validationSnapshot: null,
        creationAttempt: null,
        createdProject: null,
        componentResults: [],
        appliedLabels: [],
        manualPendingItems: [],
        lastError: null,
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      console.warn(
        '[JiraProjectService] Could not reset stale creation record after project deletion',
        { errorName: error instanceof Error ? error.name : 'UnknownError' },
      );
    }
  }

  return {
    async getConnectionStatus(page, context, resolverContext, preloaded) {
      let association: StoredJiraProjectAssociation | null = null;
      try {
        association =
          preloaded && 'association' in preloaded
            ? (preloaded.association ?? null)
            : await projectRepo.getByPageId(page.id);
      } catch (error) {
        return {
          ok: false,
          association: null,
          context,
          error:
            error instanceof JiraProjectStorageError
              ? error.toJiraError()
              : {
                  code: 'STORAGE_ERROR',
                  message: 'Unable to read saved Jira project configuration.',
                  retryable: true,
                },
        };
      }

      const siteResult = await jira.discoverSite(resolverContext);
      const checkedAt = new Date().toISOString();

      if ('error' in siteResult) {
        return {
          ok: true,
          readiness: 'unavailable',
          site: null,
          accessibleSites: [],
          association,
          permissions: association?.permissionsSnapshot ?? null,
          warnings: [
            siteResult.error.message,
            ...(siteResult.error.guidance ? [siteResult.error.guidance] : []),
          ],
          checkedAt,
          context,
        };
      }

      if (!association) {
        return {
          ok: true,
          readiness: 'not_configured',
          site: siteResult.site,
          accessibleSites: siteResult.accessibleSites,
          association: null,
          permissions: null,
          warnings: [],
          checkedAt,
          context,
        };
      }

      const existence = await verifyConnectedProjectExistence(
        jira,
        association,
        siteResult.site.siteUrl,
      );

      if (existence.status === 'deleted' || existence.status === 'trashed') {
        try {
          await projectRepo.deleteByPageId(page.id);
        } catch (error) {
          return {
            ok: false,
            association,
            context,
            error:
              error instanceof JiraProjectStorageError
                ? error.toJiraError()
                : {
                    code: 'STORAGE_ERROR',
                    message:
                      'Detected deleted Jira project, but failed to clear the stale project association.',
                    retryable: true,
                  },
          };
        }

        await clearMatchingCreationRecord(page.id, association);

        const invalidatedAssociation: InvalidatedJiraProjectAssociation = {
          projectId: association.projectId,
          projectKey: association.projectKey,
          projectName: association.projectName,
          reason: existence.status,
          detectedAt: checkedAt,
          message: STALE_JIRA_PROJECT_MESSAGE,
        };

        return {
          ok: true,
          readiness: 'not_configured',
          site: siteResult.site,
          accessibleSites: siteResult.accessibleSites,
          association: null,
          permissions: null,
          warnings: [STALE_JIRA_PROJECT_MESSAGE],
          invalidatedAssociation,
          checkedAt,
          context,
        };
      }

      if (existence.status === 'permission_denied') {
        return {
          ok: true,
          readiness: 'permission_limited',
          site: siteResult.site,
          accessibleSites: siteResult.accessibleSites,
          association,
          permissions: association.permissionsSnapshot,
          warnings: Array.from(
            new Set([
              `Unable to access Jira project "${association.projectKey}" due to insufficient permissions. The connection has been preserved.`,
              ...association.warnings,
            ]),
          ),
          checkedAt,
          context,
        };
      }

      if (existence.status === 'unavailable') {
        return {
          ok: true,
          readiness: 'unavailable',
          site: siteResult.site,
          accessibleSites: siteResult.accessibleSites,
          association,
          permissions: association.permissionsSnapshot,
          warnings: Array.from(
            new Set([
              existence.error.message,
              ...(existence.error.guidance ? [existence.error.guidance] : []),
              ...association.warnings,
            ]),
          ),
          checkedAt,
          context,
        };
      }

      if (existence.status === 'archived') {
        return {
          ok: true,
          readiness: 'permission_limited',
          site: siteResult.site,
          accessibleSites: siteResult.accessibleSites,
          association,
          permissions: association.permissionsSnapshot,
          warnings: Array.from(
            new Set([
              `Jira project "${association.projectKey}" is currently archived. Restore it in Jira or connect another project.`,
              ...association.warnings,
            ]),
          ),
          checkedAt,
          context,
        };
      }

      const permRes = await jira.getProjectPermissions(association.projectKey);
      const permissions = !('error' in permRes)
        ? permRes.permissions
        : association.permissionsSnapshot;
      const warnings = [...association.warnings];

      if ('error' in permRes) {
        warnings.unshift(permRes.error.message);
      }

      const readiness: JiraConnectionReadiness =
        'error' in permRes
          ? permRes.error.code === 'PROJECT_NOT_FOUND' ||
            permRes.error.code === 'PERMISSION_DENIED'
            ? 'permission_limited'
            : 'unavailable'
          : permissions.browseProjects && permissions.createIssues
            ? 'connected'
            : 'permission_limited';

      return {
        ok: true,
        readiness,
        site: siteResult.site,
        accessibleSites: siteResult.accessibleSites,
        association,
        permissions,
        warnings: Array.from(new Set(warnings)),
        checkedAt,
        context,
      };
    },

    async discoverProjects(_page, context, resolverContext, payload) {
      const siteResult = await jira.discoverSite(resolverContext);
      if ('error' in siteResult) {
        return {
          ok: false,
          error: siteResult.error,
          site: null,
          context,
        };
      }

      const projectsRes = await jira.listProjects({
        query: payload?.query,
        maxResults: payload?.maxResults,
        siteUrl: siteResult.site.siteUrl,
      });

      if ('error' in projectsRes) {
        return {
          ok: false,
          error: projectsRes.error,
          site: siteResult.site,
          context,
        };
      }

      if (projectsRes.projects.length === 0 && !payload?.query?.trim()) {
        return {
          ok: false,
          error: {
            code: 'NO_JIRA_PROJECTS',
            retryable: false,
            message:
              'No accessible Jira projects were found for your Atlassian account on this site.',
            guidance:
              'Verify you have Browse Projects permission on at least one Jira project.',
          },
          site: siteResult.site,
          context,
        };
      }

      return {
        ok: true,
        site: siteResult.site,
        accessibleSites: siteResult.accessibleSites,
        projects: projectsRes.projects,
        total: projectsRes.total,
        retrievedAt: new Date().toISOString(),
        context,
      };
    },

    async getProjectMetadata(_page, context, resolverContext, payload) {
      if (!payload?.projectIdOrKey || !isSafeJiraIdentifier(payload.projectIdOrKey)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message: 'Select a valid Jira project key or ID.',
          },
          context,
        };
      }

      const siteResult = await jira.discoverSite(resolverContext);
      if ('error' in siteResult) {
        return {
          ok: false,
          error: siteResult.error,
          context,
        };
      }

      const metaRes = await loadProjectMetadataBundle(
        payload.projectIdOrKey,
        siteResult.site.siteUrl,
      );
      if ('error' in metaRes) {
        return {
          ok: false,
          error: metaRes.error,
          context,
        };
      }

      return {
        ok: true,
        site: siteResult.site,
        metadata: metaRes.metadata,
        context,
      };
    },

    async saveProjectAssociation(page, context, resolverContext, payload) {
      if (!payload?.projectIdOrKey || !isSafeJiraIdentifier(payload.projectIdOrKey)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message: 'A valid Jira project key or ID is required.',
          },
          context,
        };
      }

      const siteResult = await jira.discoverSite(resolverContext);
      if ('error' in siteResult) {
        return {
          ok: false,
          error: siteResult.error,
          context,
        };
      }

      const metaRes = await loadProjectMetadataBundle(
        payload.projectIdOrKey,
        siteResult.site.siteUrl,
      );
      if ('error' in metaRes) {
        return {
          ok: false,
          error: metaRes.error,
          context,
        };
      }

      const { metadata } = metaRes;
      if (!metadata.permissions.browseProjects) {
        return {
          ok: false,
          error: {
            code: 'PERMISSION_DENIED',
            retryable: false,
            message: `You do not have Browse Projects permission for Jira project "${metadata.project.key}".`,
          },
          context,
        };
      }

      const mappedRes = applyIssueTypeMappingOverrides(
        metadata.suggestedMappings,
        metadata.issueTypes,
        payload.issueTypeMappings,
      );
      if ('error' in mappedRes) {
        return {
          ok: false,
          error: mappedRes.error,
          context,
        };
      }

      const hasAnySupportedType = Object.values(mappedRes.mappings).some(
        (m) => m.supported && m.issueTypeId,
      );
      if (!hasAnySupportedType) {
        return {
          ok: false,
          error: {
            code: 'INVALID_PROJECT_CONFIG',
            retryable: false,
            message:
              'At least one supported Jira issue type must be mapped for this project.',
          },
          context,
        };
      }

      // Resolve acceptance criteria custom field if requested or auto-detected
      let acFieldKey: string | undefined;
      let acFieldName: string | undefined;
      const allFields = metadata.issueTypeFields.flatMap((s) => s.supportedFields);
      if (payload.acceptanceCriteriaFieldKey === null) {
        acFieldKey = undefined;
      } else if (payload.acceptanceCriteriaFieldKey) {
        const matched = allFields.find(
          (f) => f.key === payload.acceptanceCriteriaFieldKey,
        );
        if (!matched) {
          return {
            ok: false,
            error: {
              code: 'INVALID_PROJECT_CONFIG',
              retryable: false,
              message: `Selected field "${payload.acceptanceCriteriaFieldKey}" is not supported on the selected project's issue types.`,
            },
            context,
          };
        }
        acFieldKey = matched.key;
        acFieldName = matched.name;
      } else {
        const autoCandidate = metadata.issueTypeFields.find(
          (s) => s.candidateAcceptanceCriteriaField,
        )?.candidateAcceptanceCriteriaField;
        if (autoCandidate) {
          acFieldKey = autoCandidate.key;
          acFieldName = autoCandidate.name;
        }
      }

      const existing = await projectRepo.getByPageId(page.id).catch(() => null);
      const now = new Date().toISOString();
      const labels = Array.isArray(payload.defaultLabels)
        ? Array.from(
            new Set(
              payload.defaultLabels
                .map((l) => l.trim().replace(/\s+/g, '-'))
                .filter((l) => l.length > 0 && l.length <= 50),
            ),
          ).slice(0, 10)
        : existing?.defaultLabels;

      const warnings = buildMetadataWarnings({
        permissions: metadata.permissions,
        mappings: mappedRes.mappings,
        issueTypeFields: metadata.issueTypeFields,
      });

      const association: StoredJiraProjectAssociation = {
        schemaVersion: '1.0',
        pageId: page.id,
        pageTitle: page.title,
        spaceId: page.space.id,
        ...(siteResult.site.cloudId ? { cloudId: siteResult.site.cloudId } : {}),
        siteUrl: siteResult.site.siteUrl,
        ...(siteResult.site.siteName
          ? { siteName: siteResult.site.siteName }
          : {}),
        projectId: metadata.project.id,
        projectKey: metadata.project.key,
        projectName: metadata.project.name,
        projectTypeKey: metadata.project.projectTypeKey,
        ...(metadata.project.style
          ? { projectStyle: metadata.project.style }
          : {}),
        ...(metadata.project.webUrl
          ? { projectWebUrl: metadata.project.webUrl }
          : {}),
        issueTypeMappings: mappedRes.mappings,
        availableIssueTypes: metadata.issueTypes,
        ...(acFieldKey ? { acceptanceCriteriaFieldKey: acFieldKey } : {}),
        ...(acFieldName ? { acceptanceCriteriaFieldName: acFieldName } : {}),
        ...(labels && labels.length > 0 ? { defaultLabels: labels } : {}),
        permissionsSnapshot: metadata.permissions,
        warnings,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        lastVerifiedAt: now,
      };

      try {
        await projectRepo.save(association);
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof JiraProjectStorageError
              ? error.toJiraError()
              : {
                  code: 'STORAGE_ERROR',
                  message: 'Failed to save Jira project association.',
                  retryable: true,
                },
          context,
        };
      }

      return {
        ok: true,
        association,
        metadata: {
          ...metadata,
          suggestedMappings: mappedRes.mappings,
          warnings,
        },
        context,
      };
    },

    async disconnectProject(page, context) {
      try {
        const disconnected = await projectRepo.deleteByPageId(page.id);
        return {
          ok: true,
          disconnected,
          context,
        };
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof JiraProjectStorageError
              ? error.toJiraError()
              : {
                  code: 'STORAGE_ERROR',
                  message: 'Failed to disconnect Jira project.',
                  retryable: true,
                },
          context,
        };
      }
    },
  };
}

export const jiraProjectService = createJiraProjectService();
export type { ConfluencePageError };
