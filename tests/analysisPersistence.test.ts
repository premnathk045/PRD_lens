import assert from 'node:assert/strict';
import test from 'node:test';
import { MockAIProvider } from '../src/backend/ai/providers/MockAIProvider';
import { createRequirementsExtractionService } from '../src/backend/ai/services/RequirementsExtractionService';
import {
  AnalysisStorageError,
  createAnalysisRepository,
  type KvsClient,
} from '../src/backend/repositories/analysisRepository';
import {
  resolveAnalysePrd,
  resolveAnalysisStatus,
  resolveSavedAnalysis,
  type AnalysisQueueClient,
} from '../src/backend/resolvers/index';
import type { ConfluenceService } from '../src/backend/services/confluenceService';
import type {
  ConfluencePageData,
  ForgeResolverContext,
  StoredPrdAnalysis,
} from '../src/backend/types/index';
import {
  processAnalysisJob,
  type AnalysisQueuePayload,
} from '../src/backend/workers/analysisConsumer';

function createInMemoryKvs(): KvsClient {
  const store = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return store.get(key) as T | undefined;
    },
    async set<T>(key: string, value: T) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
  };
}

function createSampleConfluencePage(versionNumber: number): ConfluencePageData {
  return {
    id: '12345',
    title: 'Checkout Redesign PRD',
    status: 'current',
    contentType: 'page',
    space: { id: '67890', key: 'PRD', name: 'Product' },
    version: { number: versionNumber },
    body: {
      representation: 'storage',
      rawValue: '<p>Users must see order summary before confirming payment.</p>',
      isEmpty: false,
      blocks: [
        { type: 'heading', level: 1, text: 'Checkout Flow' },
        {
          type: 'paragraph',
          text: 'Users must see order summary before confirming payment.',
        },
      ],
      plainText:
        'Checkout Flow\nUsers must see order summary before confirming payment.',
    },
    retrievedAt: '2026-12-12T00:00:00.000Z',
  };
}

function createMockConfluenceService(
  getVersion: () => number,
): ConfluenceService {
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
            message: 'Missing context',
            retryable: false,
          },
        };
      }
      return {
        ok: true,
        context: { contentId: pageId, contentType: 'page', spaceId: '67890' },
        page: createSampleConfluencePage(getVersion()),
      };
    },
  };
}

const SAMPLE_CONTEXT: ForgeResolverContext = {
  extension: {
    content: { id: '12345', type: 'page' },
    space: { id: '67890', key: 'PRD' },
  },
};

test('saves and retrieves validated PRD analysis via Forge KVS repository', async () => {
  const repository = createAnalysisRepository(createInMemoryKvs());
  const extractionService = createRequirementsExtractionService({
    provider: new MockAIProvider(),
  });
  const page = createSampleConfluencePage(1);
  const output = await extractionService.extractFromPage(page);

  const record: StoredPrdAnalysis = {
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: page.version.number,
    schemaVersion: output.extraction.schemaVersion,
    extraction: output.extraction,
    provider: output.provider,
    model: output.model,
    analyzedAt: output.analyzedAt,
    isMock: output.isMock,
    chunkCount: output.chunkCount,
  };

  await repository.save(record);
  const loaded = await repository.getByPageId('12345');

  assert.ok(loaded);
  assert.equal(loaded.pageId, '12345');
  assert.equal(loaded.pageVersion, 1);
  assert.equal(loaded.isMock, true);
  assert.equal(loaded.extraction.requirements.length, 2);
});

test('queues async extraction, avoids duplicate jobs/AI calls, and reuses saved analysis', async () => {
  const repository = createAnalysisRepository(createInMemoryKvs());
  const queuedPayloads: AnalysisQueuePayload[] = [];
  const queueClient: AnalysisQueueClient = {
    async enqueue(payload) {
      queuedPayloads.push(payload);
      return `queue-${queuedPayloads.length}`;
    },
  };

  let aiCallCount = 0;
  const countingProvider = new MockAIProvider(async (req) => {
    aiCallCount += 1;
    return new MockAIProvider().generateStructuredOutput(req);
  });
  const extractionService = createRequirementsExtractionService({
    provider: countingProvider,
  });
  const confluence = createMockConfluenceService(() => 2);

  // First request enqueues a background job
  const first = await resolveAnalysePrd(
    SAMPLE_CONTEXT,
    { forceReanalyse: false },
    { confluence, repository, queueClient },
  );
  assert.equal(first.ok, true);
  if (first.ok) {
    assert.equal(first.status, 'pending');
  }
  assert.equal(queuedPayloads.length, 1);

  // Duplicate request while job is still pending reuses active job without pushing again
  const duplicatePending = await resolveAnalysePrd(
    SAMPLE_CONTEXT,
    { forceReanalyse: false },
    { confluence, repository, queueClient },
  );
  assert.equal(duplicatePending.ok, true);
  if (duplicatePending.ok) {
    assert.equal(duplicatePending.status, 'pending');
  }
  assert.equal(queuedPayloads.length, 1);

  // Background consumer runs extraction and saves result
  await processAnalysisJob(queuedPayloads[0], {
    extractionService,
    repository,
  });
  assert.equal(aiCallCount, 1);

  const statusAfterRun = await resolveAnalysisStatus(
    SAMPLE_CONTEXT,
    confluence,
    repository,
  );
  assert.equal(statusAfterRun.ok, true);
  if (statusAfterRun.ok) {
    assert.equal(statusAfterRun.job?.status, 'completed');
    assert.equal(statusAfterRun.savedAnalysis?.pageVersion, 2);
  }

  // Reopening PRD Lenses retrieves saved analysis
  const saved = await resolveSavedAnalysis(
    SAMPLE_CONTEXT,
    confluence,
    repository,
  );
  assert.equal(saved.ok, true);
  if (saved.ok) {
    assert.ok(saved.analysis);
    assert.equal(saved.analysis.pageVersion, 2);
    assert.equal(saved.activeJob, null);
  }

  // Calling analyse again without forceReanalyse reuses saved version 2 synchronously
  const cached = await resolveAnalysePrd(
    SAMPLE_CONTEXT,
    { forceReanalyse: false },
    { confluence, repository, queueClient },
  );
  assert.equal(cached.ok, true);
  if (cached.ok && cached.status === 'completed') {
    assert.equal(cached.reusedCached, true);
    assert.equal(cached.analysis.pageVersion, 2);
  } else {
    assert.fail('Expected cached synchronous completion');
  }
  assert.equal(aiCallCount, 1);
  assert.equal(queuedPayloads.length, 1);
});

test('detects version conflict and preserves previous saved analysis when background extraction fails', async () => {
  const repository = createAnalysisRepository(createInMemoryKvs());
  const queuedPayloads: AnalysisQueuePayload[] = [];
  const queueClient: AnalysisQueueClient = {
    async enqueue(payload) {
      queuedPayloads.push(payload);
      return `queue-${queuedPayloads.length}`;
    },
  };

  let currentVersion = 1;
  let shouldFailAi = false;

  const toggleProvider = new MockAIProvider(async (req) => {
    if (shouldFailAi) {
      throw new Error('Simulated provider failure');
    }
    return new MockAIProvider().generateStructuredOutput(req);
  });

  const extractionService = createRequirementsExtractionService({
    provider: toggleProvider,
  });
  const confluence = createMockConfluenceService(() => currentVersion);

  // Queue and process v1 successfully
  const v1Start = await resolveAnalysePrd(
    SAMPLE_CONTEXT,
    { forceReanalyse: false },
    { confluence, repository, queueClient },
  );
  assert.equal(v1Start.ok, true);
  await processAnalysisJob(queuedPayloads[0], {
    extractionService,
    repository,
  });

  // Page updates to v2 while UI still expects v1 -> VERSION_CONFLICT
  currentVersion = 2;
  const conflictResult = await resolveAnalysePrd(
    SAMPLE_CONTEXT,
    { expectedPageVersion: 1 },
    { confluence, repository, queueClient },
  );
  assert.equal(conflictResult.ok, false);
  if (!conflictResult.ok) {
    assert.equal(conflictResult.error.code, 'VERSION_CONFLICT');
    assert.equal(conflictResult.page?.version.number, 2);
    assert.equal(conflictResult.savedAnalysis?.pageVersion, 1);
  }

  // Queue v2, simulate AI failure in worker -> v1 remains preserved in KVS
  shouldFailAi = true;
  const v2Start = await resolveAnalysePrd(
    SAMPLE_CONTEXT,
    { expectedPageVersion: 2, forceReanalyse: true },
    { confluence, repository, queueClient },
  );
  assert.equal(v2Start.ok, true);
  await processAnalysisJob(queuedPayloads[1], {
    extractionService,
    repository,
  });

  const failedStatus = await resolveAnalysisStatus(
    SAMPLE_CONTEXT,
    confluence,
    repository,
  );
  assert.equal(failedStatus.ok, true);
  if (failedStatus.ok) {
    assert.equal(failedStatus.job?.status, 'failed');
    assert.equal(failedStatus.savedAnalysis?.pageVersion, 1);
  }

  const stillSaved = await repository.getByPageId('12345');
  assert.equal(stillSaved?.pageVersion, 1);

  // Retry succeeds on v2 and updates persisted analysis
  shouldFailAi = false;
  const v2RetryStart = await resolveAnalysePrd(
    SAMPLE_CONTEXT,
    { expectedPageVersion: 2, forceReanalyse: true },
    { confluence, repository, queueClient },
  );
  assert.equal(v2RetryStart.ok, true);
  await processAnalysisJob(queuedPayloads[2], {
    extractionService,
    repository,
  });

  const updatedSaved = await repository.getByPageId('12345');
  assert.equal(updatedSaved?.pageVersion, 2);
});

test('handles Forge KVS storage errors cleanly without crashing', async () => {
  const failingKvs: KvsClient = {
    async get() {
      throw new Error('KVS read unavailable');
    },
    async set() {
      throw new Error('KVS write unavailable');
    },
    async delete() {},
  };

  const repository = createAnalysisRepository(failingKvs);
  await assert.rejects(
    () => repository.getByPageId('12345'),
    (err: unknown) => {
      assert.ok(err instanceof AnalysisStorageError);
      assert.equal(err.code, 'STORAGE_ERROR');
      return true;
    },
  );
});

test('prevents duplicate overlapping extraction jobs even when forceReanalyse is true', async () => {
  const repository = createAnalysisRepository(createInMemoryKvs());
  const queuedPayloads: AnalysisQueuePayload[] = [];
  const queueClient: AnalysisQueueClient = {
    async enqueue(payload) {
      queuedPayloads.push(payload);
      return `q-${queuedPayloads.length}`;
    },
  };
  const confluence = createMockConfluenceService(() => 1);

  const first = await resolveAnalysePrd(
    SAMPLE_CONTEXT,
    { forceReanalyse: false },
    { confluence, repository, queueClient },
  );
  assert.equal(first.ok, true);
  assert.equal(queuedPayloads.length, 1);

  const duplicateForce = await resolveAnalysePrd(
    SAMPLE_CONTEXT,
    { forceReanalyse: true },
    { confluence, repository, queueClient },
  );
  assert.equal(duplicateForce.ok, true);
  if (first.ok && first.status === 'pending' && duplicateForce.ok && duplicateForce.status === 'pending') {
    assert.equal(duplicateForce.job.jobRunId, first.job.jobRunId);
  }
  assert.equal(queuedPayloads.length, 1);
});

test('fails with retryable EMPTY_AI_RESPONSE and preserves saved analysis when AI returns empty payload', async () => {
  const repository = createAnalysisRepository(createInMemoryKvs());
  const queuedPayloads: AnalysisQueuePayload[] = [];
  const queueClient: AnalysisQueueClient = {
    async enqueue(payload) {
      queuedPayloads.push(payload);
      return `q-${queuedPayloads.length}`;
    },
  };
  let currentVersion = 1;
  const confluence = createMockConfluenceService(() => currentVersion);

  const validService = createRequirementsExtractionService({
    provider: new MockAIProvider(),
  });
  const emptyService = createRequirementsExtractionService({
    provider: new MockAIProvider(async () => ({
      rawText: '{}',
      parsedJson: {
        executiveSummary: '',
        problemStatement: '',
        objectives: [],
        personas: [],
        requirements: [],
        constraints: [],
        assumptions: [],
        successMetrics: [],
        acceptanceCriteria: [],
        integrations: [],
        outOfScope: [],
      },
      metadata: {
        provider: 'mock',
        model: 'mock',
        isMock: true,
      },
    })),
  });

  const v1 = await resolveAnalysePrd(
    SAMPLE_CONTEXT,
    { forceReanalyse: false },
    { confluence, repository, queueClient },
  );
  assert.equal(v1.ok, true);
  await processAnalysisJob(queuedPayloads[0], {
    extractionService: validService,
    repository,
  });

  currentVersion = 2;
  const v2 = await resolveAnalysePrd(
    SAMPLE_CONTEXT,
    { expectedPageVersion: 2, forceReanalyse: true },
    { confluence, repository, queueClient },
  );
  assert.equal(v2.ok, true);
  await processAnalysisJob(queuedPayloads[1], {
    extractionService: emptyService,
    repository,
  });

  const status = await resolveAnalysisStatus(SAMPLE_CONTEXT, confluence, repository);
  assert.equal(status.ok, true);
  if (status.ok) {
    assert.equal(status.job?.status, 'failed');
    assert.equal(status.job?.error?.code, 'EMPTY_AI_RESPONSE');
    assert.equal(status.job?.error?.retryable, true);
    assert.equal(status.savedAnalysis?.pageVersion, 1);
  }
});
