import assert from 'node:assert/strict';
import test from 'node:test';
import type { Route } from '@forge/api';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MockAIProvider } from '../src/backend/ai/providers/MockAIProvider';
import { createDesignSpecificationService } from '../src/backend/ai/services/DesignSpecificationService';
import { createEngineeringSpecificationService } from '../src/backend/ai/services/EngineeringSpecificationService';
import { createQaSpecificationService } from '../src/backend/ai/services/QaSpecificationService';
import { deriveExtractionId } from '../src/backend/ai/services/RequirementsIntelligenceService';
import {
  createAnalysisRepository,
  type KvsClient,
} from '../src/backend/repositories/analysisRepository';
import { createConfluencePublicationRepository } from '../src/backend/repositories/ConfluencePublicationRepository';
import { createDesignSpecificationRepository } from '../src/backend/repositories/DesignSpecificationRepository';
import { createEngineeringSpecificationRepository } from '../src/backend/repositories/EngineeringSpecificationRepository';
import { createQaSpecificationRepository } from '../src/backend/repositories/QaSpecificationRepository';
import { createRequirementsIntelligenceRepository } from '../src/backend/repositories/RequirementsIntelligenceRepository';
import { createConfluencePublishingService } from '../src/backend/services/ConfluencePublishingService';
import type {
  ConfluenceApiClient,
  ConfluenceRequestInit,
  ConfluenceRequestResult,
  ConfluenceService,
} from '../src/backend/services/confluenceService';
import {
  buildPublishedDesignSpecTitle,
  renderDesignSpecificationToAdf,
} from '../src/backend/services/DesignSpecificationConfluenceRenderer';
import { validateAdfDocument } from '../src/backend/services/EngineeringSpecificationConfluenceRenderer';
import { getPrdWorkflowSummary } from '../src/backend/services/prdWorkspaceService';
import {
  buildPublishedQaSpecTitle,
  renderQaSpecificationToAdf,
} from '../src/backend/services/QaSpecificationConfluenceRenderer';
import type {
  ConfluencePageData,
  ForgeResolverContext,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
} from '../src/backend/types/index';
import { DesignLensSection } from '../src/frontend/components/DesignLensSection';
import { LensCrossReferencesPanel } from '../src/frontend/components/LensCrossReferencesPanel';
import { PublicationsSection } from '../src/frontend/components/PublicationsSection';
import { QaLensSection } from '../src/frontend/components/QaLensSection';
import { TeamLensesSection } from '../src/frontend/components/TeamLensesSection';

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

function createSamplePage(versionNumber = 2): ConfluencePageData {
  return {
    id: '12345',
    title: 'Checkout Experience PRD',
    status: 'current',
    contentType: 'page',
    space: { id: '67890', key: 'PRD', name: 'Product' },
    version: { number: versionNumber },
    webUrl: 'https://example.atlassian.net/wiki/spaces/PRD/pages/12345',
    body: {
      representation: 'storage',
      rawValue: '<p>Sample</p>',
      isEmpty: false,
      blocks: [
        { type: 'heading', level: 1, text: 'Checkout' },
        {
          type: 'paragraph',
          text: 'Shoppers must see real-time shipping estimates before entering payment details. Duplicate submissions within 5 seconds must be rejected.',
        },
      ],
      plainText:
        'Checkout\nShoppers must see real-time shipping estimates before entering payment details. Duplicate submissions within 5 seconds must be rejected.',
    },
    retrievedAt: '2026-12-14T00:00:00.000Z',
  };
}

function createSampleExtraction(pageVersion = 2): StoredPrdAnalysis {
  return {
    pageId: '12345',
    pageTitle: 'Checkout Experience PRD',
    spaceId: '67890',
    pageVersion,
    schemaVersion: '1.0',
    analyzedAt: '2026-12-14T01:00:00.000Z',
    provider: 'mock',
    model: 'mock',
    isMock: true,
    extraction: {
      schemaVersion: '1.0',
      source: {
        pageId: '12345',
        pageTitle: 'Checkout Experience PRD',
        spaceId: '67890',
        pageVersion,
      },
      executiveSummary: 'Checkout PRD',
      problemStatement: 'Users need shipping cost transparency.',
      objectives: ['Show real-time shipping fees', 'Prevent duplicate orders'],
      personas: ['Shopper'],
      requirements: [
        {
          id: 'REQ-F-001',
          type: 'functional',
          title: 'Shipping estimates before payment',
          description:
            'Shoppers must see real-time shipping estimates before entering payment details.',
          sourceEvidence: {
            quote:
              'Shoppers must see real-time shipping estimates before entering payment details.',
            section: 'Checkout',
          },
          evidenceClassification: 'explicit',
          priority: 'high',
          confidence: 'high',
        },
        {
          id: 'REQ-F-002',
          type: 'functional',
          title: 'Reject duplicate submissions',
          description:
            'Duplicate submissions within 5 seconds must be rejected.',
          sourceEvidence: {
            quote:
              'Duplicate submissions within 5 seconds must be rejected.',
            section: 'Checkout',
          },
          evidenceClassification: 'explicit',
          priority: 'high',
          confidence: 'high',
        },
      ],
      constraints: [],
      assumptions: [],
      successMetrics: [],
      acceptanceCriteria: [],
      integrations: [],
      outOfScope: [],
    },
  };
}

function createSampleIntelligence(
  extraction: StoredPrdAnalysis,
): StoredRequirementsIntelligence {
  return {
    analysisId: `intel-12345-v${extraction.pageVersion}-9988`,
    pageTitle: extraction.pageTitle,
    spaceId: extraction.spaceId,
    schemaVersion: '1.0',
    generatedAt: '2026-12-14T02:00:00.000Z',
    provider: 'mock',
    model: 'mock',
    isMock: true,
    source: {
      pageId: extraction.pageId,
      pageVersion: extraction.pageVersion,
      extractionId: deriveExtractionId(extraction),
    },
    analysisSummary: {
      overview: '1 high missing requirement detected.',
      totalFindings: 1,
      criticalFindings: 0,
      highFindings: 1,
      mediumFindings: 0,
      lowFindings: 0,
    },
    categorySummary: {
      missing_requirements: 1,
      ambiguities: 0,
      conflicts: 0,
      incomplete_acceptance_criteria: 0,
      unanswered_questions: 0,
      risks: 0,
    },
    findings: [
      {
        id: 'FIND-001',
        category: 'missing_requirement',
        severity: 'high',
        confidence: 'high',
        title: 'Timeout fallback state undefined',
        description:
          'No fallback UI or retry rule defined when shipping quote request fails.',
        whyItMatters: 'Ensures graceful checkout recovery.',
        impact: 'Users could be stuck in loading state.',
        sourceEvidence: [
          {
            requirementId: 'REQ-F-001',
            quote:
              'Shoppers must see real-time shipping estimates before entering payment details.',
            section: 'Checkout',
          },
        ],
        relatedRequirementIds: ['REQ-F-001'],
        clarificationQuestion: 'What fallback option appears on carrier timeout?',
        recommendation: 'Define fallback UX and API timeout error response.',
        evidenceVerification: 'verified',
        status: 'open',
      },
    ],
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

function createMockConfluenceApiHarness() {
  const pages = new Map<string, MockStoredConfluencePage>();
  let nextId = 9001;
  let posts = 0;
  let puts = 0;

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
        posts += 1;
        const payload = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
        const id = String(nextId++);
        const created: MockStoredConfluencePage = {
          id,
          title: String(payload.title),
          status: String(payload.status ?? 'current'),
          spaceId: String(payload.spaceId),
          parentId: payload.parentId ? String(payload.parentId) : undefined,
          versionNumber: 1,
          body: payload.body as {
            representation: 'atlas_doc_format';
            value: string;
          },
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
        if (!existing) {
          return createJsonResponse(404, { message: 'Not found' });
        }
        if (method === 'GET') {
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
          puts += 1;
          const payload = JSON.parse(init?.body ?? '{}') as Record<
            string,
            unknown
          >;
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

      return createJsonResponse(404, { message: 'Unhandled mock route' });
    },
  };

  return {
    client,
    pages,
    postCount: () => posts,
    putCount: () => puts,
  };
}

async function generateAllThreeSpecs(pageVersion = 2): Promise<{
  page: ConfluencePageData;
  extraction: StoredPrdAnalysis;
  intelligence: StoredRequirementsIntelligence;
  engSpec: StoredEngineeringSpecification;
  designSpec: StoredDesignSpecification;
  qaSpec: StoredQaSpecification;
}> {
  const page = createSamplePage(pageVersion);
  const extraction = createSampleExtraction(pageVersion);
  const intelligence = createSampleIntelligence(extraction);
  const provider = new MockAIProvider();

  const engOut = await createEngineeringSpecificationService({
    provider,
  }).generateSpecification({
    page,
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    acknowledgeUnresolvedRisks: true,
  });

  const engSpec: StoredEngineeringSpecification = {
    specificationId: engOut.specificationId,
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: page.version.number,
    extractionId: engOut.extractionId,
    intelligenceAnalysisId: engOut.intelligenceAnalysisId,
    schemaVersion: '1.0',
    originalSpecification: engOut.document,
    editedSpecification: engOut.document,
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: {
      status: 'approved',
      approvedAt: '2026-12-14T03:00:00.000Z',
      lastModifiedAt: '2026-12-14T03:00:00.000Z',
    },
    acknowledgedUnresolvedRisks: true,
    generatedAt: engOut.document.metadata.generatedAt,
    lastUpdatedAt: '2026-12-14T03:00:00.000Z',
    provider: 'mock',
    model: 'mock',
    isMock: true,
  };

  const designOut = await createDesignSpecificationService({
    provider,
  }).generateSpecification({
    page,
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    savedEngineeringSpec: engSpec,
  });

  const designSpec: StoredDesignSpecification = {
    specificationId: designOut.specificationId,
    specificationVersion: 1,
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: page.version.number,
    extractionId: designOut.extractionId,
    intelligenceAnalysisId: designOut.intelligenceAnalysisId,
    engineeringSpecificationId: engSpec.specificationId,
    schemaVersion: '1.0',
    originalSpecification: designOut.document,
    editedSpecification: designOut.document,
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: {
      status: 'draft',
      lastModifiedAt: designOut.document.metadata.generatedAt,
    },
    generatedAt: designOut.document.metadata.generatedAt,
    lastUpdatedAt: designOut.document.metadata.generatedAt,
    provider: 'mock',
    model: 'mock',
    isMock: true,
  };

  const qaOut = await createQaSpecificationService({
    provider,
  }).generateSpecification({
    page,
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    savedEngineeringSpec: engSpec,
  });

  const qaSpec: StoredQaSpecification = {
    specificationId: qaOut.specificationId,
    specificationVersion: 1,
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: page.version.number,
    extractionId: qaOut.extractionId,
    intelligenceAnalysisId: qaOut.intelligenceAnalysisId,
    engineeringSpecificationId: engSpec.specificationId,
    schemaVersion: '1.0',
    originalSpecification: qaOut.document,
    editedSpecification: qaOut.document,
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: {
      status: 'draft',
      lastModifiedAt: qaOut.document.metadata.generatedAt,
    },
    generatedAt: qaOut.document.metadata.generatedAt,
    lastUpdatedAt: qaOut.document.metadata.generatedAt,
    provider: 'mock',
    model: 'mock',
    isMock: true,
  };

  return { page, extraction, intelligence, engSpec, designSpec, qaSpec };
}

test('Design and QA Confluence ADF renderers generate valid ADF with expected titles, provenance, and classifications', async () => {
  const { page, extraction, designSpec, qaSpec } = await generateAllThreeSpecs();

  const designRendered = renderDesignSpecificationToAdf({
    specification: {
      ...designSpec,
      review: {
        status: 'approved',
        approvedAt: '2026-12-14T04:00:00.000Z',
        lastModifiedAt: '2026-12-14T04:00:00.000Z',
      },
    },
    sourcePage: page,
    specificationVersion: 1,
    publishedAtIso: '2026-12-14T04:05:00.000Z',
    extraction,
  });
  assert.equal(
    designRendered.title,
    buildPublishedDesignSpecTitle(page.title),
  );
  assert.ok(designRendered.title.startsWith('[PRD Lenses] Design Specification'));
  assert.equal(validateAdfDocument(designRendered.adfDocument).valid, true);
  assert.ok(designRendered.serializedBody.includes(designSpec.specificationId));
  assert.ok(designRendered.serializedBody.includes('REQ-F-001'));

  const qaRendered = renderQaSpecificationToAdf({
    specification: {
      ...qaSpec,
      review: {
        status: 'approved',
        approvedAt: '2026-12-14T04:00:00.000Z',
        lastModifiedAt: '2026-12-14T04:00:00.000Z',
      },
    },
    sourcePage: page,
    specificationVersion: 1,
    publishedAtIso: '2026-12-14T04:05:00.000Z',
    extraction,
  });
  assert.equal(qaRendered.title, buildPublishedQaSpecTitle(page.title));
  assert.ok(qaRendered.title.startsWith('[PRD Lenses] QA Specification'));
  assert.equal(validateAdfDocument(qaRendered.adfDocument).valid, true);
  assert.ok(qaRendered.serializedBody.includes(qaSpec.specificationId));
  assert.ok(qaRendered.serializedBody.includes('Test Coverage'));
});

test('Multi-lens Confluence publishing enforces approval, prevents duplicates across lenses, and populates launcher summary', async () => {
  const kvs = createInMemoryKvs();
  const analysisRepo = createAnalysisRepository(kvs);
  const intelRepo = createRequirementsIntelligenceRepository(kvs);
  const engRepo = createEngineeringSpecificationRepository(kvs);
  const designRepo = createDesignSpecificationRepository(kvs);
  const qaRepo = createQaSpecificationRepository(kvs);
  const pubRepo = createConfluencePublicationRepository(kvs);

  const { page, extraction, intelligence, engSpec, designSpec, qaSpec } =
    await generateAllThreeSpecs();

  await analysisRepo.save(extraction);
  await intelRepo.save(intelligence);
  await engRepo.save(engSpec);
  await designRepo.save(designSpec);
  await qaRepo.save(qaSpec);

  const harness = createMockConfluenceApiHarness();
  const confluence: ConfluenceService = {
    getModuleStatus: () => ({ configured: true, apiTarget: 'Confluence v2' }),
    extractContext: (ext) =>
      ext?.content?.id
        ? { contentId: ext.content.id, contentType: 'page', spaceId: page.space.id }
        : null,
    async getCurrentPage() {
      return {
        ok: true,
        context: {
          contentId: page.id,
          contentType: 'page',
          spaceId: page.space.id,
          spaceKey: page.space.key,
          siteUrl: 'https://example.atlassian.net',
        },
        page,
      };
    },
  };

  const publishingService = createConfluencePublishingService({
    confluence,
    apiClient: harness.client,
    extractionRepository: analysisRepo,
    intelligenceRepository: intelRepo,
    engineeringSpecRepository: engRepo,
    designSpecRepository: designRepo,
    qaSpecRepository: qaRepo,
    publicationRepository: pubRepo,
  });

  const ctx: ForgeResolverContext = {
    extension: {
      content: { id: page.id, type: 'page' },
      space: { id: page.space.id, key: page.space.key },
    },
    siteUrl: 'https://example.atlassian.net',
    accountId: 'user-1',
  };

  const blockedDesign = await publishingService.publish(ctx, {}, 'design');
  assert.equal(blockedDesign.ok, false);
  if (!blockedDesign.ok) {
    assert.equal(blockedDesign.error.code, 'SPEC_NOT_APPROVED');
  }

  const blockedQa = await publishingService.publish(ctx, {}, 'qa');
  assert.equal(blockedQa.ok, false);
  if (!blockedQa.ok) {
    assert.equal(blockedQa.error.code, 'SPEC_NOT_APPROVED');
  }

  await designRepo.updateReviewStatus({
    pageId: page.id,
    specificationId: designSpec.specificationId,
    status: 'approved',
    actorAccountId: 'designer-1',
  });
  await qaRepo.updateReviewStatus({
    pageId: page.id,
    specificationId: qaSpec.specificationId,
    status: 'approved',
    actorAccountId: 'qa-1',
  });

  const engPub = await publishingService.publish(ctx, {}, 'engineering');
  const designPub = await publishingService.publish(ctx, {}, 'design');
  const qaPub = await publishingService.publish(ctx, {}, 'qa');

  assert.equal(engPub.ok, true);
  assert.equal(designPub.ok, true);
  assert.equal(qaPub.ok, true);
  assert.equal(harness.postCount(), 3);
  if (engPub.ok && designPub.ok && qaPub.ok) {
    assert.notEqual(
      engPub.publication.publishedPageId,
      designPub.publication.publishedPageId,
    );
    assert.notEqual(
      designPub.publication.publishedPageId,
      qaPub.publication.publishedPageId,
    );
    assert.equal(
      designPub.publication.publishedPageTitle,
      buildPublishedDesignSpecTitle(page.title),
    );
    assert.equal(
      qaPub.publication.publishedPageTitle,
      buildPublishedQaSpecTitle(page.title),
    );

    const retryDesign = await publishingService.publish(ctx, {}, 'design');
    assert.equal(harness.postCount(), 3);
    assert.equal(
      retryDesign.publication?.publishedPageId,
      designPub.publication.publishedPageId,
    );
  }

  await designRepo.editItem({
    pageId: page.id,
    specificationId: designSpec.specificationId,
    sectionKey: 'userJourneys',
    itemId: designSpec.editedSpecification.userJourneys[0].id,
    title: 'Updated Checkout Flow',
    description: 'Includes carrier fallback selection.',
    actorAccountId: 'designer-1',
  });
  await designRepo.updateReviewStatus({
    pageId: page.id,
    specificationId: designSpec.specificationId,
    status: 'approved',
    actorAccountId: 'designer-1',
  });

  const designUpdate = await publishingService.updatePublished(ctx, {}, 'design');
  assert.equal(designUpdate.ok, true);
  if (designUpdate.ok) {
    assert.equal(designUpdate.action, 'updated');
    assert.equal(harness.putCount(), 1);
    assert.equal(designUpdate.publication.publishedPageVersion, 2);
  }

  const launcherResult = await getPrdWorkflowSummary(ctx, {
    confluence,
    apiClient: harness.client,
    extractionRepository: analysisRepo,
    intelligenceRepository: intelRepo,
    engineeringSpecRepository: engRepo,
    designSpecRepository: designRepo,
    qaSpecRepository: qaRepo,
    publicationRepository: pubRepo,
    publishingService,
  });
  assert.equal(launcherResult.ok, true);
  if (launcherResult.ok) {
    assert.equal(launcherResult.summary.designSpec?.exists, true);
    assert.equal(launcherResult.summary.designSpec?.status, 'approved');
    assert.equal(launcherResult.summary.qaSpec?.exists, true);
    assert.equal(launcherResult.summary.qaSpec?.status, 'approved');
    assert.equal(launcherResult.summary.designPublication?.status, 'published');
    assert.equal(launcherResult.summary.qaPublication?.status, 'published');
  }
});

test('DesignLensSection, QaLensSection, TeamLensesSection, LensCrossReferencesPanel, and PublicationsSection render across all Phase 7 states', async () => {
  const { page, extraction, intelligence, engSpec, designSpec, qaSpec } =
    await generateAllThreeSpecs();

  const designEmptyHtml = renderToStaticMarkup(
    React.createElement(DesignLensSection, {
      pageStatus: 'success',
      page,
      extractionAnalysis: extraction,
      intelligenceAnalysis: intelligence,
      engineeringSpec: engSpec,
      qaSpec: null,
      specification: null,
      history: [],
      currentExtractionId: extraction ? deriveExtractionId(extraction) : null,
      currentIntelligenceAnalysisId: intelligence.analysisId,
      isLoadingSaved: false,
      isGenerating: false,
      isSavingMutation: false,
      isRefreshingPage: false,
      viewingHistoricalVersion: false,
      reusedCached: false,
      error: null,
      onGenerate: () => {},
      onRefreshSource: () => {},
      onEditItem: async () => true,
      onDecideRecommendation: async () => true,
      onResolveOpenQuestion: async () => true,
      onUpsertClarification: async () => true,
      onUpdateReviewStatus: async () => true,
      onViewVersion: () => {},
      onNavigateToRequirement: () => {},
      onNavigateToFinding: () => {},
      onDismissError: () => {},
      publication: null,
      publicationStatus: 'not_published',
      publicationEligibility: null,
      isLoadingPublication: false,
      isPublishing: false,
      publicationSuccessAction: null,
      publicationRecoveredFromConfluence: false,
      publicationError: null,
      onPublishNew: async () => true,
      onUpdatePublished: async () => true,
      onRefreshPublicationStatus: () => {},
      onDismissPublicationError: () => {},
    }),
  );
  assert.ok(designEmptyHtml.includes('Generate Design Specification'));

  const designLoadedHtml = renderToStaticMarkup(
    React.createElement(DesignLensSection, {
      pageStatus: 'success',
      page: createSamplePage(3),
      extractionAnalysis: extraction,
      intelligenceAnalysis: intelligence,
      engineeringSpec: engSpec,
      qaSpec,
      specification: designSpec,
      history: [],
      currentExtractionId: 'ext-new',
      currentIntelligenceAnalysisId: intelligence.analysisId,
      isLoadingSaved: false,
      isGenerating: false,
      isSavingMutation: false,
      isRefreshingPage: false,
      viewingHistoricalVersion: false,
      reusedCached: true,
      error: {
        code: 'AI_UNAVAILABLE',
        message: 'Simulated regeneration failure',
        retryable: true,
      },
      onGenerate: () => {},
      onRefreshSource: () => {},
      onEditItem: async () => true,
      onDecideRecommendation: async () => true,
      onResolveOpenQuestion: async () => true,
      onUpsertClarification: async () => true,
      onUpdateReviewStatus: async () => true,
      onViewVersion: () => {},
      onNavigateToRequirement: () => {},
      onNavigateToFinding: () => {},
      onDismissError: () => {},
      publication: null,
      publicationStatus: 'not_published',
      publicationEligibility: null,
      isLoadingPublication: false,
      isPublishing: false,
      publicationSuccessAction: null,
      publicationRecoveredFromConfluence: false,
      publicationError: null,
      onPublishNew: async () => true,
      onUpdatePublished: async () => true,
      onRefreshPublicationStatus: () => {},
      onDismissPublicationError: () => {},
    }),
  );
  assert.ok(designLoadedHtml.includes('A. Design Overview'));
  assert.ok(designLoadedHtml.includes('User Journeys'));
  assert.ok(designLoadedHtml.includes('Simulated regeneration failure'));
  assert.ok(designLoadedHtml.includes('Outdated'));
  assert.ok(designLoadedHtml.includes('Cross-Lens Intelligence'));
  assert.ok(designLoadedHtml.includes('ads-tl-legend'));
  assert.ok(designLoadedHtml.includes('ads-tl-rail'));
  assert.ok(designLoadedHtml.includes('ads-tl-review-bar'));
  assert.ok(designLoadedHtml.includes('Source evidence ('));
  assert.equal(designLoadedHtml.includes('Optional note...'), false);

  const qaLoadedHtml = renderToStaticMarkup(
    React.createElement(QaLensSection, {
      pageStatus: 'success',
      page,
      extractionAnalysis: extraction,
      intelligenceAnalysis: intelligence,
      engineeringSpec: engSpec,
      designSpec,
      specification: qaSpec,
      history: [],
      currentExtractionId: deriveExtractionId(extraction),
      currentIntelligenceAnalysisId: intelligence.analysisId,
      isLoadingSaved: false,
      isGenerating: false,
      isSavingMutation: false,
      isRefreshingPage: false,
      viewingHistoricalVersion: false,
      reusedCached: false,
      error: null,
      onGenerate: () => {},
      onRefreshSource: () => {},
      onEditItem: async () => true,
      onDecideRecommendation: async () => true,
      onResolveOpenQuestion: async () => true,
      onUpsertClarification: async () => true,
      onUpdateReviewStatus: async () => true,
      onViewVersion: () => {},
      onNavigateToRequirement: () => {},
      onNavigateToFinding: () => {},
      onDismissError: () => {},
      publication: null,
      publicationStatus: 'not_published',
      publicationEligibility: null,
      isLoadingPublication: false,
      isPublishing: false,
      publicationSuccessAction: null,
      publicationRecoveredFromConfluence: false,
      publicationError: null,
      onPublishNew: async () => true,
      onUpdatePublished: async () => true,
      onRefreshPublicationStatus: () => {},
      onDismissPublicationError: () => {},
    }),
  );
  assert.ok(qaLoadedHtml.includes('A. QA Overview'));
  assert.ok(qaLoadedHtml.includes('Acceptance Criteria'));
  assert.ok(qaLoadedHtml.includes('Functional Test Scenarios'));
  assert.ok(qaLoadedHtml.includes('H. Test Coverage &amp; Gaps'));
  assert.ok(qaLoadedHtml.includes('Cross-Lens Intelligence'));
  assert.ok(qaLoadedHtml.includes('ads-tl-workspace'));
  assert.ok(qaLoadedHtml.includes('ads-tl-legend'));

  const teamDesignTabHtml = renderToStaticMarkup(
    React.createElement(TeamLensesSection, {
      activeLens: 'design',
      pageStatus: 'success',
      page,
      extractionAnalysis: extraction,
      intelligenceAnalysis: intelligence,
      specification: engSpec,
      history: [],
      currentExtractionId: deriveExtractionId(extraction),
      currentIntelligenceAnalysisId: intelligence.analysisId,
      unresolvedHighSeverityCount: 0,
      isLoadingSaved: false,
      isGenerating: false,
      isSavingMutation: false,
      isRefreshingPage: false,
      viewingHistoricalVersion: false,
      reusedCached: false,
      error: null,
      onGenerate: () => {},
      onRefreshSource: () => {},
      onEditItem: async () => true,
      onDecideRecommendation: async () => true,
      onUpsertClarification: async () => true,
      onUpdateReviewStatus: async () => true,
      onViewVersion: () => {},
      onNavigateToRequirement: () => {},
      onNavigateToFinding: () => {},
      onDismissError: () => {},
      publication: null,
      publicationStatus: 'not_published',
      publicationEligibility: null,
      isLoadingPublication: false,
      isPublishing: false,
      publicationSuccessAction: null,
      publicationRecoveredFromConfluence: false,
      publicationError: null,
      onPublishNew: async () => true,
      onUpdatePublished: async () => true,
      onRefreshPublicationStatus: () => {},
      onDismissPublicationError: () => {},
      designSpec,
      qaSpec,
    }),
  );
  assert.ok(
    teamDesignTabHtml.includes('2/3 Lenses Generated') ||
      teamDesignTabHtml.includes('3/3 Lenses Generated'),
  );
  assert.ok(teamDesignTabHtml.includes('A. Design Overview'));

  const crossLensHtml = renderToStaticMarkup(
    React.createElement(LensCrossReferencesPanel, {
      currentLens: 'qa',
      engineeringSpec: engSpec,
      designSpec,
      qaSpec,
    }),
  );
  assert.ok(crossLensHtml.includes('Engineering Lens'));
  assert.ok(crossLensHtml.includes('Design Lens'));
  assert.ok(crossLensHtml.includes('ads-tl-cross-grid'));

  const multiPubHtml = renderToStaticMarkup(
    React.createElement(PublicationsSection, {
      page,
      specification: engSpec,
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
      designPublication: {
        specification: designSpec,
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
      },
      qaPublication: {
        specification: qaSpec,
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
      },
    }),
  );
  assert.ok(multiPubHtml.includes('Design'));
  assert.ok(multiPubHtml.includes('QA'));
  assert.ok(multiPubHtml.includes('ads-tl-switcher'));
  assert.ok(multiPubHtml.includes('0/3 Published'));
});
