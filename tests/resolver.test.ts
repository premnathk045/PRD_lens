import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildHealthStatus,
  buildWorkspaceOverview,
  handler,
  resolveCurrentPage,
} from '../src/backend/resolvers/index';
import { aiService } from '../src/backend/services/aiService';
import type { ConfluenceService } from '../src/backend/services/confluenceService';

test('buildHealthStatus returns ok status and reports ai capability accurately', () => {
  const originalProvider = process.env.AI_PROVIDER;
  const originalKey = process.env.GEMINI_API_KEY;
  try {
    delete process.env.AI_PROVIDER;
    delete process.env.GEMINI_API_KEY;
    const unconfiguredStatus = buildHealthStatus();
    assert.equal(unconfiguredStatus.appName, 'PRD Lenses');
    assert.equal(unconfiguredStatus.appKey, 'prd-lenses');
    assert.equal(unconfiguredStatus.status, 'ok');
    assert.equal(unconfiguredStatus.capabilities.confluence, 'active');
    assert.equal(unconfiguredStatus.capabilities.jira, 'active');
    assert.equal(unconfiguredStatus.capabilities.ai, 'placeholder');
    assert.equal(unconfiguredStatus.capabilities.storage, 'active');
    assert.equal(aiService.getModuleStatus().configured, false);

    process.env.GEMINI_API_KEY = 'test-key';
    assert.equal(buildHealthStatus().capabilities.ai, 'active');
    assert.equal(aiService.getModuleStatus().configured, true);

    delete process.env.GEMINI_API_KEY;
    process.env.AI_PROVIDER = 'mock';
    assert.equal(buildHealthStatus().capabilities.ai, 'active');
    assert.equal(aiService.getModuleStatus().configured, true);
  } finally {
    if (originalProvider === undefined) {
      delete process.env.AI_PROVIDER;
    } else {
      process.env.AI_PROVIDER = originalProvider;
    }
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
  }
});

test('buildWorkspaceOverview returns all five planned PRD Lenses sections', () => {
  const overview = buildWorkspaceOverview({
    extension: {
      location: 'content-action',
      content: { id: '12345', type: 'page', subtype: 'live' },
      space: { id: '67890', key: 'PRD' },
    },
  });

  assert.equal(overview.sections.length, 5);
  assert.deepEqual(
    overview.sections.map((section) => section.title),
    [
      'Master PRD',
      'Requirements Intelligence',
      'Team Lenses',
      'Generated Documents',
      'Dependencies',
    ],
  );
  assert.deepEqual(overview.context, {
    contentId: '12345',
    contentType: 'page',
    contentSubtype: 'live',
    spaceId: '67890',
    spaceKey: 'PRD',
    location: 'content-action',
  });
});

test('resolveCurrentPage passes Forge context to ConfluenceService', async () => {
  let receivedContext: unknown;
  const mockService: ConfluenceService = {
    getModuleStatus: () => ({
      configured: true,
      apiTarget: 'Confluence Cloud REST API v2',
    }),
    extractContext: () => null,
    async getCurrentPage(ctx) {
      receivedContext = ctx;
      return {
        ok: false,
        context: null,
        error: {
          code: 'MISSING_PAGE_CONTEXT',
          message: 'No page context',
          retryable: false,
        },
      };
    },
  };

  const context = {
    extension: {
      content: { id: '999', type: 'page' },
      space: { id: '111', key: 'ENG' },
    },
  };

  const result = await resolveCurrentPage(context, mockService);
  assert.equal(result.ok, false);
  assert.deepEqual(receivedContext, context);
});

test('Forge resolver handler dispatches healthCheck, getWorkspaceOverview, and getCurrentPage', async () => {
  assert.equal(typeof handler, 'function');

  const healthResult = await handler({
    call: { functionKey: 'healthCheck', payload: {} },
    context: {},
  } as never);

  assert.equal((healthResult as { status: string }).status, 'ok');

  const overviewResult = await handler({
    call: { functionKey: 'getWorkspaceOverview', payload: {} },
    context: {},
  } as never);

  assert.equal((overviewResult as { sections: unknown[] }).sections.length, 5);

  // Even if untrusted client payload includes a pageId, resolver must rely on req.context
  const currentPageResult = (await handler({
    call: { functionKey: 'getCurrentPage', payload: { pageId: '12345' } },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(currentPageResult.ok, false);
  assert.equal(currentPageResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const savedAnalysisResult = (await handler({
    call: { functionKey: 'getSavedAnalysis', payload: { pageId: '12345' } },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(savedAnalysisResult.ok, false);
  assert.equal(savedAnalysisResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const analyseResult = (await handler({
    call: { functionKey: 'analysePrd', payload: { pageId: '12345' } },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(analyseResult.ok, false);
  assert.equal(analyseResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const statusResult = (await handler({
    call: { functionKey: 'getAnalysisStatus', payload: { pageId: '12345' } },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(statusResult.ok, false);
  assert.equal(statusResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const savedIntelResult = (await handler({
    call: { functionKey: 'getSavedIntelligence', payload: { pageId: '12345' } },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(savedIntelResult.ok, false);
  assert.equal(savedIntelResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const analyseIntelResult = (await handler({
    call: { functionKey: 'analyseIntelligence', payload: { pageId: '12345' } },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(analyseIntelResult.ok, false);
  assert.equal(analyseIntelResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const intelStatusResult = (await handler({
    call: { functionKey: 'getIntelligenceStatus', payload: { pageId: '12345' } },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(intelStatusResult.ok, false);
  assert.equal(intelStatusResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const updateFindingResult = (await handler({
    call: {
      functionKey: 'updateFindingStatus',
      payload: {
        analysisId: 'intel-1',
        findingId: 'FIND-001',
        status: 'accepted',
      },
    },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(updateFindingResult.ok, false);
  assert.equal(updateFindingResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const getVersionResult = (await handler({
    call: {
      functionKey: 'getIntelligenceVersion',
      payload: { analysisId: 'intel-1' },
    },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(getVersionResult.ok, false);
  assert.equal(getVersionResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const savedEngSpecResult = (await handler({
    call: {
      functionKey: 'getSavedEngineeringSpec',
      payload: { pageId: '12345' },
    },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(savedEngSpecResult.ok, false);
  assert.equal(savedEngSpecResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const genEngSpecResult = (await handler({
    call: {
      functionKey: 'generateEngineeringSpec',
      payload: { pageId: '12345', acknowledgeUnresolvedRisks: true },
    },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(genEngSpecResult.ok, false);
  assert.equal(genEngSpecResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const engSpecStatusResult = (await handler({
    call: {
      functionKey: 'getEngineeringSpecStatus',
      payload: { pageId: '12345' },
    },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(engSpecStatusResult.ok, false);
  assert.equal(engSpecStatusResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const editEngItemResult = (await handler({
    call: {
      functionKey: 'editEngineeringSpecItem',
      payload: {
        specificationId: 'ENG-SPEC-1',
        sectionKey: 'functionalRequirements',
        itemId: 'ENG-FR-001',
        title: 'Edited title',
        description: 'Edited description',
      },
    },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(editEngItemResult.ok, false);
  assert.equal(editEngItemResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const decideRecResult = (await handler({
    call: {
      functionKey: 'decideEngineeringRecommendation',
      payload: {
        specificationId: 'ENG-SPEC-1',
        sectionKey: 'systemComponents',
        itemId: 'ENG-COMP-001',
        status: 'accepted',
      },
    },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(decideRecResult.ok, false);
  assert.equal(decideRecResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const upsertClrResult = (await handler({
    call: {
      functionKey: 'upsertEngineeringClarification',
      payload: {
        specificationId: 'ENG-SPEC-1',
        title: 'Channels',
        question: 'Which channels?',
        answer: 'Email',
        approvalStatus: 'approved',
        relatedRequirementIds: [],
        relatedFindingIds: [],
      },
    },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(upsertClrResult.ok, false);
  assert.equal(upsertClrResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const updateReviewResult = (await handler({
    call: {
      functionKey: 'updateEngineeringSpecReview',
      payload: {
        specificationId: 'ENG-SPEC-1',
        status: 'approved',
      },
    },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(updateReviewResult.ok, false);
  assert.equal(updateReviewResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const getEngVersionResult = (await handler({
    call: {
      functionKey: 'getEngineeringSpecVersion',
      payload: { specificationId: 'ENG-SPEC-1' },
    },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(getEngVersionResult.ok, false);
  assert.equal(getEngVersionResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const getPubStatusResult = (await handler({
    call: {
      functionKey: 'getEngineeringPublicationStatus',
      payload: { pageId: '12345' },
    },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(getPubStatusResult.ok, false);
  assert.equal(getPubStatusResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const publishResult = (await handler({
    call: {
      functionKey: 'publishEngineeringSpec',
      payload: { pageId: '12345' },
    },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(publishResult.ok, false);
  assert.equal(publishResult.error?.code, 'MISSING_PAGE_CONTEXT');

  const updatePublishedResult = (await handler({
    call: {
      functionKey: 'updatePublishedEngineeringSpec',
      payload: { pageId: '12345', targetPublishedPageId: '99999' },
    },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };

  assert.equal(updatePublishedResult.ok, false);
  assert.equal(updatePublishedResult.error?.code, 'MISSING_PAGE_CONTEXT');

  // getWorkspaceBundle must enforce resolveAuthorizedContext
  const bundleMissingCtx = (await handler({
    call: { functionKey: 'getWorkspaceBundle', payload: { pageId: '12345' } },
    context: {},
  } as never)) as { ok: boolean; error?: { code: string } };
  assert.equal(bundleMissingCtx.ok, false);
  assert.equal(bundleMissingCtx.error?.code, 'MISSING_PAGE_CONTEXT');

  const bundleInvalidId = (await handler({
    call: { functionKey: 'getWorkspaceBundle', payload: { pageId: 'not-a-number' } },
    context: {
      moduleKey: 'prd-lenses-global-page',
      extension: { type: 'confluence:globalPage' },
    },
  } as never)) as { ok: boolean; error?: { code: string } };
  assert.equal(bundleInvalidId.ok, false);
  assert.equal(bundleInvalidId.error?.code, 'INVALID_PAGE_ID');

  const bundleMismatchedContentAction = (await handler({
    call: { functionKey: 'getWorkspaceBundle', payload: { pageId: '99999' } },
    context: {
      moduleKey: 'prd-lenses-content-action',
      extension: {
        type: 'confluence:contentAction',
        content: { id: '12345', type: 'page' },
      },
    },
  } as never)) as { ok: boolean; error?: { code: string } };
  assert.equal(bundleMismatchedContentAction.ok, false);
  assert.equal(bundleMismatchedContentAction.error?.code, 'PERMISSION_DENIED');
});
