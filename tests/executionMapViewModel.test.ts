import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_EXECUTION_MAP_FILTERS,
  DEFAULT_EXPANDED_GROUPS,
  getGroupNodeId,
  getMetricPreset,
  resolveVisibleGraph,
  searchGraphItems,
} from '../src/frontend/utils/executionMapViewModel';
import {
  STAGE_ORDER,
  computeExecutionMapLayout,
} from '../src/frontend/utils/executionMapLayout';
import type { PrdExecutionGraph } from '../src/shared/types';

function makeSampleGraph(): PrdExecutionGraph {
  return {
    schemaVersion: '1.0',
    pageId: '42',
    pageTitle: 'Sample PRD',
    pageVersion: 1,
    pageStatus: 'current',
    space: { id: 'S1', key: 'ENG', name: 'Engineering' },
    sourceRetrievedAt: '2026-12-20T10:00:00.000Z',
    extractionId: 'ext-1',
    intelligenceAnalysisId: 'int-1',
    hasAnalysis: true,
    hasIntelligence: true,
    hasAnyTeamSpec: true,
    hasJiraProject: true,
    hasDeliveryPlan: true,
    isPartial: false,
    refreshedAt: '2026-12-20T10:00:00.000Z',
    unavailableStages: [],
    stageHealth: {
      'source-prd': 'ready',
      requirements: 'ready',
      intelligence: 'ready',
      specifications: 'ready',
      publications: 'ready',
      jira: 'ready',
    },
    summary: {
      totalRequirements: 2,
      openFindings: 1,
      totalFindings: 1,
      approvedTeamSpecs: 1,
      totalTeamSpecsGenerated: 1,
      publishedPages: 1,
      totalSpecLenses: 3,
      jiraWorkItemsCreated: 2,
      jiraPlannedItemsNotCreated: 1,
      requirementsMappedToJira: 1,
      requirementsPartiallyMappedToJira: 0,
      requirementsNotMappedToJira: 1,
      requirementsNeedsReviewJira: 0,
      requirementsMissingSpecCoverage: 1,
      requirementsMissingQaCoverage: 0,
      staleSpecsCount: 0,
      unpublishedSpecsCount: 0,
      approvedSpecsWithoutJiraCount: 0,
      unmappedJiraIssuesCount: 0,
      hasSourceChanges: false,
    },
    sourceImpact: {
      hasSourceChanges: false,
      currentPageVersion: 1,
      sourceChanges: [],
      affectedRequirementIds: [],
      pendingProposalsCount: 0,
    },
    groups: [
      {
        id: 'requirements',
        stage: 'requirements',
        title: 'Requirements',
        totalCount: 2,
        memberIds: ['req:REQ-1', 'req:REQ-2'],
        statusCounts: { current: 2 },
        warningCount: 1,
        stageHealth: 'ready',
      },
      {
        id: 'intelligence',
        stage: 'intelligence',
        title: 'Intelligence',
        totalCount: 1,
        memberIds: ['finding:F-1'],
        statusCounts: { open: 1 },
        warningCount: 1,
        stageHealth: 'ready',
      },
      {
        id: 'spec-engineering',
        stage: 'specifications',
        title: 'Engineering Lens',
        lens: 'engineering',
        totalCount: 1,
        memberIds: ['spec:engineering:ENG-1'],
        statusCounts: { approved: 1 },
        warningCount: 0,
        stageHealth: 'ready',
        reviewStatus: 'approved',
      },
      {
        id: 'spec-design',
        stage: 'specifications',
        title: 'Design Lens',
        lens: 'design',
        totalCount: 0,
        memberIds: [],
        statusCounts: {},
        warningCount: 0,
        stageHealth: 'empty',
      },
      {
        id: 'spec-qa',
        stage: 'specifications',
        title: 'QA Lens',
        lens: 'qa',
        totalCount: 0,
        memberIds: [],
        statusCounts: {},
        warningCount: 0,
        stageHealth: 'empty',
      },
      {
        id: 'publications',
        stage: 'publications',
        title: 'Publications',
        totalCount: 1,
        memberIds: ['pub:engineering'],
        statusCounts: { published: 1 },
        warningCount: 0,
        stageHealth: 'ready',
      },
      {
        id: 'jira',
        stage: 'jira',
        title: 'Jira Execution',
        totalCount: 3,
        memberIds: ['jira:P1:W1', 'jira:P1:W2', 'jira:P1:W3'],
        statusCounts: { current: 2, not_created: 1 },
        warningCount: 0,
        stageHealth: 'ready',
      },
    ],
    nodes: [
      {
        id: 'prd:42',
        nodeType: 'prd',
        stage: 'source-prd',
        code: 'v1',
        title: 'Sample PRD',
        status: 'current',
        statusLabel: 'Current',
        statusTone: 'success',
        isStale: false,
        needsReview: false,
        hasMissingCoverage: false,
        coverageWarnings: [],
        targetSection: 'current-prd',
        counts: { downstream: 2 },
      },
      {
        id: 'req:REQ-1',
        nodeType: 'requirement',
        stage: 'requirements',
        groupId: 'requirements',
        code: 'REQ-1',
        title: 'Login with SSO',
        status: 'current',
        statusLabel: 'Mapped',
        statusTone: 'success',
        isStale: false,
        needsReview: false,
        hasMissingCoverage: false,
        coverageWarnings: [],
        jiraCoverageState: 'mapped',
        targetSection: 'requirements',
        targetRefId: 'REQ-1',
        counts: { findings: 1, specs: 1, jiraItems: 1 },
      },
      {
        id: 'req:REQ-2',
        nodeType: 'requirement',
        stage: 'requirements',
        groupId: 'requirements',
        code: 'REQ-2',
        title: 'Export CSV audit report',
        status: 'current',
        statusLabel: 'Not mapped',
        statusTone: 'neutral',
        isStale: false,
        needsReview: false,
        hasMissingCoverage: true,
        coverageWarnings: ['No linked Engineering, Design, or QA specification items.'],
        jiraCoverageState: 'not_mapped',
        targetSection: 'requirements',
        targetRefId: 'REQ-2',
        counts: { findings: 0, specs: 0, jiraItems: 0 },
      },
      {
        id: 'finding:F-1',
        nodeType: 'finding',
        stage: 'intelligence',
        groupId: 'intelligence',
        code: 'F-1',
        title: 'SSO timeout unspecified',
        status: 'open',
        statusLabel: 'Open',
        statusTone: 'warning',
        severity: 'high',
        findingStatus: 'open',
        isStale: false,
        needsReview: true,
        hasMissingCoverage: false,
        coverageWarnings: [],
        targetSection: 'intelligence',
        targetRefId: 'F-1',
        counts: {},
      },
      {
        id: 'spec:engineering:ENG-1',
        nodeType: 'spec_item',
        stage: 'specifications',
        groupId: 'spec-engineering',
        lens: 'engineering',
        code: 'ENG-1',
        title: 'SAML SSO handler',
        status: 'approved',
        statusLabel: 'Approved',
        statusTone: 'success',
        reviewStatus: 'approved',
        evidenceClassification: 'confirmed_requirement',
        isStale: false,
        needsReview: false,
        hasMissingCoverage: false,
        coverageWarnings: [],
        targetSection: 'team-lenses',
        targetRefId: 'ENG-1',
        counts: {},
      },
      {
        id: 'pub:engineering',
        nodeType: 'publication',
        stage: 'publications',
        groupId: 'publications',
        lens: 'engineering',
        code: 'Eng v1',
        title: '[PRD Lenses] Engineering Specification — Sample PRD',
        status: 'published',
        statusLabel: 'Published',
        statusTone: 'success',
        publicationStatus: 'published',
        isStale: false,
        needsReview: false,
        hasMissingCoverage: false,
        coverageWarnings: [],
        targetSection: 'publications',
        counts: {},
      },
      {
        id: 'jira:P1:W1',
        nodeType: 'jira_item',
        stage: 'jira',
        groupId: 'jira',
        lens: 'engineering',
        code: 'ENG-101',
        jiraIssueKey: 'ENG-101',
        title: 'SSO Epic',
        status: 'current',
        statusLabel: 'In Progress',
        statusTone: 'info',
        isPlannedOnly: false,
        isStale: false,
        needsReview: false,
        hasMissingCoverage: false,
        coverageWarnings: [],
        targetSection: 'jira',
        counts: {},
      },
      {
        id: 'jira:P1:W2',
        nodeType: 'jira_item',
        stage: 'jira',
        groupId: 'jira',
        lens: 'engineering',
        code: 'ENG-102',
        jiraIssueKey: 'ENG-102',
        title: 'Implement SAML callback',
        status: 'current',
        statusLabel: 'To Do',
        statusTone: 'neutral',
        isPlannedOnly: false,
        isStale: false,
        needsReview: false,
        hasMissingCoverage: false,
        coverageWarnings: [],
        targetSection: 'jira',
        counts: {},
      },
      {
        id: 'jira:P1:W3',
        nodeType: 'jira_item',
        stage: 'jira',
        groupId: 'jira',
        lens: 'engineering',
        code: 'W3',
        title: 'Future optional SSO audit log',
        status: 'not_created',
        statusLabel: 'Planned',
        statusTone: 'neutral',
        isPlannedOnly: true,
        isStale: false,
        needsReview: false,
        hasMissingCoverage: false,
        coverageWarnings: [],
        targetSection: 'jira',
        counts: {},
      },
    ],
    edges: [
      { id: 'e1', source: 'prd:42', target: 'req:REQ-1', relation: 'extracted_from', confidence: 'confirmed', isWarning: false, targetGroupId: 'requirements' },
      { id: 'e2', source: 'prd:42', target: 'req:REQ-2', relation: 'extracted_from', confidence: 'confirmed', isWarning: false, targetGroupId: 'requirements' },
      { id: 'e3', source: 'req:REQ-1', target: 'finding:F-1', relation: 'identified_by', confidence: 'confirmed', isWarning: true, sourceGroupId: 'requirements', targetGroupId: 'intelligence' },
      { id: 'e4', source: 'req:REQ-1', target: 'spec:engineering:ENG-1', relation: 'specified_by', confidence: 'confirmed', isWarning: false, sourceGroupId: 'requirements', targetGroupId: 'spec-engineering' },
      { id: 'e5', source: 'group:spec-engineering', target: 'pub:engineering', relation: 'published_as', confidence: 'confirmed', isWarning: false, sourceGroupId: 'spec-engineering', targetGroupId: 'publications' },
      { id: 'e6', source: 'spec:engineering:ENG-1', target: 'jira:P1:W2', relation: 'implemented_by', confidence: 'confirmed', isWarning: false, sourceGroupId: 'spec-engineering', targetGroupId: 'jira' },
      { id: 'e7', source: 'jira:P1:W1', target: 'jira:P1:W2', relation: 'parent_of', confidence: 'confirmed', isWarning: false, sourceGroupId: 'jira', targetGroupId: 'jira' },
      { id: 'e8', source: 'req:REQ-2', target: 'jira:P1:W3', relation: 'implemented_by', confidence: 'suggested', isWarning: false, sourceGroupId: 'requirements', targetGroupId: 'jira' },
    ],
    unrepresentableRelationships: [],
  };
}

test('collapsed overview aggregates edges cleanly and hides planned Jira items by default', () => {
  const graph = makeSampleGraph();
  const visible = resolveVisibleGraph(
    graph,
    DEFAULT_EXPANDED_GROUPS,
    DEFAULT_EXECUTION_MAP_FILTERS,
    null,
  );

  // PRD + 7 groups
  assert.equal(visible.nodes.length, 8);
  assert.equal(visible.hiddenPlannedJiraCount, 1);

  const prdToReq = visible.edges.find(
    (e) => e.source === 'prd:42' && e.target === getGroupNodeId('requirements'),
  );
  assert.ok(prdToReq);
  assert.equal(prdToReq.isAggregated, true);
  assert.equal(prdToReq.aggregatedCount, 2);

  // Planned item W3 edge is excluded when includePlannedJiraItems is false
  const reqToJira = visible.edges.find(
    (e) =>
      e.source === getGroupNodeId('requirements') &&
      e.target === getGroupNodeId('jira'),
  );
  assert.equal(reqToJira, undefined);
});

test('selecting a requirement highlights full upstream/downstream path and maps collapsed neighbors', () => {
  const graph = makeSampleGraph();
  const visible = resolveVisibleGraph(
    graph,
    { requirements: true },
    DEFAULT_EXECUTION_MAP_FILTERS,
    'req:REQ-1',
  );

  assert.equal(visible.highlight.selectedId, 'req:REQ-1');
  assert.equal(visible.highlight.upstreamPathIds.has('prd:42'), true);
  assert.equal(visible.highlight.downstreamPathIds.has('finding:F-1'), true);
  assert.equal(visible.highlight.downstreamPathIds.has('spec:engineering:ENG-1'), true);
  assert.equal(visible.highlight.downstreamPathIds.has('jira:P1:W2'), true);
  assert.equal(visible.highlight.hiddenLinkedCountByGroup['intelligence'], 1);
  assert.equal(visible.highlight.hiddenLinkedCountByGroup['spec-engineering'], 1);
  assert.equal(visible.highlight.hiddenLinkedCountByGroup['jira'], 1);

  const req2 = visible.nodes.find((n) => n.id === 'req:REQ-2');
  assert.equal(req2?.isDimmed, true);
});

test('search ranks exact code/key matches first and filters remain non-destructive', () => {
  const graph = makeSampleGraph();
  const results = searchGraphItems(graph, 'REQ-1');
  assert.equal(results[0]?.nodeId, 'req:REQ-1');

  const jiraResults = searchGraphItems(graph, 'ENG-102');
  assert.equal(jiraResults[0]?.nodeId, 'jira:P1:W2');

  const beforeCount = graph.nodes.length;
  const filtered = resolveVisibleGraph(
    graph,
    { requirements: true },
    {
      ...DEFAULT_EXECUTION_MAP_FILTERS,
      ...getMetricPreset('mapped_requirements'),
    },
    null,
  );
  assert.equal(graph.nodes.length, beforeCount);
  assert.equal(filtered.totalMatchingItems, 1);
  assert.equal(filtered.matchedItemIds.has('req:REQ-1'), true);
});

test('deterministic 6-stage layout produces zero overlaps and indents Jira hierarchy', () => {
  const graph = makeSampleGraph();
  const visible = resolveVisibleGraph(
    graph,
    {
      requirements: true,
      intelligence: true,
      'spec-engineering': true,
      publications: true,
      jira: true,
    },
    { ...DEFAULT_EXECUTION_MAP_FILTERS, includePlannedJiraItems: true },
    null,
  );

  const layoutA = computeExecutionMapLayout(visible, graph);
  const layoutB = computeExecutionMapLayout(visible, graph);
  assert.deepEqual(layoutA, layoutB);

  // Stage headers stay monotonically left-to-right
  for (let i = 1; i < STAGE_ORDER.length; i++) {
    assert.ok(layoutA.stageHeaderPositions[i]!.x > layoutA.stageHeaderPositions[i - 1]!.x);
  }

  // Jira child Story indented right of Epic
  const epicPos = layoutA.positions['jira:P1:W1']!;
  const storyPos = layoutA.positions['jira:P1:W2']!;
  assert.ok(storyPos.x > epicPos.x);
  assert.ok(storyPos.y > epicPos.y);

  // Zero bounding-box overlap among positioned nodes
  const entries = Object.entries(layoutA.positions);
  for (let i = 0; i < entries.length; i++) {
    const [idA, a] = entries[i]!;
    for (let j = i + 1; j < entries.length; j++) {
      const [idB, b] = entries[j]!;
      const overlapX = a.x < b.x + b.width && a.x + a.width > b.x;
      const overlapY = a.y < b.y + b.height && a.y + a.height > b.y;
      assert.equal(
        overlapX && overlapY,
        false,
        `Nodes ${idA} and ${idB} overlap!`,
      );
    }
  }
});
