import type {
  AIProviderId,
  ConfluencePageData,
  EngineeringClarification,
  EngineeringSpecValidationSummary,
  ExtractionUsageMetadata,
  FindingSeverity,
  LensEvidenceClassification,
  QaEdgeCaseCategory,
  QaNonFunctionalCategory,
  QaQuestionGapCategory,
  QaSpecificationDocument,
  QaSpecSectionKey,
  QaVerificationMethod,
  RequirementPriority,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
} from '../../types/index';
import type {
  RawEngineeringSourceEvidence,
  RawNotApplicableRequirementHint,
} from './EngineeringSpecification.types';

export interface RawQaSpecItem {
  section: QaSpecSectionKey;
  title: string;
  description: string;
  evidenceClassification: LensEvidenceClassification;
  relatedRequirementIds: string[];
  relatedFindingIds: string[];
  relatedEngineeringItemIds?: string[];
  sourceEvidence: RawEngineeringSourceEvidence[];
  rationale?: string;
  clarificationIds?: string[];
  // acceptanceCriteria
  given?: string;
  when?: string;
  then?: string;
  priority?: RequirementPriority;
  verificationMethod?: QaVerificationMethod;
  isDerived?: boolean;
  // functionalTestScenarios & edgeCasesAndNegativeTests
  scenarioType?: 'positive' | 'negative';
  preconditions?: string[];
  testSteps?: string[];
  expectedResult?: string;
  relatedAcceptanceCriteriaIds?: string[];
  edgeCaseCategory?: QaEdgeCaseCategory;
  // validationAndErrorHandling
  validationTarget?: string;
  expectedErrorBehaviour?: string;
  recoveryPath?: string;
  dataConsistencyExpectation?: string;
  specSourceStatus?: 'explicit_in_prd' | 'recommended_validation';
  // nonFunctionalTesting
  nfrCategory?: QaNonFunctionalCategory;
  testFocus?: string;
  missingThresholdQuestion?: string;
  // regressionTesting
  affectedFeatureOrWorkflow?: string;
  reasonForImpact?: string;
  suggestedRegressionScenario?: string;
  // openQaQuestions
  question?: string;
  gapCategory?: QaQuestionGapCategory;
  impact?: string;
  questionPriority?: FindingSeverity;
  blocksTestDesign?: boolean;
}

export interface RawQaSpecPayload {
  executiveSummary: string;
  featureArea: string;
  testingObjectives: string[];
  scopeOfTesting: string[];
  outOfScopeForTesting: string[];
  keyQualityRisks: string[];
  relevantDependencies: string[];
  items: RawQaSpecItem[];
  insufficientInfoRequirements?: RawNotApplicableRequirementHint[];
}

import type { AIProviderRequestOptions } from '../services/AIProviderFactory';

export interface QaSpecServiceInput {
  savedExtraction: StoredPrdAnalysis;
  savedIntelligence: StoredRequirementsIntelligence;
  page?: ConfluencePageData;
  savedEngineeringSpec?: StoredEngineeringSpecification | null;
  clarifications?: EngineeringClarification[];
  previousSpecification?: StoredQaSpecification | null;
  aiOptions?: AIProviderRequestOptions;
}

export interface QaSpecServiceOutput {
  specificationId: string;
  specificationVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
  engineeringSpecificationId?: string;
  document: QaSpecificationDocument;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  usage?: ExtractionUsageMetadata;
  batchCount: number;
  previousSpecificationId?: string;
  validationSummary: EngineeringSpecValidationSummary;
}
