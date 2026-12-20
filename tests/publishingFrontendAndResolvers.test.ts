import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EngineeringPublishingPanel } from '../src/frontend/components/EngineeringPublishingPanel';
import type {
  ConfluencePageData,
  ConfluencePublicationRecord,
  PublishingEligibilityResult,
  StoredEngineeringSpecification,
} from '../src/shared/types';

function createSamplePage(): ConfluencePageData {
  return {
    id: '12345',
    title: 'Checkout Notifications PRD',
    status: 'current',
    contentType: 'page',
    space: { id: '67890', key: 'PRD', name: 'Product' },
    version: { number: 2 },
    body: {
      representation: 'storage',
      rawValue: '<p>Notifications PRD</p>',
      isEmpty: false,
      blocks: [],
      plainText: 'Notifications PRD',
    },
    retrievedAt: '2026-12-12T00:00:00.000Z',
  };
}

function createSampleSpec(
  status: 'draft' | 'in_review' | 'approved',
): StoredEngineeringSpecification {
  const doc = {
    schemaVersion: '1.0' as const,
    specificationId: 'ENG-SPEC-12345-v2-abcd',
    source: {
      pageId: '12345',
      pageTitle: 'Checkout Notifications PRD',
      pageVersion: 2,
      extractionId: 'ext-1',
      intelligenceAnalysisId: 'intel-1',
    },
    metadata: {
      team: 'engineering' as const,
      provider: 'mock' as const,
      model: 'mock',
      generatedAt: '2026-12-12T10:00:00.000Z',
      generationStatus: 'draft' as const,
    },
    executiveSummary: 'Summary',
    engineeringOverview: {
      featureOverview: 'Overview',
      productBehaviourToImplement: [],
      majorEngineeringConsiderations: [],
      knownTechnicalUnknowns: [],
    },
    engineeringObjectives: [],
    functionalRequirements: [],
    nonFunctionalRequirements: [],
    systemComponents: [],
    architectureConsiderations: [],
    apiRequirements: [],
    dataRequirements: [],
    businessLogic: [],
    securityRequirements: [],
    performanceRequirements: [],
    errorHandling: [],
    integrationRequirements: [],
    technicalConstraints: [],
    dependencies: [],
    engineeringAssumptions: [],
    engineeringRisks: [],
    openQuestions: [],
    engineeringAcceptanceCriteria: [],
    implementationConsiderations: [],
    requirementTraceability: [],
    traceabilitySummary: {
      totalRequirements: 0,
      fullyAddressed: 0,
      partiallyAddressed: 0,
      requiresClarification: 0,
      notApplicable: 0,
      unmappedRequirements: 0,
    },
  };

  return {
    specificationId: 'ENG-SPEC-12345-v2-abcd',
    pageId: '12345',
    pageTitle: 'Checkout Notifications PRD',
    spaceId: '67890',
    pageVersion: 2,
    extractionId: 'ext-1',
    intelligenceAnalysisId: 'intel-1',
    schemaVersion: '1.0',
    originalSpecification: doc,
    editedSpecification: doc,
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: {
      status,
      lastModifiedAt: '2026-12-12T11:00:00.000Z',
      ...(status === 'approved'
        ? {
            approvedAt: '2026-12-12T11:00:00.000Z',
            approvedByAccountId: 'user-1',
          }
        : {}),
    },
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-12T10:00:00.000Z',
    lastUpdatedAt: '2026-12-12T11:00:00.000Z',
    acknowledgedUnresolvedRisks: true,
  };
}

function createEligibility(
  overrides: Partial<PublishingEligibilityResult> = {},
): PublishingEligibilityResult {
  return {
    eligible: true,
    reasons: [],
    canCreateNew: true,
    canUpdateExisting: false,
    hasUpdateAvailable: false,
    proposedChildTitle:
      '[PRD Lenses] Engineering Specification — Checkout Notifications PRD',
    targetSpecificationVersion: 1,
    currentSpecApproved: true,
    isSpecStale: false,
    sourcePageVersion: 2,
    specificationId: 'ENG-SPEC-12345-v2-abcd',
    ...overrides,
  };
}

function createPublicationRecord(): ConfluencePublicationRecord {
  return {
    publicationId: 'PUB-ENG-12345',
    lens: 'engineering',
    sourcePageId: '12345',
    sourcePageTitle: 'Checkout Notifications PRD',
    sourcePageVersion: 2,
    sourceSpaceId: '67890',
    specificationId: 'ENG-SPEC-12345-v2-abcd',
    specificationVersion: 1,
    extractionId: 'ext-1',
    intelligenceAnalysisId: 'intel-1',
    originalSpecificationGeneratedAt: '2026-12-12T10:00:00.000Z',
    approvedSpecificationUpdatedAt: '2026-12-12T11:00:00.000Z',
    approvedAt: '2026-12-12T11:00:00.000Z',
    publishedPageId: '9001',
    publishedPageTitle:
      '[PRD Lenses] Engineering Specification — Checkout Notifications PRD',
    publishedPageUrl:
      'https://example.atlassian.net/wiki/spaces/PRD/pages/9001/Published',
    publishedPageVersion: 1,
    publicationStatus: 'published',
    publishedAt: '2026-12-12T12:00:00.000Z',
    lastUpdatedAt: '2026-12-12T12:00:00.000Z',
    publicationHistory: [
      {
        publicationId: 'PUB-ENG-12345',
        action: 'created',
        specificationId: 'ENG-SPEC-12345-v2-abcd',
        specificationVersion: 1,
        sourcePageId: '12345',
        sourcePageTitle: 'Checkout Notifications PRD',
        sourcePageVersion: 2,
        extractionId: 'ext-1',
        intelligenceAnalysisId: 'intel-1',
        originalSpecificationGeneratedAt: '2026-12-12T10:00:00.000Z',
        approvedSpecificationUpdatedAt: '2026-12-12T11:00:00.000Z',
        publishedPageId: '9001',
        publishedPageTitle:
          '[PRD Lenses] Engineering Specification — Checkout Notifications PRD',
        publishedPageUrl:
          'https://example.atlassian.net/wiki/spaces/PRD/pages/9001/Published',
        publishedPageVersion: 1,
        publishedAt: '2026-12-12T12:00:00.000Z',
      },
    ],
  };
}

test('EngineeringPublishingPanel renders disabled reasons for unapproved spec, loading state, success state, and error states', () => {
  const noopAsync = async () => true;
  const noop = () => {};

  // 1. Ineligible draft state
  const draftHtml = renderToStaticMarkup(
    React.createElement(EngineeringPublishingPanel, {
      page: createSamplePage(),
      specification: createSampleSpec('draft'),
      viewingHistoricalVersion: false,
      publication: null,
      effectiveStatus: 'not_published',
      eligibility: createEligibility({
        eligible: false,
        canCreateNew: false,
        currentSpecApproved: false,
        reasons: [
          {
            code: 'SPEC_NOT_APPROVED',
            message:
              'This Engineering Specification is currently "Draft". Explicitly approve the specification before publishing to Confluence.',
          },
        ],
      }),
      isLoadingStatus: false,
      isPublishing: false,
      lastSuccessAction: null,
      recoveredFromConfluence: false,
      error: null,
      onPublishNew: noopAsync,
      onUpdatePublished: noopAsync,
      onRefreshStatus: noop,
      onDismissError: noop,
    }),
  );
  assert.ok(draftHtml.includes('Not Eligible Yet'));
  assert.ok(draftHtml.includes('Why publishing is currently disabled:'));
  assert.ok(draftHtml.includes('Explicitly approve the specification'));
  assert.ok(draftHtml.includes('disabled=""'));
  assert.ok(draftHtml.includes('Publish checklist'));
  assert.ok(draftHtml.includes('ads-pub-checklist'));

  // 2. Loading / publishing in-progress state
  const loadingHtml = renderToStaticMarkup(
    React.createElement(EngineeringPublishingPanel, {
      page: createSamplePage(),
      specification: createSampleSpec('approved'),
      viewingHistoricalVersion: false,
      publication: null,
      effectiveStatus: 'publishing',
      eligibility: createEligibility(),
      isLoadingStatus: false,
      isPublishing: true,
      lastSuccessAction: null,
      recoveredFromConfluence: false,
      error: null,
      onPublishNew: noopAsync,
      onUpdatePublished: noopAsync,
      onRefreshStatus: noop,
      onDismissError: noop,
    }),
  );
  assert.ok(loadingHtml.includes('Publishing Child Page to Confluence...'));
  assert.ok(loadingHtml.includes('Publishing...'));

  // 3. Success state with clickable Confluence link and version metadata
  const publication = createPublicationRecord();
  const successHtml = renderToStaticMarkup(
    React.createElement(EngineeringPublishingPanel, {
      page: createSamplePage(),
      specification: createSampleSpec('approved'),
      viewingHistoricalVersion: false,
      publication,
      effectiveStatus: 'published',
      eligibility: createEligibility({
        canCreateNew: false,
        canUpdateExisting: true,
      }),
      isLoadingStatus: false,
      isPublishing: false,
      lastSuccessAction: 'created',
      recoveredFromConfluence: false,
      error: null,
      onPublishNew: noopAsync,
      onUpdatePublished: noopAsync,
      onRefreshStatus: noop,
      onDismissError: noop,
    }),
  );
  assert.ok(
    successHtml.includes('Engineering Specification Published to Confluence'),
  );
  assert.ok(successHtml.includes('Update Published Page'));
  assert.ok(successHtml.includes('View Published Page'));
  assert.ok(
    successHtml.includes(
      'https://example.atlassian.net/wiki/spaces/PRD/pages/9001/Published',
    ),
  );
  assert.ok(successHtml.includes('Spec v1'));

  // 4. Error state including version conflict explicit confirmation option
  const errorHtml = renderToStaticMarkup(
    React.createElement(EngineeringPublishingPanel, {
      page: createSamplePage(),
      specification: createSampleSpec('approved'),
      viewingHistoricalVersion: false,
      publication,
      effectiveStatus: 'update_available',
      eligibility: createEligibility({
        canCreateNew: false,
        canUpdateExisting: true,
        hasUpdateAvailable: true,
        targetSpecificationVersion: 2,
      }),
      isLoadingStatus: false,
      isPublishing: false,
      lastSuccessAction: null,
      recoveredFromConfluence: false,
      error: {
        code: 'CONFLUENCE_VERSION_CONFLICT',
        httpStatus: 409,
        latestPublishedPageVersion: 3,
        retryable: true,
        message: 'Confluence page modified externally (v3).',
      },
      onPublishNew: noopAsync,
      onUpdatePublished: noopAsync,
      onRefreshStatus: noop,
      onDismissError: noop,
    }),
  );
  assert.ok(errorHtml.includes('Confluence Page Version Conflict'));
  assert.ok(errorHtml.includes('HTTP 409'));
  assert.ok(errorHtml.includes('Confirm Overwrite of Confluence v3'));
});
