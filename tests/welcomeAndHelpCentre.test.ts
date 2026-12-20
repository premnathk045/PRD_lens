import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GlobalAppBar } from '../src/frontend/components/GlobalAppBar';
import { PrdIllustration } from '../src/frontend/components/illustrations';
import { PrdSelectorPanel } from '../src/frontend/components/PrdSelectorPanel';
import { HelpCentrePage } from '../src/frontend/pages/HelpCentrePage';
import { WelcomePage } from '../src/frontend/pages/WelcomePage';
import {
  buildAppRouteSearch,
  hasCompletedWelcomeOnboarding,
  markWelcomeOnboardingSeen,
  parseAppView,
  resolveInitialAppRoute,
  WELCOME_ONBOARDING_STORAGE_KEY,
} from '../src/frontend/routing/workspaceRouting';

test('WelcomePage renders hero, 5 workflow stages, 6 benefits, getting started, and ADS-tokenized unDraw illustrations', () => {
  const html = renderToStaticMarkup(
    React.createElement(WelcomePage, {
      onOpenWorkspace: () => {},
      onOpenHelpCentre: () => {},
    }),
  );

  // Hero
  assert.ok(html.includes('PRD Lenses'));
  assert.ok(
    html.includes(
      'Turn product requirements into coordinated, execution-ready plans.',
    ),
  );
  assert.ok(html.includes('Open your workspace'));
  assert.ok(html.includes('Learn how it works'));
  assert.ok(
    html.includes(
      'From a high-level product requirements document to cross-functional execution.',
    ),
  );

  // How it works (5 stages)
  assert.ok(html.includes('Analyze your PRD'));
  assert.ok(html.includes('Find gaps and risks'));
  assert.ok(html.includes('Generate team specifications'));
  assert.ok(html.includes('Engineering Lens'));
  assert.ok(html.includes('Design Lens'));
  assert.ok(html.includes('QA Lens'));
  assert.ok(html.includes('Review and publish'));
  assert.ok(html.includes('Plan and track Jira execution'));

  // Why PRD Lenses? (6 benefits)
  assert.ok(html.includes('Better requirement clarity before development'));
  assert.ok(html.includes('Visibility into gaps, risks and dependencies'));
  assert.ok(
    html.includes('Team-specific specifications from one source of truth'),
  );
  assert.ok(html.includes('Traceability from requirements to execution'));
  assert.ok(html.includes('Human-reviewed AI-generated outputs'));
  assert.ok(html.includes('Connected Confluence and Jira workflows'));

  // Getting started & Help Centre access
  assert.ok(html.includes('Getting started'));
  assert.ok(html.includes('Open Help Centre'));

  // Cohesive unDraw SVG illustrations tokenized with ADS variables
  assert.ok(html.includes('<svg'));
  assert.ok(html.includes('var(--ds-background-brand-bold)'));
  assert.ok(html.includes('var(--ads-illus-stroke)'));
});

test('HelpCentrePage renders all four sections, 5 workflow steps, AI classification guidance, and 7 troubleshooting FAQs', () => {
  const html = renderToStaticMarkup(
    React.createElement(HelpCentrePage, {
      hasActivePrd: true,
      onOpenWorkspace: () => {},
      onOpenWelcome: () => {},
    }),
  );

  // Section A: Getting started
  assert.ok(html.includes('Help Centre'));
  assert.ok(html.includes('What is PRD Lenses?'));
  assert.ok(html.includes('How to open a PRD'));
  assert.ok(html.includes('How the workflow operates'));
  assert.ok(html.includes('What to expect when starting an analysis'));

  // Section B: Understanding the workflow (5 stages in order)
  assert.ok(html.includes('PRD context and requirement extraction'));
  assert.ok(
    html.includes(
      'Requirements Intelligence — findings, severity, evidence and recommendations',
    ),
  );
  assert.ok(
    html.includes(
      'Engineering Lens — generated specifications and requirement classifications',
    ),
  );
  assert.ok(html.includes('Review and approval'));
  assert.ok(html.includes('Confluence publishing'));

  // Section C: Understanding AI-generated results
  assert.ok(html.includes('Confirmed Requirement'));
  assert.ok(html.includes('Derived Requirement'));
  assert.ok(html.includes('Recommended Approach'));
  assert.ok(html.includes('Assumption'));
  assert.ok(html.includes('Unresolved Question'));
  assert.ok(
    html.includes(
      'must not automatically be treated as confirmed requirements',
    ),
  );

  // Section D: Common questions & troubleshooting (all 7 questions)
  assert.ok(html.includes('Why can&#x27;t I analyze this Confluence page?'));
  assert.ok(html.includes('Why are some findings unresolved?'));
  assert.ok(html.includes('What happens when the source PRD changes?'));
  assert.ok(html.includes('What does a stale specification mean?'));
  assert.ok(html.includes('Can I edit generated specifications?'));
  assert.ok(html.includes('What happens when I publish a specification?'));
  assert.ok(
    html.includes('Can I update an already published specification?'),
  );

  // Navigation back to workspace
  assert.ok(html.includes('Back to workspace'));
});

test('PrdIllustration renders all 9 unDraw illustrations cleanly with ADS tokens and no duplicate IDs', () => {
  const names = [
    'hero-analysis',
    'analyze-prd',
    'find-gaps',
    'engineering-spec',
    'review-approval',
    'publish-confluence',
    'team-specs',
    'jira-execution',
    'checklist',
  ] as const;

  for (const name of names) {
    const svgHtml = renderToStaticMarkup(
      React.createElement(PrdIllustration, {
        name,
        title: `Illustration ${name}`,
      }),
    );
    assert.ok(svgHtml.includes('<svg'));
    assert.ok(svgHtml.includes(`aria-label="Illustration ${name}"`));
    assert.ok(svgHtml.includes('var(--ds-background-brand-bold)'));
    assert.equal(/\sid="/.test(svgHtml), false);
  }
});

test('workspaceRouting resolves first-time vs returning user landing and preserves PRD context across Welcome and Help Centre', () => {
  // First-time user without pageId or explicit view -> Welcome
  assert.deepEqual(
    resolveInitialAppRoute(
      { pathname: '/', search: '' },
      { hasSeenWelcome: false },
    ),
    { view: 'welcome', pageId: null, section: 'overview' },
  );

  // Returning user without pageId or explicit view -> Workspace
  assert.deepEqual(
    resolveInitialAppRoute(
      { pathname: '/', search: '' },
      { hasSeenWelcome: true },
    ),
    { view: 'workspace', pageId: null, section: 'overview' },
  );

  // Direct PRD context (e.g. from contentAction) -> Workspace even for first-time user
  assert.deepEqual(
    resolveInitialAppRoute(
      { pathname: '/', search: '?pageId=501&section=intelligence' },
      { hasSeenWelcome: false },
    ),
    { view: 'workspace', pageId: '501', section: 'intelligence' },
  );

  // Explicit view=help or view=welcome preserves active pageId and section
  assert.equal(parseAppView({ search: '?view=help&pageId=501' }), 'help');
  assert.deepEqual(
    resolveInitialAppRoute(
      { search: '?view=help&pageId=501&section=team-lenses' },
      { hasSeenWelcome: true },
    ),
    { view: 'help', pageId: '501', section: 'team-lenses' },
  );

  assert.equal(
    buildAppRouteSearch({
      view: 'help',
      pageId: '501',
      section: 'team-lenses',
    }),
    '?view=help&pageId=501&section=team-lenses',
  );
  assert.equal(
    buildAppRouteSearch({ view: 'welcome', pageId: null, section: 'overview' }),
    '?view=welcome',
  );
  assert.equal(
    buildAppRouteSearch({
      view: 'workspace',
      pageId: '501',
      section: 'overview',
    }),
    '?pageId=501',
  );
  assert.equal(
    buildAppRouteSearch({
      view: 'workspace',
      pageId: null,
      section: 'overview',
    }),
    '?view=workspace',
  );

  // Onboarding storage helpers
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, val: string) => {
      store.set(key, val);
    },
  };
  assert.equal(hasCompletedWelcomeOnboarding(mockStorage), false);
  markWelcomeOnboardingSeen(mockStorage);
  assert.equal(store.get(WELCOME_ONBOARDING_STORAGE_KEY), '1');
  assert.equal(hasCompletedWelcomeOnboarding(mockStorage), true);
});

test('PrdSelectorPanel workspace mode and GlobalAppBar render primary navigation cleanly', () => {
  const selectorHtml = renderToStaticMarkup(
    React.createElement(PrdSelectorPanel, {
      mode: 'workspace',
      isLoading: false,
      recentPrds: [],
      accessiblePages: [],
      spaces: [],
      resolvedDirectPage: null,
      directLookupError: null,
      error: null,
      onSearch: () => {},
      onSelectPage: () => {},
      onOpenWelcome: () => {},
      onOpenHelpCentre: () => {},
    }),
  );
  assert.ok(selectorHtml.includes('Your PRD workspaces'));
  assert.ok(selectorHtml.includes('Overview &amp; Welcome'));
  assert.ok(selectorHtml.includes('Help Centre'));

  const shellHtml = renderToStaticMarkup(
    React.createElement(GlobalAppBar, {
      view: 'welcome',
      pageId: '501',
      connectionState: 'connected',
      showHealthCheck: true,
      onSelectView: () => {},
      onRefreshHealthCheck: () => {},
      onBackToWorkspaces: () => {},
    }),
  );
  assert.ok(shellHtml.includes('Primary navigation'));
  assert.ok(shellHtml.includes('Workspace'));
  assert.ok(shellHtml.includes('Welcome'));
  assert.ok(shellHtml.includes('Help Centre'));
  assert.ok(shellHtml.includes('aria-current="page"'));
  assert.ok(shellHtml.includes('Connected — check backend health'));
  assert.equal(shellHtml.includes('Check Health'), false);
  assert.equal(shellHtml.includes('Switch PRD'), false);

  const workspaceShellHtml = renderToStaticMarkup(
    React.createElement(GlobalAppBar, {
      view: 'workspace',
      pageId: '501',
      connectionState: 'connected',
      showHealthCheck: true,
      onSelectView: () => {},
      onRefreshHealthCheck: () => {},
      onBackToWorkspaces: () => {},
    }),
  );
  assert.ok(workspaceShellHtml.includes('>Back<'));
  assert.equal(workspaceShellHtml.includes('Switch PRD'), false);
});

test('PrdSelectorPanel uses a single shared view toggle defaulting to Card View and updates both sections in List View without triggering searches', () => {
  let searchCalls = 0;
  const recentPrds = [
    {
      pageId: '501',
      title: 'Amazon Chatbot PRD',
      space: { id: '10', key: '~712020abc', name: 'Premnath K' },
      versionNumber: 2,
      lastModifiedAt: '2026-12-14T18:27:00.000Z',
      hasSavedAnalysis: true,
      requirementCount: 12,
      findingCount: 6,
      engineeringReviewStatus: 'draft' as const,
      publicationStatus: 'published' as const,
    },
  ];
  const accessiblePages = [
    {
      pageId: '501',
      title: 'Amazon Chatbot PRD',
      space: { id: '10', key: '~712020abc', name: 'Premnath K' },
      versionNumber: 2,
      hasSavedAnalysis: true,
    },
    {
      pageId: '502',
      title: 'Customer Care Portal PRD',
      space: { id: '11', key: 'OPS', name: 'Operations' },
      versionNumber: 1,
      lastModifiedAt: '2026-12-15T10:00:00.000Z',
      hasSavedAnalysis: false,
    },
  ];
  const resolvedDirectPage = {
    pageId: '503',
    title: 'Direct Lookup PRD',
    space: { id: '11', key: 'OPS', name: 'Operations' },
    versionNumber: 3,
    hasSavedAnalysis: false,
  };

  const cardHtml = renderToStaticMarkup(
    React.createElement(PrdSelectorPanel, {
      mode: 'workspace',
      isLoading: false,
      recentPrds,
      accessiblePages,
      spaces: [{ id: '11', key: 'OPS', name: 'Operations' }],
      resolvedDirectPage,
      directLookupError: null,
      error: null,
      onSearch: () => {
        searchCalls += 1;
      },
      onSelectPage: () => {},
    }),
  );

  // Single shared toolbar toggle, Card View default
  assert.equal(cardHtml.split('role="toolbar"').length - 1, 1);
  assert.ok(cardHtml.includes('aria-pressed="true" aria-label="Card view"'));
  assert.ok(cardHtml.includes('aria-pressed="false" aria-label="List view"'));
  assert.ok(cardHtml.includes('class="ads-prd-grid"'));
  assert.equal(cardHtml.includes('<table'), false);
  assert.ok(cardHtml.includes('Showing 2 pages'));
  assert.ok(cardHtml.includes('Open workspace'));
  assert.ok(cardHtml.includes('Open PRD'));
  assert.ok(cardHtml.includes('Premnath K · Personal'));
  assert.ok(cardHtml.includes('Operations (OPS)'));
  assert.ok(cardHtml.includes('Direct Lookup PRD'));
  assert.equal(searchCalls, 0);

  const listHtml = renderToStaticMarkup(
    React.createElement(PrdSelectorPanel, {
      mode: 'workspace',
      defaultViewMode: 'list',
      isLoading: false,
      recentPrds,
      accessiblePages,
      spaces: [{ id: '11', key: 'OPS', name: 'Operations' }],
      resolvedDirectPage,
      directLookupError: null,
      error: null,
      onSearch: () => {
        searchCalls += 1;
      },
      onSelectPage: () => {},
    }),
  );

  // Single shared toolbar toggle, List View updates both sections + direct match
  assert.equal(listHtml.split('role="toolbar"').length - 1, 1);
  assert.ok(listHtml.includes('aria-pressed="false" aria-label="Card view"'));
  assert.ok(listHtml.includes('aria-pressed="true" aria-label="List view"'));
  assert.equal(listHtml.includes('class="ads-prd-grid"'), false);
  assert.equal(listHtml.split('<table').length - 1, 3);
  assert.ok(listHtml.includes('data-label="Space"'));
  assert.ok(listHtml.includes('data-label="Version"'));
  assert.ok(listHtml.includes('data-label="Details"'));
  assert.ok(listHtml.includes('data-label="Updated"'));
  assert.ok(listHtml.includes('12 reqs · 6 findings'));
  assert.equal(searchCalls, 0);
});
