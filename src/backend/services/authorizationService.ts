import { confluenceService, type ConfluenceService } from './confluenceService';
import {
  GLOBAL_PAGE_MODULE_KEY,
  type ConfluencePageContext,
  type ConfluencePageError,
  type ForgeResolverContext,
  type PrdTargetRequest,
} from '../types/index';

export function isGlobalPageContext(
  resolverContext?: ForgeResolverContext,
): boolean {
  const moduleKey = resolverContext?.moduleKey?.trim();
  const extensionType = resolverContext?.extension?.type?.trim();
  return (
    moduleKey === GLOBAL_PAGE_MODULE_KEY ||
    extensionType === 'confluence:globalPage'
  );
}

export function resolveAuthorizedContext(
  resolverContext: ForgeResolverContext | undefined,
  payload: PrdTargetRequest | undefined,
  confluence: ConfluenceService = confluenceService,
):
  | { ok: true; context: ForgeResolverContext }
  | {
      ok: false;
      error: ConfluencePageError;
      context: ConfluencePageContext | null;
    } {
  const extracted = confluence.extractContext(resolverContext?.extension, {
    siteUrl: resolverContext?.siteUrl,
    moduleKey: resolverContext?.moduleKey,
  });

  const contextPageId = resolverContext?.extension?.content?.id?.trim();
  const requestedPageId =
    typeof payload?.pageId === 'string' ? payload.pageId.trim() : undefined;

  if (contextPageId) {
    if (requestedPageId && requestedPageId !== contextPageId) {
      return {
        ok: false,
        context: extracted,
        error: {
          code: 'PERMISSION_DENIED',
          retryable: false,
          message:
            'Requested page ID does not match the active Confluence page action context.',
        },
      };
    }
    return { ok: true, context: resolverContext as ForgeResolverContext };
  }

  if (isGlobalPageContext(resolverContext)) {
    if (!requestedPageId) {
      return {
        ok: false,
        context: extracted,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          retryable: false,
          message:
            'No Confluence PRD page is selected. Open or select a Confluence PRD to load its workspace.',
        },
      };
    }

    if (!/^\d{1,30}$/.test(requestedPageId)) {
      return {
        ok: false,
        context: extracted,
        error: {
          code: 'INVALID_PAGE_ID',
          retryable: false,
          message: `Invalid Confluence page ID "${requestedPageId}". Expected a numeric Confluence page identifier.`,
        },
      };
    }

    return {
      ok: true,
      context: {
        ...resolverContext,
        extension: {
          ...resolverContext?.extension,
          content: {
            id: requestedPageId,
            type: 'page',
          },
        },
      },
    };
  }

  return {
    ok: false,
    context: extracted,
    error: {
      code: 'MISSING_PAGE_CONTEXT',
      retryable: false,
      message:
        'No Confluence page ID was provided in the Forge invocation context. Open PRD Lenses from a Confluence page.',
    },
  };
}
