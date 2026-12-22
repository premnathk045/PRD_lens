import type { makeInvoke as MakeInvokeFn } from '@forge/bridge';
import { buildGlobalPageModulePath } from '../routing/workspaceRouting';
import {
  DEFAULT_GEMINI_MODEL,
  GLOBAL_PAGE_MODULE_KEY,
  ROVO_AGENT_KEY,
  ROVO_AGENT_NAME,
  SUPPORTED_GEMINI_MODEL_OPTIONS,
  type AnalyseIntelligenceRequest,
  type AnalyseIntelligenceResult,
  type AnalysePrdRequest,
  type AnalysePrdResult,
  type AnalysisStatusResult,
  type AnalyzeJiraChangeImpactResult,
  type AppHealthStatus,
  type ApplyApprovedJiraUpdatesRequest,
  type ApplyApprovedJiraUpdatesResult,
  type BulkUpdateWorkItemReviewRequest,
  type CheckJiraProjectKeyRequest,
  type CheckJiraProjectKeyResult,
  type ConfluencePageContext,
  type CreateJiraIssuesRequest,
  type CreateJiraIssuesResult,
  type CreateJiraProjectRequest,
  type CreateJiraProjectResult,
  type CurrentPageResult,
  type DecideDesignRecommendationRequest,
  type DecideDesignRecommendationResult,
  type DecideEngineeringRecommendationRequest,
  type DecideEngineeringRecommendationResult,
  type DecideJiraImpactProposalRequest,
  type DecideJiraImpactProposalResult,
  type DecideQaRecommendationRequest,
  type DecideQaRecommendationResult,
  type DeliveryPlanStatusResult,
  type DesignSpecStatusResult,
  type DisconnectJiraProjectRequest,
  type DisconnectJiraProjectResult,
  type DiscoverJiraProjectsRequest,
  type DiscoverJiraProjectsResult,
  type EditDesignSpecItemRequest,
  type EditDesignSpecItemResult,
  type EditEngineeringSpecItemRequest,
  type EditEngineeringSpecItemResult,
  type EditQaSpecItemRequest,
  type EditQaSpecItemResult,
  type EngineeringSpecStatusResult,
  type GenerateDesignSpecRequest,
  type GenerateDesignSpecResult,
  type GenerateDeliveryPlanRequest,
  type GenerateDeliveryPlanResult,
  type GenerateEngineeringSpecRequest,
  type GenerateEngineeringSpecResult,
  type GenerateQaSpecRequest,
  type GenerateQaSpecResult,
  type GetAiSettingsResult,
  type GetAiUsageDashboardResult,
  type GetDeliveryPlanVersionRequest,
  type GetDeliveryPlanVersionResult,
  type GetDesignSpecVersionResult,
  type GetEngineeringPublicationStatusResult,
  type GetEngineeringSpecVersionRequest,
  type GetEngineeringSpecVersionResult,
  type GetIntelligenceVersionRequest,
  type GetIntelligenceVersionResult,
  type GetJiraChangeImpactResult,
  type GetJiraConnectionStatusResult,
  type GetJiraProjectCreationOptionsResult,
  type GetJiraProjectCreationStateResult,
  type GetJiraProjectMetadataRequest,
  type GetJiraProjectMetadataResult,
  type GetJiraTraceabilityResult,
  type GetLauncherSummaryResult,
  type GetPrdExecutionGraphResult,
  type GetQaSpecVersionResult,
  type GetSavedDeliveryPlanResult,
  type IntelligenceStatusResult,
  type ListSelectablePrdsRequest,
  type ListSelectablePrdsResult,
  type PlaceholderSection,
  type PrdLensesResolverDefs,
  type PrdTargetRequest,
  type WorkspaceBundleResult,
  type PublishEngineeringSpecRequest,
  type PublishEngineeringSpecResult,
  type QaSpecStatusResult,
  type RefreshJiraIssueStatusesResult,
  type RetryJiraProjectSetupResult,
  type ResolveDesignOpenQuestionRequest,
  type ResolveDesignOpenQuestionResult,
  type ResolveQaOpenQuestionRequest,
  type ResolveQaOpenQuestionResult,
  type SaveAiSettingsRequest,
  type SaveAiSettingsResult,
  type SaveJiraProjectAssociationRequest,
  type SaveJiraProjectAssociationResult,
  type SaveJiraProjectDraftRequest,
  type SaveJiraProjectDraftResult,
  type SearchJiraProjectLeadsRequest,
  type SearchJiraProjectLeadsResult,
  type SavedAnalysisResult,
  type ValidateJiraProjectCreationRequest,
  type ValidateJiraProjectCreationResult,
  type UpdateDeliveryWorkItemRequest,
  type UpdateDeliveryWorkItemResult,
  type SavedDesignSpecResult,
  type SavedEngineeringSpecResult,
  type SavedIntelligenceResult,
  type SavedQaSpecResult,
  type UpdateDesignSpecReviewResult,
  type UpdateEngineeringSpecReviewRequest,
  type UpdateEngineeringSpecReviewResult,
  type UpdateFindingStatusRequest,
  type UpdateFindingStatusResult,
  type UpdatePublishedEngineeringSpecRequest,
  type UpdateQaSpecReviewResult,
  type UpsertDesignClarificationResult,
  type UpsertEngineeringClarificationRequest,
  type UpsertEngineeringClarificationResult,
  type UpsertQaClarificationResult,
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
    subtitle: 'Engineering, Design & QA lenses active',
    status: 'active',
    plannedCapability:
      'Generate coordinated, traceable Engineering, Design, and QA Specifications with evidence classification, cross-lens links, and human review.',
  },
  {
    id: 'generated-documents',
    title: 'Generated Documents',
    subtitle: 'Engineering, Design & QA Confluence publishing',
    status: 'active',
    plannedCapability:
      'Publish and update approved Engineering, Design, and QA Specification child pages in Confluence with traceability and history.',
  },
  {
    id: 'dependencies',
    title: 'Dependencies',
    subtitle: 'Jira delivery plan, traceability & change impact',
    status: 'active',
    plannedCapability:
      'Generate unified delivery plans from approved team lenses, create traceable Jira issues, and review PRD change impacts.',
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
        confluence: 'placeholder',
        jira: 'placeholder',
        ai: 'placeholder',
        storage: 'placeholder',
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
export async function fetchLensOriginalSpecification(
  request: {
    pageId?: string;
    lens: 'engineering' | 'design' | 'qa';
    specificationId: string;
  },
) {
  try {
    return await invoke('getLensOriginalSpecification', request);
  } catch {
    return {
      ok: false as const,
      error: {
        code: 'STORAGE_ERROR' as const,
        message: 'Unable to retrieve original AI specification baseline.',
        retryable: true,
      },
    };
  }
}

export async function fetchWorkspaceBundle(
  request?: PrdTargetRequest,
): Promise<WorkspaceBundleResult> {
  try {
    return await invoke('getWorkspaceBundle', request);
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to load workspace data from Forge backend.',
        retryable: true,
      },
    };
  }
}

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

async function invokeLensMutation<T>(
  fn: () => Promise<T>,
  outsideHostMessage: string,
  fallbackErrorMessage: string,
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: false,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message: outsideHostMessage,
          retryable: false,
        },
      } as T;
    }
    return {
      ok: false,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message: error instanceof Error ? error.message : fallbackErrorMessage,
        retryable: true,
      },
    } as T;
  }
}

// ============================================================================
// Phase 7: Design Lens Bridge Functions
// ============================================================================

export async function fetchSavedDesignSpec(
  request?: PrdTargetRequest,
): Promise<SavedDesignSpecResult> {
  try {
    return await invoke('getSavedDesignSpec', request);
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
        currentEngineeringSpecId: null,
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
            : 'Unable to retrieve saved Design Specification from Forge resolver.',
        retryable: true,
      },
    };
  }
}

export async function triggerGenerateDesignSpec(
  request?: GenerateDesignSpecRequest,
): Promise<GenerateDesignSpecResult> {
  try {
    return await invoke('generateDesignSpec', request);
  } catch (error) {
    return {
      ok: false,
      savedSpecification: null,
      history: [],
      page: null,
      context: null,
      error: isOutsideForgeHostError(error)
        ? {
            code: 'MISSING_PAGE_CONTEXT',
            message:
              'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to generate a Design Specification.',
            retryable: false,
          }
        : {
            code: 'AI_UNAVAILABLE',
            message:
              error instanceof Error
                ? error.message
                : 'Failed to communicate with the Forge backend resolver during Design Specification generation.',
            retryable: true,
          },
    };
  }
}

export async function fetchDesignSpecStatus(
  request?: PrdTargetRequest,
): Promise<DesignSpecStatusResult> {
  try {
    return await invoke('getDesignSpecStatus', request);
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
            : 'Failed to check Design Specification generation job status.',
        retryable: true,
      },
    };
  }
}

export function editDesignSpecItem(
  request: EditDesignSpecItemRequest,
): Promise<EditDesignSpecItemResult> {
  return invokeLensMutation(
    () => invoke('editDesignSpecItem', request),
    'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to edit the Design Specification.',
    'Unable to save Design Specification item edit.',
  );
}

export function decideDesignRecommendation(
  request: DecideDesignRecommendationRequest,
): Promise<DecideDesignRecommendationResult> {
  return invokeLensMutation(
    () => invoke('decideDesignRecommendation', request),
    'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to record recommendation decisions.',
    'Unable to save Design recommendation decision.',
  );
}

export function resolveDesignOpenQuestion(
  request: ResolveDesignOpenQuestionRequest,
): Promise<ResolveDesignOpenQuestionResult> {
  return invokeLensMutation(
    () => invoke('resolveDesignOpenQuestion', request),
    'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to resolve open questions.',
    'Unable to update open design question.',
  );
}

export function upsertDesignClarification(
  request: UpsertEngineeringClarificationRequest,
): Promise<UpsertDesignClarificationResult> {
  return invokeLensMutation(
    () => invoke('upsertDesignClarification', request),
    'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to save clarifications.',
    'Unable to save Design clarification.',
  );
}

export function updateDesignSpecReview(
  request: UpdateEngineeringSpecReviewRequest,
): Promise<UpdateDesignSpecReviewResult> {
  return invokeLensMutation(
    () => invoke('updateDesignSpecReview', request),
    'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to update review status.',
    'Unable to update Design Specification review status.',
  );
}

export async function fetchDesignSpecVersion(
  request: GetEngineeringSpecVersionRequest,
): Promise<GetDesignSpecVersionResult> {
  try {
    return await invoke('getDesignSpecVersion', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve requested Design Specification version.',
        retryable: true,
      },
    };
  }
}

// ============================================================================
// Phase 7: QA Lens Bridge Functions
// ============================================================================

export async function fetchSavedQaSpec(
  request?: PrdTargetRequest,
): Promise<SavedQaSpecResult> {
  try {
    return await invoke('getSavedQaSpec', request);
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
        currentEngineeringSpecId: null,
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
            : 'Unable to retrieve saved QA Specification from Forge resolver.',
        retryable: true,
      },
    };
  }
}

export async function triggerGenerateQaSpec(
  request?: GenerateQaSpecRequest,
): Promise<GenerateQaSpecResult> {
  try {
    return await invoke('generateQaSpec', request);
  } catch (error) {
    return {
      ok: false,
      savedSpecification: null,
      history: [],
      page: null,
      context: null,
      error: isOutsideForgeHostError(error)
        ? {
            code: 'MISSING_PAGE_CONTEXT',
            message:
              'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to generate a QA Specification.',
            retryable: false,
          }
        : {
            code: 'AI_UNAVAILABLE',
            message:
              error instanceof Error
                ? error.message
                : 'Failed to communicate with the Forge backend resolver during QA Specification generation.',
            retryable: true,
          },
    };
  }
}

export async function fetchQaSpecStatus(
  request?: PrdTargetRequest,
): Promise<QaSpecStatusResult> {
  try {
    return await invoke('getQaSpecStatus', request);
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
            : 'Failed to check QA Specification generation job status.',
        retryable: true,
      },
    };
  }
}

export function editQaSpecItem(
  request: EditQaSpecItemRequest,
): Promise<EditQaSpecItemResult> {
  return invokeLensMutation(
    () => invoke('editQaSpecItem', request),
    'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to edit the QA Specification.',
    'Unable to save QA Specification item edit.',
  );
}

export function decideQaRecommendation(
  request: DecideQaRecommendationRequest,
): Promise<DecideQaRecommendationResult> {
  return invokeLensMutation(
    () => invoke('decideQaRecommendation', request),
    'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to record recommendation decisions.',
    'Unable to save QA recommendation decision.',
  );
}

export function resolveQaOpenQuestion(
  request: ResolveQaOpenQuestionRequest,
): Promise<ResolveQaOpenQuestionResult> {
  return invokeLensMutation(
    () => invoke('resolveQaOpenQuestion', request),
    'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to resolve open questions.',
    'Unable to update open QA question.',
  );
}

export function upsertQaClarification(
  request: UpsertEngineeringClarificationRequest,
): Promise<UpsertQaClarificationResult> {
  return invokeLensMutation(
    () => invoke('upsertQaClarification', request),
    'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to save clarifications.',
    'Unable to save QA clarification.',
  );
}

export function updateQaSpecReview(
  request: UpdateEngineeringSpecReviewRequest,
): Promise<UpdateQaSpecReviewResult> {
  return invokeLensMutation(
    () => invoke('updateQaSpecReview', request),
    'Running outside a Confluence host iframe. Open PRD Lenses from a Confluence page to update review status.',
    'Unable to update QA Specification review status.',
  );
}

export async function fetchQaSpecVersion(
  request: GetEngineeringSpecVersionRequest,
): Promise<GetQaSpecVersionResult> {
  try {
    return await invoke('getQaSpecVersion', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve requested QA Specification version.',
        retryable: true,
      },
    };
  }
}

// ============================================================================
// Phase 7: Design & QA Confluence Publishing Bridge Functions
// ============================================================================

export async function fetchDesignPublicationStatus(
  request?: PrdTargetRequest,
): Promise<GetEngineeringPublicationStatusResult> {
  try {
    return await invoke('getDesignPublicationStatus', request);
  } catch (error) {
    return {
      ok: false,
      publication: null,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve Design Confluence publication status.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function publishDesignSpecToConfluence(
  request?: PublishEngineeringSpecRequest,
): Promise<PublishEngineeringSpecResult> {
  try {
    return await invoke('publishDesignSpec', request);
  } catch (error) {
    return {
      ok: false,
      publication: null,
      effectiveStatus: isOutsideForgeHostError(error)
        ? 'not_published'
        : 'failed',
      eligibility: null,
      page: null,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to publish Design Specification to Confluence.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function updatePublishedDesignSpecInConfluence(
  request?: UpdatePublishedEngineeringSpecRequest,
): Promise<PublishEngineeringSpecResult> {
  try {
    return await invoke('updatePublishedDesignSpec', request);
  } catch (error) {
    return {
      ok: false,
      publication: null,
      effectiveStatus: isOutsideForgeHostError(error)
        ? 'not_published'
        : 'published',
      eligibility: null,
      page: null,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to update published Design Specification in Confluence.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function fetchQaPublicationStatus(
  request?: PrdTargetRequest,
): Promise<GetEngineeringPublicationStatusResult> {
  try {
    return await invoke('getQaPublicationStatus', request);
  } catch (error) {
    return {
      ok: false,
      publication: null,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve QA Confluence publication status.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function publishQaSpecToConfluence(
  request?: PublishEngineeringSpecRequest,
): Promise<PublishEngineeringSpecResult> {
  try {
    return await invoke('publishQaSpec', request);
  } catch (error) {
    return {
      ok: false,
      publication: null,
      effectiveStatus: isOutsideForgeHostError(error)
        ? 'not_published'
        : 'failed',
      eligibility: null,
      page: null,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to publish QA Specification to Confluence.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function updatePublishedQaSpecInConfluence(
  request?: UpdatePublishedEngineeringSpecRequest,
): Promise<PublishEngineeringSpecResult> {
  try {
    return await invoke('updatePublishedQaSpec', request);
  } catch (error) {
    return {
      ok: false,
      publication: null,
      effectiveStatus: isOutsideForgeHostError(error)
        ? 'not_published'
        : 'published',
      eligibility: null,
      page: null,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to update published QA Specification in Confluence.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function fetchJiraConnectionStatus(
  request?: PrdTargetRequest,
): Promise<GetJiraConnectionStatusResult> {
  try {
    return await invoke('getJiraConnectionStatus', request);
  } catch (error) {
    return {
      ok: false,
      association: null,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to verify Jira connection status.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function discoverJiraProjects(
  request?: DiscoverJiraProjectsRequest,
): Promise<DiscoverJiraProjectsResult> {
  try {
    return await invoke('discoverJiraProjects', request);
  } catch (error) {
    return {
      ok: false,
      site: null,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to discover accessible Jira projects.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function fetchJiraProjectMetadata(
  request: GetJiraProjectMetadataRequest,
): Promise<GetJiraProjectMetadataResult> {
  try {
    return await invoke('getJiraProjectMetadata', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to load Jira project issue types and permissions.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function saveJiraProjectAssociation(
  request: SaveJiraProjectAssociationRequest,
): Promise<SaveJiraProjectAssociationResult> {
  try {
    return await invoke('saveJiraProjectAssociation', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to save Jira project connection.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function disconnectJiraProject(
  request?: DisconnectJiraProjectRequest,
): Promise<DisconnectJiraProjectResult> {
  try {
    return await invoke('disconnectJiraProject', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to disconnect Jira project.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function fetchJiraProjectCreationState(
  request?: PrdTargetRequest,
): Promise<GetJiraProjectCreationStateResult> {
  try {
    return await invoke('getJiraProjectCreationState', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to load Jira project creation state.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function fetchJiraProjectCreationOptions(
  request?: PrdTargetRequest,
): Promise<GetJiraProjectCreationOptionsResult> {
  try {
    return await invoke('getJiraProjectCreationOptions', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to load Jira project creation options.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function searchJiraProjectLeads(
  request: SearchJiraProjectLeadsRequest,
): Promise<SearchJiraProjectLeadsResult> {
  try {
    return await invoke('searchJiraProjectLeads', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to search eligible Jira project leads.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function checkJiraProjectKey(
  request: CheckJiraProjectKeyRequest,
): Promise<CheckJiraProjectKeyResult> {
  try {
    return await invoke('checkJiraProjectKey', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to check Jira project key availability.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function saveJiraProjectDraft(
  request: SaveJiraProjectDraftRequest,
): Promise<SaveJiraProjectDraftResult> {
  try {
    return await invoke('saveJiraProjectDraft', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to save Jira project draft configuration.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function validateJiraProjectCreation(
  request: ValidateJiraProjectCreationRequest,
): Promise<ValidateJiraProjectCreationResult> {
  try {
    return await invoke('validateJiraProjectCreation', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to validate Jira project creation settings.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function createJiraProject(
  request: CreateJiraProjectRequest,
): Promise<CreateJiraProjectResult> {
  try {
    return await invoke('createJiraProject', request);
  } catch (error) {
    return {
      ok: false,
      record: null,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to create Jira project.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function retryJiraProjectSetup(
  request?: PrdTargetRequest,
): Promise<RetryJiraProjectSetupResult> {
  try {
    return await invoke('retryJiraProjectSetup', request);
  } catch (error) {
    return {
      ok: false,
      record: null,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to retry Jira project setup.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function fetchSavedDeliveryPlan(
  request?: PrdTargetRequest,
): Promise<GetSavedDeliveryPlanResult> {
  try {
    return await invoke('getSavedDeliveryPlan', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve saved Jira delivery plan.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function triggerGenerateDeliveryPlan(
  request?: GenerateDeliveryPlanRequest,
): Promise<GenerateDeliveryPlanResult> {
  try {
    return await invoke('generateDeliveryPlan', request);
  } catch (error) {
    return {
      ok: false,
      savedPlan: null,
      history: [],
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to start Jira delivery plan generation.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function fetchDeliveryPlanStatus(
  request?: PrdTargetRequest,
): Promise<DeliveryPlanStatusResult> {
  try {
    return await invoke('getDeliveryPlanStatus', request);
  } catch (error) {
    return {
      ok: false,
      savedPlan: null,
      history: [],
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to check delivery plan generation status.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function fetchDeliveryPlanVersion(
  request: GetDeliveryPlanVersionRequest,
): Promise<GetDeliveryPlanVersionResult> {
  try {
    return await invoke('getDeliveryPlanVersion', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to load requested delivery plan version.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function updateDeliveryWorkItem(
  request: UpdateDeliveryWorkItemRequest,
): Promise<UpdateDeliveryWorkItemResult> {
  try {
    return await invoke('updateDeliveryWorkItem', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to save work item updates.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function bulkUpdateWorkItemReview(
  request: BulkUpdateWorkItemReviewRequest,
): Promise<UpdateDeliveryWorkItemResult> {
  try {
    return await invoke('bulkUpdateWorkItemReview', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to update work item review status.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function createApprovedJiraIssues(
  request: CreateJiraIssuesRequest,
): Promise<CreateJiraIssuesResult> {
  try {
    return await invoke('createApprovedJiraIssues', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Failed to create approved work items in Jira.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function fetchJiraTraceability(
  request?: PrdTargetRequest,
): Promise<GetJiraTraceabilityResult> {
  try {
    return await invoke('getJiraTraceability', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve Jira traceability.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function refreshJiraIssueStatuses(
  request?: PrdTargetRequest,
): Promise<RefreshJiraIssueStatusesResult> {
  try {
    return await invoke('refreshJiraIssueStatuses', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to refresh live Jira issue statuses.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function fetchJiraChangeImpact(
  request?: PrdTargetRequest,
): Promise<GetJiraChangeImpactResult> {
  try {
    return await invoke('getJiraChangeImpact', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to check source change impact for Jira issues.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function analyzeJiraChangeImpact(
  request?: PrdTargetRequest,
): Promise<AnalyzeJiraChangeImpactResult> {
  try {
    return await invoke('analyzeJiraChangeImpact', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to analyze change impact on Jira issues.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function decideJiraImpactProposal(
  request: DecideJiraImpactProposalRequest,
): Promise<DecideJiraImpactProposalResult> {
  try {
    return await invoke('decideJiraImpactProposal', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to save review decision for impact proposal.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function applyApprovedJiraUpdates(
  request: ApplyApprovedJiraUpdatesRequest,
): Promise<ApplyApprovedJiraUpdatesResult> {
  try {
    return await invoke('applyApprovedJiraUpdates', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to apply approved updates to Jira.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export async function fetchPrdExecutionGraph(
  request?: PrdTargetRequest,
): Promise<GetPrdExecutionGraphResult> {
  try {
    return await invoke('getPrdExecutionGraph', request);
  } catch (error) {
    return {
      ok: false,
      context: null,
      error: {
        code: isOutsideForgeHostError(error)
          ? 'MISSING_PAGE_CONTEXT'
          : 'NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to load PRD Execution Map from Forge resolver.',
        retryable: !isOutsideForgeHostError(error),
      },
    };
  }
}

export interface OpenRovoCoordinatorInput {
  pageId: string;
  pageTitle: string;
  pageVersion: number;
  focusPrompt?: string;
}

export function sanitizeRovoPromptText(raw: string, maxLength: number): string {
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLength) {
    return cleaned;
  }
  return `${cleaned.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

/**
 * Builds a concise, safe initial prompt for the native Rovo sidebar.
 * Intentionally omits raw PRD body content and any sensitive configuration.
 */
export function buildRovoCoordinatorPrompt(input: OpenRovoCoordinatorInput): string {
  const safePageId = sanitizeRovoPromptText(input.pageId, 30);
  const safeTitle = sanitizeRovoPromptText(input.pageTitle, 120) || 'Selected PRD';
  const safeVersion = Number.isFinite(input.pageVersion) ? input.pageVersion : 1;
  const focus = input.focusPrompt
    ? ` ${sanitizeRovoPromptText(input.focusPrompt, 180)}`
    : ' Please review this PRD and help evaluate readiness, gaps, risks, or next steps.';
  return `PRD: "${safeTitle}" (pageId: ${safePageId}, v${safeVersion}).${focus}`;
}

export async function isRovoCoordinatorEnabled(): Promise<boolean> {
  try {
    const bridge = await loadForgeBridge();
    if (!bridge.rovo || typeof bridge.rovo.isEnabled !== 'function') {
      return false;
    }
    return Boolean(await bridge.rovo.isEnabled());
  } catch {
    return false;
  }
}

export type OpenRovoCoordinatorRequest =
  | ({ mode?: 'auto-submit' } & OpenRovoCoordinatorInput)
  | { mode: 'open-only' };

export async function openRovoCoordinator(
  request: OpenRovoCoordinatorRequest,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const bridge = await loadForgeBridge();
    if (!bridge.rovo || typeof bridge.rovo.open !== 'function') {
      return {
        ok: false,
        message: 'Rovo chat is not supported in this Confluence environment.',
      };
    }
    const enabled =
      typeof bridge.rovo.isEnabled === 'function'
        ? await bridge.rovo.isEnabled()
        : true;
    if (!enabled) {
      return {
        ok: false,
        message: 'Rovo is not enabled for this site or user.',
      };
    }

    if (request.mode === 'open-only') {
      await bridge.rovo.open({
        type: 'forge',
        agentKey: ROVO_AGENT_KEY,
        agentName: ROVO_AGENT_NAME,
      });
    } else {
      await bridge.rovo.open({
        type: 'forge',
        agentKey: ROVO_AGENT_KEY,
        agentName: ROVO_AGENT_NAME,
        prompt: buildRovoCoordinatorPrompt(request),
      });
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: isOutsideForgeHostError(error)
        ? 'Rovo Coordinator is available only when running inside Confluence.'
        : 'Unable to open the Rovo Coordinator sidebar right now.',
    };
  }
}

export async function fetchAiSettings(): Promise<GetAiSettingsResult> {
  try {
    return await invoke('getAiSettings');
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      return {
        ok: true,
        settings: {
          providerId: 'gemini',
          providerLabel: 'Google Gemini',
          isMock: false,
          isApiKeyConfigured: false,
          selectedModel: DEFAULT_GEMINI_MODEL,
          defaultModel: DEFAULT_GEMINI_MODEL,
          isUsingDefault: true,
          canPersist: false,
          supportedModels: SUPPORTED_GEMINI_MODEL_OPTIONS,
        },
      };
    }

    return {
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to load AI settings from Forge backend.',
        retryable: true,
      },
    };
  }
}

export async function saveAiSettings(
  request: SaveAiSettingsRequest,
): Promise<SaveAiSettingsResult> {
  try {
    return await invoke('saveAiSettings', request);
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to save AI settings to Forge backend.',
        retryable: true,
      },
    };
  }
}

export async function fetchAiUsageDashboard(): Promise<GetAiUsageDashboardResult> {
  try {
    return await invoke('getAiUsageDashboard');
  } catch (error) {
    if (isOutsideForgeHostError(error)) {
      const now = new Date();
      const monthId = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      const emptyTotals = {
        totalRequests: 0,
        successfulRequests: 0,
        failedRequests: 0,
        requestsWithTokenMetadata: 0,
        requestsWithoutTokenMetadata: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        thoughtsTokens: 0,
      };
      return {
        ok: true,
        usage: {
          schemaVersion: '1.0',
          currentMonthId: monthId,
          allTime: {
            periodId: 'all-time',
            label: 'All time',
            totals: emptyTotals,
            byModel: [],
            byFeature: [],
          },
          months: [
            {
              periodId: monthId,
              label: `${monthId} (UTC)`,
              totals: emptyTotals,
              byModel: [],
              byFeature: [],
            },
          ],
          recentEvents: [],
        },
      };
    }

    return {
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to load AI usage metrics from Forge backend.',
        retryable: true,
      },
    };
  }
}
