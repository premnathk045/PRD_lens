import assert from 'node:assert/strict';
import test from 'node:test';
import { MockAIProvider } from '../src/backend/ai/providers/MockAIProvider';
import { createEngineeringSpecificationService } from '../src/backend/ai/services/EngineeringSpecificationService';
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
  createEngineeringSpecificationRepository,
  EngineeringSpecStorageError,
} from '../src/backend/repositories/EngineeringSpecificationRepository';
import { createRequirementsIntelligenceRepository } from '../src/backend/repositories/RequirementsIntelligenceRepository';
import {
  resolveDecideEngineeringRecommendation,
  resolveEditEngineeringSpecItem,
  resolveEngineeringSpecStatus,
  resolveGenerateEngineeringSpec,
  resolveGetEngineeringSpecVersion,
  resolveSavedEngineeringSpec,
  resolveUpdateEngineeringSpecReview,
  resolveUpsertEngineeringClarification,
  type AnalysisQueueClient,
} from '../src/backend/resolvers/index';
import type { ConfluenceService } from '../src/backend/services/confluenceService';
import type {
  ConfluencePageData,
  ForgeResolverContext,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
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
  accountId: 'user-eng-lead-1',
  extension: {
    content: { id: '12345', type: 'page' },
    space: { id: '67890', key: 'PRD' },
  },
};

async function seedPhase3And4(
  extractionRepo: ReturnType<typeof createAnalysisRepository>,
  intelligenceRepo: ReturnType<typeof createRequirementsIntelligenceRepository>,
  page: ConfluencePageData,
  options: { resolveAllHighFindings?: boolean } = {},
): Promise<{
  extraction: StoredPrdAnalysis;
  intelligence: StoredRequirementsIntelligence;
}> {
  const extractionService = createRequirementsExtractionService({
    provider: new MockAIProvider(),
  });
  const extOut = await extractionService.extractFromPage(page);
  const extraction: StoredPrdAnalysis = {
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: page.version.number,
    schemaVersion: extOut.extraction.schemaVersion,
    extraction: extOut.extraction,
    provider: extOut.provider,
    model: extOut.model,
    analyzedAt: extOut.analyzedAt,
    isMock: extOut.isMock,
    chunkCount: extOut.chunkCount,
  };
  await extractionRepo.save(extraction);

  const intelligenceService = createRequirementsIntelligenceService({
    provider: new MockAIProvider(),
  });
  const intelOut = await intelligenceService.analyseRequirements({
    savedExtraction: extraction,
    page,
  });

  const findings = options.resolveAllHighFindings
    ? intelOut.document.findings.map((f) => ({
        ...f,
        status: 'resolved' as const,
        resolutionNote: 'Clarified in review',
      }))
    : intelOut.document.findings;

  const intelligence: StoredRequirementsIntelligence = {
    ...intelOut.document,
    findings,
    analysisId: intelOut.analysisId,
    pageTitle: page.title,
    spaceId: page.space.id,
    isMock: intelOut.isMock,
    batchCount: intelOut.batchCount,
    validationSummary: intelOut.validationSummary,
  };
  await intelligenceRepo.save(intelligence);

  return { extraction, intelligence };
}

test('enforces Phase 3 & Phase 4 preconditions and high-severity acknowledgement before generation', async () => {
  const kvs = createInMemoryKvs();
  const extractionRepo = createAnalysisRepository(kvs);
  const intelligenceRepo = createRequirementsIntelligenceRepository(kvs);
  const engSpecRepo = createEngineeringSpecificationRepository(kvs);
  const queued: AnalysisQueuePayload[] = [];
  const queueClient: AnalysisQueueClient = {
    async enqueue(payload) {
      queued.push(payload);
      return `q-${queued.length}`;
    },
  };

  let currentVersion = 1;
  const confluence = createMockConfluenceService(() => currentVersion);
  const deps = {
    confluence,
    extractionRepository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
    engineeringSpecRepository: engSpecRepo,
    queueClient,
  };

  // 1. Missing Phase 3 extraction -> EXTRACTION_REQUIRED
  const missingExt = await resolveGenerateEngineeringSpec(SAMPLE_CONTEXT, {}, deps);
  assert.equal(missingExt.ok, false);
  if (!missingExt.ok) {
    assert.equal(missingExt.error.code, 'EXTRACTION_REQUIRED');
  }

  // 2. Seed Phase 3 v1 only -> missing Phase 4 intelligence -> INTELLIGENCE_REQUIRED
  const extractionService = createRequirementsExtractionService({
    provider: new MockAIProvider(),
  });
  const extOut = await extractionService.extractFromPage(createSamplePage(1));
  const v1Ext: StoredPrdAnalysis = {
    pageId: '12345',
    pageTitle: 'Support Notifications PRD',
    spaceId: '67890',
    pageVersion: 1,
    schemaVersion: '1.0',
    extraction: extOut.extraction,
    provider: 'mock',
    model: 'mock',
    analyzedAt: extOut.analyzedAt,
    isMock: true,
  };
  await extractionRepo.save(v1Ext);

  const missingIntel = await resolveGenerateEngineeringSpec(
    SAMPLE_CONTEXT,
    {},
    deps,
  );
  assert.equal(missingIntel.ok, false);
  if (!missingIntel.ok) {
    assert.equal(missingIntel.error.code, 'INTELLIGENCE_REQUIRED');
  }

  // 3. Seed Phase 4 v1 with open high finding, then advance PRD to v2 -> STALE_EXTRACTION
  await seedPhase3And4(extractionRepo, intelligenceRepo, createSamplePage(1));
  currentVersion = 2;
  const staleExt = await resolveGenerateEngineeringSpec(SAMPLE_CONTEXT, {}, deps);
  assert.equal(staleExt.ok, false);
  if (!staleExt.ok) {
    assert.equal(staleExt.error.code, 'STALE_EXTRACTION');
  }

  // 4. Update Phase 3 to v2 while leaving Phase 4 at v1 -> STALE_INTELLIGENCE
  const extV2Out = await extractionService.extractFromPage(createSamplePage(2));
  await extractionRepo.save({
    ...v1Ext,
    pageVersion: 2,
    extraction: extV2Out.extraction,
    analyzedAt: extV2Out.analyzedAt,
  });
  const staleIntel = await resolveGenerateEngineeringSpec(
    SAMPLE_CONTEXT,
    {},
    deps,
  );
  assert.equal(staleIntel.ok, false);
  if (!staleIntel.ok) {
    assert.equal(staleIntel.error.code, 'STALE_INTELLIGENCE');
  }

  // 5. Align Phase 4 to v2 with unresolved high finding, omit acknowledgeUnresolvedRisks -> HIGH_SEVERITY_ACKNOWLEDGEMENT_REQUIRED
  await seedPhase3And4(extractionRepo, intelligenceRepo, createSamplePage(2));
  const needsAck = await resolveGenerateEngineeringSpec(
    SAMPLE_CONTEXT,
    { acknowledgeUnresolvedRisks: false },
    deps,
  );
  assert.equal(needsAck.ok, false);
  if (!needsAck.ok) {
    assert.equal(needsAck.error.code, 'HIGH_SEVERITY_ACKNOWLEDGEMENT_REQUIRED');
  }
  assert.equal(queued.length, 0);
});

test('runs full Phase 5 workflow: generation, caching, item edits, accept/reject recommendations, clarifications, manual approval, reopen, regeneration, and failed regeneration preservation', async () => {
  const kvs = createInMemoryKvs();
  const extractionRepo = createAnalysisRepository(kvs);
  const intelligenceRepo = createRequirementsIntelligenceRepository(kvs);
  const engSpecRepo = createEngineeringSpecificationRepository(kvs);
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
      throw new Error('Simulated Gemini failure');
    }
    return new MockAIProvider().generateStructuredOutput(request);
  });
  const engSpecService = createEngineeringSpecificationService({
    provider: controlledProvider,
  });

  let currentVersion = 1;
  const confluence = createMockConfluenceService(() => currentVersion);
  const deps = {
    confluence,
    extractionRepository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
    engineeringSpecRepository: engSpecRepo,
    queueClient,
  };

  await seedPhase3And4(extractionRepo, intelligenceRepo, createSamplePage(1));

  // 1. Trigger generation with risk acknowledgement
  const genStart = await resolveGenerateEngineeringSpec(
    SAMPLE_CONTEXT,
    { acknowledgeUnresolvedRisks: true },
    deps,
  );
  assert.equal(genStart.ok, true);
  if (genStart.ok) {
    assert.equal(genStart.status, 'pending');
  }
  assert.equal(queued.length, 1);
  assert.equal(queued[0].jobType, 'engineering_spec');

  // Duplicate click while pending reuses existing job
  const dupStart = await resolveGenerateEngineeringSpec(
    SAMPLE_CONTEXT,
    { acknowledgeUnresolvedRisks: true },
    deps,
  );
  assert.equal(dupStart.ok, true);
  assert.equal(queued.length, 1);

  // Worker executes generation
  await processAnalysisJob(queued[0], {
    repository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
    engineeringSpecService: engSpecService,
    engineeringSpecRepository: engSpecRepo,
  });
  assert.equal(aiCalls, 1);

  const statusDone = await resolveEngineeringSpecStatus(SAMPLE_CONTEXT, deps);
  assert.ok(statusDone.ok && statusDone.savedSpecification);
  assert.equal(statusDone.job?.status, 'completed');
  assert.equal(statusDone.savedSpecification.review.status, 'draft');
  const firstSpecId = statusDone.savedSpecification.specificationId;
  const firstFr =
    statusDone.savedSpecification.editedSpecification.functionalRequirements[0];
  const firstComp =
    statusDone.savedSpecification.editedSpecification.systemComponents[0];
  const originalTitle = firstFr.title;

  // 2. Reopening retrieves saved specification without calling AI
  const reopened = await resolveSavedEngineeringSpec(SAMPLE_CONTEXT, deps);
  assert.ok(reopened.ok && reopened.specification);
  assert.equal(reopened.specification.specificationId, firstSpecId);
  assert.equal(reopened.unresolvedHighSeverityCount, 1);

  // Cached reuse without forceRegenerate makes 0 AI calls
  const cachedRes = await resolveGenerateEngineeringSpec(
    SAMPLE_CONTEXT,
    { acknowledgeUnresolvedRisks: true },
    deps,
  );
  assert.ok(cachedRes.ok && cachedRes.status === 'completed');
  assert.equal(cachedRes.reusedCached, true);
  assert.equal(aiCalls, 1);

  // 3. Human review: edit item (preserves originalSpecification, moves review to in_review, never auto-approves)
  const editRes = await resolveEditEngineeringSpecItem(
    SAMPLE_CONTEXT,
    {
      specificationId: firstSpecId,
      sectionKey: 'functionalRequirements',
      itemId: firstFr.id,
      title: 'Edited: Ticket update alerts',
      description: 'Send updated ticket alerts with audit context.',
      rationale: 'Updated by Tech Lead',
    },
    deps,
  );
  assert.ok(editRes.ok);
  assert.equal(
    editRes.specification.originalSpecification.functionalRequirements[0].title,
    originalTitle,
  );
  assert.equal(
    editRes.specification.editedSpecification.functionalRequirements[0].title,
    'Edited: Ticket update alerts',
  );
  assert.equal(editRes.specification.review.status, 'in_review');
  assert.equal(
    editRes.specification.review.lastModifiedByAccountId,
    'user-eng-lead-1',
  );

  // 4. Reject accepting/rejecting a confirmed_requirement, then accept proposed component recommendation
  const invalidDecide = await resolveDecideEngineeringRecommendation(
    SAMPLE_CONTEXT,
    {
      specificationId: firstSpecId,
      sectionKey: 'functionalRequirements',
      itemId: firstFr.id,
      status: 'accepted',
    },
    deps,
  );
  assert.equal(invalidDecide.ok, false);

  const acceptComp = await resolveDecideEngineeringRecommendation(
    SAMPLE_CONTEXT,
    {
      specificationId: firstSpecId,
      sectionKey: 'systemComponents',
      itemId: firstComp.id,
      status: 'accepted',
      note: 'Fits existing service topology',
    },
    deps,
  );
  assert.ok(acceptComp.ok);
  assert.equal(acceptComp.specification.recommendationDecisions[0].status, 'accepted');

  // Reject candidate AC recommendation
  const candidateAc =
    acceptComp.specification.editedSpecification
      .engineeringAcceptanceCriteria[0];
  const rejectAc = await resolveDecideEngineeringRecommendation(
    SAMPLE_CONTEXT,
    {
      specificationId: firstSpecId,
      sectionKey: 'engineeringAcceptanceCriteria',
      itemId: candidateAc.id,
      status: 'rejected',
      note: 'Replace with explicit latency test after PM clarification',
    },
    deps,
  );
  assert.ok(rejectAc.ok);
  assert.equal(
    rejectAc.specification.recommendationDecisions.find(
      (d) => d.itemId === candidateAc.id,
    )?.status,
    'rejected',
  );

  // 5. Add engineering clarification (approved)
  const addClarification = await resolveUpsertEngineeringClarification(
    SAMPLE_CONTEXT,
    {
      specificationId: firstSpecId,
      title: 'Supported notification channels',
      question: 'Which notification channels must MVP support?',
      answer: 'Support in-app notifications and email digests for MVP.',
      approvalStatus: 'approved',
      relatedRequirementIds: ['REQ-F-001'],
      relatedFindingIds: ['FIND-001'],
    },
    deps,
  );
  assert.ok(addClarification.ok);
  assert.equal(addClarification.specification.clarifications.length, 1);
  assert.equal(
    addClarification.specification.clarifications[0].approvalStatus,
    'approved',
  );

  // 6. Explicit manual approval
  const approveRes = await resolveUpdateEngineeringSpecReview(
    SAMPLE_CONTEXT,
    {
      specificationId: firstSpecId,
      status: 'approved',
      reviewNotes: 'Approved for sprint planning.',
    },
    deps,
  );
  assert.ok(approveRes.ok);
  assert.equal(approveRes.specification.review.status, 'approved');
  assert.equal(
    approveRes.specification.review.approvedByAccountId,
    'user-eng-lead-1',
  );
  assert.ok(approveRes.specification.review.approvedAt);

  // Reopen app -> edits, decisions, clarifications, and approval survive
  const reopenedAfterReview = await resolveSavedEngineeringSpec(
    SAMPLE_CONTEXT,
    deps,
  );
  assert.ok(reopenedAfterReview.ok && reopenedAfterReview.specification);
  assert.equal(reopenedAfterReview.specification.review.status, 'approved');
  assert.equal(reopenedAfterReview.specification.itemEdits.length, 1);
  assert.equal(
    reopenedAfterReview.specification.recommendationDecisions.length,
    2,
  );

  // Editing an already-approved spec moves it back to in_review (editing never keeps stale approval),
  // and resetting an edited item restores original AI text!
  const editAfterApprove = await resolveEditEngineeringSpecItem(
    SAMPLE_CONTEXT,
    {
      specificationId: firstSpecId,
      sectionKey: 'functionalRequirements',
      itemId: firstFr.id,
      title: originalTitle,
      description: firstFr.description,
      resetToOriginal: true,
    },
    deps,
  );
  assert.ok(editAfterApprove.ok);
  assert.equal(editAfterApprove.specification.review.status, 'in_review');
  assert.equal(editAfterApprove.specification.itemEdits.length, 0);
  assert.equal(
    editAfterApprove.specification.editedSpecification.functionalRequirements[0]
      .title,
    originalTitle,
  );

  // Re-apply an edit and re-approve so v1 history snapshot records both edit & approved status
  await resolveEditEngineeringSpecItem(
    SAMPLE_CONTEXT,
    {
      specificationId: firstSpecId,
      sectionKey: 'functionalRequirements',
      itemId: firstFr.id,
      title: 'Edited: Ticket update alerts',
      description: 'Send updated ticket alerts with audit context.',
      rationale: 'Updated by Tech Lead',
    },
    deps,
  );
  await resolveUpdateEngineeringSpecReview(
    SAMPLE_CONTEXT,
    {
      specificationId: firstSpecId,
      status: 'approved',
      reviewNotes: 'Re-approved after reset verification.',
    },
    deps,
  );

  // 7. Failed regeneration on v2 preserves v1 approved specification and edits!
  currentVersion = 2;
  await seedPhase3And4(extractionRepo, intelligenceRepo, createSamplePage(2));
  shouldFailAi = true;

  const v2FailStart = await resolveGenerateEngineeringSpec(
    SAMPLE_CONTEXT,
    { acknowledgeUnresolvedRisks: true },
    deps,
  );
  assert.ok(v2FailStart.ok);
  await processAnalysisJob(queued[1], {
    repository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
    engineeringSpecService: engSpecService,
    engineeringSpecRepository: engSpecRepo,
  });

  const statusAfterFail = await resolveEngineeringSpecStatus(
    SAMPLE_CONTEXT,
    deps,
  );
  assert.ok(statusAfterFail.ok);
  assert.equal(statusAfterFail.job?.status, 'failed');
  assert.equal(statusAfterFail.savedSpecification?.specificationId, firstSpecId);
  assert.equal(
    statusAfterFail.savedSpecification?.editedSpecification
      .functionalRequirements[0].title,
    'Edited: Ticket update alerts',
  );

  // 8. Successful regeneration on v2 carries forward approved clarifications into new draft while preserving v1 edits in version history!
  shouldFailAi = false;
  const v2RetryStart = await resolveGenerateEngineeringSpec(
    SAMPLE_CONTEXT,
    { forceRegenerate: true, acknowledgeUnresolvedRisks: true },
    deps,
  );
  assert.ok(v2RetryStart.ok);
  await processAnalysisJob(queued[2], {
    repository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
    engineeringSpecService: engSpecService,
    engineeringSpecRepository: engSpecRepo,
  });

  const reopenedV2 = await resolveSavedEngineeringSpec(SAMPLE_CONTEXT, deps);
  assert.ok(reopenedV2.ok && reopenedV2.specification);
  assert.notEqual(reopenedV2.specification.specificationId, firstSpecId);
  assert.equal(reopenedV2.specification.pageVersion, 2);
  assert.equal(reopenedV2.specification.review.status, 'draft');
  assert.equal(reopenedV2.specification.clarifications.length, 1);
  assert.equal(
    reopenedV2.specification.clarifications[0].carriedOverFromSpecId,
    firstSpecId,
  );
  assert.ok(
    reopenedV2.specification.editedSpecification.functionalRequirements.some(
      (f) => f.clarificationIds?.includes('ENG-CLR-001'),
    ),
  );
  assert.equal(reopenedV2.history.length, 2);

  // Earlier v1 snapshot still has all user edits, decisions, and approval intact
  const v1Archived = await resolveGetEngineeringSpecVersion(
    SAMPLE_CONTEXT,
    { specificationId: firstSpecId },
    deps,
  );
  assert.ok(v1Archived.ok && v1Archived.specification);
  assert.equal(
    v1Archived.specification.editedSpecification.functionalRequirements[0]
      .title,
    'Edited: Ticket update alerts',
  );
  assert.equal(v1Archived.specification.review.status, 'approved');
});

test('handles large records via companion original offload, enforces Confluence permissions, and handles KVS errors cleanly', async () => {
  const kvs = createInMemoryKvs();
  const extractionRepo = createAnalysisRepository(kvs);
  const intelligenceRepo = createRequirementsIntelligenceRepository(kvs);
  const engSpecRepo = createEngineeringSpecificationRepository(kvs);
  const confluence = createMockConfluenceService(() => 1);

  await seedPhase3And4(extractionRepo, intelligenceRepo, createSamplePage(1));
  const extraction = (await extractionRepo.getByPageId('12345'))!;
  const intelligence = (await intelligenceRepo.getLatestByPageId('12345'))!;
  const engSpecService = createEngineeringSpecificationService({
    provider: new MockAIProvider(),
  });
  const out = await engSpecService.generateSpecification({
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    page: createSamplePage(1),
    acknowledgeUnresolvedRisks: true,
  });

  // Pad description to ~70 KB so original + edited (~140 KB) triggers companion original offload
  const largeDoc = structuredClone(out.document);
  largeDoc.implementationConsiderations = Array.from({ length: 12 }, (_, idx) => ({
    id: `ENG-IMP-${String(idx + 1).padStart(3, '0')}`,
    title: `Large consideration ${idx + 1}`,
    description: 'Detail '.repeat(900),
    evidenceClassification: 'recommended_approach' as const,
    relatedRequirementIds: ['REQ-F-001'],
    relatedFindingIds: [],
    sourceEvidence: [],
    considerationType: 'technical_investigation' as const,
  }));

  await engSpecRepo.save({
    specificationId: largeDoc.specificationId,
    pageId: '12345',
    pageTitle: 'Support Notifications PRD',
    spaceId: '67890',
    pageVersion: 1,
    extractionId: deriveExtractionId(extraction),
    intelligenceAnalysisId: intelligence.analysisId,
    schemaVersion: '1.0',
    originalSpecification: largeDoc,
    editedSpecification: structuredClone(largeDoc),
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: { status: 'draft', lastModifiedAt: out.document.metadata.generatedAt },
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: out.document.metadata.generatedAt,
    lastUpdatedAt: out.document.metadata.generatedAt,
    acknowledgedUnresolvedRisks: true,
  });

  const rehydrated = await engSpecRepo.getLatestByPageId('12345');
  assert.ok(rehydrated);
  assert.equal(
    rehydrated.originalSpecification.implementationConsiderations.length,
    12,
  );

  // Denied Confluence access
  const deniedConfluence = createMockConfluenceService(() => 1, {
    denyPermission: true,
  });
  const deniedRes = await resolveSavedEngineeringSpec(SAMPLE_CONTEXT, {
    confluence: deniedConfluence,
    extractionRepository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
    engineeringSpecRepository: engSpecRepo,
  });
  assert.equal(deniedRes.ok, false);
  if (!deniedRes.ok) {
    assert.equal(deniedRes.error.httpStatus, 403);
  }

  // KVS read/write failures
  const failingKvs: KvsClient = {
    async get() {
      throw new Error('KVS read error');
    },
    async set() {
      throw new Error('KVS write error');
    },
    async delete() {},
  };
  const failingRepo = createEngineeringSpecificationRepository(failingKvs);
  await assert.rejects(
    () => failingRepo.getLatestByPageId('12345'),
    (err: unknown) =>
      err instanceof EngineeringSpecStorageError && err.code === 'STORAGE_ERROR',
  );
  assert.ok(confluence);
});
