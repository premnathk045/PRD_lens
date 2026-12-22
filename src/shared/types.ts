/**
 * Shared TypeScript contracts used across the PRD Lenses Forge backend and frontend.
 */

export * from './aiModels';
import type {
  AiFeatureId,
  SupportedAiModelOption,
  SupportedGeminiModelId,
} from './aiModels';

export const GLOBAL_PAGE_MODULE_KEY = 'prd-lenses-global-page' as const;
export const CONTENT_ACTION_MODULE_KEY = 'prd-lenses-content-action' as const;
export const ROVO_AGENT_KEY = 'prd-lenses-coordinator' as const;
export const ROVO_AGENT_NAME = 'PRD Lenses Coordinator' as const;

export type CapabilityStage = 'placeholder' | 'active';

export type WorkspaceSectionId =
  | 'overview'
  | 'current-prd'
  | 'requirements'
  | 'intelligence'
  | 'execution-map'
  | 'team-lenses'
  | 'publications'
  | 'jira';

export interface PrdTargetRequest {
  pageId?: string;
}

export interface AppHealthStatus {
  appName: string;
  appKey: string;
  status: 'ok';
  version: string;
  timestamp: string;
  runtime: string;
  capabilities: {
    confluence: CapabilityStage;
    jira: CapabilityStage;
    ai: CapabilityStage;
    storage: CapabilityStage;
  };
}

export interface ConfluencePageContext {
  contentId?: string;
  contentType?: string;
  contentSubtype?: string;
  spaceId?: string;
  spaceKey?: string;
  location?: string;
  extensionType?: string;
  siteUrl?: string;
  moduleKey?: string;
}

export type ConfluenceBodyFormat =
  | 'storage'
  | 'atlas_doc_format'
  | 'view'
  | 'unknown';

export interface ConfluenceTaskItem {
  done: boolean;
  text: string;
}

export type ConfluenceContentBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'taskList'; items: ConfluenceTaskItem[] }
  | { type: 'blockquote'; text: string }
  | { type: 'code'; language?: string; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'macro'; name: string; title?: string; text?: string }
  | { type: 'divider' };

export interface ConfluencePageBody {
  representation: ConfluenceBodyFormat;
  rawValue: string;
  isEmpty: boolean;
  blocks: ConfluenceContentBlock[];
  plainText: string;
}

export interface ConfluenceSpaceInfo {
  id: string;
  key?: string;
  name?: string;
  type?: string;
}

export interface ConfluencePageVersion {
  number: number;
  message?: string;
  minorEdit?: boolean;
  authorId?: string;
  createdAt?: string;
}

export interface ConfluencePageData {
  id: string;
  title: string;
  status: string;
  contentType: string;
  contentSubtype?: string;
  space: ConfluenceSpaceInfo;
  version: ConfluencePageVersion;
  parentId?: string;
  parentType?: string;
  authorId?: string;
  createdAt?: string;
  webUrl?: string;
  body: ConfluencePageBody;
  retrievedAt: string;
}

export type ConfluenceErrorCode =
  | 'MISSING_PAGE_CONTEXT'
  | 'INVALID_PAGE_ID'
  | 'PAGE_ARCHIVED'
  | 'UNSUPPORTED_CONTENT_TYPE'
  | 'PAGE_NOT_FOUND'
  | 'PERMISSION_DENIED'
  | 'CONFLUENCE_API_ERROR'
  | 'INVALID_RESPONSE'
  | 'NETWORK_ERROR';

export interface ConfluencePageError {
  code: ConfluenceErrorCode;
  message: string;
  httpStatus?: number;
  retryable: boolean;
}

export type CurrentPageResult =
  | {
      ok: true;
      page: ConfluencePageData;
      context: ConfluencePageContext;
    }
  | {
      ok: false;
      error: ConfluencePageError;
      context: ConfluencePageContext | null;
    };

export interface PlaceholderSection {
  id:
    | 'master-prd'
    | 'requirements-intelligence'
    | 'team-lenses'
    | 'generated-documents'
    | 'dependencies';
  title: string;
  subtitle: string;
  status: 'scaffolded' | 'active';
  plannedCapability: string;
}

export interface WorkspaceOverview {
  health: AppHealthStatus;
  context: ConfluencePageContext | null;
  sections: PlaceholderSection[];
}

export type AIProviderId = 'gemini' | 'mock';

export type RequirementCategory =
  | 'functional'
  | 'non_functional'
  | 'business_rule'
  | 'technical_constraint'
  | 'data_requirement'
  | 'integration';

export type EvidenceClassification = 'explicit' | 'inferred';

export type RequirementPriority =
  | 'critical'
  | 'high'
  | 'medium'
  | 'low'
  | 'unspecified';

export type RequirementConfidence = 'high' | 'medium' | 'low';

export interface RequirementSourceEvidence {
  quote: string;
  section?: string;
}

export interface ExtractedRequirement {
  id: string;
  type: RequirementCategory;
  title: string;
  description: string;
  sourceEvidence: RequirementSourceEvidence;
  evidenceClassification: EvidenceClassification;
  priority: RequirementPriority;
  confidence: RequirementConfidence;
}

export interface ExtractedPrdSource {
  pageId: string;
  pageTitle: string;
  spaceId: string;
  pageVersion: number;
}

export interface ExtractedPrdDocument {
  schemaVersion: '1.0';
  source: ExtractedPrdSource;
  executiveSummary: string;
  problemStatement: string;
  objectives: string[];
  personas: string[];
  requirements: ExtractedRequirement[];
  constraints: string[];
  assumptions: string[];
  successMetrics: string[];
  acceptanceCriteria: string[];
  integrations: string[];
  outOfScope: string[];
}

export interface ExtractionUsageMetadata {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  thoughtsTokens?: number;
}

export interface StoredPrdAnalysis {
  pageId: string;
  pageTitle: string;
  spaceId: string;
  pageVersion: number;
  schemaVersion: '1.0';
  extraction: ExtractedPrdDocument;
  provider: AIProviderId;
  model: string;
  analyzedAt: string;
  isMock: boolean;
  usage?: ExtractionUsageMetadata;
  chunkCount?: number;
}

export type ExtractionErrorCode =
  | 'MISSING_PAGE_CONTEXT'
  | 'UNSUPPORTED_CONTENT_TYPE'
  | 'CONFLUENCE_FETCH_FAILED'
  | 'EMPTY_PRD'
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'INVALID_MODEL'
  | 'RATE_LIMIT_EXCEEDED'
  | 'AI_TIMEOUT'
  | 'AI_UNAVAILABLE'
  | 'MALFORMED_AI_RESPONSE'
  | 'SCHEMA_VALIDATION_FAILED'
  | 'EMPTY_AI_RESPONSE'
  | 'OVERSIZED_PRD'
  | 'STORAGE_ERROR'
  | 'VERSION_CONFLICT'
  | 'UNKNOWN_ERROR';

export interface ExtractionError {
  code: ExtractionErrorCode;
  message: string;
  retryable: boolean;
  httpStatus?: number;
}

export type AnalysisJobStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface AnalysisJobRecord {
  jobRunId: string;
  pageId: string;
  pageVersion: number;
  status: AnalysisJobStatus;
  startedAt: string;
  updatedAt: string;
  error?: ExtractionError;
}

export type SavedAnalysisResult =
  | {
      ok: true;
      analysis: StoredPrdAnalysis | null;
      activeJob?: AnalysisJobRecord | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: ExtractionError;
      context: ConfluencePageContext | null;
    };

export interface AnalysePrdRequest extends PrdTargetRequest {
  forceReanalyse?: boolean;
  expectedPageVersion?: number;
}

export type AnalysePrdResult =
  | {
      ok: true;
      status: 'completed';
      analysis: StoredPrdAnalysis;
      reusedCached: boolean;
      page: ConfluencePageData;
      context: ConfluencePageContext;
    }
  | {
      ok: true;
      status: 'pending';
      job: AnalysisJobRecord;
      savedAnalysis: StoredPrdAnalysis | null;
      page: ConfluencePageData;
      context: ConfluencePageContext;
    }
  | {
      ok: false;
      error: ExtractionError;
      savedAnalysis: StoredPrdAnalysis | null;
      page: ConfluencePageData | null;
      context: ConfluencePageContext | null;
    };

export type AnalysisStatusResult =
  | {
      ok: true;
      job: AnalysisJobRecord | null;
      savedAnalysis: StoredPrdAnalysis | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: ExtractionError;
      savedAnalysis: StoredPrdAnalysis | null;
      context: ConfluencePageContext | null;
    };

export type TeamLensId = 'engineering' | 'design' | 'qa';

export type WorkflowFreshnessStatus =
  | 'up_to_date'
  | 'stale'
  | 'not_started'
  | 'empty_source';

export interface PrdWorkflowLensStatusSummary {
  exists: boolean;
  status:
    | 'not_started'
    | 'running'
    | 'draft'
    | 'in_review'
    | 'approved'
    | 'stale'
    | 'failed';
  reviewStatus?: EngineeringReviewStatus;
  specificationId?: string;
  specificationVersion?: number;
  pageVersion?: number;
  lastUpdatedAt?: string;
}

export interface PrdWorkflowPublicationSummary {
  status: ConfluencePublicationStatus;
  eligible: boolean;
  publishedPageId?: string;
  publishedPageTitle?: string;
  publishedPageUrl?: string;
  publishedPageVersion?: number;
  lastPublishedAt?: string;
}

export interface PrdWorkflowStatusSummary {
  page: {
    id: string;
    title: string;
    status: string;
    webUrl?: string;
    space: ConfluenceSpaceInfo;
    version: ConfluencePageVersion;
    isEmpty: boolean;
    retrievedAt: string;
  };
  freshness: {
    extraction: WorkflowFreshnessStatus;
    intelligence: WorkflowFreshnessStatus;
    engineeringSpec: WorkflowFreshnessStatus;
    designSpec?: WorkflowFreshnessStatus;
    qaSpec?: WorkflowFreshnessStatus;
    publication: ConfluencePublicationStatus;
    designPublication?: ConfluencePublicationStatus;
    qaPublication?: ConfluencePublicationStatus;
    hasStaleArtifacts: boolean;
  };
  extraction: {
    exists: boolean;
    status: 'not_started' | 'running' | 'completed' | 'stale' | 'failed';
    requirementCount: number;
    pageVersion?: number;
    analyzedAt?: string;
  };
  intelligence: {
    exists: boolean;
    status: 'not_started' | 'running' | 'completed' | 'stale' | 'failed';
    totalFindings: number;
    openFindings: number;
    criticalHighOpenFindings: number;
    pageVersion?: number;
    generatedAt?: string;
  };
  engineeringSpec: PrdWorkflowLensStatusSummary;
  designSpec?: PrdWorkflowLensStatusSummary;
  qaSpec?: PrdWorkflowLensStatusSummary;
  publication: PrdWorkflowPublicationSummary;
  designPublication?: PrdWorkflowPublicationSummary;
  qaPublication?: PrdWorkflowPublicationSummary;
  jira?: {
    connected: boolean;
    projectKey?: string;
    projectName?: string;
    deliveryPlanId?: string;
    totalWorkItems: number;
    approvedWorkItems: number;
    createdIssueCount: number;
    hasSourceChanges: boolean;
  };
  recommendedNextAction: {
    label: string;
    description: string;
    targetSection: WorkspaceSectionId;
  };
  context: ConfluencePageContext | null;
}

export type GetLauncherSummaryResult =
  | {
      ok: true;
      summary: PrdWorkflowStatusSummary;
    }
  | {
      ok: false;
      error: ConfluencePageError;
      context: ConfluencePageContext | null;
    };

export interface SelectablePrdSummary {
  pageId: string;
  title: string;
  space: ConfluenceSpaceInfo;
  versionNumber: number;
  lastModifiedAt?: string;
  webUrl?: string;
  hasSavedAnalysis: boolean;
  requirementCount?: number;
  analyzedPageVersion?: number;
  isAnalysisStale?: boolean;
  findingCount?: number;
  engineeringReviewStatus?: EngineeringReviewStatus;
  designReviewStatus?: EngineeringReviewStatus;
  qaReviewStatus?: EngineeringReviewStatus;
  publicationStatus?: ConfluencePublicationStatus;
  designPublicationStatus?: ConfluencePublicationStatus;
  qaPublicationStatus?: ConfluencePublicationStatus;
  lastActivityAt?: string;
}

export interface ListSelectablePrdsRequest {
  query?: string;
  spaceId?: string;
  limit?: number;
}

export type ListSelectablePrdsResult =
  | {
      ok: true;
      recentPrds: SelectablePrdSummary[];
      accessiblePages: SelectablePrdSummary[];
      spaces: ConfluenceSpaceInfo[];
      resolvedDirectPage?: SelectablePrdSummary | null;
      directLookupError?: ConfluencePageError | null;
    }
  | {
      ok: false;
      error: ConfluencePageError;
    };

export interface GetLensOriginalSpecificationRequest extends PrdTargetRequest {
  lens: TeamLensId;
  specificationId: string;
}

export type GetLensOriginalSpecificationResult =
  | {
      ok: true;
      originalSpecification:
        | EngineeringSpecificationDocument
        | DesignSpecificationDocument
        | QaSpecificationDocument
        | null;
      context?: ConfluencePageContext;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context?: ConfluencePageContext;
    };

export type WorkspaceBundleResult =
  | {
      ok: true;
      page: ConfluencePageData;
      context?: ConfluencePageContext;
      extraction: SavedAnalysisResult;
      intelligence: SavedIntelligenceResult;
      engineeringSpec: SavedEngineeringSpecResult;
      designSpec: SavedDesignSpecResult;
      qaSpec: SavedQaSpecResult;
      engPublication: GetEngineeringPublicationStatusResult;
      designPublication: GetEngineeringPublicationStatusResult;
      qaPublication: GetEngineeringPublicationStatusResult;
      jira: {
        connection: GetJiraConnectionStatusResult;
        deliveryPlan: GetSavedDeliveryPlanResult;
        traceability: GetJiraTraceabilityResult;
        changeImpact: GetJiraChangeImpactResult;
        projectCreation: GetJiraProjectCreationStateResult;
      };
    }
  | {
      ok: false;
      error: ConfluencePageError;
      context?: ConfluencePageContext;
    };

export type PrdLensesResolverDefs = {
  getWorkspaceBundle: (payload?: PrdTargetRequest) => WorkspaceBundleResult;
  getLensOriginalSpecification: (
    payload: GetLensOriginalSpecificationRequest,
  ) => GetLensOriginalSpecificationResult;
  healthCheck: () => AppHealthStatus;
  getWorkspaceOverview: () => WorkspaceOverview;
  getLauncherSummary: (payload?: PrdTargetRequest) => GetLauncherSummaryResult;
  listSelectablePrds: (
    payload?: ListSelectablePrdsRequest,
  ) => ListSelectablePrdsResult;
  getCurrentPage: (payload?: PrdTargetRequest) => CurrentPageResult;
  getSavedAnalysis: (payload?: PrdTargetRequest) => SavedAnalysisResult;
  analysePrd: (payload?: AnalysePrdRequest) => AnalysePrdResult;
  getAnalysisStatus: (payload?: PrdTargetRequest) => AnalysisStatusResult;
  getSavedIntelligence: (
    payload?: PrdTargetRequest,
  ) => SavedIntelligenceResult;
  analyseIntelligence: (
    payload?: AnalyseIntelligenceRequest,
  ) => AnalyseIntelligenceResult;
  getIntelligenceStatus: (
    payload?: PrdTargetRequest,
  ) => IntelligenceStatusResult;
  updateFindingStatus: (
    payload: UpdateFindingStatusRequest,
  ) => UpdateFindingStatusResult;
  getIntelligenceVersion: (
    payload: GetIntelligenceVersionRequest,
  ) => GetIntelligenceVersionResult;
  getSavedEngineeringSpec: (
    payload?: PrdTargetRequest,
  ) => SavedEngineeringSpecResult;
  generateEngineeringSpec: (
    payload?: GenerateEngineeringSpecRequest,
  ) => GenerateEngineeringSpecResult;
  getEngineeringSpecStatus: (
    payload?: PrdTargetRequest,
  ) => EngineeringSpecStatusResult;
  editEngineeringSpecItem: (
    payload: EditEngineeringSpecItemRequest,
  ) => EditEngineeringSpecItemResult;
  decideEngineeringRecommendation: (
    payload: DecideEngineeringRecommendationRequest,
  ) => DecideEngineeringRecommendationResult;
  upsertEngineeringClarification: (
    payload: UpsertEngineeringClarificationRequest,
  ) => UpsertEngineeringClarificationResult;
  updateEngineeringSpecReview: (
    payload: UpdateEngineeringSpecReviewRequest,
  ) => UpdateEngineeringSpecReviewResult;
  getEngineeringSpecVersion: (
    payload: GetEngineeringSpecVersionRequest,
  ) => GetEngineeringSpecVersionResult;
  getEngineeringPublicationStatus: (
    payload?: PrdTargetRequest,
  ) => GetEngineeringPublicationStatusResult;
  publishEngineeringSpec: (
    payload?: PublishEngineeringSpecRequest,
  ) => PublishEngineeringSpecResult;
  updatePublishedEngineeringSpec: (
    payload?: UpdatePublishedEngineeringSpecRequest,
  ) => PublishEngineeringSpecResult;
  // Phase 7: Design Lens
  getSavedDesignSpec: (payload?: PrdTargetRequest) => SavedDesignSpecResult;
  generateDesignSpec: (
    payload?: GenerateDesignSpecRequest,
  ) => GenerateDesignSpecResult;
  getDesignSpecStatus: (payload?: PrdTargetRequest) => DesignSpecStatusResult;
  editDesignSpecItem: (
    payload: EditDesignSpecItemRequest,
  ) => EditDesignSpecItemResult;
  decideDesignRecommendation: (
    payload: DecideDesignRecommendationRequest,
  ) => DecideDesignRecommendationResult;
  resolveDesignOpenQuestion: (
    payload: ResolveDesignOpenQuestionRequest,
  ) => ResolveDesignOpenQuestionResult;
  upsertDesignClarification: (
    payload: UpsertEngineeringClarificationRequest,
  ) => UpsertDesignClarificationResult;
  updateDesignSpecReview: (
    payload: UpdateEngineeringSpecReviewRequest,
  ) => UpdateDesignSpecReviewResult;
  getDesignSpecVersion: (
    payload: GetEngineeringSpecVersionRequest,
  ) => GetDesignSpecVersionResult;
  getDesignPublicationStatus: (
    payload?: PrdTargetRequest,
  ) => GetEngineeringPublicationStatusResult;
  publishDesignSpec: (
    payload?: PublishEngineeringSpecRequest,
  ) => PublishEngineeringSpecResult;
  updatePublishedDesignSpec: (
    payload?: UpdatePublishedEngineeringSpecRequest,
  ) => PublishEngineeringSpecResult;
  // Phase 7: QA Lens
  getSavedQaSpec: (payload?: PrdTargetRequest) => SavedQaSpecResult;
  generateQaSpec: (payload?: GenerateQaSpecRequest) => GenerateQaSpecResult;
  getQaSpecStatus: (payload?: PrdTargetRequest) => QaSpecStatusResult;
  editQaSpecItem: (payload: EditQaSpecItemRequest) => EditQaSpecItemResult;
  decideQaRecommendation: (
    payload: DecideQaRecommendationRequest,
  ) => DecideQaRecommendationResult;
  resolveQaOpenQuestion: (
    payload: ResolveQaOpenQuestionRequest,
  ) => ResolveQaOpenQuestionResult;
  upsertQaClarification: (
    payload: UpsertEngineeringClarificationRequest,
  ) => UpsertQaClarificationResult;
  updateQaSpecReview: (
    payload: UpdateEngineeringSpecReviewRequest,
  ) => UpdateQaSpecReviewResult;
  getQaSpecVersion: (
    payload: GetEngineeringSpecVersionRequest,
  ) => GetQaSpecVersionResult;
  getQaPublicationStatus: (
    payload?: PrdTargetRequest,
  ) => GetEngineeringPublicationStatusResult;
  publishQaSpec: (
    payload?: PublishEngineeringSpecRequest,
  ) => PublishEngineeringSpecResult;
  updatePublishedQaSpec: (
    payload?: UpdatePublishedEngineeringSpecRequest,
  ) => PublishEngineeringSpecResult;
  // Phase 8: Jira Delivery Integration (Stage 1: Connection & Project Setup)
  getJiraConnectionStatus: (
    payload?: PrdTargetRequest,
  ) => GetJiraConnectionStatusResult;
  discoverJiraProjects: (
    payload?: DiscoverJiraProjectsRequest,
  ) => DiscoverJiraProjectsResult;
  getJiraProjectMetadata: (
    payload: GetJiraProjectMetadataRequest,
  ) => GetJiraProjectMetadataResult;
  saveJiraProjectAssociation: (
    payload: SaveJiraProjectAssociationRequest,
  ) => SaveJiraProjectAssociationResult;
  disconnectJiraProject: (
    payload?: DisconnectJiraProjectRequest,
  ) => DisconnectJiraProjectResult;
  // Jira Project Creation from PRD (Deterministic Configuration)
  getJiraProjectCreationState: (
    payload?: PrdTargetRequest,
  ) => GetJiraProjectCreationStateResult;
  getJiraProjectCreationOptions: (
    payload?: PrdTargetRequest,
  ) => GetJiraProjectCreationOptionsResult;
  searchJiraProjectLeads: (
    payload: SearchJiraProjectLeadsRequest,
  ) => SearchJiraProjectLeadsResult;
  checkJiraProjectKey: (
    payload: CheckJiraProjectKeyRequest,
  ) => CheckJiraProjectKeyResult;
  saveJiraProjectDraft: (
    payload: SaveJiraProjectDraftRequest,
  ) => SaveJiraProjectDraftResult;
  validateJiraProjectCreation: (
    payload: ValidateJiraProjectCreationRequest,
  ) => ValidateJiraProjectCreationResult;
  createJiraProject: (
    payload: CreateJiraProjectRequest,
  ) => CreateJiraProjectResult;
  retryJiraProjectSetup: (
    payload?: PrdTargetRequest,
  ) => RetryJiraProjectSetupResult;
  // Phase 8: Delivery Plan Generation (Stage 2)
  getSavedDeliveryPlan: (
    payload?: PrdTargetRequest,
  ) => GetSavedDeliveryPlanResult;
  generateDeliveryPlan: (
    payload?: GenerateDeliveryPlanRequest,
  ) => GenerateDeliveryPlanResult;
  getDeliveryPlanStatus: (
    payload?: PrdTargetRequest,
  ) => DeliveryPlanStatusResult;
  getDeliveryPlanVersion: (
    payload: GetDeliveryPlanVersionRequest,
  ) => GetDeliveryPlanVersionResult;
  // Phase 8 Stage 3: Delivery Plan Review & Editing
  updateDeliveryWorkItem: (
    payload: UpdateDeliveryWorkItemRequest,
  ) => UpdateDeliveryWorkItemResult;
  bulkUpdateWorkItemReview: (
    payload: BulkUpdateWorkItemReviewRequest,
  ) => UpdateDeliveryWorkItemResult;
  // Phase 8 Stage 4: Jira Issue Creation & Mapping
  createApprovedJiraIssues: (
    payload: CreateJiraIssuesRequest,
  ) => CreateJiraIssuesResult;
  // Phase 8 Stage 5: Traceability & Status Visibility
  getJiraTraceability: (
    payload?: PrdTargetRequest,
  ) => GetJiraTraceabilityResult;
  refreshJiraIssueStatuses: (
    payload?: PrdTargetRequest,
  ) => RefreshJiraIssueStatusesResult;
  // Phase 8 Stage 6: Change Impact & Manual Synchronization
  getJiraChangeImpact: (
    payload?: PrdTargetRequest,
  ) => GetJiraChangeImpactResult;
  analyzeJiraChangeImpact: (
    payload?: PrdTargetRequest,
  ) => AnalyzeJiraChangeImpactResult;
  decideJiraImpactProposal: (
    payload: DecideJiraImpactProposalRequest,
  ) => DecideJiraImpactProposalResult;
  applyApprovedJiraUpdates: (
    payload: ApplyApprovedJiraUpdatesRequest,
  ) => ApplyApprovedJiraUpdatesResult;
  // PRD Execution Map (interactive traceability graph)
  getPrdExecutionGraph: (
    payload?: PrdTargetRequest,
  ) => GetPrdExecutionGraphResult;
  // Application Settings & AI Usage Dashboard
  getAiSettings: () => GetAiSettingsResult;
  saveAiSettings: (payload: SaveAiSettingsRequest) => SaveAiSettingsResult;
  getAiUsageDashboard: () => GetAiUsageDashboardResult;
};

// ============================================================================
// Phase 4: Requirements Intelligence Types
// ============================================================================

export type IntelligenceSchemaVersion = '1.0';

export type FindingCategory =
  | 'missing_requirement'
  | 'ambiguity'
  | 'conflict'
  | 'incomplete_acceptance_criteria'
  | 'unanswered_question'
  | 'risk';

export type FindingSeverity = 'critical' | 'high' | 'medium' | 'low';

export type FindingConfidence = 'high' | 'medium' | 'low';

export type FindingStatus = 'open' | 'accepted' | 'dismissed' | 'resolved';

export type FindingEvidenceVerification =
  | 'verified'
  | 'partial'
  | 'unverified';

export interface FindingSourceEvidence {
  quote: string;
  section?: string;
  requirementId?: string;
}

export interface PreviousFindingDecision {
  analysisId: string;
  pageVersion: number;
  extractionId: string;
  status: FindingStatus;
  dismissalReason?: string;
  resolutionNote?: string;
  updatedAt?: string;
}

export interface IntelligenceFinding {
  id: string;
  category: FindingCategory;
  title: string;
  description: string;
  whyItMatters: string;
  possibleInterpretations?: string[];
  severity: FindingSeverity;
  confidence: FindingConfidence;
  status: FindingStatus;
  relatedRequirementIds: string[];
  sourceEvidence: FindingSourceEvidence[];
  impact: string;
  recommendation: string;
  clarificationQuestion: string;
  evidenceVerification?: FindingEvidenceVerification;
  validationNotes?: string[];
  statusUpdatedAt?: string;
  dismissalReason?: string;
  resolutionNote?: string;
  previousDecision?: PreviousFindingDecision;
}

export interface IntelligenceSource {
  pageId: string;
  pageVersion: number;
  extractionId: string;
}

export interface IntelligenceAnalysisSummary {
  overview: string;
  totalFindings: number;
  criticalFindings: number;
  highFindings: number;
  mediumFindings: number;
  lowFindings: number;
}

export interface IntelligenceCategorySummary {
  missing_requirements: number;
  ambiguities: number;
  conflicts: number;
  incomplete_acceptance_criteria: number;
  unanswered_questions: number;
  risks: number;
}

export interface IntelligenceValidationSummary {
  rawFindingsCount: number;
  deduplicatedCount: number;
  droppedUnsupportedCount: number;
  removedUnknownRequirementIdsCount: number;
  removedUnsupportedQuotesCount: number;
  severityAdjustmentsCount: number;
}

export interface RequirementsIntelligenceDocument {
  schemaVersion: IntelligenceSchemaVersion;
  source: IntelligenceSource;
  analysisSummary: IntelligenceAnalysisSummary;
  findings: IntelligenceFinding[];
  categorySummary: IntelligenceCategorySummary;
  generatedAt: string;
  provider: AIProviderId;
  model: string;
}

export interface StoredRequirementsIntelligence
  extends RequirementsIntelligenceDocument {
  analysisId: string;
  pageTitle: string;
  spaceId: string;
  isMock: boolean;
  usage?: ExtractionUsageMetadata;
  batchCount?: number;
  previousAnalysisId?: string;
  validationSummary?: IntelligenceValidationSummary;
}

export interface IntelligenceHistoryEntry {
  analysisId: string;
  pageId: string;
  pageVersion: number;
  extractionId: string;
  schemaVersion: IntelligenceSchemaVersion;
  generatedAt: string;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  totalFindings: number;
  criticalFindings: number;
  highFindings: number;
  openCount: number;
  acceptedCount: number;
  dismissedCount: number;
  resolvedCount: number;
}

export type IntelligenceErrorCode =
  | ExtractionErrorCode
  | 'EXTRACTION_REQUIRED'
  | 'STALE_EXTRACTION'
  | 'ANALYSIS_NOT_FOUND'
  | 'FINDING_NOT_FOUND'
  | 'INVALID_INPUT';

export interface IntelligenceError {
  code: IntelligenceErrorCode;
  message: string;
  retryable: boolean;
  httpStatus?: number;
}

export interface IntelligenceJobRecord {
  jobRunId: string;
  pageId: string;
  pageVersion: number;
  extractionId: string;
  status: AnalysisJobStatus;
  startedAt: string;
  updatedAt: string;
  error?: IntelligenceError;
}

export type SavedIntelligenceResult =
  | {
      ok: true;
      intelligence: StoredRequirementsIntelligence | null;
      history: IntelligenceHistoryEntry[];
      currentExtractionId: string | null;
      extractionPageVersion: number | null;
      activeJob?: IntelligenceJobRecord | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: IntelligenceError;
      context: ConfluencePageContext | null;
    };

export interface AnalyseIntelligenceRequest extends PrdTargetRequest {
  forceReanalyse?: boolean;
  expectedPageVersion?: number;
  expectedExtractionId?: string;
}

export type AnalyseIntelligenceResult =
  | {
      ok: true;
      status: 'completed';
      intelligence: StoredRequirementsIntelligence;
      history: IntelligenceHistoryEntry[];
      reusedCached: boolean;
      page: ConfluencePageData;
      context: ConfluencePageContext;
    }
  | {
      ok: true;
      status: 'pending';
      job: IntelligenceJobRecord;
      savedIntelligence: StoredRequirementsIntelligence | null;
      history: IntelligenceHistoryEntry[];
      page: ConfluencePageData;
      context: ConfluencePageContext;
    }
  | {
      ok: false;
      error: IntelligenceError;
      savedIntelligence: StoredRequirementsIntelligence | null;
      history: IntelligenceHistoryEntry[];
      page: ConfluencePageData | null;
      context: ConfluencePageContext | null;
    };

export type IntelligenceStatusResult =
  | {
      ok: true;
      job: IntelligenceJobRecord | null;
      savedIntelligence: StoredRequirementsIntelligence | null;
      history: IntelligenceHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: IntelligenceError;
      savedIntelligence: StoredRequirementsIntelligence | null;
      history: IntelligenceHistoryEntry[];
      context: ConfluencePageContext | null;
    };

export interface UpdateFindingStatusRequest extends PrdTargetRequest {
  analysisId: string;
  findingId: string;
  status: FindingStatus;
  note?: string;
}

export type UpdateFindingStatusResult =
  | {
      ok: true;
      intelligence: StoredRequirementsIntelligence;
      history: IntelligenceHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: IntelligenceError;
      context: ConfluencePageContext | null;
    };

export interface GetIntelligenceVersionRequest extends PrdTargetRequest {
  analysisId: string;
}

export type GetIntelligenceVersionResult =
  | {
      ok: true;
      intelligence: StoredRequirementsIntelligence | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: IntelligenceError;
      context: ConfluencePageContext | null;
    };

// ============================================================================
// Phase 5: Engineering Lens Specification Types
// ============================================================================

export type EngineeringSpecSchemaVersion = '1.0';

export type EngineeringEvidenceClassification =
  | 'confirmed_requirement'
  | 'derived_requirement'
  | 'recommended_approach'
  | 'assumption'
  | 'unresolved_question';

export type EngineeringCoverageStatus =
  | 'fully_addressed'
  | 'partially_addressed'
  | 'requires_clarification'
  | 'not_applicable';

export type EngineeringReviewStatus = 'draft' | 'in_review' | 'approved';

export type RecommendationDecisionStatus = 'pending' | 'accepted' | 'rejected';

export type ClarificationApprovalStatus =
  | 'pending_approval'
  | 'approved'
  | 'rejected';

export type EngineeringSpecSectionKey =
  | 'engineeringObjectives'
  | 'functionalRequirements'
  | 'nonFunctionalRequirements'
  | 'systemComponents'
  | 'architectureConsiderations'
  | 'apiRequirements'
  | 'dataRequirements'
  | 'businessLogic'
  | 'securityRequirements'
  | 'performanceRequirements'
  | 'errorHandling'
  | 'integrationRequirements'
  | 'technicalConstraints'
  | 'dependencies'
  | 'engineeringAssumptions'
  | 'engineeringRisks'
  | 'openQuestions'
  | 'engineeringAcceptanceCriteria'
  | 'implementationConsiderations';

export interface EngineeringSourceEvidence {
  quote: string;
  section?: string;
  requirementId?: string;
}

export interface EngineeringSpecItemBase {
  id: string;
  title: string;
  description: string;
  evidenceClassification: EngineeringEvidenceClassification;
  relatedRequirementIds: string[];
  relatedFindingIds: string[];
  sourceEvidence: EngineeringSourceEvidence[];
  rationale?: string;
  clarificationIds?: string[];
  validationNotes?: string[];
}

export interface EngineeringObjectiveItem extends EngineeringSpecItemBase {}

export interface EngineeringFunctionalRequirementItem
  extends EngineeringSpecItemBase {
  originalRequirementId?: string;
  expectedBehaviour: string;
  implementationNotes?: string;
}

export type NonFunctionalCategory =
  | 'performance'
  | 'availability'
  | 'scalability'
  | 'security'
  | 'reliability'
  | 'accessibility'
  | 'maintainability'
  | 'observability'
  | 'other';

export interface EngineeringNonFunctionalRequirementItem
  extends EngineeringSpecItemBase {
  category: NonFunctionalCategory;
  targetMetric?: string;
  missingTargetQuestion?: string;
}

export interface EngineeringSystemComponentItem
  extends EngineeringSpecItemBase {
  name: string;
  responsibility: string;
  componentStatus: 'existing' | 'proposed';
}

export type ArchitectureArea =
  | 'application_structure'
  | 'backend_frontend_responsibilities'
  | 'data_flow'
  | 'service_boundaries'
  | 'event_flows'
  | 'integration_boundaries'
  | 'error_propagation'
  | 'state_management'
  | 'other';

export interface EngineeringArchitectureConsiderationItem
  extends EngineeringSpecItemBase {
  area: ArchitectureArea;
  confirmedConstraint?: string;
  recommendedApproach?: string;
}

export interface EngineeringApiRequirementItem
  extends EngineeringSpecItemBase {
  operation: string;
  purpose: string;
  resourceOrEntity: string;
  inputConsiderations: string;
  outputConsiderations: string;
  authRequirements: string;
  errorScenarios: string[];
  contractStatus: 'confirmed_in_prd' | 'requires_api_design';
}

export interface EngineeringDataRequirementItem
  extends EngineeringSpecItemBase {
  entityName: string;
  importantAttributes: string[];
  relationships: string[];
  dataOwnership: string;
  validationRequirements: string[];
  lifecycleConsiderations: string;
  retentionAndDeletion: string;
  sensitiveDataConsiderations: string;
  modellingStatus: 'source_supported' | 'proposed_modelling';
}

export interface EngineeringBusinessLogicItem extends EngineeringSpecItemBase {
  triggerOrCondition?: string;
  expectedOutcome: string;
}

export type SecurityDomain =
  | 'authentication'
  | 'authorisation'
  | 'roles_permissions'
  | 'data_protection'
  | 'sensitive_information'
  | 'auditability'
  | 'external_integrations'
  | 'other';

export interface EngineeringSecurityRequirementItem
  extends EngineeringSpecItemBase {
  domain: SecurityDomain;
  unresolvedDecision?: string;
}

export type PerformanceMetricType =
  | 'response_time'
  | 'throughput'
  | 'concurrent_users'
  | 'processing_limits'
  | 'background_processing'
  | 'other';

export interface EngineeringPerformanceRequirementItem
  extends EngineeringSpecItemBase {
  metricType: PerformanceMetricType;
  confirmedTarget?: string;
  missingTargetNote?: string;
}

export type ErrorScenarioType =
  | 'invalid_user_input'
  | 'failed_operation'
  | 'external_service_failure'
  | 'permission_failure'
  | 'timeout'
  | 'data_validation_failure'
  | 'recovery_retry'
  | 'other';

export interface EngineeringErrorHandlingItem
  extends EngineeringSpecItemBase {
  scenarioType: ErrorScenarioType;
  expectedBehaviour: string;
  recoveryStrategy?: string;
}

export interface EngineeringIntegrationRequirementItem
  extends EngineeringSpecItemBase {
  systemName: string;
  purpose: string;
  informationExchanged: string;
  communicationDirection: 'inbound' | 'outbound' | 'bidirectional' | 'unspecified';
  knownConstraints: string[];
  unresolvedQuestions: string[];
}

export type TechnicalConstraintCategory =
  | 'technology_stack'
  | 'platform'
  | 'browser_device'
  | 'api_restriction'
  | 'compatibility'
  | 'hosting'
  | 'other';

export interface EngineeringTechnicalConstraintItem
  extends EngineeringSpecItemBase {
  constraintCategory: TechnicalConstraintCategory;
}

export interface EngineeringDependencyItem extends EngineeringSpecItemBase {
  dependencyType: 'explicit' | 'derived' | 'recommended' | 'unresolved';
  target: string;
}

export interface EngineeringAssumptionItem extends EngineeringSpecItemBase {}

export interface EngineeringRiskItem extends EngineeringSpecItemBase {
  technicalConsequence: string;
  severity: FindingSeverity;
  suggestedMitigation: string;
}

export interface EngineeringOpenQuestionItem extends EngineeringSpecItemBase {
  question: string;
  whyItMatters: string;
  priority: FindingSeverity;
  blocksImplementation: boolean;
}

export interface EngineeringAcceptanceCriterionItem
  extends EngineeringSpecItemBase {
  approvalStatus: 'grounded_in_source' | 'candidate_requires_approval';
  gapIdentified?: string;
}

export type ImplementationConsiderationType =
  | 'implementation_sequence'
  | 'technical_complexity'
  | 'technical_investigation'
  | 'edge_case'
  | 'testing'
  | 'other';

export interface EngineeringImplementationConsiderationItem
  extends EngineeringSpecItemBase {
  considerationType: ImplementationConsiderationType;
}

export interface EngineeringRequirementTraceabilityEntry {
  originalRequirementId: string;
  originalRequirementTitle: string;
  originalRequirementCategory: RequirementCategory;
  engineeringItemIds: string[];
  relatedFindingIds: string[];
  evidenceClassifications: EngineeringEvidenceClassification[];
  coverageStatus: EngineeringCoverageStatus;
  coverageNotes?: string;
}

export interface EngineeringTraceabilitySummary {
  totalRequirements: number;
  fullyAddressed: number;
  partiallyAddressed: number;
  requiresClarification: number;
  notApplicable: number;
  unmappedRequirements: number;
}

export interface EngineeringOverviewDetails {
  featureOverview: string;
  productBehaviourToImplement: string[];
  majorEngineeringConsiderations: string[];
  knownTechnicalUnknowns: string[];
}

export interface EngineeringSpecificationSource {
  pageId: string;
  pageTitle: string;
  pageVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
}

export interface EngineeringSpecificationMetadata {
  team: 'engineering';
  provider: AIProviderId;
  model: string;
  generatedAt: string;
  generationStatus: 'draft';
}

export interface EngineeringSpecificationDocument {
  schemaVersion: EngineeringSpecSchemaVersion;
  specificationId: string;
  source: EngineeringSpecificationSource;
  metadata: EngineeringSpecificationMetadata;
  executiveSummary: string;
  engineeringOverview: EngineeringOverviewDetails;
  engineeringObjectives: EngineeringObjectiveItem[];
  functionalRequirements: EngineeringFunctionalRequirementItem[];
  nonFunctionalRequirements: EngineeringNonFunctionalRequirementItem[];
  systemComponents: EngineeringSystemComponentItem[];
  architectureConsiderations: EngineeringArchitectureConsiderationItem[];
  apiRequirements: EngineeringApiRequirementItem[];
  dataRequirements: EngineeringDataRequirementItem[];
  businessLogic: EngineeringBusinessLogicItem[];
  securityRequirements: EngineeringSecurityRequirementItem[];
  performanceRequirements: EngineeringPerformanceRequirementItem[];
  errorHandling: EngineeringErrorHandlingItem[];
  integrationRequirements: EngineeringIntegrationRequirementItem[];
  technicalConstraints: EngineeringTechnicalConstraintItem[];
  dependencies: EngineeringDependencyItem[];
  engineeringAssumptions: EngineeringAssumptionItem[];
  engineeringRisks: EngineeringRiskItem[];
  openQuestions: EngineeringOpenQuestionItem[];
  engineeringAcceptanceCriteria: EngineeringAcceptanceCriterionItem[];
  implementationConsiderations: EngineeringImplementationConsiderationItem[];
  requirementTraceability: EngineeringRequirementTraceabilityEntry[];
  traceabilitySummary: EngineeringTraceabilitySummary;
}

export interface EngineeringItemEdit {
  itemId: string;
  sectionKey: EngineeringSpecSectionKey | 'executiveSummary';
  originalTitle: string;
  originalDescription: string;
  originalRationale?: string;
  editedTitle: string;
  editedDescription: string;
  editedRationale?: string;
  updatedAt: string;
  updatedByAccountId?: string;
}

export interface EngineeringRecommendationDecision {
  itemId: string;
  sectionKey: EngineeringSpecSectionKey;
  status: RecommendationDecisionStatus;
  note?: string;
  decidedAt: string;
  decidedByAccountId?: string;
}

export interface EngineeringClarification {
  id: string;
  title: string;
  question: string;
  answer: string;
  approvalStatus: ClarificationApprovalStatus;
  relatedRequirementIds: string[];
  relatedFindingIds: string[];
  createdAt: string;
  updatedAt: string;
  authorAccountId?: string;
  approvedAt?: string;
  approvedByAccountId?: string;
  carriedOverFromSpecId?: string;
}

export interface EngineeringReviewMetadata {
  status: EngineeringReviewStatus;
  lastModifiedAt: string;
  lastModifiedByAccountId?: string;
  approvedAt?: string;
  approvedByAccountId?: string;
  reviewNotes?: string;
}

export interface EngineeringSpecValidationSummary {
  removedUnknownRequirementIdsCount: number;
  removedUnknownFindingIdsCount: number;
  removedUnsupportedQuotesCount: number;
  classificationAdjustmentsCount: number;
  synthesizedHighSeverityItemsCount: number;
  missingTraceabilityCount: number;
  unmappedRequirementIds: string[];
}

export interface StoredEngineeringSpecification {
  specificationId: string;
  pageId: string;
  pageTitle: string;
  spaceId: string;
  pageVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
  schemaVersion: EngineeringSpecSchemaVersion;
  originalSpecification: EngineeringSpecificationDocument;
  originalSpecificationOffloaded?: boolean;
  editedSpecification: EngineeringSpecificationDocument;
  itemEdits: EngineeringItemEdit[];
  recommendationDecisions: EngineeringRecommendationDecision[];
  clarifications: EngineeringClarification[];
  review: EngineeringReviewMetadata;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  generatedAt: string;
  lastUpdatedAt: string;
  usage?: ExtractionUsageMetadata;
  batchCount?: number;
  previousSpecificationId?: string;
  acknowledgedUnresolvedRisks: boolean;
  validationSummary?: EngineeringSpecValidationSummary;
}

export interface EngineeringSpecHistoryEntry {
  specificationId: string;
  pageId: string;
  pageVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
  schemaVersion: EngineeringSpecSchemaVersion;
  reviewStatus: EngineeringReviewStatus;
  generatedAt: string;
  lastUpdatedAt: string;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  editCount: number;
  acceptedRecommendationsCount: number;
  rejectedRecommendationsCount: number;
  clarificationsCount: number;
  openQuestionsCount: number;
}

export type EngineeringSpecErrorCode =
  | ExtractionErrorCode
  | 'EXTRACTION_REQUIRED'
  | 'STALE_EXTRACTION'
  | 'INTELLIGENCE_REQUIRED'
  | 'STALE_INTELLIGENCE'
  | 'HIGH_SEVERITY_ACKNOWLEDGEMENT_REQUIRED'
  | 'SPECIFICATION_NOT_FOUND'
  | 'ITEM_NOT_FOUND'
  | 'INVALID_INPUT';

export interface EngineeringSpecError {
  code: EngineeringSpecErrorCode;
  message: string;
  retryable: boolean;
  httpStatus?: number;
}

export interface EngineeringSpecJobRecord {
  jobRunId: string;
  pageId: string;
  pageVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
  status: AnalysisJobStatus;
  startedAt: string;
  updatedAt: string;
  error?: EngineeringSpecError;
}

export type SavedEngineeringSpecResult =
  | {
      ok: true;
      specification: StoredEngineeringSpecification | null;
      history: EngineeringSpecHistoryEntry[];
      currentExtractionId: string | null;
      extractionPageVersion: number | null;
      currentIntelligenceAnalysisId: string | null;
      intelligencePageVersion: number | null;
      intelligenceExtractionId: string | null;
      unresolvedHighSeverityCount: number;
      activeJob?: EngineeringSpecJobRecord | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export interface GenerateEngineeringSpecRequest extends PrdTargetRequest {
  forceRegenerate?: boolean;
  expectedPageVersion?: number;
  expectedExtractionId?: string;
  expectedIntelligenceAnalysisId?: string;
  acknowledgeUnresolvedRisks?: boolean;
}

export type GenerateEngineeringSpecResult =
  | {
      ok: true;
      status: 'completed';
      specification: StoredEngineeringSpecification;
      history: EngineeringSpecHistoryEntry[];
      reusedCached: boolean;
      page: ConfluencePageData;
      context: ConfluencePageContext;
    }
  | {
      ok: true;
      status: 'pending';
      job: EngineeringSpecJobRecord;
      savedSpecification: StoredEngineeringSpecification | null;
      history: EngineeringSpecHistoryEntry[];
      page: ConfluencePageData;
      context: ConfluencePageContext;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      savedSpecification: StoredEngineeringSpecification | null;
      history: EngineeringSpecHistoryEntry[];
      page: ConfluencePageData | null;
      context: ConfluencePageContext | null;
    };

export type EngineeringSpecStatusResult =
  | {
      ok: true;
      job: EngineeringSpecJobRecord | null;
      savedSpecification: StoredEngineeringSpecification | null;
      history: EngineeringSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      savedSpecification: StoredEngineeringSpecification | null;
      history: EngineeringSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    };

export interface EditEngineeringSpecItemRequest extends PrdTargetRequest {
  specificationId: string;
  sectionKey: EngineeringSpecSectionKey | 'executiveSummary';
  itemId: string;
  title: string;
  description: string;
  rationale?: string;
  resetToOriginal?: boolean;
}

export type EditEngineeringSpecItemResult =
  | {
      ok: true;
      specification: StoredEngineeringSpecification;
      history: EngineeringSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export interface DecideEngineeringRecommendationRequest extends PrdTargetRequest {
  specificationId: string;
  sectionKey: EngineeringSpecSectionKey;
  itemId: string;
  status: RecommendationDecisionStatus;
  note?: string;
}

export type DecideEngineeringRecommendationResult =
  | {
      ok: true;
      specification: StoredEngineeringSpecification;
      history: EngineeringSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export interface UpsertEngineeringClarificationRequest extends PrdTargetRequest {
  specificationId: string;
  clarificationId?: string;
  title: string;
  question: string;
  answer: string;
  approvalStatus: ClarificationApprovalStatus;
  relatedRequirementIds: string[];
  relatedFindingIds: string[];
}

export type UpsertEngineeringClarificationResult =
  | {
      ok: true;
      specification: StoredEngineeringSpecification;
      history: EngineeringSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export interface UpdateEngineeringSpecReviewRequest extends PrdTargetRequest {
  specificationId: string;
  status: EngineeringReviewStatus;
  reviewNotes?: string;
}

export type UpdateEngineeringSpecReviewResult =
  | {
      ok: true;
      specification: StoredEngineeringSpecification;
      history: EngineeringSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export interface GetEngineeringSpecVersionRequest extends PrdTargetRequest {
  specificationId: string;
}

export type GetEngineeringSpecVersionResult =
  | {
      ok: true;
      specification: StoredEngineeringSpecification | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

// ============================================================================
// Phase 6: Confluence Publishing Types
// ============================================================================

export type ConfluencePublicationStatus =
  | 'not_published'
  | 'publishing'
  | 'published'
  | 'update_available'
  | 'failed';

export type ConfluencePublicationErrorCode =
  | 'MISSING_PAGE_CONTEXT'
  | 'INVALID_PAGE_ID'
  | 'PAGE_ARCHIVED'
  | 'UNSUPPORTED_CONTENT_TYPE'
  | 'PAGE_NOT_FOUND'
  | 'PERMISSION_DENIED'
  | 'CONFLUENCE_API_ERROR'
  | 'INVALID_RESPONSE'
  | 'NETWORK_ERROR'
  | 'STORAGE_ERROR'
  | 'INVALID_INPUT'
  | 'SPECIFICATION_NOT_FOUND'
  | 'SPEC_NOT_APPROVED'
  | 'SOURCE_PAGE_MISMATCH'
  | 'STALE_SPECIFICATION'
  | 'STALE_EXTRACTION'
  | 'STALE_INTELLIGENCE'
  | 'INVALID_SPECIFICATION_DATA'
  | 'INVALID_CONTENT'
  | 'PUBLICATION_NOT_FOUND'
  | 'PUBLICATION_ALREADY_EXISTS'
  | 'TITLE_CONFLICT'
  | 'PUBLISH_IN_PROGRESS'
  | 'CONFLUENCE_VERSION_CONFLICT'
  | 'VERSION_CONFLICT'
  | 'UNAUTHORIZED_TARGET_PAGE'
  | 'METADATA_PERSISTENCE_FAILED';

export interface ConfluencePublicationError {
  code: ConfluencePublicationErrorCode;
  message: string;
  retryable: boolean;
  httpStatus?: number;
  latestPublishedPageVersion?: number;
}

export interface ConfluencePublicationHistoryEntry {
  publicationId: string;
  action: 'created' | 'updated' | 'recovered';
  specificationId: string;
  specificationVersion: number;
  sourcePageId: string;
  sourcePageTitle: string;
  sourcePageVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
  originalSpecificationGeneratedAt: string;
  approvedSpecificationUpdatedAt: string;
  approvedAt?: string;
  approvedByAccountId?: string;
  publishedPageId: string;
  publishedPageTitle: string;
  publishedPageUrl?: string;
  publishedPageVersion: number;
  publishedAt: string;
  publishedByAccountId?: string;
}

export interface ConfluencePublicationRecord {
  publicationId: string;
  lens: TeamLensId;
  sourcePageId: string;
  sourcePageTitle: string;
  sourcePageVersion: number;
  sourceSpaceId: string;
  specificationId: string;
  specificationVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
  originalSpecificationGeneratedAt: string;
  approvedSpecificationUpdatedAt: string;
  approvedAt?: string;
  approvedByAccountId?: string;
  publishedPageId?: string;
  publishedPageTitle: string;
  publishedPageUrl?: string;
  publishedPageVersion?: number;
  publicationStatus: ConfluencePublicationStatus;
  publishedAt?: string;
  lastUpdatedAt: string;
  lastPublishedByAccountId?: string;
  lastError?: ConfluencePublicationError;
  publicationHistory: ConfluencePublicationHistoryEntry[];
}

export interface PublishingEligibilityReason {
  code: ConfluencePublicationErrorCode;
  message: string;
}

export interface PublishingEligibilityResult {
  eligible: boolean;
  reasons: PublishingEligibilityReason[];
  canCreateNew: boolean;
  canUpdateExisting: boolean;
  hasUpdateAvailable: boolean;
  proposedChildTitle: string;
  targetSpecificationVersion: number;
  currentSpecApproved: boolean;
  isSpecStale: boolean;
  sourcePageVersion: number;
  specificationId?: string;
}

export interface PublishEngineeringSpecRequest extends PrdTargetRequest {
  expectedPageVersion?: number;
  expectedSpecificationId?: string;
  expectedSpecificationUpdatedAt?: string;
}

export interface UpdatePublishedEngineeringSpecRequest extends PrdTargetRequest {
  expectedPageVersion?: number;
  expectedSpecificationId?: string;
  expectedSpecificationUpdatedAt?: string;
  expectedPublishedPageVersion?: number;
  targetPublishedPageId?: string;
}

export type GetEngineeringPublicationStatusResult =
  | {
      ok: true;
      publication: ConfluencePublicationRecord | null;
      effectiveStatus: ConfluencePublicationStatus;
      eligibility: PublishingEligibilityResult;
      recoveredFromConfluence?: boolean;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: ConfluencePublicationError;
      publication: ConfluencePublicationRecord | null;
      context: ConfluencePageContext | null;
    };

export type PublishEngineeringSpecResult =
  | {
      ok: true;
      action: 'created' | 'updated' | 'recovered';
      publication: ConfluencePublicationRecord;
      effectiveStatus: ConfluencePublicationStatus;
      eligibility: PublishingEligibilityResult;
      page: ConfluencePageData;
      context: ConfluencePageContext;
    }
  | {
      ok: false;
      error: ConfluencePublicationError;
      publication: ConfluencePublicationRecord | null;
      effectiveStatus: ConfluencePublicationStatus;
      eligibility: PublishingEligibilityResult | null;
      page: ConfluencePageData | null;
      context: ConfluencePageContext | null;
    };


// ============================================================================
// Phase 7: Design Lens & QA Lens Shared Types
// ============================================================================

export type LensEvidenceClassification = EngineeringEvidenceClassification;

export type DesignSpecSchemaVersion = '1.0';
export type QaSpecSchemaVersion = '1.0';

export type DesignSpecSectionKey =
  | 'userJourneys'
  | 'screenRequirements'
  | 'uiStatesAndInteractions'
  | 'uxAndAccessibilityConsiderations'
  | 'designDependencies'
  | 'openDesignQuestions';

export type DesignUiStateType =
  | 'default'
  | 'loading'
  | 'empty'
  | 'success'
  | 'error'
  | 'disabled'
  | 'validation'
  | 'permission_restricted'
  | 'responsive';

export type DesignUxCategory =
  | 'navigation_hierarchy'
  | 'interaction_consistency'
  | 'form_usability'
  | 'keyboard_accessibility'
  | 'screen_reader'
  | 'color_contrast'
  | 'responsive_behaviour'
  | 'error_prevention_recovery'
  | 'other';

export type DesignDependencyCategory =
  | 'engineering'
  | 'api_or_data'
  | 'assets_or_integrations'
  | 'product_decision'
  | 'cross_team';

export interface DesignPersonaReference {
  name: string;
  role: string;
  evidenceClassification: LensEvidenceClassification;
  note?: string;
}

export interface DesignOverviewDetails {
  designObjective: string;
  userProblem: string;
  targetPersonas: DesignPersonaReference[];
  primaryUxObjectives: string[];
  keyDesignConsiderations: string[];
  missingPersonaQuestion?: string;
}

export interface DesignSpecItemBase extends EngineeringSpecItemBase {
  relatedEngineeringItemIds?: string[];
}

export interface DesignJourneyStep {
  stepNumber: number;
  actor: string;
  action: string;
  systemResponse: string;
  uiFeedback?: string;
}

export interface DesignUserJourneyItem extends DesignSpecItemBase {
  journeyName: string;
  personaOrRole: string;
  userGoal: string;
  entryPoint: string;
  steps: DesignJourneyStep[];
  expectedOutcome: string;
  potentialFrictionPoints: string[];
}

export interface DesignScreenUiElement {
  element: string;
  sourceStatus: 'explicit_in_prd' | 'suggested_ui';
  note?: string;
}

export interface DesignScreenRequirementItem extends DesignSpecItemBase {
  screenName: string;
  purpose: string;
  primaryUserActions: string[];
  requiredUiElements: DesignScreenUiElement[];
  importantInteractions: string[];
  dependenciesOnOtherScreens: string[];
}

export interface DesignUiStateItem extends DesignSpecItemBase {
  stateType: DesignUiStateType;
  screenOrFeature: string;
  triggerCondition: string;
  expectedUiBehaviour: string;
  userFeedback: string;
}

export interface DesignUxAccessibilityItem extends DesignSpecItemBase {
  category: DesignUxCategory;
  guidance: string;
}

export interface DesignDependencyItem extends DesignSpecItemBase {
  dependencyCategory: DesignDependencyCategory;
  target: string;
  impactIfDelayed: string;
}

export interface DesignOpenQuestionItem extends DesignSpecItemBase {
  question: string;
  reasonItMatters: string;
  potentialImpactIfUnresolved: string;
  suggestedOwner?: string;
  priority: FindingSeverity;
  resolved: boolean;
  resolutionNote?: string;
  resolvedAt?: string;
  resolvedByAccountId?: string;
}

export interface DesignRequirementTraceabilityEntry {
  originalRequirementId: string;
  originalRequirementTitle: string;
  originalRequirementCategory: RequirementCategory;
  designItemIds: string[];
  relatedFindingIds: string[];
  relatedEngineeringItemIds: string[];
  evidenceClassifications: LensEvidenceClassification[];
  coverageStatus: EngineeringCoverageStatus;
  coverageNotes?: string;
}

export interface DesignSpecificationSource extends EngineeringSpecificationSource {
  engineeringSpecificationId?: string;
}

export interface DesignSpecificationMetadata {
  team: 'design';
  provider: AIProviderId;
  model: string;
  generatedAt: string;
  generationStatus: 'draft';
}

export interface DesignSpecificationDocument {
  schemaVersion: DesignSpecSchemaVersion;
  specificationId: string;
  source: DesignSpecificationSource;
  metadata: DesignSpecificationMetadata;
  executiveSummary: string;
  designOverview: DesignOverviewDetails;
  userJourneys: DesignUserJourneyItem[];
  screenRequirements: DesignScreenRequirementItem[];
  uiStatesAndInteractions: DesignUiStateItem[];
  uxAndAccessibilityConsiderations: DesignUxAccessibilityItem[];
  designDependencies: DesignDependencyItem[];
  openDesignQuestions: DesignOpenQuestionItem[];
  requirementTraceability: DesignRequirementTraceabilityEntry[];
  traceabilitySummary: EngineeringTraceabilitySummary;
}

export interface DesignItemEdit {
  itemId: string;
  sectionKey: DesignSpecSectionKey | 'executiveSummary';
  originalTitle: string;
  originalDescription: string;
  originalRationale?: string;
  editedTitle: string;
  editedDescription: string;
  editedRationale?: string;
  updatedAt: string;
  updatedByAccountId?: string;
}

export interface DesignRecommendationDecision {
  itemId: string;
  sectionKey: DesignSpecSectionKey;
  status: RecommendationDecisionStatus;
  note?: string;
  decidedAt: string;
  decidedByAccountId?: string;
}

export interface StoredDesignSpecification {
  specificationId: string;
  specificationVersion: number;
  pageId: string;
  pageTitle: string;
  spaceId: string;
  pageVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
  engineeringSpecificationId?: string;
  schemaVersion: DesignSpecSchemaVersion;
  originalSpecification: DesignSpecificationDocument;
  originalSpecificationOffloaded?: boolean;
  editedSpecification: DesignSpecificationDocument;
  itemEdits: DesignItemEdit[];
  recommendationDecisions: DesignRecommendationDecision[];
  clarifications: EngineeringClarification[];
  review: EngineeringReviewMetadata;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  generatedAt: string;
  lastUpdatedAt: string;
  usage?: ExtractionUsageMetadata;
  batchCount?: number;
  previousSpecificationId?: string;
  validationSummary?: EngineeringSpecValidationSummary;
}

export interface DesignSpecHistoryEntry {
  specificationId: string;
  specificationVersion: number;
  pageId: string;
  pageVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
  engineeringSpecificationId?: string;
  schemaVersion: DesignSpecSchemaVersion;
  reviewStatus: EngineeringReviewStatus;
  generatedAt: string;
  lastUpdatedAt: string;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  editCount: number;
  acceptedRecommendationsCount: number;
  rejectedRecommendationsCount: number;
  clarificationsCount: number;
  openQuestionsCount: number;
  resolvedQuestionsCount: number;
}

export type DesignSpecJobRecord = EngineeringSpecJobRecord;

export type SavedDesignSpecResult =
  | {
      ok: true;
      specification: StoredDesignSpecification | null;
      history: DesignSpecHistoryEntry[];
      currentExtractionId: string | null;
      extractionPageVersion: number | null;
      currentIntelligenceAnalysisId: string | null;
      intelligencePageVersion: number | null;
      intelligenceExtractionId: string | null;
      currentEngineeringSpecId: string | null;
      activeJob?: DesignSpecJobRecord | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export interface GenerateDesignSpecRequest extends PrdTargetRequest {
  forceRegenerate?: boolean;
  expectedPageVersion?: number;
  expectedExtractionId?: string;
  expectedIntelligenceAnalysisId?: string;
}

export type GenerateDesignSpecResult =
  | {
      ok: true;
      status: 'completed';
      specification: StoredDesignSpecification;
      history: DesignSpecHistoryEntry[];
      reusedCached: boolean;
      page: ConfluencePageData;
      context: ConfluencePageContext;
    }
  | {
      ok: true;
      status: 'pending';
      job: DesignSpecJobRecord;
      savedSpecification: StoredDesignSpecification | null;
      history: DesignSpecHistoryEntry[];
      page: ConfluencePageData;
      context: ConfluencePageContext;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      savedSpecification: StoredDesignSpecification | null;
      history: DesignSpecHistoryEntry[];
      page: ConfluencePageData | null;
      context: ConfluencePageContext | null;
    };

export type DesignSpecStatusResult =
  | {
      ok: true;
      job: DesignSpecJobRecord | null;
      savedSpecification: StoredDesignSpecification | null;
      history: DesignSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      savedSpecification: StoredDesignSpecification | null;
      history: DesignSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    };

export interface EditDesignSpecItemRequest extends PrdTargetRequest {
  specificationId: string;
  sectionKey: DesignSpecSectionKey | 'executiveSummary';
  itemId: string;
  title: string;
  description: string;
  rationale?: string;
  resetToOriginal?: boolean;
}

export type EditDesignSpecItemResult =
  | {
      ok: true;
      specification: StoredDesignSpecification;
      history: DesignSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export interface DecideDesignRecommendationRequest extends PrdTargetRequest {
  specificationId: string;
  sectionKey: DesignSpecSectionKey;
  itemId: string;
  status: RecommendationDecisionStatus;
  note?: string;
}

export type DecideDesignRecommendationResult =
  | {
      ok: true;
      specification: StoredDesignSpecification;
      history: DesignSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export interface ResolveDesignOpenQuestionRequest extends PrdTargetRequest {
  specificationId: string;
  itemId: string;
  resolved: boolean;
  resolutionNote?: string;
}

export type ResolveDesignOpenQuestionResult =
  | {
      ok: true;
      specification: StoredDesignSpecification;
      history: DesignSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export type UpsertDesignClarificationResult =
  | {
      ok: true;
      specification: StoredDesignSpecification;
      history: DesignSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export type UpdateDesignSpecReviewResult =
  | {
      ok: true;
      specification: StoredDesignSpecification;
      history: DesignSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export type GetDesignSpecVersionResult =
  | {
      ok: true;
      specification: StoredDesignSpecification | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

// ============================================================================
// Phase 7: QA Lens Types
// ============================================================================

export type QaSpecSectionKey =
  | 'acceptanceCriteria'
  | 'functionalTestScenarios'
  | 'edgeCasesAndNegativeTests'
  | 'validationAndErrorHandling'
  | 'nonFunctionalTesting'
  | 'regressionTesting'
  | 'openQaQuestions';

export type QaVerificationMethod =
  | 'manual_functional'
  | 'automated_unit'
  | 'automated_integration'
  | 'automated_e2e'
  | 'security_review'
  | 'accessibility_audit'
  | 'performance_test'
  | 'unspecified';

export type QaEdgeCaseCategory =
  | 'missing_invalid_input'
  | 'boundary_value'
  | 'duplicate_submission'
  | 'unexpected_user_action'
  | 'interrupted_workflow'
  | 'permission_restriction'
  | 'invalid_state_transition'
  | 'dependent_service_failure'
  | 'other';

export type QaNonFunctionalCategory =
  | 'performance'
  | 'security'
  | 'accessibility'
  | 'compatibility'
  | 'reliability'
  | 'scalability'
  | 'data_integrity';

export type QaQuestionGapCategory =
  | 'undefined_behaviour'
  | 'unspecified_error_handling'
  | 'missing_boundary'
  | 'unclear_permissions'
  | 'missing_performance_target'
  | 'other';

export interface QaOverviewDetails {
  featureArea: string;
  testingObjectives: string[];
  scopeOfTesting: string[];
  outOfScopeForTesting: string[];
  keyQualityRisks: string[];
  relevantDependencies: string[];
}

export interface QaSpecItemBase extends EngineeringSpecItemBase {
  relatedEngineeringItemIds?: string[];
}

export interface QaAcceptanceCriterionItem extends QaSpecItemBase {
  given?: string;
  when?: string;
  then?: string;
  priority: RequirementPriority;
  verificationMethod: QaVerificationMethod;
  isDerived: boolean;
}

export interface QaFunctionalTestScenarioItem extends QaSpecItemBase {
  scenarioType: 'positive' | 'negative';
  preconditions: string[];
  testSteps: string[];
  expectedResult: string;
  priority: RequirementPriority;
  relatedAcceptanceCriteriaIds: string[];
}

export interface QaEdgeCaseItem extends QaSpecItemBase {
  edgeCaseCategory: QaEdgeCaseCategory;
  preconditions: string[];
  testSteps: string[];
  expectedResult: string;
  priority: RequirementPriority;
}

export interface QaValidationErrorHandlingItem extends QaSpecItemBase {
  validationTarget: string;
  expectedErrorBehaviour: string;
  recoveryPath: string;
  dataConsistencyExpectation: string;
  specSourceStatus: 'explicit_in_prd' | 'recommended_validation';
}

export interface QaNonFunctionalTestItem extends QaSpecItemBase {
  nfrCategory: QaNonFunctionalCategory;
  testFocus: string;
  missingThresholdQuestion?: string;
  priority: RequirementPriority;
}

export interface QaRegressionTestItem extends QaSpecItemBase {
  affectedFeatureOrWorkflow: string;
  reasonForImpact: string;
  suggestedRegressionScenario: string;
  priority: RequirementPriority;
}

export interface QaOpenQuestionItem extends QaSpecItemBase {
  question: string;
  gapCategory: QaQuestionGapCategory;
  impact: string;
  priority: FindingSeverity;
  blocksTestDesign: boolean;
  resolved: boolean;
  resolutionNote?: string;
  resolvedAt?: string;
  resolvedByAccountId?: string;
}

export interface QaRequirementCoverageEntry {
  originalRequirementId: string;
  originalRequirementTitle: string;
  originalRequirementCategory: RequirementCategory;
  qaItemIds: string[];
  relatedFindingIds: string[];
  relatedEngineeringItemIds: string[];
  hasAcceptanceCriteria: boolean;
  hasFunctionalScenarios: boolean;
  hasEdgeCases: boolean;
  hasInsufficientInfo: boolean;
  coverageStatus: EngineeringCoverageStatus;
  evidenceClassifications: LensEvidenceClassification[];
  coverageNotes?: string;
}

export interface QaTestCoverageSummary {
  totalRequirementsConsidered: number;
  requirementsWithAcceptanceCriteria: number;
  requirementsWithFunctionalScenarios: number;
  requirementsWithEdgeCases: number;
  requirementsWithInsufficientInfo: number;
  uncoveredRequirements: number;
}

export interface QaSpecificationSource extends EngineeringSpecificationSource {
  engineeringSpecificationId?: string;
}

export interface QaSpecificationMetadata {
  team: 'qa';
  provider: AIProviderId;
  model: string;
  generatedAt: string;
  generationStatus: 'draft';
}

export interface QaSpecificationDocument {
  schemaVersion: QaSpecSchemaVersion;
  specificationId: string;
  source: QaSpecificationSource;
  metadata: QaSpecificationMetadata;
  executiveSummary: string;
  qaOverview: QaOverviewDetails;
  acceptanceCriteria: QaAcceptanceCriterionItem[];
  functionalTestScenarios: QaFunctionalTestScenarioItem[];
  edgeCasesAndNegativeTests: QaEdgeCaseItem[];
  validationAndErrorHandling: QaValidationErrorHandlingItem[];
  nonFunctionalTesting: QaNonFunctionalTestItem[];
  regressionTesting: QaRegressionTestItem[];
  openQaQuestions: QaOpenQuestionItem[];
  requirementCoverage: QaRequirementCoverageEntry[];
  testCoverageSummary: QaTestCoverageSummary;
}

export interface QaItemEdit {
  itemId: string;
  sectionKey: QaSpecSectionKey | 'executiveSummary';
  originalTitle: string;
  originalDescription: string;
  originalRationale?: string;
  editedTitle: string;
  editedDescription: string;
  editedRationale?: string;
  updatedAt: string;
  updatedByAccountId?: string;
}

export interface QaRecommendationDecision {
  itemId: string;
  sectionKey: QaSpecSectionKey;
  status: RecommendationDecisionStatus;
  note?: string;
  decidedAt: string;
  decidedByAccountId?: string;
}

export interface StoredQaSpecification {
  specificationId: string;
  specificationVersion: number;
  pageId: string;
  pageTitle: string;
  spaceId: string;
  pageVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
  engineeringSpecificationId?: string;
  schemaVersion: QaSpecSchemaVersion;
  originalSpecification: QaSpecificationDocument;
  originalSpecificationOffloaded?: boolean;
  editedSpecification: QaSpecificationDocument;
  itemEdits: QaItemEdit[];
  recommendationDecisions: QaRecommendationDecision[];
  clarifications: EngineeringClarification[];
  review: EngineeringReviewMetadata;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  generatedAt: string;
  lastUpdatedAt: string;
  usage?: ExtractionUsageMetadata;
  batchCount?: number;
  previousSpecificationId?: string;
  validationSummary?: EngineeringSpecValidationSummary;
}

export interface QaSpecHistoryEntry {
  specificationId: string;
  specificationVersion: number;
  pageId: string;
  pageVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
  engineeringSpecificationId?: string;
  schemaVersion: QaSpecSchemaVersion;
  reviewStatus: EngineeringReviewStatus;
  generatedAt: string;
  lastUpdatedAt: string;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  editCount: number;
  acceptedRecommendationsCount: number;
  rejectedRecommendationsCount: number;
  clarificationsCount: number;
  openQuestionsCount: number;
  resolvedQuestionsCount: number;
}

export type QaSpecJobRecord = EngineeringSpecJobRecord;

export type SavedQaSpecResult =
  | {
      ok: true;
      specification: StoredQaSpecification | null;
      history: QaSpecHistoryEntry[];
      currentExtractionId: string | null;
      extractionPageVersion: number | null;
      currentIntelligenceAnalysisId: string | null;
      intelligencePageVersion: number | null;
      intelligenceExtractionId: string | null;
      currentEngineeringSpecId: string | null;
      activeJob?: QaSpecJobRecord | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export interface GenerateQaSpecRequest extends PrdTargetRequest {
  forceRegenerate?: boolean;
  expectedPageVersion?: number;
  expectedExtractionId?: string;
  expectedIntelligenceAnalysisId?: string;
}

export type GenerateQaSpecResult =
  | {
      ok: true;
      status: 'completed';
      specification: StoredQaSpecification;
      history: QaSpecHistoryEntry[];
      reusedCached: boolean;
      page: ConfluencePageData;
      context: ConfluencePageContext;
    }
  | {
      ok: true;
      status: 'pending';
      job: QaSpecJobRecord;
      savedSpecification: StoredQaSpecification | null;
      history: QaSpecHistoryEntry[];
      page: ConfluencePageData;
      context: ConfluencePageContext;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      savedSpecification: StoredQaSpecification | null;
      history: QaSpecHistoryEntry[];
      page: ConfluencePageData | null;
      context: ConfluencePageContext | null;
    };

export type QaSpecStatusResult =
  | {
      ok: true;
      job: QaSpecJobRecord | null;
      savedSpecification: StoredQaSpecification | null;
      history: QaSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      savedSpecification: StoredQaSpecification | null;
      history: QaSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    };

export interface EditQaSpecItemRequest extends PrdTargetRequest {
  specificationId: string;
  sectionKey: QaSpecSectionKey | 'executiveSummary';
  itemId: string;
  title: string;
  description: string;
  rationale?: string;
  resetToOriginal?: boolean;
}

export type EditQaSpecItemResult =
  | {
      ok: true;
      specification: StoredQaSpecification;
      history: QaSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export interface DecideQaRecommendationRequest extends PrdTargetRequest {
  specificationId: string;
  sectionKey: QaSpecSectionKey;
  itemId: string;
  status: RecommendationDecisionStatus;
  note?: string;
}

export type DecideQaRecommendationResult =
  | {
      ok: true;
      specification: StoredQaSpecification;
      history: QaSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export interface ResolveQaOpenQuestionRequest extends PrdTargetRequest {
  specificationId: string;
  itemId: string;
  resolved: boolean;
  resolutionNote?: string;
}

export type ResolveQaOpenQuestionResult =
  | {
      ok: true;
      specification: StoredQaSpecification;
      history: QaSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export type UpsertQaClarificationResult =
  | {
      ok: true;
      specification: StoredQaSpecification;
      history: QaSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export type UpdateQaSpecReviewResult =
  | {
      ok: true;
      specification: StoredQaSpecification;
      history: QaSpecHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

export type GetQaSpecVersionResult =
  | {
      ok: true;
      specification: StoredQaSpecification | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: EngineeringSpecError;
      context: ConfluencePageContext | null;
    };

// ============================================================================
// Phase 8: Jira Delivery Integration Types
// ============================================================================

export type JiraErrorCode =
  | 'MISSING_PAGE_CONTEXT'
  | 'INVALID_PAGE_ID'
  | 'PERMISSION_DENIED'
  | 'ADMIN_PERMISSION_REQUIRED'
  | 'JIRA_NOT_INSTALLED'
  | 'MISSING_JIRA_SCOPES'
  | 'NO_JIRA_SITE'
  | 'NO_JIRA_PROJECTS'
  | 'PROJECT_NOT_FOUND'
  | 'PROJECT_KEY_INVALID'
  | 'PROJECT_KEY_UNAVAILABLE'
  | 'UNSUPPORTED_PROJECT_TEMPLATE'
  | 'CREATION_IN_PROGRESS'
  | 'ASSOCIATION_EXISTS'
  | 'BLUEPRINT_REQUIRED'
  | 'BLUEPRINT_STALE'
  | 'ALREADY_CREATED'
  | 'INVALID_PROJECT_CONFIG'
  | 'UNSUPPORTED_ISSUE_TYPE'
  | 'MISSING_REQUIRED_FIELD'
  | 'JIRA_RATE_LIMIT'
  | 'JIRA_API_ERROR'
  | 'INVALID_RESPONSE'
  | 'NETWORK_ERROR'
  | 'STORAGE_ERROR'
  | 'INVALID_INPUT'
  | 'NOT_FOUND';

export interface JiraError {
  code: JiraErrorCode;
  message: string;
  retryable: boolean;
  httpStatus?: number;
  guidance?: string;
}

export interface JiraSiteInfo {
  cloudId?: string;
  siteUrl: string;
  siteName?: string;
  serverTitle?: string;
  deploymentType?: string;
  version?: string;
}

export interface JiraProjectSummary {
  id: string;
  key: string;
  name: string;
  projectTypeKey: string;
  style?: 'classic' | 'next-gen' | string;
  simplified?: boolean;
  isPrivate?: boolean;
  deleted?: boolean;
  archived?: boolean;
  avatarUrl?: string;
  webUrl?: string;
}

export interface JiraIssueTypeInfo {
  id: string;
  name: string;
  description?: string;
  subtask: boolean;
  hierarchyLevel?: number;
  iconUrl?: string;
}

export interface JiraFieldAllowedValue {
  id?: string;
  name?: string;
  value?: string;
}

export interface JiraFieldMetadata {
  key: string;
  name: string;
  required: boolean;
  schemaType?: string;
  schemaCustom?: string;
  isCustomField: boolean;
  hasDefaultValue?: boolean;
  allowedValues?: JiraFieldAllowedValue[];
}

export interface JiraIssueTypeFieldSummary {
  issueTypeId: string;
  issueTypeName: string;
  subtask: boolean;
  hierarchyLevel?: number;
  requiredFields: JiraFieldMetadata[];
  supportedFields: JiraFieldMetadata[];
  unsupportedRequiredFields: JiraFieldMetadata[];
  candidateAcceptanceCriteriaField?: JiraFieldMetadata;
}

export interface JiraPriorityInfo {
  id: string;
  name: string;
  description?: string;
  iconUrl?: string;
}

export interface JiraIssueLinkTypeInfo {
  id: string;
  name: string;
  inward: string;
  outward: string;
}

export interface JiraProjectPermissions {
  browseProjects: boolean;
  createIssues: boolean;
  editIssues: boolean;
  linkIssues: boolean;
  checkedAt: string;
}

export type JiraWorkItemKind = 'epic' | 'story' | 'task' | 'subtask';

export interface JiraIssueTypeMappingEntry {
  kind: JiraWorkItemKind;
  issueTypeId: string | null;
  issueTypeName: string | null;
  subtask: boolean;
  hierarchyLevel?: number;
  supported: boolean;
  suggestionSource: 'exact_default' | 'hierarchy_fallback' | 'manual' | 'unsupported';
  limitationReason?: string;
  alternativeKind?: JiraWorkItemKind;
}

export interface JiraIssueTypeMappingConfig {
  epic: JiraIssueTypeMappingEntry;
  story: JiraIssueTypeMappingEntry;
  task: JiraIssueTypeMappingEntry;
  subtask: JiraIssueTypeMappingEntry;
}

export interface JiraProjectMetadataBundle {
  project: JiraProjectSummary;
  issueTypes: JiraIssueTypeInfo[];
  suggestedMappings: JiraIssueTypeMappingConfig;
  issueTypeFields: JiraIssueTypeFieldSummary[];
  priorities: JiraPriorityInfo[];
  issueLinkTypes: JiraIssueLinkTypeInfo[];
  permissions: JiraProjectPermissions;
  warnings: string[];
  retrievedAt: string;
}

export interface StoredJiraProjectAssociation {
  schemaVersion: '1.0';
  pageId: string;
  pageTitle: string;
  spaceId: string;
  cloudId?: string;
  siteUrl: string;
  siteName?: string;
  projectId: string;
  projectKey: string;
  projectName: string;
  projectTypeKey: string;
  projectStyle?: string;
  projectWebUrl?: string;
  issueTypeMappings: JiraIssueTypeMappingConfig;
  availableIssueTypes: JiraIssueTypeInfo[];
  acceptanceCriteriaFieldKey?: string;
  acceptanceCriteriaFieldName?: string;
  defaultLabels?: string[];
  permissionsSnapshot: JiraProjectPermissions;
  warnings: string[];
  createdAt: string;
  updatedAt: string;
  lastVerifiedAt: string;
}

export type JiraConnectionReadiness =
  | 'connected'
  | 'not_configured'
  | 'permission_limited'
  | 'unavailable';

export interface InvalidatedJiraProjectAssociation {
  projectId: string;
  projectKey: string;
  projectName: string;
  reason: 'deleted' | 'trashed';
  detectedAt: string;
  message: string;
}

export type GetJiraConnectionStatusResult =
  | {
      ok: true;
      readiness: JiraConnectionReadiness;
      site: JiraSiteInfo | null;
      accessibleSites: JiraSiteInfo[];
      association: StoredJiraProjectAssociation | null;
      permissions: JiraProjectPermissions | null;
      warnings: string[];
      checkedAt: string;
      invalidatedAssociation?: InvalidatedJiraProjectAssociation | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      association: StoredJiraProjectAssociation | null;
      context: ConfluencePageContext | null;
    };

export interface DiscoverJiraProjectsRequest extends PrdTargetRequest {
  query?: string;
  maxResults?: number;
}

export type DiscoverJiraProjectsResult =
  | {
      ok: true;
      site: JiraSiteInfo;
      accessibleSites: JiraSiteInfo[];
      projects: JiraProjectSummary[];
      total: number;
      retrievedAt: string;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      site: JiraSiteInfo | null;
      context: ConfluencePageContext | null;
    };

export interface GetJiraProjectMetadataRequest extends PrdTargetRequest {
  projectIdOrKey: string;
}

export type GetJiraProjectMetadataResult =
  | {
      ok: true;
      site: JiraSiteInfo;
      metadata: JiraProjectMetadataBundle;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

export interface SaveJiraProjectAssociationRequest extends PrdTargetRequest {
  projectIdOrKey: string;
  issueTypeMappings?: Partial<
    Record<JiraWorkItemKind, { issueTypeId: string | null }>
  >;
  acceptanceCriteriaFieldKey?: string | null;
  defaultLabels?: string[];
}

export type SaveJiraProjectAssociationResult =
  | {
      ok: true;
      association: StoredJiraProjectAssociation;
      metadata: JiraProjectMetadataBundle;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

export interface DisconnectJiraProjectRequest extends PrdTargetRequest {}

export type DisconnectJiraProjectResult =
  | {
      ok: true;
      disconnected: boolean;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

// ============================================================================
// Jira Project Creation from PRD Types (Deterministic Configuration)
// ============================================================================

export type JiraProjectStyle = 'team-managed' | 'company-managed';

export type JiraProjectAssigneeType = 'PROJECT_LEAD' | 'UNASSIGNED';

export type JiraConfigProvenance =
  | 'user_configured'
  | 'default_config'
  | 'confirmed_from_prd'
  | 'ai_recommendation'
  | 'manual_required';

export type JiraBlueprintProvenance = JiraConfigProvenance;

export type JiraProjectCreationLifecycleStatus =
  | 'not_started'
  | 'blueprint_generating'
  | 'blueprint_ready'
  | 'awaiting_review'
  | 'ready_to_create'
  | 'creating'
  | 'created'
  | 'partially_configured'
  | 'failed';

export type JiraBlueprintContextSourceStatus =
  | 'included'
  | 'missing'
  | 'stale'
  | 'unapproved';

export interface JiraProjectUserRef {
  accountId: string;
  displayName: string;
}

export interface JiraProjectSourcePrdRef {
  pageId: string;
  title: string;
  webUrl?: string;
  spaceId?: string;
  spaceKey?: string;
  spaceName?: string;
}

export interface JiraGlobalPermissions {
  administer: boolean;
  createProject: boolean;
  userPicker: boolean;
  checkedAt: string;
}

export interface JiraProjectTypeInfo {
  key: string;
  formattedKey?: string;
  descriptionI18nKey?: string;
  icon?: string;
  color?: string;
}

export interface JiraProjectCategoryInfo {
  id: string;
  name: string;
  description?: string;
}

export interface JiraUserSummary {
  accountId: string;
  displayName: string;
  avatarUrl?: string;
  active: boolean;
  accountType?: string;
}

export interface JiraProjectKeyCheckResult {
  key: string;
  syntaxValid: boolean;
  available: boolean | null;
  reason?: string;
  existingProjectName?: string;
  existingProjectStatus?: string;
  visibilityNote?: string;
  checkedAt: string;
}

export interface JiraBlueprintContextSummary {
  prdTitle: string;
  prdVersion: number;
  extraction: {
    status: JiraBlueprintContextSourceStatus;
    requirementCount?: number;
    pageVersion?: number;
  };
  intelligence: {
    status: JiraBlueprintContextSourceStatus;
    findingCount?: number;
  };
  engineeringSpec: {
    status: JiraBlueprintContextSourceStatus;
    approvedClarificationsCount: number;
  };
  designSpec: {
    status: JiraBlueprintContextSourceStatus;
    approvedClarificationsCount: number;
  };
  qaSpec: {
    status: JiraBlueprintContextSourceStatus;
    approvedClarificationsCount: number;
  };
}

export interface JiraBlueprintGoal {
  text: string;
  referencedRequirementIds: string[];
  provenance: JiraBlueprintProvenance;
}

export interface JiraProjectConfigComponent {
  id: string;
  name: string;
  description: string;
  rationale: string;
  referencedRequirementIds: string[];
  provenance: JiraConfigProvenance;
  accepted: boolean;
  manualOnlyReason?: string;
}

export interface JiraProjectConfigLabel {
  id: string;
  label: string;
  rationale: string;
  provenance: JiraConfigProvenance;
  accepted: boolean;
}

export type JiraBlueprintComponentSuggestion = JiraProjectConfigComponent;
export type JiraBlueprintLabelSuggestion = JiraProjectConfigLabel;

export interface JiraBlueprintHierarchyItem {
  level: JiraWorkItemKind;
  description: string;
  rationale: string;
  provenance: JiraBlueprintProvenance;
}

export interface JiraBlueprintDecision {
  field: string;
  decision: string;
  rationale: string;
  referencedRequirementIds: string[];
  provenance: JiraBlueprintProvenance;
}

export interface JiraBlueprintUnresolvedDecision {
  id: string;
  topic: string;
  reason: string;
  manualActionRequired: boolean;
}

export interface JiraBlueprintManualItem {
  area: string;
  recommendation: string;
  reason: string;
}

export interface JiraProjectBlueprint {
  schemaVersion: '1.0';
  identity: {
    suggestedName: string;
    suggestedKey: string;
    keyAdjustedFrom?: string;
    description: string;
    projectUrlSuggestion?: string;
    slugNote: string;
    suggestedCategoryId: string | null;
    suggestedCategoryName: string | null;
    projectGoals: JiraBlueprintGoal[];
  };
  configuration: {
    recommendedProjectTypeKey: 'software' | 'business';
    recommendedTemplateKey: string;
    recommendedProjectStyle: JiraProjectStyle;
    recommendedAssigneeType: JiraProjectAssigneeType;
    leadRecommendationNote: string;
    supportsClassicComponents: boolean;
  };
  organization: {
    suggestedComponents: JiraBlueprintComponentSuggestion[];
    issueOrganizationSummary: string;
    recommendedHierarchy: JiraBlueprintHierarchyItem[];
    suggestedLabels: JiraBlueprintLabelSuggestion[];
  };
  rationale: {
    overallRationale: string;
    configurationDecisions: JiraBlueprintDecision[];
    assumptions: string[];
    unresolvedDecisions: JiraBlueprintUnresolvedDecision[];
    manualConfigurationItems: JiraBlueprintManualItem[];
  };
}

export interface JiraProjectBlueprintMetadata {
  blueprintVersion: number;
  generatedAt: string;
  sourcePageVersion: number;
  extractionId?: string;
  intelligenceAnalysisId?: string;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  usage?: ExtractionUsageMetadata;
  contextSummary: JiraBlueprintContextSummary;
}

export interface LegacyJiraProjectBlueprintLike {
  schemaVersion?: string;
  identity?: {
    suggestedName?: string;
    suggestedKey?: string;
    description?: string;
    projectUrlSuggestion?: string;
    suggestedCategoryId?: string | null;
    suggestedCategoryName?: string | null;
  };
  configuration?: {
    recommendedProjectTypeKey?: 'software' | 'business';
    recommendedTemplateKey?: string;
    recommendedProjectStyle?: JiraProjectStyle;
    recommendedAssigneeType?: JiraProjectAssigneeType;
  };
  organization?: {
    suggestedComponents?: Array<Partial<JiraProjectConfigComponent> & { name: string }>;
    suggestedLabels?: Array<Partial<JiraProjectConfigLabel> & { label: string }>;
  };
}

export interface JiraProjectEditedConfig {
  projectName: string;
  projectKey: string;
  description: string;
  projectUrl?: string;
  projectTypeKey: 'software' | 'business';
  projectTemplateKey: string;
  projectStyle: JiraProjectStyle;
  assigneeType: JiraProjectAssigneeType;
  leadAccountId?: string;
  leadDisplayName?: string;
  categoryId: string | null;
  categoryName: string | null;
  components: JiraProjectConfigComponent[];
  labels: JiraProjectConfigLabel[];
  sourcePrdReference?: JiraProjectSourcePrdRef;
  updatedAt: string;
}

export interface JiraProjectCreationFieldIssue {
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface JiraProjectCreationValidationSnapshot {
  isValid: boolean;
  canCreate: boolean;
  hasAdminPermission: boolean;
  keyChecked: boolean;
  keyAvailable: boolean | null;
  templateSupported: boolean;
  existingAssociationDetected: boolean;
  fieldIssues: JiraProjectCreationFieldIssue[];
  manualOnlyItems: string[];
  validatedAt: string;
  configFingerprint: string;
}

export interface JiraProjectComponentSetupResult {
  name: string;
  description?: string;
  status: 'created' | 'already_existed' | 'failed' | 'manual_required';
  componentId?: string;
  error?: string;
  reason?: string;
}

export interface JiraProjectCreationAttempt {
  attemptId: string;
  attemptedKey: string;
  attemptedName: string;
  startedAt: string;
  retryRequiresVerification: boolean;
}

export interface JiraCreatedProjectInfo {
  id: string;
  key: string;
  name: string;
  webUrl?: string;
  projectTypeKey: string;
  projectStyle?: string;
  createdAt: string;
  verifiedAt?: string;
}

export interface JiraProjectBlueprintHistoryEntry {
  blueprintVersion: number;
  generatedAt: string;
  sourcePageVersion: number;
  suggestedKey: string;
  suggestedName: string;
  projectTypeKey: string;
  projectTemplateKey: string;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
}

export interface StoredJiraProjectCreationRecord {
  schemaVersion: '1.0';
  pageId: string;
  pageTitle: string;
  spaceId: string;
  lifecycleStatus: JiraProjectCreationLifecycleStatus;
  reviewStatus:
    | 'not_reviewed'
    | 'in_review'
    | 'ready_to_create'
    | 'approved_and_created';
  blueprintVersion: number;
  blueprint: JiraProjectBlueprint | LegacyJiraProjectBlueprintLike | null;
  blueprintMetadata: JiraProjectBlueprintMetadata | null;
  editedConfig: JiraProjectEditedConfig | null;
  validationSnapshot: JiraProjectCreationValidationSnapshot | null;
  creationAttempt: JiraProjectCreationAttempt | null;
  createdProject: JiraCreatedProjectInfo | null;
  componentResults: JiraProjectComponentSetupResult[];
  appliedLabels: string[];
  manualPendingItems: string[];
  lastError: JiraError | null;
  history: JiraProjectBlueprintHistoryEntry[];
  updatedAt: string;
}

export interface JiraProjectCreationOptions {
  site: JiraSiteInfo;
  globalPermissions: JiraGlobalPermissions;
  projectTypes: JiraProjectTypeInfo[];
  categories: JiraProjectCategoryInfo[];
  existingProjectKeys?: string[];
  currentUser: JiraUserSummary | null;
  warnings: string[];
  retrievedAt: string;
}

export type GetJiraProjectCreationStateResult =
  | {
      ok: true;
      record: StoredJiraProjectCreationRecord | null;
      initialConfig?: JiraProjectEditedConfig | null;
      reusedLegacyBlueprint?: boolean;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

export type GetJiraProjectCreationOptionsResult =
  | {
      ok: true;
      options: JiraProjectCreationOptions;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

export interface SearchJiraProjectLeadsRequest extends PrdTargetRequest {
  query: string;
}

export type SearchJiraProjectLeadsResult =
  | {
      ok: true;
      users: JiraUserSummary[];
      restrictedToSelf: boolean;
      note?: string;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

export interface CheckJiraProjectKeyRequest extends PrdTargetRequest {
  key: string;
}

export type CheckJiraProjectKeyResult =
  | {
      ok: true;
      result: JiraProjectKeyCheckResult;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

export interface SaveJiraProjectDraftRequest extends PrdTargetRequest {
  config: JiraProjectEditedConfig;
}

export type SaveJiraProjectDraftResult =
  | {
      ok: true;
      record: StoredJiraProjectCreationRecord;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

export interface ValidateJiraProjectCreationRequest extends PrdTargetRequest {
  config?: JiraProjectEditedConfig;
}

export type ValidateJiraProjectCreationResult =
  | {
      ok: true;
      record: StoredJiraProjectCreationRecord;
      validation: JiraProjectCreationValidationSnapshot;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

export interface CreateJiraProjectRequest extends PrdTargetRequest {
  config: JiraProjectEditedConfig;
  confirmed: boolean;
  replaceExistingAssociation?: boolean;
}

export type CreateJiraProjectResult =
  | {
      ok: true;
      record: StoredJiraProjectCreationRecord;
      association: StoredJiraProjectAssociation | null;
      metadata: JiraProjectMetadataBundle | null;
      recoveredExisting: boolean;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      record: StoredJiraProjectCreationRecord | null;
      context: ConfluencePageContext | null;
    };

export type RetryJiraProjectSetupResult =
  | {
      ok: true;
      record: StoredJiraProjectCreationRecord;
      association: StoredJiraProjectAssociation | null;
      metadata: JiraProjectMetadataBundle | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      record: StoredJiraProjectCreationRecord | null;
      context: ConfluencePageContext | null;
    };

// ============================================================================
// Phase 8 Stage 2: Unified AI Delivery Plan Types
// ============================================================================

export type DeliveryTeam = 'engineering' | 'design' | 'qa';

export type WorkItemReviewStatus = 'draft' | 'approved' | 'excluded';

export type WorkItemJiraCreationStatus = 'not_created' | 'created' | 'failed';

export type DeliveryPriorityRecommendation =
  | 'critical'
  | 'high'
  | 'medium'
  | 'low';

export interface DeliverySourceSpecRef {
  lens: TeamLensId;
  specificationId: string;
  specificationVersion?: number;
  itemIds: string[];
  sectionKeys: string[];
}

export interface DeliveryWorkItem {
  workItemId: string;
  summary: string;
  description: string;
  workItemKind: JiraWorkItemKind;
  proposedIssueTypeId: string | null;
  proposedIssueTypeName: string;
  responsibleTeam: DeliveryTeam;
  priority: DeliveryPriorityRecommendation;
  parentWorkItemId: string | null;
  dependencyWorkItemIds: string[];
  acceptanceCriteria: string[];
  sourceRequirementIds: string[];
  sourceFindingIds: string[];
  sourceSpecRefs: DeliverySourceSpecRef[];
  evidenceClassification: EngineeringEvidenceClassification;
  aiRationale: string;
  reviewStatus: WorkItemReviewStatus;
  jiraCreationStatus: WorkItemJiraCreationStatus;
  jiraIssueId?: string;
  jiraIssueKey?: string;
  jiraIssueUrl?: string;
  jiraCreatedAt?: string;
  jiraLastError?: string;
  validationErrors: string[];
  editedByUser?: boolean;
  lastEditedAt?: string;
}

export interface DeliveryPlanSourceSpecMetadata {
  lens: TeamLensId;
  included: boolean;
  specificationId?: string;
  specificationVersion?: number;
  reviewStatus?: EngineeringReviewStatus | 'missing';
  isStale: boolean;
  approvedAt?: string;
  lastUpdatedAt?: string;
  unavailableReason?: string;
}

export interface DeliveryPlanRequirementCoverageEntry {
  requirementId: string;
  requirementTitle: string;
  workItemIds: string[];
  teams: DeliveryTeam[];
  coverageNote?: string;
}

export interface DeliveryPlanValidationSummary {
  totalItems: number;
  draftCount: number;
  approvedCount: number;
  excludedCount: number;
  createdCount: number;
  failedCount: number;
  invalidCount: number;
  duplicatesMergedCount: number;
  removedUnknownRequirementIdsCount: number;
}

export type DeliveryPlanStatus =
  | 'draft'
  | 'partially_approved'
  | 'approved'
  | 'partially_created'
  | 'created';

export interface DeliveryPlanDocument {
  schemaVersion: '1.0';
  deliveryPlanId: string;
  version: number;
  pageId: string;
  pageTitle: string;
  spaceId: string;
  pageVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
  projectAssociation: {
    projectId: string;
    projectKey: string;
    projectName: string;
    siteUrl: string;
  };
  sourceSpecs: {
    engineering: DeliveryPlanSourceSpecMetadata;
    design: DeliveryPlanSourceSpecMetadata;
    qa: DeliveryPlanSourceSpecMetadata;
  };
  includedLenses: TeamLensId[];
  subsetDisclosure?: string;
  relevantFindingIds: string[];
  approvedClarificationIds: string[];
  executiveSummary: string;
  deduplicationNotes: string[];
  unresolvedQuestions: string[];
  workItems: DeliveryWorkItem[];
  requirementCoverage: DeliveryPlanRequirementCoverageEntry[];
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  usage?: ExtractionUsageMetadata;
  generatedAt: string;
  lastUpdatedAt: string;
  previousDeliveryPlanId?: string;
  planStatus: DeliveryPlanStatus;
  validationSummary: DeliveryPlanValidationSummary;
}

export interface DeliveryPlanHistoryEntry {
  deliveryPlanId: string;
  version: number;
  pageId: string;
  pageVersion: number;
  projectKey: string;
  includedLenses: TeamLensId[];
  totalItems: number;
  approvedCount: number;
  createdCount: number;
  planStatus: DeliveryPlanStatus;
  generatedAt: string;
  lastUpdatedAt: string;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
}

export type DeliveryPlanErrorCode =
  | JiraErrorCode
  | ExtractionErrorCode
  | 'JIRA_PROJECT_REQUIRED'
  | 'EXTRACTION_REQUIRED'
  | 'STALE_EXTRACTION'
  | 'INTELLIGENCE_REQUIRED'
  | 'STALE_INTELLIGENCE'
  | 'APPROVED_SPECS_REQUIRED'
  | 'SPEC_STALE_OR_UNAPPROVED'
  | 'PLAN_NOT_FOUND'
  | 'WORK_ITEM_NOT_FOUND'
  | 'VALIDATION_ERROR';

export interface DeliveryPlanError {
  code: DeliveryPlanErrorCode;
  message: string;
  retryable: boolean;
  httpStatus?: number;
  unavailableLenses?: Array<{
    lens: TeamLensId;
    reason: string;
    reviewStatus?: EngineeringReviewStatus | 'missing';
    isStale: boolean;
  }>;
}

export interface DeliveryPlanJobRecord {
  jobRunId: string;
  pageId: string;
  pageVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
  includedLenses: TeamLensId[];
  status: AnalysisJobStatus;
  startedAt: string;
  updatedAt: string;
  error?: DeliveryPlanError;
}

export type GetSavedDeliveryPlanResult =
  | {
      ok: true;
      plan: DeliveryPlanDocument | null;
      history: DeliveryPlanHistoryEntry[];
      sourceReadiness: {
        hasProjectAssociation: boolean;
        engineering: DeliveryPlanSourceSpecMetadata;
        design: DeliveryPlanSourceSpecMetadata;
        qa: DeliveryPlanSourceSpecMetadata;
        allApprovedAndCurrent: boolean;
        anyApprovedAndCurrent: boolean;
      };
      activeJob?: DeliveryPlanJobRecord | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: DeliveryPlanError;
      context: ConfluencePageContext | null;
    };

export interface GenerateDeliveryPlanRequest extends PrdTargetRequest {
  forceRegenerate?: boolean;
  selectedLenses?: TeamLensId[];
  allowPartialSpecs?: boolean;
  expectedPageVersion?: number;
}

export type GenerateDeliveryPlanResult =
  | {
      ok: true;
      status: 'completed';
      plan: DeliveryPlanDocument;
      history: DeliveryPlanHistoryEntry[];
      reusedCached: boolean;
      context: ConfluencePageContext;
    }
  | {
      ok: true;
      status: 'pending';
      job: DeliveryPlanJobRecord;
      savedPlan: DeliveryPlanDocument | null;
      history: DeliveryPlanHistoryEntry[];
      context: ConfluencePageContext;
    }
  | {
      ok: false;
      error: DeliveryPlanError;
      savedPlan: DeliveryPlanDocument | null;
      history: DeliveryPlanHistoryEntry[];
      context: ConfluencePageContext | null;
    };

export type DeliveryPlanStatusResult =
  | {
      ok: true;
      job: DeliveryPlanJobRecord | null;
      savedPlan: DeliveryPlanDocument | null;
      history: DeliveryPlanHistoryEntry[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: DeliveryPlanError;
      savedPlan: DeliveryPlanDocument | null;
      history: DeliveryPlanHistoryEntry[];
      context: ConfluencePageContext | null;
    };

export interface GetDeliveryPlanVersionRequest extends PrdTargetRequest {
  deliveryPlanId: string;
}

export type GetDeliveryPlanVersionResult =
  | {
      ok: true;
      plan: DeliveryPlanDocument | null;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: DeliveryPlanError;
      context: ConfluencePageContext | null;
    };

// ============================================================================
// Phase 8 Stage 3: Delivery Plan Review & Editing Types
// ============================================================================

export interface UpdateDeliveryWorkItemRequest extends PrdTargetRequest {
  deliveryPlanId: string;
  workItemId: string;
  summary?: string;
  description?: string;
  workItemKind?: JiraWorkItemKind;
  responsibleTeam?: DeliveryTeam;
  priority?: DeliveryPriorityRecommendation;
  parentWorkItemId?: string | null;
  dependencyWorkItemIds?: string[];
  acceptanceCriteria?: string[];
  sourceRequirementIds?: string[];
  reviewStatus?: WorkItemReviewStatus;
}

export interface BulkUpdateWorkItemReviewRequest extends PrdTargetRequest {
  deliveryPlanId: string;
  workItemIds: string[];
  reviewStatus: WorkItemReviewStatus;
}

export type UpdateDeliveryWorkItemResult =
  | {
      ok: true;
      plan: DeliveryPlanDocument;
      history: DeliveryPlanHistoryEntry[];
      warnings: string[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: DeliveryPlanError;
      context: ConfluencePageContext | null;
    };

// ============================================================================
// Phase 8 Stage 4: Jira Issue Creation & Mapping Types
// ============================================================================

export interface StoredJiraIssueMappingRecord {
  workItemId: string;
  deliveryPlanId: string;
  pageId: string;
  jiraIssueId: string;
  jiraIssueKey: string;
  jiraProjectId: string;
  jiraProjectKey: string;
  jiraIssueUrl: string;
  summary: string;
  issueTypeName: string;
  responsibleTeam: DeliveryTeam;
  priority: DeliveryPriorityRecommendation;
  sourceRequirementIds: string[];
  sourceSpecRefs: DeliverySourceSpecRef[];
  createdAt: string;
  lastRetrievedAt?: string;
  mappingStatus: 'created' | 'failed';
  lastError?: string;
  // Stage 5 status snapshot
  jiraStatus?: string;
  jiraStatusCategory?: 'new' | 'indeterminate' | 'done' | string;
  jiraAssignee?: string;
  jiraPriority?: string;
  jiraUpdatedAt?: string;
}

export interface JiraIssueCreationItemResult {
  workItemId: string;
  summary: string;
  status: 'created' | 'skipped_already_created' | 'failed' | 'blocked';
  jiraIssueId?: string;
  jiraIssueKey?: string;
  jiraIssueUrl?: string;
  createdAt?: string;
  error?: string;
}

export interface CreateJiraIssuesRequest extends PrdTargetRequest {
  deliveryPlanId: string;
  workItemIds?: string[];
  retryFailedOnly?: boolean;
}

export type CreateJiraIssuesResult =
  | {
      ok: true;
      plan: DeliveryPlanDocument;
      history: DeliveryPlanHistoryEntry[];
      mappings: StoredJiraIssueMappingRecord[];
      summary: {
        totalApproved: number;
        createdNowCount: number;
        alreadyCreatedCount: number;
        failedCount: number;
        blockedCount: number;
        linksCreatedCount: number;
        linkWarnings: string[];
      };
      itemResults: JiraIssueCreationItemResult[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: DeliveryPlanError;
      plan?: DeliveryPlanDocument | null;
      context: ConfluencePageContext | null;
    };

// ============================================================================
// Phase 8 Stage 5: Traceability & Jira Status Visibility Types
// ============================================================================

export type RequirementJiraCoverageState =
  | 'not_mapped'
  | 'partially_mapped'
  | 'mapped'
  | 'needs_review';

export interface RequirementLinkedJiraWorkItem {
  workItemId: string;
  summary: string;
  workItemKind: JiraWorkItemKind;
  issueTypeName: string;
  responsibleTeam: DeliveryTeam;
  reviewStatus: WorkItemReviewStatus;
  jiraCreationStatus: WorkItemJiraCreationStatus;
  jiraIssueId?: string;
  jiraIssueKey?: string;
  jiraIssueUrl?: string;
  jiraStatus?: string;
  jiraStatusCategory?: string;
  jiraAssignee?: string;
  jiraPriority?: string;
  lastRetrievedAt?: string;
}

export interface RequirementJiraCoverageEntry {
  requirementId: string;
  requirementTitle: string;
  requirementCategory: RequirementCategory;
  requirementPriority: RequirementPriority;
  coverageState: RequirementJiraCoverageState;
  coverageReason: string;
  linkedWorkItems: RequirementLinkedJiraWorkItem[];
  linkedJiraIssuesCount: number;
  linkedFindingIds: string[];
  linkedSpecRefs: DeliverySourceSpecRef[];
}

export interface JiraIssueTraceabilityView {
  workItemId: string;
  deliveryPlanId: string;
  jiraIssueId: string;
  jiraIssueKey: string;
  jiraIssueUrl: string;
  summary: string;
  issueTypeName: string;
  responsibleTeam: DeliveryTeam;
  priority: DeliveryPriorityRecommendation;
  jiraStatus?: string;
  jiraStatusCategory?: string;
  jiraAssignee?: string;
  jiraPriority?: string;
  createdAt: string;
  lastRetrievedAt?: string;
  sourcePrdTitle: string;
  sourcePageId: string;
  sourceRequirementIds: string[];
  sourceFindingIds: string[];
  sourceSpecRefs: DeliverySourceSpecRef[];
  relatedWorkItemIds: string[];
  aiRationale: string;
}

export interface JiraTraceabilitySnapshot {
  pageId: string;
  pageTitle: string;
  pageVersion: number;
  isPlanStale: boolean;
  lastStatusRefreshAt?: string;
  summary: {
    totalRequirements: number;
    mappedCount: number;
    partiallyMappedCount: number;
    notMappedCount: number;
    needsReviewCount: number;
    createdIssuesCount: number;
  };
  requirementCoverage: RequirementJiraCoverageEntry[];
  jiraIssues: JiraIssueTraceabilityView[];
}

export type GetJiraTraceabilityResult =
  | {
      ok: true;
      traceability: JiraTraceabilitySnapshot;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

export type RefreshJiraIssueStatusesResult =
  | {
      ok: true;
      traceability: JiraTraceabilitySnapshot;
      refreshedCount: number;
      warnings: string[];
      refreshedAt: string;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

// ============================================================================
// Phase 8 Stage 6: Change Impact & Manual Synchronization Types
// ============================================================================

export type JiraImpactProposalStatus =
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'applied'
  | 'conflict'
  | 'failed';

export interface JiraSourceChangeDetail {
  sourceType: 'prd' | 'extraction' | 'intelligence' | 'engineering' | 'design' | 'qa';
  description: string;
  previousRef?: string;
  currentRef?: string;
}

export interface JiraChangeImpactProposal {
  proposalId: string;
  jiraIssueId: string;
  jiraIssueKey: string;
  jiraIssueUrl: string;
  workItemId: string;
  currentJiraSummary: string;
  currentJiraStatus?: string;
  currentJiraStatusCategory?: string;
  currentJiraDescriptionPreview?: string;
  currentJiraUpdatedAt?: string;
  isActiveOrTerminalState: boolean;
  activeStateWarning?: string;
  linkedRequirementIds: string[];
  whatChanged: string;
  whyAffected: string;
  proposedSummary: string;
  proposedDescription: string;
  proposedAcceptanceCriteria: string[];
  aiRationale: string;
  confidence: RequirementConfidence;
  reviewStatus: JiraImpactProposalStatus;
  decidedAt?: string;
  appliedAt?: string;
  failureDetails?: string;
  lastRetrievedAt: string;
}

export interface JiraSyncRecord {
  syncRecordId: string;
  proposalId: string;
  jiraIssueId: string;
  jiraIssueKey: string;
  jiraIssueUrl?: string;
  sourceRequirementIds: string[];
  previousSnapshot: {
    summary: string;
    status?: string;
    updatedAt?: string;
  };
  proposedChanges: {
    summary: string;
    description: string;
    acceptanceCriteria: string[];
  };
  userApprovalStatus: 'approved' | 'rejected';
  appliedResult: 'applied' | 'rejected' | 'conflict' | 'failed';
  timestamp: string;
  failureDetails?: string;
}

export interface StoredJiraChangeImpactSnapshot {
  schemaVersion: '1.0';
  snapshotId: string;
  pageId: string;
  pageTitle: string;
  deliveryPlanId: string;
  baselinePageVersion: number;
  currentPageVersion: number;
  hasSourceChanges: boolean;
  sourceChanges: JiraSourceChangeDetail[];
  affectedRequirementIds: string[];
  proposals: JiraChangeImpactProposal[];
  analyzedAt: string;
  provider?: AIProviderId;
  model?: string;
  isMock?: boolean;
}

export type GetJiraChangeImpactResult =
  | {
      ok: true;
      snapshot: StoredJiraChangeImpactSnapshot | null;
      syncHistory: JiraSyncRecord[];
      hasSourceChanges: boolean;
      detectedChanges: JiraSourceChangeDetail[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

export type AnalyzeJiraChangeImpactResult =
  | {
      ok: true;
      snapshot: StoredJiraChangeImpactSnapshot;
      syncHistory: JiraSyncRecord[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

export interface DecideJiraImpactProposalRequest extends PrdTargetRequest {
  snapshotId: string;
  proposalId: string;
  decision: 'approved' | 'rejected';
}

export type DecideJiraImpactProposalResult =
  | {
      ok: true;
      snapshot: StoredJiraChangeImpactSnapshot;
      syncHistory: JiraSyncRecord[];
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

export interface ApplyApprovedJiraUpdatesRequest extends PrdTargetRequest {
  snapshotId: string;
  proposalIds?: string[];
  forceOverwriteOnConflict?: boolean;
}

export type ApplyApprovedJiraUpdatesResult =
  | {
      ok: true;
      snapshot: StoredJiraChangeImpactSnapshot;
      syncHistory: JiraSyncRecord[];
      appliedCount: number;
      conflictCount: number;
      failedCount: number;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: JiraError;
      context: ConfluencePageContext | null;
    };

// ============================================================================
// PRD Execution Map — Interactive Requirement Traceability Graph Types
// ============================================================================

export type ExecutionGraphStageId =
  | 'source-prd'
  | 'requirements'
  | 'intelligence'
  | 'specifications'
  | 'publications'
  | 'jira';

export type ExecutionGraphGroupId =
  | 'requirements'
  | 'intelligence'
  | 'spec-engineering'
  | 'spec-design'
  | 'spec-qa'
  | 'publications'
  | 'jira';

export type ExecutionGraphNodeType =
  | 'prd'
  | 'group'
  | 'requirement'
  | 'finding'
  | 'clarification'
  | 'spec_item'
  | 'publication'
  | 'jira_item';

export type ExecutionGraphEdgeRelation =
  | 'extracted_from'
  | 'identified_by'
  | 'clarified_by'
  | 'specified_by'
  | 'related_eng_item'
  | 'validates_ac'
  | 'published_as'
  | 'implemented_by'
  | 'parent_of'
  | 'depends_on';

export type ExecutionGraphEdgeConfidence =
  | 'confirmed'
  | 'suggested'
  | 'dependency';

export type ExecutionGraphStageHealth = 'ready' | 'empty' | 'unavailable';

export type ExecutionGraphNodeTone =
  | 'neutral'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger'
  | 'discovery';

export type ExecutionGraphNodeStatus =
  | 'current'
  | 'up_to_date'
  | 'pending'
  | 'draft'
  | 'in_review'
  | 'approved'
  | 'published'
  | 'update_available'
  | 'publishing'
  | 'resolved'
  | 'accepted'
  | 'dismissed'
  | 'open'
  | 'needs_review'
  | 'stale'
  | 'failed'
  | 'not_published'
  | 'not_created'
  | 'missing_coverage'
  | 'unavailable';

export interface ExecutionGraphNodeCounts {
  findings?: number;
  specs?: number;
  engineeringSpecs?: number;
  designSpecs?: number;
  qaSpecs?: number;
  clarifications?: number;
  publications?: number;
  jiraItems?: number;
  upstream?: number;
  downstream?: number;
}

export interface ExecutionGraphNode {
  id: string;
  nodeType: ExecutionGraphNodeType;
  stage: ExecutionGraphStageId;
  groupId?: ExecutionGraphGroupId;
  code?: string;
  title: string;
  subtitle?: string;
  lens?: TeamLensId;
  status: ExecutionGraphNodeStatus;
  statusLabel: string;
  statusTone: ExecutionGraphNodeTone;
  freshness?: WorkflowFreshnessStatus;
  isStale: boolean;
  needsReview: boolean;
  hasMissingCoverage: boolean;
  coverageWarnings: string[];
  evidenceClassification?: EngineeringEvidenceClassification;
  extractionEvidence?: EvidenceClassification;
  requirementCategory?: RequirementCategory;
  requirementPriority?: RequirementPriority;
  severity?: FindingSeverity;
  findingCategory?: FindingCategory;
  findingStatus?: FindingStatus;
  findingConfidence?: FindingConfidence;
  evidenceVerification?: FindingEvidenceVerification;
  clarificationStatus?: ClarificationApprovalStatus;
  specSectionKey?: string;
  isEdited?: boolean;
  recommendationDecision?: RecommendationDecisionStatus;
  reviewStatus?: EngineeringReviewStatus;
  publicationStatus?: ConfluencePublicationStatus;
  publishedPageId?: string;
  publishedPageVersion?: number;
  jiraIssueKey?: string;
  jiraWorkItemKind?: JiraWorkItemKind;
  jiraIssueTypeName?: string;
  jiraCreationStatus?: WorkItemJiraCreationStatus;
  jiraStatus?: string;
  jiraStatusCategory?: 'new' | 'indeterminate' | 'done' | 'unknown';
  jiraAssignee?: string;
  jiraPriority?: string;
  jiraCoverageState?: RequirementJiraCoverageState;
  isActiveOrTerminalJira?: boolean;
  isPlannedOnly?: boolean;
  isHistoricalPlanMapping?: boolean;
  deliveryPlanId?: string;
  sourceSpecVersion?: number;
  sourcePrdVersion?: number;
  updatedAt?: string;
  externalUrl?: string;
  targetSection: WorkspaceSectionId;
  targetRefId?: string;
  targetSubTab?: 'overview' | 'delivery-plan' | 'traceability' | 'change-impact';
  counts: ExecutionGraphNodeCounts;
  previewText?: string;
}

export interface ExecutionGraphEdge {
  id: string;
  source: string;
  target: string;
  relation: ExecutionGraphEdgeRelation;
  confidence: ExecutionGraphEdgeConfidence;
  isWarning: boolean;
  warningReason?: string;
  sourceGroupId?: ExecutionGraphGroupId;
  targetGroupId?: ExecutionGraphGroupId;
  lens?: TeamLensId;
  isCrossLens?: boolean;
  label?: string;
}

export interface ExecutionGraphGroup {
  id: ExecutionGraphGroupId;
  stage: ExecutionGraphStageId;
  title: string;
  subtitle?: string;
  lens?: TeamLensId;
  totalCount: number;
  memberIds: string[];
  statusCounts: Record<string, number>;
  warningCount: number;
  stageHealth: ExecutionGraphStageHealth;
  emptyReason?: string;
  reviewStatus?: EngineeringReviewStatus;
  publicationStatus?: ConfluencePublicationStatus;
  isStale?: boolean;
}

export interface ExecutionGraphSummaryMetrics {
  totalRequirements: number;
  openFindings: number;
  totalFindings: number;
  approvedTeamSpecs: number;
  totalTeamSpecsGenerated: number;
  publishedPages: number;
  totalSpecLenses: number;
  jiraWorkItemsCreated: number;
  jiraPlannedItemsNotCreated: number;
  requirementsMappedToJira: number;
  requirementsPartiallyMappedToJira: number;
  requirementsNotMappedToJira: number;
  requirementsNeedsReviewJira: number;
  requirementsMissingSpecCoverage: number;
  requirementsMissingQaCoverage: number;
  staleSpecsCount: number;
  unpublishedSpecsCount: number;
  approvedSpecsWithoutJiraCount: number;
  unmappedJiraIssuesCount: number;
  hasSourceChanges: boolean;
}

export interface ExecutionGraphUnavailableStage {
  stage: ExecutionGraphStageId;
  key: string;
  message: string;
  retryable: boolean;
}

export interface ExecutionGraphSourceChangeSummary {
  hasSourceChanges: boolean;
  baselinePageVersion?: number;
  currentPageVersion: number;
  sourceChanges: JiraSourceChangeDetail[];
  affectedRequirementIds: string[];
  pendingProposalsCount: number;
  analyzedAt?: string;
}

export interface PrdExecutionGraph {
  schemaVersion: '1.0';
  pageId: string;
  pageTitle: string;
  pageVersion: number;
  pageStatus: string;
  space: {
    id: string;
    key?: string;
    name?: string;
  };
  sourceWebUrl?: string;
  sourceUpdatedAt?: string;
  sourceRetrievedAt: string;
  extractionId: string | null;
  intelligenceAnalysisId: string | null;
  hasAnalysis: boolean;
  hasIntelligence: boolean;
  hasAnyTeamSpec: boolean;
  hasJiraProject: boolean;
  hasDeliveryPlan: boolean;
  isPartial: boolean;
  refreshedAt: string;
  unavailableStages: ExecutionGraphUnavailableStage[];
  stageHealth: Record<ExecutionGraphStageId, ExecutionGraphStageHealth>;
  summary: ExecutionGraphSummaryMetrics;
  sourceImpact: ExecutionGraphSourceChangeSummary;
  groups: ExecutionGraphGroup[];
  nodes: ExecutionGraphNode[];
  edges: ExecutionGraphEdge[];
  unrepresentableRelationships: string[];
}

export type GetPrdExecutionGraphResult =
  | {
      ok: true;
      graph: PrdExecutionGraph;
      context: ConfluencePageContext | null;
    }
  | {
      ok: false;
      error: ConfluencePageError;
      context: ConfluencePageContext | null;
    };

// ============================================================================
// Application Settings, AI Model Configuration & Usage Dashboard Types
// ============================================================================

export type AiSettingsErrorCode =
  | 'INVALID_MODEL'
  | 'MISSING_USER_CONTEXT'
  | 'STORAGE_ERROR';

export interface AiSettingsError {
  code: AiSettingsErrorCode;
  message: string;
  retryable: boolean;
}

export interface AiSettingsState {
  providerId: AIProviderId;
  providerLabel: string;
  isMock: boolean;
  isApiKeyConfigured: boolean;
  selectedModel: SupportedGeminiModelId;
  defaultModel: SupportedGeminiModelId;
  isUsingDefault: boolean;
  canPersist: boolean;
  updatedAt?: string;
  supportedModels: ReadonlyArray<SupportedAiModelOption>;
}

export type GetAiSettingsResult =
  | {
      ok: true;
      settings: AiSettingsState;
    }
  | {
      ok: false;
      error: AiSettingsError;
    };

export interface SaveAiSettingsRequest {
  model: string;
}

export type SaveAiSettingsResult =
  | {
      ok: true;
      settings: AiSettingsState;
    }
  | {
      ok: false;
      error: AiSettingsError;
    };

export interface AiUsageCounters {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  requestsWithTokenMetadata: number;
  requestsWithoutTokenMetadata: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  thoughtsTokens: number;
}

export interface AiUsageBreakdownEntry extends AiUsageCounters {
  key: string;
  label: string;
}

export interface AiUsagePeriodSummary {
  periodId: string;
  label: string;
  totals: AiUsageCounters;
  byModel: AiUsageBreakdownEntry[];
  byFeature: AiUsageBreakdownEntry[];
}

export interface AiUsageRecentEvent {
  timestamp: string;
  feature: AiFeatureId | string;
  model: string;
  success: boolean;
  errorCode?: string;
  tokenMetadataAvailable: boolean;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  thoughtsTokens?: number;
}

export interface AiUsageDashboardData {
  schemaVersion: '1.0';
  currentMonthId: string;
  updatedAt?: string;
  allTime: AiUsagePeriodSummary;
  months: AiUsagePeriodSummary[];
  recentEvents: AiUsageRecentEvent[];
}

export type GetAiUsageDashboardResult =
  | {
      ok: true;
      usage: AiUsageDashboardData;
    }
  | {
      ok: false;
      error: {
        code: 'STORAGE_ERROR';
        message: string;
        retryable: boolean;
      };
    };
