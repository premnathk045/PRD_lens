import type { AsyncEvent } from '@forge/events';
import type { SupportedGeminiModelId } from '../../shared/aiModels';
import {
  designSpecificationService,
  type DesignSpecificationService,
} from '../ai/services/DesignSpecificationService';
import {
  engineeringSpecificationService,
  EngineeringSpecServiceError,
  type EngineeringSpecificationService,
} from '../ai/services/EngineeringSpecificationService';
import { LensServiceError } from '../ai/services/lensGroundingUtils';
import {
  qaSpecificationService,
  type QaSpecificationService,
} from '../ai/services/QaSpecificationService';
import {
  deliveryPlanGenerator,
  type DeliveryPlanGenerator,
} from '../ai/services/DeliveryPlanGenerator';
import {
  ExtractionServiceError,
  requirementsExtractionService,
  type RequirementsExtractionService,
} from '../ai/services/RequirementsExtractionService';
import {
  deriveExtractionId,
  IntelligenceServiceError,
  requirementsIntelligenceService,
  type RequirementsIntelligenceService,
} from '../ai/services/RequirementsIntelligenceService';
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
  EngineeringSpecStorageError,
  type EngineeringSpecificationRepository,
} from '../repositories/EngineeringSpecificationRepository';
import { LensStorageError } from '../repositories/lensStorageUtils';
import {
  qaSpecificationRepository,
  type QaSpecificationRepository,
} from '../repositories/QaSpecificationRepository';
import {
  deliveryPlanRepository,
  type DeliveryPlanRepository,
} from '../repositories/DeliveryPlanRepository';
import {
  jiraProjectRepository,
  type JiraProjectRepository,
} from '../repositories/JiraProjectRepository';
import { toDeliveryPlanError } from '../services/DeliveryPlanService';
import {
  IntelligenceStorageError,
  requirementsIntelligenceRepository,
  type RequirementsIntelligenceRepository,
} from '../repositories/RequirementsIntelligenceRepository';
import type {
  AnalysisJobRecord,
  DeliveryPlanError,
  DeliveryPlanJobRecord,
  EngineeringClarification,
  EngineeringSpecError,
  EngineeringSpecJobRecord,
  ExtractionError,
  IntelligenceError,
  IntelligenceJobRecord,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
} from '../types/index';

export type AnalysisJobType =
  | 'extraction'
  | 'intelligence'
  | 'engineering_spec'
  | 'design_spec'
  | 'qa_spec'
  | 'delivery_plan';

export interface AnalysisQueuePayload extends Record<string, unknown> {
  jobType?: AnalysisJobType;
  jobRunId: string;
  pageId: string;
  pageVersion: number;
  extractionId?: string;
  intelligenceAnalysisId?: string;
  selectedModel?: SupportedGeminiModelId;
  accountId?: string;
}

export interface AnalysisConsumerDependencies {
  extractionService?: RequirementsExtractionService;
  repository?: AnalysisRepository;
  intelligenceService?: RequirementsIntelligenceService;
  intelligenceRepository?: RequirementsIntelligenceRepository;
  engineeringSpecService?: EngineeringSpecificationService;
  engineeringSpecRepository?: EngineeringSpecificationRepository;
  designSpecService?: DesignSpecificationService;
  designSpecRepository?: DesignSpecificationRepository;
  qaSpecService?: QaSpecificationService;
  qaSpecRepository?: QaSpecificationRepository;
  deliveryPlanGenerator?: DeliveryPlanGenerator;
  deliveryPlanRepository?: DeliveryPlanRepository;
  jiraProjectRepository?: JiraProjectRepository;
}

function toExtractionError(error: unknown): ExtractionError {
  if (error instanceof ExtractionServiceError) {
    return error.toExtractionError();
  }
  if (error instanceof AnalysisStorageError) {
    return error.toExtractionError();
  }
  return {
    code: 'UNKNOWN_ERROR',
    message:
      'An unexpected error occurred during background PRD analysis. Any previously saved analysis remains preserved.',
    retryable: true,
  };
}

function toIntelligenceError(error: unknown): IntelligenceError {
  if (error instanceof IntelligenceServiceError) {
    return error.toIntelligenceError();
  }
  if (error instanceof IntelligenceStorageError) {
    return error.toIntelligenceError();
  }
  if (error instanceof AnalysisStorageError) {
    return error.toExtractionError();
  }
  return {
    code: 'UNKNOWN_ERROR',
    message:
      'An unexpected error occurred during background requirements intelligence analysis. Any previously saved analysis remains preserved.',
    retryable: true,
  };
}

export async function processIntelligenceJob(
  payload: AnalysisQueuePayload,
  deps: AnalysisConsumerDependencies = {},
): Promise<void> {
  const intelligenceService =
    deps.intelligenceService ?? requirementsIntelligenceService;
  const extractionRepo = deps.repository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;

  const { jobRunId, pageId, pageVersion } = payload;
  const extractionIdFromPayload = payload.extractionId ?? '';
  const now = () => new Date().toISOString();

  async function saveJobIfCurrent(
    nextStatus: IntelligenceJobRecord['status'],
    error?: IntelligenceError,
    resolvedExtractionId?: string,
  ): Promise<void> {
    try {
      const existingJob = await intelligenceRepo.getJobByPageId(pageId);
      if (existingJob && existingJob.jobRunId !== jobRunId) {
        return;
      }
      await intelligenceRepo.saveJob({
        jobRunId,
        pageId,
        pageVersion,
        extractionId:
          resolvedExtractionId ??
          existingJob?.extractionId ??
          extractionIdFromPayload,
        status: nextStatus,
        startedAt: existingJob?.startedAt ?? now(),
        updatedAt: now(),
        ...(error ? { error } : {}),
      });
    } catch (storageErr) {
      console.error(
        '[AnalysisConsumer] Failed to update intelligence job status',
        {
          jobRunId,
          pageId,
          errorName:
            storageErr instanceof Error ? storageErr.name : 'UnknownError',
        },
      );
    }
  }

  try {
    await saveJobIfCurrent('running');

    const jobInput = await intelligenceRepo.getJobInput(jobRunId);
    if (!jobInput) {
      await saveJobIfCurrent('failed', {
        code: 'STORAGE_ERROR',
        message:
          'Queued intelligence input snapshot could not be found in Forge storage. Please click Analyse Requirements again.',
        retryable: true,
      });
      return;
    }

    const [savedExtraction, previousAnalysis] = await Promise.all([
      extractionRepo.getByPageId(pageId),
      intelligenceRepo.getLatestByPageId(pageId),
    ]);

    if (!savedExtraction) {
      await saveJobIfCurrent('failed', {
        code: 'EXTRACTION_REQUIRED',
        message:
          'No saved Phase 3 extraction was found. Extract requirements first before running Requirements Intelligence.',
        retryable: false,
      });
      return;
    }

    const currentExtractionId = deriveExtractionId(savedExtraction);
    if (
      savedExtraction.pageVersion !== jobInput.page.version.number ||
      currentExtractionId !== jobInput.expectedExtractionId
    ) {
      await saveJobIfCurrent(
        'failed',
        {
          code: 'STALE_EXTRACTION',
          message:
            'Phase 3 extraction changed or became stale while the intelligence job was queued. Refresh and re-run Requirements Intelligence.',
          retryable: true,
        },
        currentExtractionId,
      );
      return;
    }

    const output = await intelligenceService.analyseRequirements({
      savedExtraction,
      page: jobInput.page,
      previousAnalysis,
      aiOptions: {
        ...(payload.selectedModel ? { model: payload.selectedModel } : {}),
        ...(payload.accountId ? { accountId: payload.accountId } : {}),
        jobRunId,
      },
    });

    const recordToSave: StoredRequirementsIntelligence = {
      ...output.document,
      analysisId: output.analysisId,
      pageTitle: jobInput.page.title,
      spaceId: jobInput.page.space.id,
      isMock: output.isMock,
      ...(output.usage ? { usage: output.usage } : {}),
      batchCount: output.batchCount,
      ...(output.previousAnalysisId
        ? { previousAnalysisId: output.previousAnalysisId }
        : {}),
      validationSummary: output.validationSummary,
    };

    await intelligenceRepo.save(recordToSave);
    await saveJobIfCurrent('completed', undefined, output.extractionId);
  } catch (error) {
    const intelligenceError = toIntelligenceError(error);
    console.error('[AnalysisConsumer] Background intelligence analysis failed', {
      jobRunId,
      pageId,
      code: intelligenceError.code,
    });
    await saveJobIfCurrent('failed', intelligenceError);
  } finally {
    await intelligenceRepo.deleteJobInput(jobRunId);
  }
}

function toEngineeringSpecError(error: unknown): EngineeringSpecError {
  if (error instanceof EngineeringSpecServiceError) {
    return error.toEngineeringSpecError();
  }
  if (error instanceof LensServiceError) {
    return error.toEngineeringSpecError();
  }
  if (error instanceof EngineeringSpecStorageError) {
    return error.toEngineeringSpecError();
  }
  if (error instanceof LensStorageError) {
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
  if (
    typeof error === 'object' &&
    error !== null &&
    'toEngineeringSpecError' in error &&
    typeof (error as { toEngineeringSpecError?: unknown })
      .toEngineeringSpecError === 'function'
  ) {
    return (
      error as { toEngineeringSpecError: () => EngineeringSpecError }
    ).toEngineeringSpecError();
  }
  return {
    code: 'UNKNOWN_ERROR',
    message:
      'An unexpected error occurred during background Engineering Specification generation. Any previously saved specification remains preserved.',
    retryable: true,
  };
}

export async function processEngineeringSpecJob(
  payload: AnalysisQueuePayload,
  deps: AnalysisConsumerDependencies = {},
): Promise<void> {
  const engSpecService =
    deps.engineeringSpecService ?? engineeringSpecificationService;
  const extractionRepo = deps.repository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;

  const { jobRunId, pageId, pageVersion } = payload;
  const extractionIdFromPayload = payload.extractionId ?? '';
  const intelligenceIdFromPayload = payload.intelligenceAnalysisId ?? '';
  const now = () => new Date().toISOString();

  async function saveJobIfCurrent(
    nextStatus: EngineeringSpecJobRecord['status'],
    error?: EngineeringSpecError,
    resolvedExtractionId?: string,
    resolvedIntelligenceId?: string,
  ): Promise<void> {
    try {
      const existingJob = await engSpecRepo.getJobByPageId(pageId);
      if (existingJob && existingJob.jobRunId !== jobRunId) {
        return;
      }
      await engSpecRepo.saveJob({
        jobRunId,
        pageId,
        pageVersion,
        extractionId:
          resolvedExtractionId ??
          existingJob?.extractionId ??
          extractionIdFromPayload,
        intelligenceAnalysisId:
          resolvedIntelligenceId ??
          existingJob?.intelligenceAnalysisId ??
          intelligenceIdFromPayload,
        status: nextStatus,
        startedAt: existingJob?.startedAt ?? now(),
        updatedAt: now(),
        ...(error ? { error } : {}),
      });
    } catch (storageErr) {
      console.error(
        '[AnalysisConsumer] Failed to update engineering spec job status',
        {
          jobRunId,
          pageId,
          errorName:
            storageErr instanceof Error ? storageErr.name : 'UnknownError',
        },
      );
    }
  }

  try {
    await saveJobIfCurrent('running');

    const jobInput = await engSpecRepo.getJobInput(jobRunId);
    if (!jobInput) {
      await saveJobIfCurrent('failed', {
        code: 'STORAGE_ERROR',
        message:
          'Queued engineering specification input snapshot could not be found in Forge storage. Please click Generate Engineering Specification again.',
        retryable: true,
      });
      return;
    }

    const [savedExtraction, savedIntelligence, previousSpec] = await Promise.all([
      extractionRepo.getByPageId(pageId),
      intelligenceRepo.getLatestByPageId(pageId),
      engSpecRepo.getLatestByPageId(pageId),
    ]);

    if (!savedExtraction) {
      await saveJobIfCurrent('failed', {
        code: 'EXTRACTION_REQUIRED',
        message:
          'No saved Phase 3 extraction was found. Complete Requirements Extraction before generating an Engineering Specification.',
        retryable: false,
      });
      return;
    }

    const currentExtractionId = deriveExtractionId(savedExtraction);
    if (
      savedExtraction.pageVersion !== jobInput.page.version.number ||
      currentExtractionId !== jobInput.expectedExtractionId
    ) {
      await saveJobIfCurrent(
        'failed',
        {
          code: 'STALE_EXTRACTION',
          message:
            'Phase 3 extraction changed or became stale while generation was queued. Refresh and re-generate.',
          retryable: true,
        },
        currentExtractionId,
      );
      return;
    }

    if (!savedIntelligence) {
      await saveJobIfCurrent(
        'failed',
        {
          code: 'INTELLIGENCE_REQUIRED',
          message:
            'No saved Phase 4 Requirements Intelligence was found. Complete Requirements Intelligence first.',
          retryable: false,
        },
        currentExtractionId,
      );
      return;
    }

    if (
      savedIntelligence.analysisId !== jobInput.expectedIntelligenceAnalysisId ||
      savedIntelligence.source.extractionId !== currentExtractionId ||
      savedIntelligence.source.pageVersion !== jobInput.page.version.number
    ) {
      await saveJobIfCurrent(
        'failed',
        {
          code: 'STALE_INTELLIGENCE',
          message:
            'Phase 4 Requirements Intelligence changed or became stale while generation was queued. Refresh and re-generate.',
          retryable: true,
        },
        currentExtractionId,
        savedIntelligence.analysisId,
      );
      return;
    }

    const validReqIds = new Set(
      savedExtraction.extraction.requirements.map((r) => r.id),
    );
    const validFindingIds = new Set(
      savedIntelligence.findings.map((f) => f.id),
    );

    const carriedClarifications: EngineeringClarification[] = (
      previousSpec?.clarifications ?? []
    ).map((clr) => ({
      ...clr,
      relatedRequirementIds: clr.relatedRequirementIds.filter((id) =>
        validReqIds.has(id),
      ),
      relatedFindingIds: clr.relatedFindingIds.filter((id) =>
        validFindingIds.has(id),
      ),
      carriedOverFromSpecId:
        clr.carriedOverFromSpecId ?? previousSpec?.specificationId,
    }));

    const output = await engSpecService.generateSpecification({
      savedExtraction,
      savedIntelligence,
      page: jobInput.page,
      clarifications: carriedClarifications,
      previousSpecification: previousSpec,
      acknowledgeUnresolvedRisks: jobInput.acknowledgeUnresolvedRisks,
      aiOptions: {
        ...(payload.selectedModel ? { model: payload.selectedModel } : {}),
        ...(payload.accountId ? { accountId: payload.accountId } : {}),
        jobRunId,
      },
    });

    const generatedAt = output.document.metadata.generatedAt;
    const recordToSave: StoredEngineeringSpecification = {
      specificationId: output.specificationId,
      pageId: jobInput.page.id,
      pageTitle: jobInput.page.title,
      spaceId: jobInput.page.space.id,
      pageVersion: jobInput.page.version.number,
      extractionId: output.extractionId,
      intelligenceAnalysisId: output.intelligenceAnalysisId,
      schemaVersion: output.document.schemaVersion,
      originalSpecification: output.document,
      editedSpecification: structuredClone(output.document),
      itemEdits: [],
      recommendationDecisions: [],
      clarifications: carriedClarifications,
      review: {
        status: 'draft',
        lastModifiedAt: generatedAt,
      },
      provider: output.provider,
      model: output.model,
      isMock: output.isMock,
      generatedAt,
      lastUpdatedAt: generatedAt,
      ...(output.usage ? { usage: output.usage } : {}),
      batchCount: output.batchCount,
      ...(output.previousSpecificationId
        ? { previousSpecificationId: output.previousSpecificationId }
        : {}),
      acknowledgedUnresolvedRisks: output.acknowledgedUnresolvedRisks,
      validationSummary: output.validationSummary,
    };

    await engSpecRepo.save(recordToSave);
    await saveJobIfCurrent(
      'completed',
      undefined,
      output.extractionId,
      output.intelligenceAnalysisId,
    );
  } catch (error) {
    const specError = toEngineeringSpecError(error);
    console.error(
      '[AnalysisConsumer] Background engineering specification generation failed',
      {
        jobRunId,
        pageId,
        code: specError.code,
        errorName: error instanceof Error ? error.name : typeof error,
      },
    );
    await saveJobIfCurrent('failed', specError);
  } finally {
    await engSpecRepo.deleteJobInput(jobRunId);
  }
}

export async function processDesignSpecJob(
  payload: AnalysisQueuePayload,
  deps: AnalysisConsumerDependencies = {},
): Promise<void> {
  await processTeamLensSpecJob('design', payload, deps);
}

export async function processQaSpecJob(
  payload: AnalysisQueuePayload,
  deps: AnalysisConsumerDependencies = {},
): Promise<void> {
  await processTeamLensSpecJob('qa', payload, deps);
}

async function processTeamLensSpecJob(
  lens: 'design' | 'qa',
  payload: AnalysisQueuePayload,
  deps: AnalysisConsumerDependencies = {},
): Promise<void> {
  const extractionRepo = deps.repository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;
  const designRepo = deps.designSpecRepository ?? designSpecificationRepository;
  const qaRepo = deps.qaSpecRepository ?? qaSpecificationRepository;
  const lensRepo = lens === 'design' ? designRepo : qaRepo;
  const lensLabel = lens === 'design' ? 'Design Specification' : 'QA Specification';

  const { jobRunId, pageId, pageVersion } = payload;
  const extractionIdFromPayload = payload.extractionId ?? '';
  const intelligenceIdFromPayload = payload.intelligenceAnalysisId ?? '';
  const now = () => new Date().toISOString();

  async function saveJobIfCurrent(
    nextStatus: EngineeringSpecJobRecord['status'],
    error?: EngineeringSpecError,
    resolvedExtractionId?: string,
    resolvedIntelligenceId?: string,
  ): Promise<void> {
    try {
      const existingJob = await lensRepo.getJobByPageId(pageId);
      if (existingJob && existingJob.jobRunId !== jobRunId) {
        return;
      }
      await lensRepo.saveJob({
        jobRunId,
        pageId,
        pageVersion,
        extractionId:
          resolvedExtractionId ??
          existingJob?.extractionId ??
          extractionIdFromPayload,
        intelligenceAnalysisId:
          resolvedIntelligenceId ??
          existingJob?.intelligenceAnalysisId ??
          intelligenceIdFromPayload,
        status: nextStatus,
        startedAt: existingJob?.startedAt ?? now(),
        updatedAt: now(),
        ...(error ? { error } : {}),
      });
    } catch (storageErr) {
      console.error(`[AnalysisConsumer] Failed to update ${lens} job status`, {
        jobRunId,
        pageId,
        errorName:
          storageErr instanceof Error ? storageErr.name : 'UnknownError',
      });
    }
  }

  try {
    await saveJobIfCurrent('running');

    const jobInput = await lensRepo.getJobInput(jobRunId);
    if (!jobInput) {
      await saveJobIfCurrent('failed', {
        code: 'STORAGE_ERROR',
        message: `Queued ${lensLabel} input snapshot could not be found in Forge storage. Please regenerate.`,
        retryable: true,
      });
      return;
    }

    const [savedExtraction, savedIntelligence, savedEngineeringSpec] =
      await Promise.all([
        extractionRepo.getByPageId(pageId),
        intelligenceRepo.getLatestByPageId(pageId),
        engSpecRepo.getLatestByPageId(pageId).catch(() => null),
      ]);

    if (!savedExtraction) {
      await saveJobIfCurrent('failed', {
        code: 'EXTRACTION_REQUIRED',
        message: `No saved Phase 3 extraction was found. Complete Requirements Extraction before generating a ${lensLabel}.`,
        retryable: false,
      });
      return;
    }

    const currentExtractionId = deriveExtractionId(savedExtraction);
    if (
      savedExtraction.pageVersion !== jobInput.page.version.number ||
      currentExtractionId !== jobInput.expectedExtractionId
    ) {
      await saveJobIfCurrent(
        'failed',
        {
          code: 'STALE_EXTRACTION',
          message:
            'Phase 3 extraction changed or became stale while generation was queued. Refresh and re-generate.',
          retryable: true,
        },
        currentExtractionId,
      );
      return;
    }

    if (!savedIntelligence) {
      await saveJobIfCurrent(
        'failed',
        {
          code: 'INTELLIGENCE_REQUIRED',
          message: `No saved Phase 4 Requirements Intelligence was found. Complete Requirements Intelligence before generating a ${lensLabel}.`,
          retryable: false,
        },
        currentExtractionId,
      );
      return;
    }

    if (
      savedIntelligence.analysisId !== jobInput.expectedIntelligenceAnalysisId ||
      savedIntelligence.source.extractionId !== currentExtractionId ||
      savedIntelligence.source.pageVersion !== jobInput.page.version.number
    ) {
      await saveJobIfCurrent(
        'failed',
        {
          code: 'STALE_INTELLIGENCE',
          message:
            'Phase 4 Requirements Intelligence changed or became stale while generation was queued. Refresh and re-generate.',
          retryable: true,
        },
        currentExtractionId,
        savedIntelligence.analysisId,
      );
      return;
    }

    const validReqIds = new Set(
      savedExtraction.extraction.requirements.map((r) => r.id),
    );
    const validFindingIds = new Set(
      savedIntelligence.findings.map((f) => f.id),
    );

    const buildClarificationCarryover = (
      ownPrev: EngineeringClarification[] | undefined,
      prevSpecId: string | undefined,
    ): EngineeringClarification[] => {
      const own = (ownPrev ?? []).map((clr) => ({
        ...clr,
        relatedRequirementIds: clr.relatedRequirementIds.filter((id) =>
          validReqIds.has(id),
        ),
        relatedFindingIds: clr.relatedFindingIds.filter((id) =>
          validFindingIds.has(id),
        ),
        carriedOverFromSpecId: clr.carriedOverFromSpecId ?? prevSpecId,
      }));
      // Include approved Engineering clarifications as additional read-only context if not already present
      const ownIds = new Set(own.map((c) => c.id));
      const approvedEng = (savedEngineeringSpec?.clarifications ?? [])
        .filter((c) => c.approvalStatus === 'approved' && !ownIds.has(c.id))
        .map((clr) => ({
          ...clr,
          relatedRequirementIds: clr.relatedRequirementIds.filter((id) =>
            validReqIds.has(id),
          ),
          relatedFindingIds: clr.relatedFindingIds.filter((id) =>
            validFindingIds.has(id),
          ),
        }));
      return [...own, ...approvedEng];
    };

    if (lens === 'design') {
      const prevSpec = await designRepo.getLatestByPageId(pageId);
      const clarifications = buildClarificationCarryover(
        prevSpec?.clarifications,
        prevSpec?.specificationId,
      );
      const service = deps.designSpecService ?? designSpecificationService;
      const output = await service.generateSpecification({
        savedExtraction,
        savedIntelligence,
        page: jobInput.page,
        savedEngineeringSpec,
        clarifications,
        previousSpecification: prevSpec,
        aiOptions: {
          ...(payload.selectedModel ? { model: payload.selectedModel } : {}),
          ...(payload.accountId ? { accountId: payload.accountId } : {}),
          jobRunId,
        },
      });

      const generatedAt = output.document.metadata.generatedAt;
      const recordToSave: StoredDesignSpecification = {
        specificationId: output.specificationId,
        specificationVersion: output.specificationVersion,
        pageId: jobInput.page.id,
        pageTitle: jobInput.page.title,
        spaceId: jobInput.page.space.id,
        pageVersion: jobInput.page.version.number,
        extractionId: output.extractionId,
        intelligenceAnalysisId: output.intelligenceAnalysisId,
        ...(output.engineeringSpecificationId
          ? { engineeringSpecificationId: output.engineeringSpecificationId }
          : {}),
        schemaVersion: output.document.schemaVersion,
        originalSpecification: output.document,
        editedSpecification: structuredClone(output.document),
        itemEdits: [],
        recommendationDecisions: [],
        clarifications,
        review: {
          status: 'draft',
          lastModifiedAt: generatedAt,
        },
        provider: output.provider,
        model: output.model,
        isMock: output.isMock,
        generatedAt,
        lastUpdatedAt: generatedAt,
        ...(output.usage ? { usage: output.usage } : {}),
        batchCount: output.batchCount,
        ...(output.previousSpecificationId
          ? { previousSpecificationId: output.previousSpecificationId }
          : {}),
        validationSummary: output.validationSummary,
      };
      await designRepo.save(recordToSave);
      await saveJobIfCurrent(
        'completed',
        undefined,
        output.extractionId,
        output.intelligenceAnalysisId,
      );
    } else {
      const prevSpec = await qaRepo.getLatestByPageId(pageId);
      const clarifications = buildClarificationCarryover(
        prevSpec?.clarifications,
        prevSpec?.specificationId,
      );
      const service = deps.qaSpecService ?? qaSpecificationService;
      const output = await service.generateSpecification({
        savedExtraction,
        savedIntelligence,
        page: jobInput.page,
        savedEngineeringSpec,
        clarifications,
        previousSpecification: prevSpec,
        aiOptions: {
          ...(payload.selectedModel ? { model: payload.selectedModel } : {}),
          ...(payload.accountId ? { accountId: payload.accountId } : {}),
          jobRunId,
        },
      });

      const generatedAt = output.document.metadata.generatedAt;
      const recordToSave: StoredQaSpecification = {
        specificationId: output.specificationId,
        specificationVersion: output.specificationVersion,
        pageId: jobInput.page.id,
        pageTitle: jobInput.page.title,
        spaceId: jobInput.page.space.id,
        pageVersion: jobInput.page.version.number,
        extractionId: output.extractionId,
        intelligenceAnalysisId: output.intelligenceAnalysisId,
        ...(output.engineeringSpecificationId
          ? { engineeringSpecificationId: output.engineeringSpecificationId }
          : {}),
        schemaVersion: output.document.schemaVersion,
        originalSpecification: output.document,
        editedSpecification: structuredClone(output.document),
        itemEdits: [],
        recommendationDecisions: [],
        clarifications,
        review: {
          status: 'draft',
          lastModifiedAt: generatedAt,
        },
        provider: output.provider,
        model: output.model,
        isMock: output.isMock,
        generatedAt,
        lastUpdatedAt: generatedAt,
        ...(output.usage ? { usage: output.usage } : {}),
        batchCount: output.batchCount,
        ...(output.previousSpecificationId
          ? { previousSpecificationId: output.previousSpecificationId }
          : {}),
        validationSummary: output.validationSummary,
      };
      await qaRepo.save(recordToSave);
      await saveJobIfCurrent(
        'completed',
        undefined,
        output.extractionId,
        output.intelligenceAnalysisId,
      );
    }
  } catch (error) {
    const specError = toEngineeringSpecError(error);
    console.error(
      `[AnalysisConsumer] Background ${lens} specification generation failed`,
      {
        jobRunId,
        pageId,
        code: specError.code,
        errorName: error instanceof Error ? error.name : typeof error,
      },
    );
    await saveJobIfCurrent('failed', specError);
  } finally {
    await lensRepo.deleteJobInput(jobRunId);
  }
}

export async function processDeliveryPlanJob(
  payload: AnalysisQueuePayload,
  deps: AnalysisConsumerDependencies = {},
): Promise<void> {
  const extractionRepo = deps.repository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;
  const designRepo = deps.designSpecRepository ?? designSpecificationRepository;
  const qaRepo = deps.qaSpecRepository ?? qaSpecificationRepository;
  const projectRepo = deps.jiraProjectRepository ?? jiraProjectRepository;
  const planRepo = deps.deliveryPlanRepository ?? deliveryPlanRepository;
  const generator = deps.deliveryPlanGenerator ?? deliveryPlanGenerator;

  const { jobRunId, pageId, pageVersion } = payload;
  const extractionIdFromPayload = payload.extractionId ?? '';
  const intelligenceIdFromPayload = payload.intelligenceAnalysisId ?? '';
  const now = () => new Date().toISOString();

  async function saveJobIfCurrent(
    nextStatus: DeliveryPlanJobRecord['status'],
    error?: DeliveryPlanError,
  ): Promise<void> {
    try {
      const existingJob = await planRepo.getJobByPageId(pageId);
      if (existingJob && existingJob.jobRunId !== jobRunId) {
        return;
      }
      await planRepo.saveJob({
        jobRunId,
        pageId,
        pageVersion,
        extractionId: existingJob?.extractionId ?? extractionIdFromPayload,
        intelligenceAnalysisId:
          existingJob?.intelligenceAnalysisId ?? intelligenceIdFromPayload,
        includedLenses: existingJob?.includedLenses ?? [
          'engineering',
          'design',
          'qa',
        ],
        status: nextStatus,
        startedAt: existingJob?.startedAt ?? now(),
        updatedAt: now(),
        ...(error ? { error } : {}),
      });
    } catch (storageErr) {
      console.error(
        '[AnalysisConsumer] Failed to update delivery plan job status',
        {
          jobRunId,
          pageId,
          errorName:
            storageErr instanceof Error ? storageErr.name : 'UnknownError',
        },
      );
    }
  }

  try {
    await saveJobIfCurrent('running');

    const jobInput = await planRepo.getJobInput(jobRunId);
    if (!jobInput) {
      await saveJobIfCurrent('failed', {
        code: 'STORAGE_ERROR',
        message:
          'Queued delivery plan input snapshot could not be found in Forge storage. Please regenerate.',
        retryable: true,
      });
      return;
    }

    const [
      association,
      savedExtraction,
      savedIntelligence,
      engineeringSpec,
      designSpec,
      qaSpec,
      previousPlan,
    ] = await Promise.all([
      projectRepo.getByPageId(pageId),
      extractionRepo.getByPageId(pageId),
      intelligenceRepo.getLatestByPageId(pageId),
      engSpecRepo.getLatestByPageId(pageId).catch(() => null),
      designRepo.getLatestByPageId(pageId).catch(() => null),
      qaRepo.getLatestByPageId(pageId).catch(() => null),
      planRepo.getLatestByPageId(pageId).catch(() => null),
    ]);

    if (!association) {
      await saveJobIfCurrent('failed', {
        code: 'JIRA_PROJECT_REQUIRED',
        message:
          'Jira project association was removed before generation ran. Reconnect a Jira project first.',
        retryable: false,
      });
      return;
    }

    if (!savedExtraction || !savedIntelligence) {
      await saveJobIfCurrent('failed', {
        code: !savedExtraction ? 'EXTRACTION_REQUIRED' : 'INTELLIGENCE_REQUIRED',
        message: !savedExtraction
          ? 'Requirements Extraction is required before generating a delivery plan.'
          : 'Requirements Intelligence is required before generating a delivery plan.',
        retryable: false,
      });
      return;
    }

    const plan = await generator.generateDeliveryPlan({
      page: jobInput.page,
      association,
      savedExtraction,
      savedIntelligence,
      engineeringSpec,
      designSpec,
      qaSpec,
      selectedLenses: jobInput.selectedLenses,
      allowPartialSpecs: jobInput.allowPartialSpecs,
      previousPlan,
      aiOptions: {
        ...(payload.selectedModel ? { model: payload.selectedModel } : {}),
        ...(payload.accountId ? { accountId: payload.accountId } : {}),
        jobRunId,
      },
    });

    await planRepo.save(plan);
    await saveJobIfCurrent('completed');
  } catch (error) {
    const planError = toDeliveryPlanError(
      error,
      'Unexpected error during background Jira delivery plan generation. Any previously saved delivery plan remains preserved.',
    );
    console.error('[AnalysisConsumer] Background delivery plan generation failed', {
      jobRunId,
      pageId,
      code: planError.code,
    });
    await saveJobIfCurrent('failed', planError);
  } finally {
    await planRepo.deleteJobInput(jobRunId);
  }
}

export async function processAnalysisJob(
  payload: AnalysisQueuePayload,
  deps: AnalysisConsumerDependencies = {},
): Promise<void> {
  if (payload.jobType === 'intelligence') {
    await processIntelligenceJob(payload, deps);
    return;
  }
  if (payload.jobType === 'engineering_spec') {
    await processEngineeringSpecJob(payload, deps);
    return;
  }
  if (payload.jobType === 'design_spec') {
    await processDesignSpecJob(payload, deps);
    return;
  }
  if (payload.jobType === 'qa_spec') {
    await processQaSpecJob(payload, deps);
    return;
  }
  if (payload.jobType === 'delivery_plan') {
    await processDeliveryPlanJob(payload, deps);
    return;
  }

  const extractionService =
    deps.extractionService ?? requirementsExtractionService;
  const repository = deps.repository ?? analysisRepository;

  const { jobRunId, pageId, pageVersion } = payload;
  const now = () => new Date().toISOString();

  async function saveJobIfCurrent(
    nextStatus: AnalysisJobRecord['status'],
    error?: ExtractionError,
  ): Promise<void> {
    try {
      const existingJob = await repository.getJobByPageId(pageId);
      if (existingJob && existingJob.jobRunId !== jobRunId) {
        // A newer analysis job superseded this one.
        return;
      }
      await repository.saveJob({
        jobRunId,
        pageId,
        pageVersion,
        status: nextStatus,
        startedAt: existingJob?.startedAt ?? now(),
        updatedAt: now(),
        ...(error ? { error } : {}),
      });
    } catch (storageErr) {
      console.error('[AnalysisConsumer] Failed to update job status', {
        jobRunId,
        pageId,
        errorName: storageErr instanceof Error ? storageErr.name : 'UnknownError',
      });
    }
  }

  try {
    await saveJobIfCurrent('running');

    const page = await repository.getJobInput(jobRunId);
    if (!page) {
      await saveJobIfCurrent('failed', {
        code: 'STORAGE_ERROR',
        message:
          'Queued PRD snapshot could not be found in Forge storage. Please click Extract requirements to try again.',
        retryable: true,
      });
      return;
    }

    const output = await extractionService.extractFromPage(page, {
      ...(payload.selectedModel ? { model: payload.selectedModel } : {}),
      ...(payload.accountId ? { accountId: payload.accountId } : {}),
      jobRunId,
    });

    const isEmptyExtraction =
      output.extraction.requirements.length === 0 &&
      !output.extraction.executiveSummary &&
      !output.extraction.problemStatement &&
      output.extraction.objectives.length === 0 &&
      output.extraction.acceptanceCriteria.length === 0;

    if (isEmptyExtraction) {
      await saveJobIfCurrent('failed', {
        code: 'EMPTY_AI_RESPONSE',
        message:
          'The AI extraction returned no requirements or summary content. Any previously saved extraction remains preserved—please retry.',
        retryable: true,
      });
      return;
    }

    const recordToSave: StoredPrdAnalysis = {
      pageId: page.id,
      pageTitle: page.title,
      spaceId: page.space.id,
      pageVersion: page.version.number,
      schemaVersion: output.extraction.schemaVersion,
      extraction: output.extraction,
      provider: output.provider,
      model: output.model,
      analyzedAt: output.analyzedAt,
      isMock: output.isMock,
      ...(output.usage ? { usage: output.usage } : {}),
      chunkCount: output.chunkCount,
    };

    await repository.save(recordToSave);
    await saveJobIfCurrent('completed');
  } catch (error) {
    const extractionError = toExtractionError(error);
    console.error('[AnalysisConsumer] Background analysis failed', {
      jobRunId,
      pageId,
      code: extractionError.code,
    });
    await saveJobIfCurrent('failed', extractionError);
  } finally {
    await repository.deleteJobInput(jobRunId);
  }
}

export async function analysisConsumerHandler(
  event: AsyncEvent<AnalysisQueuePayload>,
): Promise<void> {
  const body = event?.body;
  if (
    !body ||
    typeof body.jobRunId !== 'string' ||
    typeof body.pageId !== 'string' ||
    typeof body.pageVersion !== 'number'
  ) {
    console.error('[AnalysisConsumer] Received malformed queue event payload');
    return;
  }

  await processAnalysisJob(body);
}
