import type {
  AiFeatureId,
  AIProviderId,
  ExtractionErrorCode,
  ExtractionUsageMetadata,
} from '../../types/index';

export interface AIRequest {
  systemInstruction: string;
  userPrompt: string;
  responseJsonSchema: Record<string, unknown>;
  /**
   * Optional request timeout override in milliseconds.
   */
  timeoutMs?: number;
  /**
   * Workflow/feature identifier for usage attribution.
   */
  feature?: AiFeatureId | string;
  /**
   * Optional idempotency key to prevent duplicate usage counting across retries.
   */
  requestKey?: string;
}

export interface AIResponseMetadata {
  provider: AIProviderId;
  model: string;
  isMock: boolean;
  usage?: ExtractionUsageMetadata;
  finishReason?: string;
}

export interface AIResponse {
  rawText: string;
  parsedJson: unknown;
  metadata: AIResponseMetadata;
}

export class AIProviderError extends Error {
  readonly code: ExtractionErrorCode;
  readonly provider: AIProviderId;
  readonly retryable: boolean;
  readonly httpStatus?: number;

  constructor(params: {
    code: ExtractionErrorCode;
    message: string;
    provider: AIProviderId;
    retryable: boolean;
    httpStatus?: number;
  }) {
    super(params.message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'AIProviderError';
    this.code = params.code;
    this.provider = params.provider;
    this.retryable = params.retryable;
    this.httpStatus = params.httpStatus;
  }
}

export interface AIProvider {
  readonly id: AIProviderId;
  readonly model: string;
  readonly isMock: boolean;
  generateStructuredOutput(request: AIRequest): Promise<AIResponse>;
}
