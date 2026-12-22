import { fetch as forgeFetch } from '@forge/api';
import {
  DEFAULT_GEMINI_MODEL,
  GEMINI_FLASH_LITE_MODEL,
} from '../../../shared/aiModels';
import type { ExtractionUsageMetadata } from '../../types/index';
import {
  AIProviderError,
  type AIProvider,
  type AIRequest,
  type AIResponse,
} from './AIProvider';

export { DEFAULT_GEMINI_MODEL, GEMINI_FLASH_LITE_MODEL };
export const GEMINI_API_BASE_URL =
  'https://generativelanguage.googleapis.com/v1beta/models';

const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_RETRIES = 1;
const RETRY_DELAY_MS = 400;

export interface HttpResponseLike {
  ok: boolean;
  status: number;
  statusText: string;
  json: () => Promise<unknown>;
  text?: () => Promise<string>;
}

export type HttpFetch = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
) => Promise<HttpResponseLike>;

export interface GeminiProviderOptions {
  apiKey?: string;
  model?: string;
  httpFetch?: HttpFetch;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidModelIdentifier(model: string): boolean {
  const trimmed = model.trim();
  return (
    trimmed.length > 0 &&
    !/\s|[/?#\\]|\.\./.test(trimmed) &&
    /^[a-zA-Z0-9._-]+$/.test(trimmed)
  );
}

function extractGeminiErrorMessage(payload: unknown): string {
  if (!isRecord(payload)) {
    return '';
  }
  const errorObj = isRecord(payload.error) ? payload.error : payload;
  if (typeof errorObj.message === 'string') {
    return errorObj.message;
  }
  return '';
}

function extractGeminiErrorReason(payload: unknown): string {
  if (!isRecord(payload)) {
    return '';
  }
  const errorObj = isRecord(payload.error) ? payload.error : payload;
  if (Array.isArray(errorObj.details)) {
    for (const detail of errorObj.details) {
      if (isRecord(detail) && typeof detail.reason === 'string') {
        return detail.reason;
      }
    }
  }
  if (typeof errorObj.status === 'string') {
    return errorObj.status;
  }
  return '';
}

function isApiKeyError(status: number, payload: unknown): boolean {
  if (status === 401 || status === 403) {
    return true;
  }
  const reason = extractGeminiErrorReason(payload).toUpperCase();
  const message = extractGeminiErrorMessage(payload).toLowerCase();
  return (
    reason === 'API_KEY_INVALID' ||
    message.includes('api key not valid') ||
    message.includes('invalid api key') ||
    message.includes('api_key_invalid')
  );
}

function isModelError(status: number, payload: unknown): boolean {
  if (status === 404) {
    return true;
  }
  const message = extractGeminiErrorMessage(payload).toLowerCase();
  return (
    message.includes('model') &&
    (message.includes('not found') ||
      message.includes('not supported') ||
      message.includes('invalid'))
  );
}

function parseUsageMetadata(
  rawUsage: unknown,
): ExtractionUsageMetadata | undefined {
  if (!isRecord(rawUsage)) {
    return undefined;
  }

  const usage: ExtractionUsageMetadata = {};
  if (
    typeof rawUsage.promptTokenCount === 'number' &&
    Number.isFinite(rawUsage.promptTokenCount) &&
    rawUsage.promptTokenCount >= 0
  ) {
    usage.inputTokens = rawUsage.promptTokenCount;
  }
  if (
    typeof rawUsage.candidatesTokenCount === 'number' &&
    Number.isFinite(rawUsage.candidatesTokenCount) &&
    rawUsage.candidatesTokenCount >= 0
  ) {
    usage.outputTokens = rawUsage.candidatesTokenCount;
  }
  if (
    typeof rawUsage.totalTokenCount === 'number' &&
    Number.isFinite(rawUsage.totalTokenCount) &&
    rawUsage.totalTokenCount >= 0
  ) {
    usage.totalTokens = rawUsage.totalTokenCount;
  }
  if (
    typeof rawUsage.thoughtsTokenCount === 'number' &&
    Number.isFinite(rawUsage.thoughtsTokenCount) &&
    rawUsage.thoughtsTokenCount >= 0
  ) {
    usage.thoughtsTokens = rawUsage.thoughtsTokenCount;
  }

  return Object.keys(usage).length > 0 ? usage : undefined;
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' ||
      error.message.toLowerCase().includes('aborted') ||
      error.message.toLowerCase().includes('timeout'))
  );
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildGenerationConfig(
  model: string,
  responseJsonSchema: Record<string, unknown>,
): Record<string, unknown> {
  const config: Record<string, unknown> = {
    responseMimeType: 'application/json',
    responseJsonSchema,
  };

  // Gemini 3 Flash models default to MEDIUM thinking; LOW keeps structured
  // extraction responsive inside the 300-second async Forge consumer worker.
  if (model.startsWith('gemini-3') && !model.includes('flash-lite')) {
    config.thinkingConfig = {
      thinkingLevel: 'LOW',
    };
  }

  return config;
}

export class GeminiProvider implements AIProvider {
  readonly id = 'gemini' as const;
  readonly model: string;
  readonly isMock = false;

  private readonly apiKey: string;
  private readonly httpFetch: HttpFetch;
  private readonly defaultTimeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;

  constructor(options: GeminiProviderOptions = {}) {
    this.apiKey = (options.apiKey ?? '').trim();
    this.model = (options.model ?? DEFAULT_GEMINI_MODEL).trim();
    this.httpFetch = options.httpFetch ?? (forgeFetch as unknown as HttpFetch);
    this.defaultTimeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.retryDelayMs = options.retryDelayMs ?? RETRY_DELAY_MS;
  }

  async generateStructuredOutput(request: AIRequest): Promise<AIResponse> {
    if (!this.apiKey) {
      throw new AIProviderError({
        code: 'MISSING_API_KEY',
        provider: 'gemini',
        retryable: false,
        message:
          'Gemini API key is not configured on the Forge backend. Set GEMINI_API_KEY using Forge encrypted environment variables.',
      });
    }

    if (!isValidModelIdentifier(this.model)) {
      throw new AIProviderError({
        code: 'INVALID_MODEL',
        provider: 'gemini',
        retryable: false,
        message:
          'Configured Gemini model identifier is invalid. Check GEMINI_MODEL in Forge backend configuration.',
      });
    }

    const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(this.model)}:generateContent`;
    const timeoutMs = request.timeoutMs ?? this.defaultTimeoutMs;
    const payloadBody = JSON.stringify({
      systemInstruction: {
        parts: [{ text: request.systemInstruction }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: request.userPrompt }],
        },
      ],
      generationConfig: buildGenerationConfig(
        this.model,
        request.responseJsonSchema,
      ),
    });

    let lastError: AIProviderError | null = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        return await this.executeSingleAttempt(endpoint, payloadBody, timeoutMs);
      } catch (error) {
        const providerError =
          error instanceof AIProviderError
            ? error
            : new AIProviderError({
                code: 'AI_UNAVAILABLE',
                provider: 'gemini',
                retryable: true,
                message: 'Failed to communicate with Gemini API.',
              });

        lastError = providerError;

        const shouldRetry =
          providerError.retryable &&
          providerError.code !== 'AI_TIMEOUT' &&
          providerError.code !== 'EMPTY_AI_RESPONSE' &&
          providerError.code !== 'MALFORMED_AI_RESPONSE' &&
          attempt < this.maxRetries;

        if (!shouldRetry) {
          throw providerError;
        }

        const baseDelayMs =
          this.retryDelayMs > 0 && providerError.code === 'RATE_LIMIT_EXCEEDED'
            ? Math.max(this.retryDelayMs, 1_500)
            : this.retryDelayMs;
        await sleep(baseDelayMs * (attempt + 1));
      }
    }

    throw (
      lastError ??
      new AIProviderError({
        code: 'AI_UNAVAILABLE',
        provider: 'gemini',
        retryable: true,
        message: 'Gemini API request failed.',
      })
    );
  }

  private async executeSingleAttempt(
    endpoint: string,
    payloadBody: string,
    timeoutMs: number,
  ): Promise<AIResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response: HttpResponseLike;
    try {
      response = await this.httpFetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: payloadBody,
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timer);
      if (isAbortError(error)) {
        throw new AIProviderError({
          code: 'AI_TIMEOUT',
          provider: 'gemini',
          retryable: true,
          message:
            'The Gemini analysis request timed out before completing. Please try again or split very large PRDs.',
        });
      }
      console.error('[GeminiProvider] Network error reaching Gemini API', {
        model: this.model,
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
      throw new AIProviderError({
        code: 'AI_UNAVAILABLE',
        provider: 'gemini',
        retryable: true,
        message:
          'Unable to reach the Gemini API service. Check network connectivity and try again.',
      });
    } finally {
      clearTimeout(timer);
    }

    let responsePayload: unknown = null;
    try {
      responsePayload = await response.json();
    } catch {
      if (!response.ok) {
        throw this.mapHttpFailure(response.status, null);
      }
      throw new AIProviderError({
        code: 'MALFORMED_AI_RESPONSE',
        provider: 'gemini',
        retryable: true,
        httpStatus: response.status,
        message: 'Received an unreadable JSON envelope from the Gemini API.',
      });
    }

    if (!response.ok) {
      throw this.mapHttpFailure(response.status, responsePayload);
    }

    if (!isRecord(responsePayload)) {
      throw new AIProviderError({
        code: 'MALFORMED_AI_RESPONSE',
        provider: 'gemini',
        retryable: true,
        message: 'Unexpected Gemini API response structure.',
      });
    }

    const candidates = Array.isArray(responsePayload.candidates)
      ? responsePayload.candidates
      : [];

    const firstCandidate = isRecord(candidates[0]) ? candidates[0] : null;
    const finishReason =
      firstCandidate && typeof firstCandidate.finishReason === 'string'
        ? firstCandidate.finishReason
        : undefined;

    const content =
      firstCandidate && isRecord(firstCandidate.content)
        ? firstCandidate.content
        : null;
    const parts = content && Array.isArray(content.parts) ? content.parts : [];

    const rawText = parts
      .filter((part): part is Record<string, unknown> => isRecord(part))
      .map((part) => (typeof part.text === 'string' ? part.text : ''))
      .join('')
      .trim();

    if (!rawText) {
      throw new AIProviderError({
        code: 'EMPTY_AI_RESPONSE',
        provider: 'gemini',
        retryable: true,
        message:
          finishReason && finishReason !== 'STOP'
            ? `Gemini returned an empty response (finish reason: ${finishReason}).`
            : 'Gemini returned an empty response.',
      });
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      throw new AIProviderError({
        code: 'MALFORMED_AI_RESPONSE',
        provider: 'gemini',
        retryable: true,
        message:
          'Gemini returned output that was not valid JSON. Please retry the analysis.',
      });
    }

    const usage = parseUsageMetadata(responsePayload.usageMetadata);

    return {
      rawText,
      parsedJson,
      metadata: {
        provider: 'gemini',
        model: this.model,
        isMock: false,
        ...(usage ? { usage } : {}),
        ...(finishReason ? { finishReason } : {}),
      },
    };
  }

  private mapHttpFailure(
    status: number,
    payload: unknown,
  ): AIProviderError {
    const apiMessage = extractGeminiErrorMessage(payload);
    console.error('[GeminiProvider] Gemini API HTTP error', {
      model: this.model,
      status,
      reason: extractGeminiErrorReason(payload) || undefined,
      ...(apiMessage ? { detail: apiMessage.slice(0, 300) } : {}),
    });

    if (isApiKeyError(status, payload)) {
      return new AIProviderError({
        code: 'INVALID_API_KEY',
        provider: 'gemini',
        retryable: false,
        httpStatus: status,
        message:
          'Gemini API rejected the configured API key. Verify GEMINI_API_KEY in Forge encrypted environment variables.',
      });
    }

    if (isModelError(status, payload)) {
      return new AIProviderError({
        code: 'INVALID_MODEL',
        provider: 'gemini',
        retryable: false,
        httpStatus: status,
        message: `Configured Gemini model "${this.model}" was rejected or not found. Verify GEMINI_MODEL.`,
      });
    }

    if (status === 429) {
      return new AIProviderError({
        code: 'RATE_LIMIT_EXCEEDED',
        provider: 'gemini',
        retryable: true,
        httpStatus: 429,
        message:
          'Gemini API rate limit exceeded. Wait a moment and try analysing again.',
      });
    }

    const isServerOrTransient = status >= 500 || status === 408;
    return new AIProviderError({
      code: 'AI_UNAVAILABLE',
      provider: 'gemini',
      retryable: isServerOrTransient,
      httpStatus: status,
      message: `Gemini API returned HTTP ${status}.`,
    });
  }
}
