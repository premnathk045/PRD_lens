import {
  analysisRepository,
  type AnalysisRepository,
} from '../repositories/analysisRepository';
import {
  confluencePublicationRepository,
  type ConfluencePublicationRepository,
} from '../repositories/ConfluencePublicationRepository';
import {
  deliveryPlanRepository,
  type DeliveryPlanRepository,
} from '../repositories/DeliveryPlanRepository';
import {
  designSpecificationRepository,
  type DesignSpecificationRepository,
} from '../repositories/DesignSpecificationRepository';
import {
  engineeringSpecificationRepository,
  type EngineeringSpecificationRepository,
} from '../repositories/EngineeringSpecificationRepository';
import {
  jiraIssueMappingRepository,
  type JiraIssueMappingRepository,
} from '../repositories/JiraIssueMappingRepository';
import {
  jiraProjectRepository,
  type JiraProjectRepository,
} from '../repositories/JiraProjectRepository';
import {
  jiraSyncRepository,
  type JiraSyncRepository,
} from '../repositories/JiraSyncRepository';
import {
  qaSpecificationRepository,
  type QaSpecificationRepository,
} from '../repositories/QaSpecificationRepository';
import {
  requirementsIntelligenceRepository,
  type RequirementsIntelligenceRepository,
} from '../repositories/RequirementsIntelligenceRepository';
import type {
  AnalysisJobRecord,
  ConfluencePublicationRecord,
  DeliveryPlanDocument,
  DeliveryPlanJobRecord,
  EngineeringSpecJobRecord,
  ExecutionGraphStageId,
  ExecutionGraphUnavailableStage,
  IntelligenceJobRecord,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredJiraChangeImpactSnapshot,
  StoredJiraIssueMappingRecord,
  StoredJiraProjectAssociation,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
} from '../types/index';

const STALE_JOB_TIMEOUT_MS = 320_000;

export interface RovoDataLoaderRepositories {
  extractionRepository?: Pick<AnalysisRepository, 'getByPageId' | 'getJobByPageId'>;
  intelligenceRepository?: Pick<
    RequirementsIntelligenceRepository,
    'getLatestByPageId' | 'getJobByPageId'
  >;
  engineeringSpecRepository?: Pick<
    EngineeringSpecificationRepository,
    'getLatestByPageId' | 'getJobByPageId'
  >;
  designSpecRepository?: Pick<
    DesignSpecificationRepository,
    'getLatestByPageId' | 'getJobByPageId'
  >;
  qaSpecRepository?: Pick<
    QaSpecificationRepository,
    'getLatestByPageId' | 'getJobByPageId'
  >;
  publicationRepository?: Pick<ConfluencePublicationRepository, 'getByPageId'>;
  jiraProjectRepository?: Pick<JiraProjectRepository, 'getByPageId'>;
  deliveryPlanRepository?: Pick<
    DeliveryPlanRepository,
    'getLatestByPageId' | 'getJobByPageId'
  >;
  jiraIssueMappingRepository?: Pick<JiraIssueMappingRepository, 'listByPageId'>;
  jiraSyncRepository?: Pick<JiraSyncRepository, 'getImpactSnapshot'>;
}

export interface RovoPrdSnapshot {
  savedExtraction: StoredPrdAnalysis | null;
  savedIntelligence: StoredRequirementsIntelligence | null;
  savedEngSpec: StoredEngineeringSpecification | null;
  savedDesignSpec: StoredDesignSpecification | null;
  savedQaSpec: StoredQaSpecification | null;
  engPublication: ConfluencePublicationRecord | null;
  designPublication: ConfluencePublicationRecord | null;
  qaPublication: ConfluencePublicationRecord | null;
  jiraAssociation: StoredJiraProjectAssociation | null;
  deliveryPlan: DeliveryPlanDocument | null;
  jiraMappings: StoredJiraIssueMappingRecord[];
  impactSnapshot: StoredJiraChangeImpactSnapshot | null;
  jobs?: {
    extraction: AnalysisJobRecord | null;
    intelligence: IntelligenceJobRecord | null;
    engineering: EngineeringSpecJobRecord | null;
    design: EngineeringSpecJobRecord | null;
    qa: EngineeringSpecJobRecord | null;
    deliveryPlan: DeliveryPlanJobRecord | null;
  };
  unavailableStages: ExecutionGraphUnavailableStage[];
  unavailableKeys: Set<string>;
}

export function deriveJobStatusLabel(
  job: Pick<AnalysisJobRecord, 'status' | 'updatedAt' | 'startedAt'> | null | undefined,
): 'idle' | 'running' | 'failed' {
  if (!job) {
    return 'idle';
  }
  if (job.status === 'failed') {
    return 'failed';
  }
  if (job.status === 'pending' || job.status === 'running') {
    const updatedMs = Date.parse(job.updatedAt || job.startedAt);
    if (!Number.isFinite(updatedMs) || Date.now() - updatedMs <= STALE_JOB_TIMEOUT_MS) {
      return 'running';
    }
    return 'failed';
  }
  return 'idle';
}

function safeErrorReason(reason: unknown): string {
  if (reason instanceof Error && reason.message.trim().length > 0) {
    return 'Persisted records for this stage could not be retrieved.';
  }
  return 'Persisted records for this stage could not be retrieved.';
}

/**
 * Loads persisted PRD Lenses records for a single authorized `pageId` in one parallel pass.
 *
 * KVS Read Budget:
 * - `includeJobs: false` (default — Actions A, C, D): exactly **12** parallel reads
 *   (zero `:orig:`, zero history arrays, zero `pub:lock`, zero sync history).
 * - `includeJobs: true` (Action B): **18** parallel reads (12 core + 6 lightweight job records).
 */
export async function loadRovoPrdSnapshot(
  pageId: string,
  options: {
    includeJobs?: boolean;
    repos?: RovoDataLoaderRepositories;
  } = {},
): Promise<RovoPrdSnapshot> {
  const repos = options.repos ?? {};
  const extractionRepo = repos.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    repos.intelligenceRepository ?? requirementsIntelligenceRepository;
  const engSpecRepo =
    repos.engineeringSpecRepository ?? engineeringSpecificationRepository;
  const designSpecRepo =
    repos.designSpecRepository ?? designSpecificationRepository;
  const qaSpecRepo = repos.qaSpecRepository ?? qaSpecificationRepository;
  const pubRepo = repos.publicationRepository ?? confluencePublicationRepository;
  const projectRepo = repos.jiraProjectRepository ?? jiraProjectRepository;
  const planRepo = repos.deliveryPlanRepository ?? deliveryPlanRepository;
  const mappingRepo =
    repos.jiraIssueMappingRepository ?? jiraIssueMappingRepository;
  const syncRepo = repos.jiraSyncRepository ?? jiraSyncRepository;

  const corePromise = Promise.allSettled([
    extractionRepo.getByPageId(pageId),
    intelligenceRepo.getLatestByPageId(pageId),
    engSpecRepo.getLatestByPageId(pageId, { includeOriginal: false }),
    designSpecRepo.getLatestByPageId(pageId, { includeOriginal: false }),
    qaSpecRepo.getLatestByPageId(pageId, { includeOriginal: false }),
    pubRepo.getByPageId(pageId, 'engineering'),
    pubRepo.getByPageId(pageId, 'design'),
    pubRepo.getByPageId(pageId, 'qa'),
    projectRepo.getByPageId(pageId),
    planRepo.getLatestByPageId(pageId),
    mappingRepo.listByPageId(pageId),
    syncRepo.getImpactSnapshot(pageId),
  ]);

  const jobsPromise = options.includeJobs
    ? Promise.allSettled([
        extractionRepo.getJobByPageId(pageId),
        intelligenceRepo.getJobByPageId(pageId),
        engSpecRepo.getJobByPageId(pageId),
        designSpecRepo.getJobByPageId(pageId),
        qaSpecRepo.getJobByPageId(pageId),
        planRepo.getJobByPageId(pageId),
      ])
    : Promise.resolve(null);

  const [coreResults, jobResults] = await Promise.all([corePromise, jobsPromise]);

  const unavailableStages: ExecutionGraphUnavailableStage[] = [];
  const unavailableKeys = new Set<string>();

  const unwrap = <T>(
    result: PromiseSettledResult<T>,
    fallback: T,
    stage: ExecutionGraphStageId,
    key: string,
  ): T => {
    if (result.status === 'fulfilled') {
      return result.value;
    }
    unavailableKeys.add(key);
    unavailableStages.push({
      stage,
      key,
      message: safeErrorReason(result.reason),
      retryable: true,
    });
    return fallback;
  };

  const [
    extractionRes,
    intelligenceRes,
    engSpecRes,
    designSpecRes,
    qaSpecRes,
    engPubRes,
    designPubRes,
    qaPubRes,
    jiraProjectRes,
    deliveryPlanRes,
    jiraMappingsRes,
    impactSnapshotRes,
  ] = coreResults;

  const jobs = jobResults
    ? {
        extraction:
          jobResults[0].status === 'fulfilled' ? jobResults[0].value : null,
        intelligence:
          jobResults[1].status === 'fulfilled' ? jobResults[1].value : null,
        engineering:
          jobResults[2].status === 'fulfilled' ? jobResults[2].value : null,
        design:
          jobResults[3].status === 'fulfilled' ? jobResults[3].value : null,
        qa:
          jobResults[4].status === 'fulfilled' ? jobResults[4].value : null,
        deliveryPlan:
          jobResults[5].status === 'fulfilled' ? jobResults[5].value : null,
      }
    : undefined;

  return {
    savedExtraction: unwrap(extractionRes, null, 'requirements', 'extraction'),
    savedIntelligence: unwrap(
      intelligenceRes,
      null,
      'intelligence',
      'intelligence',
    ),
    savedEngSpec: unwrap(
      engSpecRes,
      null,
      'specifications',
      'spec:engineering',
    ),
    savedDesignSpec: unwrap(
      designSpecRes,
      null,
      'specifications',
      'spec:design',
    ),
    savedQaSpec: unwrap(qaSpecRes, null, 'specifications', 'spec:qa'),
    engPublication: unwrap(
      engPubRes,
      null,
      'publications',
      'pub:engineering',
    ),
    designPublication: unwrap(
      designPubRes,
      null,
      'publications',
      'pub:design',
    ),
    qaPublication: unwrap(qaPubRes, null, 'publications', 'pub:qa'),
    jiraAssociation: unwrap(jiraProjectRes, null, 'jira', 'jira:project'),
    deliveryPlan: unwrap(deliveryPlanRes, null, 'jira', 'jira:plan'),
    jiraMappings: unwrap(jiraMappingsRes, [], 'jira', 'jira:mappings'),
    impactSnapshot: unwrap(impactSnapshotRes, null, 'jira', 'jira:impact'),
    ...(jobs ? { jobs } : {}),
    unavailableStages,
    unavailableKeys,
  };
}
