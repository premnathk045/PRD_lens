import { route } from '@forge/api';
import kvs, { WhereConditions } from '@forge/kvs';
import {
  prdMetadataRepository,
  type PrdMetadataRepository,
  type StoredPrdMetadata,
} from '../repositories/PrdMetadataRepository';
import { getUnresolvedHighSeverityFindings } from '../ai/services/EngineeringSpecificationService';
import { deriveExtractionId } from '../ai/services/RequirementsIntelligenceService';
import {
  analysisRepository,
  type AnalysisRepository,
} from '../repositories/analysisRepository';
import {
  confluencePublicationRepository,
  type ConfluencePublicationRepository,
} from '../repositories/ConfluencePublicationRepository';
import {
  designSpecificationRepository,
  type DesignSpecificationRepository,
} from '../repositories/DesignSpecificationRepository';
import {
  deliveryPlanRepository,
  type DeliveryPlanRepository,
} from '../repositories/DeliveryPlanRepository';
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
  qaSpecificationRepository,
  type QaSpecificationRepository,
} from '../repositories/QaSpecificationRepository';
import {
  requirementsIntelligenceRepository,
  type RequirementsIntelligenceRepository,
} from '../repositories/RequirementsIntelligenceRepository';
import type {
  AnalysisJobRecord,
  ConfluencePageData,
  ConfluencePageError,
  ConfluencePublicationStatus,
  ConfluenceSpaceInfo,
  EngineeringReviewMetadata,
  EngineeringSpecJobRecord,
  ForgeResolverContext,
  GetLauncherSummaryResult,
  ListSelectablePrdsRequest,
  ListSelectablePrdsResult,
  PrdWorkflowLensStatusSummary,
  PrdWorkflowPublicationSummary,
  PrdWorkflowStatusSummary,
  SelectablePrdSummary,
  WorkflowFreshnessStatus,
} from '../types/index';
import {
  confluencePublishingService,
  type ConfluencePublishingService,
} from './ConfluencePublishingService';
import {
  buildSafeWebUrl,
  confluenceService,
  defaultConfluenceApiClient,
  type ConfluenceApiClient,
  type ConfluenceService,
} from './confluenceService';

const ANALYSIS_KEY_PREFIX = 'prd:analysis:';
const STALE_JOB_TIMEOUT_MS = 320_000;
const GENERATED_CHILD_PAGE_PREFIX = '[PRD Lenses] ';

export interface KvsQueryClient {
  listKeysWithPrefix(prefix: string, limit?: number): Promise<string[]>;
}

const defaultKvsQueryClient: KvsQueryClient = {
  async listKeysWithPrefix(prefix: string, limit = 25): Promise<string[]> {
    try {
      const result = await kvs
        .query()
        .where('key', WhereConditions.beginsWith(prefix))
        .limit(limit)
        .getMany();
      return (result.results ?? []).map((entry) => entry.key);
    } catch {
      return [];
    }
  },
};

export interface PrdWorkspaceServiceDependencies {
  confluence?: ConfluenceService;
  apiClient?: ConfluenceApiClient;
  extractionRepository?: AnalysisRepository;
  intelligenceRepository?: RequirementsIntelligenceRepository;
  engineeringSpecRepository?: EngineeringSpecificationRepository;
  designSpecRepository?: DesignSpecificationRepository;
  qaSpecRepository?: QaSpecificationRepository;
  publicationRepository?: ConfluencePublicationRepository;
  publishingService?: ConfluencePublishingService;
  jiraProjectRepository?: JiraProjectRepository;
  deliveryPlanRepository?: DeliveryPlanRepository;
  jiraIssueMappingRepository?: JiraIssueMappingRepository;
  prdMetadataRepository?: PrdMetadataRepository;
  kvsQueryClient?: KvsQueryClient;
}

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

function isJobActive<
  T extends Pick<AnalysisJobRecord, 'status' | 'updatedAt' | 'startedAt'>,
>(job: T | null): boolean {
  if (!job) {
    return false;
  }
  if (job.status !== 'pending' && job.status !== 'running') {
    return false;
  }
  const updatedMs = Date.parse(job.updatedAt || job.startedAt);
  if (!Number.isFinite(updatedMs)) {
    return true;
  }
  return Date.now() - updatedMs <= STALE_JOB_TIMEOUT_MS;
}

export function extractConfluencePageIdFromInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  if (/^\d{1,30}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsedUrl = new URL(trimmed);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return null;
    }

    const queryPageId = parsedUrl.searchParams.get('pageId')?.trim();
    if (queryPageId && /^\d{1,30}$/.test(queryPageId)) {
      return queryPageId;
    }

    const pathMatch = /\/pages\/(\d{1,30})(?:\/|$)/i.exec(parsedUrl.pathname);
    if (pathMatch?.[1]) {
      return pathMatch[1];
    }
  } catch {
    const pathMatch = /\/pages\/(\d{1,30})(?:\/|$)/i.exec(trimmed);
    if (pathMatch?.[1]) {
      return pathMatch[1];
    }
  }

  return null;
}

interface LightweightConfluencePage {
  id: string;
  title: string;
  status: string;
  spaceId: string;
  versionNumber: number;
  lastModifiedAt?: string;
  webUrl?: string;
}

function parseLightweightPage(
  raw: unknown,
  siteUrl?: string,
): LightweightConfluencePage | null {
  if (!isRecord(raw)) {
    return null;
  }
  const id = asStringId(raw.id);
  const title = asNonEmptyString(raw.title);
  const spaceId = asStringId(raw.spaceId);
  const versionObj = isRecord(raw.version) ? raw.version : null;
  const versionNumber =
    versionObj && typeof versionObj.number === 'number'
      ? versionObj.number
      : null;

  if (
    !id ||
    !title ||
    !spaceId ||
    versionNumber === null ||
    !Number.isFinite(versionNumber)
  ) {
    return null;
  }

  const links = isRecord(raw._links) ? raw._links : undefined;
  const webUrl = buildSafeWebUrl(links, siteUrl);

  return {
    id,
    title,
    status: (asNonEmptyString(raw.status) ?? 'current').toLowerCase(),
    spaceId,
    versionNumber,
    ...(asNonEmptyString(versionObj?.createdAt)
      ? { lastModifiedAt: asNonEmptyString(versionObj?.createdAt) }
      : {}),
    ...(webUrl ? { webUrl } : {}),
  };
}

function parseSpaceRecord(raw: unknown): ConfluenceSpaceInfo | null {
  if (!isRecord(raw)) {
    return null;
  }
  const id = asStringId(raw.id);
  if (!id) {
    return null;
  }
  const key = asNonEmptyString(raw.key);
  const name = asNonEmptyString(raw.name);
  const type = asNonEmptyString(raw.type);
  return {
    id,
    ...(key ? { key } : {}),
    ...(name ? { name } : {}),
    ...(type ? { type } : {}),
  };
}

function deriveNextAction(params: {
  page: ConfluencePageData;
  extractionStatus: PrdWorkflowStatusSummary['extraction']['status'];
  intelligenceStatus: PrdWorkflowStatusSummary['intelligence']['status'];
  engineeringStatus: PrdWorkflowStatusSummary['engineeringSpec']['status'];
  publicationStatus: ConfluencePublicationStatus;
}): PrdWorkflowStatusSummary['recommendedNextAction'] {
  if (params.page.body.isEmpty) {
    return {
      label: 'Add PRD Content in Confluence',
      description:
        'This page currently has no body content. Add product requirements in Confluence and refresh.',
      targetSection: 'current-prd',
    };
  }

  if (
    params.extractionStatus === 'not_started' ||
    params.extractionStatus === 'failed'
  ) {
    return {
      label: 'Extract Requirements',
      description:
        'Run Phase 3 AI requirements extraction to structure functional and non-functional requirements.',
      targetSection: 'requirements',
    };
  }

  if (params.extractionStatus === 'running') {
    return {
      label: 'Monitor Extraction Progress',
      description:
        'Requirements extraction is currently running in the background.',
      targetSection: 'requirements',
    };
  }

  if (params.extractionStatus === 'stale') {
    return {
      label: 'Re-extract Requirements for Latest PRD',
      description: `The Confluence PRD updated to v${params.page.version.number}. Refresh extracted requirements before proceeding.`,
      targetSection: 'requirements',
    };
  }

  if (
    params.intelligenceStatus === 'not_started' ||
    params.intelligenceStatus === 'failed'
  ) {
    return {
      label: 'Run Requirements Intelligence',
      description:
        'Analyse extracted requirements for gaps, ambiguities, conflicts, and risks.',
      targetSection: 'intelligence',
    };
  }

  if (params.intelligenceStatus === 'running') {
    return {
      label: 'Monitor Intelligence Analysis',
      description:
        'Requirements intelligence analysis is currently running in the background.',
      targetSection: 'intelligence',
    };
  }

  if (params.intelligenceStatus === 'stale') {
    return {
      label: 'Refresh Requirements Intelligence',
      description:
        'Requirements extraction updated. Refresh intelligence findings to stay synchronized.',
      targetSection: 'intelligence',
    };
  }

  if (
    params.engineeringStatus === 'not_started' ||
    params.engineeringStatus === 'failed'
  ) {
    return {
      label: 'Generate Engineering Specification',
      description:
        'Translate the PRD, requirements, and intelligence findings into an Engineering Specification.',
      targetSection: 'team-lenses',
    };
  }

  if (params.engineeringStatus === 'running') {
    return {
      label: 'Monitor Engineering Spec Generation',
      description:
        'Engineering Specification generation is currently running in the background.',
      targetSection: 'team-lenses',
    };
  }

  if (params.engineeringStatus === 'stale') {
    return {
      label: 'Regenerate Stale Engineering Specification',
      description:
        'Upstream PRD or intelligence changed. Regenerate the Engineering Specification before publishing.',
      targetSection: 'team-lenses',
    };
  }

  if (params.engineeringStatus !== 'approved') {
    return {
      label: 'Review & Approve Engineering Specification',
      description:
        'Review items, resolve recommendations, and approve the specification for Confluence publishing.',
      targetSection: 'team-lenses',
    };
  }

  if (params.publicationStatus === 'not_published') {
    return {
      label: 'Publish Engineering Specification to Confluence',
      description:
        'The Engineering Specification is approved and ready to publish as a Confluence child page.',
      targetSection: 'publications',
    };
  }

  if (params.publicationStatus === 'update_available') {
    return {
      label: 'Update Published Confluence Page',
      description:
        'A newer approved Engineering Specification is ready to sync to the published child page.',
      targetSection: 'publications',
    };
  }

  if (params.publicationStatus === 'failed') {
    return {
      label: 'Retry Confluence Publication',
      description:
        'Review the last publication error and retry publishing to Confluence.',
      targetSection: 'publications',
    };
  }

  return {
    label: 'View Published Engineering Specification',
    description:
      'All PRD Lenses stages and Confluence publishing are synchronized with the current PRD.',
    targetSection: 'publications',
  };
}

function computeLensStatusSummary(params: {
  pageVersion: number;
  currentExtractionId: string | null;
  currentIntelligenceAnalysisId: string | null;
  savedSpec: {
    specificationId: string;
    specificationVersion?: number;
    pageVersion: number;
    extractionId: string;
    intelligenceAnalysisId: string;
    lastUpdatedAt: string;
    review: EngineeringReviewMetadata;
  } | null;
  job: EngineeringSpecJobRecord | null;
}): {
  summary: PrdWorkflowLensStatusSummary;
  freshness: WorkflowFreshnessStatus;
} {
  const {
    pageVersion,
    currentExtractionId,
    currentIntelligenceAnalysisId,
    savedSpec,
    job,
  } = params;
  const active = isJobActive(job);
  let status: PrdWorkflowLensStatusSummary['status'] = 'not_started';
  let freshness: WorkflowFreshnessStatus = 'not_started';

  if (active) {
    status = 'running';
    freshness = savedSpec
      ? savedSpec.pageVersion === pageVersion &&
        savedSpec.extractionId === currentExtractionId &&
        savedSpec.intelligenceAnalysisId === currentIntelligenceAnalysisId
        ? 'up_to_date'
        : 'stale'
      : 'not_started';
  } else if (savedSpec) {
    const isFresh =
      Boolean(currentExtractionId) &&
      Boolean(currentIntelligenceAnalysisId) &&
      savedSpec.pageVersion === pageVersion &&
      savedSpec.extractionId === currentExtractionId &&
      savedSpec.intelligenceAnalysisId === currentIntelligenceAnalysisId;
    status = isFresh ? savedSpec.review.status : 'stale';
    freshness = isFresh ? 'up_to_date' : 'stale';
  } else if (job?.status === 'failed') {
    status = 'failed';
  }

  return {
    summary: {
      exists: Boolean(savedSpec),
      status,
      ...(savedSpec
        ? {
            reviewStatus: savedSpec.review.status,
            specificationId: savedSpec.specificationId,
            ...(typeof savedSpec.specificationVersion === 'number'
              ? { specificationVersion: savedSpec.specificationVersion }
              : {}),
            pageVersion: savedSpec.pageVersion,
            lastUpdatedAt: savedSpec.lastUpdatedAt,
          }
        : {}),
    },
    freshness,
  };
}

function buildPubSummary(
  pubStatusResult: Awaited<ReturnType<ConfluencePublishingService['getPublicationStatus']>> | null,
  fallbackRecord: Awaited<ReturnType<ConfluencePublicationRepository['getByPageId']>> | null,
): {
  status: ConfluencePublicationStatus;
  summary: PrdWorkflowPublicationSummary;
} {
  const record =
    pubStatusResult && pubStatusResult.ok
      ? pubStatusResult.publication
      : pubStatusResult?.publication ?? fallbackRecord;
  const status: ConfluencePublicationStatus =
    pubStatusResult && pubStatusResult.ok
      ? pubStatusResult.effectiveStatus
      : record?.publicationStatus ?? 'not_published';
  const eligible = Boolean(
    pubStatusResult && pubStatusResult.ok && pubStatusResult.eligibility.eligible,
  );
  return {
    status,
    summary: {
      status,
      eligible,
      ...(record?.publishedPageId
        ? { publishedPageId: record.publishedPageId }
        : {}),
      ...(record?.publishedPageTitle
        ? { publishedPageTitle: record.publishedPageTitle }
        : {}),
      ...(record?.publishedPageUrl
        ? { publishedPageUrl: record.publishedPageUrl }
        : {}),
      ...(typeof record?.publishedPageVersion === 'number'
        ? { publishedPageVersion: record.publishedPageVersion }
        : {}),
      ...(record?.lastUpdatedAt ? { lastPublishedAt: record.lastUpdatedAt } : {}),
    },
  };
}

export async function getPrdWorkflowSummary(
  resolverContext: ForgeResolverContext | undefined,
  deps: PrdWorkspaceServiceDependencies = {},
): Promise<GetLauncherSummaryResult> {
  const confluence = deps.confluence ?? confluenceService;
  const extractionRepo = deps.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;
  const designSpecRepo =
    deps.designSpecRepository ?? designSpecificationRepository;
  const qaSpecRepo = deps.qaSpecRepository ?? qaSpecificationRepository;
  const pubRepo = deps.publicationRepository ?? confluencePublicationRepository;
  const publishing = deps.publishingService ?? confluencePublishingService;
  const jiraProjRepo = deps.jiraProjectRepository ?? jiraProjectRepository;
  const planRepo = deps.deliveryPlanRepository ?? deliveryPlanRepository;
  const mappingRepo =
    deps.jiraIssueMappingRepository ?? jiraIssueMappingRepository;

  const pageResult = await confluence.getCurrentPage(resolverContext);
  if ('error' in pageResult) {
    return {
      ok: false,
      error: pageResult.error,
      context: pageResult.context,
    };
  }

  const { page, context } = pageResult;

  const [
    savedExtraction,
    extractionJob,
    savedIntelligence,
    intelligenceJob,
    savedEngSpec,
    engSpecJob,
    savedDesignSpec,
    designSpecJob,
    savedQaSpec,
    qaSpecJob,
    jiraAssociation,
    jiraPlan,
    jiraMappings,
  ] = await Promise.all([
    extractionRepo.getByPageId(page.id).catch(() => null),
    extractionRepo.getJobByPageId(page.id).catch(() => null),
    intelligenceRepo.getLatestByPageId(page.id).catch(() => null),
    intelligenceRepo.getJobByPageId(page.id).catch(() => null),
    engSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
    engSpecRepo.getJobByPageId(page.id).catch(() => null),
    designSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
    designSpecRepo.getJobByPageId(page.id).catch(() => null),
    qaSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
    qaSpecRepo.getJobByPageId(page.id).catch(() => null),
    jiraProjRepo.getByPageId(page.id).catch(() => null),
    planRepo.getLatestByPageId(page.id).catch(() => null),
    mappingRepo.listByPageId(page.id).catch(() => []),
  ]);

  const [pubStatusResult, designPubResult, qaPubResult] = await Promise.all([
    publishing
      .getPublicationStatus(resolverContext, 'engineering', {
        page,
        context,
        savedExtraction,
        savedIntelligence,
        rawSpec: savedEngSpec,
      })
      .catch(() => null),
    publishing
      .getPublicationStatus(resolverContext, 'design', {
        page,
        context,
        savedExtraction,
        savedIntelligence,
        rawSpec: savedDesignSpec,
      })
      .catch(() => null),
    publishing
      .getPublicationStatus(resolverContext, 'qa', {
        page,
        context,
        savedExtraction,
        savedIntelligence,
        rawSpec: savedQaSpec,
      })
      .catch(() => null),
  ]);

  const [fallbackPubRecord, fallbackDesignPub, fallbackQaPub] = await Promise.all([
    pubStatusResult ? Promise.resolve(null) : pubRepo.getByPageId(page.id, 'engineering').catch(() => null),
    designPubResult ? Promise.resolve(null) : pubRepo.getByPageId(page.id, 'design').catch(() => null),
    qaPubResult ? Promise.resolve(null) : pubRepo.getByPageId(page.id, 'qa').catch(() => null),
  ]);
  const createdJiraCount = jiraMappings.filter(
    (m) => m.mappingStatus === 'created',
  ).length;

  const currentExtractionId = savedExtraction
    ? deriveExtractionId(savedExtraction)
    : null;

  const extractionActive = isJobActive(extractionJob);
  let extractionStatus: PrdWorkflowStatusSummary['extraction']['status'] =
    'not_started';
  let extractionFreshness: WorkflowFreshnessStatus = page.body.isEmpty
    ? 'empty_source'
    : 'not_started';

  if (extractionActive) {
    extractionStatus = 'running';
    extractionFreshness = savedExtraction
      ? savedExtraction.pageVersion === page.version.number
        ? 'up_to_date'
        : 'stale'
      : 'not_started';
  } else if (savedExtraction) {
    const isFresh = savedExtraction.pageVersion === page.version.number;
    extractionStatus = isFresh ? 'completed' : 'stale';
    extractionFreshness = isFresh ? 'up_to_date' : 'stale';
  } else if (extractionJob?.status === 'failed') {
    extractionStatus = 'failed';
  }

  const intelligenceActive = isJobActive(intelligenceJob);
  let intelligenceStatus: PrdWorkflowStatusSummary['intelligence']['status'] =
    'not_started';
  let intelligenceFreshness: WorkflowFreshnessStatus = 'not_started';

  if (intelligenceActive) {
    intelligenceStatus = 'running';
    intelligenceFreshness =
      savedIntelligence &&
      currentExtractionId &&
      savedIntelligence.source.pageVersion === page.version.number &&
      savedIntelligence.source.extractionId === currentExtractionId
        ? 'up_to_date'
        : savedIntelligence
          ? 'stale'
          : 'not_started';
  } else if (savedIntelligence) {
    const isFresh =
      Boolean(currentExtractionId) &&
      savedIntelligence.source.pageVersion === page.version.number &&
      savedIntelligence.source.extractionId === currentExtractionId;
    intelligenceStatus = isFresh ? 'completed' : 'stale';
    intelligenceFreshness = isFresh ? 'up_to_date' : 'stale';
  } else if (intelligenceJob?.status === 'failed') {
    intelligenceStatus = 'failed';
  }

  const engCalc = computeLensStatusSummary({
    pageVersion: page.version.number,
    currentExtractionId,
    currentIntelligenceAnalysisId: savedIntelligence?.analysisId ?? null,
    savedSpec: savedEngSpec,
    job: engSpecJob,
  });
  const designCalc = computeLensStatusSummary({
    pageVersion: page.version.number,
    currentExtractionId,
    currentIntelligenceAnalysisId: savedIntelligence?.analysisId ?? null,
    savedSpec: savedDesignSpec,
    job: designSpecJob,
  });
  const qaCalc = computeLensStatusSummary({
    pageVersion: page.version.number,
    currentExtractionId,
    currentIntelligenceAnalysisId: savedIntelligence?.analysisId ?? null,
    savedSpec: savedQaSpec,
    job: qaSpecJob,
  });

  const engineeringStatus = engCalc.summary.status;
  const engineeringFreshness = engCalc.freshness;

  const engPub = buildPubSummary(pubStatusResult, fallbackPubRecord);
  const designPub = buildPubSummary(designPubResult, fallbackDesignPub);
  const qaPub = buildPubSummary(qaPubResult, fallbackQaPub);
  const publicationStatus = engPub.status;

  const openFindings = savedIntelligence
    ? savedIntelligence.findings.filter((f) => f.status === 'open').length
    : 0;
  const criticalHighOpenFindings = savedIntelligence
    ? getUnresolvedHighSeverityFindings(savedIntelligence).length
    : 0;

  const hasStaleArtifacts =
    extractionFreshness === 'stale' ||
    intelligenceFreshness === 'stale' ||
    engineeringFreshness === 'stale' ||
    designCalc.freshness === 'stale' ||
    qaCalc.freshness === 'stale' ||
    publicationStatus === 'update_available' ||
    designPub.status === 'update_available' ||
    qaPub.status === 'update_available';

  const summary: PrdWorkflowStatusSummary = {
    page: {
      id: page.id,
      title: page.title,
      status: page.status,
      ...(page.webUrl ? { webUrl: page.webUrl } : {}),
      space: page.space,
      version: page.version,
      isEmpty: page.body.isEmpty,
      retrievedAt: page.retrievedAt,
    },
    freshness: {
      extraction: extractionFreshness,
      intelligence: intelligenceFreshness,
      engineeringSpec: engineeringFreshness,
      designSpec: designCalc.freshness,
      qaSpec: qaCalc.freshness,
      publication: publicationStatus,
      designPublication: designPub.status,
      qaPublication: qaPub.status,
      hasStaleArtifacts,
    },
    extraction: {
      exists: Boolean(savedExtraction),
      status: extractionStatus,
      requirementCount: savedExtraction?.extraction.requirements.length ?? 0,
      ...(savedExtraction
        ? {
            pageVersion: savedExtraction.pageVersion,
            analyzedAt: savedExtraction.analyzedAt,
          }
        : {}),
    },
    intelligence: {
      exists: Boolean(savedIntelligence),
      status: intelligenceStatus,
      totalFindings: savedIntelligence?.analysisSummary.totalFindings ?? 0,
      openFindings,
      criticalHighOpenFindings,
      ...(savedIntelligence
        ? {
            pageVersion: savedIntelligence.source.pageVersion,
            generatedAt: savedIntelligence.generatedAt,
          }
        : {}),
    },
    engineeringSpec: engCalc.summary,
    designSpec: designCalc.summary,
    qaSpec: qaCalc.summary,
    publication: engPub.summary,
    designPublication: designPub.summary,
    qaPublication: qaPub.summary,
    jira: {
      connected: Boolean(jiraAssociation),
      ...(jiraAssociation
        ? {
            projectKey: jiraAssociation.projectKey,
            projectName: jiraAssociation.projectName,
          }
        : {}),
      ...(jiraPlan ? { deliveryPlanId: jiraPlan.deliveryPlanId } : {}),
      totalWorkItems: jiraPlan?.validationSummary.totalItems ?? 0,
      approvedWorkItems: jiraPlan?.validationSummary.approvedCount ?? 0,
      createdIssueCount: createdJiraCount,
      hasSourceChanges: Boolean(
        jiraPlan &&
          createdJiraCount > 0 &&
          jiraPlan.pageVersion !== page.version.number,
      ),
    },
    recommendedNextAction: deriveNextAction({
      page,
      extractionStatus,
      intelligenceStatus,
      engineeringStatus,
      publicationStatus,
    }),
    context,
  };

  return {
    ok: true,
    summary,
  };
}

async function enrichPageWithSavedMetadata(
  lightPage: LightweightConfluencePage,
  spaceMap: Map<string, ConfluenceSpaceInfo>,
  deps: {
    extractionRepo: AnalysisRepository;
    intelligenceRepo: RequirementsIntelligenceRepository;
    engSpecRepo: EngineeringSpecificationRepository;
    designSpecRepo: DesignSpecificationRepository;
    qaSpecRepo: QaSpecificationRepository;
    pubRepo: ConfluencePublicationRepository;
    prdMetaRepo?: PrdMetadataRepository;
  },
): Promise<SelectablePrdSummary> {
  const space = spaceMap.get(lightPage.spaceId) ?? { id: lightPage.spaceId };
  const meta = deps.prdMetaRepo
    ? await deps.prdMetaRepo.getByPageId(lightPage.id).catch(() => null)
    : null;

  if (meta) {
    const timestamps = [
      meta.lastActivityAt,
      lightPage.lastModifiedAt,
    ].filter((t): t is string => Boolean(t));
    timestamps.sort((a, b) => Date.parse(b) - Date.parse(a));

    return {
      pageId: lightPage.id,
      title: lightPage.title,
      space,
      versionNumber: lightPage.versionNumber,
      ...(lightPage.lastModifiedAt
        ? { lastModifiedAt: lightPage.lastModifiedAt }
        : {}),
      ...(lightPage.webUrl ? { webUrl: lightPage.webUrl } : {}),
      hasSavedAnalysis: meta.hasSavedAnalysis,
      ...(meta.hasSavedAnalysis
        ? {
            ...(typeof meta.requirementCount === 'number'
              ? { requirementCount: meta.requirementCount }
              : {}),
            ...(typeof meta.analyzedPageVersion === 'number'
              ? {
                  analyzedPageVersion: meta.analyzedPageVersion,
                  isAnalysisStale:
                    meta.analyzedPageVersion !== lightPage.versionNumber,
                }
              : {}),
          }
        : {}),
      ...(typeof meta.findingCount === 'number'
        ? { findingCount: meta.findingCount }
        : {}),
      ...(meta.engineeringReviewStatus
        ? { engineeringReviewStatus: meta.engineeringReviewStatus }
        : {}),
      ...(meta.designReviewStatus
        ? { designReviewStatus: meta.designReviewStatus }
        : {}),
      ...(meta.qaReviewStatus
        ? { qaReviewStatus: meta.qaReviewStatus }
        : {}),
      ...(meta.publicationStatus
        ? { publicationStatus: meta.publicationStatus }
        : {}),
      ...(meta.designPublicationStatus
        ? { designPublicationStatus: meta.designPublicationStatus }
        : {}),
      ...(meta.qaPublicationStatus
        ? { qaPublicationStatus: meta.qaPublicationStatus }
        : {}),
      ...(timestamps[0] ? { lastActivityAt: timestamps[0] } : {}),
    };
  }

  const [extraction, intelligence, engSpec, designSpec, qaSpec, pub, designPub, qaPub] =
    await Promise.all([
      deps.extractionRepo.getByPageId(lightPage.id).catch(() => null),
      deps.intelligenceRepo.getLatestByPageId(lightPage.id).catch(() => null),
      deps.engSpecRepo.getLatestByPageId(lightPage.id, { includeOriginal: false }).catch(() => null),
      deps.designSpecRepo.getLatestByPageId(lightPage.id, { includeOriginal: false }).catch(() => null),
      deps.qaSpecRepo.getLatestByPageId(lightPage.id, { includeOriginal: false }).catch(() => null),
      deps.pubRepo.getByPageId(lightPage.id, 'engineering').catch(() => null),
      deps.pubRepo.getByPageId(lightPage.id, 'design').catch(() => null),
      deps.pubRepo.getByPageId(lightPage.id, 'qa').catch(() => null),
    ]);

  if (deps.prdMetaRepo && (extraction || intelligence || engSpec || designSpec || qaSpec || pub || designPub || qaPub)) {
    const derivedMeta: StoredPrdMetadata = {
      schemaVersion: '1.0',
      pageId: lightPage.id,
      pageTitle: lightPage.title,
      spaceId: lightPage.spaceId,
      hasSavedAnalysis: Boolean(extraction),
      ...(extraction
        ? {
            requirementCount: extraction.extraction.requirements.length,
            analyzedPageVersion: extraction.pageVersion,
            analyzedAt: extraction.analyzedAt,
          }
        : {}),
      ...(intelligence
        ? {
            findingCount: intelligence.analysisSummary.totalFindings,
            intelligenceGeneratedAt: intelligence.generatedAt,
          }
        : {}),
      ...(engSpec
        ? {
            engineeringReviewStatus: engSpec.review.status,
            engineeringUpdatedAt: engSpec.lastUpdatedAt,
          }
        : {}),
      ...(designSpec
        ? {
            designReviewStatus: designSpec.review.status,
            designUpdatedAt: designSpec.lastUpdatedAt,
          }
        : {}),
      ...(qaSpec
        ? {
            qaReviewStatus: qaSpec.review.status,
            qaUpdatedAt: qaSpec.lastUpdatedAt,
          }
        : {}),
      ...(pub
        ? {
            publicationStatus: pub.publicationStatus,
            publicationUpdatedAt: pub.lastUpdatedAt,
          }
        : {}),
      ...(designPub
        ? {
            designPublicationStatus: designPub.publicationStatus,
            designPublicationUpdatedAt: designPub.lastUpdatedAt,
          }
        : {}),
      ...(qaPub
        ? {
            qaPublicationStatus: qaPub.publicationStatus,
            qaPublicationUpdatedAt: qaPub.lastUpdatedAt,
          }
        : {}),
    };
    await deps.prdMetaRepo.save(derivedMeta).catch(() => {});
  }

  const timestamps = [
    extraction?.analyzedAt,
    intelligence?.generatedAt,
    engSpec?.lastUpdatedAt,
    designSpec?.lastUpdatedAt,
    qaSpec?.lastUpdatedAt,
    pub?.lastUpdatedAt,
    designPub?.lastUpdatedAt,
    qaPub?.lastUpdatedAt,
    lightPage.lastModifiedAt,
  ].filter((t): t is string => Boolean(t));

  timestamps.sort((a, b) => Date.parse(b) - Date.parse(a));

  return {
    pageId: lightPage.id,
    title: lightPage.title,
    space,
    versionNumber: lightPage.versionNumber,
    ...(lightPage.lastModifiedAt
      ? { lastModifiedAt: lightPage.lastModifiedAt }
      : {}),
    ...(lightPage.webUrl ? { webUrl: lightPage.webUrl } : {}),
    hasSavedAnalysis: Boolean(extraction),
    ...(extraction
      ? {
          requirementCount: extraction.extraction.requirements.length,
          analyzedPageVersion: extraction.pageVersion,
          isAnalysisStale: extraction.pageVersion !== lightPage.versionNumber,
        }
      : {}),
    ...(intelligence
      ? { findingCount: intelligence.analysisSummary.totalFindings }
      : {}),
    ...(engSpec ? { engineeringReviewStatus: engSpec.review.status } : {}),
    ...(designSpec ? { designReviewStatus: designSpec.review.status } : {}),
    ...(qaSpec ? { qaReviewStatus: qaSpec.review.status } : {}),
    ...(pub ? { publicationStatus: pub.publicationStatus } : {}),
    ...(designPub ? { designPublicationStatus: designPub.publicationStatus } : {}),
    ...(qaPub ? { qaPublicationStatus: qaPub.publicationStatus } : {}),
    ...(timestamps[0] ? { lastActivityAt: timestamps[0] } : {}),
  };
}

export async function listSelectablePrds(
  resolverContext: ForgeResolverContext | undefined,
  payload: ListSelectablePrdsRequest | undefined,
  deps: PrdWorkspaceServiceDependencies = {},
): Promise<ListSelectablePrdsResult> {
  const confluence = deps.confluence ?? confluenceService;
  const apiClient = deps.apiClient ?? defaultConfluenceApiClient;
  const extractionRepo = deps.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;
  const designSpecRepo =
    deps.designSpecRepository ?? designSpecificationRepository;
  const qaSpecRepo = deps.qaSpecRepository ?? qaSpecificationRepository;
  const pubRepo = deps.publicationRepository ?? confluencePublicationRepository;
  const prdMetaRepo =
    deps.prdMetadataRepository ??
    (deps.extractionRepository ? undefined : prdMetadataRepository);
  const kvsQueryClient = deps.kvsQueryClient ?? defaultKvsQueryClient;

  const siteUrl = resolverContext?.siteUrl;
  const query = payload?.query?.trim() ?? '';
  const spaceIdFilter =
    payload?.spaceId && /^\d{1,30}$/.test(payload.spaceId.trim())
      ? payload.spaceId.trim()
      : undefined;
  const limit =
    typeof payload?.limit === 'number' && payload.limit > 0
      ? Math.min(50, Math.floor(payload.limit))
      : 25;

  const spaceMap = new Map<string, ConfluenceSpaceInfo>();

  try {
    const spacesParams = new URLSearchParams();
    spacesParams.set('status', 'current');
    spacesParams.set('limit', '50');
    const spacesRes = await apiClient.requestAsUser(
      route`/wiki/api/v2/spaces?${spacesParams}`,
    );
    if (spacesRes.ok) {
      const spacesJson = await spacesRes.json();
      if (isRecord(spacesJson) && Array.isArray(spacesJson.results)) {
        for (const item of spacesJson.results) {
          const parsed = parseSpaceRecord(item);
          if (parsed) {
            spaceMap.set(parsed.id, parsed);
          }
        }
      }
    }
  } catch {
    // Space enrichment is best-effort; page retrieval still works cleanly.
  }

  // 1. Discover recently analyzed PRDs from existing KVS keys, verified against Confluence asUser()
  const recentKeys = await kvsQueryClient.listKeysWithPrefix(
    ANALYSIS_KEY_PREFIX,
    50,
  );
  const recentPageIds = Array.from(
    new Set(
      recentKeys
        .map((key) =>
          key.startsWith(ANALYSIS_KEY_PREFIX)
            ? key.slice(ANALYSIS_KEY_PREFIX.length).trim()
            : '',
        )
        .filter((id) => /^\d{1,30}$/.test(id)),
    ),
  ).slice(0, 25);

  let recentPrds: SelectablePrdSummary[] = [];
  if (recentPageIds.length > 0) {
    try {
      const recentParams = new URLSearchParams();
      for (const id of recentPageIds) {
        recentParams.append('id', id);
      }
      recentParams.set('status', 'current');
      recentParams.set('limit', String(Math.min(25, recentPageIds.length)));

      const recentRes = await apiClient.requestAsUser(
        route`/wiki/api/v2/pages?${recentParams}`,
      );
      if (recentRes.ok) {
        const recentJson = await recentRes.json();
        const rawResults =
          isRecord(recentJson) && Array.isArray(recentJson.results)
            ? recentJson.results
            : [];
        const authorizedPages = rawResults
          .map((item) => parseLightweightPage(item, siteUrl))
          .filter(
            (p): p is LightweightConfluencePage =>
              p !== null && p.status === 'current',
          );

        recentPrds = await Promise.all(
          authorizedPages.map((p) =>
            enrichPageWithSavedMetadata(p, spaceMap, {
              extractionRepo,
              intelligenceRepo,
              engSpecRepo,
              designSpecRepo,
              qaSpecRepo,
              pubRepo,
              prdMetaRepo,
            }),
          ),
        );
        recentPrds.sort((a, b) => {
          const aTime = Date.parse(a.lastActivityAt ?? '');
          const bTime = Date.parse(b.lastActivityAt ?? '');
          return (Number.isFinite(bTime) ? bTime : 0) -
            (Number.isFinite(aTime) ? aTime : 0);
        });
      }
    } catch {
      recentPrds = [];
    }
  }

  // 2. Direct page ID or Confluence URL lookup when user enters one
  let resolvedDirectPage: SelectablePrdSummary | null = null;
  let directLookupError: ConfluencePageError | null = null;
  const directPageId = query ? extractConfluencePageIdFromInput(query) : null;

  if (directPageId) {
    const directResult = await confluence.getCurrentPage({
      ...resolverContext,
      extension: {
        ...resolverContext?.extension,
        content: {
          id: directPageId,
          type: 'page',
        },
      },
    });
    if ('error' in directResult) {
      directLookupError = directResult.error;
    } else {
      const p = directResult.page;
      spaceMap.set(p.space.id, p.space);
      resolvedDirectPage = await enrichPageWithSavedMetadata(
        {
          id: p.id,
          title: p.title,
          status: p.status,
          spaceId: p.space.id,
          versionNumber: p.version.number,
          lastModifiedAt: p.version.createdAt,
          webUrl: p.webUrl,
        },
        spaceMap,
        {
          extractionRepo,
          intelligenceRepo,
          engSpecRepo,
          designSpecRepo,
          qaSpecRepo,
          pubRepo,
          prdMetaRepo,
        },
      );
    }
  }

  // 3. List accessible Confluence pages (most recently modified first)
  let accessiblePages: SelectablePrdSummary[] = [];
  try {
    const listParams = new URLSearchParams();
    listParams.set('status', 'current');
    listParams.set('sort', '-modified-date');
    listParams.set('limit', String(limit));
    if (spaceIdFilter) {
      listParams.append('space-id', spaceIdFilter);
    }

    const pagesRes = await apiClient.requestAsUser(
      route`/wiki/api/v2/pages?${listParams}`,
    );

    if (pagesRes.status === 401 || pagesRes.status === 403) {
      return {
        ok: false,
        error: {
          code: 'PERMISSION_DENIED',
          httpStatus: pagesRes.status,
          retryable: false,
          message:
            'Permission denied when listing Confluence pages. Verify your Confluence permissions and app scopes.',
        },
      };
    }

    if (!pagesRes.ok) {
      return {
        ok: false,
        error: {
          code: 'CONFLUENCE_API_ERROR',
          httpStatus: pagesRes.status,
          retryable: pagesRes.status >= 500 || pagesRes.status === 429,
          message: `Confluence REST API returned status ${pagesRes.status} while listing accessible pages.`,
        },
      };
    }

    const pagesJson = await pagesRes.json();
    const rawList =
      isRecord(pagesJson) && Array.isArray(pagesJson.results)
        ? pagesJson.results
        : [];
    const parsedMap = new Map<string, LightweightConfluencePage>();

    for (const item of rawList) {
      const parsed = parseLightweightPage(item, siteUrl);
      if (
        parsed &&
        parsed.status === 'current' &&
        !parsed.title.startsWith(GENERATED_CHILD_PAGE_PREFIX)
      ) {
        parsedMap.set(parsed.id, parsed);
      }
    }

    // If text query is provided (non-ID), also check exact title match via Confluence v2 `title` param
    if (query && !directPageId) {
      try {
        const titleParams = new URLSearchParams();
        titleParams.set('title', query);
        titleParams.set('status', 'current');
        titleParams.set('limit', '10');
        if (spaceIdFilter) {
          titleParams.append('space-id', spaceIdFilter);
        }
        const titleRes = await apiClient.requestAsUser(
          route`/wiki/api/v2/pages?${titleParams}`,
        );
        if (titleRes.ok) {
          const titleJson = await titleRes.json();
          const titleList =
            isRecord(titleJson) && Array.isArray(titleJson.results)
              ? titleJson.results
              : [];
          for (const item of titleList) {
            const parsed = parseLightweightPage(item, siteUrl);
            if (
              parsed &&
              parsed.status === 'current' &&
              !parsed.title.startsWith(GENERATED_CHILD_PAGE_PREFIX)
            ) {
              parsedMap.set(parsed.id, parsed);
            }
          }
        }
      } catch {
        // Fallback cleanly to filtered recent pages.
      }
    }

    let candidatePages = Array.from(parsedMap.values());
    if (query && !directPageId) {
      const needle = query.toLowerCase();
      candidatePages = candidatePages.filter(
        (p) =>
          p.title.toLowerCase().includes(needle) ||
          p.id.includes(needle) ||
          (spaceMap.get(p.spaceId)?.key?.toLowerCase().includes(needle) ??
            false) ||
          (spaceMap.get(p.spaceId)?.name?.toLowerCase().includes(needle) ??
            false),
      );
    }

    const recentById = new Map(recentPrds.map((item) => [item.pageId, item]));
    accessiblePages = candidatePages.map((p) => {
      const existing = recentById.get(p.id);
      if (existing) {
        return existing;
      }
      return {
        pageId: p.id,
        title: p.title,
        space: spaceMap.get(p.spaceId) ?? { id: p.spaceId },
        versionNumber: p.versionNumber,
        ...(p.lastModifiedAt ? { lastModifiedAt: p.lastModifiedAt } : {}),
        ...(p.webUrl ? { webUrl: p.webUrl } : {}),
        hasSavedAnalysis: false,
        ...(p.lastModifiedAt ? { lastActivityAt: p.lastModifiedAt } : {}),
      };
    });
  } catch {
    return {
      ok: false,
      error: {
        code: 'NETWORK_ERROR',
        retryable: true,
        message:
          'Unable to reach Confluence to list accessible pages. You can still enter a Confluence page URL or page ID directly.',
      },
    };
  }

  return {
    ok: true,
    recentPrds:
      query && !directPageId
        ? recentPrds.filter((p) =>
            p.title.toLowerCase().includes(query.toLowerCase()),
          )
        : recentPrds,
    accessiblePages,
    spaces: Array.from(spaceMap.values()),
    resolvedDirectPage,
    directLookupError,
  };
}
