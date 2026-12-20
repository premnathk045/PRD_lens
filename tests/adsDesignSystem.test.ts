import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AdsButton,
  AdsConfirmDialog,
  AdsEmptyState,
  AdsHelpHint,
  AdsLauncherSkeleton,
  AdsLozenge,
  AdsMetadataStrip,
  AdsPageHeader,
  AdsSectionMessage,
  AdsTabs,
  AdsToastRegion,
  AdsWorkspaceSkeleton,
} from '../src/frontend/components/ads';
import { CurrentPrdSection } from '../src/frontend/components/CurrentPrdSection';
import { PrdSelectorPanel } from '../src/frontend/components/PrdSelectorPanel';
import { RequirementsExtractionSection } from '../src/frontend/components/RequirementsExtractionSection';
import { RequirementsIntelligenceSection } from '../src/frontend/components/RequirementsIntelligenceSection';
import { TeamLensesSection } from '../src/frontend/components/TeamLensesSection';
import { WorkspaceOverviewSection } from '../src/frontend/components/WorkspaceOverviewSection';
import { WorkspacePrdHeader } from '../src/frontend/components/WorkspacePrdHeader';
import {
  WorkspaceSidebar,
  getScrollParent,
  isEmbeddedInIframe,
  type SidebarNavGroup,
} from '../src/frontend/components/WorkspaceSidebar';
import type {
  ConfluencePageData,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../src/shared/types';

function createSamplePage(): ConfluencePageData {
  return {
    id: '501',
    title: 'Checkout Notifications PRD',
    status: 'current',
    contentType: 'page',
    space: { id: '10', key: 'PRD', name: 'Product' },
    version: { number: 2 },
    webUrl: 'https://demo.atlassian.net/wiki/spaces/PRD/pages/501',
    body: {
      representation: 'storage',
      rawValue: '<p>Users receive email alerts.</p>',
      isEmpty: false,
      blocks: [{ type: 'paragraph', text: 'Users receive email alerts.' }],
      plainText: 'Users receive email alerts.',
    },
    retrievedAt: '2026-12-13T00:00:00.000Z',
  };
}

function createSampleAnalysis(): StoredPrdAnalysis {
  return {
    pageId: '501',
    pageTitle: 'Checkout Notifications PRD',
    spaceId: '10',
    pageVersion: 2,
    schemaVersion: '1.0',
    provider: 'mock',
    model: 'mock',
    isMock: true,
    analyzedAt: '2026-12-13T00:05:00.000Z',
    extraction: {
      schemaVersion: '1.0',
      source: {
        pageId: '501',
        pageTitle: 'Checkout Notifications PRD',
        spaceId: '10',
        pageVersion: 2,
      },
      executiveSummary: 'Summary of checkout notifications.',
      problemStatement: 'Users miss order status updates.',
      objectives: ['Send timely order notifications'],
      personas: ['Shopper'],
      requirements: [
        {
          id: 'REQ-F-001',
          type: 'functional',
          title: 'Send email confirmation',
          description: 'Send an email when checkout completes.',
          evidenceClassification: 'explicit',
          priority: 'high',
          confidence: 'high',
          sourceEvidence: {
            quote: 'Users receive email alerts.',
            section: 'Overview',
          },
        },
      ],
      constraints: [],
      integrations: [],
      assumptions: [],
      successMetrics: [],
      acceptanceCriteria: [],
      outOfScope: [],
    },
  };
}

test('ADS foundation components render semantic ARIA and token-backed markup', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      'div',
      null,
      React.createElement(AdsPageHeader, {
        title: 'PRD Overview',
        lozenges: React.createElement(AdsLozenge, {
          appearance: 'success',
          icon: 'check-circle',
          children: 'Synchronized',
        }),
        actions: React.createElement(AdsButton, {
          appearance: 'primary',
          isLoading: true,
          children: 'Saving...',
        }),
      }),
      React.createElement(AdsSectionMessage, {
        appearance: 'warning',
        title: 'Stale Extraction',
        children: 'Source updated.',
      }),
      React.createElement(AdsEmptyState, {
        icon: 'page',
        heading: 'No requirements yet',
        description: 'Run extraction to begin.',
      }),
      React.createElement(AdsTabs, {
        ariaLabel: 'Sample tabs',
        selectedId: 'one',
        onSelect: () => { },
        tabs: [
          { id: 'one', label: 'First Tab' },
          { id: 'two', label: 'Second Tab' },
        ],
      }),
      React.createElement(AdsMetadataStrip, {
        items: [{ label: 'Model', value: 'gemini-3.8-flash', isCode: true }],
      }),
      React.createElement(AdsWorkspaceSkeleton, {}),
      React.createElement(AdsLauncherSkeleton, {}),
      React.createElement(AdsConfirmDialog, {
        isOpen: false,
        title: 'Confirm',
        confirmLabel: 'Confirm',
        onConfirm: () => { },
        onCancel: () => { },
      }),
      React.createElement(AdsToastRegion, {
        toasts: [{ id: '1', appearance: 'success', title: 'Saved' }],
        onDismiss: () => { },
      }),
    ),
  );

  assert.ok(html.includes('PRD Overview'));
  assert.ok(html.includes('Synchronized'));
  assert.ok(html.includes('Stale Extraction'));
  assert.ok(html.includes('role="tablist"'));
  assert.ok(html.includes('role="tab"'));
  assert.ok(html.includes('aria-selected="true"'));
  assert.ok(html.includes('gemini-3.8-flash'));
  assert.ok(html.includes('Saved'));
});

test('RequirementsExtractionSection, RequirementsIntelligenceSection, and TeamLensesSection render cleanly across states', () => {
  const page = createSamplePage();
  const analysis = createSampleAnalysis();

  const extractionHtml = renderToStaticMarkup(
    React.createElement(RequirementsExtractionSection, {
      pageStatus: 'success',
      page,
      analysis,
      isLoadingSaved: false,
      isAnalysing: false,
      isRefreshingPage: false,
      reusedCached: true,
      error: null,
      onAnalyse: () => { },
      onRefreshSource: () => { },
      onDismissError: () => { },
    }),
  );
  assert.ok(extractionHtml.includes('Requirements Extraction'));
  assert.ok(extractionHtml.includes('REQ-F-001'));
  assert.ok(extractionHtml.includes('Send email confirmation'));
  assert.ok(extractionHtml.includes('PRD Brief &amp; Context'));
  assert.ok(extractionHtml.includes('ads-tab-pills'));
  assert.ok(extractionHtml.includes('role="tablist"'));

  const intelligenceEmptyHtml = renderToStaticMarkup(
    React.createElement(RequirementsIntelligenceSection, {
      pageStatus: 'success',
      page,
      extractionAnalysis: analysis,
      intelligence: null,
      history: [],
      currentExtractionId: 'ext-1',
      isLoadingSaved: false,
      isAnalysing: false,
      isRefreshingPage: false,
      updatingFindingId: null,
      viewingHistoricalVersion: false,
      reusedCached: false,
      error: null,
      onAnalyse: () => { },
      onRefreshSource: () => { },
      onUpdateFindingStatus: async () => true,
      onNavigateToRequirement: () => { },
      onViewVersion: () => { },
      onDismissError: () => { },
    }),
  );
  assert.ok(
    intelligenceEmptyHtml.includes('Ready to run Requirements Intelligence'),
  );
  assert.ok(intelligenceEmptyHtml.includes('Analyse Requirements'));

  const teamLensesHtml = renderToStaticMarkup(
    React.createElement(TeamLensesSection, {
      pageStatus: 'success',
      page,
      extractionAnalysis: analysis,
      intelligenceAnalysis: null,
      specification: null,
      history: [],
      currentExtractionId: 'ext-1',
      currentIntelligenceAnalysisId: null,
      unresolvedHighSeverityCount: 0,
      isLoadingSaved: false,
      isGenerating: false,
      isSavingMutation: false,
      isRefreshingPage: false,
      viewingHistoricalVersion: false,
      reusedCached: false,
      error: null,
      onGenerate: () => { },
      onRefreshSource: () => { },
      onEditItem: async () => true,
      onDecideRecommendation: async () => true,
      onUpsertClarification: async () => true,
      onUpdateReviewStatus: async () => true,
      onViewVersion: () => { },
      onNavigateToRequirement: () => { },
      onNavigateToFinding: () => { },
      onDismissError: () => { },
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
      onRefreshPublicationStatus: () => { },
      onDismissPublicationError: () => { },
    }),
  );
  assert.ok(teamLensesHtml.includes('Team Lenses'));
  assert.ok(teamLensesHtml.includes('Engineering Lens'));
  assert.ok(teamLensesHtml.includes('Design Lens'));
  assert.ok(teamLensesHtml.includes('QA Lens'));
  assert.ok(teamLensesHtml.includes('ads-tl-switcher'));
  assert.ok(teamLensesHtml.includes('role="tablist"'));
  assert.ok(teamLensesHtml.includes('ads-tl-readiness'));
  assert.equal(teamLensesHtml.includes('ads-lens-directory'), false);
  assert.equal(teamLensesHtml.includes('ads-lens-tile'), false);
});

test('Redesigned Workspace UI deduplicates recent PRDs, renders WorkspacePrdHeader without READY label, and renders contextual help & Overview progression', () => {
  const page = createSamplePage();
  const analysis = createSampleAnalysis();

  // 1. PrdSelectorPanel deduplicates recentPrds from accessiblePages and formats personal space cleanly
  const selectorHtml = renderToStaticMarkup(
    React.createElement(PrdSelectorPanel, {
      mode: 'workspace',
      isLoading: false,
      recentPrds: [
        {
          pageId: '501',
          title: 'Checkout Notifications PRD',
          space: { id: '10', key: '~7120204cf3f17d2b814', name: 'Premnath K' },
          versionNumber: 2,
          hasSavedAnalysis: true,
          requirementCount: 1,
          analyzedPageVersion: 2,
          isAnalysisStale: false,
          findingCount: 3,
          engineeringReviewStatus: 'approved',
          publicationStatus: 'published',
        },
      ],
      accessiblePages: [
        {
          pageId: '501',
          title: 'Checkout Notifications PRD',
          space: { id: '10', key: '~7120204cf3f17d2b814', name: 'Premnath K' },
          versionNumber: 2,
          hasSavedAnalysis: true,
        },
        {
          pageId: '502',
          title: 'Unprocessed Search PRD',
          space: { id: '11', key: 'PRD', name: 'Product' },
          versionNumber: 1,
          hasSavedAnalysis: false,
        },
      ],
      spaces: [],
      resolvedDirectPage: null,
      directLookupError: null,
      error: null,
      onSearch: () => { },
      onSelectPage: () => { },
    }),
  );
  assert.ok(selectorHtml.includes('Recently opened PRDs (1)'));
  assert.ok(selectorHtml.includes('Accessible Confluence pages (1)'));
  assert.ok(selectorHtml.includes('Premnath K · Personal'));
  assert.equal(selectorHtml.includes('~7120204cf3f17d2b814'), false);
  assert.equal(
    selectorHtml.split('>Checkout Notifications PRD<').length - 1,
    1,
  );

  // 2. WorkspacePrdHeader shows freshness (not READY) and Confluence link
  const headerHtml = renderToStaticMarkup(
    React.createElement(WorkspacePrdHeader, {
      page,
      analysis: null,
      intelligence: null,
      specification: null,
      currentExtractionId: null,
      currentIntelligenceAnalysisId: null,
      publicationStatus: 'not_published',
      onReturnToWorkspaces: () => { },
    }),
  );
  assert.ok(headerHtml.includes('Checkout Notifications PRD'));
  assert.ok(headerHtml.includes('Not analysed'));
  assert.equal(/\bREADY\b/i.test(headerHtml), false);
  assert.ok(headerHtml.includes('Open in Confluence'));

  // 3. WorkspaceOverviewSection renders workflow progress, key info, and recent activity
  const overviewHtml = renderToStaticMarkup(
    React.createElement(WorkspaceOverviewSection, {
      page,
      analysis,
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
      onNavigateSection: () => { },
    }),
  );
  assert.ok(overviewHtml.includes('Recommended next action: Run Requirements Intelligence'));
  assert.ok(overviewHtml.includes('Workflow progress'));
  assert.ok(overviewHtml.includes('Recent activity'));
  assert.ok(overviewHtml.includes('Requirements extracted'));
  assert.ok(overviewHtml.includes('Readiness snapshot'));
  assert.ok(overviewHtml.includes('Understand'));
  assert.ok(overviewHtml.includes('Specify · Team Lenses'));
  assert.ok(overviewHtml.includes('Deliver'));
  assert.ok(overviewHtml.includes('1 of 7 complete'));
  assert.ok(overviewHtml.includes('<progress'));
  assert.ok(overviewHtml.includes('value="1"'));
  assert.ok(overviewHtml.includes('max="7"'));
  assert.ok(overviewHtml.includes('Up next'));
  assert.equal(overviewHtml.includes('View source in Confluence'), false);

  // 4. Contextual Help Hint renders accessible trigger
  const helpHtml = renderToStaticMarkup(
    React.createElement(AdsHelpHint, {
      topic: 'derived-requirements',
      label: 'Derived requirement',
      onOpenHelpCentre: () => { },
    }),
  );
  assert.ok(helpHtml.includes('Derived requirement'));
  assert.ok(helpHtml.includes('aria-expanded="false"'));

  // 5. CurrentPrdSection renders editorial outline and document info rail
  const prdWithHeadings: ConfluencePageData = {
    ...page,
    body: {
      ...page.body,
      blocks: [
        { type: 'heading', level: 2, text: 'Problem Statement' },
        { type: 'paragraph', text: 'Users need timely notifications.' },
        { type: 'heading', level: 2, text: 'Functional Scope' },
        { type: 'paragraph', text: 'Support email confirmations.' },
      ],
      plainText: 'Problem Statement Users need timely notifications. Functional Scope Support email confirmations.',
    },
  };
  const currentPrdHtml = renderToStaticMarkup(
    React.createElement(CurrentPrdSection, {
      status: 'success',
      page: prdWithHeadings,
      context: null,
      error: null,
      isRefreshing: false,
      onRefresh: () => {},
    }),
  );
  assert.ok(currentPrdHtml.includes('On this page'));
  assert.ok(currentPrdHtml.includes('Problem Statement'));
  assert.ok(currentPrdHtml.includes('Document info'));
  assert.ok(currentPrdHtml.includes('Read time'));
  assert.equal(currentPrdHtml.includes('ads-prd-document__meta-header'), false);

  // 6. RequirementsIntelligenceSection renders triage progress bar, severity tiles, and advisory note
  const sampleIntel: StoredRequirementsIntelligence = {
    schemaVersion: '1.0',
    analysisId: 'intel-1',
    pageTitle: page.title,
    spaceId: page.space.id,
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-10T11:00:00.000Z',
    source: {
      pageId: page.id,
      pageVersion: page.version.number,
      extractionId: 'ext-1',
    },
    analysisSummary: {
      overview: 'One critical gap and one resolved ambiguity detected.',
      totalFindings: 2,
      criticalFindings: 1,
      highFindings: 0,
      mediumFindings: 1,
      lowFindings: 0,
    },
    categorySummary: {
      missing_requirements: 1,
      ambiguities: 1,
      conflicts: 0,
      incomplete_acceptance_criteria: 0,
      unanswered_questions: 0,
      risks: 0,
    },
    findings: [
      {
        id: 'INT-001',
        category: 'missing_requirement',
        title: 'Missing retry policy',
        description: 'Email delivery retries are unspecified.',
        severity: 'critical',
        confidence: 'high',
        status: 'open',
        whyItMatters: 'Transient errors could drop alerts.',
        impact: 'Users miss checkout receipts.',
        recommendation: 'Define backoff and retry count.',
        clarificationQuestion: 'How many retries should we perform?',
        relatedRequirementIds: ['REQ-F-001'],
        sourceEvidence: [
          {
            requirementId: 'REQ-F-001',
            section: 'Notifications',
            quote: 'Email sent on checkout completion.',
          },
        ],
      },
      {
        id: 'INT-002',
        category: 'ambiguity',
        title: 'Unclear sender address',
        description: 'From-address domain is omitted.',
        severity: 'medium',
        confidence: 'medium',
        status: 'resolved',
        whyItMatters: 'Affects deliverability.',
        impact: 'Emails may hit spam.',
        recommendation: 'Specify verified sender.',
        clarificationQuestion: 'Which domain should send alerts?',
        relatedRequirementIds: [],
        sourceEvidence: [],
      },
    ],
  };
  const intelHtml = renderToStaticMarkup(
    React.createElement(RequirementsIntelligenceSection, {
      pageStatus: 'success',
      page,
      extractionAnalysis: analysis,
      intelligence: sampleIntel,
      history: [],
      currentExtractionId: 'ext-1',
      isLoadingSaved: false,
      isAnalysing: false,
      isRefreshingPage: false,
      updatingFindingId: null,
      viewingHistoricalVersion: false,
      reusedCached: false,
      error: null,
      onAnalyse: () => {},
      onRefreshSource: () => {},
      onUpdateFindingStatus: async () => true,
      onNavigateToRequirement: () => {},
      onViewVersion: () => {},
      onDismissError: () => {},
    }),
  );
  assert.ok(intelHtml.includes('1/2 triaged (50%)'));
  assert.ok(intelHtml.includes('aria-label="Finding triage progress"'));
  assert.ok(intelHtml.includes('ads-intel-stats'));
  assert.ok(intelHtml.includes('Missing retry policy'));
  assert.ok(intelHtml.includes('never edit your Confluence PRD automatically'));
});

test('WorkspaceSidebar renders expanded default, collapsed icon rail, accessible labels, and sticky sentinel', () => {
  const groups: SidebarNavGroup[] = [
    {
      heading: 'Workspace',
      items: [
        { key: 'overview', section: 'overview', label: 'Overview', icon: 'overview' },
        { key: 'current-prd', section: 'current-prd', label: 'Current PRD', icon: 'page', badge: 'v2' },
        { key: 'requirements', section: 'requirements', label: 'Requirements', icon: 'list', badge: '12' },
      ],
    },
    {
      heading: 'Output',
      items: [
        { key: 'publications', section: 'publications', label: 'Publications', icon: 'publish', badge: 'Published' },
        { key: 'jira', section: 'jira', label: 'Jira', icon: 'layers', badge: 'Impact' },
      ],
    },
  ];

  const expandedHtml = renderToStaticMarkup(
    React.createElement(WorkspaceSidebar, {
      groups,
      activeSection: 'requirements',
      isCollapsed: false,
      onToggleCollapse: () => {},
      onSelectSection: () => {},
    }),
  );

  assert.ok(expandedHtml.includes('ads-sidebar-column'));
  assert.ok(expandedHtml.includes('ads-sidebar-sentinel'));
  assert.ok(expandedHtml.includes('ads-sidebar__panel'));
  assert.ok(expandedHtml.includes('data-collapsed="false"'));
  assert.ok(expandedHtml.includes('aria-expanded="true"'));
  assert.ok(expandedHtml.includes('aria-label="Collapse workspace sidebar"'));
  assert.ok(expandedHtml.includes('aria-current="page"'));
  assert.ok(expandedHtml.includes('ads-nav-item__badge'));
  assert.ok(!expandedHtml.includes('ads-sidebar--collapsed'));
  assert.ok(!expandedHtml.includes('ads-nav-item__dot'));

  const collapsedHtml = renderToStaticMarkup(
    React.createElement(WorkspaceSidebar, {
      groups,
      activeSection: 'requirements',
      isCollapsed: true,
      onToggleCollapse: () => {},
      onSelectSection: () => {},
    }),
  );

  assert.ok(collapsedHtml.includes('ads-sidebar--collapsed'));
  assert.ok(collapsedHtml.includes('data-collapsed="true"'));
  assert.ok(collapsedHtml.includes('aria-expanded="false"'));
  assert.ok(collapsedHtml.includes('aria-label="Expand workspace sidebar"'));
  assert.ok(collapsedHtml.includes('aria-label="Requirements (12)"'));
  assert.ok(collapsedHtml.includes('aria-label="Overview"'));
  assert.ok(collapsedHtml.includes('ads-nav-item__dot--success'));
  assert.ok(collapsedHtml.includes('ads-nav-item__dot--warning'));
  assert.equal(getScrollParent(null), null);
  assert.equal(isEmbeddedInIframe(), false);
});
