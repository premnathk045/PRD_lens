import { z } from 'zod';
import {
  jiraProjectRepository,
  type JiraProjectRepository,
} from '../repositories/JiraProjectRepository';
import {
  jiraProjectCreationRepository,
  type JiraProjectCreationRepository,
} from '../repositories/JiraProjectCreationRepository';
import { jiraProjectEditedConfigSchema } from '../schemas/jiraProjectCreationSchema';
import {
  createJiraProjectCreationService,
} from '../services/JiraProjectCreationService';
import {
  deliveryPlanRepository,
  type DeliveryPlanRepository,
} from '../repositories/DeliveryPlanRepository';
import {
  jiraIssueMappingRepository,
  type JiraIssueMappingRepository,
} from '../repositories/JiraIssueMappingRepository';
import {
  jiraSyncRepository,
  type JiraSyncRepository,
} from '../repositories/JiraSyncRepository';
import {
  userSettingsRepository,
  type UserSettingsRepository,
} from '../repositories/UserSettingsRepository';
import {
  createChangeImpactService,
} from '../services/ChangeImpactService';
import {
  createJiraSyncService,
} from '../services/JiraSyncService';
import {
  createDeliveryPlanService,
  type DeliveryPlanQueueClient,
} from '../services/DeliveryPlanService';
import {
  confluenceService,
  type ConfluenceService,
} from '../services/confluenceService';
import {
  createJiraIssueService,
} from '../services/JiraIssueService';
import {
  createTraceabilityService,
} from '../services/TraceabilityService';
import {
  createJiraProjectService,
  type JiraProjectService,
} from '../services/JiraProjectService';
import { jiraService, type JiraService } from '../services/jiraService';
import type {
  AnalyzeJiraChangeImpactResult,
  ApplyApprovedJiraUpdatesRequest,
  ApplyApprovedJiraUpdatesResult,
  BulkUpdateWorkItemReviewRequest,
  CheckJiraProjectKeyRequest,
  CheckJiraProjectKeyResult,
  ConfluencePageError,
  CreateJiraIssuesRequest,
  CreateJiraIssuesResult,
  CreateJiraProjectRequest,
  CreateJiraProjectResult,
  DecideJiraImpactProposalRequest,
  DecideJiraImpactProposalResult,
  DeliveryPlanStatusResult,
  DisconnectJiraProjectRequest,
  DisconnectJiraProjectResult,
  DiscoverJiraProjectsRequest,
  DiscoverJiraProjectsResult,
  ForgeResolverContext,
  GenerateDeliveryPlanRequest,
  GenerateDeliveryPlanResult,
  GetDeliveryPlanVersionRequest,
  GetDeliveryPlanVersionResult,
  GetJiraChangeImpactResult,
  GetJiraConnectionStatusResult,
  GetJiraProjectCreationOptionsResult,
  GetJiraProjectCreationStateResult,
  GetJiraProjectMetadataRequest,
  GetJiraProjectMetadataResult,
  GetJiraTraceabilityResult,
  GetSavedDeliveryPlanResult,
  JiraError,
  JiraProjectEditedConfig,
  PrdTargetRequest,
  RefreshJiraIssueStatusesResult,
  RetryJiraProjectSetupResult,
  SaveJiraProjectAssociationRequest,
  SaveJiraProjectAssociationResult,
  SaveJiraProjectDraftRequest,
  SaveJiraProjectDraftResult,
  SearchJiraProjectLeadsRequest,
  SearchJiraProjectLeadsResult,
  UpdateDeliveryWorkItemRequest,
  UpdateDeliveryWorkItemResult,
  ValidateJiraProjectCreationRequest,
  ValidateJiraProjectCreationResult,
} from '../types/index';
import { authorizeRequestForPrd } from './teamLensResolvers';

export interface JiraResolverDependencies {
  confluence?: ConfluenceService;
  jira?: JiraService;
  projectRepository?: JiraProjectRepository;
  projectService?: JiraProjectService;
  planRepository?: DeliveryPlanRepository;
  mappingRepository?: JiraIssueMappingRepository;
  syncRepository?: JiraSyncRepository;
  queueClient?: DeliveryPlanQueueClient;
  creationRepository?: JiraProjectCreationRepository;
  userSettingsRepository?: UserSettingsRepository;
}

const discoverProjectsPayloadSchema = z
  .object({
    pageId: z.string().optional(),
    query: z.string().max(120).optional(),
    maxResults: z.number().int().min(1).max(100).optional(),
  })
  .optional();

const getProjectMetadataPayloadSchema = z.object({
  pageId: z.string().optional(),
  projectIdOrKey: z.string().trim().min(1).max(100),
});

const saveAssociationPayloadSchema = z.object({
  pageId: z.string().optional(),
  projectIdOrKey: z.string().trim().min(1).max(100),
  issueTypeMappings: z
    .object({
      epic: z.object({ issueTypeId: z.string().trim().min(1).nullable() }).optional(),
      story: z.object({ issueTypeId: z.string().trim().min(1).nullable() }).optional(),
      task: z.object({ issueTypeId: z.string().trim().min(1).nullable() }).optional(),
      subtask: z.object({ issueTypeId: z.string().trim().min(1).nullable() }).optional(),
    })
    .optional(),
  acceptanceCriteriaFieldKey: z.string().trim().min(1).nullable().optional(),
  defaultLabels: z.array(z.string().trim().min(1).max(50)).max(10).optional(),
});

function mapConfluenceErrorToJiraError(error: ConfluencePageError): JiraError {
  const code =
    error.code === 'MISSING_PAGE_CONTEXT'
      ? 'MISSING_PAGE_CONTEXT'
      : error.code === 'INVALID_PAGE_ID'
        ? 'INVALID_PAGE_ID'
        : 'PERMISSION_DENIED';
  return {
    code,
    message: error.message,
    retryable: error.retryable,
    ...(typeof error.httpStatus === 'number'
      ? { httpStatus: error.httpStatus }
      : {}),
  };
}

async function authorizePrdAccess(
  resolverContext: ForgeResolverContext | undefined,
  payload: PrdTargetRequest | undefined,
  confluence: ConfluenceService,
) {
  const auth = authorizeRequestForPrd(resolverContext, payload, confluence);
  if ('error' in auth) {
    return {
      ok: false as const,
      context: auth.context,
      error: mapConfluenceErrorToJiraError(auth.error),
    };
  }

  const pageResult = await confluence.getCurrentPage(auth.context);
  if ('error' in pageResult) {
    return {
      ok: false as const,
      context: pageResult.context,
      error: mapConfluenceErrorToJiraError(pageResult.error),
    };
  }

  return {
    ok: true as const,
    page: pageResult.page,
    context: pageResult.context,
    authorizedContext: auth.context,
  };
}

function getProjectService(deps: JiraResolverDependencies): JiraProjectService {
  if (deps.projectService) {
    return deps.projectService;
  }
  return createJiraProjectService({
    confluence: deps.confluence ?? confluenceService,
    jira: deps.jira ?? jiraService,
    projectRepository: deps.projectRepository ?? jiraProjectRepository,
    creationRepository:
      deps.creationRepository ?? jiraProjectCreationRepository,
  });
}

export async function resolveGetJiraConnectionStatus(
  resolverContext?: ForgeResolverContext,
  payload?: PrdTargetRequest,
  deps: JiraResolverDependencies = {},
): Promise<GetJiraConnectionStatusResult> {
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, payload, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      association: null,
      context: auth.context,
    };
  }

  return getProjectService(deps).getConnectionStatus(
    auth.page,
    auth.context,
    auth.authorizedContext,
  );
}

export async function resolveDiscoverJiraProjects(
  resolverContext?: ForgeResolverContext,
  payload?: DiscoverJiraProjectsRequest,
  deps: JiraResolverDependencies = {},
): Promise<DiscoverJiraProjectsResult> {
  const parsed = discoverProjectsPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: 'Invalid Jira project search parameters.',
      },
      site: null,
      context: null,
    };
  }

  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      site: null,
      context: auth.context,
    };
  }

  return getProjectService(deps).discoverProjects(
    auth.page,
    auth.context,
    auth.authorizedContext,
    parsed.data,
  );
}

export async function resolveGetJiraProjectMetadata(
  resolverContext: ForgeResolverContext | undefined,
  payload: GetJiraProjectMetadataRequest,
  deps: JiraResolverDependencies = {},
): Promise<GetJiraProjectMetadataResult> {
  const parsed = getProjectMetadataPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: 'Invalid Jira project metadata request.',
      },
      context: null,
    };
  }

  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }

  return getProjectService(deps).getProjectMetadata(
    auth.page,
    auth.context,
    auth.authorizedContext,
    parsed.data,
  );
}

export async function resolveSaveJiraProjectAssociation(
  resolverContext: ForgeResolverContext | undefined,
  payload: SaveJiraProjectAssociationRequest,
  deps: JiraResolverDependencies = {},
): Promise<SaveJiraProjectAssociationResult> {
  const parsed = saveAssociationPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: 'Invalid Jira project configuration payload.',
      },
      context: null,
    };
  }

  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }

  return getProjectService(deps).saveProjectAssociation(
    auth.page,
    auth.context,
    auth.authorizedContext,
    parsed.data as SaveJiraProjectAssociationRequest,
  );
}

export async function resolveDisconnectJiraProject(
  resolverContext?: ForgeResolverContext,
  payload?: DisconnectJiraProjectRequest,
  deps: JiraResolverDependencies = {},
): Promise<DisconnectJiraProjectResult> {
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, payload, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }

  return getProjectService(deps).disconnectProject(auth.page, auth.context);
}

const generatePlanPayloadSchema = z
  .object({
    pageId: z.string().optional(),
    forceRegenerate: z.boolean().optional(),
    selectedLenses: z.array(z.enum(['engineering', 'design', 'qa'])).optional(),
    allowPartialSpecs: z.boolean().optional(),
    expectedPageVersion: z.number().int().nonnegative().optional(),
  })
  .optional();

const getPlanVersionPayloadSchema = z.object({
  pageId: z.string().optional(),
  deliveryPlanId: z.string().trim().min(1),
});

function getPlanService(deps: JiraResolverDependencies) {
  return createDeliveryPlanService({
    projectRepository: deps.projectRepository ?? jiraProjectRepository,
    planRepository: deps.planRepository ?? deliveryPlanRepository,
    queueClient: deps.queueClient,
    userSettingsRepository: deps.userSettingsRepository,
  });
}

export async function resolveGetSavedDeliveryPlan(
  resolverContext?: ForgeResolverContext,
  payload?: PrdTargetRequest,
  deps: JiraResolverDependencies = {},
): Promise<GetSavedDeliveryPlanResult> {
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, payload, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }
  return getPlanService(deps).getSavedPlan(auth.page, auth.context);
}

export async function resolveGenerateDeliveryPlan(
  resolverContext?: ForgeResolverContext,
  payload?: GenerateDeliveryPlanRequest,
  deps: JiraResolverDependencies = {},
): Promise<GenerateDeliveryPlanResult> {
  const parsed = generatePlanPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: 'Invalid delivery plan generation request.',
      },
      savedPlan: null,
      history: [],
      context: null,
    };
  }

  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      savedPlan: null,
      history: [],
      context: auth.context,
    };
  }

  return getPlanService(deps).generatePlan(
    auth.page,
    auth.context,
    parsed.data,
    { accountId: resolverContext?.accountId },
  );
}

export async function resolveGetDeliveryPlanStatus(
  resolverContext?: ForgeResolverContext,
  payload?: PrdTargetRequest,
  deps: JiraResolverDependencies = {},
): Promise<DeliveryPlanStatusResult> {
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, payload, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      savedPlan: null,
      history: [],
      context: auth.context,
    };
  }
  return getPlanService(deps).getPlanStatus(auth.page, auth.context);
}

export async function resolveGetDeliveryPlanVersion(
  resolverContext: ForgeResolverContext | undefined,
  payload: GetDeliveryPlanVersionRequest,
  deps: JiraResolverDependencies = {},
): Promise<GetDeliveryPlanVersionResult> {
  const parsed = getPlanVersionPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: 'deliveryPlanId is required.',
      },
      context: null,
    };
  }
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }
  return getPlanService(deps).getPlanVersion(auth.page, auth.context, parsed.data);
}

const updateWorkItemPayloadSchema = z.object({
  pageId: z.string().optional(),
  deliveryPlanId: z.string().trim().min(1),
  workItemId: z.string().trim().min(1),
  summary: z.string().trim().min(1).max(255).optional(),
  description: z.string().trim().min(1).max(20000).optional(),
  workItemKind: z.enum(['epic', 'story', 'task', 'subtask']).optional(),
  responsibleTeam: z.enum(['engineering', 'design', 'qa']).optional(),
  priority: z.enum(['critical', 'high', 'medium', 'low']).optional(),
  parentWorkItemId: z.string().trim().min(1).nullable().optional(),
  dependencyWorkItemIds: z.array(z.string().trim().min(1)).optional(),
  acceptanceCriteria: z.array(z.string().trim()).optional(),
  sourceRequirementIds: z.array(z.string().trim()).optional(),
  reviewStatus: z.enum(['draft', 'approved', 'excluded']).optional(),
});

const bulkUpdateReviewPayloadSchema = z.object({
  pageId: z.string().optional(),
  deliveryPlanId: z.string().trim().min(1),
  workItemIds: z.array(z.string().trim().min(1)).min(1),
  reviewStatus: z.enum(['draft', 'approved', 'excluded']),
});

export async function resolveUpdateDeliveryWorkItem(
  resolverContext: ForgeResolverContext | undefined,
  payload: UpdateDeliveryWorkItemRequest,
  deps: JiraResolverDependencies = {},
): Promise<UpdateDeliveryWorkItemResult> {
  const parsed = updateWorkItemPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: 'Invalid delivery work item update payload.',
      },
      context: null,
    };
  }
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }
  return getPlanService(deps).updateWorkItem(auth.page, auth.context, parsed.data);
}

export async function resolveBulkUpdateWorkItemReview(
  resolverContext: ForgeResolverContext | undefined,
  payload: BulkUpdateWorkItemReviewRequest,
  deps: JiraResolverDependencies = {},
): Promise<UpdateDeliveryWorkItemResult> {
  const parsed = bulkUpdateReviewPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: 'Invalid bulk work item review payload.',
      },
      context: null,
    };
  }
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }
  return getPlanService(deps).bulkUpdateWorkItemReview(
    auth.page,
    auth.context,
    parsed.data,
  );
}

const createJiraIssuesPayloadSchema = z.object({
  pageId: z.string().optional(),
  deliveryPlanId: z.string().trim().min(1),
  workItemIds: z.array(z.string().trim().min(1)).optional(),
  retryFailedOnly: z.boolean().optional(),
});

export async function resolveCreateApprovedJiraIssues(
  resolverContext: ForgeResolverContext | undefined,
  payload: CreateJiraIssuesRequest,
  deps: JiraResolverDependencies = {},
): Promise<CreateJiraIssuesResult> {
  const parsed = createJiraIssuesPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: 'Invalid Jira issue creation request.',
      },
      context: null,
    };
  }
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }
  const issueService = createJiraIssueService({
    jira: deps.jira ?? jiraService,
    projectRepository: deps.projectRepository ?? jiraProjectRepository,
    planRepository: deps.planRepository ?? deliveryPlanRepository,
    mappingRepository: deps.mappingRepository ?? jiraIssueMappingRepository,
  });
  return issueService.createApprovedIssues(auth.page, auth.context, parsed.data);
}

export async function resolveGetJiraTraceability(
  resolverContext?: ForgeResolverContext,
  payload?: PrdTargetRequest,
  deps: JiraResolverDependencies = {},
): Promise<GetJiraTraceabilityResult> {
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, payload, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }
  const traceService = createTraceabilityService({
    jira: deps.jira ?? jiraService,
    projectRepository: deps.projectRepository ?? jiraProjectRepository,
    planRepository: deps.planRepository ?? deliveryPlanRepository,
    mappingRepository: deps.mappingRepository ?? jiraIssueMappingRepository,
  });
  return traceService.getTraceability(auth.page, auth.context);
}

export async function resolveRefreshJiraIssueStatuses(
  resolverContext?: ForgeResolverContext,
  payload?: PrdTargetRequest,
  deps: JiraResolverDependencies = {},
): Promise<RefreshJiraIssueStatusesResult> {
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, payload, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }
  const traceService = createTraceabilityService({
    jira: deps.jira ?? jiraService,
    projectRepository: deps.projectRepository ?? jiraProjectRepository,
    planRepository: deps.planRepository ?? deliveryPlanRepository,
    mappingRepository: deps.mappingRepository ?? jiraIssueMappingRepository,
  });
  return traceService.refreshIssueStatuses(auth.page, auth.context);
}

const decideProposalPayloadSchema = z.object({
  pageId: z.string().optional(),
  snapshotId: z.string().trim().min(1),
  proposalId: z.string().trim().min(1),
  decision: z.enum(['approved', 'rejected']),
});

const applyApprovedUpdatesPayloadSchema = z.object({
  pageId: z.string().optional(),
  snapshotId: z.string().trim().min(1),
  proposalIds: z.array(z.string().trim().min(1)).optional(),
  forceOverwriteOnConflict: z.boolean().optional(),
});

export async function resolveGetJiraChangeImpact(
  resolverContext?: ForgeResolverContext,
  payload?: PrdTargetRequest,
  deps: JiraResolverDependencies = {},
): Promise<GetJiraChangeImpactResult> {
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, payload, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }
  const impactService = createChangeImpactService({
    jira: deps.jira ?? jiraService,
    projectRepository: deps.projectRepository ?? jiraProjectRepository,
    planRepository: deps.planRepository ?? deliveryPlanRepository,
    mappingRepository: deps.mappingRepository ?? jiraIssueMappingRepository,
    syncRepository: deps.syncRepository ?? jiraSyncRepository,
  });
  return impactService.getChangeImpact(auth.page, auth.context);
}

export async function resolveAnalyzeJiraChangeImpact(
  resolverContext?: ForgeResolverContext,
  payload?: PrdTargetRequest,
  deps: JiraResolverDependencies = {},
): Promise<AnalyzeJiraChangeImpactResult> {
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, payload, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }
  const settingsRepo = deps.userSettingsRepository ?? userSettingsRepository;
  const selectedModel = await settingsRepo.getEffectiveGeminiModel(
    resolverContext?.accountId,
  );
  const impactService = createChangeImpactService({
    jira: deps.jira ?? jiraService,
    projectRepository: deps.projectRepository ?? jiraProjectRepository,
    planRepository: deps.planRepository ?? deliveryPlanRepository,
    mappingRepository: deps.mappingRepository ?? jiraIssueMappingRepository,
    syncRepository: deps.syncRepository ?? jiraSyncRepository,
  });
  return impactService.analyzeChangeImpact(auth.page, auth.context, {
    model: selectedModel,
    ...(resolverContext?.accountId
      ? { accountId: resolverContext.accountId }
      : {}),
  });
}

export async function resolveDecideJiraImpactProposal(
  resolverContext: ForgeResolverContext | undefined,
  payload: DecideJiraImpactProposalRequest,
  deps: JiraResolverDependencies = {},
): Promise<DecideJiraImpactProposalResult> {
  const parsed = decideProposalPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: 'snapshotId, proposalId, and decision are required.',
      },
      context: null,
    };
  }
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }
  const syncService = createJiraSyncService({
    jira: deps.jira ?? jiraService,
    projectRepository: deps.projectRepository ?? jiraProjectRepository,
    planRepository: deps.planRepository ?? deliveryPlanRepository,
    mappingRepository: deps.mappingRepository ?? jiraIssueMappingRepository,
    syncRepository: deps.syncRepository ?? jiraSyncRepository,
  });
  return syncService.decideProposal(auth.page, auth.context, parsed.data);
}

export async function resolveApplyApprovedJiraUpdates(
  resolverContext: ForgeResolverContext | undefined,
  payload: ApplyApprovedJiraUpdatesRequest,
  deps: JiraResolverDependencies = {},
): Promise<ApplyApprovedJiraUpdatesResult> {
  const parsed = applyApprovedUpdatesPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: 'snapshotId is required to apply approved Jira updates.',
      },
      context: null,
    };
  }
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.error,
      context: auth.context,
    };
  }
  const syncService = createJiraSyncService({
    jira: deps.jira ?? jiraService,
    projectRepository: deps.projectRepository ?? jiraProjectRepository,
    planRepository: deps.planRepository ?? deliveryPlanRepository,
    mappingRepository: deps.mappingRepository ?? jiraIssueMappingRepository,
    syncRepository: deps.syncRepository ?? jiraSyncRepository,
  });
  return syncService.applyApprovedUpdates(auth.page, auth.context, parsed.data);
}

// ============================================================================
// Jira Project Creation from PRD Resolvers (Deterministic Configuration)
// ============================================================================

function getCreationService(deps: JiraResolverDependencies) {
  return createJiraProjectCreationService({
    jira: deps.jira ?? jiraService,
    projectRepository: deps.projectRepository ?? jiraProjectRepository,
    creationRepository:
      deps.creationRepository ?? jiraProjectCreationRepository,
  });
}

const searchLeadsPayloadSchema = z.object({
  pageId: z.string().optional(),
  query: z.string().max(120),
});

const checkKeyPayloadSchema = z.object({
  pageId: z.string().optional(),
  key: z.string().trim().min(1).max(20),
});

const saveDraftPayloadSchema = z.object({
  pageId: z.string().optional(),
  config: jiraProjectEditedConfigSchema,
});

const validateCreationPayloadSchema = z.object({
  pageId: z.string().optional(),
  config: jiraProjectEditedConfigSchema.optional(),
});

const createJiraProjectPayloadSchema = z.object({
  pageId: z.string().optional(),
  config: jiraProjectEditedConfigSchema,
  confirmed: z.boolean(),
  replaceExistingAssociation: z.boolean().optional(),
});

export async function resolveGetJiraProjectCreationState(
  resolverContext?: ForgeResolverContext,
  payload?: PrdTargetRequest,
  deps: JiraResolverDependencies = {},
): Promise<GetJiraProjectCreationStateResult> {
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, payload, confluence);
  if (!auth.ok) {
    return { ok: false, error: auth.error, context: auth.context };
  }
  return getCreationService(deps).getCreationState(auth.page, auth.context);
}

export async function resolveGetJiraProjectCreationOptions(
  resolverContext?: ForgeResolverContext,
  payload?: PrdTargetRequest,
  deps: JiraResolverDependencies = {},
): Promise<GetJiraProjectCreationOptionsResult> {
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, payload, confluence);
  if (!auth.ok) {
    return { ok: false, error: auth.error, context: auth.context };
  }
  return getCreationService(deps).getCreationOptions(
    auth.page,
    auth.context,
    auth.authorizedContext,
  );
}

export async function resolveSearchJiraProjectLeads(
  resolverContext: ForgeResolverContext | undefined,
  payload: SearchJiraProjectLeadsRequest,
  deps: JiraResolverDependencies = {},
): Promise<SearchJiraProjectLeadsResult> {
  const parsed = searchLeadsPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      context: null,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: 'Provide a valid search query for Jira project leads.',
      },
    };
  }
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return { ok: false, error: auth.error, context: auth.context };
  }
  return getCreationService(deps).searchProjectLeads(
    auth.page,
    auth.context,
    parsed.data.query,
  );
}

export async function resolveCheckJiraProjectKey(
  resolverContext: ForgeResolverContext | undefined,
  payload: CheckJiraProjectKeyRequest,
  deps: JiraResolverDependencies = {},
): Promise<CheckJiraProjectKeyResult> {
  const parsed = checkKeyPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      context: null,
      error: {
        code: 'PROJECT_KEY_INVALID',
        retryable: false,
        message: 'Provide a project key between 1 and 20 characters to validate.',
      },
    };
  }
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return { ok: false, error: auth.error, context: auth.context };
  }
  return getCreationService(deps).checkProjectKey(
    auth.page,
    auth.context,
    parsed.data.key,
  );
}

export async function resolveSaveJiraProjectDraft(
  resolverContext: ForgeResolverContext | undefined,
  payload: SaveJiraProjectDraftRequest,
  deps: JiraResolverDependencies = {},
): Promise<SaveJiraProjectDraftResult> {
  const parsed = saveDraftPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      context: null,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: `Invalid Jira project configuration draft: ${parsed.error.issues[0]?.message ?? 'invalid payload'}`,
      },
    };
  }
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return { ok: false, error: auth.error, context: auth.context };
  }
  return getCreationService(deps).saveDraftConfig(
    auth.page,
    auth.context,
    parsed.data.config as JiraProjectEditedConfig,
  );
}

export async function resolveValidateJiraProjectCreation(
  resolverContext: ForgeResolverContext | undefined,
  payload: ValidateJiraProjectCreationRequest,
  deps: JiraResolverDependencies = {},
): Promise<ValidateJiraProjectCreationResult> {
  const parsed = validateCreationPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      context: null,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: `Invalid validation payload: ${parsed.error.issues[0]?.message ?? 'invalid payload'}`,
      },
    };
  }
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return { ok: false, error: auth.error, context: auth.context };
  }
  return getCreationService(deps).validateCreation(
    auth.page,
    auth.context,
    parsed.data.config as JiraProjectEditedConfig | undefined,
  );
}

export async function resolveCreateJiraProject(
  resolverContext: ForgeResolverContext | undefined,
  payload: CreateJiraProjectRequest,
  deps: JiraResolverDependencies = {},
): Promise<CreateJiraProjectResult> {
  const parsed = createJiraProjectPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      record: null,
      context: null,
      error: {
        code: 'INVALID_INPUT',
        retryable: false,
        message: `Invalid project creation request: ${parsed.error.issues[0]?.message ?? 'invalid payload'}`,
      },
    };
  }
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, parsed.data, confluence);
  if (!auth.ok) {
    return { ok: false, error: auth.error, record: null, context: auth.context };
  }
  return getCreationService(deps).createProject(
    auth.page,
    auth.context,
    auth.authorizedContext,
    parsed.data as CreateJiraProjectRequest,
  );
}

export async function resolveRetryJiraProjectSetup(
  resolverContext?: ForgeResolverContext,
  payload?: PrdTargetRequest,
  deps: JiraResolverDependencies = {},
): Promise<RetryJiraProjectSetupResult> {
  const confluence = deps.confluence ?? confluenceService;
  const auth = await authorizePrdAccess(resolverContext, payload, confluence);
  if (!auth.ok) {
    return { ok: false, error: auth.error, record: null, context: auth.context };
  }
  return getCreationService(deps).retryFailedSetup(
    auth.page,
    auth.context,
    auth.authorizedContext,
  );
}
