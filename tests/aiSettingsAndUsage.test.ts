import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_GEMINI_MODEL,
  GEMINI_FLASH_LITE_MODEL,
  SUPPORTED_GEMINI_MODEL_OPTIONS,
} from '../src/shared/aiModels';
import { AIProviderError } from '../src/backend/ai/providers/AIProvider';
import type { HttpFetch, HttpResponseLike } from '../src/backend/ai/providers/GeminiProvider';
import { MockAIProvider } from '../src/backend/ai/providers/MockAIProvider';
import { createAIProviderFactory } from '../src/backend/ai/services/AIProviderFactory';
import { createDeliveryPlanGenerator } from '../src/backend/ai/services/DeliveryPlanGenerator';
import { createDesignSpecificationService } from '../src/backend/ai/services/DesignSpecificationService';
import { createEngineeringSpecificationService } from '../src/backend/ai/services/EngineeringSpecificationService';
import { createQaSpecificationService } from '../src/backend/ai/services/QaSpecificationService';
import { createRequirementsExtractionService } from '../src/backend/ai/services/RequirementsExtractionService';
import {
  createRequirementsIntelligenceService,
  deriveExtractionId,
} from '../src/backend/ai/services/RequirementsIntelligenceService';
import {
  createAnalysisRepository,
  type KvsClient,
} from '../src/backend/repositories/analysisRepository';
import { createAIUsageRepository } from '../src/backend/repositories/AIUsageRepository';
import { createDeliveryPlanRepository } from '../src/backend/repositories/DeliveryPlanRepository';
import { createDesignSpecificationRepository } from '../src/backend/repositories/DesignSpecificationRepository';
import { createEngineeringSpecificationRepository } from '../src/backend/repositories/EngineeringSpecificationRepository';
import { createJiraIssueMappingRepository } from '../src/backend/repositories/JiraIssueMappingRepository';
import { createJiraProjectRepository } from '../src/backend/repositories/JiraProjectRepository';
import { createJiraSyncRepository } from '../src/backend/repositories/JiraSyncRepository';
import { createQaSpecificationRepository } from '../src/backend/repositories/QaSpecificationRepository';
import { createRequirementsIntelligenceRepository } from '../src/backend/repositories/RequirementsIntelligenceRepository';
import { createUserSettingsRepository } from '../src/backend/repositories/UserSettingsRepository';
import {
  resolveAnalysePrd,
  type AnalysisQueueClient,
} from '../src/backend/resolvers/index';
import {
  resolveGetAiSettings,
  resolveGetAiUsageDashboard,
  resolveSaveAiSettings,
} from '../src/backend/resolvers/settingsResolvers';
import { createChangeImpactService } from '../src/backend/services/ChangeImpactService';
import type { ConfluenceService } from '../src/backend/services/confluenceService';
import type { JiraService } from '../src/backend/services/jiraService';
import type {
  ConfluencePageData,
  ForgeResolverContext,
  StoredJiraProjectAssociation,
  StoredPrdAnalysis,
} from '../src/backend/types/index';
import {
  processAnalysisJob,
  type AnalysisQueuePayload,
} from '../src/backend/workers/analysisConsumer';
import { GlobalAppBar } from '../src/frontend/components/GlobalAppBar';
import { SettingsPage } from '../src/frontend/pages/SettingsPage';
import {
  buildAppRouteSearch,
  parseAppView,
  resolveInitialAppRoute,
} from '../src/frontend/routing/workspaceRouting';

interface CountingKvsClient extends KvsClient {
  reads: number;
  writes: number;
  deletes: number;
  resetCounts(): void;
}

function createCountingKvs(): CountingKvsClient {
  const store = new Map<string, unknown>();
  const client: CountingKvsClient = {
    reads: 0,
    writes: 0,
    deletes: 0,
    resetCounts() {
      client.reads = 0;
      client.writes = 0;
      client.deletes = 0;
    },
    async get<T>(key: string) {
      client.reads += 1;
      return store.get(key) as T | undefined;
    },
    async set<T>(key: string, value: T) {
      client.writes += 1;
      store.set(key, structuredClone(value));
    },
    async delete(key: string) {
      client.deletes += 1;
      store.delete(key);
    },
  };
  return client;
}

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

function createSamplePage(pageId = 'page-501', versionNumber = 1): ConfluencePageData {
  const quote = 'Users must receive email alerts when checkout completes.';
  return {
    id: pageId,
    title: 'Checkout Alerts PRD',
    status: 'current',
    contentType: 'page',
    space: { id: 'space-1', key: 'PRD', name: 'Product' },
    version: { number: versionNumber },
    body: {
      representation: 'storage',
      rawValue: `<p>${quote}</p>`,
      isEmpty: false,
      blocks: [
        { type: 'heading', level: 1, text: 'Notifications' },
        { type: 'paragraph', text: quote },
      ],
      plainText: `Notifications\n${quote}`,
    },
    retrievedAt: '2026-12-20T00:00:00.000Z',
  };
}

function createMockConfluenceService(page: ConfluencePageData): ConfluenceService {
  return {
    getModuleStatus: () => ({
      configured: true,
      apiTarget: 'Confluence Cloud REST API v2',
    }),
    extractContext: (ext) =>
      ext?.content?.id
        ? {
            contentId: ext.content.id,
            contentType: ext.content.type ?? 'page',
            spaceId: ext.space?.id,
          }
        : null,
    async getCurrentPage(ctx) {
      const pageId = ctx?.extension?.content?.id;
      if (!pageId) {
        return {
          ok: false,
          context: null,
          error: {
            code: 'MISSING_PAGE_CONTEXT',
            message: 'Missing page ID.',
            retryable: false,
          },
        };
      }
      return {
        ok: true,
        page,
        context: { contentId: page.id, contentType: 'page', spaceId: page.space.id },
      };
    },
  };
}

test('UserSettingsRepository and Settings Resolvers enforce defaults, user isolation, allowlist validation, and no API key leakage', async () => {
  const kvs = createCountingKvs();
  const userSettingsRepo = createUserSettingsRepository(kvs);
  const aiUsageRepo = createAIUsageRepository(kvs);
  const aiProviderFactory = createAIProviderFactory({
    env: {
      AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'super-secret-gemini-api-key-value',
    },
  });

  const userAContext: ForgeResolverContext = { accountId: 'user-a' };
  const userBContext: ForgeResolverContext = { accountId: 'user-b' };

  // 1. Default model is gemini-3.8-flash
  const initialA = await resolveGetAiSettings(userAContext, {
    userSettingsRepo,
    aiUsageRepo,
    aiProviderFactory,
  });
  assert.equal(initialA.ok, true);
  if (initialA.ok) {
    assert.equal(initialA.settings.selectedModel, DEFAULT_GEMINI_MODEL);
    assert.equal(initialA.settings.defaultModel, 'gemini-3.8-flash');
    assert.equal(initialA.settings.isUsingDefault, true);
    assert.equal(initialA.settings.providerId, 'gemini');
    assert.equal(initialA.settings.providerLabel, 'Google Gemini');
    assert.equal(initialA.settings.isApiKeyConfigured, true);
    assert.equal(initialA.settings.canPersist, true);
    assert.equal(
      JSON.stringify(initialA).includes('super-secret-gemini-api-key-value'),
      false,
    );
  }

  // 2. Switching to gemini-3.5-flash-lite persists for User A only
  const savedA = await resolveSaveAiSettings(
    userAContext,
    { model: GEMINI_FLASH_LITE_MODEL },
    { userSettingsRepo, aiProviderFactory },
  );
  assert.equal(savedA.ok, true);
  if (savedA.ok) {
    assert.equal(savedA.settings.selectedModel, 'gemini-3.5-flash-lite');
    assert.equal(savedA.settings.isUsingDefault, false);
    assert.ok(savedA.settings.updatedAt);
  }

  const fetchedA = await resolveGetAiSettings(userAContext, {
    userSettingsRepo,
    aiProviderFactory,
  });
  assert.equal(fetchedA.ok, true);
  if (fetchedA.ok) {
    assert.equal(fetchedA.settings.selectedModel, 'gemini-3.5-flash-lite');
    assert.equal(fetchedA.settings.isUsingDefault, false);
  }

  // User B still sees default gemini-3.8-flash
  const fetchedB = await resolveGetAiSettings(userBContext, {
    userSettingsRepo,
    aiProviderFactory,
  });
  assert.equal(fetchedB.ok, true);
  if (fetchedB.ok) {
    assert.equal(fetchedB.settings.selectedModel, 'gemini-3.8-flash');
    assert.equal(fetchedB.settings.isUsingDefault, true);
  }

  // 3. Rejects unlisted/arbitrary model strings from frontend
  const invalidSave = await resolveSaveAiSettings(
    userAContext,
    { model: 'gemini-9.9-experimental' },
    { userSettingsRepo, aiProviderFactory },
  );
  assert.equal(invalidSave.ok, false);
  if (!invalidSave.ok) {
    assert.equal(invalidSave.error.code, 'INVALID_MODEL');
  }

  // 4. Rejects saving without authenticated user context
  const missingUserSave = await resolveSaveAiSettings(
    {},
    { model: 'gemini-3.5-flash-lite' },
    { userSettingsRepo, aiProviderFactory },
  );
  assert.equal(missingUserSave.ok, false);
  if (!missingUserSave.ok) {
    assert.equal(missingUserSave.error.code, 'MISSING_USER_CONTEXT');
  }
});

test('All 7 external AI workflows use the selected model via AIProviderFactory and record actual Gemini usage', async () => {
  const kvs = createCountingKvs();
  const usageRepo = createAIUsageRepository(kvs);
  const mockHelper = new MockAIProvider();
  const requestedUrls: string[] = [];

  const httpFetch: HttpFetch = async (url, init) => {
    requestedUrls.push(url);
    const body = JSON.parse(init?.body ?? '{}') as {
      systemInstruction?: { parts?: Array<{ text?: string }> };
      contents?: Array<{ parts?: Array<{ text?: string }> }>;
      generationConfig?: { responseJsonSchema?: Record<string, unknown> };
    };
    const mockRes = await mockHelper.generateStructuredOutput({
      systemInstruction: body.systemInstruction?.parts?.[0]?.text ?? '',
      userPrompt: body.contents?.[0]?.parts?.[0]?.text ?? '',
      responseJsonSchema: body.generationConfig?.responseJsonSchema ?? {},
    });

    return createJsonResponse(200, {
      candidates: [
        {
          finishReason: 'STOP',
          content: { parts: [{ text: mockRes.rawText }] },
        },
      ],
      usageMetadata: {
        promptTokenCount: 100,
        candidatesTokenCount: 50,
        totalTokenCount: 160,
        thoughtsTokenCount: 10,
      },
    });
  };

  const factory = createAIProviderFactory({
    env: {
      AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'test-key',
    },
    httpFetch,
    maxRetries: 0,
    usageTracker: {
      async record(event) {
        await usageRepo.recordUsageEvent(event);
      },
    },
  });

  // Allowlist validation on factory directly
  assert.throws(
    () => factory.createProvider({ model: 'evil-model/../../hack' }),
    (err: unknown) => err instanceof AIProviderError && err.code === 'INVALID_MODEL',
  );

  const page = createSamplePage('page-900', 1);
  const extractionSvc = createRequirementsExtractionService({
    providerFactory: factory,
  });
  const intelligenceSvc = createRequirementsIntelligenceService({
    providerFactory: factory,
  });
  const engSvc = createEngineeringSpecificationService({
    providerFactory: factory,
  });
  const designSvc = createDesignSpecificationService({
    providerFactory: factory,
  });
  const qaSvc = createQaSpecificationService({
    providerFactory: factory,
  });
  const planGen = createDeliveryPlanGenerator({
    aiProviderFactory: factory,
  });

  // Run all 6 pipeline stages + change impact using gemini-3.5-flash-lite
  const aiOptions = { model: GEMINI_FLASH_LITE_MODEL, jobRunId: 'run-all-7' };

  const extOut = await extractionSvc.extractFromPage(page, aiOptions);
  assert.equal(extOut.model, GEMINI_FLASH_LITE_MODEL);

  const savedExtraction: StoredPrdAnalysis = {
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: page.version.number,
    schemaVersion: '1.0',
    extraction: extOut.extraction,
    provider: extOut.provider,
    model: extOut.model,
    analyzedAt: extOut.analyzedAt,
    isMock: false,
    usage: extOut.usage,
    chunkCount: extOut.chunkCount,
  };

  const intelOut = await intelligenceSvc.analyseRequirements({
    savedExtraction,
    page,
    aiOptions,
  });
  assert.equal(intelOut.model, GEMINI_FLASH_LITE_MODEL);

  const savedIntelligence = {
    ...intelOut.document,
    analysisId: intelOut.analysisId,
    pageTitle: page.title,
    spaceId: page.space.id,
    isMock: false,
    batchCount: intelOut.batchCount,
    validationSummary: intelOut.validationSummary,
  };

  const engOut = await engSvc.generateSpecification({
    savedExtraction,
    savedIntelligence,
    page,
    acknowledgeUnresolvedRisks: true,
    aiOptions,
  });
  assert.equal(engOut.model, GEMINI_FLASH_LITE_MODEL);

  const savedEngSpec = {
    specificationId: engOut.specificationId,
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: page.version.number,
    extractionId: engOut.extractionId,
    intelligenceAnalysisId: engOut.intelligenceAnalysisId,
    schemaVersion: engOut.document.schemaVersion,
    originalSpecification: engOut.document,
    editedSpecification: structuredClone(engOut.document),
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: { status: 'approved' as const, lastModifiedAt: '2026-12-20T00:00:00.000Z' },
    provider: engOut.provider,
    model: engOut.model,
    isMock: false,
    generatedAt: engOut.document.metadata.generatedAt,
    lastUpdatedAt: engOut.document.metadata.generatedAt,
    batchCount: engOut.batchCount,
    acknowledgedUnresolvedRisks: true,
    validationSummary: engOut.validationSummary,
  };

  const designOut = await designSvc.generateSpecification({
    savedExtraction,
    savedIntelligence,
    page,
    savedEngineeringSpec: savedEngSpec,
    aiOptions,
  });
  assert.equal(designOut.model, GEMINI_FLASH_LITE_MODEL);

  const savedDesignSpec = {
    specificationId: designOut.specificationId,
    specificationVersion: designOut.specificationVersion,
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: page.version.number,
    extractionId: designOut.extractionId,
    intelligenceAnalysisId: designOut.intelligenceAnalysisId,
    schemaVersion: designOut.document.schemaVersion,
    originalSpecification: designOut.document,
    editedSpecification: structuredClone(designOut.document),
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: { status: 'approved' as const, lastModifiedAt: '2026-12-20T00:00:00.000Z' },
    provider: designOut.provider,
    model: designOut.model,
    isMock: false,
    generatedAt: designOut.document.metadata.generatedAt,
    lastUpdatedAt: designOut.document.metadata.generatedAt,
    batchCount: designOut.batchCount,
    validationSummary: designOut.validationSummary,
  };

  const qaOut = await qaSvc.generateSpecification({
    savedExtraction,
    savedIntelligence,
    page,
    savedEngineeringSpec: savedEngSpec,
    aiOptions,
  });
  assert.equal(qaOut.model, GEMINI_FLASH_LITE_MODEL);

  const savedQaSpec = {
    specificationId: qaOut.specificationId,
    specificationVersion: qaOut.specificationVersion,
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: page.version.number,
    extractionId: qaOut.extractionId,
    intelligenceAnalysisId: qaOut.intelligenceAnalysisId,
    schemaVersion: qaOut.document.schemaVersion,
    originalSpecification: qaOut.document,
    editedSpecification: structuredClone(qaOut.document),
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: { status: 'approved' as const, lastModifiedAt: '2026-12-20T00:00:00.000Z' },
    provider: qaOut.provider,
    model: qaOut.model,
    isMock: false,
    generatedAt: qaOut.document.metadata.generatedAt,
    lastUpdatedAt: qaOut.document.metadata.generatedAt,
    batchCount: qaOut.batchCount,
    validationSummary: qaOut.validationSummary,
  };

  const association: StoredJiraProjectAssociation = {
    schemaVersion: '1.0',
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    siteUrl: 'https://demo.atlassian.net',
    projectId: '10001',
    projectKey: 'PRD',
    projectName: 'PRD Project',
    projectTypeKey: 'software',
    issueTypeMappings: {
      epic: {
        kind: 'epic',
        supported: true,
        issueTypeId: '10000',
        issueTypeName: 'Epic',
        hierarchyLevel: 1,
        subtask: false,
        suggestionSource: 'exact_default',
      },
      story: {
        kind: 'story',
        supported: true,
        issueTypeId: '10001',
        issueTypeName: 'Story',
        hierarchyLevel: 0,
        subtask: false,
        suggestionSource: 'exact_default',
      },
      task: {
        kind: 'task',
        supported: true,
        issueTypeId: '10002',
        issueTypeName: 'Task',
        hierarchyLevel: 0,
        subtask: false,
        suggestionSource: 'exact_default',
      },
      subtask: {
        kind: 'subtask',
        supported: true,
        issueTypeId: '10003',
        issueTypeName: 'Sub-task',
        hierarchyLevel: -1,
        subtask: true,
        suggestionSource: 'exact_default',
      },
    },
    availableIssueTypes: [
      { id: '10000', name: 'Epic', hierarchyLevel: 1, subtask: false },
      { id: '10001', name: 'Story', hierarchyLevel: 0, subtask: false },
    ],
    permissionsSnapshot: {
      browseProjects: true,
      createIssues: true,
      editIssues: true,
      linkIssues: true,
      checkedAt: '2026-12-20T00:00:00.000Z',
    },
    warnings: [],
    defaultLabels: [],
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    lastVerifiedAt: '2026-12-20T00:00:00.000Z',
  };

  const plan = await planGen.generateDeliveryPlan({
    page,
    association,
    savedExtraction,
    savedIntelligence,
    engineeringSpec: savedEngSpec,
    designSpec: savedDesignSpec,
    qaSpec: savedQaSpec,
    aiOptions,
  });
  assert.equal(plan.model, GEMINI_FLASH_LITE_MODEL);

  // 7th workflow: ChangeImpactService
  const pageV2 = createSamplePage('page-900', 2);
  const mockJira = {
    getIssue: async (key: string) => ({
      ok: true as const,
      issue: {
        id: '2001',
        key,
        summary: 'Checkout email alert',
        status: 'To Do',
        statusCategory: 'new' as const,
        updatedAt: '2026-12-20T00:00:00.000Z',
        webUrl: `https://demo.atlassian.net/browse/${key}`,
      },
    }),
  } as unknown as JiraService;

  const reposKvs = createCountingKvs();
  const projectRepo = createJiraProjectRepository(reposKvs);
  const planRepo = createDeliveryPlanRepository(reposKvs);
  const mappingRepo = createJiraIssueMappingRepository(reposKvs);
  const extRepo = createAnalysisRepository(reposKvs);
  const intelRepo = createRequirementsIntelligenceRepository(reposKvs);
  const engRepo = createEngineeringSpecificationRepository(reposKvs);
  const designRepo = createDesignSpecificationRepository(reposKvs);
  const qaRepo = createQaSpecificationRepository(reposKvs);
  const syncRepo = createJiraSyncRepository(reposKvs);

  await projectRepo.save(association);
  await planRepo.save(plan);
  await extRepo.save(savedExtraction);
  await intelRepo.save(savedIntelligence);
  await engRepo.save(savedEngSpec);
  await designRepo.save(savedDesignSpec);
  await qaRepo.save(savedQaSpec);
  await mappingRepo.upsertMany(page.id, [
    {
      pageId: page.id,
      deliveryPlanId: plan.deliveryPlanId,
      workItemId: 'DWI-001',
      responsibleTeam: 'engineering',
      jiraProjectId: '10001',
      jiraProjectKey: 'PRD',
      jiraIssueId: '2001',
      jiraIssueKey: 'PRD-1',
      jiraIssueUrl: 'https://demo.atlassian.net/browse/PRD-1',
      summary: 'Checkout email alert',
      issueTypeName: 'Story',
      priority: 'high',
      mappingStatus: 'created',
      sourceRequirementIds: [extOut.extraction.requirements[0].id],
      sourceSpecRefs: [],
      createdAt: '2026-12-20T00:00:00.000Z',
    },
  ]);

  const impactSvc = createChangeImpactService({
    jira: mockJira,
    aiProviderFactory: factory,
    projectRepository: projectRepo,
    planRepository: planRepo,
    mappingRepository: mappingRepo,
    extractionRepository: extRepo,
    intelligenceRepository: intelRepo,
    engineeringSpecRepository: engRepo,
    designSpecRepository: designRepo,
    qaSpecRepository: qaRepo,
    syncRepository: syncRepo,
  });

  const impactRes = await impactSvc.analyzeChangeImpact(pageV2, null, aiOptions);
  assert.equal(impactRes.ok, true);
  if (impactRes.ok) {
    assert.equal(impactRes.snapshot.model, GEMINI_FLASH_LITE_MODEL);
  }

  // Every single HTTP request hit gemini-3.5-flash-lite
  assert.equal(requestedUrls.length, 7);
  for (const url of requestedUrls) {
    assert.ok(
      url.includes(`/models/${GEMINI_FLASH_LITE_MODEL}:generateContent`),
      `Expected ${url} to target ${GEMINI_FLASH_LITE_MODEL}`,
    );
  }

  // Verify consolidated usage dashboard reflects all 7 calls & real tokens
  kvs.resetCounts();
  const dashRes = await resolveGetAiUsageDashboard({}, { aiUsageRepo: usageRepo });
  assert.equal(dashRes.ok, true);
  // Efficient Forge KVS read: exactly 1 read to render the dashboard
  assert.equal(kvs.reads, 1);
  assert.equal(kvs.writes, 0);

  if (dashRes.ok) {
    assert.equal(dashRes.usage.allTime.totals.totalRequests, 7);
    assert.equal(dashRes.usage.allTime.totals.successfulRequests, 7);
    assert.equal(dashRes.usage.allTime.totals.failedRequests, 0);
    assert.equal(dashRes.usage.allTime.totals.inputTokens, 700);
    assert.equal(dashRes.usage.allTime.totals.outputTokens, 350);
    assert.equal(dashRes.usage.allTime.totals.totalTokens, 1120);
    assert.equal(dashRes.usage.allTime.totals.thoughtsTokens, 70);
    assert.equal(dashRes.usage.allTime.byModel.length, 1);
    assert.equal(dashRes.usage.allTime.byModel[0].key, GEMINI_FLASH_LITE_MODEL);
    assert.equal(dashRes.usage.allTime.byFeature.length, 7);
  }
});

test('Retries, failed calls, unavailable usageMetadata, and mock calls are tracked accurately without double-counting or fabrication', async () => {
  const kvs = createCountingKvs();
  const usageRepo = createAIUsageRepository(kvs);
  const mockHelper = new MockAIProvider();

  let scenario: 'transient_recover' | 'rate_limit_fail' | 'missing_usage' =
    'transient_recover';
  let attemptCount = 0;

  const httpFetch: HttpFetch = async (_url, init) => {
    attemptCount += 1;
    if (scenario === 'transient_recover') {
      if (attemptCount === 1) {
        return createJsonResponse(503, { error: { message: 'Temporary 503' } });
      }
      const body = JSON.parse(init?.body ?? '{}') as {
        systemInstruction?: { parts?: Array<{ text?: string }> };
        contents?: Array<{ parts?: Array<{ text?: string }> }>;
        generationConfig?: { responseJsonSchema?: Record<string, unknown> };
      };
      const mockRes = await mockHelper.generateStructuredOutput({
        systemInstruction: body.systemInstruction?.parts?.[0]?.text ?? '',
        userPrompt: body.contents?.[0]?.parts?.[0]?.text ?? '',
        responseJsonSchema: body.generationConfig?.responseJsonSchema ?? {},
      });
      return createJsonResponse(200, {
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: mockRes.rawText }] } }],
        usageMetadata: {
          promptTokenCount: 250,
          candidatesTokenCount: 80,
          totalTokenCount: 330,
        },
      });
    }

    if (scenario === 'rate_limit_fail') {
      return createJsonResponse(429, { error: { message: 'Rate limited' } });
    }

    // missing_usage: 200 OK without usageMetadata
    const body = JSON.parse(init?.body ?? '{}') as {
      systemInstruction?: { parts?: Array<{ text?: string }> };
      contents?: Array<{ parts?: Array<{ text?: string }> }>;
      generationConfig?: { responseJsonSchema?: Record<string, unknown> };
    };
    const mockRes = await mockHelper.generateStructuredOutput({
      systemInstruction: body.systemInstruction?.parts?.[0]?.text ?? '',
      userPrompt: body.contents?.[0]?.parts?.[0]?.text ?? '',
      responseJsonSchema: body.generationConfig?.responseJsonSchema ?? {},
    });
    return createJsonResponse(200, {
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: mockRes.rawText }] } }],
    });
  };

  const factory = createAIProviderFactory({
    env: { AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'test-key' },
    httpFetch,
    maxRetries: 1,
    retryDelayMs: 0,
    usageTracker: {
      async record(event) {
        await usageRepo.recordUsageEvent(event);
      },
    },
  });

  const extractionSvc = createRequirementsExtractionService({
    providerFactory: factory,
  });

  // 1. 503 followed by 200 OK -> 2 HTTP attempts, but only 1 logical request recorded!
  scenario = 'transient_recover';
  attemptCount = 0;
  kvs.resetCounts();
  await extractionSvc.extractFromPage(createSamplePage(), {
    model: DEFAULT_GEMINI_MODEL,
    jobRunId: 'job-retry-1',
  });
  assert.equal(attemptCount, 2);
  // Exactly 1 read + 1 write to AI usage ledger
  assert.equal(kvs.reads, 1);
  assert.equal(kvs.writes, 1);

  // 2. Duplicate queue delivery with same jobRunId -> deduplicated, not double-counted
  const dupProvider = factory.createProvider({
    model: DEFAULT_GEMINI_MODEL,
    feature: 'requirements_extraction',
    jobRunId: 'job-retry-1',
  });
  attemptCount = 0;
  await dupProvider.generateStructuredOutput({
    systemInstruction: 'Extract',
    userPrompt: 'PRD Title: Test',
    responseJsonSchema: {},
  });
  // Ledger read once to check idempotency, zero extra writes
  assert.equal(kvs.writes, 1);

  // 3. 429 failing after internal retry -> 1 failed logical request recorded, 0 fabricated tokens
  scenario = 'rate_limit_fail';
  attemptCount = 0;
  await assert.rejects(() =>
    extractionSvc.extractFromPage(createSamplePage(), {
      model: DEFAULT_GEMINI_MODEL,
      jobRunId: 'job-fail-1',
    }),
  );
  assert.equal(attemptCount, 2);

  // 4. 200 OK without usageMetadata -> recorded as succeeded with requestsWithoutTokenMetadata incremented, 0 fabricated tokens
  scenario = 'missing_usage';
  await extractionSvc.extractFromPage(createSamplePage(), {
    model: GEMINI_FLASH_LITE_MODEL,
    jobRunId: 'job-no-meta-1',
  });

  // 5. MockAIProvider must NEVER write to external AI usage ledger
  const mockFactory = createAIProviderFactory({
    env: { AI_PROVIDER: 'mock' },
    usageTracker: {
      async record(event) {
        await usageRepo.recordUsageEvent(event);
      },
    },
  });
  const mockSvc = createRequirementsExtractionService({
    providerFactory: mockFactory,
  });
  await mockSvc.extractFromPage(createSamplePage(), {
    model: DEFAULT_GEMINI_MODEL,
    jobRunId: 'job-mock-1',
  });

  const dashboard = await usageRepo.getUsageDashboard();
  assert.equal(dashboard.allTime.totals.totalRequests, 3);
  assert.equal(dashboard.allTime.totals.successfulRequests, 2);
  assert.equal(dashboard.allTime.totals.failedRequests, 1);
  assert.equal(dashboard.allTime.totals.requestsWithTokenMetadata, 1);
  assert.equal(dashboard.allTime.totals.requestsWithoutTokenMetadata, 2);
  assert.equal(dashboard.allTime.totals.inputTokens, 250);
  assert.equal(dashboard.allTime.totals.outputTokens, 80);
  assert.equal(dashboard.allTime.totals.totalTokens, 330);
});

test('Async jobs snapshot selectedModel at enqueue time so mid-job model switching is race-free and preserves prior artifacts', async () => {
  const kvs = createCountingKvs();
  const userSettingsRepo = createUserSettingsRepository(kvs);
  const analysisRepo = createAnalysisRepository(kvs);
  const page = createSamplePage('page-race-1', 1);
  const confluence = createMockConfluenceService(page);
  const userContext: ForgeResolverContext = {
    accountId: 'user-race-1',
    extension: { content: { id: page.id, type: 'page' } },
  };

  const enqueued: AnalysisQueuePayload[] = [];
  const queueClient: AnalysisQueueClient = {
    async enqueue(payload) {
      enqueued.push(payload);
      return `q-${enqueued.length}`;
    },
  };

  // User starts with default gemini-3.8-flash and queues Extraction Job 1
  const q1 = await resolveAnalysePrd(
    userContext,
    {},
    {
      confluence,
      repository: analysisRepo,
      queueClient,
      userSettingsRepository: userSettingsRepo,
    },
  );
  assert.equal(q1.ok, true);
  assert.equal(enqueued.length, 1);
  assert.equal(enqueued[0].selectedModel, 'gemini-3.8-flash');

  // While Job 1 is still pending/in-flight, user switches preference to gemini-3.5-flash-lite
  const saveRes = await resolveSaveAiSettings(
    userContext,
    { model: 'gemini-3.5-flash-lite' },
    { userSettingsRepo },
  );
  assert.equal(saveRes.ok, true);

  // Worker runs Job 1 -> receives snapshotted gemini-3.8-flash, NOT the new preference
  const observedModels: string[] = [];
  const fakeFactory = {
    getConfiguration: () => ({
      providerId: 'gemini' as const,
      model: 'gemini-3.8-flash',
      hasApiKey: true,
      isMock: false,
    }),
    createProvider: (opts?: { model?: string }) => {
      observedModels.push(opts?.model ?? 'unset');
      const inner = new MockAIProvider();
      return {
        id: 'gemini' as const,
        model: opts?.model ?? 'gemini-3.8-flash',
        isMock: false,
        async generateStructuredOutput(req: Parameters<MockAIProvider['generateStructuredOutput']>[0]) {
          const res = await inner.generateStructuredOutput(req);
          return {
            ...res,
            metadata: {
              ...res.metadata,
              provider: 'gemini' as const,
              model: opts?.model ?? 'gemini-3.8-flash',
              isMock: false,
            },
          };
        },
      };
    },
  };
  const extractionSvc = createRequirementsExtractionService({
    providerFactory: fakeFactory,
  });

  await processAnalysisJob(enqueued[0], {
    repository: analysisRepo,
    extractionService: extractionSvc,
  });

  assert.deepEqual(observedModels, ['gemini-3.8-flash']);
  const savedAfterJob1 = await analysisRepo.getByPageId(page.id);
  assert.equal(savedAfterJob1?.model, 'gemini-3.8-flash');

  // Changing model did not invalidate cached Job 1 result when forceReanalyse is omitted
  const cachedRes = await resolveAnalysePrd(
    userContext,
    {},
    {
      confluence,
      repository: analysisRepo,
      queueClient,
      userSettingsRepository: userSettingsRepo,
    },
  );
  assert.equal(cachedRes.ok, true);
  if (cachedRes.ok) {
    assert.equal(cachedRes.status, 'completed');
    assert.equal(cachedRes.analysis.model, 'gemini-3.8-flash');
  }
  assert.equal(enqueued.length, 1);

  // Explicit forceReanalyse queues Job 2 with newly saved gemini-3.5-flash-lite
  const q2 = await resolveAnalysePrd(
    userContext,
    { forceReanalyse: true },
    {
      confluence,
      repository: analysisRepo,
      queueClient,
      userSettingsRepository: userSettingsRepo,
    },
  );
  assert.equal(q2.ok, true);
  assert.equal(enqueued.length, 2);
  assert.equal(enqueued[1].selectedModel, 'gemini-3.5-flash-lite');

  await processAnalysisJob(enqueued[1], {
    repository: analysisRepo,
    extractionService: extractionSvc,
  });
  assert.deepEqual(observedModels, ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
  const savedAfterJob2 = await analysisRepo.getByPageId(page.id);
  assert.equal(savedAfterJob2?.model, 'gemini-3.5-flash-lite');
});

test('AIUsageRepository archives months beyond 24-month window while keeping all-time totals accurate', async () => {
  const kvs = createCountingKvs();
  const repo = createAIUsageRepository(kvs);

  for (let i = 0; i < 26; i++) {
    const year = 2024 + Math.floor(i / 12);
    const month = String((i % 12) + 1).padStart(2, '0');
    await repo.recordUsageEvent({
      timestamp: `${year}-${month}-15T12:00:00.000Z`,
      feature: 'requirements_extraction',
      model: DEFAULT_GEMINI_MODEL,
      success: true,
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    });
  }

  const dash = await repo.getUsageDashboard(new Date('2026-02-20T00:00:00.000Z'));
  assert.equal(dash.allTime.totals.totalRequests, 26);
  assert.equal(dash.allTime.totals.totalTokens, 26 * 15);
  assert.equal(dash.months.length, 24);
});

test('Frontend routing, GlobalAppBar Settings icon, and SettingsPage SSR render all required states cleanly', () => {
  // Routing
  assert.equal(parseAppView({ search: '?view=settings&pageId=501' }), 'settings');
  assert.deepEqual(
    resolveInitialAppRoute(
      { search: '?view=settings&pageId=501&section=team-lenses' },
      { hasSeenWelcome: true },
    ),
    { view: 'settings', pageId: '501', section: 'team-lenses' },
  );
  assert.equal(
    buildAppRouteSearch({
      view: 'settings',
      pageId: '501',
      section: 'intelligence',
    }),
    '?view=settings&pageId=501&section=intelligence',
  );

  // GlobalAppBar renders Settings as a primary nav item next to Help Centre
  const appBarHtml = renderToStaticMarkup(
    React.createElement(GlobalAppBar, {
      view: 'settings',
      pageId: '501',
      connectionState: 'connected',
      showHealthCheck: true,
      canOpenRovoCoordinator: true,
      onOpenRovoCoordinator: () => {},
      onSelectView: () => {},
      onRefreshHealthCheck: () => {},
    }),
  );
  assert.ok(appBarHtml.includes('>Settings</button>'));
  assert.ok(appBarHtml.includes('aria-current="page"'));
  assert.ok(appBarHtml.includes('ads-app-nav-item--active'));
  assert.equal(appBarHtml.includes('ads-app-icon-btn'), false);
  assert.ok(
    appBarHtml.indexOf('Help Centre') < appBarHtml.indexOf('>Settings</button>'),
  );
  assert.ok(
    appBarHtml.indexOf('>Settings</button>') <
      appBarHtml.indexOf('ads-app-bar__controls'),
  );

  // SettingsPage populated state
  const populatedHtml = renderToStaticMarkup(
    React.createElement(SettingsPage, {
      hasActivePrd: true,
      settings: {
        providerId: 'gemini',
        providerLabel: 'Google Gemini',
        isMock: false,
        isApiKeyConfigured: true,
        selectedModel: 'gemini-3.8-flash',
        defaultModel: 'gemini-3.8-flash',
        isUsingDefault: true,
        canPersist: true,
        supportedModels: SUPPORTED_GEMINI_MODEL_OPTIONS,
      },
      usage: {
        schemaVersion: '1.0',
        currentMonthId: '2026-12',
        updatedAt: '2026-12-22T08:00:00.000Z',
        allTime: {
          periodId: 'all-time',
          label: 'All time',
          totals: {
            totalRequests: 4,
            successfulRequests: 3,
            failedRequests: 1,
            requestsWithTokenMetadata: 3,
            requestsWithoutTokenMetadata: 1,
            inputTokens: 1200,
            outputTokens: 450,
            totalTokens: 1650,
            thoughtsTokens: 0,
          },
          byModel: [
            {
              key: 'gemini-3.8-flash',
              label: 'gemini-3.8-flash',
              totalRequests: 4,
              successfulRequests: 3,
              failedRequests: 1,
              requestsWithTokenMetadata: 3,
              requestsWithoutTokenMetadata: 1,
              inputTokens: 1200,
              outputTokens: 450,
              totalTokens: 1650,
              thoughtsTokens: 0,
            },
          ],
          byFeature: [
            {
              key: 'requirements_extraction',
              label: 'Requirements Extraction',
              totalRequests: 4,
              successfulRequests: 3,
              failedRequests: 1,
              requestsWithTokenMetadata: 3,
              requestsWithoutTokenMetadata: 1,
              inputTokens: 1200,
              outputTokens: 450,
              totalTokens: 1650,
              thoughtsTokens: 0,
            },
          ],
        },
        months: [],
        recentEvents: [
          {
            timestamp: '2026-12-22T08:00:00.000Z',
            feature: 'requirements_extraction',
            model: 'gemini-3.8-flash',
            success: true,
            tokenMetadataAvailable: true,
            inputTokens: 400,
            outputTokens: 150,
            totalTokens: 550,
          },
        ],
      },
      isLoadingSettings: false,
      isLoadingUsage: false,
      isSaving: false,
      settingsError: null,
      usageError: null,
      saveError: null,
      onRefreshSettings: () => {},
      onRefreshUsage: () => {},
      onSaveModel: async () => true,
      onBackToWorkspace: () => {},
    }),
  );
  assert.ok(populatedHtml.includes('Application settings'));
  assert.ok(populatedHtml.includes('AI Settings'));
  assert.ok(populatedHtml.includes('AI Model Configuration'));
  assert.ok(populatedHtml.includes('gemini-3.8-flash'));
  assert.ok(populatedHtml.includes('gemini-3.5-flash-lite'));
  assert.ok(populatedHtml.includes('Atlassian Forge LLM'));
  assert.ok(populatedHtml.includes('Coming Soon'));
  assert.ok(populatedHtml.includes('AI Usage Dashboard'));
  assert.ok(populatedHtml.includes('Total AI requests'));
  assert.ok(populatedHtml.includes('1,200'));
  assert.ok(populatedHtml.includes('450'));
  assert.ok(populatedHtml.includes('1,650'));
  assert.ok(populatedHtml.includes('Actual vs. Unavailable Token Metadata'));
  assert.ok(populatedHtml.includes('Requirements Extraction'));

  // Empty usage state
  const emptyHtml = renderToStaticMarkup(
    React.createElement(SettingsPage, {
      settings: null,
      usage: {
        schemaVersion: '1.0',
        currentMonthId: '2026-12',
        allTime: {
          periodId: 'all-time',
          label: 'All time',
          totals: {
            totalRequests: 0,
            successfulRequests: 0,
            failedRequests: 0,
            requestsWithTokenMetadata: 0,
            requestsWithoutTokenMetadata: 0,
            inputTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            thoughtsTokens: 0,
          },
          byModel: [],
          byFeature: [],
        },
        months: [],
        recentEvents: [],
      },
      isLoadingSettings: true,
      isLoadingUsage: false,
      isSaving: false,
      settingsError: null,
      usageError: null,
      saveError: null,
      onRefreshSettings: () => {},
      onRefreshUsage: () => {},
      onSaveModel: async () => true,
    }),
  );
  assert.ok(emptyHtml.includes('No external AI usage recorded for this period'));
});
