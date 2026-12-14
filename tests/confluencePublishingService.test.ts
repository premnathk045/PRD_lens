import assert from 'node:assert/strict';
import test from 'node:test';
import type { Route } from '@forge/api';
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
import { createConfluencePublicationRepository } from '../src/backend/repositories/ConfluencePublicationRepository';
import { createEngineeringSpecificationRepository } from '../src/backend/repositories/EngineeringSpecificationRepository';
import { createRequirementsIntelligenceRepository } from '../src/backend/repositories/RequirementsIntelligenceRepository';
import {
  createConfluencePublishingService,
  type ConfluencePublishingService,
} from '../src/backend/services/ConfluencePublishingService';
import type {
  ConfluenceApiClient,
  ConfluenceRequestInit,
  ConfluenceRequestResult,
  ConfluenceService,
} from '../src/backend/services/confluenceService';
import type {
  ConfluencePageData,
  ForgeResolverContext,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../src/backend/types/index';

function createInMemoryKvs(options?: {
  shouldFailPubSet?: () => boolean;
}): KvsClient {
  const store = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return store.get(key) as T | undefined;
    },
    async set<T>(key: string, value: T) {
      if (
        options?.shouldFailPubSet?.() &&
        key.startsWith('prd:pub:latest:')
      ) {
        throw new Error('Simulated Forge KVS write failure');
      }
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
  };
}

function createSamplePage(
  versionNumber: number,
  overrides: Partial<ConfluencePageData> = {},
): ConfluencePageData {
  return {
    id: '12345',
    title: 'Ticket Notifications PRD',
    status: 'current',
    contentType: 'page',
    space: { id: '67890', key: 'PRD', name: 'Product' },
    version: { number: versionNumber },
    webUrl: 'https://example.atlassian.net/wiki/spaces/PRD/pages/12345',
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
    ...overrides,
  };
}

function createMockConfluenceService(
  getPage: () => ConfluencePageData,
): ConfluenceService {
  return {
    getModuleStatus: () => ({
      configured: true,
      apiTarget: 'Confluence Cloud REST API v2',
    }),
    extractContext: (ext, meta) =>
      ext?.content?.id
        ? {
            contentId: ext.content.id,
            contentType: ext.content.type ?? 'page',
            spaceId: ext.space?.id,
            spaceKey: ext.space?.key,
            siteUrl: meta?.siteUrl,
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
      const page = getPage();
      return {
        ok: true,
        context: {
          contentId: page.id,
          contentType: 'page',
          spaceId: page.space.id,
          spaceKey: page.space.key,
          siteUrl: ctx?.siteUrl ?? 'https://example.atlassian.net',
        },
        page,
      };
    },
  };
}

interface MockStoredConfluencePage {
  id: string;
  title: string;
  status: string;
  spaceId: string;
  parentId?: string;
  versionNumber: number;
  body: {
    representation: 'atlas_doc_format';
    value: string;
  };
  webui: string;
}

function createJsonResponse(
  status: number,
  data: unknown,
): ConfluenceRequestResult {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status >= 200 && status < 300 ? 'OK' : 'Error',
    async json() {
      return data;
    },
  };
}

interface MockConfluenceApiHarness {
  client: ConfluenceApiClient;
  pages: Map<string, MockStoredConfluencePage>;
  postCount: () => number;
  putCount: () => number;
  lastPostBody: () => Record<string, unknown> | null;
  lastPutBody: () => Record<string, unknown> | null;
  setNextPutStatus: (status: number | null) => void;
  setNextPostStatus: (status: number | null) => void;
}

function createMockConfluenceApiHarness(): MockConfluenceApiHarness {
  const pages = new Map<string, MockStoredConfluencePage>();
  let nextId = 9001;
  let posts = 0;
  let puts = 0;
  let lastPost: Record<string, unknown> | null = null;
  let lastPut: Record<string, unknown> | null = null;
  let forcedPutStatus: number | null = null;
  let forcedPostStatus: number | null = null;

  const client: ConfluenceApiClient = {
    async requestAsUser(path: Route, init?: ConfluenceRequestInit) {
      const method = (init?.method ?? 'GET').toUpperCase();
      const url = new URL(`https://example.atlassian.net${path.value}`);

      if (method === 'GET' && url.pathname === '/wiki/api/v2/pages') {
        const spaceId = url.searchParams.get('space-id');
        const title = url.searchParams.get('title');
        const status = url.searchParams.get('status') ?? 'current';
        const results = Array.from(pages.values())
          .filter(
            (p) =>
              (!spaceId || p.spaceId === spaceId) &&
              (!title || p.title === title) &&
              p.status === status,
          )
          .map((p) => ({
            id: p.id,
            title: p.title,
            status: p.status,
            spaceId: p.spaceId,
            parentId: p.parentId,
            version: { number: p.versionNumber },
            _links: {
              base: 'https://example.atlassian.net/wiki',
              webui: p.webui,
            },
          }));
        return createJsonResponse(200, { results });
      }

      if (method === 'POST' && url.pathname === '/wiki/api/v2/pages') {
        if (forcedPostStatus !== null) {
          const s = forcedPostStatus;
          forcedPostStatus = null;
          return createJsonResponse(s, { message: `Forced status ${s}` });
        }
        posts += 1;
        const payload = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
        lastPost = payload;
        const id = String(nextId++);
        const bodyObj = payload.body as {
          representation: 'atlas_doc_format';
          value: string;
        };
        const created: MockStoredConfluencePage = {
          id,
          title: String(payload.title),
          status: String(payload.status ?? 'current'),
          spaceId: String(payload.spaceId),
          parentId: payload.parentId ? String(payload.parentId) : undefined,
          versionNumber: 1,
          body: bodyObj,
          webui: `/spaces/PRD/pages/${id}/Published`,
        };
        pages.set(id, created);
        return createJsonResponse(200, {
          id: created.id,
          title: created.title,
          status: created.status,
          spaceId: created.spaceId,
          parentId: created.parentId,
          version: { number: created.versionNumber },
          _links: {
            base: 'https://example.atlassian.net/wiki',
            webui: created.webui,
          },
        });
      }

      const pageIdMatch = /^\/wiki\/api\/v2\/pages\/([^/]+)$/.exec(
        url.pathname,
      );
      if (pageIdMatch) {
        const targetId = pageIdMatch[1];
        const existing = pages.get(targetId);

        if (method === 'GET') {
          if (!existing) {
            return createJsonResponse(404, { message: 'Not found' });
          }
          const includeBody =
            url.searchParams.get('body-format') === 'atlas_doc_format';
          return createJsonResponse(200, {
            id: existing.id,
            title: existing.title,
            status: existing.status,
            spaceId: existing.spaceId,
            parentId: existing.parentId,
            version: { number: existing.versionNumber },
            ...(includeBody
              ? {
                  body: {
                    atlas_doc_format: {
                      representation: 'atlas_doc_format',
                      value: existing.body.value,
                    },
                  },
                }
              : {}),
            _links: {
              base: 'https://example.atlassian.net/wiki',
              webui: existing.webui,
            },
          });
        }

        if (method === 'PUT') {
          if (forcedPutStatus !== null) {
            const s = forcedPutStatus;
            forcedPutStatus = null;
            return createJsonResponse(s, { message: `Forced status ${s}` });
          }
          puts += 1;
          if (!existing) {
            return createJsonResponse(404, { message: 'Not found' });
          }
          const payload = JSON.parse(init?.body ?? '{}') as Record<
            string,
            unknown
          >;
          lastPut = payload;
          const requestedVersion = (
            payload.version as { number?: number } | undefined
          )?.number;
          if (requestedVersion !== existing.versionNumber + 1) {
            return createJsonResponse(409, { message: 'Version mismatch' });
          }
          existing.title = String(payload.title);
          existing.versionNumber = requestedVersion;
          existing.body = payload.body as {
            representation: 'atlas_doc_format';
            value: string;
          };
          return createJsonResponse(200, {
            id: existing.id,
            title: existing.title,
            status: existing.status,
            spaceId: existing.spaceId,
            parentId: existing.parentId,
            version: { number: existing.versionNumber },
            _links: {
              base: 'https://example.atlassian.net/wiki',
              webui: existing.webui,
            },
          });
        }
      }

      throw new Error(`Unexpected Confluence call: ${method} ${path.value}`);
    },
  };

  return {
    client,
    pages,
    postCount: () => posts,
    putCount: () => puts,
    lastPostBody: () => lastPost,
    lastPutBody: () => lastPut,
    setNextPutStatus: (s) => {
      forcedPutStatus = s;
    },
    setNextPostStatus: (s) => {
      forcedPostStatus = s;
    },
  };
}

const SAMPLE_CONTEXT: ForgeResolverContext = {
  accountId: 'user-eng-lead-1',
  siteUrl: 'https://example.atlassian.net',
  extension: {
    content: { id: '12345', type: 'page' },
    space: { id: '67890', key: 'PRD' },
  },
};

async function seedSpecWorkflow(params: {
  extractionRepo: ReturnType<typeof createAnalysisRepository>;
  intelligenceRepo: ReturnType<typeof createRequirementsIntelligenceRepository>;
  engSpecRepo: ReturnType<typeof createEngineeringSpecificationRepository>;
  page: ConfluencePageData;
  reviewStatus: 'draft' | 'in_review' | 'approved';
}): Promise<StoredEngineeringSpecification> {
  const { extractionRepo, intelligenceRepo, engSpecRepo, page, reviewStatus } =
    params;
  const extService = createRequirementsExtractionService({
    provider: new MockAIProvider(),
  });
  const extOut = await extService.extractFromPage(page);
  const extraction: StoredPrdAnalysis = {
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: page.version.number,
    schemaVersion: '1.0',
    extraction: extOut.extraction,
    provider: 'mock',
    model: 'mock',
    analyzedAt: extOut.analyzedAt,
    isMock: true,
  };
  await extractionRepo.save(extraction);

  const intelService = createRequirementsIntelligenceService({
    provider: new MockAIProvider(),
  });
  const intelOut = await intelService.analyseRequirements({
    savedExtraction: extraction,
    page,
  });
  const intelligence: StoredRequirementsIntelligence = {
    ...intelOut.document,
    analysisId: intelOut.analysisId,
    pageTitle: page.title,
    spaceId: page.space.id,
    isMock: true,
  };
  await intelligenceRepo.save(intelligence);

  const specService = createEngineeringSpecificationService({
    provider: new MockAIProvider(),
  });
  const specOut = await specService.generateSpecification({
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    page,
    acknowledgeUnresolvedRisks: true,
  });

  const now = '2026-12-12T12:00:00.000Z';
  const stored: StoredEngineeringSpecification = {
    specificationId: specOut.specificationId,
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: page.version.number,
    extractionId: deriveExtractionId(extraction),
    intelligenceAnalysisId: intelligence.analysisId,
    schemaVersion: '1.0',
    originalSpecification: specOut.document,
    editedSpecification: structuredClone(specOut.document),
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: {
      status: reviewStatus,
      lastModifiedAt: now,
      ...(reviewStatus === 'approved'
        ? { approvedAt: now, approvedByAccountId: 'user-eng-lead-1' }
        : {}),
    },
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: specOut.document.metadata.generatedAt,
    lastUpdatedAt: now,
    acknowledgedUnresolvedRisks: true,
  };
  await engSpecRepo.save(stored);
  return stored;
}

function createHarness(options?: {
  initialPage?: ConfluencePageData;
  shouldFailPubSet?: () => boolean;
}) {
  let currentPage = options?.initialPage ?? createSamplePage(1);
  const kvs = createInMemoryKvs({
    shouldFailPubSet: options?.shouldFailPubSet,
  });
  const extractionRepo = createAnalysisRepository(kvs);
  const intelligenceRepo = createRequirementsIntelligenceRepository(kvs);
  const engSpecRepo = createEngineeringSpecificationRepository(kvs);
  const pubRepo = createConfluencePublicationRepository(kvs);
  const apiHarness = createMockConfluenceApiHarness();
  const confluence = createMockConfluenceService(() => currentPage);
  const service: ConfluencePublishingService = createConfluencePublishingService({
    confluence,
    apiClient: apiHarness.client,
    extractionRepository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
    engineeringSpecRepository: engSpecRepo,
    publicationRepository: pubRepo,
  });

  return {
    getCurrentPage: () => currentPage,
    setCurrentPage: (next: ConfluencePageData) => {
      currentPage = next;
    },
    kvs,
    extractionRepo,
    intelligenceRepo,
    engSpecRepo,
    pubRepo,
    apiHarness,
    service,
  };
}

test('blocks draft and in-review specifications, allows approved specification first publication with correct parent & title', async () => {
  const h = createHarness();
  const spec = await seedSpecWorkflow({
    extractionRepo: h.extractionRepo,
    intelligenceRepo: h.intelligenceRepo,
    engSpecRepo: h.engSpecRepo,
    page: h.getCurrentPage(),
    reviewStatus: 'draft',
  });

  // 1. Draft cannot be published
  const draftAttempt = await h.service.publish(SAMPLE_CONTEXT);
  assert.equal(draftAttempt.ok, false);
  if (!draftAttempt.ok) {
    assert.equal(draftAttempt.error.code, 'SPEC_NOT_APPROVED');
  }
  assert.equal(h.apiHarness.postCount(), 0);

  // 2. In-review cannot be published
  await h.engSpecRepo.updateReviewStatus({
    pageId: h.getCurrentPage().id,
    specificationId: spec.specificationId,
    status: 'in_review',
    actorAccountId: 'user-eng-lead-1',
  });
  const inReviewAttempt = await h.service.publish(SAMPLE_CONTEXT);
  assert.equal(inReviewAttempt.ok, false);
  if (!inReviewAttempt.ok) {
    assert.equal(inReviewAttempt.error.code, 'SPEC_NOT_APPROVED');
  }
  assert.equal(h.apiHarness.postCount(), 0);

  // 3. Approved specification succeeds and uses correct parentId and predictable title
  await h.engSpecRepo.updateReviewStatus({
    pageId: h.getCurrentPage().id,
    specificationId: spec.specificationId,
    status: 'approved',
    actorAccountId: 'user-eng-lead-1',
  });

  const publishRes = await h.service.publish(SAMPLE_CONTEXT);
  assert.equal(publishRes.ok, true);
  if (!publishRes.ok) {
    return;
  }

  assert.equal(publishRes.action, 'created');
  assert.equal(h.apiHarness.postCount(), 1);
  const posted = h.apiHarness.lastPostBody()!;
  assert.equal(posted.parentId, '12345');
  assert.equal(posted.spaceId, '67890');
  assert.equal(
    posted.title,
    '[PRD Lenses] Engineering Specification — Ticket Notifications PRD',
  );
  const postedBody = posted.body as { representation: string; value: string };
  assert.equal(postedBody.representation, 'atlas_doc_format');
  assert.ok(postedBody.value.includes('PRD Lenses'));
  assert.ok(postedBody.value.includes('CONFIRMED REQUIREMENT'));
  assert.ok(postedBody.value.includes('REQ-F-001'));

  assert.equal(publishRes.publication.publishedPageId, '9001');
  assert.equal(publishRes.publication.publishedPageVersion, 1);
  assert.equal(publishRes.publication.specificationVersion, 1);
  assert.equal(
    publishRes.publication.publishedPageUrl,
    'https://example.atlassian.net/wiki/spaces/PRD/pages/9001/Published',
  );
  assert.equal(publishRes.publication.publicationHistory.length, 1);

  // 4. Reopening retrieves saved publication status
  const reopened = await h.service.getPublicationStatus(SAMPLE_CONTEXT);
  assert.equal(reopened.ok, true);
  if (reopened.ok) {
    assert.equal(reopened.effectiveStatus, 'published');
    assert.equal(reopened.publication?.publishedPageId, '9001');
    assert.equal(reopened.eligibility.canCreateNew, false);
    assert.equal(reopened.eligibility.canUpdateExisting, true);
  }
});

test('prevents publishing when specification is stale or source PRD mismatches', async () => {
  const h = createHarness();
  const spec = await seedSpecWorkflow({
    extractionRepo: h.extractionRepo,
    intelligenceRepo: h.intelligenceRepo,
    engSpecRepo: h.engSpecRepo,
    page: h.getCurrentPage(),
    reviewStatus: 'approved',
  });

  // 1. Source PRD advances to v2 -> stale extraction/spec prevents publishing
  h.setCurrentPage(createSamplePage(2));
  const staleRes = await h.service.publish(SAMPLE_CONTEXT);
  assert.equal(staleRes.ok, false);
  if (!staleRes.ok) {
    assert.equal(staleRes.error.code, 'STALE_EXTRACTION');
  }
  assert.equal(h.apiHarness.postCount(), 0);

  // 2. Source PRD mismatch (client tries specifying a different pageId or spec belongs to another space)
  h.setCurrentPage(createSamplePage(1));
  const tamperedSourceRes = await h.service.publish(SAMPLE_CONTEXT, {
    pageId: 'other-prd-999',
  } as never);
  assert.equal(tamperedSourceRes.ok, false);
  if (!tamperedSourceRes.ok) {
    assert.equal(tamperedSourceRes.error.code, 'UNAUTHORIZED_TARGET_PAGE');
  }

  // Simulate mismatched space on stored spec
  await h.engSpecRepo.save({
    ...spec,
    spaceId: 'different-space',
  });
  const spaceMismatchRes = await h.service.publish(SAMPLE_CONTEXT);
  assert.equal(spaceMismatchRes.ok, false);
  if (!spaceMismatchRes.ok) {
    assert.equal(spaceMismatchRes.error.code, 'SOURCE_PAGE_MISMATCH');
  }
  assert.equal(h.apiHarness.postCount(), 0);
});

test('prevents duplicate child page creation across sequential retries and concurrent requests', async () => {
  const h = createHarness();
  await seedSpecWorkflow({
    extractionRepo: h.extractionRepo,
    intelligenceRepo: h.intelligenceRepo,
    engSpecRepo: h.engSpecRepo,
    page: h.getCurrentPage(),
    reviewStatus: 'approved',
  });

  // Concurrent double-click
  const [first, second] = await Promise.all([
    h.service.publish(SAMPLE_CONTEXT),
    h.service.publish(SAMPLE_CONTEXT),
  ]);

  assert.equal(first.ok, true);
  assert.equal(second.ok, false);
  if (!second.ok) {
    assert.equal(second.error.code, 'PUBLISH_IN_PROGRESS');
  }
  assert.equal(h.apiHarness.postCount(), 1);

  // Sequential second publish does not create a second page
  const third = await h.service.publish(SAMPLE_CONTEXT);
  assert.equal(third.ok, false);
  if (!third.ok) {
    assert.equal(third.error.code, 'PUBLICATION_ALREADY_EXISTS');
    assert.equal(third.publication?.publishedPageId, '9001');
  }
  assert.equal(h.apiHarness.postCount(), 1);
});

test('updates existing published page with latest Confluence version, handles version conflicts safely, and preserves metadata on failure', async () => {
  const h = createHarness();
  const v1Spec = await seedSpecWorkflow({
    extractionRepo: h.extractionRepo,
    intelligenceRepo: h.intelligenceRepo,
    engSpecRepo: h.engSpecRepo,
    page: h.getCurrentPage(),
    reviewStatus: 'approved',
  });

  const firstPub = await h.service.publish(SAMPLE_CONTEXT);
  assert.equal(firstPub.ok, true);

  // Edit & re-approve spec -> update_available
  const firstFr = v1Spec.editedSpecification.functionalRequirements[0];
  await h.engSpecRepo.editItem({
    pageId: '12345',
    specificationId: v1Spec.specificationId,
    sectionKey: 'functionalRequirements',
    itemId: firstFr.id,
    title: 'Updated: Ticket update alerts',
    description: 'Updated description for Confluence update.',
  });
  await h.engSpecRepo.updateReviewStatus({
    pageId: '12345',
    specificationId: v1Spec.specificationId,
    status: 'approved',
    actorAccountId: 'user-eng-lead-1',
  });

  const statusBeforeUpdate = await h.service.getPublicationStatus(SAMPLE_CONTEXT);
  assert.ok(statusBeforeUpdate.ok);
  assert.equal(statusBeforeUpdate.effectiveStatus, 'update_available');

  // Failed update (500) must NOT destroy existing publication metadata
  h.apiHarness.setNextPutStatus(500);
  const failedUpdate = await h.service.updatePublished(SAMPLE_CONTEXT);
  assert.equal(failedUpdate.ok, false);
  const preservedAfterFail = await h.pubRepo.getByPageId('12345');
  assert.ok(preservedAfterFail);
  assert.equal(preservedAfterFail.publicationStatus, 'published');
  assert.equal(preservedAfterFail.publishedPageId, '9001');
  assert.equal(preservedAfterFail.publishedPageVersion, 1);
  assert.equal(preservedAfterFail.publicationHistory.length, 1);

  // Successful update uses version 2 (1 + 1) and preserves history
  const updateRes = await h.service.updatePublished(SAMPLE_CONTEXT);
  assert.equal(updateRes.ok, true);
  if (!updateRes.ok) {
    return;
  }
  assert.equal(updateRes.action, 'updated');
  assert.equal(h.apiHarness.postCount(), 1);
  assert.equal(h.apiHarness.putCount(), 1);
  assert.equal(updateRes.publication.publishedPageId, '9001');
  assert.equal(updateRes.publication.publishedPageVersion, 2);
  assert.equal(updateRes.publication.specificationVersion, 2);
  assert.equal(updateRes.publication.publicationHistory.length, 2);

  // External Confluence edit bumps remote page version to 3 -> version conflict detected safely without calling PUT
  const remotePage = h.apiHarness.pages.get('9001')!;
  remotePage.versionNumber = 3;

  const conflictRes = await h.service.updatePublished(SAMPLE_CONTEXT);
  assert.equal(conflictRes.ok, false);
  if (!conflictRes.ok) {
    assert.equal(conflictRes.error.code, 'CONFLUENCE_VERSION_CONFLICT');
    assert.equal(conflictRes.error.latestPublishedPageVersion, 3);
  }
  assert.equal(h.apiHarness.putCount(), 1); // Did NOT call PUT blindly!

  // 409 Conflict during PUT race -> retrieves latest version safely without retrying PUT
  const putsBefore409 = h.apiHarness.putCount();
  h.apiHarness.setNextPutStatus(409);
  const put409Res = await h.service.updatePublished(SAMPLE_CONTEXT, {
    expectedPublishedPageVersion: 3,
  });
  assert.equal(put409Res.ok, false);
  if (!put409Res.ok) {
    assert.equal(put409Res.error.code, 'CONFLUENCE_VERSION_CONFLICT');
    assert.equal(put409Res.error.latestPublishedPageVersion, 3);
  }
  assert.equal(h.apiHarness.putCount(), putsBefore409); // Forced 409 short-circuits without retry!

  // Explicit overwrite confirmation with expectedPublishedPageVersion: 3 updates cleanly to v4
  const resolvedRes = await h.service.updatePublished(SAMPLE_CONTEXT, {
    expectedPublishedPageVersion: 3,
  });
  assert.equal(resolvedRes.ok, true);
  if (resolvedRes.ok) {
    assert.equal(resolvedRes.publication.publishedPageVersion, 4);
    assert.equal(resolvedRes.publication.specificationVersion, 3);
  }
});

test('recovers from partial failure when Confluence creates page but metadata persistence fails', async () => {
  let failPubWrites = true;
  const h = createHarness({
    shouldFailPubSet: () => failPubWrites,
  });

  await seedSpecWorkflow({
    extractionRepo: h.extractionRepo,
    intelligenceRepo: h.intelligenceRepo,
    engSpecRepo: h.engSpecRepo,
    page: h.getCurrentPage(),
    reviewStatus: 'approved',
  });

  // Attempt 1: Confluence creates page 9001, then KVS persistence fails
  const attempt1 = await h.service.publish(SAMPLE_CONTEXT);
  assert.equal(attempt1.ok, false);
  if (!attempt1.ok) {
    assert.equal(attempt1.error.code, 'METADATA_PERSISTENCE_FAILED');
  }
  assert.equal(h.apiHarness.postCount(), 1);
  assert.equal(await h.pubRepo.getByPageId('12345'), null);

  // KVS recovers; Attempt 2 (retry publish) discovers page 9001 and recovers without creating a second page
  failPubWrites = false;
  const attempt2 = await h.service.publish(SAMPLE_CONTEXT);
  assert.equal(attempt2.ok, true);
  if (attempt2.ok) {
    assert.equal(attempt2.action, 'recovered');
    assert.equal(attempt2.publication.publishedPageId, '9001');
  }
  assert.equal(h.apiHarness.postCount(), 1);
  assert.ok(await h.pubRepo.getByPageId('12345'));
});

test('rejects arbitrary target page manipulation and prevents overwriting non-PRD-Lenses pages', async () => {
  const h = createHarness();
  await seedSpecWorkflow({
    extractionRepo: h.extractionRepo,
    intelligenceRepo: h.intelligenceRepo,
    engSpecRepo: h.engSpecRepo,
    page: h.getCurrentPage(),
    reviewStatus: 'approved',
  });

  // Seed an arbitrary sibling/child page created by a human user
  h.apiHarness.pages.set('77777', {
    id: '77777',
    title: 'Manual Architecture Notes',
    status: 'current',
    spaceId: '67890',
    parentId: '12345',
    versionNumber: 5,
    body: {
      representation: 'atlas_doc_format',
      value: JSON.stringify({
        version: 1,
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Manual notes' }],
          },
        ],
      }),
    },
    webui: '/spaces/PRD/pages/77777',
  });

  const firstPub = await h.service.publish(SAMPLE_CONTEXT);
  assert.equal(firstPub.ok, true);

  // Manipulated frontend payload attempting to overwrite arbitrary child page 77777
  const tamperedUpdate = await h.service.updatePublished(SAMPLE_CONTEXT, {
    targetPublishedPageId: '77777',
  });
  assert.equal(tamperedUpdate.ok, false);
  if (!tamperedUpdate.ok) {
    assert.equal(tamperedUpdate.error.code, 'UNAUTHORIZED_TARGET_PAGE');
  }
  assert.equal(h.apiHarness.putCount(), 0);
  assert.equal(h.apiHarness.pages.get('77777')?.versionNumber, 5);

  // Even if someone passes raw publishedPageId field
  const rawTamperedUpdate = await h.service.updatePublished(SAMPLE_CONTEXT, {
    publishedPageId: '77777',
  } as never);
  assert.equal(rawTamperedUpdate.ok, false);
  if (!rawTamperedUpdate.ok) {
    assert.equal(rawTamperedUpdate.error.code, 'UNAUTHORIZED_TARGET_PAGE');
  }
  assert.equal(h.apiHarness.putCount(), 0);

  // Even if the recorded child page 9001 was moved under another parent in Confluence, refuse PUT
  const published = h.apiHarness.pages.get('9001')!;
  published.parentId = '88888';
  const movedPageUpdate = await h.service.updatePublished(SAMPLE_CONTEXT);
  assert.equal(movedPageUpdate.ok, false);
  if (!movedPageUpdate.ok) {
    assert.equal(movedPageUpdate.error.code, 'UNAUTHORIZED_TARGET_PAGE');
  }
  assert.equal(h.apiHarness.putCount(), 0);
});

test('reopening recovers partial failure from Confluence and flags non-PRD-Lenses title collisions', async () => {
  // 1. Reopening via getPublicationStatus recovers orphaned PRD Lenses child page after KVS write failure
  let failPubWrites = true;
  const h = createHarness({
    shouldFailPubSet: () => failPubWrites,
  });
  await seedSpecWorkflow({
    extractionRepo: h.extractionRepo,
    intelligenceRepo: h.intelligenceRepo,
    engSpecRepo: h.engSpecRepo,
    page: h.getCurrentPage(),
    reviewStatus: 'approved',
  });

  const failedSaveAttempt = await h.service.publish(SAMPLE_CONTEXT);
  assert.equal(failedSaveAttempt.ok, false);
  assert.equal(h.apiHarness.postCount(), 1);

  failPubWrites = false;
  const statusAfterReopen = await h.service.getPublicationStatus(SAMPLE_CONTEXT);
  assert.equal(statusAfterReopen.ok, true);
  if (statusAfterReopen.ok) {
    assert.equal(statusAfterReopen.recoveredFromConfluence, true);
    assert.equal(statusAfterReopen.publication?.publishedPageId, '9001');
    assert.equal(statusAfterReopen.effectiveStatus, 'published');
  }

  // 2. Non-PRD-Lenses page with colliding title triggers TITLE_CONFLICT and is never overwritten
  const h2 = createHarness();
  await seedSpecWorkflow({
    extractionRepo: h2.extractionRepo,
    intelligenceRepo: h2.intelligenceRepo,
    engSpecRepo: h2.engSpecRepo,
    page: h2.getCurrentPage(),
    reviewStatus: 'approved',
  });
  h2.apiHarness.pages.set('55555', {
    id: '55555',
    title: '[PRD Lenses] Engineering Specification — Ticket Notifications PRD',
    status: 'current',
    spaceId: '67890',
    parentId: '12345',
    versionNumber: 2,
    body: {
      representation: 'atlas_doc_format',
      value: JSON.stringify({
        version: 1,
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'User authored manual page' }],
          },
        ],
      }),
    },
    webui: '/spaces/PRD/pages/55555',
  });

  const collisionRes = await h2.service.publish(SAMPLE_CONTEXT);
  assert.equal(collisionRes.ok, false);
  if (!collisionRes.ok) {
    assert.equal(collisionRes.error.code, 'TITLE_CONFLICT');
  }
  assert.equal(h2.apiHarness.postCount(), 0);
  assert.equal(h2.apiHarness.putCount(), 0);
});
