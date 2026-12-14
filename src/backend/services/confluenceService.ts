import api, { route, type Route } from '@forge/api';
import type {
  ConfluenceBodyFormat,
  ConfluencePageContext,
  ConfluencePageData,
  ConfluenceSpaceInfo,
  CurrentPageResult,
  ForgeResolverContext,
} from '../types/index';
import { parseConfluenceBody } from './confluenceBodyParser';

export interface ConfluenceRequestResult {
  ok: boolean;
  status: number;
  statusText: string;
  json: () => Promise<unknown>;
}

export interface ConfluenceRequestInit {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: string;
}

export interface ConfluenceApiClient {
  requestAsUser(
    path: Route,
    init?: ConfluenceRequestInit,
  ): Promise<ConfluenceRequestResult>;
}

export interface ConfluenceService {
  getModuleStatus(): { configured: boolean; apiTarget: string };
  extractContext(
    extension?: ForgeResolverContext['extension'],
    meta?: Pick<ForgeResolverContext, 'siteUrl' | 'moduleKey'>,
  ): ConfluencePageContext | null;
  getCurrentPage(
    resolverContext?: ForgeResolverContext,
  ): Promise<CurrentPageResult>;
}

export const defaultConfluenceApiClient: ConfluenceApiClient = {
  async requestAsUser(
    path: Route,
    init?: ConfluenceRequestInit,
  ): Promise<ConfluenceRequestResult> {
    const response = await api.asUser().requestConfluence(path, {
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

function isSafePathId(id: string): boolean {
  return !/[/?#\\]|\.\./.test(id);
}

export function buildSafeWebUrl(
  links: Record<string, unknown> | undefined,
  siteUrl: string | undefined,
): string | undefined {
  const webui = asNonEmptyString(links?.webui);
  if (!webui || !webui.startsWith('/')) {
    return undefined;
  }

  const baseCandidate = asNonEmptyString(links?.base) ?? asNonEmptyString(siteUrl);
  if (!baseCandidate) {
    return undefined;
  }

  try {
    const baseUrl = new URL(baseCandidate);
    if (baseUrl.protocol !== 'https:') {
      return undefined;
    }
    const normalizedBase = baseUrl.toString().replace(/\/+$/, '');
    const normalizedPath =
      normalizedBase.endsWith('/wiki') ||
      webui.startsWith('/wiki/') ||
      !webui.startsWith('/spaces/')
        ? webui
        : `/wiki${webui}`;
    return `${normalizedBase}${normalizedPath}`;
  } catch {
    return undefined;
  }
}

function extractBodyFromPagePayload(bodyPayload: unknown): {
  representation: ConfluenceBodyFormat;
  rawValue: string;
} | null {
  if (!isRecord(bodyPayload)) {
    return null;
  }

  const candidates: Array<{
    key: 'storage' | 'atlas_doc_format' | 'view';
    format: ConfluenceBodyFormat;
  }> = [
    { key: 'storage', format: 'storage' },
    { key: 'atlas_doc_format', format: 'atlas_doc_format' },
    { key: 'view', format: 'view' },
  ];

  for (const candidate of candidates) {
    const entry = bodyPayload[candidate.key];
    if (!isRecord(entry)) {
      continue;
    }

    if (typeof entry.value === 'string') {
      return {
        representation: candidate.format,
        rawValue: entry.value,
      };
    }

    if (
      candidate.format === 'atlas_doc_format' &&
      isRecord(entry.value)
    ) {
      return {
        representation: 'atlas_doc_format',
        rawValue: JSON.stringify(entry.value),
      };
    }

    return null;
  }

  return null;
}

export function createConfluenceService(
  apiClient: ConfluenceApiClient = defaultConfluenceApiClient,
): ConfluenceService {
  function extractContext(
    extension?: ForgeResolverContext['extension'],
    meta?: Pick<ForgeResolverContext, 'siteUrl' | 'moduleKey'>,
  ): ConfluencePageContext | null {
    if (!extension && !meta?.siteUrl && !meta?.moduleKey) {
      return null;
    }

    const context: ConfluencePageContext = {
      contentId: asStringId(extension?.content?.id),
      contentType: asNonEmptyString(extension?.content?.type),
      contentSubtype: asNonEmptyString(extension?.content?.subtype),
      spaceId: asStringId(extension?.space?.id),
      spaceKey: asNonEmptyString(extension?.space?.key),
      location: asNonEmptyString(extension?.location),
    };

    const extensionType = asNonEmptyString(extension?.type);
    if (extensionType) {
      context.extensionType = extensionType;
    }

    const siteUrl = asNonEmptyString(meta?.siteUrl);
    if (siteUrl) {
      context.siteUrl = siteUrl;
    }

    const moduleKey = asNonEmptyString(meta?.moduleKey);
    if (moduleKey) {
      context.moduleKey = moduleKey;
    }

    const hasAnyValue = Object.values(context).some((value) => Boolean(value));
    return hasAnyValue ? context : null;
  }

  async function fetchSpaceMetadata(
    spaceId: string,
    fallbackSpaceKey?: string,
  ): Promise<ConfluenceSpaceInfo> {
    const fallback: ConfluenceSpaceInfo = {
      id: spaceId,
      ...(fallbackSpaceKey ? { key: fallbackSpaceKey } : {}),
    };

    if (!isSafePathId(spaceId)) {
      return fallback;
    }

    try {
      const spaceResponse = await apiClient.requestAsUser(
        route`/wiki/api/v2/spaces/${spaceId}`,
      );
      if (!spaceResponse.ok) {
        return fallback;
      }

      const spaceJson = await spaceResponse.json();
      if (!isRecord(spaceJson)) {
        return fallback;
      }

      const key = asNonEmptyString(spaceJson.key) ?? fallbackSpaceKey;
      const name = asNonEmptyString(spaceJson.name);
      const type = asNonEmptyString(spaceJson.type);

      return {
        id: asStringId(spaceJson.id) ?? spaceId,
        ...(key ? { key } : {}),
        ...(name ? { name } : {}),
        ...(type ? { type } : {}),
      };
    } catch {
      return fallback;
    }
  }

  return {
    getModuleStatus() {
      return {
        configured: true,
        apiTarget: 'Confluence Cloud REST API v2',
      };
    },

    extractContext,

    async getCurrentPage(
      resolverContext?: ForgeResolverContext,
    ): Promise<CurrentPageResult> {
      const context = extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      });

      const contentId = context?.contentId;
      if (!contentId || !isSafePathId(contentId)) {
        return {
          ok: false,
          context,
          error: {
            code: 'MISSING_PAGE_CONTEXT',
            message:
              'No Confluence page ID was provided in the Forge invocation context. Open PRD Lenses from a Confluence page.',
            retryable: false,
          },
        };
      }

      if (
        context.contentType &&
        context.contentType.toLowerCase() !== 'page'
      ) {
        return {
          ok: false,
          context,
          error: {
            code: 'UNSUPPORTED_CONTENT_TYPE',
            message: `Unsupported Confluence content type "${context.contentType}". PRD Lenses currently supports Confluence pages only.`,
            retryable: false,
          },
        };
      }

      let response: ConfluenceRequestResult;
      try {
        response = await apiClient.requestAsUser(
          route`/wiki/api/v2/pages/${contentId}?body-format=storage`,
        );
      } catch {
        return {
          ok: false,
          context,
          error: {
            code: 'NETWORK_ERROR',
            message:
              'Unable to reach Confluence to retrieve the current page. Check your connection and try again.',
            retryable: true,
          },
        };
      }

      if (response.status === 400) {
        return {
          ok: false,
          context,
          error: {
            code: 'INVALID_PAGE_ID',
            httpStatus: 400,
            message:
              'Invalid Confluence page identifier. Provide a valid numeric Confluence page ID.',
            retryable: false,
          },
        };
      }

      if (response.status === 404) {
        return {
          ok: false,
          context,
          error: {
            code: 'PAGE_NOT_FOUND',
            httpStatus: 404,
            message:
              'The requested Confluence page could not be found. It may have been deleted, moved, or is not a Confluence page.',
            retryable: false,
          },
        };
      }

      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          context,
          error: {
            code: 'PERMISSION_DENIED',
            httpStatus: response.status,
            message:
              'Permission denied when reading this Confluence page. Verify that you have view access and the app permissions are approved.',
            retryable: false,
          },
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          context,
          error: {
            code: 'CONFLUENCE_API_ERROR',
            httpStatus: response.status,
            message: `Confluence REST API returned status ${response.status} while retrieving the page.`,
            retryable: response.status >= 500 || response.status === 429,
          },
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          context,
          error: {
            code: 'INVALID_RESPONSE',
            message:
              'Received an unreadable JSON response from Confluence REST API.',
            retryable: true,
          },
        };
      }

      if (!isRecord(payload)) {
        return {
          ok: false,
          context,
          error: {
            code: 'INVALID_RESPONSE',
            message:
              'Unexpected Confluence API response structure: expected a page object.',
            retryable: false,
          },
        };
      }

      const pageStatus = (asNonEmptyString(payload.status) ?? 'current').toLowerCase();
      if (pageStatus === 'trashed' || pageStatus === 'deleted') {
        return {
          ok: false,
          context,
          error: {
            code: 'PAGE_NOT_FOUND',
            message:
              'This Confluence page has been deleted or moved to trash and cannot be opened in PRD Lenses.',
            retryable: false,
          },
        };
      }
      if (pageStatus === 'archived') {
        return {
          ok: false,
          context,
          error: {
            code: 'PAGE_ARCHIVED',
            message:
              'This Confluence page is archived. Restore the page in Confluence or select an active PRD page.',
            retryable: false,
          },
        };
      }

      const pageId = asStringId(payload.id);
      const title = typeof payload.title === 'string' ? payload.title.trim() : '';
      const versionObj = isRecord(payload.version) ? payload.version : null;
      const versionNumber =
        versionObj && typeof versionObj.number === 'number'
          ? versionObj.number
          : null;
      const spaceId = asStringId(payload.spaceId) ?? context.spaceId;
      const extractedBody = extractBodyFromPagePayload(payload.body);

      if (
        !pageId ||
        title.length === 0 ||
        versionNumber === null ||
        !Number.isFinite(versionNumber) ||
        !spaceId ||
        !extractedBody
      ) {
        return {
          ok: false,
          context,
          error: {
            code: 'INVALID_RESPONSE',
            message:
              'Unexpected Confluence API response structure: missing required page metadata or body content.',
            retryable: false,
          },
        };
      }

      let parsedBody;
      try {
        parsedBody = parseConfluenceBody(
          extractedBody.representation,
          extractedBody.rawValue,
        );
      } catch {
        return {
          ok: false,
          context,
          error: {
            code: 'INVALID_RESPONSE',
            message:
              'Unable to parse the retrieved Confluence page body format.',
            retryable: false,
          },
        };
      }

      const space = await fetchSpaceMetadata(spaceId, context.spaceKey);
      const links = isRecord(payload._links) ? payload._links : undefined;
      const webUrl = buildSafeWebUrl(links, context.siteUrl);

      const page: ConfluencePageData = {
        id: pageId,
        title,
        status: asNonEmptyString(payload.status) ?? 'current',
        contentType: context.contentType ?? 'page',
        ...(context.contentSubtype
          ? { contentSubtype: context.contentSubtype }
          : {}),
        space,
        version: {
          number: versionNumber,
          ...(asNonEmptyString(versionObj?.message)
            ? { message: asNonEmptyString(versionObj?.message) }
            : {}),
          ...(typeof versionObj?.minorEdit === 'boolean'
            ? { minorEdit: versionObj.minorEdit }
            : {}),
          ...(asNonEmptyString(versionObj?.authorId)
            ? { authorId: asNonEmptyString(versionObj?.authorId) }
            : {}),
          ...(asNonEmptyString(versionObj?.createdAt)
            ? { createdAt: asNonEmptyString(versionObj?.createdAt) }
            : {}),
        },
        ...(asStringId(payload.parentId)
          ? { parentId: asStringId(payload.parentId) }
          : {}),
        ...(asNonEmptyString(payload.parentType)
          ? { parentType: asNonEmptyString(payload.parentType) }
          : {}),
        ...(asNonEmptyString(payload.authorId)
          ? { authorId: asNonEmptyString(payload.authorId) }
          : {}),
        ...(asNonEmptyString(payload.createdAt)
          ? { createdAt: asNonEmptyString(payload.createdAt) }
          : {}),
        ...(webUrl ? { webUrl } : {}),
        body: parsedBody,
        retrievedAt: new Date().toISOString(),
      };

      return {
        ok: true,
        page,
        context,
      };
    },
  };
}

export const confluenceService: ConfluenceService = createConfluenceService();
