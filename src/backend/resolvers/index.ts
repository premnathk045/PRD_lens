import { randomUUID } from 'node:crypto';
import { getWorkspaceBundle } from '../services/workspaceBundleService';
import {
  prdExecutionGraphService,
} from '../services/PrdExecutionGraphService';
import { Queue } from '@forge/events';
import { z } from 'zod';
import { makeResolver } from '@forge/resolver';
import {
  getEngineeringSpecVersionRequestSchema,
  validateDecideEngineeringRecommendationRequest,
  validateEditEngineeringSpecItemRequest,
  validateUpdateEngineeringSpecReviewRequest,
  validateUpsertEngineeringClarificationRequest,
} from '../ai/schemas/engineeringSpecificationSchema';
import {
  getIntelligenceVersionRequestSchema,
  validateUpdateFindingStatusRequest,
} from '../ai/schemas/intelligenceSchema';
import {
  DEFAULT_ENG_SPEC_MAX_TOTAL_CHARS,
  getUnresolvedHighSeverityFindings,
} from '../ai/services/EngineeringSpecificationService';
import {
  DEFAULT_MAX_TOTAL_CHARS,
  formatPageForExtraction,
} from '../ai/services/RequirementsExtractionService';
import {
  DEFAULT_INTELLIGENCE_MAX_TOTAL_CHARS,
  deriveExtractionId,
} from '../ai/services/RequirementsIntelligenceService';
import {
  analysisRepository,
  AnalysisStorageError,
  type AnalysisRepository,
} from '../repositories/analysisRepository';
import { configRepository } from '../repositories/configRepository';
import {
  engineeringSpecificationRepository,
  EngineeringSpecStorageError,
  type EngineeringSpecificationRepository,
} from '../repositories/EngineeringSpecificationRepository';
import {
  IntelligenceStorageError,
  requirementsIntelligenceRepository,
  type RequirementsIntelligenceRepository,
} from '../repositories/RequirementsIntelligenceRepository';
import { aiService } from '../services/aiService';
import {
  confluencePublishingService,
  type ConfluencePublishingService,
} from '../services/ConfluencePublishingService';
import {
  confluenceService,
  type ConfluenceService,
} from '../services/confluenceService';
import { jiraService } from '../services/jiraService';
import {
  getPrdWorkflowSummary,
  listSelectablePrds,
  type PrdWorkspaceServiceDependencies,
} from '../services/prdWorkspaceService';
import {
  GLOBAL_PAGE_MODULE_KEY,
  type AnalyseIntelligenceRequest,
  type AnalyseIntelligenceResult,
  type AnalysePrdRequest,
  type AnalysePrdResult,
  type AnalysisJobRecord,
  type AnalysisStatusResult,
  type AppHealthStatus,
  type ConfluencePageContext,
  type ConfluencePageError,
  type CurrentPageResult,
  type DecideEngineeringRecommendationRequest,
  type DecideEngineeringRecommendationResult,
  type EditEngineeringSpecItemRequest,
  type EditEngineeringSpecItemResult,
  type EngineeringSpecError,
  type EngineeringSpecErrorCode,
  type EngineeringSpecHistoryEntry,
  type EngineeringSpecJobRecord,
  type EngineeringSpecStatusResult,
  type ExtractionError,
  type ExtractionErrorCode,
  type ForgeResolverContext,
  type GenerateEngineeringSpecRequest,
  type GenerateEngineeringSpecResult,
  type GetEngineeringPublicationStatusResult,
  type GetEngineeringSpecVersionRequest,
  type GetEngineeringSpecVersionResult,
  type GetIntelligenceVersionRequest,
  type GetIntelligenceVersionResult,
  type GetLauncherSummaryResult,
  type GetPrdExecutionGraphResult,
  type IntelligenceError,
  type IntelligenceErrorCode,
  type IntelligenceHistoryEntry,
  type IntelligenceJobRecord,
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
  type StoredEngineeringSpecification,
  type StoredPrdAnalysis,
  type StoredRequirementsIntelligence,
  type UpdateEngineeringSpecReviewRequest,
  type UpdateEngineeringSpecReviewResult,
  type UpdateFindingStatusRequest,
  type UpdateFindingStatusResult,
  type UpdatePublishedEngineeringSpecRequest,
  type UpsertEngineeringClarificationRequest,
  type UpsertEngineeringClarificationResult,
  type WorkspaceOverview,
} from '../types/index';
import type { AnalysisQueuePayload } from '../workers/analysisConsumer';
import {
  resolveDecideDesignRecommendation,
  resolveDecideQaRecommendation,
  resolveDesignSpecStatus,
  resolveEditDesignSpecItem,
  resolveEditQaSpecItem,
  resolveGenerateDesignSpec,
  resolveGenerateQaSpec,
  resolveGetDesignSpecVersion,
  resolveGetQaSpecVersion,
  resolveLensOriginalSpecification,
  resolveQaSpecStatus,
  resolveResolveDesignOpenQuestion,
  resolveResolveQaOpenQuestion,
  resolveSavedDesignSpec,
  resolveSavedQaSpec,
  resolveUpdateDesignSpecReview,
  resolveUpdateQaSpecReview,
  resolveUpsertDesignClarification,
  resolveUpsertQaClarification,
} from './teamLensResolvers';
import {
  resolveAnalyzeJiraChangeImpact,
  resolveApplyApprovedJiraUpdates,
  resolveBulkUpdateWorkItemReview,
  resolveCheckJiraProjectKey,
  resolveCreateApprovedJiraIssues,
  resolveCreateJiraProject,
  resolveDecideJiraImpactProposal,
  resolveDisconnectJiraProject,
  resolveDiscoverJiraProjects,
  resolveGenerateDeliveryPlan,
  resolveGetDeliveryPlanStatus,
  resolveGetDeliveryPlanVersion,
  resolveGetJiraChangeImpact,
  resolveGetJiraConnectionStatus,
  resolveGetJiraProjectCreationOptions,
  resolveGetJiraProjectCreationState,
  resolveGetJiraProjectMetadata,
  resolveGetJiraTraceability,
  resolveGetSavedDeliveryPlan,
  resolveRefreshJiraIssueStatuses,
  resolveRetryJiraProjectSetup,
  resolveSaveJiraProjectAssociation,
  resolveSaveJiraProjectDraft,
  resolveSearchJiraProjectLeads,
  resolveUpdateDeliveryWorkItem,
  resolveValidateJiraProjectCreation,
} from './jiraResolvers';

export {
  resolveAnalyzeJiraChangeImpact,
  resolveApplyApprovedJiraUpdates,
  resolveBulkUpdateWorkItemReview,
  resolveCheckJiraProjectKey,
  resolveCreateApprovedJiraIssues,
  resolveCreateJiraProject,
  resolveDecideJiraImpactProposal,
  resolveDisconnectJiraProject,
  resolveDiscoverJiraProjects,
  resolveGenerateDeliveryPlan,
  resolveGetDeliveryPlanStatus,
  resolveGetDeliveryPlanVersion,
  resolveGetJiraChangeImpact,
  resolveGetJiraConnectionStatus,
  resolveGetJiraProjectCreationOptions,
  resolveGetJiraProjectCreationState,
  resolveGetJiraProjectMetadata,
  resolveGetJiraTraceability,
  resolveGetSavedDeliveryPlan,
  resolveRefreshJiraIssueStatuses,
  resolveRetryJiraProjectSetup,
  resolveSaveJiraProjectAssociation,
  resolveSaveJiraProjectDraft,
  resolveSearchJiraProjectLeads,
  resolveUpdateDeliveryWorkItem,
  resolveValidateJiraProjectCreation,
  resolveDecideDesignRecommendation,
  resolveDecideQaRecommendation,
  resolveDesignSpecStatus,
  resolveEditDesignSpecItem,
  resolveEditQaSpecItem,
  resolveGenerateDesignSpec,
  resolveGenerateQaSpec,
  resolveGetDesignSpecVersion,
  resolveGetQaSpecVersion,
  resolveLensOriginalSpecification,
  resolveQaSpecStatus,
  resolveResolveDesignOpenQuestion,
  resolveResolveQaOpenQuestion,
  resolveSavedDesignSpec,
  resolveSavedQaSpec,
  resolveUpdateDesignSpecReview,
  resolveUpdateQaSpecReview,
  resolveUpsertDesignClarification,
  resolveUpsertQaClarification,
};

const APP_VERSION = '0.1.0';
export const ANALYSIS_QUEUE_NAME = 'prd-analysis-queue';
const STALE_JOB_TIMEOUT_MS = 320_000;

export interface AnalysisQueueClient {
  enqueue(payload: AnalysisQueuePayload): Promise<string>;
}

const defaultAnalysisQueueClient: AnalysisQueueClient = {
  async enqueue(payload: AnalysisQueuePayload): Promise<string> {
    const queue = new Queue({ key: ANALYSIS_QUEUE_NAME });
    const result = await queue.push({ body: payload });
    return result.jobId;
  },
};

const SCAFFOLD_SECTIONS: PlaceholderSection[] = [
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

function isJobActive<
  T extends Pick<AnalysisJobRecord, 'status' | 'updatedAt' | 'startedAt'>,
>(job: T | null): job is T {
  if (!job) {
    return false;
  }
  return job.status === 'pending' || job.status === 'running';
}

function isJobTimedOut(
  job: Pick<AnalysisJobRecord, 'updatedAt' | 'startedAt'>,
  nowMs = Date.now(),
): boolean {
  const updatedMs = Date.parse(job.updatedAt || job.startedAt);
  if (!Number.isFinite(updatedMs)) {
    return false;
  }
  return nowMs - updatedMs > STALE_JOB_TIMEOUT_MS;
}

export function buildHealthStatus(
  confluence: ConfluenceService = confluenceService,
): AppHealthStatus {
  const confluenceStatus = confluence.getModuleStatus();
  const jiraStatus = jiraService.getModuleStatus();
  const aiStatus = aiService.getModuleStatus();
  const storageStatus = configRepository.getModuleStatus();

  return {
    appName: 'PRD Lenses',
    appKey: 'prd-lenses',
    status: 'ok',
    version: APP_VERSION,
    timestamp: new Date().toISOString(),
    runtime: `node ${process.version}`,
    capabilities: {
      confluence: confluenceStatus.configured ? 'active' : 'placeholder',
      jira: jiraStatus.configured ? 'active' : 'placeholder',
      ai: aiStatus.configured ? 'active' : 'placeholder',
      storage: storageStatus.configured ? 'active' : 'placeholder',
    },
  };
}

export function buildWorkspaceOverview(
  resolverContext?: ForgeResolverContext,
  confluence: ConfluenceService = confluenceService,
): WorkspaceOverview {
  return {
    health: buildHealthStatus(confluence),
    context: confluence.extractContext(resolverContext?.extension, {
      siteUrl: resolverContext?.siteUrl,
      moduleKey: resolverContext?.moduleKey,
    }),
    sections: SCAFFOLD_SECTIONS,
  };
}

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

function mapPageErrorToExtractionError(
  pageError: ConfluencePageError,
): ExtractionError {
  const mappedCode: ExtractionErrorCode =
    pageError.code === 'MISSING_PAGE_CONTEXT'
      ? 'MISSING_PAGE_CONTEXT'
      : pageError.code === 'UNSUPPORTED_CONTENT_TYPE'
        ? 'UNSUPPORTED_CONTENT_TYPE'
        : 'CONFLUENCE_FETCH_FAILED';

  return {
    code: mappedCode,
    message: pageError.message,
    retryable: pageError.retryable,
    ...(typeof pageError.httpStatus === 'number'
      ? { httpStatus: pageError.httpStatus }
      : {}),
  };
}

export async function resolveCurrentPage(
  resolverContext?: ForgeResolverContext,
  confluence: ConfluenceService = confluenceService,
  payload?: PrdTargetRequest,
): Promise<CurrentPageResult> {
  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }
  return confluence.getCurrentPage(auth.context);
}

export async function resolveSavedAnalysis(
  resolverContext?: ForgeResolverContext,
  confluence: ConfluenceService = confluenceService,
  repository: AnalysisRepository = analysisRepository,
  payload?: PrdTargetRequest,
): Promise<SavedAnalysisResult> {
  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      context: auth.context,
      error: mapPageErrorToExtractionError(auth.error),
    };
  }

  // Verify the current user can view the target page in Confluence before reading Forge storage.
  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      context: pageResult.context,
      error: mapPageErrorToExtractionError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const [analysis, job] = await Promise.all([
      repository.getByPageId(page.id),
      repository.getJobByPageId(page.id),
    ]);

    const activeJob =
      isJobActive(job) && !isJobTimedOut(job) ? job : null;

    return {
      ok: true,
      analysis,
      activeJob,
      context,
    };
  } catch (error) {
    if (error instanceof AnalysisStorageError) {
      return {
        ok: false,
        context,
        error: error.toExtractionError(),
      };
    }
    return {
      ok: false,
      context,
      error: {
        code: 'STORAGE_ERROR',
        message: 'Unable to retrieve saved PRD analysis from Forge storage.',
        retryable: true,
      },
    };
  }
}

export interface AnalysePrdDependencies {
  confluence?: ConfluenceService;
  repository?: AnalysisRepository;
  queueClient?: AnalysisQueueClient;
}

export async function resolveAnalysePrd(
  resolverContext?: ForgeResolverContext,
  payload?: AnalysePrdRequest,
  deps: AnalysePrdDependencies = {},
): Promise<AnalysePrdResult> {
  const confluence = deps.confluence ?? confluenceService;
  const repository = deps.repository ?? analysisRepository;
  const queueClient = deps.queueClient ?? defaultAnalysisQueueClient;

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      error: mapPageErrorToExtractionError(auth.error),
      savedAnalysis: null,
      page: null,
      context: auth.context,
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);

  if ('error' in pageResult) {
    const pageError = pageResult.error;
    const contextPageId = pageResult.context?.contentId;
    let savedAnalysis: StoredPrdAnalysis | null = null;
    if (contextPageId) {
      try {
        savedAnalysis = await repository.getByPageId(contextPageId);
      } catch {
        savedAnalysis = null;
      }
    }

    const mappedCode =
      pageError.code === 'MISSING_PAGE_CONTEXT'
        ? 'MISSING_PAGE_CONTEXT'
        : pageError.code === 'UNSUPPORTED_CONTENT_TYPE'
          ? 'UNSUPPORTED_CONTENT_TYPE'
          : 'CONFLUENCE_FETCH_FAILED';

    return {
      ok: false,
      error: {
        code: mappedCode,
        message: pageError.message,
        retryable: pageError.retryable,
        ...(typeof pageError.httpStatus === 'number'
          ? { httpStatus: pageError.httpStatus }
          : {}),
      },
      savedAnalysis,
      page: null,
      context: pageResult.context,
    };
  }

  const { page, context } = pageResult;

  let existingAnalysis: StoredPrdAnalysis | null = null;
  let existingJob: AnalysisJobRecord | null = null;
  try {
    [existingAnalysis, existingJob] = await Promise.all([
      repository.getByPageId(page.id),
      repository.getJobByPageId(page.id),
    ]);
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof AnalysisStorageError
          ? error.toExtractionError()
          : {
              code: 'STORAGE_ERROR',
              message: 'Unable to check existing analysis in Forge storage.',
              retryable: true,
            },
      savedAnalysis: null,
      page,
      context,
    };
  }

  if (
    typeof payload?.expectedPageVersion === 'number' &&
    payload.expectedPageVersion !== page.version.number
  ) {
    return {
      ok: false,
      error: {
        code: 'VERSION_CONFLICT',
        message: `Confluence page updated from version ${payload.expectedPageVersion} to version ${page.version.number}. The latest page content has been loaded—click Analyse PRD again to analyse version ${page.version.number}.`,
        retryable: true,
      },
      savedAnalysis: existingAnalysis,
      page,
      context,
    };
  }

  if (
    !payload?.forceReanalyse &&
    existingAnalysis &&
    existingAnalysis.pageVersion === page.version.number
  ) {
    return {
      ok: true,
      status: 'completed',
      analysis: existingAnalysis,
      reusedCached: true,
      page,
      context,
    };
  }

  const formattedText = formatPageForExtraction(page);
  if (page.body.isEmpty || formattedText.length === 0) {
    return {
      ok: false,
      error: {
        code: 'EMPTY_PRD',
        retryable: false,
        message:
          'This Confluence page has no content to analyse. Add PRD content and refresh before running analysis.',
      },
      savedAnalysis: existingAnalysis,
      page,
      context,
    };
  }

  if (formattedText.length > DEFAULT_MAX_TOTAL_CHARS) {
    return {
      ok: false,
      error: {
        code: 'OVERSIZED_PRD',
        retryable: false,
        message: `This PRD is too large to analyse (${formattedText.length.toLocaleString()} characters; limit ${DEFAULT_MAX_TOTAL_CHARS.toLocaleString()}). Split it into smaller linked Confluence pages and try again.`,
      },
      savedAnalysis: existingAnalysis,
      page,
      context,
    };
  }

  // Reuse active in-flight job for the same version unless explicitly forced.
  if (
    !payload?.forceReanalyse &&
    isJobActive(existingJob) &&
    existingJob.pageVersion === page.version.number &&
    !isJobTimedOut(existingJob)
  ) {
    return {
      ok: true,
      status: 'pending',
      job: existingJob,
      savedAnalysis: existingAnalysis,
      page,
      context,
    };
  }

  const jobRunId = randomUUID();
  const timestamp = new Date().toISOString();
  const jobRecord: AnalysisJobRecord = {
    jobRunId,
    pageId: page.id,
    pageVersion: page.version.number,
    status: 'pending',
    startedAt: timestamp,
    updatedAt: timestamp,
  };

  try {
    await repository.saveJobInput(jobRunId, page);
    await repository.saveJob(jobRecord);
    await queueClient.enqueue({
      jobRunId,
      pageId: page.id,
      pageVersion: page.version.number,
    });
  } catch (error) {
    await repository.deleteJobInput(jobRunId);
    const extractionError =
      error instanceof AnalysisStorageError
        ? error.toExtractionError()
        : {
            code: 'AI_UNAVAILABLE' as const,
            message:
              'Unable to queue PRD analysis job for background processing. Please try again.',
            retryable: true,
          };

    return {
      ok: false,
      error: extractionError,
      savedAnalysis: existingAnalysis,
      page,
      context,
    };
  }

  return {
    ok: true,
    status: 'pending',
    job: jobRecord,
    savedAnalysis: existingAnalysis,
    page,
    context,
  };
}

export async function resolveAnalysisStatus(
  resolverContext?: ForgeResolverContext,
  confluence: ConfluenceService = confluenceService,
  repository: AnalysisRepository = analysisRepository,
  payload?: PrdTargetRequest,
): Promise<AnalysisStatusResult> {
  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      savedAnalysis: null,
      context: auth.context,
      error: mapPageErrorToExtractionError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      savedAnalysis: null,
      context: pageResult.context,
      error: mapPageErrorToExtractionError(pageResult.error),
    };
  }

  const { page, context } = pageResult;
  const pageId = page.id;

  try {
    const job = await repository.getJobByPageId(pageId);

    if (job && (job.status === 'pending' || job.status === 'running')) {
      if (isJobTimedOut(job)) {
        const timedOutJob: AnalysisJobRecord = {
          ...job,
          status: 'failed',
          updatedAt: new Date().toISOString(),
          error: {
            code: 'AI_TIMEOUT',
            message:
              'The background PRD analysis timed out before completing. Any previously saved analysis remains preserved—please try again.',
            retryable: true,
          },
        };
        await repository.saveJob(timedOutJob);
        const savedAnalysis = await repository.getByPageId(pageId);
        return {
          ok: true,
          job: timedOutJob,
          savedAnalysis,
          context,
        };
      }
      return {
        ok: true,
        job,
        savedAnalysis: null,
        context,
      };
    }

    const savedAnalysis = await repository.getByPageId(pageId);
    return {
      ok: true,
      job,
      savedAnalysis,
      context,
    };
  } catch (error) {
    return {
      ok: false,
      savedAnalysis: null,
      context,
      error:
        error instanceof AnalysisStorageError
          ? error.toExtractionError()
          : {
              code: 'STORAGE_ERROR',
              message: 'Unable to check analysis job status.',
              retryable: true,
            },
    };
  }
}

export interface IntelligenceResolverDependencies {
  confluence?: ConfluenceService;
  extractionRepository?: AnalysisRepository;
  intelligenceRepository?: RequirementsIntelligenceRepository;
  queueClient?: AnalysisQueueClient;
}

function mapPageErrorToIntelligenceError(
  pageError: Extract<CurrentPageResult, { ok: false }>['error'],
): IntelligenceError {
  const mappedCode: IntelligenceErrorCode =
    pageError.code === 'MISSING_PAGE_CONTEXT'
      ? 'MISSING_PAGE_CONTEXT'
      : pageError.code === 'UNSUPPORTED_CONTENT_TYPE'
        ? 'UNSUPPORTED_CONTENT_TYPE'
        : 'CONFLUENCE_FETCH_FAILED';

  return {
    code: mappedCode,
    message: pageError.message,
    retryable: pageError.retryable,
    ...(typeof pageError.httpStatus === 'number'
      ? { httpStatus: pageError.httpStatus }
      : {}),
  };
}

function toIntelligenceStorageError(
  error: unknown,
  fallbackMessage: string,
): IntelligenceError {
  if (error instanceof IntelligenceStorageError) {
    return error.toIntelligenceError();
  }
  if (error instanceof AnalysisStorageError) {
    return error.toExtractionError();
  }
  return {
    code: 'STORAGE_ERROR',
    message: fallbackMessage,
    retryable: true,
  };
}

export async function resolveSavedIntelligence(
  resolverContext?: ForgeResolverContext,
  deps: IntelligenceResolverDependencies = {},
  payload?: PrdTargetRequest,
): Promise<SavedIntelligenceResult> {
  const confluence = deps.confluence ?? confluenceService;
  const extractionRepo = deps.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      context: auth.context,
      error: mapPageErrorToIntelligenceError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      context: pageResult.context,
      error: mapPageErrorToIntelligenceError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const [savedExtraction, intelligence, history, job] = await Promise.all([
      extractionRepo.getByPageId(page.id),
      intelligenceRepo.getLatestByPageId(page.id),
      intelligenceRepo.getHistoryByPageId(page.id),
      intelligenceRepo.getJobByPageId(page.id),
    ]);

    const activeJob =
      isJobActive(job) && !isJobTimedOut(job) ? job : null;

    return {
      ok: true,
      intelligence,
      history,
      currentExtractionId: savedExtraction
        ? deriveExtractionId(savedExtraction)
        : null,
      extractionPageVersion: savedExtraction?.pageVersion ?? null,
      activeJob,
      context,
    };
  } catch (error) {
    return {
      ok: false,
      context,
      error: toIntelligenceStorageError(
        error,
        'Unable to retrieve saved requirements intelligence from Forge storage.',
      ),
    };
  }
}

export async function resolveAnalyseIntelligence(
  resolverContext?: ForgeResolverContext,
  payload?: AnalyseIntelligenceRequest,
  deps: IntelligenceResolverDependencies = {},
): Promise<AnalyseIntelligenceResult> {
  const confluence = deps.confluence ?? confluenceService;
  const extractionRepo = deps.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const queueClient = deps.queueClient ?? defaultAnalysisQueueClient;

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      error: mapPageErrorToIntelligenceError(auth.error),
      savedIntelligence: null,
      history: [],
      page: null,
      context: auth.context,
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);

  if ('error' in pageResult) {
    const contextPageId = pageResult.context?.contentId;
    let savedIntelligence: StoredRequirementsIntelligence | null = null;
    let history: IntelligenceHistoryEntry[] = [];
    if (contextPageId) {
      try {
        [savedIntelligence, history] = await Promise.all([
          intelligenceRepo.getLatestByPageId(contextPageId),
          intelligenceRepo.getHistoryByPageId(contextPageId),
        ]);
      } catch {
        savedIntelligence = null;
        history = [];
      }
    }

    return {
      ok: false,
      error: mapPageErrorToIntelligenceError(pageResult.error),
      savedIntelligence,
      history,
      page: null,
      context: pageResult.context,
    };
  }

  const { page, context } = pageResult;

  let savedExtraction: StoredPrdAnalysis | null = null;
  let savedIntelligence: StoredRequirementsIntelligence | null = null;
  let history: IntelligenceHistoryEntry[] = [];
  let existingJob: IntelligenceJobRecord | null = null;

  try {
    [savedExtraction, savedIntelligence, history, existingJob] =
      await Promise.all([
        extractionRepo.getByPageId(page.id),
        intelligenceRepo.getLatestByPageId(page.id),
        intelligenceRepo.getHistoryByPageId(page.id),
        intelligenceRepo.getJobByPageId(page.id),
      ]);
  } catch (error) {
    return {
      ok: false,
      error: toIntelligenceStorageError(
        error,
        'Unable to check saved extraction and intelligence state in Forge storage.',
      ),
      savedIntelligence: null,
      history: [],
      page,
      context,
    };
  }

  if (
    typeof payload?.expectedPageVersion === 'number' &&
    payload.expectedPageVersion !== page.version.number
  ) {
    return {
      ok: false,
      error: {
        code: 'VERSION_CONFLICT',
        message: `Confluence page updated from version ${payload.expectedPageVersion} to version ${page.version.number}. Refresh the source PRD and re-extract requirements before running Requirements Intelligence.`,
        retryable: true,
      },
      savedIntelligence,
      history,
      page,
      context,
    };
  }

  if (!savedExtraction) {
    return {
      ok: false,
      error: {
        code: 'EXTRACTION_REQUIRED',
        message:
          'Requirements must be extracted before running Requirements Intelligence. Run Analyse PRD in the Requirements Extraction section first.',
        retryable: false,
      },
      savedIntelligence,
      history,
      page,
      context,
    };
  }

  if (savedExtraction.pageVersion !== page.version.number) {
    return {
      ok: false,
      error: {
        code: 'STALE_EXTRACTION',
        message: `The saved Phase 3 extraction was generated from page v${savedExtraction.pageVersion}, while the current Confluence page is v${page.version.number}. Refresh and re-extract requirements before running Requirements Intelligence.`,
        retryable: false,
      },
      savedIntelligence,
      history,
      page,
      context,
    };
  }

  const currentExtractionId = deriveExtractionId(savedExtraction);
  if (
    payload?.expectedExtractionId &&
    payload.expectedExtractionId !== currentExtractionId
  ) {
    return {
      ok: false,
      error: {
        code: 'STALE_EXTRACTION',
        message:
          'A newer Phase 3 extraction was detected for this page. Refresh and click Analyse Requirements again.',
        retryable: true,
      },
      savedIntelligence,
      history,
      page,
      context,
    };
  }

  if (
    !payload?.forceReanalyse &&
    savedIntelligence &&
    savedIntelligence.source.extractionId === currentExtractionId &&
    savedIntelligence.source.pageVersion === page.version.number
  ) {
    return {
      ok: true,
      status: 'completed',
      intelligence: savedIntelligence,
      history,
      reusedCached: true,
      page,
      context,
    };
  }

  const formattedText = formatPageForExtraction(page);
  const combinedChars =
    JSON.stringify(savedExtraction.extraction).length + formattedText.length;
  if (combinedChars > DEFAULT_INTELLIGENCE_MAX_TOTAL_CHARS) {
    return {
      ok: false,
      error: {
        code: 'OVERSIZED_PRD',
        retryable: false,
        message: `The combined PRD and extracted requirements (${combinedChars.toLocaleString()} characters) exceed the intelligence analysis limit (${DEFAULT_INTELLIGENCE_MAX_TOTAL_CHARS.toLocaleString()}).`,
      },
      savedIntelligence,
      history,
      page,
      context,
    };
  }

  if (
    !payload?.forceReanalyse &&
    isJobActive(existingJob) &&
    existingJob.extractionId === currentExtractionId &&
    existingJob.pageVersion === page.version.number &&
    !isJobTimedOut(existingJob)
  ) {
    return {
      ok: true,
      status: 'pending',
      job: existingJob,
      savedIntelligence,
      history,
      page,
      context,
    };
  }

  const jobRunId = randomUUID();
  const timestamp = new Date().toISOString();
  const jobRecord: IntelligenceJobRecord = {
    jobRunId,
    pageId: page.id,
    pageVersion: page.version.number,
    extractionId: currentExtractionId,
    status: 'pending',
    startedAt: timestamp,
    updatedAt: timestamp,
  };

  try {
    await intelligenceRepo.saveJobInput(jobRunId, {
      page,
      expectedExtractionId: currentExtractionId,
      expectedExtractionPageVersion: savedExtraction.pageVersion,
    });
    await intelligenceRepo.saveJob(jobRecord);
    await queueClient.enqueue({
      jobType: 'intelligence',
      jobRunId,
      pageId: page.id,
      pageVersion: page.version.number,
      extractionId: currentExtractionId,
    });
  } catch (error) {
    await intelligenceRepo.deleteJobInput(jobRunId);
    const intelligenceError =
      error instanceof IntelligenceStorageError
        ? error.toIntelligenceError()
        : {
            code: 'AI_UNAVAILABLE' as const,
            message:
              'Unable to queue requirements intelligence job for background processing. Please try again.',
            retryable: true,
          };

    return {
      ok: false,
      error: intelligenceError,
      savedIntelligence,
      history,
      page,
      context,
    };
  }

  return {
    ok: true,
    status: 'pending',
    job: jobRecord,
    savedIntelligence,
    history,
    page,
    context,
  };
}

export async function resolveIntelligenceStatus(
  resolverContext?: ForgeResolverContext,
  deps: IntelligenceResolverDependencies = {},
  payload?: PrdTargetRequest,
): Promise<IntelligenceStatusResult> {
  const confluence = deps.confluence ?? confluenceService;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      savedIntelligence: null,
      history: [],
      context: auth.context,
      error: mapPageErrorToIntelligenceError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      savedIntelligence: null,
      history: [],
      context: pageResult.context,
      error: mapPageErrorToIntelligenceError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const job = await intelligenceRepo.getJobByPageId(page.id);

    if (job && (job.status === 'pending' || job.status === 'running')) {
      if (isJobTimedOut(job)) {
        const timedOutJob: IntelligenceJobRecord = {
          ...job,
          status: 'failed',
          updatedAt: new Date().toISOString(),
          error: {
            code: 'AI_TIMEOUT',
            message:
              'The background requirements intelligence analysis timed out before completing. Any previously saved analysis remains preserved—please try again.',
            retryable: true,
          },
        };
        await intelligenceRepo.saveJob(timedOutJob);
        const [savedIntelligence, history] = await Promise.all([
          intelligenceRepo.getLatestByPageId(page.id),
          intelligenceRepo.getHistoryByPageId(page.id),
        ]);
        return {
          ok: true,
          job: timedOutJob,
          savedIntelligence,
          history,
          context,
        };
      }
      return {
        ok: true,
        job,
        savedIntelligence: null,
        history: [],
        context,
      };
    }

    const [savedIntelligence, history] = await Promise.all([
      intelligenceRepo.getLatestByPageId(page.id),
      intelligenceRepo.getHistoryByPageId(page.id),
    ]);

    return {
      ok: true,
      job,
      savedIntelligence,
      history,
      context,
    };
  } catch (error) {
    return {
      ok: false,
      savedIntelligence: null,
      history: [],
      context,
      error: toIntelligenceStorageError(
        error,
        'Unable to check requirements intelligence job status.',
      ),
    };
  }
}

export async function resolveUpdateFindingStatus(
  resolverContext: ForgeResolverContext | undefined,
  payload: UpdateFindingStatusRequest | undefined,
  deps: IntelligenceResolverDependencies = {},
): Promise<UpdateFindingStatusResult> {
  const confluence = deps.confluence ?? confluenceService;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;

  const validation = validateUpdateFindingStatusRequest(payload);
  if ('issues' in validation) {
    const context = confluence.extractContext(resolverContext?.extension, {
      siteUrl: resolverContext?.siteUrl,
      moduleKey: resolverContext?.moduleKey,
    });
    return {
      ok: false,
      context,
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid finding update payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      context: auth.context,
      error: mapPageErrorToIntelligenceError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      context: pageResult.context,
      error: mapPageErrorToIntelligenceError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const updated = await intelligenceRepo.updateFindingStatus({
      pageId: page.id,
      analysisId: validation.data.analysisId,
      findingId: validation.data.findingId,
      status: validation.data.status,
      note: validation.data.note,
    });

    return {
      ok: true,
      intelligence: updated.intelligence,
      history: updated.history,
      context,
    };
  } catch (error) {
    return {
      ok: false,
      context,
      error: toIntelligenceStorageError(
        error,
        'Unable to update finding status in Forge storage.',
      ),
    };
  }
}

export async function resolveGetIntelligenceVersion(
  resolverContext: ForgeResolverContext | undefined,
  payload: GetIntelligenceVersionRequest | undefined,
  deps: IntelligenceResolverDependencies = {},
): Promise<GetIntelligenceVersionResult> {
  const confluence = deps.confluence ?? confluenceService;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;

  const parsed = getIntelligenceVersionRequestSchema.safeParse(payload);
  if (!parsed.success) {
    const context = confluence.extractContext(resolverContext?.extension, {
      siteUrl: resolverContext?.siteUrl,
      moduleKey: resolverContext?.moduleKey,
    });
    return {
      ok: false,
      context,
      error: {
        code: 'INVALID_INPUT',
        message: 'analysisId is required to load an intelligence version.',
        retryable: false,
      },
    };
  }

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      context: auth.context,
      error: mapPageErrorToIntelligenceError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      context: pageResult.context,
      error: mapPageErrorToIntelligenceError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const intelligence = await intelligenceRepo.getVersion(
      page.id,
      parsed.data.analysisId,
    );
    return {
      ok: true,
      intelligence,
      context,
    };
  } catch (error) {
    return {
      ok: false,
      context,
      error: toIntelligenceStorageError(
        error,
        'Unable to retrieve requested intelligence version from Forge storage.',
      ),
    };
  }
}

// ============================================================================
// Phase 5: Engineering Lens Specification Resolvers
// ============================================================================

export interface EngineeringSpecResolverDependencies {
  confluence?: ConfluenceService;
  extractionRepository?: AnalysisRepository;
  intelligenceRepository?: RequirementsIntelligenceRepository;
  engineeringSpecRepository?: EngineeringSpecificationRepository;
  queueClient?: AnalysisQueueClient;
}

function mapPageErrorToEngineeringSpecError(
  pageError: Extract<CurrentPageResult, { ok: false }>['error'],
): EngineeringSpecError {
  const mappedCode: EngineeringSpecErrorCode =
    pageError.code === 'MISSING_PAGE_CONTEXT'
      ? 'MISSING_PAGE_CONTEXT'
      : pageError.code === 'UNSUPPORTED_CONTENT_TYPE'
        ? 'UNSUPPORTED_CONTENT_TYPE'
        : 'CONFLUENCE_FETCH_FAILED';

  return {
    code: mappedCode,
    message: pageError.message,
    retryable: pageError.retryable,
    ...(typeof pageError.httpStatus === 'number'
      ? { httpStatus: pageError.httpStatus }
      : {}),
  };
}

function toEngineeringSpecStorageError(
  error: unknown,
  fallbackMessage: string,
): EngineeringSpecError {
  if (error instanceof EngineeringSpecStorageError) {
    return error.toEngineeringSpecError();
  }
  if (error instanceof IntelligenceStorageError) {
    return {
      code:
        error.code === 'ANALYSIS_NOT_FOUND' || error.code === 'FINDING_NOT_FOUND'
          ? 'STALE_INTELLIGENCE'
          : error.code,
      message: error.message,
      retryable: error.retryable,
    };
  }
  if (error instanceof AnalysisStorageError) {
    return error.toExtractionError();
  }
  return {
    code: 'STORAGE_ERROR',
    message: fallbackMessage,
    retryable: true,
  };
}

export async function resolveSavedEngineeringSpec(
  resolverContext?: ForgeResolverContext,
  deps: EngineeringSpecResolverDependencies = {},
  payload?: PrdTargetRequest,
): Promise<SavedEngineeringSpecResult> {
  const confluence = deps.confluence ?? confluenceService;
  const extractionRepo = deps.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      context: auth.context,
      error: mapPageErrorToEngineeringSpecError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      context: pageResult.context,
      error: mapPageErrorToEngineeringSpecError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const [
      savedExtraction,
      savedIntelligence,
      specification,
      history,
      job,
    ] = await Promise.all([
      extractionRepo.getByPageId(page.id),
      intelligenceRepo.getLatestByPageId(page.id),
      engSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }),
      engSpecRepo.getHistoryByPageId(page.id),
      engSpecRepo.getJobByPageId(page.id),
    ]);

    const activeJob =
      isJobActive(job) && !isJobTimedOut(job) ? job : null;
    const unresolvedHighSeverityCount = savedIntelligence
      ? getUnresolvedHighSeverityFindings(savedIntelligence).length
      : 0;

    return {
      ok: true,
      specification,
      history,
      currentExtractionId: savedExtraction
        ? deriveExtractionId(savedExtraction)
        : null,
      extractionPageVersion: savedExtraction?.pageVersion ?? null,
      currentIntelligenceAnalysisId: savedIntelligence?.analysisId ?? null,
      intelligencePageVersion: savedIntelligence?.source.pageVersion ?? null,
      intelligenceExtractionId: savedIntelligence?.source.extractionId ?? null,
      unresolvedHighSeverityCount,
      activeJob,
      context,
    };
  } catch (error) {
    return {
      ok: false,
      context,
      error: toEngineeringSpecStorageError(
        error,
        'Unable to retrieve saved engineering specification from Forge storage.',
      ),
    };
  }
}

export async function resolveGenerateEngineeringSpec(
  resolverContext?: ForgeResolverContext,
  payload?: GenerateEngineeringSpecRequest,
  deps: EngineeringSpecResolverDependencies = {},
): Promise<GenerateEngineeringSpecResult> {
  const confluence = deps.confluence ?? confluenceService;
  const extractionRepo = deps.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;
  const queueClient = deps.queueClient ?? defaultAnalysisQueueClient;

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      error: mapPageErrorToEngineeringSpecError(auth.error),
      savedSpecification: null,
      history: [],
      page: null,
      context: auth.context,
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    const contextPageId = pageResult.context?.contentId;
    let savedSpecification: StoredEngineeringSpecification | null = null;
    let history: EngineeringSpecHistoryEntry[] = [];
    if (contextPageId) {
      try {
        [savedSpecification, history] = await Promise.all([
          engSpecRepo.getLatestByPageId(contextPageId, { includeOriginal: false }),
          engSpecRepo.getHistoryByPageId(contextPageId),
        ]);
      } catch {
        savedSpecification = null;
        history = [];
      }
    }
    return {
      ok: false,
      error: mapPageErrorToEngineeringSpecError(pageResult.error),
      savedSpecification,
      history,
      page: null,
      context: pageResult.context,
    };
  }

  const { page, context } = pageResult;

  let savedExtraction: StoredPrdAnalysis | null = null;
  let savedIntelligence: StoredRequirementsIntelligence | null = null;
  let savedSpecification: StoredEngineeringSpecification | null = null;
  let history: EngineeringSpecHistoryEntry[] = [];
  let existingJob: EngineeringSpecJobRecord | null = null;

  try {
    [
      savedExtraction,
      savedIntelligence,
      savedSpecification,
      history,
      existingJob,
    ] = await Promise.all([
      extractionRepo.getByPageId(page.id),
      intelligenceRepo.getLatestByPageId(page.id),
      engSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }),
      engSpecRepo.getHistoryByPageId(page.id),
      engSpecRepo.getJobByPageId(page.id),
    ]);
  } catch (error) {
    return {
      ok: false,
      error: toEngineeringSpecStorageError(
        error,
        'Unable to verify saved extraction, intelligence, and engineering specification state.',
      ),
      savedSpecification: null,
      history: [],
      page,
      context,
    };
  }

  if (
    typeof payload?.expectedPageVersion === 'number' &&
    payload.expectedPageVersion !== page.version.number
  ) {
    return {
      ok: false,
      error: {
        code: 'VERSION_CONFLICT',
        message: `Confluence page updated from version ${payload.expectedPageVersion} to version ${page.version.number}. Refresh the source PRD, re-extract requirements, and update Requirements Intelligence before generating the Engineering Specification.`,
        retryable: true,
      },
      savedSpecification,
      history,
      page,
      context,
    };
  }

  if (!savedExtraction) {
    return {
      ok: false,
      error: {
        code: 'EXTRACTION_REQUIRED',
        message:
          'Complete Requirements Extraction (Phase 3) before generating an Engineering Specification.',
        retryable: false,
      },
      savedSpecification,
      history,
      page,
      context,
    };
  }

  if (savedExtraction.pageVersion !== page.version.number) {
    return {
      ok: false,
      error: {
        code: 'STALE_EXTRACTION',
        message: `Saved Phase 3 extraction is from page v${savedExtraction.pageVersion}, while the current Confluence PRD is v${page.version.number}. Refresh and re-extract requirements first.`,
        retryable: false,
      },
      savedSpecification,
      history,
      page,
      context,
    };
  }

  const currentExtractionId = deriveExtractionId(savedExtraction);
  if (
    payload?.expectedExtractionId &&
    payload.expectedExtractionId !== currentExtractionId
  ) {
    return {
      ok: false,
      error: {
        code: 'STALE_EXTRACTION',
        message:
          'A newer Phase 3 extraction was detected. Refresh the workspace and ensure Requirements Intelligence is up to date.',
        retryable: true,
      },
      savedSpecification,
      history,
      page,
      context,
    };
  }

  if (!savedIntelligence) {
    return {
      ok: false,
      error: {
        code: 'INTELLIGENCE_REQUIRED',
        message:
          'Complete Requirements Intelligence (Phase 4) before generating an Engineering Specification.',
        retryable: false,
      },
      savedSpecification,
      history,
      page,
      context,
    };
  }

  if (
    savedIntelligence.source.pageVersion !== page.version.number ||
    savedIntelligence.source.extractionId !== currentExtractionId ||
    (payload?.expectedIntelligenceAnalysisId &&
      payload.expectedIntelligenceAnalysisId !== savedIntelligence.analysisId)
  ) {
    return {
      ok: false,
      error: {
        code: 'STALE_INTELLIGENCE',
        message:
          'Saved Requirements Intelligence is stale or mismatched against the current PRD extraction. Re-run Requirements Intelligence before generating the Engineering Specification.',
        retryable: false,
      },
      savedSpecification,
      history,
      page,
      context,
    };
  }

  const unresolvedHighFindings =
    getUnresolvedHighSeverityFindings(savedIntelligence);
  const acknowledgedUnresolvedRisks = Boolean(
    payload?.acknowledgeUnresolvedRisks,
  );
  if (unresolvedHighFindings.length > 0 && !acknowledgedUnresolvedRisks) {
    return {
      ok: false,
      error: {
        code: 'HIGH_SEVERITY_ACKNOWLEDGEMENT_REQUIRED',
        message: `${unresolvedHighFindings.length} critical/high-severity Requirements Intelligence finding(s) remain unresolved. Explicitly acknowledge that these issues will be preserved as unresolved questions and risks before generating.`,
        retryable: true,
      },
      savedSpecification,
      history,
      page,
      context,
    };
  }

  if (
    !payload?.forceRegenerate &&
    savedSpecification &&
    savedSpecification.pageVersion === page.version.number &&
    savedSpecification.extractionId === currentExtractionId &&
    savedSpecification.intelligenceAnalysisId === savedIntelligence.analysisId
  ) {
    return {
      ok: true,
      status: 'completed',
      specification: savedSpecification,
      history,
      reusedCached: true,
      page,
      context,
    };
  }

  const formattedText = formatPageForExtraction(page);
  const combinedChars =
    JSON.stringify(savedExtraction.extraction).length +
    JSON.stringify(savedIntelligence.findings).length +
    JSON.stringify(savedSpecification?.clarifications ?? []).length +
    formattedText.length;

  if (combinedChars > DEFAULT_ENG_SPEC_MAX_TOTAL_CHARS) {
    return {
      ok: false,
      error: {
        code: 'OVERSIZED_PRD',
        retryable: false,
        message: `The combined PRD, extraction, and intelligence context (${combinedChars.toLocaleString()} characters) exceeds the Engineering Specification processing limit (${DEFAULT_ENG_SPEC_MAX_TOTAL_CHARS.toLocaleString()}).`,
      },
      savedSpecification,
      history,
      page,
      context,
    };
  }

  if (
    !payload?.forceRegenerate &&
    isJobActive(existingJob) &&
    existingJob.pageVersion === page.version.number &&
    existingJob.extractionId === currentExtractionId &&
    existingJob.intelligenceAnalysisId === savedIntelligence.analysisId &&
    !isJobTimedOut(existingJob)
  ) {
    return {
      ok: true,
      status: 'pending',
      job: existingJob,
      savedSpecification,
      history,
      page,
      context,
    };
  }

  const jobRunId = randomUUID();
  const timestamp = new Date().toISOString();
  const jobRecord: EngineeringSpecJobRecord = {
    jobRunId,
    pageId: page.id,
    pageVersion: page.version.number,
    extractionId: currentExtractionId,
    intelligenceAnalysisId: savedIntelligence.analysisId,
    status: 'pending',
    startedAt: timestamp,
    updatedAt: timestamp,
  };

  try {
    await engSpecRepo.saveJobInput(jobRunId, {
      page,
      expectedExtractionId: currentExtractionId,
      expectedIntelligenceAnalysisId: savedIntelligence.analysisId,
      expectedPageVersion: savedExtraction.pageVersion,
      acknowledgeUnresolvedRisks: acknowledgedUnresolvedRisks,
    });
    await engSpecRepo.saveJob(jobRecord);
    await queueClient.enqueue({
      jobType: 'engineering_spec',
      jobRunId,
      pageId: page.id,
      pageVersion: page.version.number,
      extractionId: currentExtractionId,
      intelligenceAnalysisId: savedIntelligence.analysisId,
    });
  } catch (error) {
    await engSpecRepo.deleteJobInput(jobRunId);
    const specError =
      error instanceof EngineeringSpecStorageError
        ? error.toEngineeringSpecError()
        : {
            code: 'AI_UNAVAILABLE' as const,
            message:
              'Unable to queue Engineering Specification generation job. Please try again.',
            retryable: true,
          };
    return {
      ok: false,
      error: specError,
      savedSpecification,
      history,
      page,
      context,
    };
  }

  return {
    ok: true,
    status: 'pending',
    job: jobRecord,
    savedSpecification,
    history,
    page,
    context,
  };
}

export async function resolveEngineeringSpecStatus(
  resolverContext?: ForgeResolverContext,
  deps: EngineeringSpecResolverDependencies = {},
  payload?: PrdTargetRequest,
): Promise<EngineeringSpecStatusResult> {
  const confluence = deps.confluence ?? confluenceService;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      savedSpecification: null,
      history: [],
      context: auth.context,
      error: mapPageErrorToEngineeringSpecError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      savedSpecification: null,
      history: [],
      context: pageResult.context,
      error: mapPageErrorToEngineeringSpecError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const job = await engSpecRepo.getJobByPageId(page.id);

    if (job && (job.status === 'pending' || job.status === 'running')) {
      if (isJobTimedOut(job)) {
        const timedOutJob: EngineeringSpecJobRecord = {
          ...job,
          status: 'failed',
          updatedAt: new Date().toISOString(),
          error: {
            code: 'AI_TIMEOUT',
            message:
              'Engineering Specification generation timed out before completing. Any previously saved specification remains preserved.',
            retryable: true,
          },
        };
        await engSpecRepo.saveJob(timedOutJob);
        const [savedSpecification, history] = await Promise.all([
          engSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }),
          engSpecRepo.getHistoryByPageId(page.id),
        ]);
        return {
          ok: true,
          job: timedOutJob,
          savedSpecification,
          history,
          context,
        };
      }
      return {
        ok: true,
        job,
        savedSpecification: null,
        history: [],
        context,
      };
    }

    const [savedSpecification, history] = await Promise.all([
      engSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }),
      engSpecRepo.getHistoryByPageId(page.id),
    ]);

    return {
      ok: true,
      job,
      savedSpecification,
      history,
      context,
    };
  } catch (error) {
    return {
      ok: false,
      savedSpecification: null,
      history: [],
      context,
      error: toEngineeringSpecStorageError(
        error,
        'Unable to check engineering specification generation status.',
      ),
    };
  }
}

export async function resolveEditEngineeringSpecItem(
  resolverContext: ForgeResolverContext | undefined,
  payload: EditEngineeringSpecItemRequest | undefined,
  deps: EngineeringSpecResolverDependencies = {},
): Promise<EditEngineeringSpecItemResult> {
  const confluence = deps.confluence ?? confluenceService;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;

  const validation = validateEditEngineeringSpecItemRequest(payload);
  if ('issues' in validation) {
    const context = confluence.extractContext(resolverContext?.extension, {
      siteUrl: resolverContext?.siteUrl,
      moduleKey: resolverContext?.moduleKey,
    });
    return {
      ok: false,
      context,
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid item edit payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      context: auth.context,
      error: mapPageErrorToEngineeringSpecError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      context: pageResult.context,
      error: mapPageErrorToEngineeringSpecError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const updated = await engSpecRepo.editItem({
      pageId: page.id,
      specificationId: validation.data.specificationId,
      sectionKey: validation.data.sectionKey,
      itemId: validation.data.itemId,
      title: validation.data.title,
      description: validation.data.description,
      rationale: validation.data.rationale,
      resetToOriginal: validation.data.resetToOriginal,
      actorAccountId: resolverContext?.accountId,
    });

    return {
      ok: true,
      specification: updated.specification,
      history: updated.history,
      context,
    };
  } catch (error) {
    return {
      ok: false,
      context,
      error: toEngineeringSpecStorageError(
        error,
        'Unable to persist engineering specification edit.',
      ),
    };
  }
}

export async function resolveDecideEngineeringRecommendation(
  resolverContext: ForgeResolverContext | undefined,
  payload: DecideEngineeringRecommendationRequest | undefined,
  deps: EngineeringSpecResolverDependencies = {},
): Promise<DecideEngineeringRecommendationResult> {
  const confluence = deps.confluence ?? confluenceService;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;

  const validation = validateDecideEngineeringRecommendationRequest(payload);
  if ('issues' in validation) {
    const context = confluence.extractContext(resolverContext?.extension, {
      siteUrl: resolverContext?.siteUrl,
      moduleKey: resolverContext?.moduleKey,
    });
    return {
      ok: false,
      context,
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid recommendation decision payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      context: auth.context,
      error: mapPageErrorToEngineeringSpecError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      context: pageResult.context,
      error: mapPageErrorToEngineeringSpecError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const updated = await engSpecRepo.decideRecommendation({
      pageId: page.id,
      specificationId: validation.data.specificationId,
      sectionKey: validation.data.sectionKey,
      itemId: validation.data.itemId,
      status: validation.data.status,
      note: validation.data.note,
      actorAccountId: resolverContext?.accountId,
    });

    return {
      ok: true,
      specification: updated.specification,
      history: updated.history,
      context,
    };
  } catch (error) {
    return {
      ok: false,
      context,
      error: toEngineeringSpecStorageError(
        error,
        'Unable to save recommendation decision.',
      ),
    };
  }
}

export async function resolveUpsertEngineeringClarification(
  resolverContext: ForgeResolverContext | undefined,
  payload: UpsertEngineeringClarificationRequest | undefined,
  deps: EngineeringSpecResolverDependencies = {},
): Promise<UpsertEngineeringClarificationResult> {
  const confluence = deps.confluence ?? confluenceService;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;

  const validation = validateUpsertEngineeringClarificationRequest(payload);
  if ('issues' in validation) {
    const context = confluence.extractContext(resolverContext?.extension, {
      siteUrl: resolverContext?.siteUrl,
      moduleKey: resolverContext?.moduleKey,
    });
    return {
      ok: false,
      context,
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid engineering clarification payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      context: auth.context,
      error: mapPageErrorToEngineeringSpecError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      context: pageResult.context,
      error: mapPageErrorToEngineeringSpecError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const cleanedFindingIds = validation.data.relatedFindingIds
      .map((id) => id.trim())
      .filter(Boolean);

    if (cleanedFindingIds.length > 0) {
      const targetSpec = await engSpecRepo.getVersion(
        page.id,
        validation.data.specificationId,
      );
      if (targetSpec) {
        const intel = await intelligenceRepo.getVersion(
          page.id,
          targetSpec.intelligenceAnalysisId,
        );
        if (intel) {
          const validFindingIds = new Set(intel.findings.map((f) => f.id));
          const unknownFindings = cleanedFindingIds.filter(
            (id) => !validFindingIds.has(id),
          );
          if (unknownFindings.length > 0) {
            return {
              ok: false,
              context,
              error: {
                code: 'INVALID_INPUT',
                message: `Unknown Phase 4 finding ID(s) in clarification: ${unknownFindings.join(', ')}`,
                retryable: false,
              },
            };
          }
        }
      }
    }

    const updated = await engSpecRepo.upsertClarification({
      pageId: page.id,
      specificationId: validation.data.specificationId,
      clarificationId: validation.data.clarificationId,
      title: validation.data.title,
      question: validation.data.question,
      answer: validation.data.answer,
      approvalStatus: validation.data.approvalStatus,
      relatedRequirementIds: validation.data.relatedRequirementIds,
      relatedFindingIds: cleanedFindingIds,
      actorAccountId: resolverContext?.accountId,
    });

    return {
      ok: true,
      specification: updated.specification,
      history: updated.history,
      context,
    };
  } catch (error) {
    return {
      ok: false,
      context,
      error: toEngineeringSpecStorageError(
        error,
        'Unable to save engineering clarification.',
      ),
    };
  }
}

export async function resolveUpdateEngineeringSpecReview(
  resolverContext: ForgeResolverContext | undefined,
  payload: UpdateEngineeringSpecReviewRequest | undefined,
  deps: EngineeringSpecResolverDependencies = {},
): Promise<UpdateEngineeringSpecReviewResult> {
  const confluence = deps.confluence ?? confluenceService;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;

  const validation = validateUpdateEngineeringSpecReviewRequest(payload);
  if ('issues' in validation) {
    const context = confluence.extractContext(resolverContext?.extension, {
      siteUrl: resolverContext?.siteUrl,
      moduleKey: resolverContext?.moduleKey,
    });
    return {
      ok: false,
      context,
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid review status update payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      context: auth.context,
      error: mapPageErrorToEngineeringSpecError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      context: pageResult.context,
      error: mapPageErrorToEngineeringSpecError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const updated = await engSpecRepo.updateReviewStatus({
      pageId: page.id,
      specificationId: validation.data.specificationId,
      status: validation.data.status,
      reviewNotes: validation.data.reviewNotes,
      actorAccountId: resolverContext?.accountId,
    });

    return {
      ok: true,
      specification: updated.specification,
      history: updated.history,
      context,
    };
  } catch (error) {
    return {
      ok: false,
      context,
      error: toEngineeringSpecStorageError(
        error,
        'Unable to update engineering specification review status.',
      ),
    };
  }
}

export async function resolveGetEngineeringSpecVersion(
  resolverContext: ForgeResolverContext | undefined,
  payload: GetEngineeringSpecVersionRequest | undefined,
  deps: EngineeringSpecResolverDependencies = {},
): Promise<GetEngineeringSpecVersionResult> {
  const confluence = deps.confluence ?? confluenceService;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;

  const parsed = getEngineeringSpecVersionRequestSchema.safeParse(payload);
  if (!parsed.success) {
    const context = confluence.extractContext(resolverContext?.extension, {
      siteUrl: resolverContext?.siteUrl,
      moduleKey: resolverContext?.moduleKey,
    });
    return {
      ok: false,
      context,
      error: {
        code: 'INVALID_INPUT',
        message:
          'specificationId is required to load an engineering specification version.',
        retryable: false,
      },
    };
  }

  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      context: auth.context,
      error: mapPageErrorToEngineeringSpecError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      context: pageResult.context,
      error: mapPageErrorToEngineeringSpecError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const specification = await engSpecRepo.getVersion(
      page.id,
      parsed.data.specificationId,
    );
    return {
      ok: true,
      specification,
      context,
    };
  } catch (error) {
    return {
      ok: false,
      context,
      error: toEngineeringSpecStorageError(
        error,
        'Unable to retrieve requested engineering specification version.',
      ),
    };
  }
}

// ============================================================================
// Phase 6: Confluence Publishing Resolvers
// ============================================================================

export async function resolveGetEngineeringPublicationStatus(
  resolverContext?: ForgeResolverContext,
  publishing: ConfluencePublishingService = confluencePublishingService,
  payload?: PrdTargetRequest,
): Promise<GetEngineeringPublicationStatusResult> {
  return resolveLensPublicationStatus('engineering', resolverContext, publishing, payload);
}

export async function resolveGetDesignPublicationStatus(
  resolverContext?: ForgeResolverContext,
  publishing: ConfluencePublishingService = confluencePublishingService,
  payload?: PrdTargetRequest,
): Promise<GetEngineeringPublicationStatusResult> {
  return resolveLensPublicationStatus('design', resolverContext, publishing, payload);
}

export async function resolveGetQaPublicationStatus(
  resolverContext?: ForgeResolverContext,
  publishing: ConfluencePublishingService = confluencePublishingService,
  payload?: PrdTargetRequest,
): Promise<GetEngineeringPublicationStatusResult> {
  return resolveLensPublicationStatus('qa', resolverContext, publishing, payload);
}

async function resolveLensPublicationStatus(
  lens: 'engineering' | 'design' | 'qa',
  resolverContext?: ForgeResolverContext,
  publishing: ConfluencePublishingService = confluencePublishingService,
  payload?: PrdTargetRequest,
): Promise<GetEngineeringPublicationStatusResult> {
  const auth = resolveAuthorizedContext(resolverContext, payload);
  if ('error' in auth) {
    return {
      ok: false,
      publication: null,
      context: auth.context,
      error: {
        code: auth.error.code,
        message: auth.error.message,
        retryable: auth.error.retryable,
      },
    };
  }
  return publishing.getPublicationStatus(auth.context, lens);
}

export async function resolvePublishEngineeringSpec(
  resolverContext?: ForgeResolverContext,
  payload?: PublishEngineeringSpecRequest,
  publishing: ConfluencePublishingService = confluencePublishingService,
): Promise<PublishEngineeringSpecResult> {
  return resolvePublishLensSpec('engineering', resolverContext, payload, publishing);
}

export async function resolvePublishDesignSpec(
  resolverContext?: ForgeResolverContext,
  payload?: PublishEngineeringSpecRequest,
  publishing: ConfluencePublishingService = confluencePublishingService,
): Promise<PublishEngineeringSpecResult> {
  return resolvePublishLensSpec('design', resolverContext, payload, publishing);
}

export async function resolvePublishQaSpec(
  resolverContext?: ForgeResolverContext,
  payload?: PublishEngineeringSpecRequest,
  publishing: ConfluencePublishingService = confluencePublishingService,
): Promise<PublishEngineeringSpecResult> {
  return resolvePublishLensSpec('qa', resolverContext, payload, publishing);
}

async function resolvePublishLensSpec(
  lens: 'engineering' | 'design' | 'qa',
  resolverContext?: ForgeResolverContext,
  payload?: PublishEngineeringSpecRequest,
  publishing: ConfluencePublishingService = confluencePublishingService,
): Promise<PublishEngineeringSpecResult> {
  const auth = resolveAuthorizedContext(resolverContext, payload);
  if ('error' in auth) {
    return {
      ok: false,
      error: {
        code: auth.error.code,
        message: auth.error.message,
        retryable: auth.error.retryable,
      },
      publication: null,
      effectiveStatus: 'not_published',
      eligibility: null,
      page: null,
      context: auth.context,
    };
  }
  return publishing.publish(auth.context, payload, lens);
}

export async function resolveUpdatePublishedEngineeringSpec(
  resolverContext?: ForgeResolverContext,
  payload?: UpdatePublishedEngineeringSpecRequest,
  publishing: ConfluencePublishingService = confluencePublishingService,
): Promise<PublishEngineeringSpecResult> {
  return resolveUpdatePublishedLensSpec('engineering', resolverContext, payload, publishing);
}

export async function resolveUpdatePublishedDesignSpec(
  resolverContext?: ForgeResolverContext,
  payload?: UpdatePublishedEngineeringSpecRequest,
  publishing: ConfluencePublishingService = confluencePublishingService,
): Promise<PublishEngineeringSpecResult> {
  return resolveUpdatePublishedLensSpec('design', resolverContext, payload, publishing);
}

export async function resolveUpdatePublishedQaSpec(
  resolverContext?: ForgeResolverContext,
  payload?: UpdatePublishedEngineeringSpecRequest,
  publishing: ConfluencePublishingService = confluencePublishingService,
): Promise<PublishEngineeringSpecResult> {
  return resolveUpdatePublishedLensSpec('qa', resolverContext, payload, publishing);
}

async function resolveUpdatePublishedLensSpec(
  lens: 'engineering' | 'design' | 'qa',
  resolverContext?: ForgeResolverContext,
  payload?: UpdatePublishedEngineeringSpecRequest,
  publishing: ConfluencePublishingService = confluencePublishingService,
): Promise<PublishEngineeringSpecResult> {
  const auth = resolveAuthorizedContext(resolverContext, payload);
  if ('error' in auth) {
    return {
      ok: false,
      error: {
        code: auth.error.code,
        message: auth.error.message,
        retryable: auth.error.retryable,
      },
      publication: null,
      effectiveStatus: 'not_published',
      eligibility: null,
      page: null,
      context: auth.context,
    };
  }
  return publishing.updatePublished(auth.context, payload, lens);
}

// ============================================================================
// Phase 6.5: Hybrid Workspace & Contextual Launcher Resolvers
// ============================================================================

export async function resolveLauncherSummary(
  resolverContext?: ForgeResolverContext,
  payload?: PrdTargetRequest,
  deps: PrdWorkspaceServiceDependencies = {},
): Promise<GetLauncherSummaryResult> {
  const confluence = deps.confluence ?? confluenceService;
  const auth = resolveAuthorizedContext(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }
  return getPrdWorkflowSummary(auth.context, deps);
}

export async function resolveListSelectablePrds(
  resolverContext?: ForgeResolverContext,
  payload?: ListSelectablePrdsRequest,
  deps: PrdWorkspaceServiceDependencies = {},
): Promise<ListSelectablePrdsResult> {
  if (!isGlobalPageContext(resolverContext)) {
    return {
      ok: false,
      error: {
        code: 'PERMISSION_DENIED',
        retryable: false,
        message:
          'Confluence page directory is only available within the PRD Lenses global workspace.',
      },
    };
  }
  return listSelectablePrds(resolverContext, payload, deps);
}

const prdTargetPayloadSchema = z
  .object({
    pageId: z.string().optional(),
  })
  .strict()
  .optional();

export async function resolveGetPrdExecutionGraph(
  resolverContext: ForgeResolverContext | undefined,
  payload?: PrdTargetRequest,
  deps?: {
    confluence?: ConfluenceService;
    graphService?: Pick<typeof prdExecutionGraphService, 'getGraph'>;
  },
): Promise<GetPrdExecutionGraphResult> {
  const confluence = deps?.confluence ?? confluenceService;
  const graphService = deps?.graphService ?? prdExecutionGraphService;

  const parsedPayload = prdTargetPayloadSchema.safeParse(payload);
  if (!parsedPayload.success) {
    return {
      ok: false,
      context: confluence.extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      }),
      error: {
        code: 'INVALID_PAGE_ID',
        retryable: false,
        message: 'Invalid request payload for PRD Execution Map.',
      },
    };
  }

  const auth = resolveAuthorizedContext(
    resolverContext,
    parsedPayload.data,
    confluence,
  );
  if ('error' in auth) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false,
      error: pageResult.error,
      context: pageResult.context ?? null,
    };
  }

  try {
    const graph = await graphService.getGraph(pageResult.page);
    return {
      ok: true,
      graph,
      context: pageResult.context,
    };
  } catch (error) {
    return {
      ok: false,
      context: pageResult.context,
      error: {
        code: 'NETWORK_ERROR',
        retryable: true,
        message:
          error instanceof Error
            ? error.message
            : 'Unable to assemble PRD Execution Map from persisted records.',
      },
    };
  }
}

export const handler = makeResolver<PrdLensesResolverDefs>({
  healthCheck: () => buildHealthStatus(),
  getWorkspaceBundle: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return getWorkspaceBundle(context, req.payload);
  },
  getLensOriginalSpecification: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveLensOriginalSpecification(context, req.payload);
  },
  getWorkspaceOverview: (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return buildWorkspaceOverview(context);
  },
  getLauncherSummary: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveLauncherSummary(context, req.payload);
  },
  listSelectablePrds: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveListSelectablePrds(context, req.payload);
  },
  getCurrentPage: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveCurrentPage(context, undefined, req.payload);
  },
  getSavedAnalysis: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveSavedAnalysis(context, undefined, undefined, req.payload);
  },
  analysePrd: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveAnalysePrd(context, req.payload);
  },
  getAnalysisStatus: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveAnalysisStatus(context, undefined, undefined, req.payload);
  },
  getSavedIntelligence: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveSavedIntelligence(context, undefined, req.payload);
  },
  analyseIntelligence: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveAnalyseIntelligence(context, req.payload);
  },
  getIntelligenceStatus: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveIntelligenceStatus(context, undefined, req.payload);
  },
  updateFindingStatus: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveUpdateFindingStatus(context, req.payload);
  },
  getIntelligenceVersion: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetIntelligenceVersion(context, req.payload);
  },
  getSavedEngineeringSpec: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveSavedEngineeringSpec(context, undefined, req.payload);
  },
  generateEngineeringSpec: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGenerateEngineeringSpec(context, req.payload);
  },
  getEngineeringSpecStatus: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveEngineeringSpecStatus(context, undefined, req.payload);
  },
  editEngineeringSpecItem: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveEditEngineeringSpecItem(context, req.payload);
  },
  decideEngineeringRecommendation: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveDecideEngineeringRecommendation(context, req.payload);
  },
  upsertEngineeringClarification: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveUpsertEngineeringClarification(context, req.payload);
  },
  updateEngineeringSpecReview: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveUpdateEngineeringSpecReview(context, req.payload);
  },
  getEngineeringSpecVersion: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetEngineeringSpecVersion(context, req.payload);
  },
  getEngineeringPublicationStatus: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetEngineeringPublicationStatus(
      context,
      undefined,
      req.payload,
    );
  },
  publishEngineeringSpec: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolvePublishEngineeringSpec(context, req.payload);
  },
  updatePublishedEngineeringSpec: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveUpdatePublishedEngineeringSpec(context, req.payload);
  },
  // Phase 7: Design Lens & Publishing
  getSavedDesignSpec: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveSavedDesignSpec(context, undefined, req.payload);
  },
  generateDesignSpec: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGenerateDesignSpec(context, req.payload);
  },
  getDesignSpecStatus: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveDesignSpecStatus(context, undefined, req.payload);
  },
  editDesignSpecItem: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveEditDesignSpecItem(context, req.payload);
  },
  decideDesignRecommendation: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveDecideDesignRecommendation(context, req.payload);
  },
  resolveDesignOpenQuestion: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveResolveDesignOpenQuestion(context, req.payload);
  },
  upsertDesignClarification: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveUpsertDesignClarification(context, req.payload);
  },
  updateDesignSpecReview: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveUpdateDesignSpecReview(context, req.payload);
  },
  getDesignSpecVersion: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetDesignSpecVersion(context, req.payload);
  },
  getDesignPublicationStatus: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetDesignPublicationStatus(context, undefined, req.payload);
  },
  publishDesignSpec: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolvePublishDesignSpec(context, req.payload);
  },
  updatePublishedDesignSpec: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveUpdatePublishedDesignSpec(context, req.payload);
  },
  // Phase 7: QA Lens & Publishing
  getSavedQaSpec: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveSavedQaSpec(context, undefined, req.payload);
  },
  generateQaSpec: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGenerateQaSpec(context, req.payload);
  },
  getQaSpecStatus: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveQaSpecStatus(context, undefined, req.payload);
  },
  editQaSpecItem: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveEditQaSpecItem(context, req.payload);
  },
  decideQaRecommendation: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveDecideQaRecommendation(context, req.payload);
  },
  resolveQaOpenQuestion: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveResolveQaOpenQuestion(context, req.payload);
  },
  upsertQaClarification: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveUpsertQaClarification(context, req.payload);
  },
  updateQaSpecReview: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveUpdateQaSpecReview(context, req.payload);
  },
  getQaSpecVersion: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetQaSpecVersion(context, req.payload);
  },
  getQaPublicationStatus: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetQaPublicationStatus(context, undefined, req.payload);
  },
  publishQaSpec: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolvePublishQaSpec(context, req.payload);
  },
  updatePublishedQaSpec: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveUpdatePublishedQaSpec(context, req.payload);
  },
  // Phase 8: Jira Delivery Integration
  getJiraConnectionStatus: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetJiraConnectionStatus(context, req.payload);
  },
  discoverJiraProjects: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveDiscoverJiraProjects(context, req.payload);
  },
  getJiraProjectMetadata: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetJiraProjectMetadata(context, req.payload);
  },
  saveJiraProjectAssociation: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveSaveJiraProjectAssociation(context, req.payload);
  },
  disconnectJiraProject: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveDisconnectJiraProject(context, req.payload);
  },
  // Jira Project Creation from PRD (Deterministic Configuration)
  getJiraProjectCreationState: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetJiraProjectCreationState(context, req.payload);
  },
  getJiraProjectCreationOptions: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetJiraProjectCreationOptions(context, req.payload);
  },
  searchJiraProjectLeads: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveSearchJiraProjectLeads(context, req.payload);
  },
  checkJiraProjectKey: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveCheckJiraProjectKey(context, req.payload);
  },
  saveJiraProjectDraft: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveSaveJiraProjectDraft(context, req.payload);
  },
  validateJiraProjectCreation: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveValidateJiraProjectCreation(context, req.payload);
  },
  createJiraProject: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveCreateJiraProject(context, req.payload);
  },
  retryJiraProjectSetup: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveRetryJiraProjectSetup(context, req.payload);
  },
  getSavedDeliveryPlan: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetSavedDeliveryPlan(context, req.payload);
  },
  generateDeliveryPlan: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGenerateDeliveryPlan(context, req.payload);
  },
  getDeliveryPlanStatus: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetDeliveryPlanStatus(context, req.payload);
  },
  getDeliveryPlanVersion: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetDeliveryPlanVersion(context, req.payload);
  },
  updateDeliveryWorkItem: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveUpdateDeliveryWorkItem(context, req.payload);
  },
  bulkUpdateWorkItemReview: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveBulkUpdateWorkItemReview(context, req.payload);
  },
  createApprovedJiraIssues: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveCreateApprovedJiraIssues(context, req.payload);
  },
  getJiraTraceability: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetJiraTraceability(context, req.payload);
  },
  refreshJiraIssueStatuses: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveRefreshJiraIssueStatuses(context, req.payload);
  },
  getJiraChangeImpact: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetJiraChangeImpact(context, req.payload);
  },
  analyzeJiraChangeImpact: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveAnalyzeJiraChangeImpact(context, req.payload);
  },
  decideJiraImpactProposal: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveDecideJiraImpactProposal(context, req.payload);
  },
  applyApprovedJiraUpdates: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveApplyApprovedJiraUpdates(context, req.payload);
  },
  getPrdExecutionGraph: async (req) => {
    const context = req.context as ForgeResolverContext | undefined;
    return resolveGetPrdExecutionGraph(context, req.payload);
  },
});
