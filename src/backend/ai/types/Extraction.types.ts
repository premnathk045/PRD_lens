import type {
  ConfluencePageData,
  EvidenceClassification,
  ExtractedPrdDocument,
  ExtractionUsageMetadata,
  RequirementCategory,
  RequirementConfidence,
  RequirementPriority,
  AIProviderId,
} from '../../types/index';

export interface RawExtractedRequirement {
  id?: string;
  type: RequirementCategory;
  title: string;
  description: string;
  sourceEvidence: {
    quote: string;
    section?: string;
  };
  evidenceClassification: EvidenceClassification;
  priority: RequirementPriority;
  confidence: RequirementConfidence;
}

export interface RawExtractionPayload {
  executiveSummary: string;
  problemStatement: string;
  objectives: string[];
  personas: string[];
  requirements: RawExtractedRequirement[];
  constraints: string[];
  assumptions: string[];
  successMetrics: string[];
  acceptanceCriteria: string[];
  integrations: string[];
  outOfScope: string[];
}

export interface PrdSectionChunk {
  index: number;
  heading: string;
  text: string;
  estimatedChars: number;
}

export interface ExtractionServiceOutput {
  extraction: ExtractedPrdDocument;
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  analyzedAt: string;
  usage?: ExtractionUsageMetadata;
  chunkCount: number;
}

export interface ExtractionServiceInput {
  page: ConfluencePageData;
}
