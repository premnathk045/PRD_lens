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

test('WelcomePage renders hero, 3 workflow steps, 3 benefits, getting started, and ADS-tokenized unDraw illustrations', () => {
  const html = renderToStaticMarkup(
    React.createElement(WelcomePage, {
      onOpenWorkspace: () => {},
      onOpenHelpCentre: () => {},
    }),
  );

  // Hero
  assert.ok(html.includes('PRD Lenses'));
  assert.ok(
    html.includes('Turn product requirements into execution-ready plans.'),
  );
  assert.ok(html.includes('Open your workspace'));
  assert.ok(html.includes('Learn how it works'));

  // How it works (3 steps)
  assert.ok(html.includes('Analyze your PRD'));
  assert.ok(html.includes('Find gaps and risks'));
  assert.ok(html.includes('Create execution-ready specifications'));

  // Why PRD Lenses? (3 benefits)
  assert.ok(html.includes('Better requirement clarity before development'));
  assert.ok(html.includes('Visibility into gaps, risks and dependencies'));
  assert.ok(
    html.includes(
      'Traceability between original requirements and generated specifications',
    ),
  );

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

test('PrdIllustration renders all 7 unDraw illustrations cleanly with ADS tokens and no duplicate IDs', () => {
  const names = [
    'hero-analysis',
    'analyze-prd',
    'find-gaps',
    'engineering-spec',
    'review-approval',
    'publish-confluence',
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
      onOpenSwitchModal: () => {},
    }),
  );
  assert.ok(shellHtml.includes('Primary navigation'));
  assert.ok(shellHtml.includes('Workspace'));
  assert.ok(shellHtml.includes('Welcome'));
  assert.ok(shellHtml.includes('Help Centre'));
  assert.ok(shellHtml.includes('aria-current="page"'));
});
