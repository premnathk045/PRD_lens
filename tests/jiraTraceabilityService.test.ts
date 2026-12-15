import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Route } from '@forge/api';
import { deriveExtractionId } from '../src/backend/ai/services/RequirementsIntelligenceService';
import type { KvsClient } from '../src/backend/repositories/analysisRepository';
import { createAnalysisRepository } from '../src/backend/repositories/analysisRepository';
import { createDeliveryPlanRepository } from '../src/backend/repositories/DeliveryPlanRepository';
import { createJiraIssueMappingRepository } from '../src/backend/repositories/JiraIssueMappingRepository';
import { createJiraProjectRepository } from '../src/backend/repositories/JiraProjectRepository';
import { createRequirementsIntelligenceRepository } from '../src/backend/repositories/RequirementsIntelligenceRepository';
import {
  createJiraService,
  type JiraApiClient,
  type JiraRequestResult,
} from '../src/backend/services/jiraService';
import { createTraceabilityService } from '../src/backend/services/TraceabilityService';
import type {
  ConfluencePageData,
  DeliveryPlanDocument,
  StoredJiraIssueMappingRecord,
  StoredJiraProjectAssociation,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../src/backend/types/index';
import { JiraTraceabilityPanel } from '../src/frontend/components/JiraTraceabilityPanel';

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

function jsonResp(status: number, body: unknown): JiraRequestResult {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: 'OK',
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function routePath(r: Route): string {
  return (r as unknown as { value?: string }).value ?? String(r);
}

test('TraceabilityService computes many-to-many coverage states, enforces workspace isolation, and refreshes live Jira statuses', async () => {
  const kvs = createInMemoryKvs();
  const extRepo = createAnalysisRepository(kvs);
  const intelRepo = createRequirementsIntelligenceRepository(kvs);
  const projectRepo = createJiraProjectRepository(kvs);
  const planRepo = createDeliveryPlanRepository(kvs);
  const mappingRepo = createJiraIssueMappingRepository(kvs);

  const page: ConfluencePageData = {
    id: '901',
    title: 'Search PRD',
    status: 'current',
    contentType: 'page',
    space: { id: '1', key: 'SRC', name: 'Search' },
    version: { number: 1 },
    body: {
      representation: 'storage',
      rawValue: '<p>Search</p>',
      isEmpty: false,
      blocks: [{ type: 'paragraph', text: 'Search' }],
      plainText: 'Search',
    },
    retrievedAt: '2026-12-15T00:00:00.000Z',
  };

  const extraction: StoredPrdAnalysis = {
    pageId: '901',
    pageTitle: 'Search PRD',
    spaceId: '1',
    pageVersion: 1,
    schemaVersion: '1.0',
    extraction: {
      schemaVersion: '1.0',
      source: { pageId: '901', pageTitle: 'Search PRD', spaceId: '1', pageVersion: 1 },
      executiveSummary: 'Search',
      problemStatement: 'Slow search',
      objectives: ['Fast search'],
      personas: ['User'],
      requirements: [
        {
          id: 'REQ-F-001',
          type: 'functional',
          title: 'Keyword search',
          description: 'Search by keyword',
          sourceEvidence: { quote: 'Search' },
          evidenceClassification: 'explicit',
          priority: 'high',
          confidence: 'high',
        },
        {
          id: 'REQ-F-002',
          type: 'functional',
          title: 'Filter results',
          description: 'Filter by date',
          sourceEvidence: { quote: 'Search' },
          evidenceClassification: 'explicit',
          priority: 'medium',
          confidence: 'high',
        },
        {
          id: 'REQ-NF-001',
          type: 'non_functional',
          title: 'Audit log',
          description: 'Log queries',
          sourceEvidence: { quote: 'Search' },
          evidenceClassification: 'inferred',
          priority: 'low',
          confidence: 'medium',
        },
      ],
      constraints: [],
      assumptions: [],
      successMetrics: [],
      acceptanceCriteria: [],
      integrations: [],
      outOfScope: [],
    },
    provider: 'mock',
    model: 'mock',
    analyzedAt: '2026-12-15T00:00:00.000Z',
    isMock: true,
  };
  const extractionId = deriveExtractionId(extraction);
  const intelligence: StoredRequirementsIntelligence = {
    schemaVersion: '1.0',
    analysisId: 'INT-901',
    pageTitle: 'Search PRD',
    spaceId: '1',
    isMock: true,
    source: { pageId: '901', pageVersion: 1, extractionId },
    analysisSummary: {
      overview: 'Ok',
      totalFindings: 0,
      criticalFindings: 0,
      highFindings: 0,
      mediumFindings: 0,
      lowFindings: 0,
    },
    findings: [],
    categorySummary: {
      missing_requirements: 0,
      ambiguities: 0,
      conflicts: 0,
      incomplete_acceptance_criteria: 0,
      unanswered_questions: 0,
      risks: 0,
    },
    generatedAt: '2026-12-15T00:00:00.000Z',
    provider: 'mock',
    model: 'mock',
  };

  const association: StoredJiraProjectAssociation = {
    schemaVersion: '1.0',
    pageId: '901',
    pageTitle: 'Search PRD',
    spaceId: '1',
    siteUrl: 'https://acme.atlassian.net',
    projectId: '10',
    projectKey: 'SRC',
    projectName: 'Search',
    projectTypeKey: 'software',
    issueTypeMappings: {
      epic: { kind: 'epic', issueTypeId: '1', issueTypeName: 'Epic', subtask: false, supported: true, suggestionSource: 'exact_default' },
      story: { kind: 'story', issueTypeId: '2', issueTypeName: 'Story', subtask: false, supported: true, suggestionSource: 'exact_default' },
      task: { kind: 'task', issueTypeId: '3', issueTypeName: 'Task', subtask: false, supported: true, suggestionSource: 'exact_default' },
      subtask: { kind: 'subtask', issueTypeId: '4', issueTypeName: 'Sub-task', subtask: true, supported: true, suggestionSource: 'exact_default' },
    },
    availableIssueTypes: [],
    permissionsSnapshot: { browseProjects: true, createIssues: true, editIssues: true, linkIssues: true, checkedAt: '2026-12-15T00:00:00.000Z' },
    warnings: [],
    createdAt: '2026-12-15T00:00:00.000Z',
    updatedAt: '2026-12-15T00:00:00.000Z',
    lastVerifiedAt: '2026-12-15T00:00:00.000Z',
  };

  const plan: DeliveryPlanDocument = {
    schemaVersion: '1.0',
    deliveryPlanId: 'JDP-901-v1',
    version: 1,
    pageId: '901',
    pageTitle: 'Search PRD',
    spaceId: '1',
    pageVersion: 1,
    extractionId,
    intelligenceAnalysisId: 'INT-901',
    projectAssociation: { projectId: '10', projectKey: 'SRC', projectName: 'Search', siteUrl: 'https://acme.atlassian.net' },
    sourceSpecs: {
      engineering: { lens: 'engineering', included: true, isStale: false, reviewStatus: 'approved' },
      design: { lens: 'design', included: true, isStale: false, reviewStatus: 'approved' },
      qa: { lens: 'qa', included: true, isStale: false, reviewStatus: 'approved' },
    },
    includedLenses: ['engineering', 'design', 'qa'],
    relevantFindingIds: [],
    approvedClarificationIds: [],
    executiveSummary: 'Search plan',
    deduplicationNotes: [],
    unresolvedQuestions: [],
    workItems: [
      {
        workItemId: 'DWI-001',
        summary: 'Search API + Filters',
        description: 'Handles REQ-F-001 and REQ-F-002',
        workItemKind: 'story',
        proposedIssueTypeId: '2',
        proposedIssueTypeName: 'Story',
        responsibleTeam: 'engineering',
        priority: 'high',
        parentWorkItemId: null,
        dependencyWorkItemIds: [],
        acceptanceCriteria: [],
        sourceRequirementIds: ['REQ-F-001', 'REQ-F-002'],
        sourceFindingIds: [],
        sourceSpecRefs: [{ lens: 'engineering', specificationId: 'ENG-1', itemIds: ['ENG-FR-001'], sectionKeys: ['functionalRequirements'] }],
        evidenceClassification: 'confirmed_requirement',
        aiRationale: 'Core search',
        reviewStatus: 'approved',
        jiraCreationStatus: 'created',
        jiraIssueId: '501',
        jiraIssueKey: 'SRC-1',
        jiraIssueUrl: 'https://acme.atlassian.net/browse/SRC-1',
        jiraCreatedAt: '2026-12-15T00:00:00.000Z',
        validationErrors: [],
      },
      {
        workItemId: 'DWI-002',
        summary: 'QA Search Filters',
        description: 'Test filter edge cases',
        workItemKind: 'task',
        proposedIssueTypeId: '3',
        proposedIssueTypeName: 'Task',
        responsibleTeam: 'qa',
        priority: 'medium',
        parentWorkItemId: null,
        dependencyWorkItemIds: [],
        acceptanceCriteria: [],
        sourceRequirementIds: ['REQ-F-002'],
        sourceFindingIds: [],
        sourceSpecRefs: [],
        evidenceClassification: 'derived_requirement',
        aiRationale: 'QA testing',
        reviewStatus: 'draft',
        jiraCreationStatus: 'not_created',
        validationErrors: [],
      },
    ],
    requirementCoverage: [],
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-15T00:00:00.000Z',
    lastUpdatedAt: '2026-12-15T00:00:00.000Z',
    planStatus: 'partially_created',
    validationSummary: { totalItems: 2, draftCount: 1, approvedCount: 1, excludedCount: 0, createdCount: 1, failedCount: 0, invalidCount: 0, duplicatesMergedCount: 0, removedUnknownRequirementIdsCount: 0 },
  };

  const mapping: StoredJiraIssueMappingRecord = {
    workItemId: 'DWI-001',
    deliveryPlanId: 'JDP-901-v1',
    pageId: '901',
    jiraIssueId: '501',
    jiraIssueKey: 'SRC-1',
    jiraProjectId: '10',
    jiraProjectKey: 'SRC',
    jiraIssueUrl: 'https://acme.atlassian.net/browse/SRC-1',
    summary: 'Search API + Filters',
    issueTypeName: 'Story',
    responsibleTeam: 'engineering',
    priority: 'high',
    sourceRequirementIds: ['REQ-F-001', 'REQ-F-002'],
    sourceSpecRefs: [{ lens: 'engineering', specificationId: 'ENG-1', itemIds: ['ENG-FR-001'], sectionKeys: ['functionalRequirements'] }],
    createdAt: '2026-12-15T00:00:00.000Z',
    mappingStatus: 'created',
  };

  await extRepo.save(extraction);
  await intelRepo.save(intelligence);
  await projectRepo.save(association);
  await planRepo.save(plan);
  await mappingRepo.upsertMany('901', [mapping]);

  const apiClient: JiraApiClient = {
    async requestAsUser(path: Route) {
      const url = routePath(path);
      if (url === '/rest/api/3/search/jql') {
        return jsonResp(200, {
          issues: [
            {
              id: '501',
              key: 'SRC-1',
              fields: {
                summary: 'Search API + Filters',
                status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
                assignee: { displayName: 'Ada Lovelace' },
                priority: { name: 'High' },
                updated: '2026-12-15T01:00:00.000Z',
              },
            },
          ],
        });
      }
      return jsonResp(404, {});
    },
  };

  const traceService = createTraceabilityService({
    jira: createJiraService(apiClient),
    extractionRepository: extRepo,
    intelligenceRepository: intelRepo,
    projectRepository: projectRepo,
    planRepository: planRepo,
    mappingRepository: mappingRepo,
  });

  const initial = await traceService.getTraceability(page, null);
  assert.equal(initial.ok, true);
  if (initial.ok) {
    assert.equal(initial.traceability.summary.mappedCount, 1); // REQ-F-001 fully mapped via DWI-001
    assert.equal(initial.traceability.summary.partiallyMappedCount, 1); // REQ-F-002 has DWI-001 created + DWI-002 draft
    assert.equal(initial.traceability.summary.notMappedCount, 1); // REQ-NF-001 unmapped
  }

  const refreshed = await traceService.refreshIssueStatuses(page, null);
  assert.equal(refreshed.ok, true);
  if (refreshed.ok) {
    assert.equal(refreshed.refreshedCount, 1);
    assert.equal(refreshed.traceability.jiraIssues[0]?.jiraStatus, 'In Progress');
    assert.equal(refreshed.traceability.jiraIssues[0]?.jiraAssignee, 'Ada Lovelace');

    const html = renderToStaticMarkup(
      React.createElement(JiraTraceabilityPanel, {
        traceability: refreshed.traceability,
        isLoading: false,
        isRefreshingStatuses: false,
        statusRefreshWarnings: [],
        onRefreshStatuses: () => {},
      }),
    );
    assert.ok(html.includes('SRC-1'));
    assert.ok(html.includes('In Progress'));
    assert.ok(html.includes('Ada Lovelace'));
  }

  // Workspace isolation check: page 902 sees 0 records
  const otherPage: ConfluencePageData = { ...page, id: '902', title: 'Other PRD' };
  const otherRes = await traceService.getTraceability(otherPage, null);
  assert.equal(otherRes.ok, true);
  if (otherRes.ok) {
    assert.equal(otherRes.traceability.summary.createdIssuesCount, 0);
    assert.equal(otherRes.traceability.summary.totalRequirements, 0);
  }
});
