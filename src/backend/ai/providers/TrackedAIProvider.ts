import type { AiFeatureId } from '../../../shared/aiModels';
import {
  aiUsageRepository,
  type RecordAiUsageEventInput,
} from '../../repositories/AIUsageRepository';
import {
  AIProviderError,
  type AIProvider,
  type AIRequest,
  type AIResponse,
} from './AIProvider';

export interface AIUsageTracker {
  record(event: RecordAiUsageEventInput): Promise<void>;
}

export const defaultAIUsageTracker: AIUsageTracker = {
  async record(event: RecordAiUsageEventInput): Promise<void> {
    try {
      await aiUsageRepository.recordUsageEvent(event);
    } catch (error) {
      console.error('[TrackedAIProvider] Failed to record AI usage telemetry', {
        feature: event.feature,
        model: event.model,
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
    }
  },
};

export interface TrackedAIProviderContext {
  feature?: AiFeatureId | string;
  jobRunId?: string;
}

/**
 * Wraps an AIProvider to capture logical request outcomes and actual token
 * usage at the provider boundary (avoiding double-counting internal HTTP retries
 * and skipping mock providers).
 */
export class TrackedAIProvider implements AIProvider {
  readonly id;
  readonly model;
  readonly isMock;

  private callCounter = 0;

  constructor(
    private readonly inner: AIProvider,
    private readonly tracker: AIUsageTracker,
    private readonly context: TrackedAIProviderContext = {},
  ) {
    this.id = inner.id;
    this.model = inner.model;
    this.isMock = inner.isMock;
  }

  async generateStructuredOutput(request: AIRequest): Promise<AIResponse> {
    this.callCounter += 1;
    const feature = request.feature ?? this.context.feature ?? 'unknown';
    const requestKey =
      request.requestKey ??
      (this.context.jobRunId
        ? `${this.context.jobRunId}:${feature}:${this.callCounter}`
        : undefined);

    try {
      const response = await this.inner.generateStructuredOutput(request);
      if (!this.inner.isMock && !response.metadata.isMock) {
        await this.tracker.record({
          requestKey,
          feature,
          model: response.metadata.model,
          success: true,
          usage: response.metadata.usage,
        });
      }
      return response;
    } catch (error) {
      if (!this.inner.isMock) {
        const errorCode =
          error instanceof AIProviderError ? error.code : 'AI_UNAVAILABLE';
        await this.tracker.record({
          requestKey,
          feature,
          model: this.inner.model,
          success: false,
          errorCode,
        });
      }
      throw error;
    }
  }
}
