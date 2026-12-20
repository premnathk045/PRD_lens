import {
  confluenceService,
  type ConfluenceService,
} from '../services/confluenceService';
import {
  extractConfluencePageIdFromInput,
} from '../services/prdWorkspaceService';
import type {
  ConfluencePageData,
  ForgeResolverContext,
} from '../types/index';
import type {
  RovoActionErrorCode,
  RovoActionErrorResult,
  RovoActionHandlerContext,
  RovoActionInvocationPayload,
  RovoPrdRef,
} from './rovoTypes';

export interface RovoPageExtraction {
  pageId: string;
  source: 'input' | 'payload_context' | 'forge_context';
  contextPageId?: string;
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function extractPageIdFromUrl(urlValue: string | undefined): string | null {
  if (!urlValue) {
    return null;
  }
  return extractConfluencePageIdFromInput(urlValue);
}

/**
 * Resolves a numeric Confluence page ID from explicit action input or Forge/Rovo context.
 * Accepts either a raw numeric page ID or a Confluence page URL containing the ID.
 */
export function resolveRovoCandidatePageId(
  rawPageId: string | undefined,
  payload: RovoActionInvocationPayload | undefined,
  context: RovoActionHandlerContext | undefined,
):
  | { ok: true; extraction: RovoPageExtraction }
  | { ok: false; code: 'MISSING_PAGE_ID' | 'INVALID_PAGE_ID'; message: string } {
  const contextPageId =
    extractConfluencePageIdFromInput(
      asNonEmptyString(context?.extension?.content?.id) ?? '',
    ) ?? undefined;
  const payloadContextPageId =
    extractConfluencePageIdFromInput(
      asNonEmptyString(payload?.context?.contentId) ??
        asNonEmptyString(payload?.context?.confluence?.contentId) ??
        '',
    ) ??
    extractPageIdFromUrl(asNonEmptyString(payload?.context?.confluence?.url)) ??
    undefined;

  const trimmedRaw = asNonEmptyString(rawPageId);
  if (trimmedRaw) {
    const parsed = extractConfluencePageIdFromInput(trimmedRaw);
    if (!parsed) {
      return {
        ok: false,
        code: 'INVALID_PAGE_ID',
        message:
          'Invalid Confluence page identifier. Provide a numeric page ID or a valid Confluence page URL.',
      };
    }
    return {
      ok: true,
      extraction: {
        pageId: parsed,
        source: 'input',
        ...(contextPageId ? { contextPageId } : {}),
      },
    };
  }

  if (payloadContextPageId) {
    return {
      ok: true,
      extraction: {
        pageId: payloadContextPageId,
        source: 'payload_context',
        ...(contextPageId ? { contextPageId } : {}),
      },
    };
  }

  if (contextPageId) {
    return {
      ok: true,
      extraction: {
        pageId: contextPageId,
        source: 'forge_context',
        contextPageId,
      },
    };
  }

  return {
    ok: false,
    code: 'MISSING_PAGE_ID',
    message:
      'No Confluence PRD page ID was provided or detected in the current context. Ask the user for the Confluence PRD page ID or URL.',
  };
}

export function buildRovoResolverContext(
  context: RovoActionHandlerContext | undefined,
  pageId: string,
): ForgeResolverContext {
  return {
    cloudId: context?.cloudId,
    accountId: context?.accountId,
    moduleKey: context?.moduleKey,
    siteUrl: context?.siteUrl,
    installContext: context?.installContext,
    extension: {
      ...context?.extension,
      content: {
        id: pageId,
        type: 'page',
      },
    },
  };
}

export function buildRovoPrdRef(page: ConfluencePageData): RovoPrdRef {
  return {
    pageId: page.id,
    title: page.title,
    version: page.version.number,
    status: page.status,
    ...(page.space.key ? { spaceKey: page.space.key } : {}),
    ...(page.space.name ? { spaceName: page.space.name } : {}),
    ...(page.webUrl ? { webUrl: page.webUrl } : {}),
    ...(page.version.createdAt ? { lastModifiedAt: page.version.createdAt } : {}),
  };
}

function mapConfluenceErrorCode(code: string): RovoActionErrorCode {
  switch (code) {
    case 'MISSING_PAGE_CONTEXT':
      return 'MISSING_PAGE_ID';
    case 'INVALID_PAGE_ID':
    case 'UNSUPPORTED_CONTENT_TYPE':
      return 'INVALID_PAGE_ID';
    case 'PAGE_NOT_FOUND':
      return 'PAGE_NOT_FOUND';
    case 'PAGE_ARCHIVED':
      return 'PAGE_ARCHIVED';
    case 'PERMISSION_DENIED':
      return 'PERMISSION_DENIED';
    default:
      return 'CONFLUENCE_API_ERROR';
  }
}

export function buildRovoError(
  action: string,
  code: RovoActionErrorCode,
  message: string,
  retryable: boolean,
  extras?: {
    limitations?: string[];
    recommendedNextSteps?: string[];
  },
): RovoActionErrorResult {
  return {
    ok: false,
    action,
    error: {
      code,
      message,
      retryable,
    },
    ...(extras?.limitations?.length ? { limitations: extras.limitations } : {}),
    ...(extras?.recommendedNextSteps?.length
      ? { recommendedNextSteps: extras.recommendedNextSteps }
      : {}),
  };
}

/**
 * Verifies live Confluence page access via `api.asUser()` before any KVS record is read.
 * Never trusts an agent-supplied `pageId` without a live Confluence authorization check.
 */
export async function authorizeRovoPrdAccess(params: {
  action: string;
  rawPageId: string | undefined;
  payload: RovoActionInvocationPayload | undefined;
  context: RovoActionHandlerContext | undefined;
  confluence?: ConfluenceService;
}): Promise<
  | {
      ok: true;
      page: ConfluencePageData;
      resolverContext: ForgeResolverContext;
      pageIdSource: RovoPageExtraction['source'];
    }
  | {
      ok: false;
      result: RovoActionErrorResult;
    }
> {
  const confluence = params.confluence ?? confluenceService;
  const candidate = resolveRovoCandidatePageId(
    params.rawPageId,
    params.payload,
    params.context,
  );

  if ('code' in candidate) {
    return {
      ok: false,
      result: buildRovoError(
        params.action,
        candidate.code,
        candidate.message,
        false,
        {
          recommendedNextSteps: [
            'Provide the numeric Confluence page ID or full page URL of the target PRD.',
          ],
        },
      ),
    };
  }

  const targetedContext = buildRovoResolverContext(
    params.context,
    candidate.extraction.pageId,
  );

  let pageResult;
  try {
    pageResult = await confluence.getCurrentPage(targetedContext);
  } catch {
    return {
      ok: false,
      result: buildRovoError(
        params.action,
        'CONFLUENCE_API_ERROR',
        'Unable to verify access to the requested Confluence page.',
        true,
      ),
    };
  }

  if ('error' in pageResult) {
    const code = mapConfluenceErrorCode(pageResult.error.code);
    return {
      ok: false,
      result: buildRovoError(
        params.action,
        code,
        code === 'PERMISSION_DENIED'
          ? 'You do not have permission to view this Confluence PRD, or the required app permission has not been granted.'
          : code === 'PAGE_NOT_FOUND'
            ? 'The requested Confluence PRD page could not be found. It may have been deleted, moved, or is inaccessible.'
            : pageResult.error.message,
        pageResult.error.retryable,
        code === 'PERMISSION_DENIED'
          ? {
              recommendedNextSteps: [
                'Verify you can open this PRD directly in Confluence.',
                'If you expect access, contact your Confluence administrator.',
              ],
            }
          : undefined,
      ),
    };
  }

  return {
    ok: true,
    page: pageResult.page,
    resolverContext: targetedContext,
    pageIdSource: candidate.extraction.source,
  };
}
