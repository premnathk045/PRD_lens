import api, { route, type Route } from '@forge/api';
import type {
  ForgeResolverContext,
  JiraError,
  JiraErrorCode,
  JiraFieldAllowedValue,
  JiraFieldMetadata,
  JiraGlobalPermissions,
  JiraIssueLinkTypeInfo,
  JiraIssueTypeFieldSummary,
  JiraIssueTypeInfo,
  JiraPriorityInfo,
  JiraProjectAssigneeType,
  JiraProjectCategoryInfo,
  JiraProjectKeyCheckResult,
  JiraProjectPermissions,
  JiraProjectSummary,
  JiraProjectTypeInfo,
  JiraSiteInfo,
  JiraUserSummary,
} from '../types/index';
import { isValidJiraProjectKey } from '../../shared/jiraProjectTemplates';

export interface JiraRequestResult {
  ok: boolean;
  status: number;
  statusText: string;
  json: () => Promise<unknown>;
  text?: () => Promise<string>;
}

export interface JiraRequestInit {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: string;
}

export interface JiraApiClient {
  requestAsUser(
    path: Route,
    init?: JiraRequestInit,
  ): Promise<JiraRequestResult>;
}

export const defaultJiraApiClient: JiraApiClient = {
  async requestAsUser(
    path: Route,
    init?: JiraRequestInit,
  ): Promise<JiraRequestResult> {
    const response = await api.asUser().requestJira(path, {
      ...(init?.method ? { method: init.method } : {}),
      ...(init?.body !== undefined ? { body: init.body } : {}),
      headers: {
        Accept: 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    return response;
  },
};

export interface JiraLiveIssueDetails {
  id: string;
  key: string;
  summary: string;
  issueTypeName?: string;
  status?: string;
  statusCategory?: string;
  assigneeDisplayName?: string;
  priorityName?: string;
  updatedAt?: string;
  description?: unknown;
  labels?: string[];
  webUrl?: string;
}

export interface JiraComponentInfo {
  id: string;
  name: string;
  description?: string;
}

export interface CreateJiraProjectPayload {
  key: string;
  name: string;
  projectTypeKey: string;
  projectTemplateKey: string;
  description: string;
  leadAccountId: string;
  assigneeType: JiraProjectAssigneeType;
  url?: string;
  categoryId?: number;
}

export interface CreateJiraComponentPayload {
  project: string;
  name: string;
  description?: string;
  leadAccountId?: string;
  assigneeType?: 'PROJECT_DEFAULT' | 'COMPONENT_LEAD' | 'PROJECT_LEAD' | 'UNASSIGNED';
}

export interface JiraService {
  getModuleStatus(): { configured: boolean; apiTarget: string };
  discoverSite(resolverContext?: ForgeResolverContext): Promise<
    | { ok: true; site: JiraSiteInfo; accessibleSites: JiraSiteInfo[] }
    | { ok: false; error: JiraError }
  >;
  listProjects(params?: {
    query?: string;
    maxResults?: number;
    siteUrl?: string;
  }): Promise<
    | { ok: true; projects: JiraProjectSummary[]; total: number }
    | { ok: false; error: JiraError }
  >;
  getProject(
    projectIdOrKey: string,
    siteUrl?: string,
  ): Promise<
    | {
        ok: true;
        project: JiraProjectSummary;
        fallbackIssueTypes: JiraIssueTypeInfo[];
      }
    | { ok: false; error: JiraError }
  >;
  getProjectIssueTypes(
    projectIdOrKey: string,
  ): Promise<
    | { ok: true; issueTypes: JiraIssueTypeInfo[] }
    | { ok: false; error: JiraError }
  >;
  getIssueTypeFields(
    projectIdOrKey: string,
    issueTypeId: string,
    issueTypeMeta?: JiraIssueTypeInfo,
  ): Promise<
    | { ok: true; fieldSummary: JiraIssueTypeFieldSummary }
    | { ok: false; error: JiraError }
  >;
  getProjectPermissions(
    projectIdOrKey: string,
  ): Promise<
    | { ok: true; permissions: JiraProjectPermissions }
    | { ok: false; error: JiraError }
  >;
  getPriorities(): Promise<
    | { ok: true; priorities: JiraPriorityInfo[] }
    | { ok: false; error: JiraError }
  >;
  getIssueLinkTypes(): Promise<
    | { ok: true; linkTypes: JiraIssueLinkTypeInfo[] }
    | { ok: false; error: JiraError }
  >;
  createIssue(
    fields: Record<string, unknown>,
  ): Promise<
    | { ok: true; id: string; key: string; self?: string }
    | { ok: false; error: JiraError }
  >;
  createIssueLink(params: {
    typeName: string;
    inwardIssueKey: string;
    outwardIssueKey: string;
  }): Promise<{ ok: true } | { ok: false; error: JiraError }>;
  getIssue(
    issueIdOrKey: string,
    siteUrl?: string,
  ): Promise<
    | { ok: true; issue: JiraLiveIssueDetails }
    | { ok: false; error: JiraError }
  >;
  updateIssue(
    issueIdOrKey: string,
    fields: Record<string, unknown>,
  ): Promise<{ ok: true } | { ok: false; error: JiraError }>;
  searchIssuesByJql(params: {
    jql: string;
    fields?: string[];
    maxResults?: number;
    siteUrl?: string;
  }): Promise<
    | { ok: true; issues: JiraLiveIssueDetails[] }
    | { ok: false; error: JiraError }
  >;
  getGlobalPermissions(): Promise<
    | { ok: true; permissions: JiraGlobalPermissions }
    | { ok: false; error: JiraError }
  >;
  getProjectTypes(): Promise<
    | { ok: true; projectTypes: JiraProjectTypeInfo[] }
    | { ok: false; error: JiraError }
  >;
  getProjectCategories(): Promise<
    | { ok: true; categories: JiraProjectCategoryInfo[] }
    | { ok: false; error: JiraError }
  >;
  checkProjectKeyAvailability(
    rawKey: string,
  ): Promise<
    | { ok: true; result: JiraProjectKeyCheckResult }
    | { ok: false; error: JiraError }
  >;
  getCurrentUser(): Promise<
    | { ok: true; user: JiraUserSummary }
    | { ok: false; error: JiraError }
  >;
  searchUsers(params: {
    query: string;
    maxResults?: number;
  }): Promise<
    | { ok: true; users: JiraUserSummary[] }
    | { ok: false; error: JiraError }
  >;
  createProject(
    payload: CreateJiraProjectPayload,
  ): Promise<
    | { ok: true; id: string; key: string; self?: string }
    | { ok: false; error: JiraError }
  >;
  getProjectComponents(
    projectIdOrKey: string,
  ): Promise<
    | { ok: true; components: JiraComponentInfo[] }
    | { ok: false; error: JiraError }
  >;
  createComponent(
    payload: CreateJiraComponentPayload,
  ): Promise<
    | { ok: true; component: JiraComponentInfo }
    | { ok: false; error: JiraError }
  >;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asStringId(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

export function isSafeJiraIdentifier(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= 100 &&
    !/[/?#\\]|\.\./.test(trimmed) &&
    /^[a-zA-Z0-9._-]+$/.test(trimmed)
  );
}

export function sanitizeHttpsUrl(candidate: string | undefined): string | undefined {
  const raw = asNonEmptyString(candidate);
  if (!raw) {
    return undefined;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return undefined;
  }
}

export function extractSiteNameFromUrl(siteUrl: string | undefined): string | undefined {
  const safe = sanitizeHttpsUrl(siteUrl);
  if (!safe) {
    return undefined;
  }
  try {
    return new URL(safe).hostname;
  } catch {
    return undefined;
  }
}

async function readErrorBodySummary(response: JiraRequestResult): Promise<string> {
  try {
    const json = await response.json();
    if (isRecord(json)) {
      const errorMessages = Array.isArray(json.errorMessages)
        ? json.errorMessages.filter((m): m is string => typeof m === 'string')
        : [];
      const message = asNonEmptyString(json.message);
      const errorsObj = isRecord(json.errors)
        ? Object.entries(json.errors)
            .map(([k, v]) => `${k}: ${String(v)}`)
            .join('; ')
        : '';
      const combined = [message, ...errorMessages, errorsObj]
        .filter(Boolean)
        .join(' — ');
      if (combined) {
        return combined.slice(0, 350);
      }
    }
  } catch {
    // Fall back to text if available
  }
  if (typeof response.text === 'function') {
    try {
      const txt = (await response.text()).trim();
      if (txt) {
        return txt.slice(0, 350);
      }
    } catch {
      // Ignore
    }
  }
  return '';
}

export async function mapJiraHttpFailure(
  response: JiraRequestResult,
  operationLabel: string,
): Promise<JiraError> {
  const detail = await readErrorBodySummary(response);
  const lower = detail.toLowerCase();

  if (
    response.status === 403 &&
    (lower.includes('not installed') || lower.includes('app is not installed'))
  ) {
    return {
      code: 'JIRA_NOT_INSTALLED',
      httpStatus: 403,
      retryable: false,
      message:
        'PRD Lenses is not installed or authorized on Jira for this Atlassian Cloud site.',
      guidance:
        'Run "forge deploy" and install/upgrade the app for Jira on this site (for example: "forge install --product jira" and "forge install --upgrade --product confluence").',
    };
  }

  if (
    (response.status === 401 || response.status === 403) &&
    (lower.includes('scope') || lower.includes('unauthorized_client'))
  ) {
    return {
      code: 'MISSING_JIRA_SCOPES',
      httpStatus: response.status,
      retryable: false,
      message: `Jira rejected the request during ${operationLabel} because required Forge Jira scopes are not yet granted.`,
      guidance:
        'Deploy the updated manifest and upgrade your Confluence and Jira site installations so read:jira-work, write:jira-work, read:jira-user, manage:jira-project, and manage:jira-configuration permissions are approved.',
    };
  }

  if (response.status === 401 || response.status === 403) {
    return {
      code: 'PERMISSION_DENIED',
      httpStatus: response.status,
      retryable: false,
      message: detail
        ? `You do not have Jira permission for ${operationLabel}: ${detail}`
        : `You do not have Jira permission for ${operationLabel}. Verify your Jira project access and permissions.`,
      guidance:
        'Confirm you can access the Jira site and project directly in Jira Cloud, and that the app has been granted Jira scopes on this site.',
    };
  }

  if (response.status === 404) {
    return {
      code: 'PROJECT_NOT_FOUND',
      httpStatus: 404,
      retryable: false,
      message: detail
        ? `Jira resource not found during ${operationLabel}: ${detail}`
        : `The requested Jira resource was not found during ${operationLabel}.`,
    };
  }

  if (response.status === 429) {
    return {
      code: 'JIRA_RATE_LIMIT',
      httpStatus: 429,
      retryable: true,
      message:
        'Jira Cloud rate limit reached. Wait a moment and retry the operation.',
    };
  }

  const code: JiraErrorCode = 'JIRA_API_ERROR';
  const retryable = response.status >= 500 || response.status === 408;
  return {
    code,
    httpStatus: response.status,
    retryable,
    message: detail
      ? `Jira API returned HTTP ${response.status} during ${operationLabel}: ${detail}`
      : `Jira API returned HTTP ${response.status} (${response.statusText || 'error'}) during ${operationLabel}.`,
  };
}

function parseIssueType(raw: unknown): JiraIssueTypeInfo | null {
  if (!isRecord(raw)) {
    return null;
  }
  const id = asStringId(raw.id);
  const name = asNonEmptyString(raw.name);
  if (!id || !name) {
    return null;
  }
  const description = asNonEmptyString(raw.description);
  const iconUrl = sanitizeHttpsUrl(asNonEmptyString(raw.iconUrl));
  const hierarchyLevel =
    typeof raw.hierarchyLevel === 'number' && Number.isFinite(raw.hierarchyLevel)
      ? raw.hierarchyLevel
      : undefined;
  return {
    id,
    name,
    subtask: Boolean(raw.subtask),
    ...(description ? { description } : {}),
    ...(hierarchyLevel !== undefined ? { hierarchyLevel } : {}),
    ...(iconUrl ? { iconUrl } : {}),
  };
}

export function buildJiraProjectWebUrl(
  siteUrl: string | undefined,
  projectKey: string,
  projectTypeKey: string,
): string | undefined {
  const base = sanitizeHttpsUrl(siteUrl);
  if (!base) {
    return undefined;
  }
  const section =
    projectTypeKey === 'software'
      ? '/jira/software/projects/'
      : '/jira/core/projects/';
  return `${base}${section}${encodeURIComponent(projectKey)}/summary`;
}

function parseProjectSummary(
  raw: unknown,
  siteUrl?: string,
): JiraProjectSummary | null {
  if (!isRecord(raw)) {
    return null;
  }
  const id = asStringId(raw.id);
  const key = asNonEmptyString(raw.key);
  const name = asNonEmptyString(raw.name);
  if (!id || !key || !name) {
    return null;
  }
  const projectTypeKey =
    asNonEmptyString(raw.projectTypeKey) ?? 'software';
  const style = asNonEmptyString(raw.style);
  const avatarUrls = isRecord(raw.avatarUrls) ? raw.avatarUrls : undefined;
  const avatarUrl = sanitizeHttpsUrl(
    asNonEmptyString(avatarUrls?.['48x48']) ??
      asNonEmptyString(avatarUrls?.['24x24']),
  );
  const webUrl = buildJiraProjectWebUrl(siteUrl, key, projectTypeKey);

  return {
    id,
    key,
    name,
    projectTypeKey,
    ...(style ? { style } : {}),
    ...(typeof raw.simplified === 'boolean' ? { simplified: raw.simplified } : {}),
    ...(typeof raw.isPrivate === 'boolean' ? { isPrivate: raw.isPrivate } : {}),
    ...(typeof raw.deleted === 'boolean' ? { deleted: raw.deleted } : {}),
    ...(typeof raw.archived === 'boolean' ? { archived: raw.archived } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
    ...(webUrl ? { webUrl } : {}),
  };
}

function parseAllowedValues(raw: unknown): JiraFieldAllowedValue[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) {
    return undefined;
  }
  const parsed: JiraFieldAllowedValue[] = [];
  for (const item of raw.slice(0, 30)) {
    if (!isRecord(item)) continue;
    const id = asStringId(item.id);
    const name = asNonEmptyString(item.name);
    const value = asNonEmptyString(item.value);
    if (id || name || value) {
      parsed.push({
        ...(id ? { id } : {}),
        ...(name ? { name } : {}),
        ...(value ? { value } : {}),
      });
    }
  }
  return parsed.length > 0 ? parsed : undefined;
}

const STANDARD_SUPPORTED_FIELDS = new Set([
  'project',
  'issuetype',
  'summary',
  'description',
  'priority',
  'labels',
  'parent',
]);

function isCandidateAcceptanceCriteriaField(field: JiraFieldMetadata): boolean {
  if (!field.isCustomField) {
    return false;
  }
  const lowerName = field.name.toLowerCase();
  const isTextSchema =
    field.schemaType === 'string' ||
    field.schemaType === 'doc' ||
    (field.schemaCustom?.includes('textarea') ?? false) ||
    (field.schemaCustom?.includes('textfield') ?? false);
  return (
    isTextSchema &&
    (lowerName.includes('acceptance criteria') ||
      lowerName.includes('acceptance_criteria') ||
      lowerName === 'acceptance')
  );
}

function parseFieldMetadata(rawKey: string, raw: unknown): JiraFieldMetadata | null {
  if (!isRecord(raw)) {
    return null;
  }
  const key = asNonEmptyString(raw.fieldId) ?? asNonEmptyString(raw.key) ?? rawKey;
  const name = asNonEmptyString(raw.name) ?? key;
  const schema = isRecord(raw.schema) ? raw.schema : undefined;
  const schemaType = asNonEmptyString(schema?.type);
  const schemaCustom = asNonEmptyString(schema?.custom);
  const allowedValues = parseAllowedValues(raw.allowedValues);

  return {
    key,
    name,
    required: Boolean(raw.required),
    ...(schemaType ? { schemaType } : {}),
    ...(schemaCustom ? { schemaCustom } : {}),
    isCustomField: key.startsWith('customfield_') || Boolean(schemaCustom),
    ...(typeof raw.hasDefaultValue === 'boolean'
      ? { hasDefaultValue: raw.hasDefaultValue }
      : {}),
    ...(allowedValues ? { allowedValues } : {}),
  };
}

export function createJiraService(
  apiClient: JiraApiClient = defaultJiraApiClient,
): JiraService {
  return {
    getModuleStatus() {
      return {
        configured: true,
        apiTarget: 'Jira Cloud Platform REST API v3',
      };
    },

    async discoverSite(resolverContext?: ForgeResolverContext) {
      const contextSiteUrl = sanitizeHttpsUrl(resolverContext?.siteUrl);
      const cloudId = asNonEmptyString(resolverContext?.cloudId);

      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(route`/rest/api/3/serverInfo`);
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message:
              'Unable to reach Jira Cloud REST API v3 to discover accessible Jira sites.',
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, 'Jira site discovery'),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Received an unreadable JSON response from Jira serverInfo.',
          },
        };
      }

      if (!isRecord(payload)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unexpected Jira serverInfo response format.',
          },
        };
      }

      const baseUrl =
        sanitizeHttpsUrl(asNonEmptyString(payload.baseUrl)) ?? contextSiteUrl;
      if (!baseUrl) {
        return {
          ok: false,
          error: {
            code: 'NO_JIRA_SITE',
            retryable: false,
            message: 'No accessible Jira Cloud site URL was returned for your account.',
          },
        };
      }

      const site: JiraSiteInfo = {
        ...(cloudId ? { cloudId } : {}),
        siteUrl: baseUrl,
        siteName:
          asNonEmptyString(payload.serverTitle) ??
          extractSiteNameFromUrl(baseUrl),
        ...(asNonEmptyString(payload.serverTitle)
          ? { serverTitle: asNonEmptyString(payload.serverTitle) }
          : {}),
        ...(asNonEmptyString(payload.deploymentType)
          ? { deploymentType: asNonEmptyString(payload.deploymentType) }
          : {}),
        ...(asNonEmptyString(payload.version)
          ? { version: asNonEmptyString(payload.version) }
          : {}),
      };

      return {
        ok: true,
        site,
        accessibleSites: [site],
      };
    },

    async listProjects(params?: {
      query?: string;
      maxResults?: number;
      siteUrl?: string;
    }) {
      const maxResults = Math.min(
        Math.max(1, Math.floor(params?.maxResults ?? 50)),
        100,
      );
      const query = asNonEmptyString(params?.query);

      let response: JiraRequestResult;
      try {
        const requestRoute = query
          ? route`/rest/api/3/project/search?maxResults=${maxResults}&query=${query}&orderBy=name`
          : route`/rest/api/3/project/search?maxResults=${maxResults}&orderBy=name`;
        response = await apiClient.requestAsUser(requestRoute);
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: 'Network error while browsing accessible Jira projects.',
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, 'project discovery'),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Received unreadable JSON from Jira project search.',
          },
        };
      }

      const rawValues = isRecord(payload) && Array.isArray(payload.values)
        ? payload.values
        : Array.isArray(payload)
          ? payload
          : null;

      if (!rawValues) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unexpected Jira project search response structure.',
          },
        };
      }

      const projects = rawValues
        .map((item) => parseProjectSummary(item, params?.siteUrl))
        .filter((item): item is JiraProjectSummary => Boolean(item));

      const total =
        isRecord(payload) && typeof payload.total === 'number'
          ? payload.total
          : projects.length;

      return {
        ok: true,
        projects,
        total,
      };
    },

    async getProject(projectIdOrKey: string, siteUrl?: string) {
      const target = projectIdOrKey.trim();
      if (!isSafeJiraIdentifier(target)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message: 'Invalid Jira project key or ID.',
          },
        };
      }

      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(
          route`/rest/api/3/project/${target}`,
        );
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: `Network error while retrieving Jira project ${target}.`,
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, `project ${target} lookup`),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Received unreadable JSON for Jira project details.',
          },
        };
      }

      const project = parseProjectSummary(payload, siteUrl);
      if (!project) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Jira project response is missing required project fields.',
          },
        };
      }

      const fallbackIssueTypes =
        isRecord(payload) && Array.isArray(payload.issueTypes)
          ? payload.issueTypes
              .map(parseIssueType)
              .filter((t): t is JiraIssueTypeInfo => Boolean(t))
          : [];

      return {
        ok: true,
        project,
        fallbackIssueTypes,
      };
    },

    async getProjectIssueTypes(projectIdOrKey: string) {
      const target = projectIdOrKey.trim();
      if (!isSafeJiraIdentifier(target)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message: 'Invalid Jira project key or ID.',
          },
        };
      }

      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(
          route`/rest/api/3/issue/createmeta/${target}/issuetypes?maxResults=100`,
        );
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: `Network error while fetching issue types for project ${target}.`,
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(
            response,
            `issue type discovery for ${target}`,
          ),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unreadable JSON response from Jira issue types endpoint.',
          },
        };
      }

      const rawIssueTypes =
        isRecord(payload) && Array.isArray(payload.issueTypes)
          ? payload.issueTypes
          : isRecord(payload) && Array.isArray(payload.values)
            ? payload.values
            : Array.isArray(payload)
              ? payload
              : null;

      if (!rawIssueTypes) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unexpected Jira issue types response structure.',
          },
        };
      }

      const issueTypes = rawIssueTypes
        .map(parseIssueType)
        .filter((item): item is JiraIssueTypeInfo => Boolean(item));

      return {
        ok: true,
        issueTypes,
      };
    },

    async getIssueTypeFields(
      projectIdOrKey: string,
      issueTypeId: string,
      issueTypeMeta?: JiraIssueTypeInfo,
    ) {
      const projectTarget = projectIdOrKey.trim();
      const issueTypeTarget = issueTypeId.trim();
      if (
        !isSafeJiraIdentifier(projectTarget) ||
        !isSafeJiraIdentifier(issueTypeTarget)
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message: 'Invalid Jira project or issue type identifier.',
          },
        };
      }

      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(
          route`/rest/api/3/issue/createmeta/${projectTarget}/issuetypes/${issueTypeTarget}?maxResults=100`,
        );
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: `Network error while loading fields for issue type ${issueTypeTarget}.`,
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(
            response,
            `field discovery for issue type ${issueTypeTarget}`,
          ),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unreadable JSON response from Jira field metadata endpoint.',
          },
        };
      }

      const parsedFields: JiraFieldMetadata[] = [];
      if (isRecord(payload) && Array.isArray(payload.fields)) {
        for (const rawField of payload.fields) {
          const parsed = parseFieldMetadata('', rawField);
          if (parsed) parsedFields.push(parsed);
        }
      } else if (isRecord(payload) && Array.isArray(payload.values)) {
        for (const rawField of payload.values) {
          const parsed = parseFieldMetadata('', rawField);
          if (parsed) parsedFields.push(parsed);
        }
      } else if (isRecord(payload) && isRecord(payload.fields)) {
        for (const [key, val] of Object.entries(payload.fields)) {
          const parsed = parseFieldMetadata(key, val);
          if (parsed) parsedFields.push(parsed);
        }
      } else {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unexpected Jira field metadata response format.',
          },
        };
      }

      const requiredFields = parsedFields.filter((f) => f.required);
      const unsupportedRequiredFields = requiredFields.filter(
        (f) => !STANDARD_SUPPORTED_FIELDS.has(f.key) && !f.hasDefaultValue,
      );
      const candidateAcceptanceCriteriaField = parsedFields.find(
        isCandidateAcceptanceCriteriaField,
      );

      return {
        ok: true,
        fieldSummary: {
          issueTypeId: issueTypeTarget,
          issueTypeName: issueTypeMeta?.name ?? issueTypeTarget,
          subtask: issueTypeMeta?.subtask ?? false,
          ...(issueTypeMeta?.hierarchyLevel !== undefined
            ? { hierarchyLevel: issueTypeMeta.hierarchyLevel }
            : {}),
          requiredFields,
          supportedFields: parsedFields,
          unsupportedRequiredFields,
          ...(candidateAcceptanceCriteriaField
            ? { candidateAcceptanceCriteriaField }
            : {}),
        },
      };
    },

    async getProjectPermissions(projectIdOrKey: string) {
      const target = projectIdOrKey.trim();
      if (!isSafeJiraIdentifier(target)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message: 'Invalid Jira project key or ID.',
          },
        };
      }

      const permissionsQuery =
        'BROWSE_PROJECTS,CREATE_ISSUES,EDIT_ISSUES,LINK_ISSUES';
      const isNumericId = /^\d+$/.test(target);

      let response: JiraRequestResult;
      try {
        const reqRoute = isNumericId
          ? route`/rest/api/3/mypermissions?projectId=${target}&permissions=${permissionsQuery}`
          : route`/rest/api/3/mypermissions?projectKey=${target}&permissions=${permissionsQuery}`;
        response = await apiClient.requestAsUser(reqRoute);
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: `Network error while checking Jira permissions for ${target}.`,
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(
            response,
            `permission check for ${target}`,
          ),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unreadable JSON response from Jira mypermissions.',
          },
        };
      }

      const permsMap =
        isRecord(payload) && isRecord(payload.permissions)
          ? payload.permissions
          : null;
      if (!permsMap) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unexpected Jira mypermissions response format.',
          },
        };
      }

      const hasPerm = (key: string): boolean => {
        const entry = permsMap[key];
        return isRecord(entry) && entry.havePermission === true;
      };

      return {
        ok: true,
        permissions: {
          browseProjects: hasPerm('BROWSE_PROJECTS'),
          createIssues: hasPerm('CREATE_ISSUES'),
          editIssues: hasPerm('EDIT_ISSUES'),
          linkIssues: hasPerm('LINK_ISSUES'),
          checkedAt: new Date().toISOString(),
        },
      };
    },

    async getPriorities() {
      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(route`/rest/api/3/priority`);
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: 'Network error while fetching Jira priorities.',
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, 'priority discovery'),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unreadable JSON response from Jira priorities endpoint.',
          },
        };
      }

      if (!Array.isArray(payload)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unexpected Jira priorities response structure.',
          },
        };
      }

      const priorities: JiraPriorityInfo[] = [];
      for (const raw of payload) {
        if (!isRecord(raw)) continue;
        const id = asStringId(raw.id);
        const name = asNonEmptyString(raw.name);
        if (!id || !name) continue;
        const description = asNonEmptyString(raw.description);
        const iconUrl = sanitizeHttpsUrl(asNonEmptyString(raw.iconUrl));
        priorities.push({
          id,
          name,
          ...(description ? { description } : {}),
          ...(iconUrl ? { iconUrl } : {}),
        });
      }

      return {
        ok: true,
        priorities,
      };
    },

    async getIssueLinkTypes() {
      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(
          route`/rest/api/3/issueLinkType`,
        );
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: 'Network error while fetching Jira issue link types.',
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, 'issue link type discovery'),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unreadable JSON response from Jira issueLinkType endpoint.',
          },
        };
      }

      const rawTypes =
        isRecord(payload) && Array.isArray(payload.issueLinkTypes)
          ? payload.issueLinkTypes
          : null;
      if (!rawTypes) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unexpected Jira issueLinkType response structure.',
          },
        };
      }

      const linkTypes: JiraIssueLinkTypeInfo[] = [];
      for (const raw of rawTypes) {
        if (!isRecord(raw)) continue;
        const id = asStringId(raw.id);
        const name = asNonEmptyString(raw.name);
        const inward = asNonEmptyString(raw.inward);
        const outward = asNonEmptyString(raw.outward);
        if (!id || !name || !inward || !outward) continue;
        linkTypes.push({ id, name, inward, outward });
      }

      return {
        ok: true,
        linkTypes,
      };
    },

    async createIssue(fields: Record<string, unknown>) {
      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(route`/rest/api/3/issue`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields }),
        });
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: 'Network error while creating Jira issue.',
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, 'issue creation'),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: false,
            message:
              'Jira created an issue but returned an unreadable JSON response.',
          },
        };
      }

      if (!isRecord(payload)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: false,
            message: 'Unexpected response format after Jira issue creation.',
          },
        };
      }

      const id = asStringId(payload.id);
      const key = asNonEmptyString(payload.key);
      if (!id || !key) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: false,
            message: 'Jira issue creation response lacked issue id or key.',
          },
        };
      }

      const self = asNonEmptyString(payload.self);
      return {
        ok: true,
        id,
        key,
        ...(self ? { self } : {}),
      };
    },

    async createIssueLink(params: {
      typeName: string;
      inwardIssueKey: string;
      outwardIssueKey: string;
    }) {
      if (
        !isSafeJiraIdentifier(params.inwardIssueKey) ||
        !isSafeJiraIdentifier(params.outwardIssueKey)
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message: 'Invalid issue key for Jira issue link.',
          },
        };
      }

      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(route`/rest/api/3/issueLink`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: { name: params.typeName },
            inwardIssue: { key: params.inwardIssueKey },
            outwardIssue: { key: params.outwardIssueKey },
          }),
        });
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: 'Network error while creating Jira issue link.',
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, 'issue link creation'),
        };
      }

      return { ok: true };
    },

    async getIssue(issueIdOrKey: string, siteUrl?: string) {
      const target = issueIdOrKey.trim();
      if (!isSafeJiraIdentifier(target)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message: 'Invalid Jira issue key or ID.',
          },
        };
      }

      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(
          route`/rest/api/3/issue/${target}?fields=summary,status,assignee,priority,issuetype,updated,description,labels`,
        );
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: `Network error while retrieving Jira issue ${target}.`,
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, `issue ${target} retrieval`),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: `Unreadable JSON response for Jira issue ${target}.`,
          },
        };
      }

      const parsed = parseLiveIssue(payload, siteUrl);
      if (!parsed) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: `Unexpected Jira issue structure for ${target}.`,
          },
        };
      }

      return { ok: true, issue: parsed };
    },

    async updateIssue(issueIdOrKey: string, fields: Record<string, unknown>) {
      const target = issueIdOrKey.trim();
      if (!isSafeJiraIdentifier(target)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message: 'Invalid Jira issue key or ID.',
          },
        };
      }

      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(
          route`/rest/api/3/issue/${target}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fields }),
          },
        );
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: `Network error while updating Jira issue ${target}.`,
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, `issue ${target} update`),
        };
      }

      return { ok: true };
    },

    async searchIssuesByJql(params: {
      jql: string;
      fields?: string[];
      maxResults?: number;
      siteUrl?: string;
    }) {
      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jql: params.jql,
            maxResults: Math.min(Math.max(1, params.maxResults ?? 50), 100),
            fields: params.fields ?? [
              'summary',
              'status',
              'assignee',
              'priority',
              'issuetype',
              'updated',
              'labels',
            ],
          }),
        });
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: 'Network error while querying Jira issues.',
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, 'Jira issue search'),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unreadable JSON response from Jira issue search.',
          },
        };
      }

      const rawIssues =
        isRecord(payload) && Array.isArray(payload.issues)
          ? payload.issues
          : null;
      if (!rawIssues) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unexpected Jira issue search response structure.',
          },
        };
      }

      const issues = rawIssues
        .map((raw) => parseLiveIssue(raw, params.siteUrl))
        .filter((i): i is JiraLiveIssueDetails => Boolean(i));

      return { ok: true, issues };
    },

    async getGlobalPermissions() {
      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(
          route`/rest/api/3/mypermissions?permissions=ADMINISTER,CREATE_PROJECT,USER_PICKER`,
        );
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: 'Network error while checking Jira global permissions.',
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, 'global permission check'),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unreadable JSON response from Jira mypermissions.',
          },
        };
      }

      const permsMap =
        isRecord(payload) && isRecord(payload.permissions)
          ? payload.permissions
          : null;
      if (!permsMap) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unexpected Jira mypermissions response format.',
          },
        };
      }

      const hasPerm = (key: string): boolean => {
        const entry = permsMap[key];
        return isRecord(entry) && entry.havePermission === true;
      };

      return {
        ok: true,
        permissions: {
          administer: hasPerm('ADMINISTER'),
          createProject: hasPerm('CREATE_PROJECT'),
          userPicker: hasPerm('USER_PICKER'),
          checkedAt: new Date().toISOString(),
        },
      };
    },

    async getProjectTypes() {
      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(
          route`/rest/api/3/project/type`,
        );
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: 'Network error while fetching supported Jira project types.',
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, 'project type discovery'),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unreadable JSON response from Jira project types endpoint.',
          },
        };
      }

      if (!Array.isArray(payload)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unexpected Jira project types response structure.',
          },
        };
      }

      const projectTypes: JiraProjectTypeInfo[] = [];
      for (const raw of payload) {
        if (!isRecord(raw)) continue;
        const key = asNonEmptyString(raw.key);
        if (!key) continue;
        const formattedKey = asNonEmptyString(raw.formattedKey);
        const descriptionI18nKey = asNonEmptyString(raw.descriptionI18nKey);
        const icon = asNonEmptyString(raw.icon);
        const color = asNonEmptyString(raw.color);
        projectTypes.push({
          key,
          ...(formattedKey ? { formattedKey } : {}),
          ...(descriptionI18nKey ? { descriptionI18nKey } : {}),
          ...(icon ? { icon } : {}),
          ...(color ? { color } : {}),
        });
      }

      return { ok: true, projectTypes };
    },

    async getProjectCategories() {
      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(
          route`/rest/api/3/projectCategory`,
        );
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: 'Network error while fetching Jira project categories.',
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, 'project category discovery'),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unreadable JSON response from Jira projectCategory endpoint.',
          },
        };
      }

      if (!Array.isArray(payload)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unexpected Jira projectCategory response structure.',
          },
        };
      }

      const categories: JiraProjectCategoryInfo[] = [];
      for (const raw of payload) {
        if (!isRecord(raw)) continue;
        const id = asStringId(raw.id);
        const name = asNonEmptyString(raw.name);
        if (!id || !name) continue;
        const description = asNonEmptyString(raw.description);
        categories.push({
          id,
          name,
          ...(description ? { description } : {}),
        });
      }

      return { ok: true, categories };
    },

    async checkProjectKeyAvailability(rawKey: string) {
      const key = rawKey.trim().toUpperCase();
      const checkedAt = new Date().toISOString();
      if (!isValidJiraProjectKey(key)) {
        return {
          ok: true,
          result: {
            key,
            syntaxValid: false,
            available: false,
            reason:
              'Project key must be 2–10 uppercase letters or numbers and start with a letter (e.g., PRD, PAYGW2).',
            checkedAt,
          },
        };
      }

      // NOTE: /rest/api/3/projectvalidate/key rejects Forge and OAuth 2.0 apps (HTTP 401).
      // Use /rest/api/3/project/search across live, archived, and deleted statuses instead.
      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(
          route`/rest/api/3/project/search?keys=${key}&status=live&status=archived&status=deleted&maxResults=10`,
        );
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: `Network error while checking availability of project key "${key}".`,
          },
        };
      }

      if (!response.ok) {
        // Some Jira setups restrict status=archived/deleted for non-admins; retry live only.
        if (response.status === 400 || response.status === 403) {
          try {
            response = await apiClient.requestAsUser(
              route`/rest/api/3/project/search?keys=${key}&maxResults=10`,
            );
          } catch {
            return {
              ok: false,
              error: {
                code: 'NETWORK_ERROR',
                retryable: true,
                message: `Network error while checking availability of project key "${key}".`,
              },
            };
          }
          if (!response.ok) {
            return {
              ok: false,
              error: await mapJiraHttpFailure(
                response,
                `project key "${key}" availability check`,
              ),
            };
          }
        } else {
          return {
            ok: false,
            error: await mapJiraHttpFailure(
              response,
              `project key "${key}" availability check`,
            ),
          };
        }
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unreadable JSON response from Jira project search.',
          },
        };
      }

      const values =
        isRecord(payload) && Array.isArray(payload.values)
          ? payload.values
          : [];
      const collision = values.find(
        (v) =>
          isRecord(v) &&
          asNonEmptyString(v.key)?.toUpperCase() === key,
      ) as Record<string, unknown> | undefined;

      if (collision) {
        const existingName = asNonEmptyString(collision.name);
        const existingStatus = collision.deleted === true
          ? 'deleted'
          : collision.archived === true
            ? 'archived'
            : 'live';
        return {
          ok: true,
          result: {
            key,
            syntaxValid: true,
            available: false,
            reason: `Key "${key}" is already used by ${existingStatus} project${existingName ? ` "${existingName}"` : ''}.`,
            ...(existingName ? { existingProjectName: existingName } : {}),
            existingProjectStatus: existingStatus,
            checkedAt,
          },
        };
      }

      return {
        ok: true,
        result: {
          key,
          syntaxValid: true,
          available: true,
          visibilityNote:
            'Availability checked against projects visible to your account. Jira enforces final global uniqueness (including hidden, archived, or reserved keys) during creation.',
          checkedAt,
        },
      };
    },

    async getCurrentUser() {
      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(route`/rest/api/3/myself`);
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: 'Network error while fetching current Jira user profile.',
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, 'current Jira user lookup'),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unreadable JSON response from Jira myself endpoint.',
          },
        };
      }

      const parsed = parseJiraUser(payload);
      if (!parsed) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Jira myself response lacked required accountId or displayName.',
          },
        };
      }

      return { ok: true, user: parsed };
    },

    async searchUsers(params: { query: string; maxResults?: number }) {
      const query = params.query.trim();
      const maxResults = Math.min(Math.max(1, Math.floor(params.maxResults ?? 20)), 50);

      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(
          route`/rest/api/3/user/search?query=${query}&maxResults=${maxResults}`,
        );
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: 'Network error while searching eligible Jira project leads.',
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(response, 'Jira user search'),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unreadable JSON response from Jira user search.',
          },
        };
      }

      if (!Array.isArray(payload)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unexpected Jira user search response structure.',
          },
        };
      }

      const users = payload
        .map(parseJiraUser)
        .filter(
          (u): u is JiraUserSummary =>
            Boolean(u) &&
            u!.active &&
            (!u!.accountType || u!.accountType === 'atlassian'),
        );

      return { ok: true, users };
    },

    async createProject(payload: CreateJiraProjectPayload) {
      const body: Record<string, unknown> = {
        key: payload.key.trim().toUpperCase(),
        name: payload.name.trim(),
        projectTypeKey: payload.projectTypeKey.trim(),
        projectTemplateKey: payload.projectTemplateKey.trim(),
        description: payload.description.trim(),
        leadAccountId: payload.leadAccountId.trim(),
        assigneeType: payload.assigneeType,
      };
      if (payload.url) {
        const safeUrl = sanitizeHttpsUrl(payload.url);
        if (safeUrl) {
          body.url = safeUrl;
        }
      }
      if (typeof payload.categoryId === 'number' && Number.isFinite(payload.categoryId)) {
        body.categoryId = payload.categoryId;
      }

      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(route`/rest/api/3/project`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message:
              'Network error while creating the Jira project. Jira may still have created it — verify before retrying.',
          },
        };
      }

      if (!response.ok) {
        const mapped = await mapJiraHttpFailure(response, 'project creation');
        if (response.status === 403 && mapped.code === 'PERMISSION_DENIED') {
          return {
            ok: false,
            error: {
              ...mapped,
              code: 'ADMIN_PERMISSION_REQUIRED',
              guidance:
                'Creating a Jira project via REST API requires the "Administer Jira" global permission for your user account. Ask a Jira Administrator to grant permission or create the project manually in Jira with your configured settings.',
            },
          };
        }
        if (
          response.status === 400 &&
          mapped.message.toLowerCase().includes('key')
        ) {
          return {
            ok: false,
            error: {
              ...mapped,
              code: 'PROJECT_KEY_UNAVAILABLE',
            },
          };
        }
        return { ok: false, error: mapped };
      }

      let json: unknown;
      try {
        json = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: false,
            message:
              'Jira created the project but returned an unreadable JSON response. Verify the project exists before retrying.',
          },
        };
      }

      if (!isRecord(json)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: false,
            message: 'Unexpected response structure from Jira project creation.',
          },
        };
      }

      const id = asStringId(json.id);
      const key = asNonEmptyString(json.key);
      if (!id || !key) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: false,
            message: 'Jira project creation response lacked id or key.',
          },
        };
      }
      const self = asNonEmptyString(json.self);
      return { ok: true, id, key, ...(self ? { self } : {}) };
    },

    async getProjectComponents(projectIdOrKey: string) {
      const target = projectIdOrKey.trim();
      if (!isSafeJiraIdentifier(target)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            retryable: false,
            message: 'Invalid Jira project key or ID.',
          },
        };
      }

      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(
          route`/rest/api/3/project/${target}/components`,
        );
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: `Network error while loading components for project ${target}.`,
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(
            response,
            `component lookup for ${target}`,
          ),
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unreadable JSON response from Jira components endpoint.',
          },
        };
      }

      if (!Array.isArray(payload)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'Unexpected Jira components response structure.',
          },
        };
      }

      const components: JiraComponentInfo[] = [];
      for (const raw of payload) {
        if (!isRecord(raw)) continue;
        const id = asStringId(raw.id);
        const name = asNonEmptyString(raw.name);
        if (!id || !name) continue;
        const description = asNonEmptyString(raw.description);
        components.push({
          id,
          name,
          ...(description ? { description } : {}),
        });
      }

      return { ok: true, components };
    },

    async createComponent(payload: CreateJiraComponentPayload) {
      const body: Record<string, unknown> = {
        project: payload.project.trim(),
        name: payload.name.trim(),
        assigneeType: payload.assigneeType ?? 'PROJECT_DEFAULT',
      };
      if (payload.description?.trim()) {
        body.description = payload.description.trim();
      }
      if (payload.leadAccountId?.trim()) {
        body.leadAccountId = payload.leadAccountId.trim();
      }

      let response: JiraRequestResult;
      try {
        response = await apiClient.requestAsUser(route`/rest/api/3/component`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      } catch {
        return {
          ok: false,
          error: {
            code: 'NETWORK_ERROR',
            retryable: true,
            message: `Network error while creating Jira component "${payload.name}".`,
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          error: await mapJiraHttpFailure(
            response,
            `component "${payload.name}" creation`,
          ),
        };
      }

      let json: unknown;
      try {
        json = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: false,
            message: `Component "${payload.name}" may have been created, but response was unreadable.`,
          },
        };
      }

      if (!isRecord(json)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: false,
            message: 'Unexpected response format after Jira component creation.',
          },
        };
      }

      const id = asStringId(json.id);
      const name = asNonEmptyString(json.name) ?? payload.name.trim();
      if (!id) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: false,
            message: 'Jira component creation response lacked component id.',
          },
        };
      }
      const description = asNonEmptyString(json.description);
      return {
        ok: true,
        component: {
          id,
          name,
          ...(description ? { description } : {}),
        },
      };
    },
  };
}

function parseJiraUser(raw: unknown): JiraUserSummary | null {
  if (!isRecord(raw)) return null;
  const accountId = asNonEmptyString(raw.accountId);
  const displayName = asNonEmptyString(raw.displayName);
  if (!accountId || !displayName) return null;
  const avatarUrls = isRecord(raw.avatarUrls) ? raw.avatarUrls : undefined;
  const avatarUrl = sanitizeHttpsUrl(
    asNonEmptyString(avatarUrls?.['48x48']) ??
      asNonEmptyString(avatarUrls?.['24x24']),
  );
  const accountType = asNonEmptyString(raw.accountType);
  return {
    accountId,
    displayName,
    active: raw.active !== false,
    ...(avatarUrl ? { avatarUrl } : {}),
    ...(accountType ? { accountType } : {}),
  };
}

function parseLiveIssue(
  raw: unknown,
  siteUrl?: string,
): JiraLiveIssueDetails | null {
  if (!isRecord(raw)) return null;
  const id = asStringId(raw.id);
  const key = asNonEmptyString(raw.key);
  if (!id || !key) return null;

  const fields = isRecord(raw.fields) ? raw.fields : {};
  const summary = asNonEmptyString(fields.summary) ?? key;
  const statusObj = isRecord(fields.status) ? fields.status : null;
  const statusCat =
    statusObj && isRecord(statusObj.statusCategory)
      ? asNonEmptyString(statusObj.statusCategory.key)
      : undefined;
  const assigneeObj = isRecord(fields.assignee) ? fields.assignee : null;
  const priorityObj = isRecord(fields.priority) ? fields.priority : null;
  const issueTypeObj = isRecord(fields.issuetype) ? fields.issuetype : null;
  const base = sanitizeHttpsUrl(siteUrl);
  const webUrl = base ? `${base}/browse/${encodeURIComponent(key)}` : undefined;
  const labels = Array.isArray(fields.labels)
    ? fields.labels.filter((l): l is string => typeof l === 'string')
    : undefined;

  return {
    id,
    key,
    summary,
    ...(issueTypeObj && asNonEmptyString(issueTypeObj.name)
      ? { issueTypeName: asNonEmptyString(issueTypeObj.name) }
      : {}),
    ...(statusObj && asNonEmptyString(statusObj.name)
      ? { status: asNonEmptyString(statusObj.name) }
      : {}),
    ...(statusCat ? { statusCategory: statusCat } : {}),
    ...(assigneeObj && asNonEmptyString(assigneeObj.displayName)
      ? { assigneeDisplayName: asNonEmptyString(assigneeObj.displayName) }
      : {}),
    ...(priorityObj && asNonEmptyString(priorityObj.name)
      ? { priorityName: asNonEmptyString(priorityObj.name) }
      : {}),
    ...(asNonEmptyString(fields.updated)
      ? { updatedAt: asNonEmptyString(fields.updated) }
      : {}),
    ...(fields.description !== undefined ? { description: fields.description } : {}),
    ...(labels ? { labels } : {}),
    ...(webUrl ? { webUrl } : {}),
  };
}

export const jiraService: JiraService = createJiraService();
