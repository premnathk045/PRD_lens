import type {
  AIProviderId,
  ConfluencePageData,
  DesignDependencyCategory,
  DesignJourneyStep,
  DesignPersonaReference,
  DesignScreenUiElement,
  DesignSpecificationDocument,
  DesignSpecSectionKey,
  DesignUiStateType,
  DesignUxCategory,
  EngineeringClarification,
  EngineeringSpecValidationSummary,
  ExtractionUsageMetadata,
  FindingSeverity,
  LensEvidenceClassification,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../../types/index';
import type {
  RawEngineeringSourceEvidence,
  RawNotApplicableRequirementHint,
} from './EngineeringSpecification.types';

export interface RawDesignSpecItem {
  section: DesignSpecSectionKey;
  title: string;
  description: string;
  evidenceClassification: LensEvidenceClassification;
  relatedRequirementIds: string[];
  relatedFindingIds: string[];
  relatedEngineeringItemIds?: string[];
  sourceEvidence: RawEngineeringSourceEvidence[];
  rationale?: string;
  clarificationIds?: string[];
  // userJourneys
  journeyName?: string;
  personaOrRole?: string;
  userGoal?: string;
  entryPoint?: string;
  steps?: DesignJourneyStep[];
  expectedOutcome?: string;
  potentialFrictionPoints?: string[];
  // screenRequirements
  screenName?: string;
  purpose?: string;
  primaryUserActions?: string[];
  requiredUiElements?: DesignScreenUiElement[];
  importantInteractions?: string[];
  dependenciesOnOtherScreens?: string[];
  // uiStatesAndInteractions
  stateType?: DesignUiStateType;
  screenOrFeature?: string;
  triggerCondition?: string;
  expectedUiBehaviour?: string;
  userFeedback?: string;
  // uxAndAccessibilityConsiderations
  uxCategory?: DesignUxCategory;
  guidance?: string;
  // designDependencies
  dependencyCategory?: DesignDependencyCategory;
  dependencyTarget?: string;
  impactIfDelayed?: string;
  // openDesignQuestions
  question?: string;
  reasonItMatters?: string;
  potentialImpactIfUnresolved?: string;
  suggestedOwner?: string;
  priority?: FindingSeverity;
}

export interface RawDesignSpecPayload {
  executiveSummary: string;
  designObjective: string;
  userProblem: string;
  targetPersonas: DesignPersonaReference[];
  primaryUxObjectives: string[];
  keyDesignConsiderations: string[];
  missingPersonaQuestion?: string;
  items: RawDesignSpecItem[];
  notApplicableRequirements?: RawNotApplicableRequirementHint[];
}

import type { AIProviderRequestOptions } from '../services/AIProviderFactory';

export interface DesignSpecServiceInput {
  savedExtraction: StoredPrdAnalysis;
  savedIntelligence: StoredRequirementsIntelligence;
  page?: ConfluencePageData;
  savedEngineeringSpec?: StoredEngineeringSpecification | null;
  clarifications?: EngineeringClarification[];
  previousSpecification?: StoredDesignSpecification | null;
  aiOptions?: AIProviderRequestOptions;
}

export interface DesignSpecServiceOutput {
  specificationId: string;
  specificationVersion: number;
  extractionId: string;
  intelligenceAnalysisId: string;
  engineeringSpecificationId?: string;
  document: DesignSpecificationDocument;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  usage?: ExtractionUsageMetadata;
  batchCount: number;
  previousSpecificationId?: string;
  validationSummary: EngineeringSpecValidationSummary;
}
