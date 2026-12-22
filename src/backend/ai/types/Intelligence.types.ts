import type {
  AIProviderId,
  ConfluencePageData,
  ExtractionUsageMetadata,
  FindingCategory,
  FindingConfidence,
  FindingSeverity,
  RequirementsIntelligenceDocument,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
  IntelligenceValidationSummary,
} from '../../types/index';

export interface RawFindingSourceEvidence {
  quote: string;
  section?: string;
  requirementId?: string;
}

export interface RawIntelligenceFinding {
  category: FindingCategory;
  title: string;
  description: string;
  whyItMatters: string;
  possibleInterpretations?: string[];
  severity: FindingSeverity;
  confidence: FindingConfidence;
  relatedRequirementIds: string[];
  sourceEvidence: RawFindingSourceEvidence[];
  impact: string;
  recommendation: string;
  clarificationQuestion: string;
}

export interface RawIntelligencePayload {
  overview: string;
  findings: RawIntelligenceFinding[];
}

import type { AIProviderRequestOptions } from '../services/AIProviderFactory';

export interface IntelligenceServiceInput {
  savedExtraction: StoredPrdAnalysis;
  page?: ConfluencePageData;
  previousAnalysis?: StoredRequirementsIntelligence | null;
  aiOptions?: AIProviderRequestOptions;
}

export interface IntelligenceServiceOutput {
  analysisId: string;
  extractionId: string;
  document: RequirementsIntelligenceDocument;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  usage?: ExtractionUsageMetadata;
  batchCount: number;
  previousAnalysisId?: string;
  validationSummary: IntelligenceValidationSummary;
}
