import { z } from 'zod';
import {
  ROVO_AGENT_KEY,
  ROVO_AGENT_NAME,
  type ConfluencePublicationStatus,
  type DeliveryPlanStatus,
  type EngineeringReviewStatus,
  type ExecutionGraphStageId,
  type ExecutionGraphUnavailableStage,
  type FindingSeverity,
  type JiraSourceChangeDetail,
  type RequirementJiraCoverageState,
  type TeamLensId,
  type WorkflowFreshnessStatus,
} from '../types/index';

export { ROVO_AGENT_KEY, ROVO_AGENT_NAME };

export const ROVO_ACTION_KEYS = {
  getWorkspaceContext: 'get-prd-workspace-context',
  assessReadiness: 'assess-prd-readiness',
  getTraceabilityGaps: 'get-traceability-gaps',
  assessChangeImpact: 'assess-prd-change-impact',
  prepareDeliveryPlan: 'prepare-jira-delivery-plan',
} as const;

export const ROVO_MAX_EXAMPLE_ITEMS = 15;
export const ROVO_MAX_TEXT_PREVIEW = 180;

export const rovoPageIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(200);

export const rovoBaseInputSchema = z.object({
  pageId: rovoPageIdSchema.optional(),
});

export const rovoChangeImpactInputSchema = z.object({
  pageId: rovoPageIdSchema.optional(),
  sourceVersion: z.coerce.number().int().positive().max(1_000_000).optional(),
});

export type RovoActionErrorCode =
  | 'MISSING_PAGE_ID'
  | 'INVALID_PAGE_ID'
  | 'INVALID_INPUT'
  | 'PAGE_NOT_FOUND'
  | 'PAGE_ARCHIVED'
  | 'PERMISSION_DENIED'
  | 'JIRA_ACCESS_UNAVAILABLE'
  | 'CONFLUENCE_API_ERROR'
  | 'STORAGE_ERROR'
  | 'PLAN_BLOCKED'
  | 'INTERNAL_ERROR';

export interface RovoActionErrorResult {
  ok: false;
  action: string;
  error: {
    code: RovoActionErrorCode;
    message: string;
    retryable: boolean;
  };
  limitations?: string[];
  recommendedNextSteps?: string[];
}

export interface RovoStageStatusRef {
  exists: boolean;
  freshness: WorkflowFreshnessStatus | 'unavailable';
  status: string;
}

export interface RovoLensContextSummary {
  lens: TeamLensId;
  exists: boolean;
  unavailable: boolean;
  reviewStatus?: EngineeringReviewStatus;
  specificationId?: string;
  specificationVersion?: number;
  pageVersion?: number;
  isStale: boolean;
  jobStatus?: 'idle' | 'running' | 'failed';
  publicationStatus: ConfluencePublicationStatus | 'unavailable';
  publishedPageId?: string;
  publishedPageUrl?: string;
  publishedPageVersion?: number;
  lastUpdatedAt?: string;
}

export interface RovoPrdRef {
  pageId: string;
  title: string;
  version: number;
  status: string;
  spaceKey?: string;
  spaceName?: string;
  webUrl?: string;
  lastModifiedAt?: string;
}

export interface RovoUnavailableStageInfo {
  stage: ExecutionGraphStageId;
  key: string;
  reason: string;
}

export interface RovoWorkspaceContextSuccess {
  ok: true;
  action: typeof ROVO_ACTION_KEYS.getWorkspaceContext;
  prd: RovoPrdRef;
  isPartial: boolean;
  unavailableStages: RovoUnavailableStageInfo[];
  freshness: {
    hasStaleArtifacts: boolean;
    staleStages: string[];
  };
  extraction: {
    exists: boolean;
    unavailable: boolean;
    sourcePageVersion?: number;
    extractionId?: string;
    requirementCount: number;
    isStale: boolean;
    analyzedAt?: string;
  };
  intelligence: {
    exists: boolean;
    unavailable: boolean;
    sourcePageVersion?: number;
    analysisId?: string;
    totalFindings: number;
    openFindings: number;
    criticalOpenFindings: number;
    highOpenFindings: number;
    isStale: boolean;
    generatedAt?: string;
  };
  teamSpecs: Record<TeamLensId, RovoLensContextSummary>;
  jira: {
    connected: boolean;
    unavailable: boolean;
    projectKey?: string;
    projectName?: string;
    hasDeliveryPlan: boolean;
    deliveryPlanId?: string;
    planStatus?: DeliveryPlanStatus;
    planPageVersion?: number;
    isPlanStale: boolean;
    totalWorkItems: number;
    approvedWorkItems: number;
    createdIssueCount: number;
    hasSourceChanges: boolean;
  };
  traceabilitySummary: {
    totalRequirements: number;
    mapped: number;
    partially_mapped: number;
    not_mapped: number;
    needs_review: number;
    requirementsMissingSpecCoverage: number;
    requirementsMissingQaCoverage: number;
    unpublishedSpecsCount: number;
    approvedSpecsWithoutJiraCount: number;
    unmappedJiraIssuesCount: number;
    staleSpecsCount: number;
  };
  dataNote: string;
}

export type RovoReadinessClassification =
  | 'ready'
  | 'conditionally_ready'
  | 'blocked'
  | 'insufficient_data';

export interface RovoReadinessItem {
  category:
    | 'extraction'
    | 'intelligence'
    | 'clarification'
    | 'team_spec'
    | 'dependency'
    | 'conflict'
    | 'publication'
    | 'jira'
    | 'data_availability';
  severity: 'blocker' | 'high' | 'medium' | 'info';
  summary: string;
  sourceRef?: string;
  sourceVersion?: number;
  targetSection:
    | 'requirements'
    | 'intelligence'
    | 'team-lenses'
    | 'publications'
    | 'jira-delivery'
    | 'execution-map';
}

export interface RovoAssessReadinessSuccess {
  ok: true;
  action: typeof ROVO_ACTION_KEYS.assessReadiness;
  prd: RovoPrdRef;
  isPartial: boolean;
  unavailableStages: RovoUnavailableStageInfo[];
  persistedFacts: {
    extraction: {
      exists: boolean;
      unavailable: boolean;
      isStale: boolean;
      sourcePageVersion?: number;
      requirementCount: number;
      inferredRequirementCount: number;
      jobStatus: 'idle' | 'running' | 'failed';
    };
    intelligence: {
      exists: boolean;
      unavailable: boolean;
      isStale: boolean;
      sourcePageVersion?: number;
      totalFindings: number;
      openFindings: number;
      openBySeverity: Record<FindingSeverity, number>;
      openConflicts: number;
      openAmbiguities: number;
      openMissingRequirements: number;
      openQuestions: number;
      openRisks: number;
      jobStatus: 'idle' | 'running' | 'failed';
    };
    clarifications: {
      total: number;
      approved: number;
      pendingApproval: number;
      rejected: number;
    };
    teamSpecs: Record<
      TeamLensId,
      {
        reviewStatus: EngineeringReviewStatus | 'missing' | 'unavailable';
        isStale: boolean;
        includedForDeliveryPlan: boolean;
        unavailableReason?: string;
        specificationId?: string;
        specificationVersion?: number;
        pageVersion?: number;
        jobStatus: 'idle' | 'running' | 'failed';
        publicationStatus: ConfluencePublicationStatus | 'unavailable';
        publishedPageUrl?: string;
      }
    >;
    jira: {
      projectConnected: boolean;
      projectKey?: string;
      hasDeliveryPlan: boolean;
      deliveryPlanId?: string;
      planStatus?: DeliveryPlanStatus;
      isPlanStale: boolean;
      createdIssueCount: number;
    };
    traceabilityCounts: {
      mapped: number;
      partially_mapped: number;
      not_mapped: number;
      needs_review: number;
      requirementsMissingSpecCoverage: number;
      requirementsMissingQaCoverage: number;
    };
  };
  assessment: {
    note: string;
    classification: RovoReadinessClassification;
    blockers: RovoReadinessItem[];
    risks: RovoReadinessItem[];
    missingInformation: RovoReadinessItem[];
    teamReadiness: Record<
      TeamLensId,
      {
        classification: RovoReadinessClassification;
        reasons: string[];
      }
    >;
    recommendedNextActions: string[];
  };
}

export interface RovoGapList<T> {
  totalCount: number;
  truncated: boolean;
  items: T[];
}

export interface RovoTraceabilityGapsSuccess {
  ok: true;
  action: typeof ROVO_ACTION_KEYS.getTraceabilityGaps;
  prd: RovoPrdRef;
  isPartial: boolean;
  unavailableStages: RovoUnavailableStageInfo[];
  dataInterpretationNote: string;
  coverageStateCounts: Record<RequirementJiraCoverageState, number>;
  missingSpecCoverage: RovoGapList<{
    requirementId: string;
    title: string;
    priority: string;
    coverageState: RequirementJiraCoverageState;
    warnings: string[];
  }>;
  missingQaCoverage: RovoGapList<{
    requirementId: string;
    title: string;
    priority: string;
    coverageState: RequirementJiraCoverageState;
    warnings: string[];
  }>;
  approvedUnpublishedSpecs: RovoGapList<{
    lens: TeamLensId;
    specificationId: string;
    reviewStatus: EngineeringReviewStatus;
    publicationStatus: ConfluencePublicationStatus;
    isStale: boolean;
  }>;
  specItemsWithoutJira: RovoGapList<{
    nodeId: string;
    lens: TeamLensId;
    code?: string;
    title: string;
    sectionKey?: string;
    isStale: boolean;
  }>;
  jiraIssuesWithoutRequirements: RovoGapList<{
    jiraIssueKey: string;
    summary: string;
    jiraStatus?: string;
    externalUrl?: string;
    deliveryPlanId?: string;
  }>;
  staleDownstreamArtifacts: RovoGapList<{
    stage: ExecutionGraphStageId;
    nodeId: string;
    title: string;
    lens?: TeamLensId;
    statusLabel: string;
    warnings: string[];
  }>;
  relationshipsRequiringReview: RovoGapList<{
    id: string;
    nodeType: string;
    title: string;
    statusLabel: string;
    coverageState?: RequirementJiraCoverageState;
    warnings: string[];
  }>;
  unrepresentableRelationships: string[];
}

export interface RovoChangeImpactSuccess {
  ok: true;
  action: typeof ROVO_ACTION_KEYS.assessChangeImpact;
  readOnly: true;
  prd: RovoPrdRef;
  requestedSourceVersion?: number;
  baselineInfo: {
    extractionPageVersion?: number;
    intelligencePageVersion?: number;
    deliveryPlanId?: string;
    deliveryPlanPageVersion?: number;
    lastImpactSnapshotAt?: string;
    lastImpactBaselineVersion?: number;
    historicalDiffAvailable: boolean;
    limitations: string[];
  };
  isPartial: boolean;
  unavailableStages: RovoUnavailableStageInfo[];
  confirmedSourceChanges: JiraSourceChangeDetail[];
  potentialDownstreamImpact: {
    affectedRequirements: RovoGapList<{
      requirementId: string;
      title: string;
      status: 'added_or_modified_title' | 'removed' | 'potentially_impacted';
      linkedSpecsCount: number;
      linkedJiraCount: number;
    }>;
    potentiallyAffectedSpecs: Array<{
      lens: TeamLensId;
      specificationId: string;
      pageVersion: number;
      reviewStatus: EngineeringReviewStatus;
      isStale: boolean;
      impactReason: string;
    }>;
    potentiallyAffectedJiraIssues: RovoGapList<{
      jiraIssueKey: string;
      summary: string;
      jiraStatus?: string;
      jiraStatusCategory?: string;
      activeOrTerminalWarning?: string;
      sourceRequirementIds: string[];
      externalUrl?: string;
    }>;
    recordedProposals: RovoGapList<{
      proposalId: string;
      jiraIssueKey: string;
      proposedSummary: string;
      reviewStatus: string;
      whatChanged: string;
      whyAffected: string;
      linkedRequirementIds: string[];
    }>;
    traceabilityPaths: RovoGapList<{
      requirementId: string;
      specLenses: TeamLensId[];
      jiraIssueKeys: string[];
    }>;
  };
  recommendedReviewActions: string[];
}

export interface RovoPrepareDeliveryPlanSuccess {
  ok: true;
  action: typeof ROVO_ACTION_KEYS.prepareDeliveryPlan;
  status: 'queued' | 'existing_ready' | 'blocked';
  reviewRequired: true;
  jiraIssuesCreated: false;
  prd: RovoPrdRef;
  project?: {
    projectKey: string;
    projectName: string;
  };
  deliveryPlanId?: string;
  jobRunId?: string;
  planStatus?: DeliveryPlanStatus;
  reusedCached?: boolean;
  summary?: {
    totalItems: number;
    draftCount: number;
    approvedCount: number;
    excludedCount: number;
    withDependenciesCount: number;
    unresolvedQuestionsCount: number;
    includedLenses: TeamLensId[];
  };
  sampleDependencies?: Array<{
    workItemId: string;
    summary: string;
    dependencyWorkItemIds: string[];
    sourceRequirementIds: string[];
  }>;
  limitations: string[];
  blockers: Array<{
    code: string;
    lens?: TeamLensId;
    reason: string;
    reviewStatus?: string;
    isStale?: boolean;
  }>;
  nextSteps: string[];
}

export type RovoActionInvocationPayload = Record<string, unknown> & {
  context?: {
    cloudId?: string;
    moduleKey?: string;
    contentId?: string;
    issueKey?: string;
    confluence?: {
      contentId?: string;
      url?: string;
      spaceKey?: string;
    };
  };
};

export interface RovoActionHandlerContext {
  cloudId?: string;
  accountId?: string;
  moduleKey?: string;
  siteUrl?: string;
  installContext?: string;
  extension?: {
    type?: string;
    location?: string;
    localId?: string;
    hostPageUrl?: string;
    content?: {
      id?: string;
      type?: string;
      subtype?: string;
    };
    space?: {
      id?: string;
      key?: string;
    };
  };
}

export function formatUnavailableStages(
  stages: readonly ExecutionGraphUnavailableStage[],
): RovoUnavailableStageInfo[] {
  return stages.map((s) => ({
    stage: s.stage,
    key: s.key,
    reason: s.message || 'Persisted records for this stage could not be retrieved.',
  }));
}
