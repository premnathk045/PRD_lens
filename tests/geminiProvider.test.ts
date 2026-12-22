import assert from 'node:assert/strict';
import test from 'node:test';
import { AIProviderError } from '../src/backend/ai/providers/AIProvider';
import {
  DEFAULT_GEMINI_MODEL,
  GeminiProvider,
  type HttpFetch,
  type HttpResponseLike,
} from '../src/backend/ai/providers/GeminiProvider';
import { EXTRACTION_JSON_SCHEMA } from '../src/backend/ai/schemas/requirementsSchema';
import { createAIProviderFactory } from '../src/backend/ai/services/AIProviderFactory';

function createJsonResponse(status: number, body: unknown): HttpResponseLike {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    async json() {
      return body;
    },
  };
}

function createSampleValidJsonText(): string {
  return JSON.stringify({
    executiveSummary: 'Summary',
    problemStatement: 'Problem',
    objectives: ['Objective 1'],
    personas: ['PM'],
    requirements: [
      {
        type: 'functional',
        title: 'Notify users on ticket update',
        description:
          'Users should receive notifications when support tickets are updated.',
        sourceEvidence: {
          quote:
            'Users should receive notifications when support tickets are updated.',
          section: 'Notifications',
        },
        evidenceClassification: 'explicit',
        priority: 'unspecified',
        confidence: 'high',
      },
    ],
    constraints: [],
    assumptions: [],
    successMetrics: [],
    acceptanceCriteria: [],
    integrations: [],
    outOfScope: [],
  });
}

test('GeminiProvider sends structured output request and parses response + usageMetadata', async () => {
  let capturedUrl = '';
  let capturedHeaders: Record<string, string> | undefined;
  let capturedBody: Record<string, unknown> | undefined;

  const mockFetch: HttpFetch = async (url, init) => {
    capturedUrl = url;
    capturedHeaders = init?.headers;
    capturedBody = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;

    return createJsonResponse(200, {
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [{ text: createSampleValidJsonText() }],
          },
        },
      ],
      usageMetadata: {
        promptTokenCount: 412,
        candidatesTokenCount: 128,
        totalTokenCount: 540,
      },
    });
  };

  const provider = new GeminiProvider({
    apiKey: 'test-secret-key',
    model: DEFAULT_GEMINI_MODEL,
    httpFetch: mockFetch,
    maxRetries: 0,
  });

  const response = await provider.generateStructuredOutput({
    systemInstruction: 'Extract requirements.',
    userPrompt: 'PRD body here',
    responseJsonSchema: EXTRACTION_JSON_SCHEMA,
  });

  assert.equal(
    capturedUrl,
    `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent`,
  );
  assert.equal(capturedHeaders?.['x-goog-api-key'], 'test-secret-key');
  assert.equal(capturedHeaders?.['Content-Type'], 'application/json');

  const genConfig = capturedBody?.generationConfig as Record<string, unknown>;
  assert.equal(genConfig.responseMimeType, 'application/json');
  assert.ok(genConfig.responseJsonSchema);
  assert.deepEqual(genConfig.thinkingConfig, { thinkingLevel: 'LOW' });

  assert.equal(response.metadata.provider, 'gemini');
  assert.equal(response.metadata.model, DEFAULT_GEMINI_MODEL);
  assert.equal(response.metadata.isMock, false);
  assert.deepEqual(response.metadata.usage, {
    inputTokens: 412,
    outputTokens: 128,
    totalTokens: 540,
  });
});

test('GeminiProvider fails immediately with MISSING_API_KEY when key is absent', async () => {
  let called = false;
  const provider = new GeminiProvider({
    apiKey: '',
    httpFetch: async () => {
      called = true;
      return createJsonResponse(200, {});
    },
  });

  await assert.rejects(
    () =>
      provider.generateStructuredOutput({
        systemInstruction: 'Sys',
        userPrompt: 'User',
        responseJsonSchema: {},
      }),
    (err: unknown) => {
      assert.ok(err instanceof AIProviderError);
      assert.equal(err.code, 'MISSING_API_KEY');
      assert.equal(err.retryable, false);
      return true;
    },
  );
  assert.equal(called, false);
});

test('GeminiProvider maps invalid API key (401, 403, and 400 API_KEY_INVALID)', async () => {
  const scenarios = [
    createJsonResponse(401, { error: { message: 'Unauthorized' } }),
    createJsonResponse(403, { error: { message: 'Forbidden' } }),
    createJsonResponse(400, {
      error: {
        message: 'API key not valid. Please pass a valid API key.',
        details: [{ reason: 'API_KEY_INVALID' }],
      },
    }),
  ];

  for (const response of scenarios) {
    const provider = new GeminiProvider({
      apiKey: 'bad-key',
      httpFetch: async () => response,
      maxRetries: 1,
      retryDelayMs: 0,
    });

    await assert.rejects(
      () =>
        provider.generateStructuredOutput({
          systemInstruction: 'Sys',
          userPrompt: 'User',
          responseJsonSchema: {},
        }),
      (err: unknown) => {
        assert.ok(err instanceof AIProviderError);
        assert.equal(err.code, 'INVALID_API_KEY');
        assert.equal(err.retryable, false);
        return true;
      },
    );
  }
});

test('GeminiProvider handles 429 rate limiting and bounded retries for 503 transient errors', async () => {
  let rateLimitCalls = 0;
  const rateLimitedProvider = new GeminiProvider({
    apiKey: 'valid-key',
    httpFetch: async () => {
      rateLimitCalls += 1;
      return createJsonResponse(429, { error: { message: 'Quota exceeded' } });
    },
    maxRetries: 1,
    retryDelayMs: 0,
  });

  await assert.rejects(
    () =>
      rateLimitedProvider.generateStructuredOutput({
        systemInstruction: 'Sys',
        userPrompt: 'User',
        responseJsonSchema: {},
      }),
    (err: unknown) => {
      assert.ok(err instanceof AIProviderError);
      assert.equal(err.code, 'RATE_LIMIT_EXCEEDED');
      assert.equal(err.retryable, true);
      assert.equal(err.httpStatus, 429);
      return true;
    },
  );
  assert.equal(rateLimitCalls, 2);

  let transientCalls = 0;
  const recoveringProvider = new GeminiProvider({
    apiKey: 'valid-key',
    httpFetch: async () => {
      transientCalls += 1;
      if (transientCalls === 1) {
        return createJsonResponse(503, { error: { message: 'Unavailable' } });
      }
      return createJsonResponse(200, {
        candidates: [
          {
            finishReason: 'STOP',
            content: { parts: [{ text: createSampleValidJsonText() }] },
          },
        ],
      });
    },
    maxRetries: 1,
    retryDelayMs: 0,
  });

  const recovered = await recoveringProvider.generateStructuredOutput({
    systemInstruction: 'Sys',
    userPrompt: 'User',
    responseJsonSchema: {},
  });
  assert.equal(transientCalls, 2);
  assert.equal(recovered.metadata.provider, 'gemini');
});

test('GeminiProvider handles timeout, network failure, empty response, and malformed JSON', async () => {
  const timeoutProvider = new GeminiProvider({
    apiKey: 'valid-key',
    timeoutMs: 10,
    maxRetries: 1,
    httpFetch: async (_url, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const abortErr = new Error('The operation was aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      });
    },
  });

  await assert.rejects(
    () =>
      timeoutProvider.generateStructuredOutput({
        systemInstruction: 'Sys',
        userPrompt: 'User',
        responseJsonSchema: {},
      }),
    (err: unknown) => {
      assert.ok(err instanceof AIProviderError);
      assert.equal(err.code, 'AI_TIMEOUT');
      return true;
    },
  );

  const networkFailProvider = new GeminiProvider({
    apiKey: 'valid-key',
    maxRetries: 0,
    httpFetch: async () => {
      throw new Error('ECONNREFUSED');
    },
  });

  await assert.rejects(
    () =>
      networkFailProvider.generateStructuredOutput({
        systemInstruction: 'Sys',
        userPrompt: 'User',
        responseJsonSchema: {},
      }),
    (err: unknown) => {
      assert.ok(err instanceof AIProviderError);
      assert.equal(err.code, 'AI_UNAVAILABLE');
      return true;
    },
  );

  let emptyCalls = 0;
  const emptyProvider = new GeminiProvider({
    apiKey: 'valid-key',
    maxRetries: 1,
    retryDelayMs: 0,
    httpFetch: async () => {
      emptyCalls += 1;
      return createJsonResponse(200, {
        candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }],
      });
    },
  });

  await assert.rejects(
    () =>
      emptyProvider.generateStructuredOutput({
        systemInstruction: 'Sys',
        userPrompt: 'User',
        responseJsonSchema: {},
      }),
    (err: unknown) => {
      assert.ok(err instanceof AIProviderError);
      assert.equal(err.code, 'EMPTY_AI_RESPONSE');
      assert.equal(err.retryable, true);
      return true;
    },
  );
  assert.equal(emptyCalls, 1);

  let malformedCalls = 0;
  const malformedProvider = new GeminiProvider({
    apiKey: 'valid-key',
    maxRetries: 1,
    retryDelayMs: 0,
    httpFetch: async () => {
      malformedCalls += 1;
      return createJsonResponse(200, {
        candidates: [
          {
            finishReason: 'STOP',
            content: { parts: [{ text: '{not-valid-json' }] },
          },
        ],
      });
    },
  });

  await assert.rejects(
    () =>
      malformedProvider.generateStructuredOutput({
        systemInstruction: 'Sys',
        userPrompt: 'User',
        responseJsonSchema: {},
      }),
    (err: unknown) => {
      assert.ok(err instanceof AIProviderError);
      assert.equal(err.code, 'MALFORMED_AI_RESPONSE');
      assert.equal(err.retryable, true);
      return true;
    },
  );
  assert.equal(malformedCalls, 1);
});

test('AIProviderFactory selects Gemini by default and Mock when configured', () => {
  const defaultFactory = createAIProviderFactory({
    env: { GEMINI_API_KEY: 'abc' },
  });
  const defaultProvider = defaultFactory.createProvider();
  assert.equal(defaultProvider.id, 'gemini');
  assert.equal(defaultProvider.model, DEFAULT_GEMINI_MODEL);
  assert.equal(defaultProvider.isMock, false);

  const customModelFactory = createAIProviderFactory({
    env: {
      AI_PROVIDER: 'gemini',
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
      GEMINI_API_KEY: 'abc',
    },
  });
  assert.equal(
    customModelFactory.createProvider().model,
    'gemini-3.5-flash-lite',
  );

  const mockFactory = createAIProviderFactory({
    env: { AI_PROVIDER: 'mock' },
  });
  const mockProvider = mockFactory.createProvider();
  assert.equal(mockProvider.id, 'mock');
  assert.equal(mockProvider.isMock, true);
});
