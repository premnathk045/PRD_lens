import type { makeInvoke as MakeInvokeFn } from '@forge/bridge';
import { buildGlobalPageModulePath } from '../routing/workspaceRouting';
import {
  GLOBAL_PAGE_MODULE_KEY,
  type AnalyseIntelligenceRequest,
  type AnalyseIntelligenceResult,
  type AnalysePrdRequest,
  type AnalysePrdResult,
  type AnalysisStatusResult,
  type AppHealthStatus,
  type ConfluencePageContext,
  type CurrentPageResult,
  type DecideEngineeringRecommendationRequest,
  type DecideEngineeringRecommendationResult,
  type EditEngineeringSpecItemRequest,
  type EditEngineeringSpecItemResult,
  type EngineeringSpecStatusResult,
  type GenerateEngineeringSpecRequest,
  type GenerateEngineeringSpecResult,
  type GetEngineeringPublicationStatusResult,
  type GetEngineeringSpecVersionRequest,
  type GetEngineeringSpecVersionResult,
  type GetIntelligenceVersionRequest,
  type GetIntelligenceVersionResult,
  type GetLauncherSummaryResult,
  type IntelligenceStatusResult,
  type ListSelectablePrdsRequest,
  type ListSelectablePrdsResult,
  type PlaceholderSection,
  type PrdLensesResolverDefs,
  type PrdTargetRequest,
  type PublishEngineeringSpecRequest,
  type PublishEngineeringSpecResult,
  type SavedAnalysisResult,
  type SavedEngineeringSpecResult,
  type SavedIntelligenceResult,
  type UpdateEngineeringSpecReviewRequest,
  type UpdateEngineeringSpecReviewResult,
  type UpdateFindingStatusRequest,
  type UpdateFindingStatusResult,
  type UpdatePublishedEngineeringSpecRequest,
  type UpsertEngineeringClarificationRequest,
  type UpsertEngineeringClarificationResult,
  type WorkspaceLoadResult,
  type WorkspaceOverview,
  type WorkspaceSectionId,
} from '../types';

type TypedInvoke = ReturnType<typeof MakeInvokeFn<PrdLensesResolverDefs>>;

let cachedBridgePromise: Promise<typeof import('@forge/bridge')> | null = null;
let cachedInvoke: TypedInvoke | null = null;

function loadForgeBridge(): Promise<typeof import('@forge/bridge')> {
  if (!cachedBridgePromise) {
    cachedBridgePromise = import('@forge/bridge').catch((err) => {
      cachedBridgePromise = null;
      throw err;
    });
  }
  return cachedBridgePromise;
}

const invoke: TypedInvoke = (async (...args: Parameters<TypedInvoke>) => {
  const bridge = await loadForgeBridge();
  if (!cachedInvoke) {
    cachedInvoke = bridge.makeInvoke<PrdLensesResolverDefs>();
  }
  return (cachedInvoke as (...callArgs: Parameters<TypedInvoke>) => ReturnType<TypedInvoke>)(
    ...args,
  );
}) as TypedInvoke;

const FALLBACK_SECTIONS: PlaceholderSection[] = [
  {
    id: 'master-prd',
    title: 'Master PRD',
    subtitle: 'Source Confluence document & metadata',
    status: 'active',
    plannedCapability:
      'Retrieve and render the active Confluence PRD page via Confluence Cloud REST API v2.',
  },
  {
    id: 'requirements-intelligence',
    title: 'Requirements Intelligence',
    subtitle: 'AI extraction & requirements gap intelligence',
    status: 'active',
    plannedCapability:
      'Extract categorised requirements and analyse missing details, ambiguities, conflicts, incomplete acceptance criteria, unanswered questions, and risks using Google Gemini Flash.',
  },
  {
    id: 'team-lenses',
    title: 'Team Lenses',
    subtitle: 'Engineering Lens active; Design & QA planned',
    status: 'active',
    plannedCapability:
      'Generate traceable Engineering Specifications with evidence classification, traceability, and human review (Design & QA lenses planned).',
  },
  {
    id: 'generated-documents',
    title: 'Generated Documents',
    subtitle: 'Engineering Specification Confluence publishing',
    status: 'active',
    plannedCapability:
      'Publish and update approved Engineering Specification child pages in Confluence with traceability and history.',
  },
  {
    id: 'dependencies',
    title: 'Dependencies',
    subtitle: 'Jira work items & cross-team impact',
    status: 'scaffolded',
    plannedCapability:
      'Create and link Jira work items via Jira REST API v3 and track cross-team requirement changes.',
  },
];

function createStandaloneFallbackOverview(): WorkspaceOverview {
  return {
    health: {
      appName: 'PRD Lenses',
      appKey: 'prd-lenses',
      status: 'ok',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
      runtime: 'local-preview',
      capabilities: {
        confluence: 'active',
        jira: 'placeholder',
        ai: 'active',
        storage: 'active',
      },
    },
    context: null,
    sections: FALLBACK_SECTIONS,
  };
}

function isOutsideForgeHostError(err: unknown): boolean {
  if (!(err instanceof Error)) {
    return false;
  }
  const msg = err.message.toLowerCase();
  return (
    msg.includes('bridge') ||
    msg.includes('unable to establish') ||
    msg.includes('not running inside') ||
    msg.includes('window.parent')
  );
}

/**
 * Fetches workspace status and Confluence context via `@forge/bridge`.
 */
export async function fetchWorkspaceOverview(): Promise<WorkspaceLoadResult> {
  try {
    const { view } = await loadForgeBridge();
    const [overview, viewContext] = await Promise.all([
      invoke('getWorkspaceOverview'),
      view.getContext().catch(() => null),
    ]);

    const extension = (viewContext as { extension?: Record<string, unknown> } | null)
      ?.extension;

    const mergedContext: ConfluencePageContext | null =
      overview.context ??
      (extension
        ? {
            contentId: (extension.content as { id?: string } | undefined)?.id,
            contentType: (extension.content as { type?: string } | undefined)?.type,
            contentSubtype: (extension.content as { subtype?: string } | undefined)
              ?.subtype,
            spaceId: (extension.space as { id?: string } | undefined)?.id,
            spaceKey: (extension.space as { key?: string } | undefined)?.key,
            location: extension.location as string | undefined,
            extensionType: extension.type as string | undefined,
          }
        : null);

    return {
      connectionState: 'connected',
      overview: {
        ...overview,
        context: mergedContext,
      },
    };
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        connectionState: 'standalone',
        overview: createStandaloneFallbackOverview(),
        errorMessage:
          'Running in standalone browser preview (Forge host iframe not detected).',
      };
    }

    return {
      connectionState: 'error',
      overview: createStandaloneFallbackOverview(),
      errorMessage:
        error instanceof Error
          ? error.message
          : 'Failed to communicate with Forge backend resolver.',
    };
  }
}

export async function runHealthCheck(): Promise<AppHealthStatus> {
  return invoke('healthCheck');
}

/**
 * Retrieves the current Confluence page from the Forge backend resolver.
 * Page targeting and permissions are enforced server-side from Forge `req.context`
 * and Confluence `api.asUser()`.
 */
export async function fetchCurrentPage(
  request?: PrdTargetRequest,
): Promise<CurrentPageResult> {
  try {
    return await invoke('getCurrentPage', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message:
            'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to load its content.',
          retryable: false,
        },
      };
    }

    return {
      ok: false,
      context: null,
      error: {
        code: 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve the current Confluence page from the Forge resolver.',
        retryable: true,
      },
    };
  }
}

export async function fetchLauncherSummary(
  request?: PrdTargetRequest,
): Promise<GetLauncherSummaryResult> {
  try {
    return await invoke('getLauncherSummary', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message:
            'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to inspect its status.',
          retryable: false,
        },
      };
    }

    return {
      ok: false,
      context: null,
      error: {
        code: 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve PRD status summary from the Forge resolver.',
        retryable: true,
      },
    };
  }
}

export async function fetchSelectablePrds(
  request?: ListSelectablePrdsRequest,
): Promise<ListSelectablePrdsResult> {
  try {
    return await invoke('listSelectablePrds', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: true,
        recentPrds: [],
        accessiblePages: [],
        spaces: [],
        resolvedDirectPage: null,
        directLookupError: null,
      };
    }

    return {
      ok: false,
      error: {
        code: 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to load Confluence pages from the Forge resolver.',
        retryable: true,
      },
    };
  }
}

export async function createForgeHistory() {
  const { view } = await loadForgeBridge();
  return view.createHistory();
}

export async function fetchForgeViewContext(): Promise<ConfluencePageContext | null> {
  try {
    const { view } = await loadForgeBridge();
    const viewContext = await view.getContext();
    const extension = (
      viewContext as { extension?: Record<string, unknown> } | null
    )?.extension;
    if (!viewContext) {
      return null;
    }
    return {
      contentId: (extension?.content as { id?: string } | undefined)?.id,
      contentType: (extension?.content as { type?: string } | undefined)?.type,
      contentSubtype: (
        extension?.content as { subtype?: string } | undefined
      )?.subtype,
      spaceId: (extension?.space as { id?: string } | undefined)?.id,
      spaceKey: (extension?.space as { key?: string } | undefined)?.key,
      location: extension?.location as string | undefined,
      extensionType: extension?.type as string | undefined,
      siteUrl: (viewContext as { siteUrl?: string }).siteUrl,
      moduleKey: (viewContext as { moduleKey?: string }).moduleKey,
    };
  } catch {
    return null;
  }
}

export async function navigateToGlobalWorkspace(options?: {
  pageId?: string | null;
  section?: WorkspaceSectionId;
}): Promise<{ ok: boolean; errorMessage?: string }> {
  const path = buildGlobalPageModulePath(
    options?.pageId ?? null,
    options?.section ?? 'overview',
  );
  try {
    const { router, view } = await loadForgeBridge();
    await router.navigate({
      target: 'module',
      moduleKey: GLOBAL_PAGE_MODULE_KEY,
      ...(path ? { path } : {}),
    });
    await view.close().catch(() => undefined);
    return { ok: true };
  } catch (error) {
    if (isOutsideForgeHostError(error) && typeof window !== 'undefined') {
      const targetUrl = `./global.html${path}`;
      window.location.assign(targetUrl);
      return { ok: true };
    }
    return {
      ok: false,
      errorMessage:
        error instanceof Error
          ? error.message
          : 'Unable to navigate to the PRD Lenses global workspace.',
    };
  }
}

export async function fetchSavedAnalysis(
  request?: PrdTargetRequest,
): Promise<SavedAnalysisResult> {
  try {
    return await invoke('getSavedAnalysis', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: true,
        analysis: null,
        context: null,
      };
    }

    return {
      ok: false,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve saved requirements analysis from Forge resolver.',
        retryable: true,
      },
    };
  }
}

export async function triggerPrdAnalysis(
  request?: AnalysePrdRequest,
): Promise<AnalysePrdResult> {
  try {
    return await invoke('analysePrd', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        savedAnalysis: null,
        page: null,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message:
            'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to analyse its PRD.',
          retryable: false,
        },
      };
    }

    return {
      ok: false,
      savedAnalysis: null,
      page: null,
      context: null,
      error: {
        code: 'AI_UNAVAILABLE',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to communicate with the Forge backend resolver during analysis.',
        retryable: true,
      },
    };
  }
}

export async function fetchAnalysisStatus(
  request?: PrdTargetRequest,
): Promise<AnalysisStatusResult> {
  try {
    return await invoke('getAnalysisStatus', request);
  } catch (error) {
    return {
      ok: false,
      savedAnalysis: null,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to check background analysis status.',
        retryable: true,
      },
    };
  }
}

export async function fetchSavedIntelligence(
  request?: PrdTargetRequest,
): Promise<SavedIntelligenceResult> {
  try {
    return await invoke('getSavedIntelligence', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: true,
        intelligence: null,
        history: [],
        currentExtractionId: null,
        extractionPageVersion: null,
        context: null,
      };
    }

    return {
      ok: false,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve saved requirements intelligence from Forge resolver.',
        retryable: true,
      },
    };
  }
}

export async function triggerIntelligenceAnalysis(
  request?: AnalyseIntelligenceRequest,
): Promise<AnalyseIntelligenceResult> {
  try {
    return await invoke('analyseIntelligence', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        savedIntelligence: null,
        history: [],
        page: null,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message:
            'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to analyse requirements.',
          retryable: false,
        },
      };
    }

    return {
      ok: false,
      savedIntelligence: null,
      history: [],
      page: null,
      context: null,
      error: {
        code: 'AI_UNAVAILABLE',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to communicate with the Forge backend resolver during intelligence analysis.',
        retryable: true,
      },
    };
  }
}

export async function fetchIntelligenceStatus(
  request?: PrdTargetRequest,
): Promise<IntelligenceStatusResult> {
  try {
    return await invoke('getIntelligenceStatus', request);
  } catch (error) {
    return {
      ok: false,
      savedIntelligence: null,
      history: [],
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to check requirements intelligence job status.',
        retryable: true,
      },
    };
  }
}

export async function updateIntelligenceFindingStatus(
  request: UpdateFindingStatusRequest,
): Promise<UpdateFindingStatusResult> {
  try {
    return await invoke('updateFindingStatus', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message:
            'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to update findings.',
          retryable: false,
        },
      };
    }

    return {
      ok: false,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to save finding decision to Forge storage.',
        retryable: true,
      },
    };
  }
}

export async function fetchIntelligenceVersion(
  request: GetIntelligenceVersionRequest,
): Promise<GetIntelligenceVersionResult> {
  try {
    return await invoke('getIntelligenceVersion', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve requested intelligence version.',
        retryable: true,
      },
    };
  }
}

export async function fetchSavedEngineeringSpec(
  request?: PrdTargetRequest,
): Promise<SavedEngineeringSpecResult> {
  try {
    return await invoke('getSavedEngineeringSpec', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: true,
        specification: null,
        history: [],
        currentExtractionId: null,
        extractionPageVersion: null,
        currentIntelligenceAnalysisId: null,
        intelligencePageVersion: null,
        intelligenceExtractionId: null,
        unresolvedHighSeverityCount: 0,
        context: null,
      };
    }

    return {
      ok: false,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve saved engineering specification from Forge resolver.',
        retryable: true,
      },
    };
  }
}

export async function triggerGenerateEngineeringSpec(
  request?: GenerateEngineeringSpecRequest,
): Promise<GenerateEngineeringSpecResult> {
  try {
    return await invoke('generateEngineeringSpec', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        savedSpecification: null,
        history: [],
        page: null,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message:
            'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to generate an Engineering Specification.',
          retryable: false,
        },
      };
    }

    return {
      ok: false,
      savedSpecification: null,
      history: [],
      page: null,
      context: null,
      error: {
        code: 'AI_UNAVAILABLE',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to communicate with the Forge backend resolver during Engineering Specification generation.',
        retryable: true,
      },
    };
  }
}

export async function fetchEngineeringSpecStatus(
  request?: PrdTargetRequest,
): Promise<EngineeringSpecStatusResult> {
  try {
    return await invoke('getEngineeringSpecStatus', request);
  } catch (error) {
    return {
      ok: false,
      savedSpecification: null,
      history: [],
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to check Engineering Specification generation job status.',
        retryable: true,
      },
    };
  }
}

export async function editEngineeringSpecItem(
  request: EditEngineeringSpecItemRequest,
): Promise<EditEngineeringSpecItemResult> {
  try {
    return await invoke('editEngineeringSpecItem', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message:
            'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to edit the specification.',
          retryable: false,
        },
      };
    }

    return {
      ok: false,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to save engineering specification item edit.',
        retryable: true,
      },
    };
  }
}

export async function decideEngineeringRecommendation(
  request: DecideEngineeringRecommendationRequest,
): Promise<DecideEngineeringRecommendationResult> {
  try {
    return await invoke('decideEngineeringRecommendation', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message:
            'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to record recommendation decisions.',
          retryable: false,
        },
      };
    }

    return {
      ok: false,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to save recommendation decision.',
        retryable: true,
      },
    };
  }
}

export async function upsertEngineeringClarification(
  request: UpsertEngineeringClarificationRequest,
): Promise<UpsertEngineeringClarificationResult> {
  try {
    return await invoke('upsertEngineeringClarification', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message:
            'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to save engineering clarifications.',
          retryable: false,
        },
      };
    }

    return {
      ok: false,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to save engineering clarification.',
        retryable: true,
      },
    };
  }
}

export async function updateEngineeringSpecReview(
  request: UpdateEngineeringSpecReviewRequest,
): Promise<UpdateEngineeringSpecReviewResult> {
  try {
    return await invoke('updateEngineeringSpecReview', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message:
            'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to update review status.',
          retryable: false,
        },
      };
    }

    return {
      ok: false,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to update engineering specification review status.',
        retryable: true,
      },
    };
  }
}

export async function fetchEngineeringSpecVersion(
  request: GetEngineeringSpecVersionRequest,
): Promise<GetEngineeringSpecVersionResult> {
  try {
    return await invoke('getEngineeringSpecVersion', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve requested engineering specification version.',
        retryable: true,
      },
    };
  }
}

export async function fetchEngineeringPublicationStatus(
  request?: PrdTargetRequest,
): Promise<GetEngineeringPublicationStatusResult> {
  try {
    return await invoke('getEngineeringPublicationStatus', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        publication: null,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message:
            'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to inspect publication status.',
          retryable: false,
        },
      };
    }

    return {
      ok: false,
      publication: null,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve Confluence publication status from Forge resolver.',
        retryable: true,
      },
    };
  }
}

export async function publishEngineeringSpecToConfluence(
  request?: PublishEngineeringSpecRequest,
): Promise<PublishEngineeringSpecResult> {
  try {
    return await invoke('publishEngineeringSpec', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        publication: null,
        effectiveStatus: 'not_published',
        eligibility: null,
        page: null,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message:
            'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to publish.',
          retryable: false,
        },
      };
    }

    return {
      ok: false,
      publication: null,
      effectiveStatus: 'failed',
      eligibility: null,
      page: null,
      context: null,
      error: {
        code: 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to communicate with Forge resolver during Confluence publishing.',
        retryable: true,
      },
    };
  }
}

export async function updatePublishedEngineeringSpecInConfluence(
  request?: UpdatePublishedEngineeringSpecRequest,
): Promise<PublishEngineeringSpecResult> {
  try {
    return await invoke('updatePublishedEngineeringSpec', request);
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        publication: null,
        effectiveStatus: 'not_published',
        eligibility: null,
        page: null,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message:
            'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to update published pages.',
          retryable: false,
        },
      };
    }

    return {
      ok: false,
      publication: null,
      effectiveStatus: 'published',
      eligibility: null,
      page: null,
      context: null,
      error: {
        code: 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to communicate with Forge resolver while updating published Confluence page.',
        retryable: true,
      },
    };
  }
}

export async function openPublishedConfluencePage(url: string): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return;
  }
  try {
    const { router } = await loadForgeBridge();
    await router.open(parsed.toString());
  } catch {
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
    }
  }
}
