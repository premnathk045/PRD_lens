import type {
  AIProviderId,
  ConfluencePageData,
  EngineeringClarification,
  EngineeringEvidenceClassification,
  EngineeringSpecificationDocument,
  EngineeringSpecSectionKey,
  EngineeringSpecValidationSummary,
  ExtractionUsageMetadata,
  FindingSeverity,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../../types/index';

export interface RawEngineeringSourceEvidence {
  quote: string;
  section?: string;
  requirementId?: string;
}

export interface RawEngineeringSpecItem {
  section: EngineeringSpecSectionKey;
  title: string;
  description: string;
  evidenceClassification: EngineeringEvidenceClassification;
  relatedRequirementIds: string[];
  relatedFindingIds: string[];
  sourceEvidence: RawEngineeringSourceEvidence[];
  rationale?: string;
  clarificationIds?: string[];
  originalRequirementId?: string;
  expectedBehaviour?: string;
  implementationNotes?: string;
  subCategory?: string;
  targetMetric?: string;
  missingTargetNote?: string;
  componentStatus?: 'existing' | 'proposed';
  responsibility?: string;
  confirmedConstraint?: string;
  recommendedApproach?: string;
  operation?: string;
  purpose?: string;
  resourceOrEntity?: string;
  inputConsiderations?: string;
  outputConsiderations?: string;
  authRequirements?: string;
  errorScenarios?: string[];
  contractStatus?: 'confirmed_in_prd' | 'requires_api_design';
  entityName?: string;
  importantAttributes?: string[];
  relationships?: string[];
  dataOwnership?: string;
  validationRequirements?: string[];
  lifecycleConsiderations?: string;
  retentionAndDeletion?: string;
  sensitiveDataConsiderations?: string;
  modellingStatus?: 'source_supported' | 'proposed_modelling';
  triggerOrCondition?: string;
  expectedOutcome?: string;
  unresolvedDecision?: string;
  recoveryStrategy?: string;
  systemName?: string;
  informationExchanged?: string;
  communicationDirection?: 'inbound' | 'outbound' | 'bidirectional' | 'unspecified';
  knownConstraints?: string[];
  unresolvedQuestions?: string[];
  dependencyType?: 'explicit' | 'derived' | 'recommended' | 'unresolved';
  dependencyTarget?: string;
  technicalConsequence?: string;
  severityOrPriority?: FindingSeverity;
  suggestedMitigation?: string;
  question?: string;
  whyItMatters?: string;
  blocksImplementation?: boolean;
  approvalStatus?: 'grounded_in_source' | 'candidate_requires_approval';
  gapIdentified?: string;
}

export interface RawNotApplicableRequirementHint {
  requirementId: string;
  reason: string;
}

export interface RawEngineeringSpecPayload {
  executiveSummary: string;
  featureOverview: string;
  productBehaviourToImplement: string[];
  majorEngineeringConsiderations: string[];
  knownTechnicalUnknowns: string[];
  items: RawEngineeringSpecItem[];
  notApplicableRequirements?: RawNotApplicableRequirementHint[];
}

import type { AIProviderRequestOptions } from '../services/AIProviderFactory';

export interface EngineeringSpecServiceInput {
  savedExtraction: StoredPrdAnalysis;
  savedIntelligence: StoredRequirementsIntelligence;
  page?: ConfluencePageData;
  clarifications?: EngineeringClarification[];
  previousSpecification?: StoredEngineeringSpecification | null;
  acknowledgeUnresolvedRisks?: boolean;
  aiOptions?: AIProviderRequestOptions;
}

export interface EngineeringSpecServiceOutput {
  specificationId: string;
  extractionId: string;
  intelligenceAnalysisId: string;
  document: EngineeringSpecificationDocument;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  usage?: ExtractionUsageMetadata;
  batchCount: number;
  previousSpecificationId?: string;
  acknowledgedUnresolvedRisks: boolean;
  validationSummary: EngineeringSpecValidationSummary;
}
