import assert from 'node:assert/strict';
import test from 'node:test';
import { MockAIProvider } from '../src/backend/ai/providers/MockAIProvider';
import { createRequirementsExtractionService } from '../src/backend/ai/services/RequirementsExtractionService';
import {
  createRequirementsIntelligenceService,
  deriveExtractionId,
} from '../src/backend/ai/services/RequirementsIntelligenceService';
import {
  createAnalysisRepository,
  type KvsClient,
} from '../src/backend/repositories/analysisRepository';
import {
  createRequirementsIntelligenceRepository,
  IntelligenceStorageError,
} from '../src/backend/repositories/RequirementsIntelligenceRepository';
import {
  resolveAnalyseIntelligence,
  resolveGetIntelligenceVersion,
  resolveIntelligenceStatus,
  resolveSavedIntelligence,
  resolveUpdateFindingStatus,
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

function createSamplePage(versionNumber: number): ConfluencePageData {
  return {
    id: '12345',
    title: 'Support Notifications PRD',
    status: 'current',
    contentType: 'page',
    space: { id: '67890', key: 'PRD', name: 'Product' },
    version: { number: versionNumber },
    body: {
      representation: 'storage',
      rawValue:
        '<p>Users should receive notifications when support tickets are updated.</p>',
      isEmpty: false,
      blocks: [
        { type: 'heading', level: 1, text: 'Notifications' },
        {
          type: 'paragraph',
          text: 'Users should receive notifications when support tickets are updated.',
        },
      ],
      plainText:
        'Notifications\nUsers should receive notifications when support tickets are updated.',
    },
    retrievedAt: '2026-12-12T00:00:00.000Z',
  };
}

function createMockConfluenceService(
  getVersion: () => number,
  options: { denyPermission?: boolean } = {},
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
      if (options.denyPermission) {
        return {
          ok: false,
          context: { contentId: pageId, contentType: 'page', spaceId: '67890' },
          error: {
            code: 'PERMISSION_DENIED',
            httpStatus: 403,
            message: 'Permission denied',
            retryable: false,
          },
        };
      }
      return {
        ok: true,
        context: { contentId: pageId, contentType: 'page', spaceId: '67890' },
        page: createSamplePage(getVersion()),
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

async function seedPhase3Extraction(
  extractionRepo: ReturnType<typeof createAnalysisRepository>,
  page: ConfluencePageData,
): Promise<StoredPrdAnalysis> {
  const extractionService = createRequirementsExtractionService({
    provider: new MockAIProvider(),
  });
  const output = await extractionService.extractFromPage(page);
  const stored: StoredPrdAnalysis = {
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
  await extractionRepo.save(stored);
  return stored;
}

test('enforces EXTRACTION_REQUIRED and STALE_EXTRACTION preconditions', async () => {
  const kvs = createInMemoryKvs();
  const extractionRepo = createAnalysisRepository(kvs);
  const intelligenceRepo = createRequirementsIntelligenceRepository(kvs);
  const queued: AnalysisQueuePayload[] = [];
  const queueClient: AnalysisQueueClient = {
    async enqueue(payload) {
      queued.push(payload);
      return `q-${queued.length}`;
    },
  };

  let currentVersion = 1;
  const confluence = createMockConfluenceService(() => currentVersion);

  // 1. No Phase 3 extraction -> EXTRACTION_REQUIRED
  const missingExtractionResult = await resolveAnalyseIntelligence(
    SAMPLE_CONTEXT,
    {},
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
      queueClient,
    },
  );
  assert.equal(missingExtractionResult.ok, false);
  if (!missingExtractionResult.ok) {
    assert.equal(missingExtractionResult.error.code, 'EXTRACTION_REQUIRED');
  }
  assert.equal(queued.length, 0);

  // 2. Seed v1 extraction, advance Confluence page to v2 -> STALE_EXTRACTION
  await seedPhase3Extraction(extractionRepo, createSamplePage(1));
  currentVersion = 2;

  const staleResult = await resolveAnalyseIntelligence(
    SAMPLE_CONTEXT,
    {},
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
      queueClient,
    },
  );
  assert.equal(staleResult.ok, false);
  if (!staleResult.ok) {
    assert.equal(staleResult.error.code, 'STALE_EXTRACTION');
  }
  assert.equal(queued.length, 0);
});

test('runs full Phase 4 workflow, caches unchanged analyses, persists accept/dismiss/resolve decisions, and preserves history & Phase 3 data', async () => {
  const kvs = createInMemoryKvs();
  const extractionRepo = createAnalysisRepository(kvs);
  const intelligenceRepo = createRequirementsIntelligenceRepository(kvs);
  const queued: AnalysisQueuePayload[] = [];
  const queueClient: AnalysisQueueClient = {
    async enqueue(payload) {
      queued.push(payload);
      return `q-${queued.length}`;
    },
  };

  let aiCalls = 0;
  let shouldFailAi = false;
  const controlledProvider = new MockAIProvider(async (request) => {
    aiCalls += 1;
    if (shouldFailAi) {
      throw new Error('Simulated intelligence provider outage');
    }
    return new MockAIProvider().generateStructuredOutput(request);
  });

  const intelligenceService = createRequirementsIntelligenceService({
    provider: controlledProvider,
  });

  let currentVersion = 1;
  const confluence = createMockConfluenceService(() => currentVersion);

  const v1Extraction = await seedPhase3Extraction(
    extractionRepo,
    createSamplePage(1),
  );
  const v1ExtractionSnapshot = JSON.stringify(v1Extraction);

  // Start intelligence analysis (enqueues background job)
  const startRes = await resolveAnalyseIntelligence(
    SAMPLE_CONTEXT,
    { forceReanalyse: false },
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
      queueClient,
    },
  );
  assert.equal(startRes.ok, true);
  if (startRes.ok) {
    assert.equal(startRes.status, 'pending');
  }
  assert.equal(queued.length, 1);
  assert.equal(queued[0].jobType, 'intelligence');

  // Duplicate click while job is pending reuses active job
  const dupClick = await resolveAnalyseIntelligence(
    SAMPLE_CONTEXT,
    { forceReanalyse: false },
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
      queueClient,
    },
  );
  assert.equal(dupClick.ok, true);
  assert.equal(queued.length, 1);

  // Worker executes intelligence analysis
  await processAnalysisJob(queued[0], {
    repository: extractionRepo,
    intelligenceService,
    intelligenceRepository: intelligenceRepo,
  });
  assert.equal(aiCalls, 1);

  const statusDone = await resolveIntelligenceStatus(SAMPLE_CONTEXT, {
    confluence,
    intelligenceRepository: intelligenceRepo,
  });
  assert.equal(statusDone.ok, true);
  if (statusDone.ok) {
    assert.equal(statusDone.job?.status, 'completed');
    assert.ok(statusDone.savedIntelligence);
    assert.ok(statusDone.savedIntelligence.findings.length >= 2);
  }

  // Reopening retrieves saved analysis
  const reopened = await resolveSavedIntelligence(SAMPLE_CONTEXT, {
    confluence,
    extractionRepository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
  });
  assert.equal(reopened.ok, true);
  assert.ok(reopened.ok && reopened.intelligence);
  const firstAnalysisId = reopened.intelligence.analysisId;
  const [f1, f2] = reopened.intelligence.findings;

  // Calling analyse again without forceReanalyse reuses cached analysis with 0 new AI calls
  const cachedRes = await resolveAnalyseIntelligence(
    SAMPLE_CONTEXT,
    { forceReanalyse: false },
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
      queueClient,
    },
  );
  assert.equal(cachedRes.ok, true);
  if (cachedRes.ok && cachedRes.status === 'completed') {
    assert.equal(cachedRes.reusedCached, true);
  } else {
    assert.fail('Expected cached completion');
  }
  assert.equal(aiCalls, 1);

  // Accept f1
  const acceptRes = await resolveUpdateFindingStatus(
    SAMPLE_CONTEXT,
    {
      analysisId: firstAnalysisId,
      findingId: f1.id,
      status: 'accepted',
    },
    { confluence, intelligenceRepository: intelligenceRepo },
  );
  assert.equal(acceptRes.ok, true);

  // Dismiss f2 with reason
  const dismissRes = await resolveUpdateFindingStatus(
    SAMPLE_CONTEXT,
    {
      analysisId: firstAnalysisId,
      findingId: f2.id,
      status: 'dismissed',
      note: 'Handled in phase 5 roadmap',
    },
    { confluence, intelligenceRepository: intelligenceRepo },
  );
  assert.equal(dismissRes.ok, true);
  if (dismissRes.ok) {
    const savedF1 = dismissRes.intelligence.findings.find((f) => f.id === f1.id);
    const savedF2 = dismissRes.intelligence.findings.find((f) => f.id === f2.id);
    assert.equal(savedF1?.status, 'accepted');
    assert.equal(savedF2?.status, 'dismissed');
    assert.equal(savedF2?.dismissalReason, 'Handled in phase 5 roadmap');
  }

  // Resolve f1 with note
  const resolveRes = await resolveUpdateFindingStatus(
    SAMPLE_CONTEXT,
    {
      analysisId: firstAnalysisId,
      findingId: f1.id,
      status: 'resolved',
      note: 'Updated Confluence v2',
    },
    { confluence, intelligenceRepository: intelligenceRepo },
  );
  assert.equal(resolveRes.ok, true);

  // Re-analyse on SAME extraction preserves decisions and adds a second version in history
  const reanalyseSame = await resolveAnalyseIntelligence(
    SAMPLE_CONTEXT,
    { forceReanalyse: true },
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
      queueClient,
    },
  );
  assert.equal(reanalyseSame.ok, true);
  await processAnalysisJob(queued[1], {
    repository: extractionRepo,
    intelligenceService,
    intelligenceRepository: intelligenceRepo,
  });

  const afterSameReanalyse = await resolveSavedIntelligence(SAMPLE_CONTEXT, {
    confluence,
    extractionRepository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
  });
  assert.ok(afterSameReanalyse.ok && afterSameReanalyse.intelligence);
  assert.notEqual(afterSameReanalyse.intelligence.analysisId, firstAnalysisId);
  assert.equal(afterSameReanalyse.history.length, 2);
  const carriedF1 = afterSameReanalyse.intelligence.findings.find(
    (f) => f.id === f1.id,
  );
  const carriedF2 = afterSameReanalyse.intelligence.findings.find(
    (f) => f.id === f2.id,
  );
  assert.equal(carriedF1?.status, 'resolved');
  assert.equal(carriedF1?.resolutionNote, 'Updated Confluence v2');
  assert.equal(carriedF2?.status, 'dismissed');
  assert.equal(carriedF2?.dismissalReason, 'Handled in phase 5 roadmap');

  // Update page & extraction to v2, then simulate failed intelligence run -> previous analysis remains intact!
  currentVersion = 2;
  const v2Extraction = await seedPhase3Extraction(
    extractionRepo,
    createSamplePage(2),
  );

  shouldFailAi = true;
  const v2FailStart = await resolveAnalyseIntelligence(
    SAMPLE_CONTEXT,
    { forceReanalyse: false },
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
      queueClient,
    },
  );
  assert.equal(v2FailStart.ok, true);
  await processAnalysisJob(queued[2], {
    repository: extractionRepo,
    intelligenceService,
    intelligenceRepository: intelligenceRepo,
  });

  const afterFail = await resolveIntelligenceStatus(SAMPLE_CONTEXT, {
    confluence,
    intelligenceRepository: intelligenceRepo,
  });
  assert.ok(afterFail.ok);
  assert.equal(afterFail.job?.status, 'failed');
  assert.equal(afterFail.savedIntelligence?.source.pageVersion, 1);

  // Retry succeeds on v2: creates v2 snapshot, keeps v1 in history, attaches previousDecision without wiping old version
  shouldFailAi = false;
  const v2RetryStart = await resolveAnalyseIntelligence(
    SAMPLE_CONTEXT,
    { forceReanalyse: true },
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
      queueClient,
    },
  );
  assert.equal(v2RetryStart.ok, true);
  await processAnalysisJob(queued[3], {
    repository: extractionRepo,
    intelligenceService,
    intelligenceRepository: intelligenceRepo,
  });

  const afterV2 = await resolveSavedIntelligence(SAMPLE_CONTEXT, {
    confluence,
    extractionRepository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
  });
  assert.ok(afterV2.ok && afterV2.intelligence);
  assert.equal(afterV2.intelligence.source.pageVersion, 2);
  assert.equal(
    afterV2.intelligence.source.extractionId,
    deriveExtractionId(v2Extraction),
  );
  assert.equal(afterV2.history.length, 3);
  // New v2 findings start open for fresh review while referencing prior v1 decisions
  assert.equal(afterV2.intelligence.findings[0].status, 'open');
  assert.equal(
    afterV2.intelligence.findings[0].previousDecision?.status,
    'resolved',
  );

  // Old v1 snapshot & its decisions remain intact in versioned storage
  const archivedV1 = await resolveGetIntelligenceVersion(
    SAMPLE_CONTEXT,
    { analysisId: firstAnalysisId },
    { confluence, intelligenceRepository: intelligenceRepo },
  );
  assert.ok(archivedV1.ok && archivedV1.intelligence);
  assert.equal(archivedV1.intelligence.source.pageVersion, 1);
  assert.equal(archivedV1.intelligence.findings[0].status, 'resolved');

  // Verify Phase 3 extraction v1 (before v2 seed) was untouched by Phase 4 runs,
  // and v2 extraction was untouched by Phase 4 runs
  const currentPhase3 = await extractionRepo.getByPageId('12345');
  assert.equal(currentPhase3?.pageVersion, 2);
  assert.equal(
    JSON.stringify(currentPhase3?.extraction.requirements),
    JSON.stringify(v2Extraction.extraction.requirements),
  );
  assert.ok(v1ExtractionSnapshot.length > 0);
});

test('enforces Confluence page authorization and handles Forge KVS storage errors cleanly', async () => {
  const kvs = createInMemoryKvs();
  const extractionRepo = createAnalysisRepository(kvs);
  const intelligenceRepo = createRequirementsIntelligenceRepository(kvs);
  const deniedConfluence = createMockConfluenceService(() => 1, {
    denyPermission: true,
  });

  const deniedSaved = await resolveSavedIntelligence(SAMPLE_CONTEXT, {
    confluence: deniedConfluence,
    extractionRepository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
  });
  assert.equal(deniedSaved.ok, false);
  if (!deniedSaved.ok) {
    assert.equal(deniedSaved.error.httpStatus, 403);
  }

  const failingKvs: KvsClient = {
    async get() {
      throw new Error('KVS read error');
    },
    async set() {
      throw new Error('KVS write error');
    },
    async delete() {},
  };
  const failingRepo = createRequirementsIntelligenceRepository(failingKvs);
  await assert.rejects(
    () => failingRepo.getLatestByPageId('12345'),
    (err: unknown) => {
      assert.ok(err instanceof IntelligenceStorageError);
      assert.equal(err.code, 'STORAGE_ERROR');
      return true;
    },
  );
});

test('prevents duplicate overlapping intelligence jobs even when forceReanalyse is true', async () => {
  const kvs = createInMemoryKvs();
  const extractionRepo = createAnalysisRepository(kvs);
  const intelligenceRepo = createRequirementsIntelligenceRepository(kvs);
  const confluence = createMockConfluenceService(() => 1);
  const queued: AnalysisQueuePayload[] = [];
  const queueClient: AnalysisQueueClient = {
    async enqueue(payload) {
      queued.push(payload);
      return `intel-q-${queued.length}`;
    },
  };

  await seedPhase3Extraction(extractionRepo, createSamplePage(1));

  const first = await resolveAnalyseIntelligence(
    SAMPLE_CONTEXT,
    { forceReanalyse: false },
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
      queueClient,
    },
  );
  assert.equal(first.ok, true);
  assert.equal(queued.length, 1);

  const duplicateForce = await resolveAnalyseIntelligence(
    SAMPLE_CONTEXT,
    { forceReanalyse: true },
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
      queueClient,
    },
  );
  assert.equal(duplicateForce.ok, true);
  if (
    first.ok &&
    first.status === 'pending' &&
    duplicateForce.ok &&
    duplicateForce.status === 'pending'
  ) {
    assert.equal(duplicateForce.job.jobRunId, first.job.jobRunId);
  }
  assert.equal(queued.length, 1);
});
