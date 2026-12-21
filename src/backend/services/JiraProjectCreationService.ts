import { randomUUID } from 'node:crypto';
import {
  findTemplateByKey,
  isValidJiraProjectKey,
  JIRA_PROJECT_DESCRIPTION_MAX_LENGTH,
  JIRA_PROJECT_NAME_MAX_LENGTH,
  JIRA_PROJECT_NAME_MIN_LENGTH,
  normalizeJiraLabel,
} from '../../shared/jiraProjectTemplates';
import {
  jiraProjectCreationRepository,
  JiraProjectCreationStorageError,
  type JiraProjectCreationRepository,
} from '../repositories/JiraProjectCreationRepository';
import {
  buildDeterministicJiraProjectConfig,
  extractCompatibleConfigFromLegacyBlueprint,
} from '../../shared/jiraProjectConfigBuilder';
import {
  jiraProjectRepository,
  type JiraProjectRepository,
} from '../repositories/JiraProjectRepository';
import {
  buildJiraProjectWebUrl,
  jiraService,
  sanitizeHttpsUrl,
  type JiraService,
} from './jiraService';
import { loadProjectMetadataBundleWithClient } from './JiraProjectService';
import type {
  CheckJiraProjectKeyResult,
  ConfluencePageContext,
  ConfluencePageData,
  CreateJiraProjectRequest,
  CreateJiraProjectResult,
  ForgeResolverContext,
  GetJiraProjectCreationOptionsResult,
  GetJiraProjectCreationStateResult,
  JiraError,
  JiraGlobalPermissions,
  JiraProjectComponentSetupResult,
  JiraProjectConfigComponent,
  JiraProjectCreationFieldIssue,
  JiraProjectCreationValidationSnapshot,
  JiraProjectEditedConfig,
  RetryJiraProjectSetupResult,
  SaveJiraProjectDraftResult,
  SearchJiraProjectLeadsResult,
  StoredJiraProjectAssociation,
  StoredJiraProjectCreationRecord,
  ValidateJiraProjectCreationResult,
} from '../types/index';

export interface JiraProjectCreationServiceDependencies {
  jira?: JiraService;
  projectRepository?: JiraProjectRepository;
  creationRepository?: JiraProjectCreationRepository;
}

function computeConfigFingerprint(config: JiraProjectEditedConfig): string {
  const acceptedComponents = config.components
    .filter((c) => c.accepted)
    .map((c) => `${c.name.trim().toLowerCase()}:${c.description.trim()}`)
    .sort();
  const acceptedLabels = config.labels
    .filter((l) => l.accepted)
    .map((l) => normalizeJiraLabel(l.label))
    .filter(Boolean)
    .sort();
  return JSON.stringify({
    name: config.projectName.trim(),
    key: config.projectKey.trim().toUpperCase(),
    desc: config.description.trim(),
    url: config.projectUrl?.trim() ?? '',
    type: config.projectTypeKey,
    tpl: config.projectTemplateKey,
    style: config.projectStyle,
    assigneeType: config.assigneeType,
    lead: config.leadAccountId ?? '',
    cat: config.categoryId ?? '',
    components: acceptedComponents,
    labels: acceptedLabels,
  });
}

function normalizeEditedConfig(
  config: JiraProjectEditedConfig,
  now = new Date().toISOString(),
): JiraProjectEditedConfig {
  const template = findTemplateByKey(config.projectTemplateKey);
  const projectStyle = template?.style ?? config.projectStyle;
  const supportsClassic = template?.supportsClassicComponents ?? projectStyle === 'company-managed';

  const components: JiraProjectConfigComponent[] = config.components.map(
    (c, idx) => ({
      ...c,
      id: c.id.trim() || `CMP-${idx + 1}`,
      name: c.name.trim().slice(0, 80),
      description: c.description.trim().slice(0, 400),
      ...(supportsClassic
        ? { manualOnlyReason: undefined }
        : {
            manualOnlyReason:
              'Team-managed and simplified business Jira projects do not support classic components via REST API; track with labels or Compass components in Jira.',
          }),
    }),
  );

  const labels = config.labels.map((l, idx) => ({
    ...l,
    id: l.id.trim() || `LBL-${idx + 1}`,
    label: normalizeJiraLabel(l.label) || l.label.trim().slice(0, 50),
  }));

  return {
    projectName: config.projectName.trim().slice(0, JIRA_PROJECT_NAME_MAX_LENGTH),
    projectKey: config.projectKey.trim().toUpperCase(),
    description: config.description
      .trim()
      .slice(0, JIRA_PROJECT_DESCRIPTION_MAX_LENGTH),
    ...(config.projectUrl?.trim()
      ? { projectUrl: config.projectUrl.trim() }
      : {}),
    projectTypeKey: config.projectTypeKey,
    projectTemplateKey: config.projectTemplateKey.trim(),
    projectStyle,
    assigneeType: config.assigneeType,
    ...(config.leadAccountId?.trim()
      ? { leadAccountId: config.leadAccountId.trim() }
      : {}),
    ...(config.leadDisplayName?.trim()
      ? { leadDisplayName: config.leadDisplayName.trim() }
      : {}),
    categoryId: config.categoryId?.trim() || null,
    categoryName: config.categoryName?.trim() || null,
    components,
    labels,
    ...(config.sourcePrdReference
      ? { sourcePrdReference: config.sourcePrdReference }
      : {}),
    updatedAt: now,
  };
}

function buildStorageError(error: unknown, fallback: string): JiraError {
  if (error instanceof JiraProjectCreationStorageError) {
    return error.toJiraError();
  }
  return {
    code: 'STORAGE_ERROR',
    message: fallback,
    retryable: true,
  };
}

function makeEmptyRecord(
  page: ConfluencePageData,
  now: string,
): StoredJiraProjectCreationRecord {
  return {
    schemaVersion: '1.0',
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    lifecycleStatus: 'not_started',
    reviewStatus: 'not_reviewed',
    blueprintVersion: 0,
    blueprint: null,
    blueprintMetadata: null,
    editedConfig: null,
    validationSnapshot: null,
    creationAttempt: null,
    createdProject: null,
    componentResults: [],
    appliedLabels: [],
    manualPendingItems: [],
    lastError: null,
    history: [],
    updatedAt: now,
  };
}

export function createJiraProjectCreationService(
  deps: JiraProjectCreationServiceDependencies = {},
) {
  const jira = deps.jira ?? jiraService;
  const projectRepo = deps.projectRepository ?? jiraProjectRepository;
  const creationRepo = deps.creationRepository ?? jiraProjectCreationRepository;

  function buildPrdInput(page: ConfluencePageData) {
    return {
      pageId: page.id,
      pageTitle: page.title,
      webUrl: page.webUrl,
      spaceId: page.space.id,
      spaceKey: page.space.key,
      spaceName: page.space.name,
    };
  }

  async function evaluateValidation(params: {
    page: ConfluencePageData;
    config: JiraProjectEditedConfig;
    ignoreSelfAttemptKey?: string;
  }): Promise<{
    validation: JiraProjectCreationValidationSnapshot;
    globalPermissions: JiraGlobalPermissions | null;
    existingAssociation: StoredJiraProjectAssociation | null;
  }> {
    const fieldIssues: JiraProjectCreationFieldIssue[] = [];
    const manualOnlyItems: string[] = [];

    const name = params.config.projectName.trim();
    if (name.length < JIRA_PROJECT_NAME_MIN_LENGTH) {
      fieldIssues.push({
        field: 'projectName',
        severity: 'error',
        message: `Project name must be at least ${JIRA_PROJECT_NAME_MIN_LENGTH} characters.`,
      });
    } else if (name.length > JIRA_PROJECT_NAME_MAX_LENGTH) {
      fieldIssues.push({
        field: 'projectName',
        severity: 'error',
        message: `Project name must be ${JIRA_PROJECT_NAME_MAX_LENGTH} characters or fewer.`,
      });
    }

    const key = params.config.projectKey.trim().toUpperCase();
    const syntaxValid = isValidJiraProjectKey(key);
    if (!syntaxValid) {
      fieldIssues.push({
        field: 'projectKey',
        severity: 'error',
        message:
          'Project key must be 2–10 uppercase letters or digits and start with a letter (e.g., PRD, PAYGW).',
      });
    }

    if (params.config.description.trim().length < 10) {
      fieldIssues.push({
        field: 'description',
        severity: 'error',
        message:
          'Provide a concise project description (at least 10 characters) summarizing the PRD scope.',
      });
    }

    if (params.config.projectUrl?.trim() && !sanitizeHttpsUrl(params.config.projectUrl)) {
      fieldIssues.push({
        field: 'projectUrl',
        severity: 'error',
        message: 'Project URL must be a valid HTTP or HTTPS URL.',
      });
    }

    if (!params.config.leadAccountId?.trim()) {
      fieldIssues.push({
        field: 'leadAccountId',
        severity: 'error',
        message: 'Select an eligible Jira Project Lead account.',
      });
    }

    if (params.config.categoryId && !/^\d+$/.test(params.config.categoryId)) {
      fieldIssues.push({
        field: 'categoryId',
        severity: 'error',
        message: 'Selected Jira project category ID is invalid.',
      });
    }

    const template = findTemplateByKey(params.config.projectTemplateKey);
    if (!template) {
      fieldIssues.push({
        field: 'projectTemplateKey',
        severity: 'error',
        message: `Template "${params.config.projectTemplateKey}" is not in the supported template catalog.`,
      });
    } else if (template.projectTypeKey !== params.config.projectTypeKey) {
      fieldIssues.push({
        field: 'projectTemplateKey',
        severity: 'error',
        message: `Template "${template.name}" does not match project type "${params.config.projectTypeKey}".`,
      });
    }

    const [globalPermRes, projectTypesRes, keyCheckRes, existingAssoc] =
      await Promise.all([
        jira.getGlobalPermissions(),
        jira.getProjectTypes(),
        syntaxValid
          ? jira.checkProjectKeyAvailability(key)
          : Promise.resolve(null),
        projectRepo.getByPageId(params.page.id).catch(() => null),
      ]);

    const globalPermissions = !('error' in globalPermRes)
      ? globalPermRes.permissions
      : null;
    const hasAdminPermission = globalPermissions?.administer === true;

    if ('error' in globalPermRes) {
      fieldIssues.push({
        field: 'permissions',
        severity: 'error',
        message: `Unable to verify Jira global permissions: ${globalPermRes.error.message}`,
      });
    } else if (!hasAdminPermission) {
      fieldIssues.push({
        field: 'permissions',
        severity: 'error',
        message:
          'Your Jira account lacks the "Administer Jira" global permission required by POST /rest/api/3/project. Forge app scopes do not grant user-level Jira admin privileges. Ask a Jira Administrator to grant permission or create this project manually in Jira.',
      });
    }

    let templateSupported = Boolean(template);
    if ('error' in projectTypesRes) {
      fieldIssues.push({
        field: 'projectTypeKey',
        severity: 'warning',
        message: `Could not verify live project types on this Jira instance: ${projectTypesRes.error.message}`,
      });
    } else if (template) {
      const availableKeys = new Set(
        projectTypesRes.projectTypes.map((t) => t.key.toLowerCase()),
      );
      if (
        availableKeys.size > 0 &&
        !availableKeys.has(template.projectTypeKey.toLowerCase())
      ) {
        templateSupported = false;
        fieldIssues.push({
          field: 'projectTypeKey',
          severity: 'error',
          message: `Jira project type "${template.projectTypeKey}" is not available on this site.`,
        });
      }
    }

    let keyChecked = false;
    let keyAvailable: boolean | null = null;
    if (syntaxValid && keyCheckRes) {
      if (keyCheckRes.ok) {
        keyChecked = true;
        keyAvailable = keyCheckRes.result.available;
        if (
          keyAvailable === false &&
          (!params.ignoreSelfAttemptKey || params.ignoreSelfAttemptKey !== key)
        ) {
          fieldIssues.push({
            field: 'projectKey',
            severity: 'error',
            message:
              keyCheckRes.result.reason ??
              `Project key "${key}" is unavailable.`,
          });
        }
      } else {
        fieldIssues.push({
          field: 'projectKey',
          severity: 'warning',
          message: `Unable to verify project key availability live: ${keyCheckRes.error.message}`,
        });
      }
    }

    const acceptedComponents = params.config.components.filter(
      (c) => c.accepted && c.name.trim().length > 0,
    );
    if (template && !template.supportsClassicComponents && acceptedComponents.length > 0) {
      manualOnlyItems.push(
        `${acceptedComponents.length} suggested component(s) will not be auto-created because ${template.name} is a team-managed/simplified project (classic Jira components API is unsupported). Track them with labels or Compass components in Jira.`,
      );
    }

    const acceptedLabels = params.config.labels.filter(
      (l) => l.accepted && normalizeJiraLabel(l.label).length > 0,
    );
    if (acceptedLabels.length > 0) {
      manualOnlyItems.push(
        `Labels (${acceptedLabels.map((l) => normalizeJiraLabel(l.label)).join(', ')}) have no project-level Jira API and will be saved as Phase 8 defaultLabels applied when creating issues.`,
      );
    }

    manualOnlyItems.push(
      'Custom workflows, permission schemes, custom fields, and sprint boards are not automated; configure them in Jira after creation if required.',
    );

    const hasBlockingErrors = fieldIssues.some((i) => i.severity === 'error');
    const isValid = !hasBlockingErrors;

    return {
      validation: {
        isValid,
        canCreate: isValid && hasAdminPermission && templateSupported && keyAvailable !== false,
        hasAdminPermission,
        keyChecked,
        keyAvailable,
        templateSupported,
        existingAssociationDetected: Boolean(existingAssoc),
        fieldIssues,
        manualOnlyItems,
        validatedAt: new Date().toISOString(),
        configFingerprint: computeConfigFingerprint(params.config),
      },
      globalPermissions,
      existingAssociation: existingAssoc,
    };
  }

  async function finalizeCreatedProject(params: {
    page: ConfluencePageData;
    record: StoredJiraProjectCreationRecord;
    config: JiraProjectEditedConfig;
    createdId: string;
    createdKey: string;
    siteUrl: string;
    cloudId?: string;
    siteName?: string;
    retryMode?: boolean;
  }): Promise<{
    record: StoredJiraProjectCreationRecord;
    association: StoredJiraProjectAssociation | null;
    metadata: Awaited<ReturnType<typeof loadProjectMetadataBundleWithClient>> extends infer R
      ? R extends { ok: true; metadata: infer M }
        ? M | null
        : null
      : null;
  }> {
    const now = new Date().toISOString();
    const projectRes = await jira.getProject(params.createdKey, params.siteUrl);
    const verifiedProject = projectRes.ok ? projectRes.project : null;
    const projectTypeKey =
      verifiedProject?.projectTypeKey ?? params.config.projectTypeKey;
    const projectStyle =
      verifiedProject?.style ?? params.config.projectStyle;
    const webUrl =
      verifiedProject?.webUrl ??
      buildJiraProjectWebUrl(
        params.siteUrl,
        params.createdKey,
        projectTypeKey,
      );

    const updatedCreatedProject = {
      id: verifiedProject?.id ?? params.createdId,
      key: verifiedProject?.key ?? params.createdKey,
      name: verifiedProject?.name ?? params.config.projectName,
      ...(webUrl ? { webUrl } : {}),
      projectTypeKey,
      ...(projectStyle ? { projectStyle } : {}),
      createdAt: params.record.createdProject?.createdAt ?? now,
      verifiedAt: now,
    };

    const template = findTemplateByKey(params.config.projectTemplateKey);
    const isClassic =
      verifiedProject?.style === 'classic' ||
      (verifiedProject?.style === undefined &&
        (template?.supportsClassicComponents ?? false));

    // Apply accepted components (only on classic/company-managed projects)
    const acceptedComponents = params.config.components.filter(
      (c) => c.accepted && c.name.trim().length > 0,
    );
    const componentResults: JiraProjectComponentSetupResult[] = [];
    const manualPendingItems: string[] = [];

    if (acceptedComponents.length > 0) {
      if (!isClassic) {
        for (const comp of acceptedComponents) {
          componentResults.push({
            name: comp.name,
            ...(comp.description ? { description: comp.description } : {}),
            status: 'manual_required',
            reason:
              'Team-managed and simplified business Jira projects do not support classic components via REST API.',
          });
        }
        manualPendingItems.push(
          `Add ${acceptedComponents.length} module category/component label(s) or Compass components manually in Jira (${acceptedComponents.map((c) => c.name).join(', ')}).`,
        );
      } else {
        const existingCompsRes = await jira.getProjectComponents(
          updatedCreatedProject.key,
        );
        const existingByName = new Map<string, string>();
        if (existingCompsRes.ok) {
          for (const ec of existingCompsRes.components) {
            existingByName.set(ec.name.trim().toLowerCase(), ec.id);
          }
        }

        for (const comp of acceptedComponents) {
          const existingId = existingByName.get(comp.name.trim().toLowerCase());
          if (existingId) {
            componentResults.push({
              name: comp.name,
              ...(comp.description ? { description: comp.description } : {}),
              status: 'already_existed',
              componentId: existingId,
            });
            continue;
          }

          const createCompRes = await jira.createComponent({
            project: updatedCreatedProject.key,
            name: comp.name,
            description: comp.description,
            ...(params.config.leadAccountId
              ? { leadAccountId: params.config.leadAccountId }
              : {}),
            assigneeType: 'PROJECT_DEFAULT',
          });

          if ('error' in createCompRes) {
            componentResults.push({
              name: comp.name,
              ...(comp.description ? { description: comp.description } : {}),
              status: 'failed',
              error: createCompRes.error.message,
            });
          } else {
            componentResults.push({
              name: comp.name,
              ...(comp.description ? { description: comp.description } : {}),
              status: 'created',
              componentId: createCompRes.component.id,
            });
          }
        }
      }
    }

    const acceptedLabels = Array.from(
      new Set(
        params.config.labels
          .filter((l) => l.accepted)
          .map((l) => normalizeJiraLabel(l.label))
          .filter((l) => l.length > 0 && l.length <= 50),
      ),
    ).slice(0, 10);

    // Fetch live metadata and associate newly created project with the PRD using existing repository.
    const metaRes = await loadProjectMetadataBundleWithClient(
      jira,
      updatedCreatedProject.key,
      params.siteUrl,
    );

    let association: StoredJiraProjectAssociation | null = null;
    let associationFailedReason: string | null = null;
    if ('error' in metaRes) {
      associationFailedReason = metaRes.error.message;
    } else {
      const assocRecord: StoredJiraProjectAssociation = {
        schemaVersion: '1.0',
        pageId: params.page.id,
        pageTitle: params.page.title,
        spaceId: params.page.space.id,
        ...(params.cloudId ? { cloudId: params.cloudId } : {}),
        siteUrl: params.siteUrl,
        ...(params.siteName ? { siteName: params.siteName } : {}),
        projectId: metaRes.metadata.project.id,
        projectKey: metaRes.metadata.project.key,
        projectName: metaRes.metadata.project.name,
        projectTypeKey: metaRes.metadata.project.projectTypeKey,
        ...(metaRes.metadata.project.style
          ? { projectStyle: metaRes.metadata.project.style }
          : {}),
        ...(metaRes.metadata.project.webUrl
          ? { projectWebUrl: metaRes.metadata.project.webUrl }
          : webUrl
            ? { projectWebUrl: webUrl }
            : {}),
        issueTypeMappings: metaRes.metadata.suggestedMappings,
        availableIssueTypes: metaRes.metadata.issueTypes,
        ...(acceptedLabels.length > 0 ? { defaultLabels: acceptedLabels } : {}),
        permissionsSnapshot: metaRes.metadata.permissions,
        warnings: metaRes.metadata.warnings,
        createdAt: now,
        updatedAt: now,
        lastVerifiedAt: now,
      };
      try {
        await projectRepo.save(assocRecord);
        association = assocRecord;
      } catch (err) {
        associationFailedReason =
          err instanceof Error
            ? err.message
            : 'Failed to save Jira project association in Forge storage.';
      }
    }

    const failedComponents = componentResults.filter((c) => c.status === 'failed');
    if (failedComponents.length > 0) {
      manualPendingItems.push(
        `${failedComponents.length} component(s) failed to create: ${failedComponents.map((c) => c.name).join(', ')}. You can retry failed setup or create them in Jira Project Settings.`,
      );
    }
    if (associationFailedReason) {
      manualPendingItems.push(
        `Project was created in Jira, but connecting it to this PRD encountered an error: ${associationFailedReason}. Use "Retry Failed Setup" or connect it manually via Path A.`,
      );
    }

    const hasSetupFailures =
      failedComponents.length > 0 ||
      Boolean(associationFailedReason) ||
      'error' in projectRes;

    const finalRecord: StoredJiraProjectCreationRecord = {
      ...params.record,
      lifecycleStatus: hasSetupFailures ? 'partially_configured' : 'created',
      reviewStatus: 'approved_and_created',
      editedConfig: params.config,
      creationAttempt: params.record.creationAttempt
        ? {
            ...params.record.creationAttempt,
            retryRequiresVerification: false,
          }
        : null,
      createdProject: updatedCreatedProject,
      componentResults,
      appliedLabels: acceptedLabels,
      manualPendingItems,
      lastError: hasSetupFailures
        ? {
            code: 'JIRA_API_ERROR',
            retryable: true,
            message:
              associationFailedReason ??
              ('error' in projectRes
                ? `Project created (${updatedCreatedProject.key}) but verification call returned: ${projectRes.error.message}`
                : `${failedComponents.length} optional component(s) could not be created automatically.`),
          }
        : null,
      updatedAt: now,
    };

    await creationRepo.save(finalRecord);

    return {
      record: finalRecord,
      association,
      metadata: metaRes.ok ? metaRes.metadata : null,
    };
  }

  return {
    async getCreationState(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
      preloaded?: {
        record?: StoredJiraProjectCreationRecord | null;
      },
    ): Promise<GetJiraProjectCreationStateResult> {
      try {
        const record =
          preloaded && 'record' in preloaded
            ? (preloaded.record ?? null)
            : await creationRepo.getByPageId(page.id);

        let resolvedRecord = record;
        let reusedLegacyBlueprint = false;
        const prd = buildPrdInput(page);

        if (resolvedRecord) {
          let nextLifecycle = resolvedRecord.lifecycleStatus;
          // Normalize legacy pre-refactor AI blueprint statuses cleanly on read
          // without deleting stored data or calling any AI provider.
          if (nextLifecycle === 'blueprint_generating') {
            nextLifecycle =
              resolvedRecord.editedConfig || resolvedRecord.blueprint
                ? 'awaiting_review'
                : 'not_started';
          } else if (nextLifecycle === 'blueprint_ready') {
            nextLifecycle = 'awaiting_review';
          }

          let compatibleConfig = resolvedRecord.editedConfig;
          if (!compatibleConfig && resolvedRecord.blueprint) {
            compatibleConfig = extractCompatibleConfigFromLegacyBlueprint(
              resolvedRecord.blueprint,
              { prd },
            );
            if (compatibleConfig) {
              reusedLegacyBlueprint = true;
            }
          }

          if (
            nextLifecycle !== resolvedRecord.lifecycleStatus ||
            compatibleConfig !== resolvedRecord.editedConfig
          ) {
            resolvedRecord = {
              ...resolvedRecord,
              lifecycleStatus: nextLifecycle,
              editedConfig: compatibleConfig,
            };
          }
        }

        const initialConfig =
          resolvedRecord?.editedConfig ??
          buildDeterministicJiraProjectConfig({ prd }).config;

        return {
          ok: true,
          record: resolvedRecord,
          initialConfig,
          reusedLegacyBlueprint,
          context,
        };
      } catch (error) {
        return {
          ok: false,
          context,
          error: buildStorageError(
            error,
            'Unable to retrieve Jira project creation state.',
          ),
        };
      }
    },

    async getCreationOptions(
      _page: ConfluencePageData,
      context: ConfluencePageContext | null,
      resolverContext?: ForgeResolverContext,
    ): Promise<GetJiraProjectCreationOptionsResult> {
      const siteRes = await jira.discoverSite(resolverContext);
      if ('error' in siteRes) {
        return { ok: false, error: siteRes.error, context };
      }

      const [permsRes, typesRes, catsRes, myselfRes, projectsRes] = await Promise.all([
        jira.getGlobalPermissions(),
        jira.getProjectTypes(),
        jira.getProjectCategories(),
        jira.getCurrentUser(),
        jira.listProjects({ maxResults: 100 }).catch(() => null),
      ]);

      const warnings: string[] = [];
      const globalPermissions: JiraGlobalPermissions = !('error' in permsRes)
        ? permsRes.permissions
        : {
            administer: false,
            createProject: false,
            userPicker: false,
            checkedAt: new Date().toISOString(),
          };
      if ('error' in permsRes) {
        warnings.push(
          `Could not verify Jira global permissions: ${permsRes.error.message}`,
        );
      } else if (!globalPermissions.administer) {
        warnings.push(
          'Your account does not hold the "Administer Jira" global permission. You can configure and save a draft, but creating the project requires a Jira Administrator.',
        );
      }
      if ('error' in typesRes) {
        warnings.push(
          `Could not load live project types (${typesRes.error.message}); using standard Jira Cloud software/business templates.`,
        );
      }
      if ('error' in catsRes) {
        warnings.push(
          `Could not load existing project categories: ${catsRes.error.message}`,
        );
      }
      if ('error' in myselfRes) {
        warnings.push(
          `Could not resolve current Jira user (${myselfRes.error.message}); verify read:jira-user scope is granted.`,
        );
      }

      return {
        ok: true,
        options: {
          site: siteRes.site,
          globalPermissions,
          projectTypes: !('error' in typesRes) ? typesRes.projectTypes : [],
          categories: !('error' in catsRes) ? catsRes.categories : [],
          existingProjectKeys:
            projectsRes && projectsRes.ok
              ? projectsRes.projects.map((p) => p.key)
              : [],
          currentUser: !('error' in myselfRes) ? myselfRes.user : null,
          warnings,
          retrievedAt: new Date().toISOString(),
        },
        context,
      };
    },

    async searchProjectLeads(
      _page: ConfluencePageData,
      context: ConfluencePageContext | null,
      query: string,
    ): Promise<SearchJiraProjectLeadsResult> {
      const trimmed = query.trim();
      const usersRes = await jira.searchUsers({ query: trimmed, maxResults: 20 });
      if (!('error' in usersRes)) {
        return {
          ok: true,
          users: usersRes.users,
          restrictedToSelf: false,
          context,
        };
      }

      // Gracefully fall back to current user if user browsing is restricted.
      const myselfRes = await jira.getCurrentUser();
      if (!('error' in myselfRes)) {
        return {
          ok: true,
          users: [myselfRes.user],
          restrictedToSelf: true,
          note: `User search is unavailable (${usersRes.error.message}). Showing your own account as an eligible Project Lead.`,
          context,
        };
      }

      return {
        ok: false,
        error: usersRes.error,
        context,
      };
    },

    async checkProjectKey(
      _page: ConfluencePageData,
      context: ConfluencePageContext | null,
      key: string,
    ): Promise<CheckJiraProjectKeyResult> {
      const res = await jira.checkProjectKeyAvailability(key);
      if ('error' in res) {
        return { ok: false, error: res.error, context };
      }
      return { ok: true, result: res.result, context };
    },

    async saveDraftConfig(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
      config: JiraProjectEditedConfig,
    ): Promise<SaveJiraProjectDraftResult> {
      try {
        const existing = await creationRepo.getByPageId(page.id);
        if (
          existing &&
          (existing.lifecycleStatus === 'created' ||
            existing.lifecycleStatus === 'creating')
        ) {
          return {
            ok: false,
            context,
            error: {
              code:
                existing.lifecycleStatus === 'creating'
                  ? 'CREATION_IN_PROGRESS'
                  : 'ALREADY_CREATED',
              retryable: false,
              message:
                'Cannot edit project configuration after project creation has started or completed.',
            },
          };
        }

        const now = new Date().toISOString();
        const normalized = normalizeEditedConfig(config, now);
        const base = existing ?? makeEmptyRecord(page, now);
        const updated: StoredJiraProjectCreationRecord = {
          ...base,
          pageTitle: page.title,
          spaceId: page.space.id,
          lifecycleStatus: 'awaiting_review',
          reviewStatus: 'in_review',
          editedConfig: normalized,
          validationSnapshot: null,
          lastError: null,
          updatedAt: now,
        };
        await creationRepo.save(updated);
        return { ok: true, record: updated, context };
      } catch (error) {
        return {
          ok: false,
          context,
          error: buildStorageError(
            error,
            'Unable to save edited Jira project configuration.',
          ),
        };
      }
    },

    async validateCreation(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
      overrideConfig?: JiraProjectEditedConfig,
    ): Promise<ValidateJiraProjectCreationResult> {
      try {
        const existing = await creationRepo.getByPageId(page.id);
        if (
          existing &&
          (existing.lifecycleStatus === 'created' ||
            existing.lifecycleStatus === 'creating')
        ) {
          return {
            ok: false,
            context,
            error: {
              code:
                existing.lifecycleStatus === 'creating'
                  ? 'CREATION_IN_PROGRESS'
                  : 'ALREADY_CREATED',
              retryable: false,
              message:
                'Project creation has already started or completed for this PRD.',
            },
          };
        }

        const now = new Date().toISOString();
        const fallbackFromLegacy =
          !existing?.editedConfig && existing?.blueprint
            ? extractCompatibleConfigFromLegacyBlueprint(existing.blueprint, {
                prd: buildPrdInput(page),
                now,
              })
            : null;
        const sourceConfig =
          overrideConfig ??
          existing?.editedConfig ??
          fallbackFromLegacy ??
          buildDeterministicJiraProjectConfig({
            prd: buildPrdInput(page),
            now,
          }).config;
        const config = normalizeEditedConfig(sourceConfig, now);
        const { validation } = await evaluateValidation({
          page,
          config,
          ignoreSelfAttemptKey: existing?.creationAttempt?.retryRequiresVerification
            ? existing.creationAttempt.attemptedKey
            : undefined,
        });

        const base = existing ?? makeEmptyRecord(page, now);
        const updated: StoredJiraProjectCreationRecord = {
          ...base,
          pageTitle: page.title,
          spaceId: page.space.id,
          lifecycleStatus: validation.canCreate
            ? 'ready_to_create'
            : 'awaiting_review',
          reviewStatus: validation.canCreate ? 'ready_to_create' : 'in_review',
          editedConfig: config,
          validationSnapshot: validation,
          lastError: null,
          updatedAt: now,
        };
        await creationRepo.save(updated);

        return { ok: true, record: updated, validation, context };
      } catch (error) {
        return {
          ok: false,
          context,
          error: buildStorageError(
            error,
            'Unable to validate Jira project creation configuration.',
          ),
        };
      }
    },

    async createProject(
      page: ConfluencePageData,
      context: ConfluencePageContext,
      resolverContext: ForgeResolverContext | undefined,
      payload: CreateJiraProjectRequest,
    ): Promise<CreateJiraProjectResult> {
      if (!payload.confirmed) {
        return {
          ok: false,
          record: null,
          context,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message:
              'Explicit user confirmation is required before creating a Jira project.',
          },
        };
      }

      const lock = await creationRepo.acquireLock({
        pageId: page.id,
        action: 'create_project',
        actorAccountId: resolverContext?.accountId,
      });
      if (!lock) {
        const current = await creationRepo.getByPageId(page.id).catch(() => null);
        return {
          ok: false,
          record: current,
          context,
          error: {
            code: 'CREATION_IN_PROGRESS',
            retryable: false,
            message:
              'A Jira project creation request is already running for this PRD. Wait for it to finish before retrying.',
          },
        };
      }

      let record: StoredJiraProjectCreationRecord | null = null;
      try {
        const existingRecord = await creationRepo.getByPageId(page.id);
        const now = new Date().toISOString();
        record = existingRecord ?? makeEmptyRecord(page, now);

        if (
          record.createdProject &&
          (record.lifecycleStatus === 'created' ||
            record.lifecycleStatus === 'partially_configured')
        ) {
          return {
            ok: false,
            record,
            context,
            error: {
              code: 'ALREADY_CREATED',
              retryable: false,
              message: `Jira project "${record.createdProject.key}" has already been created for this PRD.`,
            },
          };
        }

        const existingAssoc = await projectRepo.getByPageId(page.id).catch(() => null);
        if (existingAssoc && !payload.replaceExistingAssociation) {
          return {
            ok: false,
            record,
            context,
            error: {
              code: 'ASSOCIATION_EXISTS',
              retryable: false,
              message: `This PRD is already connected to Jira project "${existingAssoc.projectKey}". Explicitly confirm replacement before creating a new project.`,
            },
          };
        }

        const siteRes = await jira.discoverSite(resolverContext);
        if ('error' in siteRes) {
          return { ok: false, record, context, error: siteRes.error };
        }

        const config = normalizeEditedConfig(payload.config, now);
        const priorAttempt = record.creationAttempt;

        // Pre-flight check for a lost-response project from our own previous attempt.
        const keyCheckExisting = await jira.getProject(
          config.projectKey,
          siteRes.site.siteUrl,
        );
        if (keyCheckExisting.ok) {
          const matchesPriorAttempt =
            Boolean(priorAttempt) &&
            priorAttempt!.attemptedKey.toUpperCase() ===
              config.projectKey.toUpperCase() &&
            (priorAttempt!.retryRequiresVerification ||
              record.lifecycleStatus === 'creating' ||
              record.lifecycleStatus === 'failed') &&
            keyCheckExisting.project.name.trim().toLowerCase() ===
              priorAttempt!.attemptedName.trim().toLowerCase();

          if (matchesPriorAttempt) {
            const finalized = await finalizeCreatedProject({
              page,
              record,
              config,
              createdId: keyCheckExisting.project.id,
              createdKey: keyCheckExisting.project.key,
              siteUrl: siteRes.site.siteUrl,
              cloudId: siteRes.site.cloudId,
              siteName: siteRes.site.siteName,
              retryMode: true,
            });
            return {
              ok: true,
              record: finalized.record,
              association: finalized.association,
              metadata: finalized.metadata,
              recoveredExisting: true,
              context,
            };
          }

          const collisionError: JiraError = {
            code: 'PROJECT_KEY_UNAVAILABLE',
            retryable: false,
            message: `Project key "${config.projectKey}" is already used by existing Jira project "${keyCheckExisting.project.name}". Choose a different project key.`,
          };
          const failedRecord: StoredJiraProjectCreationRecord = {
            ...record,
            lifecycleStatus: 'awaiting_review',
            editedConfig: config,
            validationSnapshot: null,
            lastError: collisionError,
            updatedAt: now,
          };
          await creationRepo.save(failedRecord);
          return { ok: false, record: failedRecord, context, error: collisionError };
        }

        // Re-validate everything live on the server before calling POST /rest/api/3/project.
        const { validation } = await evaluateValidation({
          page,
          config,
          ignoreSelfAttemptKey: priorAttempt?.retryRequiresVerification
            ? priorAttempt.attemptedKey
            : undefined,
        });

        if (!validation.canCreate) {
          const firstBlocking = validation.fieldIssues.find(
            (i) => i.severity === 'error',
          );
          const errorCode: JiraError['code'] = !validation.hasAdminPermission
            ? 'ADMIN_PERMISSION_REQUIRED'
            : validation.keyAvailable === false
              ? 'PROJECT_KEY_UNAVAILABLE'
              : !validation.templateSupported
                ? 'UNSUPPORTED_PROJECT_TEMPLATE'
                : 'INVALID_PROJECT_CONFIG';
          const err: JiraError = {
            code: errorCode,
            retryable: false,
            message:
              firstBlocking?.message ??
              'Project configuration failed pre-creation validation.',
          };
          const rejectedRecord: StoredJiraProjectCreationRecord = {
            ...record,
            lifecycleStatus: 'awaiting_review',
            editedConfig: config,
            validationSnapshot: validation,
            lastError: err,
            updatedAt: now,
          };
          await creationRepo.save(rejectedRecord);
          return { ok: false, record: rejectedRecord, context, error: err };
        }

        // Persist creation intent BEFORE issuing POST /rest/api/3/project.
        const attempt = {
          attemptId: randomUUID(),
          attemptedKey: config.projectKey,
          attemptedName: config.projectName,
          startedAt: now,
          retryRequiresVerification: true,
        };
        const creatingRecord: StoredJiraProjectCreationRecord = {
          ...record,
          lifecycleStatus: 'creating',
          editedConfig: config,
          validationSnapshot: validation,
          creationAttempt: attempt,
          lastError: null,
          updatedAt: now,
        };
        await creationRepo.save(creatingRecord);

        const createRes = await jira.createProject({
          key: config.projectKey,
          name: config.projectName,
          projectTypeKey: config.projectTypeKey,
          projectTemplateKey: config.projectTemplateKey,
          description: config.description,
          leadAccountId: config.leadAccountId!,
          assigneeType: config.assigneeType,
          ...(config.projectUrl ? { url: config.projectUrl } : {}),
          ...(config.categoryId && /^\d+$/.test(config.categoryId)
            ? { categoryId: Number(config.categoryId) }
            : {}),
        });

        if ('error' in createRes) {
          const isAmbiguousTransportFailure =
            createRes.error.code === 'NETWORK_ERROR' ||
            createRes.error.code === 'INVALID_RESPONSE';
          const failedRecord: StoredJiraProjectCreationRecord = {
            ...creatingRecord,
            lifecycleStatus: 'failed',
            creationAttempt: {
              ...attempt,
              retryRequiresVerification: isAmbiguousTransportFailure,
            },
            lastError: createRes.error,
            updatedAt: new Date().toISOString(),
          };
          await creationRepo.save(failedRecord);
          return {
            ok: false,
            record: failedRecord,
            context,
            error: createRes.error,
          };
        }

        // Immediately record createdProject ID & key before optional component or metadata calls.
        const createdAt = new Date().toISOString();
        const persistedCreated: StoredJiraProjectCreationRecord = {
          ...creatingRecord,
          createdProject: {
            id: createRes.id,
            key: createRes.key,
            name: config.projectName,
            webUrl: buildJiraProjectWebUrl(
              siteRes.site.siteUrl,
              createRes.key,
              config.projectTypeKey,
            ),
            projectTypeKey: config.projectTypeKey,
            projectStyle: config.projectStyle,
            createdAt,
          },
          creationAttempt: {
            ...attempt,
            retryRequiresVerification: false,
          },
          updatedAt: createdAt,
        };
        await creationRepo.save(persistedCreated);

        const finalized = await finalizeCreatedProject({
          page,
          record: persistedCreated,
          config,
          createdId: createRes.id,
          createdKey: createRes.key,
          siteUrl: siteRes.site.siteUrl,
          cloudId: siteRes.site.cloudId,
          siteName: siteRes.site.siteName,
        });

        return {
          ok: true,
          record: finalized.record,
          association: finalized.association,
          metadata: finalized.metadata,
          recoveredExisting: false,
          context,
        };
      } catch (error) {
        const err = buildStorageError(
          error,
          'Unexpected error while creating Jira project.',
        );
        return { ok: false, record, context, error: err };
      } finally {
        await creationRepo.releaseLock(page.id, lock.lockId);
      }
    },

    async retryFailedSetup(
      page: ConfluencePageData,
      context: ConfluencePageContext,
      resolverContext?: ForgeResolverContext,
    ): Promise<RetryJiraProjectSetupResult> {
      const lock = await creationRepo.acquireLock({
        pageId: page.id,
        action: 'retry_setup',
        actorAccountId: resolverContext?.accountId,
      });
      if (!lock) {
        const current = await creationRepo.getByPageId(page.id).catch(() => null);
        return {
          ok: false,
          record: current,
          context,
          error: {
            code: 'CREATION_IN_PROGRESS',
            retryable: false,
            message: 'Another Jira setup operation is already running for this PRD.',
          },
        };
      }

      try {
        const record = await creationRepo.getByPageId(page.id);
        if (!record?.createdProject || !record.editedConfig) {
          return {
            ok: false,
            record,
            context,
            error: {
              code: 'NOT_FOUND',
              retryable: false,
              message:
                'No previously created Jira project found to retry optional setup.',
            },
          };
        }

        const siteRes = await jira.discoverSite(resolverContext);
        if ('error' in siteRes) {
          return { ok: false, record, context, error: siteRes.error };
        }

        const finalized = await finalizeCreatedProject({
          page,
          record,
          config: record.editedConfig,
          createdId: record.createdProject.id,
          createdKey: record.createdProject.key,
          siteUrl: siteRes.site.siteUrl,
          cloudId: siteRes.site.cloudId,
          siteName: siteRes.site.siteName,
          retryMode: true,
        });

        return {
          ok: true,
          record: finalized.record,
          association: finalized.association,
          metadata: finalized.metadata,
          context,
        };
      } catch (error) {
        return {
          ok: false,
          record: null,
          context,
          error: buildStorageError(
            error,
            'Unable to retry Jira project configuration setup.',
          ),
        };
      } finally {
        await creationRepo.releaseLock(page.id, lock.lockId);
      }
    },
  };
}

export const jiraProjectCreationService = createJiraProjectCreationService();
