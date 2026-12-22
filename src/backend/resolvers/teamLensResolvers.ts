import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Queue } from '@forge/events';
import type {
  GetLensOriginalSpecificationRequest,
  GetLensOriginalSpecificationResult,
} from '../../shared/types';
import {
  validateDecideDesignRecommendationRequest,
  validateEditDesignSpecItemRequest,
  validateResolveDesignOpenQuestionRequest,
} from '../ai/schemas/designSpecificationSchema';
import {
  getEngineeringSpecVersionRequestSchema,
  validateUpdateEngineeringSpecReviewRequest,
  validateUpsertEngineeringClarificationRequest,
} from '../ai/schemas/engineeringSpecificationSchema';
import {
  validateDecideQaRecommendationRequest,
  validateEditQaSpecItemRequest,
  validateResolveQaOpenQuestionRequest,
} from '../ai/schemas/qaSpecificationSchema';
import { DEFAULT_LENS_MAX_TOTAL_CHARS } from '../ai/services/lensGroundingUtils';
import { formatPageForExtraction } from '../ai/services/RequirementsExtractionService';
import { deriveExtractionId } from '../ai/services/RequirementsIntelligenceService';
import {
  analysisRepository,
  AnalysisStorageError,
  type AnalysisRepository,
} from '../repositories/analysisRepository';
import {
  designSpecificationRepository,
  type DesignSpecificationRepository,
} from '../repositories/DesignSpecificationRepository';
import {
  engineeringSpecificationRepository,
  type EngineeringSpecificationRepository,
} from '../repositories/EngineeringSpecificationRepository';
import { LensStorageError } from '../repositories/lensStorageUtils';
import {
  qaSpecificationRepository,
  type QaSpecificationRepository,
} from '../repositories/QaSpecificationRepository';
import {
  IntelligenceStorageError,
  requirementsIntelligenceRepository,
  type RequirementsIntelligenceRepository,
} from '../repositories/RequirementsIntelligenceRepository';
import {
  userSettingsRepository,
  type UserSettingsRepository,
} from '../repositories/UserSettingsRepository';
import {
  confluenceService,
  type ConfluenceService,
} from '../services/confluenceService';
import type {
  AnalysisJobRecord,
  ConfluencePageContext,
  ConfluencePageError,
  DecideDesignRecommendationRequest,
  DecideDesignRecommendationResult,
  DecideQaRecommendationRequest,
  DecideQaRecommendationResult,
  DesignSpecStatusResult,
  EditDesignSpecItemRequest,
  EditDesignSpecItemResult,
  EditQaSpecItemRequest,
  EditQaSpecItemResult,
  EngineeringSpecError,
  EngineeringSpecJobRecord,
  ForgeResolverContext,
  GenerateDesignSpecRequest,
  GenerateDesignSpecResult,
  GenerateQaSpecRequest,
  GenerateQaSpecResult,
  GetDesignSpecVersionResult,
  GetEngineeringSpecVersionRequest,
  GetQaSpecVersionResult,
  PrdTargetRequest,
  QaSpecStatusResult,
  ResolveDesignOpenQuestionRequest,
  ResolveDesignOpenQuestionResult,
  ResolveQaOpenQuestionRequest,
  ResolveQaOpenQuestionResult,
  SavedDesignSpecResult,
  SavedQaSpecResult,
  UpdateDesignSpecReviewResult,
  UpdateEngineeringSpecReviewRequest,
  UpdateQaSpecReviewResult,
  UpsertDesignClarificationResult,
  UpsertEngineeringClarificationRequest,
  UpsertQaClarificationResult,
} from '../types/index';
import type { AnalysisQueuePayload } from '../workers/analysisConsumer';

const ANALYSIS_QUEUE_NAME = 'prd-analysis-queue';
const STALE_JOB_TIMEOUT_MS = 320_000;

export interface TeamLensQueueClient {
  enqueue(payload: AnalysisQueuePayload): Promise<string>;
}

const defaultQueueClient: TeamLensQueueClient = {
  async enqueue(payload: AnalysisQueuePayload): Promise<string> {
    const queue = new Queue({ key: ANALYSIS_QUEUE_NAME });
    const result = await queue.push({ body: payload });
    return result.jobId;
  },
};

export interface TeamLensResolverDependencies {
  confluence?: ConfluenceService;
  extractionRepository?: AnalysisRepository;
  intelligenceRepository?: RequirementsIntelligenceRepository;
  engineeringSpecRepository?: EngineeringSpecificationRepository;
  designSpecRepository?: DesignSpecificationRepository;
  qaSpecRepository?: QaSpecificationRepository;
  queueClient?: TeamLensQueueClient;
  userSettingsRepository?: UserSettingsRepository;
}

function isJobActive<
  T extends Pick<AnalysisJobRecord, 'status' | 'updatedAt' | 'startedAt'>,
>(job: T | null): job is T {
  if (!job) return false;
  return job.status === 'pending' || job.status === 'running';
}

function isJobTimedOut(
  job: Pick<AnalysisJobRecord, 'updatedAt' | 'startedAt'>,
  nowMs = Date.now(),
): boolean {
  const updatedMs = Date.parse(job.updatedAt || job.startedAt);
  if (!Number.isFinite(updatedMs)) return false;
  return nowMs - updatedMs > STALE_JOB_TIMEOUT_MS;
}

function mapPageErrorToSpecError(
  error: ConfluencePageError,
): EngineeringSpecError {
  if (
    error.code === 'MISSING_PAGE_CONTEXT' ||
    error.code === 'UNSUPPORTED_CONTENT_TYPE'
  ) {
    return {
      code: error.code,
      message: error.message,
      retryable: error.retryable,
      httpStatus: error.httpStatus,
    };
  }
  return {
    code: 'CONFLUENCE_FETCH_FAILED',
    message: error.message,
    retryable: error.retryable,
    httpStatus: error.httpStatus,
  };
}

function toSpecStorageError(
  error: unknown,
  fallbackMessage: string,
): EngineeringSpecError {
  if (error instanceof LensStorageError) {
    return error.toEngineeringSpecError();
  }
  if (
    error instanceof AnalysisStorageError ||
    error instanceof IntelligenceStorageError
  ) {
    return {
      code: 'STORAGE_ERROR',
      message: error.message,
      retryable: error.retryable,
    };
  }
  return {
    code: 'STORAGE_ERROR',
    message: fallbackMessage,
    retryable: true,
  };
}

function isGlobalPageContext(resolverContext?: ForgeResolverContext): boolean {
  const moduleKey = resolverContext?.moduleKey?.trim();
  const extensionType = resolverContext?.extension?.type?.trim();
  return (
    moduleKey === 'prd-lenses-global-page' ||
    extensionType === 'confluence:globalPage'
  );
}

export function authorizeRequestForPrd(
  resolverContext: ForgeResolverContext | undefined,
  payload: PrdTargetRequest | undefined,
  confluence: ConfluenceService,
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
          message: 'Invalid Confluence page ID. Provide a numeric Confluence page ID.',
        },
      };
    }
    return {
      ok: true,
      context: {
        ...resolverContext,
        extension: {
          ...resolverContext?.extension,
          type: resolverContext?.extension?.type ?? 'confluence:globalPage',
          content: {
            ...resolverContext?.extension?.content,
            id: requestedPageId,
            type: resolverContext?.extension?.content?.type ?? 'page',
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
        'PRD Lenses cannot identify the current Confluence page context.',
    },
  };
}

async function resolveSavedLensSpec<TStored, THistory>(
  lens: 'design' | 'qa',
  resolverContext: ForgeResolverContext | undefined,
  deps: TeamLensResolverDependencies,
  payload: PrdTargetRequest | undefined,
) {
  const confluence = deps.confluence ?? confluenceService;
  const extractionRepo = deps.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;
  const repo =
    lens === 'design'
      ? (deps.designSpecRepository ?? designSpecificationRepository)
      : (deps.qaSpecRepository ?? qaSpecificationRepository);

  const auth = authorizeRequestForPrd(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false as const,
      context: auth.context,
      error: mapPageErrorToSpecError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false as const,
      context: pageResult.context,
      error: mapPageErrorToSpecError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const [
      specification,
      history,
      savedExtraction,
      savedIntelligence,
      savedEngSpec,
      existingJob,
    ] = await Promise.all([
      repo.getLatestByPageId(page.id, { includeOriginal: false }),
      repo.getHistoryByPageId(page.id),
      extractionRepo.getByPageId(page.id),
      intelligenceRepo.getLatestByPageId(page.id),
      engSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
      repo.getJobByPageId(page.id),
    ]);

    let activeJob: EngineeringSpecJobRecord | null = null;
    if (existingJob && isJobActive(existingJob)) {
      if (isJobTimedOut(existingJob)) {
        await repo.saveJob({
          ...existingJob,
          status: 'failed',
          updatedAt: new Date().toISOString(),
          error: {
            code: 'AI_TIMEOUT',
            message: `Background ${lens === 'design' ? 'Design' : 'QA'} Specification generation timed out before completing. Any previously saved specification remains preserved.`,
            retryable: true,
          },
        });
      } else {
        activeJob = existingJob;
      }
    }

    return {
      ok: true as const,
      specification: specification as TStored | null,
      history: history as THistory[],
      currentExtractionId: savedExtraction
        ? deriveExtractionId(savedExtraction)
        : null,
      extractionPageVersion: savedExtraction?.pageVersion ?? null,
      currentIntelligenceAnalysisId: savedIntelligence?.analysisId ?? null,
      intelligencePageVersion: savedIntelligence?.source.pageVersion ?? null,
      intelligenceExtractionId: savedIntelligence?.source.extractionId ?? null,
      currentEngineeringSpecId: savedEngSpec?.specificationId ?? null,
      activeJob,
      context,
    };
  } catch (error) {
    return {
      ok: false as const,
      context,
      error: toSpecStorageError(
        error,
        `Unable to read saved ${lens === 'design' ? 'Design' : 'QA'} Specification from Forge storage.`,
      ),
    };
  }
}

async function resolveGenerateLensSpec<TStored, THistory>(
  lens: 'design' | 'qa',
  resolverContext: ForgeResolverContext | undefined,
  payload: GenerateDesignSpecRequest | GenerateQaSpecRequest | undefined,
  deps: TeamLensResolverDependencies,
) {
  const confluence = deps.confluence ?? confluenceService;
  const extractionRepo = deps.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const queueClient = deps.queueClient ?? defaultQueueClient;
  const repo =
    lens === 'design'
      ? (deps.designSpecRepository ?? designSpecificationRepository)
      : (deps.qaSpecRepository ?? qaSpecificationRepository);
  const lensLabel =
    lens === 'design' ? 'Design Specification' : 'QA Specification';

  const auth = authorizeRequestForPrd(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false as const,
      error: mapPageErrorToSpecError(auth.error),
      savedSpecification: null as TStored | null,
      history: [] as THistory[],
      page: null,
      context: auth.context,
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false as const,
      error: mapPageErrorToSpecError(pageResult.error),
      savedSpecification: null as TStored | null,
      history: [] as THistory[],
      page: null,
      context: pageResult.context,
    };
  }

  const { page, context } = pageResult;

  let savedSpecification: TStored | null = null;
  let history: THistory[] = [];
  let savedExtraction = null;
  let savedIntelligence = null;
  let existingJob: EngineeringSpecJobRecord | null = null;

  try {
    const [spec, hist, ext, intel, job] = await Promise.all([
      repo.getLatestByPageId(page.id, { includeOriginal: false }),
      repo.getHistoryByPageId(page.id),
      extractionRepo.getByPageId(page.id),
      intelligenceRepo.getLatestByPageId(page.id),
      repo.getJobByPageId(page.id),
    ]);
    savedSpecification = spec as TStored | null;
    history = hist as THistory[];
    savedExtraction = ext;
    savedIntelligence = intel;
    existingJob = job;
  } catch (error) {
    return {
      ok: false as const,
      error: toSpecStorageError(
        error,
        `Unable to read saved ${lensLabel} prerequisites from Forge storage.`,
      ),
      savedSpecification: null as TStored | null,
      history: [] as THistory[],
      page,
      context,
    };
  }

  if (page.body.isEmpty) {
    return {
      ok: false as const,
      error: {
        code: 'EMPTY_PRD' as const,
        message: `The current Confluence PRD has no body content to generate a ${lensLabel}.`,
        retryable: false,
      },
      savedSpecification,
      history,
      page,
      context,
    };
  }

  if (
    typeof payload?.expectedPageVersion === 'number' &&
    payload.expectedPageVersion !== page.version.number
  ) {
    return {
      ok: false as const,
      error: {
        code: 'VERSION_CONFLICT' as const,
        message: `Confluence page updated from v${payload.expectedPageVersion} to v${page.version.number}. Refresh the PRD, re-extract requirements, and update Requirements Intelligence before generating the ${lensLabel}.`,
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
      ok: false as const,
      error: {
        code: 'EXTRACTION_REQUIRED' as const,
        message: `Complete Requirements Extraction (Phase 3) before generating a ${lensLabel}.`,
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
      ok: false as const,
      error: {
        code: 'STALE_EXTRACTION' as const,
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
      ok: false as const,
      error: {
        code: 'STALE_EXTRACTION' as const,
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
      ok: false as const,
      error: {
        code: 'INTELLIGENCE_REQUIRED' as const,
        message: `Complete Requirements Intelligence (Phase 4) before generating a ${lensLabel}.`,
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
      ok: false as const,
      error: {
        code: 'STALE_INTELLIGENCE' as const,
        message: `Saved Requirements Intelligence is stale or mismatched against the current PRD extraction. Re-run Requirements Intelligence before generating the ${lensLabel}.`,
        retryable: false,
      },
      savedSpecification,
      history,
      page,
      context,
    };
  }

  const savedTyped = savedSpecification as {
    pageVersion: number;
    extractionId: string;
    intelligenceAnalysisId: string;
  } | null;

  if (
    !payload?.forceRegenerate &&
    savedTyped &&
    savedTyped.pageVersion === page.version.number &&
    savedTyped.extractionId === currentExtractionId &&
    savedTyped.intelligenceAnalysisId === savedIntelligence.analysisId
  ) {
    return {
      ok: true as const,
      status: 'completed' as const,
      specification: savedSpecification as NonNullable<TStored>,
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
    formattedText.length;

  if (combinedChars > DEFAULT_LENS_MAX_TOTAL_CHARS) {
    return {
      ok: false as const,
      error: {
        code: 'OVERSIZED_PRD' as const,
        retryable: false,
        message: `The combined PRD, extraction, and intelligence context (${combinedChars.toLocaleString()} characters) exceeds the ${lensLabel} processing limit (${DEFAULT_LENS_MAX_TOTAL_CHARS.toLocaleString()}).`,
      },
      savedSpecification,
      history,
      page,
      context,
    };
  }

  // Reuse an active in-flight job for the same PRD version, extraction, and
  // intelligence analysis to prevent duplicate overlapping Gemini runs.
  if (
    isJobActive(existingJob) &&
    existingJob.pageVersion === page.version.number &&
    existingJob.extractionId === currentExtractionId &&
    existingJob.intelligenceAnalysisId === savedIntelligence.analysisId &&
    !isJobTimedOut(existingJob)
  ) {
    return {
      ok: true as const,
      status: 'pending' as const,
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
    const settingsRepo = deps.userSettingsRepository ?? userSettingsRepository;
    const selectedModel = await settingsRepo.getEffectiveGeminiModel(
      resolverContext?.accountId,
    );
    await repo.saveJobInput(jobRunId, {
      page,
      expectedExtractionId: currentExtractionId,
      expectedIntelligenceAnalysisId: savedIntelligence.analysisId,
      expectedPageVersion: savedExtraction.pageVersion,
    });
    await repo.saveJob(jobRecord);
    await queueClient.enqueue({
      jobType: lens === 'design' ? 'design_spec' : 'qa_spec',
      jobRunId,
      pageId: page.id,
      pageVersion: page.version.number,
      extractionId: currentExtractionId,
      intelligenceAnalysisId: savedIntelligence.analysisId,
      selectedModel,
      ...(resolverContext?.accountId
        ? { accountId: resolverContext.accountId }
        : {}),
    });
  } catch (error) {
    await repo.deleteJobInput(jobRunId);
    const specError: EngineeringSpecError =
      error instanceof LensStorageError
        ? error.toEngineeringSpecError()
        : {
            code: 'AI_UNAVAILABLE',
            message: `Unable to queue ${lensLabel} generation job. Please try again.`,
            retryable: true,
          };
    return {
      ok: false as const,
      error: specError,
      savedSpecification,
      history,
      page,
      context,
    };
  }

  return {
    ok: true as const,
    status: 'pending' as const,
    job: jobRecord,
    savedSpecification,
    history,
    page,
    context,
  };
}

async function resolveLensStatus<TStored, THistory>(
  lens: 'design' | 'qa',
  resolverContext: ForgeResolverContext | undefined,
  deps: TeamLensResolverDependencies,
  payload: PrdTargetRequest | undefined,
) {
  const confluence = deps.confluence ?? confluenceService;
  const repo =
    lens === 'design'
      ? (deps.designSpecRepository ?? designSpecificationRepository)
      : (deps.qaSpecRepository ?? qaSpecificationRepository);
  const lensLabel =
    lens === 'design' ? 'Design Specification' : 'QA Specification';

  const auth = authorizeRequestForPrd(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false as const,
      savedSpecification: null as TStored | null,
      history: [] as THistory[],
      context: auth.context,
      error: mapPageErrorToSpecError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false as const,
      savedSpecification: null as TStored | null,
      history: [] as THistory[],
      context: pageResult.context,
      error: mapPageErrorToSpecError(pageResult.error),
    };
  }

  const { page, context } = pageResult;

  try {
    const job = await repo.getJobByPageId(page.id);

    if (job && (job.status === 'pending' || job.status === 'running')) {
      if (isJobTimedOut(job)) {
        const timedOutJob: EngineeringSpecJobRecord = {
          ...job,
          status: 'failed',
          updatedAt: new Date().toISOString(),
          error: {
            code: 'AI_TIMEOUT',
            message: `${lensLabel} generation timed out before completing. Any previously saved specification remains preserved.`,
            retryable: true,
          },
        };
        await repo.saveJob(timedOutJob);
        const [savedSpecification, history] = await Promise.all([
          repo.getLatestByPageId(page.id, { includeOriginal: false }),
          repo.getHistoryByPageId(page.id),
        ]);
        return {
          ok: true as const,
          job: timedOutJob,
          savedSpecification: savedSpecification as TStored | null,
          history: history as THistory[],
          context,
        };
      }
      return {
        ok: true as const,
        job,
        savedSpecification: null,
        history: [] as THistory[],
        context,
      };
    }

    const [savedSpecification, history] = await Promise.all([
      repo.getLatestByPageId(page.id, { includeOriginal: false }),
      repo.getHistoryByPageId(page.id),
    ]);

    return {
      ok: true as const,
      job,
      savedSpecification: savedSpecification as TStored | null,
      history: history as THistory[],
      context,
    };
  } catch (error) {
    return {
      ok: false as const,
      savedSpecification: null as TStored | null,
      history: [] as THistory[],
      context,
      error: toSpecStorageError(
        error,
        `Unable to check ${lensLabel} generation status.`,
      ),
    };
  }
}

async function authorizeAndFetchPageForMutation(
  resolverContext: ForgeResolverContext | undefined,
  payload: PrdTargetRequest | undefined,
  confluence: ConfluenceService,
) {
  const auth = authorizeRequestForPrd(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false as const,
      context: auth.context,
      error: mapPageErrorToSpecError(auth.error),
    };
  }
  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false as const,
      context: pageResult.context,
      error: mapPageErrorToSpecError(pageResult.error),
    };
  }
  return {
    ok: true as const,
    page: pageResult.page,
    context: pageResult.context,
  };
}

// ============================================================================
// Design Lens Resolvers
// ============================================================================

export async function resolveSavedDesignSpec(
  resolverContext?: ForgeResolverContext,
  deps: TeamLensResolverDependencies = {},
  payload?: PrdTargetRequest,
): Promise<SavedDesignSpecResult> {
  return resolveSavedLensSpec('design', resolverContext, deps, payload);
}

export async function resolveGenerateDesignSpec(
  resolverContext?: ForgeResolverContext,
  payload?: GenerateDesignSpecRequest,
  deps: TeamLensResolverDependencies = {},
): Promise<GenerateDesignSpecResult> {
  return resolveGenerateLensSpec('design', resolverContext, payload, deps);
}

export async function resolveDesignSpecStatus(
  resolverContext?: ForgeResolverContext,
  deps: TeamLensResolverDependencies = {},
  payload?: PrdTargetRequest,
): Promise<DesignSpecStatusResult> {
  return resolveLensStatus('design', resolverContext, deps, payload);
}

export async function resolveEditDesignSpecItem(
  resolverContext: ForgeResolverContext | undefined,
  payload: EditDesignSpecItemRequest | undefined,
  deps: TeamLensResolverDependencies = {},
): Promise<EditDesignSpecItemResult> {
  const confluence = deps.confluence ?? confluenceService;
  const repo = deps.designSpecRepository ?? designSpecificationRepository;

  const validation = validateEditDesignSpecItemRequest(payload);
  if ('issues' in validation) {
    return {
      ok: false,
      context: confluence.extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      }),
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid item edit payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const pageAccess = await authorizeAndFetchPageForMutation(
    resolverContext,
    payload,
    confluence,
  );
  if (!pageAccess.ok) {
    return { ok: false, context: pageAccess.context, error: pageAccess.error };
  }

  try {
    const updated = await repo.editItem({
      pageId: pageAccess.page.id,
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
      context: pageAccess.context,
    };
  } catch (error) {
    return {
      ok: false,
      context: pageAccess.context,
      error: toSpecStorageError(
        error,
        'Unable to persist Design Specification edit.',
      ),
    };
  }
}

export async function resolveDecideDesignRecommendation(
  resolverContext: ForgeResolverContext | undefined,
  payload: DecideDesignRecommendationRequest | undefined,
  deps: TeamLensResolverDependencies = {},
): Promise<DecideDesignRecommendationResult> {
  const confluence = deps.confluence ?? confluenceService;
  const repo = deps.designSpecRepository ?? designSpecificationRepository;

  const validation = validateDecideDesignRecommendationRequest(payload);
  if ('issues' in validation) {
    return {
      ok: false,
      context: confluence.extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      }),
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid recommendation decision payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const pageAccess = await authorizeAndFetchPageForMutation(
    resolverContext,
    payload,
    confluence,
  );
  if (!pageAccess.ok) {
    return { ok: false, context: pageAccess.context, error: pageAccess.error };
  }

  try {
    const updated = await repo.decideRecommendation({
      pageId: pageAccess.page.id,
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
      context: pageAccess.context,
    };
  } catch (error) {
    return {
      ok: false,
      context: pageAccess.context,
      error: toSpecStorageError(
        error,
        'Unable to save Design recommendation decision.',
      ),
    };
  }
}

export async function resolveResolveDesignOpenQuestion(
  resolverContext: ForgeResolverContext | undefined,
  payload: ResolveDesignOpenQuestionRequest | undefined,
  deps: TeamLensResolverDependencies = {},
): Promise<ResolveDesignOpenQuestionResult> {
  const confluence = deps.confluence ?? confluenceService;
  const repo = deps.designSpecRepository ?? designSpecificationRepository;

  const validation = validateResolveDesignOpenQuestionRequest(payload);
  if ('issues' in validation) {
    return {
      ok: false,
      context: confluence.extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      }),
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid open question resolution payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const pageAccess = await authorizeAndFetchPageForMutation(
    resolverContext,
    payload,
    confluence,
  );
  if (!pageAccess.ok) {
    return { ok: false, context: pageAccess.context, error: pageAccess.error };
  }

  try {
    const updated = await repo.resolveOpenQuestion({
      pageId: pageAccess.page.id,
      specificationId: validation.data.specificationId,
      itemId: validation.data.itemId,
      resolved: validation.data.resolved,
      resolutionNote: validation.data.resolutionNote,
      actorAccountId: resolverContext?.accountId,
    });
    return {
      ok: true,
      specification: updated.specification,
      history: updated.history,
      context: pageAccess.context,
    };
  } catch (error) {
    return {
      ok: false,
      context: pageAccess.context,
      error: toSpecStorageError(
        error,
        'Unable to update open design question status.',
      ),
    };
  }
}

export async function resolveUpsertDesignClarification(
  resolverContext: ForgeResolverContext | undefined,
  payload: UpsertEngineeringClarificationRequest | undefined,
  deps: TeamLensResolverDependencies = {},
): Promise<UpsertDesignClarificationResult> {
  const confluence = deps.confluence ?? confluenceService;
  const repo = deps.designSpecRepository ?? designSpecificationRepository;

  const validation = validateUpsertEngineeringClarificationRequest(payload);
  if ('issues' in validation) {
    return {
      ok: false,
      context: confluence.extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      }),
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid clarification payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const pageAccess = await authorizeAndFetchPageForMutation(
    resolverContext,
    payload,
    confluence,
  );
  if (!pageAccess.ok) {
    return { ok: false, context: pageAccess.context, error: pageAccess.error };
  }

  try {
    const updated = await repo.upsertClarification({
      pageId: pageAccess.page.id,
      specificationId: validation.data.specificationId,
      clarificationId: validation.data.clarificationId,
      title: validation.data.title,
      question: validation.data.question,
      answer: validation.data.answer,
      approvalStatus: validation.data.approvalStatus,
      relatedRequirementIds: validation.data.relatedRequirementIds,
      relatedFindingIds: validation.data.relatedFindingIds,
      actorAccountId: resolverContext?.accountId,
    });
    return {
      ok: true,
      specification: updated.specification,
      history: updated.history,
      context: pageAccess.context,
    };
  } catch (error) {
    return {
      ok: false,
      context: pageAccess.context,
      error: toSpecStorageError(
        error,
        'Unable to save Design clarification.',
      ),
    };
  }
}

export async function resolveUpdateDesignSpecReview(
  resolverContext: ForgeResolverContext | undefined,
  payload: UpdateEngineeringSpecReviewRequest | undefined,
  deps: TeamLensResolverDependencies = {},
): Promise<UpdateDesignSpecReviewResult> {
  const confluence = deps.confluence ?? confluenceService;
  const repo = deps.designSpecRepository ?? designSpecificationRepository;

  const validation = validateUpdateEngineeringSpecReviewRequest(payload);
  if ('issues' in validation) {
    return {
      ok: false,
      context: confluence.extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      }),
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid review status update payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const pageAccess = await authorizeAndFetchPageForMutation(
    resolverContext,
    payload,
    confluence,
  );
  if (!pageAccess.ok) {
    return { ok: false, context: pageAccess.context, error: pageAccess.error };
  }

  try {
    const updated = await repo.updateReviewStatus({
      pageId: pageAccess.page.id,
      specificationId: validation.data.specificationId,
      status: validation.data.status,
      reviewNotes: validation.data.reviewNotes,
      actorAccountId: resolverContext?.accountId,
    });
    return {
      ok: true,
      specification: updated.specification,
      history: updated.history,
      context: pageAccess.context,
    };
  } catch (error) {
    return {
      ok: false,
      context: pageAccess.context,
      error: toSpecStorageError(
        error,
        'Unable to update Design Specification review status.',
      ),
    };
  }
}

export async function resolveGetDesignSpecVersion(
  resolverContext: ForgeResolverContext | undefined,
  payload: GetEngineeringSpecVersionRequest | undefined,
  deps: TeamLensResolverDependencies = {},
): Promise<GetDesignSpecVersionResult> {
  const confluence = deps.confluence ?? confluenceService;
  const repo = deps.designSpecRepository ?? designSpecificationRepository;

  const parsed = getEngineeringSpecVersionRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      context: confluence.extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      }),
      error: {
        code: 'INVALID_INPUT',
        message: 'specificationId is required to load a Design Specification version.',
        retryable: false,
      },
    };
  }

  const pageAccess = await authorizeAndFetchPageForMutation(
    resolverContext,
    payload,
    confluence,
  );
  if (!pageAccess.ok) {
    return { ok: false, context: pageAccess.context, error: pageAccess.error };
  }

  try {
    const specification = await repo.getVersion(
      pageAccess.page.id,
      parsed.data.specificationId,
      { includeOriginal: false },
    );
    return { ok: true, specification, context: pageAccess.context };
  } catch (error) {
    return {
      ok: false,
      context: pageAccess.context,
      error: toSpecStorageError(
        error,
        'Unable to retrieve requested Design Specification version.',
      ),
    };
  }
}

// ============================================================================
// QA Lens Resolvers
// ============================================================================

export async function resolveSavedQaSpec(
  resolverContext?: ForgeResolverContext,
  deps: TeamLensResolverDependencies = {},
  payload?: PrdTargetRequest,
): Promise<SavedQaSpecResult> {
  return resolveSavedLensSpec('qa', resolverContext, deps, payload);
}

export async function resolveGenerateQaSpec(
  resolverContext?: ForgeResolverContext,
  payload?: GenerateQaSpecRequest,
  deps: TeamLensResolverDependencies = {},
): Promise<GenerateQaSpecResult> {
  return resolveGenerateLensSpec('qa', resolverContext, payload, deps);
}

export async function resolveQaSpecStatus(
  resolverContext?: ForgeResolverContext,
  deps: TeamLensResolverDependencies = {},
  payload?: PrdTargetRequest,
): Promise<QaSpecStatusResult> {
  return resolveLensStatus('qa', resolverContext, deps, payload);
}

export async function resolveEditQaSpecItem(
  resolverContext: ForgeResolverContext | undefined,
  payload: EditQaSpecItemRequest | undefined,
  deps: TeamLensResolverDependencies = {},
): Promise<EditQaSpecItemResult> {
  const confluence = deps.confluence ?? confluenceService;
  const repo = deps.qaSpecRepository ?? qaSpecificationRepository;

  const validation = validateEditQaSpecItemRequest(payload);
  if ('issues' in validation) {
    return {
      ok: false,
      context: confluence.extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      }),
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid item edit payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const pageAccess = await authorizeAndFetchPageForMutation(
    resolverContext,
    payload,
    confluence,
  );
  if (!pageAccess.ok) {
    return { ok: false, context: pageAccess.context, error: pageAccess.error };
  }

  try {
    const updated = await repo.editItem({
      pageId: pageAccess.page.id,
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
      context: pageAccess.context,
    };
  } catch (error) {
    return {
      ok: false,
      context: pageAccess.context,
      error: toSpecStorageError(
        error,
        'Unable to persist QA Specification edit.',
      ),
    };
  }
}

export async function resolveDecideQaRecommendation(
  resolverContext: ForgeResolverContext | undefined,
  payload: DecideQaRecommendationRequest | undefined,
  deps: TeamLensResolverDependencies = {},
): Promise<DecideQaRecommendationResult> {
  const confluence = deps.confluence ?? confluenceService;
  const repo = deps.qaSpecRepository ?? qaSpecificationRepository;

  const validation = validateDecideQaRecommendationRequest(payload);
  if ('issues' in validation) {
    return {
      ok: false,
      context: confluence.extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      }),
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid recommendation decision payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const pageAccess = await authorizeAndFetchPageForMutation(
    resolverContext,
    payload,
    confluence,
  );
  if (!pageAccess.ok) {
    return { ok: false, context: pageAccess.context, error: pageAccess.error };
  }

  try {
    const updated = await repo.decideRecommendation({
      pageId: pageAccess.page.id,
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
      context: pageAccess.context,
    };
  } catch (error) {
    return {
      ok: false,
      context: pageAccess.context,
      error: toSpecStorageError(
        error,
        'Unable to save QA recommendation decision.',
      ),
    };
  }
}

export async function resolveResolveQaOpenQuestion(
  resolverContext: ForgeResolverContext | undefined,
  payload: ResolveQaOpenQuestionRequest | undefined,
  deps: TeamLensResolverDependencies = {},
): Promise<ResolveQaOpenQuestionResult> {
  const confluence = deps.confluence ?? confluenceService;
  const repo = deps.qaSpecRepository ?? qaSpecificationRepository;

  const validation = validateResolveQaOpenQuestionRequest(payload);
  if ('issues' in validation) {
    return {
      ok: false,
      context: confluence.extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      }),
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid open question resolution payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const pageAccess = await authorizeAndFetchPageForMutation(
    resolverContext,
    payload,
    confluence,
  );
  if (!pageAccess.ok) {
    return { ok: false, context: pageAccess.context, error: pageAccess.error };
  }

  try {
    const updated = await repo.resolveOpenQuestion({
      pageId: pageAccess.page.id,
      specificationId: validation.data.specificationId,
      itemId: validation.data.itemId,
      resolved: validation.data.resolved,
      resolutionNote: validation.data.resolutionNote,
      actorAccountId: resolverContext?.accountId,
    });
    return {
      ok: true,
      specification: updated.specification,
      history: updated.history,
      context: pageAccess.context,
    };
  } catch (error) {
    return {
      ok: false,
      context: pageAccess.context,
      error: toSpecStorageError(
        error,
        'Unable to update open QA question status.',
      ),
    };
  }
}

export async function resolveUpsertQaClarification(
  resolverContext: ForgeResolverContext | undefined,
  payload: UpsertEngineeringClarificationRequest | undefined,
  deps: TeamLensResolverDependencies = {},
): Promise<UpsertQaClarificationResult> {
  const confluence = deps.confluence ?? confluenceService;
  const repo = deps.qaSpecRepository ?? qaSpecificationRepository;

  const validation = validateUpsertEngineeringClarificationRequest(payload);
  if ('issues' in validation) {
    return {
      ok: false,
      context: confluence.extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      }),
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid clarification payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const pageAccess = await authorizeAndFetchPageForMutation(
    resolverContext,
    payload,
    confluence,
  );
  if (!pageAccess.ok) {
    return { ok: false, context: pageAccess.context, error: pageAccess.error };
  }

  try {
    const updated = await repo.upsertClarification({
      pageId: pageAccess.page.id,
      specificationId: validation.data.specificationId,
      clarificationId: validation.data.clarificationId,
      title: validation.data.title,
      question: validation.data.question,
      answer: validation.data.answer,
      approvalStatus: validation.data.approvalStatus,
      relatedRequirementIds: validation.data.relatedRequirementIds,
      relatedFindingIds: validation.data.relatedFindingIds,
      actorAccountId: resolverContext?.accountId,
    });
    return {
      ok: true,
      specification: updated.specification,
      history: updated.history,
      context: pageAccess.context,
    };
  } catch (error) {
    return {
      ok: false,
      context: pageAccess.context,
      error: toSpecStorageError(error, 'Unable to save QA clarification.'),
    };
  }
}

export async function resolveUpdateQaSpecReview(
  resolverContext: ForgeResolverContext | undefined,
  payload: UpdateEngineeringSpecReviewRequest | undefined,
  deps: TeamLensResolverDependencies = {},
): Promise<UpdateQaSpecReviewResult> {
  const confluence = deps.confluence ?? confluenceService;
  const repo = deps.qaSpecRepository ?? qaSpecificationRepository;

  const validation = validateUpdateEngineeringSpecReviewRequest(payload);
  if ('issues' in validation) {
    return {
      ok: false,
      context: confluence.extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      }),
      error: {
        code: 'INVALID_INPUT',
        message: `Invalid review status update payload: ${validation.issues.join('; ')}`,
        retryable: false,
      },
    };
  }

  const pageAccess = await authorizeAndFetchPageForMutation(
    resolverContext,
    payload,
    confluence,
  );
  if (!pageAccess.ok) {
    return { ok: false, context: pageAccess.context, error: pageAccess.error };
  }

  try {
    const updated = await repo.updateReviewStatus({
      pageId: pageAccess.page.id,
      specificationId: validation.data.specificationId,
      status: validation.data.status,
      reviewNotes: validation.data.reviewNotes,
      actorAccountId: resolverContext?.accountId,
    });
    return {
      ok: true,
      specification: updated.specification,
      history: updated.history,
      context: pageAccess.context,
    };
  } catch (error) {
    return {
      ok: false,
      context: pageAccess.context,
      error: toSpecStorageError(
        error,
        'Unable to update QA Specification review status.',
      ),
    };
  }
}

export async function resolveLensOriginalSpecification(
  resolverContext: ForgeResolverContext | undefined,
  payload: GetLensOriginalSpecificationRequest,
  deps: {
    confluence?: ConfluenceService;
    engineeringSpecRepository?: EngineeringSpecificationRepository;
    designSpecRepository?: DesignSpecificationRepository;
    qaSpecRepository?: QaSpecificationRepository;
  } = {},
): Promise<GetLensOriginalSpecificationResult> {
  const confluence = deps.confluence ?? confluenceService;
  const engRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;
  const designRepo = deps.designSpecRepository ?? designSpecificationRepository;
  const qaRepo = deps.qaSpecRepository ?? qaSpecificationRepository;

  const lensSchema = z.object({
    pageId: z.string().trim().min(1).optional(),
    lens: z.enum(['engineering', 'design', 'qa']),
    specificationId: z.string().trim().min(1),
  });
  const parsed = lensSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: 'Invalid original specification request.',
        retryable: false,
      },
    };
  }

  const pageAccess = await authorizeAndFetchPageForMutation(
    resolverContext,
    parsed.data,
    confluence,
  );
  if (!pageAccess.ok) {
    return { ok: false, context: pageAccess.context ?? undefined, error: pageAccess.error };
  }

  const pageId = pageAccess.page.id;
  const specId = parsed.data.specificationId;
  const resolvedCtx = pageAccess.context ?? undefined;

  try {
    if (parsed.data.lens === 'engineering') {
      const orig = engRepo.getOriginalSpecification
        ? await engRepo.getOriginalSpecification(pageId, specId)
        : (await engRepo.getVersion(pageId, specId, { includeOriginal: true }))
            ?.originalSpecification ?? null;
      return {
        ok: true,
        originalSpecification: orig,
        context: resolvedCtx,
      };
    }
    if (parsed.data.lens === 'design') {
      const orig = designRepo.getOriginalSpecification
        ? await designRepo.getOriginalSpecification(pageId, specId)
        : (await designRepo.getVersion(pageId, specId, { includeOriginal: true }))
            ?.originalSpecification ?? null;
      return {
        ok: true,
        originalSpecification: orig,
        context: resolvedCtx,
      };
    }
    const orig = qaRepo.getOriginalSpecification
      ? await qaRepo.getOriginalSpecification(pageId, specId)
      : (await qaRepo.getVersion(pageId, specId, { includeOriginal: true }))
          ?.originalSpecification ?? null;
    return {
      ok: true,
      originalSpecification: orig,
      context: resolvedCtx,
    };
  } catch (error) {
    return {
      ok: false,
      context: resolvedCtx,
      error: toSpecStorageError(
        error,
        'Unable to retrieve original AI specification baseline.',
      ),
    };
  }
}

export async function resolveGetQaSpecVersion(
  resolverContext: ForgeResolverContext | undefined,
  payload: GetEngineeringSpecVersionRequest | undefined,
  deps: TeamLensResolverDependencies = {},
): Promise<GetQaSpecVersionResult> {
  const confluence = deps.confluence ?? confluenceService;
  const repo = deps.qaSpecRepository ?? qaSpecificationRepository;

  const parsed = getEngineeringSpecVersionRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      context: confluence.extractContext(resolverContext?.extension, {
        siteUrl: resolverContext?.siteUrl,
        moduleKey: resolverContext?.moduleKey,
      }),
      error: {
        code: 'INVALID_INPUT',
        message: 'specificationId is required to load a QA Specification version.',
        retryable: false,
      },
    };
  }

  const pageAccess = await authorizeAndFetchPageForMutation(
    resolverContext,
    payload,
    confluence,
  );
  if (!pageAccess.ok) {
    return { ok: false, context: pageAccess.context, error: pageAccess.error };
  }

  try {
    const specification = await repo.getVersion(
      pageAccess.page.id,
      parsed.data.specificationId,
      { includeOriginal: false },
    );
    return { ok: true, specification, context: pageAccess.context };
  } catch (error) {
    return {
      ok: false,
      context: pageAccess.context,
      error: toSpecStorageError(
        error,
        'Unable to retrieve requested QA Specification version.',
      ),
    };
  }
}
