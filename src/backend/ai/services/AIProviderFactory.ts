import {
  normalizeSupportedGeminiModel,
  SUPPORTED_GEMINI_MODELS,
  type AiFeatureId,
} from '../../../shared/aiModels';
import type { AIProviderId } from '../../types/index';
import { AIProviderError, type AIProvider } from '../providers/AIProvider';
import {
  DEFAULT_GEMINI_MODEL,
  GeminiProvider,
  type HttpFetch,
} from '../providers/GeminiProvider';
import { MOCK_AI_MODEL_ID, MockAIProvider } from '../providers/MockAIProvider';
import {
  defaultAIUsageTracker,
  TrackedAIProvider,
  type AIUsageTracker,
} from '../providers/TrackedAIProvider';

export interface AIProviderConfiguration {
  providerId: AIProviderId;
  model: string;
  hasApiKey: boolean;
  isMock: boolean;
}

export interface AIProviderRequestOptions {
  model?: string;
  feature?: AiFeatureId | string;
  accountId?: string;
  jobRunId?: string;
}

export interface AIProviderFactoryOptions {
  env?: Record<string, string | undefined>;
  httpFetch?: HttpFetch;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  usageTracker?: AIUsageTracker | null;
}

export interface AIProviderFactory {
  getConfiguration(
    requestOptions?: AIProviderRequestOptions,
  ): AIProviderConfiguration;
  createProvider(requestOptions?: AIProviderRequestOptions): AIProvider;
}

function parseProviderId(rawValue: string | undefined): AIProviderId {
  const normalized = (rawValue ?? 'gemini').trim().toLowerCase();
  if (normalized === 'gemini' || normalized === 'mock') {
    return normalized;
  }
  throw new Error(
    `Unsupported AI_PROVIDER "${rawValue}". Expected "gemini" or "mock".`,
  );
}

function resolveGeminiModel(
  env: Record<string, string | undefined>,
  requestedModel?: string,
): string {
  if (requestedModel !== undefined) {
    const validated = normalizeSupportedGeminiModel(requestedModel);
    if (!validated) {
      throw new AIProviderError({
        code: 'INVALID_MODEL',
        provider: 'gemini',
        retryable: false,
        message: `Selected Gemini model "${requestedModel}" is not in the supported allowlist (${SUPPORTED_GEMINI_MODELS.join(', ')}).`,
      });
    }
    return validated;
  }

  const envModel = (env.GEMINI_MODEL ?? '').trim();
  if (envModel.length > 0) {
    return envModel;
  }
  return DEFAULT_GEMINI_MODEL;
}

export function createAIProviderFactory(
  options: AIProviderFactoryOptions = {},
): AIProviderFactory {
  const getEnv = () => options.env ?? process.env;

  function getConfiguration(
    requestOptions?: AIProviderRequestOptions,
  ): AIProviderConfiguration {
    const env = getEnv();
    const providerId = parseProviderId(env.AI_PROVIDER);

    if (providerId === 'mock') {
      return {
        providerId: 'mock',
        model: MOCK_AI_MODEL_ID,
        hasApiKey: true,
        isMock: true,
      };
    }

    const model = resolveGeminiModel(env, requestOptions?.model);
    const apiKey = (env.GEMINI_API_KEY ?? '').trim();

    return {
      providerId: 'gemini',
      model,
      hasApiKey: apiKey.length > 0,
      isMock: false,
    };
  }

  function createProvider(
    requestOptions?: AIProviderRequestOptions,
  ): AIProvider {
    const env = getEnv();
    const providerId = parseProviderId(env.AI_PROVIDER);

    let provider: AIProvider;
    if (providerId === 'mock') {
      provider = new MockAIProvider();
    } else {
      const model = resolveGeminiModel(env, requestOptions?.model);
      const apiKey = (env.GEMINI_API_KEY ?? '').trim();

      provider = new GeminiProvider({
        apiKey,
        model,
        httpFetch: options.httpFetch,
        timeoutMs: options.timeoutMs,
        maxRetries: options.maxRetries,
        retryDelayMs: options.retryDelayMs,
      });
    }

    if (options.usageTracker && !provider.isMock) {
      return new TrackedAIProvider(provider, options.usageTracker, {
        feature: requestOptions?.feature,
        jobRunId: requestOptions?.jobRunId,
      });
    }

    return provider;
  }

  return {
    getConfiguration,
    createProvider,
  };
}

export const defaultAIProviderFactory = createAIProviderFactory({
  usageTracker: defaultAIUsageTracker,
});
