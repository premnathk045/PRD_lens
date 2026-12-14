/**
 * Shared TypeScript contracts used across the PRD Lenses Forge backend and frontend.
 */

export const GLOBAL_PAGE_MODULE_KEY = 'prd-lenses-global-page' as const;
export const CONTENT_ACTION_MODULE_KEY = 'prd-lenses-content-action' as const;

export type CapabilityStage = 'placeholder' | 'active';

export type WorkspaceSectionId =
  | 'overview'
  | 'current-prd'
  | 'requirements'
  | 'intelligence'
  | 'team-lenses'
  | 'publications';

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

export type WorkflowFreshnessStatus =
  | 'up_to_date'
  | 'stale'
  | 'not_started'
  | 'empty_source';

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
    publication: ConfluencePublicationStatus;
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
  engineeringSpec: {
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
    pageVersion?: number;
    lastUpdatedAt?: string;
  };
  publication: {
    status: ConfluencePublicationStatus;
    eligible: boolean;
    publishedPageId?: string;
    publishedPageTitle?: string;
    publishedPageUrl?: string;
    publishedPageVersion?: number;
    lastPublishedAt?: string;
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
  publicationStatus?: ConfluencePublicationStatus;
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

export type PrdLensesResolverDefs = {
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
  lens: 'engineering';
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
