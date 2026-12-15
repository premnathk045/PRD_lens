import api, { route, type Route } from '@forge/api';
import type {
  ForgeResolverContext,
  JiraError,
  JiraErrorCode,
  JiraFieldAllowedValue,
  JiraFieldMetadata,
  JiraIssueLinkTypeInfo,
  JiraIssueTypeFieldSummary,
  JiraIssueTypeInfo,
  JiraPriorityInfo,
  JiraProjectPermissions,
  JiraProjectSummary,
  JiraSiteInfo,
} from '../types/index';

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
        'Deploy the updated manifest and upgrade your site installation so read:jira-work and write:jira-work permissions are approved.',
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
  const base = sanitizeHttpsUrl(siteUrl);
  const webUrl = base
    ? `${base}/jira/core/projects/${encodeURIComponent(key)}/summary`.replace(
        '/jira/core/projects/',
        projectTypeKey === 'software' ? '/jira/software/projects/' : '/jira/core/projects/',
      )
    : undefined;

  return {
    id,
    key,
    name,
    projectTypeKey,
    ...(style ? { style } : {}),
    ...(typeof raw.simplified === 'boolean' ? { simplified: raw.simplified } : {}),
    ...(typeof raw.isPrivate === 'boolean' ? { isPrivate: raw.isPrivate } : {}),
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
