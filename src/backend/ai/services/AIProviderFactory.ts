import type { AIProviderId } from '../../types/index';
import type { AIProvider } from '../providers/AIProvider';
import {
  DEFAULT_GEMINI_MODEL,
  GeminiProvider,
  type HttpFetch,
} from '../providers/GeminiProvider';
import { MOCK_AI_MODEL_ID, MockAIProvider } from '../providers/MockAIProvider';

export interface AIProviderConfiguration {
  providerId: AIProviderId;
  model: string;
  hasApiKey: boolean;
  isMock: boolean;
}

export interface AIProviderFactoryOptions {
  env?: Record<string, string | undefined>;
  httpFetch?: HttpFetch;
  timeoutMs?: number;
  maxRetries?: number;
}

export interface AIProviderFactory {
  getConfiguration(): AIProviderConfiguration;
  createProvider(): AIProvider;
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

export function createAIProviderFactory(
  options: AIProviderFactoryOptions = {},
): AIProviderFactory {
  const getEnv = () => options.env ?? process.env;

  function getConfiguration(): AIProviderConfiguration {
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

    const model = (env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
    const apiKey = (env.GEMINI_API_KEY ?? '').trim();

    return {
      providerId: 'gemini',
      model,
      hasApiKey: apiKey.length > 0,
      isMock: false,
    };
  }

  function createProvider(): AIProvider {
    const env = getEnv();
    const providerId = parseProviderId(env.AI_PROVIDER);

    if (providerId === 'mock') {
      return new MockAIProvider();
    }

    const model = (env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
    const apiKey = (env.GEMINI_API_KEY ?? '').trim();

    return new GeminiProvider({
      apiKey,
      model,
      httpFetch: options.httpFetch,
      timeoutMs: options.timeoutMs,
      maxRetries: options.maxRetries,
    });
  }

  return {
    getConfiguration,
    createProvider,
  };
}

export const defaultAIProviderFactory = createAIProviderFactory();
