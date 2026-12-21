import type {
  PrdTargetRequest,
  WorkspaceBundleResult,
} from '../../shared/types';
import type { ForgeResolverContext } from '../types/index';
import { getUnresolvedHighSeverityFindings } from '../ai/services/EngineeringSpecificationService';
import { deriveExtractionId } from '../ai/services/RequirementsIntelligenceService';
import { analysisRepository } from '../repositories/analysisRepository';
import { deliveryPlanRepository } from '../repositories/DeliveryPlanRepository';
import { designSpecificationRepository } from '../repositories/DesignSpecificationRepository';
import { engineeringSpecificationRepository } from '../repositories/EngineeringSpecificationRepository';
import { jiraIssueMappingRepository } from '../repositories/JiraIssueMappingRepository';
import { jiraProjectRepository } from '../repositories/JiraProjectRepository';
import { jiraProjectCreationRepository } from '../repositories/JiraProjectCreationRepository';
import { jiraSyncRepository } from '../repositories/JiraSyncRepository';
import { qaSpecificationRepository } from '../repositories/QaSpecificationRepository';
import { requirementsIntelligenceRepository } from '../repositories/RequirementsIntelligenceRepository';
import { changeImpactService } from './ChangeImpactService';
import { confluencePublishingService } from './ConfluencePublishingService';
import { confluenceService } from './confluenceService';
import { deliveryPlanService } from './DeliveryPlanService';
import { jiraProjectService } from './JiraProjectService';
import { jiraProjectCreationService } from './JiraProjectCreationService';
import { traceabilityService } from './TraceabilityService';

const STALE_JOB_TIMEOUT_MS = 320_000;

function isActiveJob(
  job: { status: string; updatedAt: string } | null | undefined,
): boolean {
  if (!job || (job.status !== 'pending' && job.status !== 'running')) {
    return false;
  }
  const updatedMs = Date.parse(job.updatedAt);
  if (!Number.isFinite(updatedMs)) {
    return true;
  }
  return Date.now() - updatedMs < STALE_JOB_TIMEOUT_MS;
}

function buildTargetedContext(
  resolverContext: ForgeResolverContext | undefined,
  payload?: PrdTargetRequest,
): ForgeResolverContext | undefined {
  const requestedPageId = payload?.pageId?.trim();
  if (!requestedPageId) {
    return resolverContext;
  }
  return {
    ...resolverContext,
    extension: {
      ...resolverContext?.extension,
      content: {
        id: requestedPageId,
        type: 'page',
      },
    },
  };
}

export async function getWorkspaceBundle(
  resolverContext: ForgeResolverContext | undefined,
  payload?: PrdTargetRequest,
): Promise<WorkspaceBundleResult> {
  const targetedContext = buildTargetedContext(resolverContext, payload);
  const pageResult = await confluenceService.getCurrentPage(targetedContext);
  if ('error' in pageResult) {
    return {
      ok: false,
      error: pageResult.error,
      context: pageResult.context ?? undefined,
    };
  }

  const { page, context } = pageResult;

  // Read every KVS record for this pageId exactly once in parallel.
  const [
    savedExtraction,
    extractionJob,
    savedIntelligence,
    intelligenceHistory,
    intelligenceJob,
    savedEngSpec,
    engSpecHistory,
    engSpecJob,
    savedDesignSpec,
    designSpecHistory,
    designSpecJob,
    savedQaSpec,
    qaSpecHistory,
    qaSpecJob,
    jiraAssociation,
    jiraCreationRecord,
    deliveryPlan,
    deliveryPlanHistory,
    deliveryPlanJob,
    jiraMappings,
    impactSnapshot,
    jiraSyncHistory,
  ] = await Promise.all([
    analysisRepository.getByPageId(page.id).catch(() => null),
    analysisRepository.getJobByPageId(page.id).catch(() => null),
    requirementsIntelligenceRepository.getLatestByPageId(page.id).catch(() => null),
    requirementsIntelligenceRepository.getHistoryByPageId(page.id).catch(() => []),
    requirementsIntelligenceRepository.getJobByPageId(page.id).catch(() => null),
    engineeringSpecificationRepository
      .getLatestByPageId(page.id, { includeOriginal: false })
      .catch(() => null),
    engineeringSpecificationRepository.getHistoryByPageId(page.id).catch(() => []),
    engineeringSpecificationRepository.getJobByPageId(page.id).catch(() => null),
    designSpecificationRepository
      .getLatestByPageId(page.id, { includeOriginal: false })
      .catch(() => null),
    designSpecificationRepository.getHistoryByPageId(page.id).catch(() => []),
    designSpecificationRepository.getJobByPageId(page.id).catch(() => null),
    qaSpecificationRepository
      .getLatestByPageId(page.id, { includeOriginal: false })
      .catch(() => null),
    qaSpecificationRepository.getHistoryByPageId(page.id).catch(() => []),
    qaSpecificationRepository.getJobByPageId(page.id).catch(() => null),
    jiraProjectRepository.getByPageId(page.id).catch(() => null),
    jiraProjectCreationRepository.getByPageId(page.id).catch(() => null),
    deliveryPlanRepository.getLatestByPageId(page.id).catch(() => null),
    deliveryPlanRepository.getHistoryByPageId(page.id).catch(() => []),
    deliveryPlanRepository.getJobByPageId(page.id).catch(() => null),
    jiraIssueMappingRepository.listByPageId(page.id).catch(() => []),
    jiraSyncRepository.getImpactSnapshot(page.id).catch(() => null),
    jiraSyncRepository.getSyncHistory(page.id).catch(() => []),
  ]);

  const currentExtractionId = savedExtraction
    ? deriveExtractionId(savedExtraction)
    : null;
  const currentIntelligenceAnalysisId = savedIntelligence?.analysisId ?? null;
  const currentEngineeringSpecId = savedEngSpec?.specificationId ?? null;

  // Evaluate publication statuses & Jira services using preloaded records (zero duplicate KVS reads).
  const [
    engPublication,
    designPublication,
    qaPublication,
    jiraConnection,
    jiraProjectCreation,
    jiraDeliveryPlan,
    jiraTraceability,
    jiraChangeImpact,
  ] = await Promise.all([
    confluencePublishingService.getPublicationStatus(targetedContext, 'engineering', {
      page,
      context,
      savedExtraction,
      savedIntelligence,
      rawSpec: savedEngSpec,
    }),
    confluencePublishingService.getPublicationStatus(targetedContext, 'design', {
      page,
      context,
      savedExtraction,
      savedIntelligence,
      rawSpec: savedDesignSpec,
    }),
    confluencePublishingService.getPublicationStatus(targetedContext, 'qa', {
      page,
      context,
      savedExtraction,
      savedIntelligence,
      rawSpec: savedQaSpec,
    }),
    jiraProjectService.getConnectionStatus(page, context, targetedContext, {
      association: jiraAssociation,
    }),
    jiraProjectCreationService.getCreationState(page, context, {
      record: jiraCreationRecord,
    }),
    deliveryPlanService.getSavedPlan(page, context, {
      association: jiraAssociation,
      plan: deliveryPlan,
      history: deliveryPlanHistory,
      savedExtraction,
      savedIntelligence,
      engSpec: savedEngSpec,
      designSpec: savedDesignSpec,
      qaSpec: savedQaSpec,
      existingJob: deliveryPlanJob,
    }),
    traceabilityService.getTraceability(page, context, {
      savedExtraction,
      savedIntelligence,
      plan: deliveryPlan,
      mappings: jiraMappings,
    }),
    changeImpactService.getChangeImpact(page, context, {
      plan: deliveryPlan,
      extraction: savedExtraction,
      intelligence: savedIntelligence,
      engSpec: savedEngSpec,
      designSpec: savedDesignSpec,
      qaSpec: savedQaSpec,
      snapshot: impactSnapshot,
      syncHistory: jiraSyncHistory,
    }),
  ]);

  return {
    ok: true,
    page,
    context,
    extraction: {
      ok: true,
      analysis: savedExtraction,
      activeJob: isActiveJob(extractionJob) ? extractionJob : null,
      context,
    },
    intelligence: {
      ok: true,
      intelligence: savedIntelligence,
      history: intelligenceHistory,
      currentExtractionId,
      extractionPageVersion: savedExtraction?.pageVersion ?? null,
      activeJob: isActiveJob(intelligenceJob) ? intelligenceJob : null,
      context,
    },
    engineeringSpec: {
      ok: true,
      specification: savedEngSpec,
      history: engSpecHistory,
      currentExtractionId,
      extractionPageVersion: savedExtraction?.pageVersion ?? null,
      currentIntelligenceAnalysisId,
      intelligencePageVersion: savedIntelligence?.source.pageVersion ?? null,
      intelligenceExtractionId: savedIntelligence?.source.extractionId ?? null,
      unresolvedHighSeverityCount: savedIntelligence
        ? getUnresolvedHighSeverityFindings(savedIntelligence).length
        : 0,
      activeJob: isActiveJob(engSpecJob) ? engSpecJob : null,
      context,
    },
    designSpec: {
      ok: true,
      specification: savedDesignSpec,
      history: designSpecHistory,
      currentExtractionId,
      extractionPageVersion: savedExtraction?.pageVersion ?? null,
      currentIntelligenceAnalysisId,
      intelligencePageVersion: savedIntelligence?.source.pageVersion ?? null,
      intelligenceExtractionId: savedIntelligence?.source.extractionId ?? null,
      currentEngineeringSpecId,
      activeJob: isActiveJob(designSpecJob) ? designSpecJob : null,
      context,
    },
    qaSpec: {
      ok: true,
      specification: savedQaSpec,
      history: qaSpecHistory,
      currentExtractionId,
      extractionPageVersion: savedExtraction?.pageVersion ?? null,
      currentIntelligenceAnalysisId,
      intelligencePageVersion: savedIntelligence?.source.pageVersion ?? null,
      intelligenceExtractionId: savedIntelligence?.source.extractionId ?? null,
      currentEngineeringSpecId,
      activeJob: isActiveJob(qaSpecJob) ? qaSpecJob : null,
      context,
    },
    engPublication,
    designPublication,
    qaPublication,
    jira: {
      connection: jiraConnection,
      deliveryPlan: jiraDeliveryPlan,
      traceability: jiraTraceability,
      changeImpact: jiraChangeImpact,
      projectCreation: jiraProjectCreation,
    },
  };
}
