import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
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
  handler,
  resolveAnalyseIntelligence,
  resolveAnalysePrd,
  resolveCurrentPage,
  resolveEditEngineeringSpecItem,
  resolveGenerateEngineeringSpec,
  resolveGetEngineeringPublicationStatus,
  resolveLauncherSummary,
  resolveListSelectablePrds,
  resolvePublishEngineeringSpec,
  resolveSavedAnalysis,
  resolveSavedEngineeringSpec,
  resolveSavedIntelligence,
  resolveUpdateEngineeringSpecReview,
  resolveUpdateFindingStatus,
  resolveUpdatePublishedEngineeringSpec,
} from '../src/backend/resolvers/index';
import {
  GLOBAL_PAGE_MODULE_KEY,
  type ForgeResolverContext,
} from '../src/backend/types/index';
import { createConfluencePublishingService } from '../src/backend/services/ConfluencePublishingService';
import {
  createConfluenceService,
  type ConfluenceApiClient,
  type ConfluenceRequestResult,
} from '../src/backend/services/confluenceService';
import {
  extractConfluencePageIdFromInput,
  getPrdWorkflowSummary,
  listSelectablePrds,
  type KvsQueryClient,
} from '../src/backend/services/prdWorkspaceService';
import {
  processAnalysisJob,
  type AnalysisQueuePayload,
} from '../src/backend/workers/analysisConsumer';
import { CurrentPrdSection } from '../src/frontend/components/CurrentPrdSection';
import { LauncherCard } from '../src/frontend/components/LauncherCard';
import { PrdSelectorPanel } from '../src/frontend/components/PrdSelectorPanel';
import { PublicationsSection } from '../src/frontend/components/PublicationsSection';
import { WorkspaceOverviewSection } from '../src/frontend/components/WorkspaceOverviewSection';
import {
  buildGlobalPageModulePath,
  buildWorkspaceSearch,
  parseWorkspaceLocation,
} from '../src/frontend/routing/workspaceRouting';
import type {
  ConfluencePageData,
  PrdWorkflowStatusSummary,
} from '../src/shared/types';

function createInMemoryKvs(): KvsClient & { keys: () => string[] } {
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
    keys() {
      return Array.from(store.keys());
    },
  };
}

function createMockJsonResponse(
  status: number,
  body: unknown,
): ConfluenceRequestResult {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    async json() {
      return body;
    },
  };
}

interface MockPageRecord {
  id: string;
  title: string;
  spaceId: string;
  spaceKey: string;
  spaceName: string;
  version: number;
  status: 'current' | 'archived' | 'trashed';
  parentId?: string;
  bodyStorage: string;
  allowedForUser?: boolean;
}

function createConfluenceFixtureHarness(initialPages: MockPageRecord[]) {
  const pages = new Map(initialPages.map((p) => [p.id, { ...p }]));
  let nextId = 9001;

  const apiClient: ConfluenceApiClient = {
    async requestAsUser(pathRoute: Route, init) {
      const pathStr = pathRoute.value;
      const method = init?.method ?? 'GET';

      if (method === 'GET' && pathStr.startsWith('/wiki/api/v2/spaces?')) {
        const seen = new Map<string, { id: string; key: string; name: string }>();
        for (const p of pages.values()) {
          if (p.allowedForUser !== false) {
            seen.set(p.spaceId, {
              id: p.spaceId,
              key: p.spaceKey,
              name: p.spaceName,
            });
          }
        }
        return createMockJsonResponse(200, {
          results: Array.from(seen.values()).map((s) => ({
            ...s,
            type: 'global',
          })),
        });
      }

      const spaceSingleMatch = /^\/wiki\/api\/v2\/spaces\/([^/?]+)$/.exec(
        pathStr,
      );
      if (method === 'GET' && spaceSingleMatch) {
        const spaceId = spaceSingleMatch[1];
        const found = Array.from(pages.values()).find(
          (p) => p.spaceId === spaceId,
        );
        if (!found) {
          return createMockJsonResponse(404, { message: 'Space not found' });
        }
        return createMockJsonResponse(200, {
          id: found.spaceId,
          key: found.spaceKey,
          name: found.spaceName,
          type: 'global',
        });
      }

      if (method === 'GET' && pathStr.startsWith('/wiki/api/v2/pages?')) {
        const queryStr = pathStr.split('?')[1] ?? '';
        const params = new URLSearchParams(queryStr);
        const ids = params.getAll('id');
        const spaceId = params.get('space-id');
        const titleFilter = params.get('title');
        const statusFilter = params.get('status');

        let matches = Array.from(pages.values()).filter(
          (p) => p.allowedForUser !== false,
        );
        if (ids.length > 0) {
          matches = matches.filter((p) => ids.includes(p.id));
        }
        if (spaceId) {
          matches = matches.filter((p) => p.spaceId === spaceId);
        }
        if (titleFilter) {
          matches = matches.filter((p) => p.title === titleFilter);
        }
        if (statusFilter) {
          matches = matches.filter((p) => p.status === statusFilter);
        }

        return createMockJsonResponse(200, {
          results: matches.map((p) => ({
            id: p.id,
            title: p.title,
            status: p.status,
            spaceId: p.spaceId,
            ...(p.parentId ? { parentId: p.parentId } : {}),
            version: {
              number: p.version,
              createdAt: '2026-12-12T10:00:00.000Z',
            },
            _links: {
              webui: `/spaces/${p.spaceKey}/pages/${p.id}`,
            },
          })),
        });
      }

      const pageSingleMatch = /^\/wiki\/api\/v2\/pages\/([^/?]+)/.exec(
        pathStr,
      );
      if (method === 'GET' && pageSingleMatch) {
        const id = pageSingleMatch[1];
        if (!/^\d+$/.test(id)) {
          return createMockJsonResponse(400, { message: 'Invalid ID' });
        }
        const found = pages.get(id);
        if (!found) {
          return createMockJsonResponse(404, { message: 'Not found' });
        }
        if (found.allowedForUser === false) {
          return createMockJsonResponse(403, { message: 'Forbidden' });
        }
        return createMockJsonResponse(200, {
          id: found.id,
          title: found.title,
          status: found.status,
          spaceId: found.spaceId,
          ...(found.parentId ? { parentId: found.parentId } : {}),
          version: {
            number: found.version,
            createdAt: '2026-12-12T10:00:00.000Z',
          },
          body: {
            storage: {
              representation: 'storage',
              value: found.bodyStorage,
            },
          },
          _links: {
            webui: `/spaces/${found.spaceKey}/pages/${found.id}`,
          },
        });
      }

      if (method === 'POST' && pathStr === '/wiki/api/v2/pages') {
        const body = JSON.parse(init?.body ?? '{}') as {
          spaceId: string;
          parentId?: string;
          title: string;
          body?: { value?: string };
        };
        const createdId = String(nextId++);
        const created: MockPageRecord = {
          id: createdId,
          title: body.title,
          spaceId: body.spaceId,
          spaceKey: 'PRD',
          spaceName: 'Product',
          parentId: body.parentId,
          version: 1,
          status: 'current',
          bodyStorage: body.body?.value ?? '<p>Published</p>',
          allowedForUser: true,
        };
        pages.set(createdId, created);
        return createMockJsonResponse(200, {
          id: created.id,
          title: created.title,
          status: created.status,
          spaceId: created.spaceId,
          parentId: created.parentId,
          version: { number: created.version },
          _links: { webui: `/spaces/PRD/pages/${created.id}` },
        });
      }

      if (method === 'PUT' && pageSingleMatch) {
        const id = pageSingleMatch[1];
        const existing = pages.get(id);
        if (!existing) {
          return createMockJsonResponse(404, { message: 'Not found' });
        }
        const body = JSON.parse(init?.body ?? '{}') as {
          title: string;
          version: { number: number };
          body?: { value?: string };
        };
        existing.title = body.title;
        existing.version = body.version.number;
        existing.bodyStorage = body.body?.value ?? existing.bodyStorage;
        return createMockJsonResponse(200, {
          id: existing.id,
          title: existing.title,
          status: existing.status,
          spaceId: existing.spaceId,
          parentId: existing.parentId,
          version: { number: existing.version },
          _links: { webui: `/spaces/${existing.spaceKey}/pages/${existing.id}` },
        });
      }

      throw new Error(`Unexpected Confluence request: ${method} ${pathStr}`);
    },
  };

  return { apiClient, pages };
}

test('manifest declares both confluence:globalPage and compact confluence:contentAction sharing backend and resource entries', () => {
  const manifestPath = path.resolve(process.cwd(), 'manifest.yml');
  const manifestText = fs.readFileSync(manifestPath, 'utf8');

  assert.match(manifestText, /^\s+confluence:globalPage:/m);
  assert.match(manifestText, /^\s+-\s+key:\s+prd-lenses-global-page\b/m);
  assert.match(manifestText, /^\s+route:\s+prd-lenses\b/m);
  assert.match(manifestText, /^\s+resource:\s+prd-lenses-ui\/global\b/m);

  assert.match(manifestText, /^\s+confluence:contentAction:/m);
  assert.match(manifestText, /^\s+-\s+key:\s+prd-lenses-content-action\b/m);
  assert.match(manifestText, /^\s+resource:\s+prd-lenses-ui\/launcher\b/m);
  assert.match(manifestText, /^\s+viewportSize:\s+medium\b/m);

  assert.match(manifestText, /^\s+global:\s+global\.html\b/m);
  assert.match(manifestText, /^\s+launcher:\s+launcher\.html\b/m);
  assert.equal(
    (manifestText.match(/function:\s+prd-lenses-resolver\b/g) ?? []).length,
    2,
  );
});

test('workspaceRouting parses, serializes, and preserves pageId and section across internal navigation and refresh', () => {
  assert.deepEqual(parseWorkspaceLocation({ pathname: '/', search: '' }), {
    pageId: null,
    section: 'overview',
  });

  assert.deepEqual(
    parseWorkspaceLocation({ pathname: '/', search: '?pageId=42001' }),
    { pageId: '42001', section: 'overview' },
  );

  assert.deepEqual(
    parseWorkspaceLocation({
      pathname: '/?pageId=42001&section=intelligence',
      search: '',
    }),
    { pageId: '42001', section: 'intelligence' },
  );

  assert.equal(buildWorkspaceSearch('42001', 'overview'), '?pageId=42001');
  assert.equal(
    buildWorkspaceSearch('42001', 'publications'),
    '?pageId=42001&section=publications',
  );
  assert.deepEqual(
    parseWorkspaceLocation({
      pathname: '/',
      search: '?pageId=42001&section=execution-map',
    }),
    { pageId: '42001', section: 'execution-map' },
  );
  assert.equal(
    buildWorkspaceSearch('42001', 'execution-map'),
    '?pageId=42001&section=execution-map',
  );
  assert.equal(buildWorkspaceSearch(null, 'overview'), '');
  assert.equal(buildGlobalPageModulePath('42001'), '?pageId=42001');

  assert.equal(extractConfluencePageIdFromInput('123456'), '123456');
  assert.equal(
    extractConfluencePageIdFromInput(
      'https://demo.atlassian.net/wiki/spaces/PRD/pages/789012/Amazon+Chatbot+PRD',
    ),
    '789012',
  );
  assert.equal(extractConfluencePageIdFromInput('not-a-page'), null);
});

test('enforces strict page authorization across globalPage and contentAction contexts', async () => {
  const { apiClient } = createConfluenceFixtureHarness([
    {
      id: '111',
      title: 'Allowed PRD',
      spaceId: '10',
      spaceKey: 'PRD',
      spaceName: 'Product',
      version: 2,
      status: 'current',
      bodyStorage: '<p>Users can search products.</p>',
      allowedForUser: true,
    },
    {
      id: '222',
      title: 'Restricted PRD',
      spaceId: '20',
      spaceKey: 'SEC',
      spaceName: 'Restricted',
      version: 1,
      status: 'current',
      bodyStorage: '<p>Secret roadmap.</p>',
      allowedForUser: false,
    },
    {
      id: '333',
      title: 'Archived PRD',
      spaceId: '10',
      spaceKey: 'PRD',
      spaceName: 'Product',
      version: 3,
      status: 'archived',
      bodyStorage: '<p>Old feature.</p>',
      allowedForUser: true,
    },
    {
      id: '444',
      title: 'Deleted PRD',
      spaceId: '10',
      spaceKey: 'PRD',
      spaceName: 'Product',
      version: 1,
      status: 'trashed',
      bodyStorage: '<p>Deleted feature.</p>',
      allowedForUser: true,
    },
  ]);

  const kvs = createInMemoryKvs();
  const extractionRepo = createAnalysisRepository(kvs);
  const confluence = createConfluenceService(apiClient);

  // Seed persisted analysis for the restricted page '222'
  const extractionService = createRequirementsExtractionService({
    provider: new MockAIProvider(),
  });
  const restrictedOutput = await extractionService.extractFromPage({
    id: '222',
    title: 'Restricted PRD',
    status: 'current',
    contentType: 'page',
    space: { id: '20', key: 'SEC', name: 'Restricted' },
    version: { number: 1 },
    body: {
      representation: 'storage',
      rawValue: '<p>Secret roadmap.</p>',
      isEmpty: false,
      blocks: [{ type: 'paragraph', text: 'Secret roadmap.' }],
      plainText: 'Secret roadmap.',
    },
    retrievedAt: '2026-12-12T00:00:00.000Z',
  });
  await extractionRepo.save({
    pageId: '222',
    pageTitle: 'Restricted PRD',
    spaceId: '20',
    pageVersion: 1,
    schemaVersion: '1.0',
    extraction: restrictedOutput.extraction,
    provider: 'mock',
    model: 'mock',
    analyzedAt: '2026-12-12T01:00:00.000Z',
    isMock: true,
  });

  const globalContext: ForgeResolverContext = {
    moduleKey: GLOBAL_PAGE_MODULE_KEY,
    accountId: 'user-1',
    siteUrl: 'https://demo.atlassian.net',
    extension: { type: 'confluence:globalPage' },
  };

  // 1. Opening without PRD context returns MISSING_PAGE_CONTEXT
  const missingRes = await resolveCurrentPage(globalContext, confluence);
  assert.equal(missingRes.ok, false);
  if (!missingRes.ok) {
    assert.equal(missingRes.error.code, 'MISSING_PAGE_CONTEXT');
  }

  // 2. Invalid page ID is rejected immediately
  const invalidRes = await resolveCurrentPage(globalContext, confluence, {
    pageId: '../bad-id',
  });
  assert.equal(invalidRes.ok, false);
  if (!invalidRes.ok) {
    assert.equal(invalidRes.error.code, 'INVALID_PAGE_ID');
  }

  // 3. Inaccessible page '222' cannot be loaded or leak saved analysis
  const forbiddenPageRes = await resolveCurrentPage(globalContext, confluence, {
    pageId: '222',
  });
  assert.equal(forbiddenPageRes.ok, false);
  if (!forbiddenPageRes.ok) {
    assert.equal(forbiddenPageRes.error.code, 'PERMISSION_DENIED');
  }

  const forbiddenSavedAnalysis = await resolveSavedAnalysis(
    globalContext,
    confluence,
    extractionRepo,
    { pageId: '222' },
  );
  assert.equal(forbiddenSavedAnalysis.ok, false);
  if (!forbiddenSavedAnalysis.ok) {
    assert.equal(forbiddenSavedAnalysis.error.code, 'CONFLUENCE_FETCH_FAILED');
  }

  // 4. Archived and deleted pages return clear errors
  const archivedRes = await resolveCurrentPage(globalContext, confluence, {
    pageId: '333',
  });
  assert.equal(archivedRes.ok, false);
  if (!archivedRes.ok) {
    assert.equal(archivedRes.error.code, 'PAGE_ARCHIVED');
  }

  const deletedRes = await resolveCurrentPage(globalContext, confluence, {
    pageId: '444',
  });
  assert.equal(deletedRes.ok, false);
  if (!deletedRes.ok) {
    assert.equal(deletedRes.error.code, 'PAGE_NOT_FOUND');
  }

  // 5. contentAction cannot spoof a different pageId via payload
  const contentActionContext: ForgeResolverContext = {
    moduleKey: 'prd-lenses-content-action',
    extension: {
      type: 'confluence:contentAction',
      content: { id: '111', type: 'page' },
      space: { id: '10', key: 'PRD' },
    },
  };
  const spoofedRes = await resolveCurrentPage(contentActionContext, confluence, {
    pageId: '222',
  });
  assert.equal(spoofedRes.ok, false);
  if (!spoofedRes.ok) {
    assert.equal(spoofedRes.error.code, 'PERMISSION_DENIED');
  }

  // 6. Page directory (listSelectablePrds) only runs in globalPage and filters out restricted/archived/trashed pages
  const blockedDir = await resolveListSelectablePrds(contentActionContext);
  assert.equal(blockedDir.ok, false);

  const kvsQueryClient: KvsQueryClient = {
    async listKeysWithPrefix(prefix) {
      return kvs.keys().filter((k) => k.startsWith(prefix));
    },
  };
  const dirRes = await listSelectablePrds(
    globalContext,
    {},
    {
      confluence,
      apiClient,
      extractionRepository: extractionRepo,
      kvsQueryClient,
    },
  );
  assert.equal(dirRes.ok, true);
  if (dirRes.ok) {
    assert.equal(dirRes.recentPrds.length, 0);
    assert.deepEqual(
      dirRes.accessiblePages.map((p) => p.pageId),
      ['111'],
    );
  }
});

test('both entry points share backend services across Phase 3-6 workflow and launcher triggers zero AI calls', async () => {
  const { apiClient } = createConfluenceFixtureHarness([
    {
      id: '501',
      title: 'Amazon Chatbot PRD',
      spaceId: '10',
      spaceKey: 'PRD',
      spaceName: 'Product',
      version: 3,
      status: 'current',
      bodyStorage:
        '<h1>Overview</h1><p>The chatbot must answer order status questions within 2 seconds.</p>',
      allowedForUser: true,
    },
    {
      id: '502',
      title: 'Checkout Loyalty PRD',
      spaceId: '10',
      spaceKey: 'PRD',
      spaceName: 'Product',
      version: 1,
      status: 'current',
      bodyStorage: '<p>Customers earn points on completed orders.</p>',
      allowedForUser: true,
    },
  ]);

  const kvs = createInMemoryKvs();
  const confluence = createConfluenceService(apiClient);
  const extractionRepo = createAnalysisRepository(kvs);
  const intelligenceRepo = createRequirementsIntelligenceRepository(kvs);
  const engSpecRepo = createEngineeringSpecificationRepository(kvs);
  const pubRepo = createConfluencePublicationRepository(kvs);
  const publishingService = createConfluencePublishingService({
    confluence,
    apiClient,
    extractionRepository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
    engineeringSpecRepository: engSpecRepo,
    publicationRepository: pubRepo,
  });

  let aiInvocationCount = 0;
  const countingProvider = new MockAIProvider(async (req) => {
    aiInvocationCount += 1;
    return new MockAIProvider().generateStructuredOutput(req);
  });

  const extractionService = createRequirementsExtractionService({
    provider: countingProvider,
  });
  const intelligenceService = createRequirementsIntelligenceService({
    provider: countingProvider,
  });
  const engSpecService = createEngineeringSpecificationService({
    provider: countingProvider,
  });

  const queuedPayloads: AnalysisQueuePayload[] = [];
  const queueClient = {
    async enqueue(payload: AnalysisQueuePayload) {
      queuedPayloads.push(payload);
      return `job-${queuedPayloads.length}`;
    },
  };

  const contentActionCtx: ForgeResolverContext = {
    moduleKey: 'prd-lenses-content-action',
    accountId: 'user-pm-1',
    siteUrl: 'https://demo.atlassian.net',
    extension: {
      type: 'confluence:contentAction',
      content: { id: '501', type: 'page' },
      space: { id: '10', key: 'PRD' },
    },
  };

  const globalPageCtx: ForgeResolverContext = {
    moduleKey: GLOBAL_PAGE_MODULE_KEY,
    accountId: 'user-pm-1',
    siteUrl: 'https://demo.atlassian.net',
    extension: { type: 'confluence:globalPage' },
  };

  // 1. Opening launcher on fresh PRD triggers ZERO AI calls
  const initialLauncher = await getPrdWorkflowSummary(contentActionCtx, {
    confluence,
    extractionRepository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
    engineeringSpecRepository: engSpecRepo,
    publicationRepository: pubRepo,
    publishingService,
  });
  assert.equal(aiInvocationCount, 0);
  assert.equal(initialLauncher.ok, true);
  if (initialLauncher.ok) {
    assert.equal(initialLauncher.summary.page.title, 'Amazon Chatbot PRD');
    assert.equal(initialLauncher.summary.extraction.status, 'not_started');
    assert.equal(initialLauncher.summary.publication.status, 'not_published');
  }

  // 2. Run Phase 3 extraction via globalPage context
  const extractStart = await resolveAnalysePrd(
    globalPageCtx,
    { pageId: '501', expectedPageVersion: 3 },
    { confluence, repository: extractionRepo, queueClient },
  );
  assert.equal(extractStart.ok, true);
  await processAnalysisJob(queuedPayloads[0], {
    extractionService,
    repository: extractionRepo,
  });

  // 3. Run Phase 4 intelligence via globalPage context and accept/resolve findings
  const intelStart = await resolveAnalyseIntelligence(
    globalPageCtx,
    { pageId: '501', expectedPageVersion: 3 },
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
      queueClient,
    },
  );
  assert.equal(intelStart.ok, true);
  await processAnalysisJob(queuedPayloads[1], {
    intelligenceService,
    repository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
  });

  const savedIntel = await resolveSavedIntelligence(
    globalPageCtx,
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
    },
    { pageId: '501' },
  );
  assert.equal(savedIntel.ok, true);
  if (!savedIntel.ok || !savedIntel.intelligence) {
    assert.fail('Expected saved intelligence');
  }
  const firstFinding = savedIntel.intelligence.findings[0];
  if (firstFinding) {
    const updateRes = await resolveUpdateFindingStatus(
      globalPageCtx,
      {
        pageId: '501',
        analysisId: savedIntel.intelligence.analysisId,
        findingId: firstFinding.id,
        status: 'resolved',
        note: 'Clarified in PM review',
      },
      {
        confluence,
        intelligenceRepository: intelligenceRepo,
      },
    );
    assert.equal(updateRes.ok, true);
  }

  // 4. Generate Phase 5 Engineering Spec, edit an item, approve, and publish in Phase 6 via globalPage context
  const savedExtraction = await resolveSavedAnalysis(
    globalPageCtx,
    confluence,
    extractionRepo,
    { pageId: '501' },
  );
  assert.equal(savedExtraction.ok, true);
  if (!savedExtraction.ok || !savedExtraction.analysis) {
    assert.fail('Expected saved extraction');
  }
  const extractionId = deriveExtractionId(savedExtraction.analysis);

  const specStart = await resolveGenerateEngineeringSpec(
    globalPageCtx,
    {
      pageId: '501',
      expectedPageVersion: 3,
      expectedExtractionId: extractionId,
      expectedIntelligenceAnalysisId: savedIntel.intelligence.analysisId,
      acknowledgeUnresolvedRisks: true,
    },
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
      engineeringSpecRepository: engSpecRepo,
      queueClient,
    },
  );
  assert.equal(specStart.ok, true);
  await processAnalysisJob(queuedPayloads[2], {
    engineeringSpecService: engSpecService,
    repository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
    engineeringSpecRepository: engSpecRepo,
  });

  const savedSpec = await resolveSavedEngineeringSpec(
    globalPageCtx,
    {
      confluence,
      extractionRepository: extractionRepo,
      intelligenceRepository: intelligenceRepo,
      engineeringSpecRepository: engSpecRepo,
    },
    { pageId: '501' },
  );
  assert.equal(savedSpec.ok, true);
  if (!savedSpec.ok || !savedSpec.specification) {
    assert.fail('Expected saved engineering spec');
  }

  const firstObj = savedSpec.specification.editedSpecification.engineeringObjectives[0];
  if (firstObj) {
    const editRes = await resolveEditEngineeringSpecItem(
      globalPageCtx,
      {
        pageId: '501',
        specificationId: savedSpec.specification.specificationId,
        sectionKey: 'engineeringObjectives',
        itemId: firstObj.id,
        title: `${firstObj.title} (Reviewed)`,
        description: firstObj.description,
      },
      {
        confluence,
        engineeringSpecRepository: engSpecRepo,
      },
    );
    assert.equal(editRes.ok, true);
  }

  const approveRes = await resolveUpdateEngineeringSpecReview(
    globalPageCtx,
    {
      pageId: '501',
      specificationId: savedSpec.specification.specificationId,
      status: 'approved',
      reviewNotes: 'Approved from global workspace',
    },
    {
      confluence,
      engineeringSpecRepository: engSpecRepo,
    },
  );
  assert.equal(approveRes.ok, true);

  const publishRes = await resolvePublishEngineeringSpec(
    globalPageCtx,
    {
      pageId: '501',
      expectedPageVersion: 3,
      expectedSpecificationId: savedSpec.specification.specificationId,
    },
    publishingService,
  );
  assert.equal(publishRes.ok, true);
  if (publishRes.ok) {
    assert.equal(publishRes.action, 'created');
    assert.equal(publishRes.publication.publicationHistory.length, 1);
  }

  // Update review & re-edit -> update published page
  const reapproveRes = await resolveUpdateEngineeringSpecReview(
    globalPageCtx,
    {
      pageId: '501',
      specificationId: savedSpec.specification.specificationId,
      status: 'approved',
      reviewNotes: 'Second release note',
    },
    {
      confluence,
      engineeringSpecRepository: engSpecRepo,
    },
  );
  assert.equal(reapproveRes.ok, true);

  const updatePubRes = await resolveUpdatePublishedEngineeringSpec(
    globalPageCtx,
    {
      pageId: '501',
      expectedPageVersion: 3,
      expectedSpecificationId: savedSpec.specification.specificationId,
    },
    publishingService,
  );
  assert.equal(updatePubRes.ok, true);
  if (updatePubRes.ok) {
    assert.equal(updatePubRes.action, 'updated');
    assert.equal(updatePubRes.publication.publishedPageVersion, 2);
    assert.equal(updatePubRes.publication.publicationHistory.length, 2);
  }

  // 5. Launcher opened after full workflow sees identical Phase 3-6 status with ZERO AI calls!
  const aiCallsBeforeReopen = aiInvocationCount;
  const launcherAfter = await resolveLauncherSummary(contentActionCtx, undefined, {
    confluence,
    extractionRepository: extractionRepo,
    intelligenceRepository: intelligenceRepo,
    engineeringSpecRepository: engSpecRepo,
    publicationRepository: pubRepo,
    publishingService,
  });
  assert.equal(aiInvocationCount, aiCallsBeforeReopen);
  assert.equal(launcherAfter.ok, true);
  if (launcherAfter.ok) {
    assert.equal(launcherAfter.summary.extraction.status, 'completed');
    assert.equal(launcherAfter.summary.intelligence.status, 'completed');
    assert.equal(launcherAfter.summary.engineeringSpec.status, 'approved');
    assert.equal(launcherAfter.summary.publication.status, 'published');
    assert.equal(launcherAfter.summary.publication.publishedPageVersion, 2);
  }

  // 6. Switching to PRD 502 in globalPage loads clean state (does not bleed 501 data)
  const prd502Saved = await resolveSavedAnalysis(
    globalPageCtx,
    confluence,
    extractionRepo,
    { pageId: '502' },
  );
  assert.equal(prd502Saved.ok, true);
  if (prd502Saved.ok) {
    assert.equal(prd502Saved.analysis, null);
  }

  const pubStatus502 = await resolveGetEngineeringPublicationStatus(
    globalPageCtx,
    publishingService,
    { pageId: '502' },
  );
  assert.equal(pubStatus502.ok, true);
  if (pubStatus502.ok) {
    assert.equal(pubStatus502.publication, null);
    assert.equal(pubStatus502.effectiveStatus, 'not_published');
  }

  // 7. Handler still blocks raw {} context even when pageId is provided
  const rawHandlerBlocked = (await handler({
    call: { functionKey: 'getLauncherSummary', payload: { pageId: '501' } },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };
  assert.equal(rawHandlerBlocked.ok, false);
  assert.equal(rawHandlerBlocked.error?.code, 'MISSING_PAGE_CONTEXT');
});

test('LauncherCard, Welcome selector, Overview, CurrentPrdSection, and PublicationsSection render expected hybrid UI states', () => {
  const sampleSummary: PrdWorkflowStatusSummary = {
    page: {
      id: '501',
      title: 'Amazon Chatbot PRD',
      status: 'current',
      webUrl: 'https://demo.atlassian.net/wiki/spaces/PRD/pages/501',
      space: { id: '10', key: 'PRD', name: 'Product' },
      version: { number: 3 },
      isEmpty: false,
      retrievedAt: '2026-12-12T10:00:00.000Z',
    },
    freshness: {
      extraction: 'up_to_date',
      intelligence: 'up_to_date',
      engineeringSpec: 'up_to_date',
      publication: 'published',
      hasStaleArtifacts: false,
    },
    extraction: {
      exists: true,
      status: 'completed',
      requirementCount: 8,
      pageVersion: 3,
      analyzedAt: '2026-12-12T10:05:00.000Z',
    },
    intelligence: {
      exists: true,
      status: 'completed',
      totalFindings: 4,
      openFindings: 1,
      criticalHighOpenFindings: 0,
      pageVersion: 3,
      generatedAt: '2026-12-12T10:10:00.000Z',
    },
    engineeringSpec: {
      exists: true,
      status: 'approved',
      reviewStatus: 'approved',
      specificationId: 'ENG-SPEC-501-v3',
      pageVersion: 3,
      lastUpdatedAt: '2026-12-12T10:15:00.000Z',
    },
    publication: {
      status: 'published',
      eligible: true,
      publishedPageId: '9001',
      publishedPageTitle: '[PRD Lenses] Engineering Specification — Amazon Chatbot PRD',
      publishedPageUrl: 'https://demo.atlassian.net/wiki/spaces/PRD/pages/9001',
      publishedPageVersion: 2,
      lastPublishedAt: '2026-12-12T10:20:00.000Z',
    },
    recommendedNextAction: {
      label: 'View Published Engineering Specification',
      description: 'All stages are synchronized.',
      targetSection: 'publications',
    },
    context: { contentId: '501', contentType: 'page', spaceKey: 'PRD' },
  };

  const launcherHtml = renderToStaticMarkup(
    React.createElement(LauncherCard, {
      isLoading: false,
      isRefreshing: false,
      isNavigating: false,
      summary: sampleSummary,
      viewContext: sampleSummary.context,
      error: null,
      navigationError: null,
      onOpenWorkspace: () => {},
      onRefresh: () => {},
    }),
  );
  assert.ok(launcherHtml.includes('PRD Lenses'));
  assert.ok(
    launcherHtml.includes(
      'Transform product requirements into actionable team specifications.',
    ),
  );
  assert.ok(launcherHtml.includes('Amazon Chatbot PRD'));
  assert.ok(launcherHtml.includes('8 requirements'));
  assert.ok(launcherHtml.includes('4 findings (1 open)'));
  assert.ok(launcherHtml.includes('Open Full Workspace'));
  assert.ok(launcherHtml.includes('Refresh PRD Status'));

  const welcomeHtml = renderToStaticMarkup(
    React.createElement(PrdSelectorPanel, {
      mode: 'welcome',
      isLoading: false,
      recentPrds: [
        {
          pageId: '501',
          title: 'Amazon Chatbot PRD',
          space: { id: '10', key: 'PRD', name: 'Product' },
          versionNumber: 3,
          hasSavedAnalysis: true,
          requirementCount: 8,
          analyzedPageVersion: 3,
          isAnalysisStale: false,
          findingCount: 4,
          engineeringReviewStatus: 'approved',
          publicationStatus: 'published',
        },
      ],
      accessiblePages: [],
      spaces: [{ id: '10', key: 'PRD', name: 'Product' }],
      resolvedDirectPage: null,
      directLookupError: null,
      error: null,
      onSearch: () => {},
      onSelectPage: () => {},
    }),
  );
  assert.ok(welcomeHtml.includes('Welcome to PRD Lenses'));
  assert.ok(welcomeHtml.includes('Select a Confluence PRD to begin working.'));
  assert.ok(welcomeHtml.includes('Recently Analysed PRDs (1)'));
  assert.ok(welcomeHtml.includes('Amazon Chatbot PRD'));

  const samplePage: ConfluencePageData = {
    id: '501',
    title: 'Amazon Chatbot PRD',
    status: 'current',
    contentType: 'page',
    space: { id: '10', key: 'PRD', name: 'Product' },
    version: { number: 3 },
    webUrl: 'https://demo.atlassian.net/wiki/spaces/PRD/pages/501',
    body: {
      representation: 'storage',
      rawValue: '<p>Hello</p>',
      isEmpty: false,
      blocks: [{ type: 'paragraph', text: 'Hello' }],
      plainText: 'Hello',
    },
    retrievedAt: '2026-12-12T10:00:00.000Z',
  };

  const overviewHtml = renderToStaticMarkup(
    React.createElement(WorkspaceOverviewSection, {
      page: samplePage,
      analysis: null,
      intelligence: null,
      specification: null,
      currentExtractionId: null,
      currentIntelligenceAnalysisId: null,
      publication: null,
      publicationStatus: 'not_published',
      publicationEligibility: null,
      isLoadingSaved: false,
      isLoadingIntelligence: false,
      isLoadingEngSpec: false,
      isLoadingPublication: false,
      onNavigateSection: () => {},
    }),
  );
  assert.ok(overviewHtml.includes('PRD Overview'));
  assert.ok(overviewHtml.includes('Extract Requirements'));

  const currentPrdHtml = renderToStaticMarkup(
    React.createElement(CurrentPrdSection, {
      status: 'success',
      page: samplePage,
      context: sampleSummary.context,
      error: null,
      isRefreshing: false,
      sourceFreshnessLabel: 'Synchronized (v3)',
      onRefresh: () => {},
    }),
  );
  assert.ok(currentPrdHtml.includes('Open in Confluence'));
  assert.ok(currentPrdHtml.includes('Synchronized (v3)'));

  const pubHtml = renderToStaticMarkup(
    React.createElement(PublicationsSection, {
      page: samplePage,
      specification: null,
      viewingHistoricalVersion: false,
      publication: null,
      effectiveStatus: 'not_published',
      eligibility: null,
      isLoadingStatus: false,
      isPublishing: false,
      lastSuccessAction: null,
      recoveredFromConfluence: false,
      error: null,
      onPublishNew: async () => true,
      onUpdatePublished: async () => true,
      onRefreshStatus: () => {},
      onDismissError: () => {},
      onOpenEngineeringLens: () => {},
    }),
  );
  assert.ok(pubHtml.includes('Publications'));
  assert.ok(pubHtml.includes('Open Engineering Lens'));
  assert.ok(pubHtml.includes('Publish to Confluence'));
});
