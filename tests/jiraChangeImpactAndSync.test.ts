import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Route } from '@forge/api';
import { MockAIProvider } from '../src/backend/ai/providers/MockAIProvider';
import { createEngineeringSpecificationService } from '../src/backend/ai/services/EngineeringSpecificationService';
import { deriveExtractionId } from '../src/backend/ai/services/RequirementsIntelligenceService';
import type { KvsClient } from '../src/backend/repositories/analysisRepository';
import { createAnalysisRepository } from '../src/backend/repositories/analysisRepository';
import { createDeliveryPlanRepository } from '../src/backend/repositories/DeliveryPlanRepository';
import { createEngineeringSpecificationRepository } from '../src/backend/repositories/EngineeringSpecificationRepository';
import { createJiraIssueMappingRepository } from '../src/backend/repositories/JiraIssueMappingRepository';
import { createJiraProjectRepository } from '../src/backend/repositories/JiraProjectRepository';
import { createJiraSyncRepository } from '../src/backend/repositories/JiraSyncRepository';
import { createRequirementsIntelligenceRepository } from '../src/backend/repositories/RequirementsIntelligenceRepository';
import {
  resolveApplyApprovedJiraUpdates,
  resolveDecideJiraImpactProposal,
} from '../src/backend/resolvers/jiraResolvers';
import { createChangeImpactService } from '../src/backend/services/ChangeImpactService';
import type { ConfluenceService } from '../src/backend/services/confluenceService';
import {
  createJiraService,
  type JiraApiClient,
  type JiraRequestResult,
} from '../src/backend/services/jiraService';
import { createJiraSyncService } from '../src/backend/services/JiraSyncService';
import type {
  ConfluencePageData,
  DeliveryPlanDocument,
  StoredJiraIssueMappingRecord,
  StoredJiraProjectAssociation,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../src/backend/types/index';
import { JiraChangeImpactPanel } from '../src/frontend/components/JiraChangeImpactPanel';
import { JiraDeliverySection } from '../src/frontend/components/JiraDeliverySection';
import { LauncherCard } from '../src/frontend/components/LauncherCard';
import { WorkspaceOverviewSection } from '../src/frontend/components/WorkspaceOverviewSection';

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

test('Stage 6 ChangeImpactService and JiraSyncService detect PRD drift, enforce manual review, guard concurrent Jira edits, and record sync history', async () => {
  const kvs = createInMemoryKvs();
  const extRepo = createAnalysisRepository(kvs);
  const intelRepo = createRequirementsIntelligenceRepository(kvs);
  const engRepo = createEngineeringSpecificationRepository(kvs);
  const projectRepo = createJiraProjectRepository(kvs);
  const planRepo = createDeliveryPlanRepository(kvs);
  const mappingRepo = createJiraIssueMappingRepository(kvs);
  const syncRepo = createJiraSyncRepository(kvs);
  const mockAi = new MockAIProvider();

  const pageV2: ConfluencePageData = {
    id: '950',
    title: 'Checkout PRD',
    status: 'current',
    contentType: 'page',
    space: { id: '1', key: 'CHK', name: 'Checkout' },
    version: { number: 2 },
    body: {
      representation: 'storage',
      rawValue: '<p>Updated checkout with Apple Pay support</p>',
      isEmpty: false,
      blocks: [
        { type: 'paragraph', text: 'Updated checkout with Apple Pay support' },
      ],
      plainText: 'Updated checkout with Apple Pay support',
    },
    retrievedAt: '2026-12-15T10:00:00.000Z',
  };

  const extractionV2: StoredPrdAnalysis = {
    schemaVersion: '1.0',
    pageId: '950',
    pageTitle: 'Checkout PRD',
    spaceId: '1',
    pageVersion: 2,
    extraction: {
      schemaVersion: '1.0',
      source: {
        pageId: '950',
        pageTitle: 'Checkout PRD',
        spaceId: '1',
        pageVersion: 2,
      },
      executiveSummary: 'Checkout with Apple Pay',
      problemStatement: 'Users drop off on mobile card entry',
      objectives: ['Increase mobile conversion'],
      personas: ['Shopper'],
      requirements: [
        {
          id: 'REQ-F-001',
          type: 'functional',
          title: 'Support Apple Pay express checkout',
          description: 'Shoppers must be able to pay with Apple Pay and cards.',
          sourceEvidence: { quote: 'Apple Pay and card checkout' },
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
    provider: 'mock',
    model: 'mock',
    analyzedAt: '2026-12-15T10:01:00.000Z',
    isMock: true,
  };
  await extRepo.save(extractionV2);
  const extractionIdV2 = deriveExtractionId(extractionV2);

  const intelligenceV2: StoredRequirementsIntelligence = {
    schemaVersion: '1.0',
    analysisId: 'INT-950-v2',
    pageTitle: 'Checkout PRD',
    spaceId: '1',
    source: {
      pageId: '950',
      pageVersion: 2,
      extractionId: extractionIdV2,
    },
    generatedAt: '2026-12-15T10:02:00.000Z',
    provider: 'mock',
    model: 'mock',
    isMock: true,
    findings: [],
    analysisSummary: {
      overview: 'Ok',
      totalFindings: 0,
      criticalFindings: 0,
      highFindings: 0,
      mediumFindings: 0,
      lowFindings: 0,
    },
    categorySummary: {
      missing_requirements: 0,
      ambiguities: 0,
      conflicts: 0,
      incomplete_acceptance_criteria: 0,
      unanswered_questions: 0,
      risks: 0,
    },
  };
  await intelRepo.save(intelligenceV2);

  const engService = createEngineeringSpecificationService({
    provider: mockAi,
  });
  const engResult = await engService.generateSpecification({
    savedExtraction: extractionV2,
    savedIntelligence: intelligenceV2,
    page: pageV2,
    acknowledgeUnresolvedRisks: true,
  });
  await engRepo.save({
    specificationId: engResult.specificationId,
    pageId: pageV2.id,
    pageTitle: pageV2.title,
    spaceId: pageV2.space.id,
    pageVersion: pageV2.version.number,
    extractionId: engResult.extractionId,
    intelligenceAnalysisId: engResult.intelligenceAnalysisId,
    schemaVersion: '1.0',
    originalSpecification: engResult.document,
    editedSpecification: structuredClone(engResult.document),
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: {
      status: 'approved',
      lastModifiedAt: '2026-12-15T10:03:00.000Z',
      approvedAt: '2026-12-15T10:03:00.000Z',
    },
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-15T10:03:00.000Z',
    lastUpdatedAt: '2026-12-15T10:03:00.000Z',
    acknowledgedUnresolvedRisks: true,
  });

  const association: StoredJiraProjectAssociation = {
    schemaVersion: '1.0',
    pageId: '950',
    pageTitle: 'Checkout PRD',
    spaceId: '1',
    siteUrl: 'https://test.atlassian.net',
    projectId: '10000',
    projectKey: 'CHK',
    projectName: 'Checkout',
    projectTypeKey: 'software',
    issueTypeMappings: {
      epic: {
        kind: 'epic',
        issueTypeId: '10001',
        issueTypeName: 'Epic',
        hierarchyLevel: 1,
        subtask: false,
        supported: true,
        suggestionSource: 'exact_default',
      },
      story: {
        kind: 'story',
        issueTypeId: '10002',
        issueTypeName: 'Story',
        hierarchyLevel: 0,
        subtask: false,
        supported: true,
        suggestionSource: 'exact_default',
      },
      task: {
        kind: 'task',
        issueTypeId: '10003',
        issueTypeName: 'Task',
        hierarchyLevel: 0,
        subtask: false,
        supported: true,
        suggestionSource: 'exact_default',
      },
      subtask: {
        kind: 'subtask',
        issueTypeId: '10004',
        issueTypeName: 'Sub-task',
        hierarchyLevel: -1,
        subtask: true,
        supported: true,
        suggestionSource: 'exact_default',
      },
    },
    availableIssueTypes: [
      { id: '10001', name: 'Epic', hierarchyLevel: 1, subtask: false },
      { id: '10002', name: 'Story', hierarchyLevel: 0, subtask: false },
    ],
    permissionsSnapshot: {
      browseProjects: true,
      createIssues: true,
      editIssues: true,
      linkIssues: true,
      checkedAt: '2026-12-15T08:00:00.000Z',
    },
    warnings: [],
    defaultLabels: ['prd-lenses'],
    createdAt: '2026-12-15T08:00:00.000Z',
    updatedAt: '2026-12-15T08:00:00.000Z',
    lastVerifiedAt: '2026-12-15T08:00:00.000Z',
  };
  await projectRepo.save(association);

  // Baseline DeliveryPlan came from PRD v1 + ENG-950-v1
  const baselinePlan: DeliveryPlanDocument = {
    schemaVersion: '1.0',
    deliveryPlanId: 'PLAN-950-v1',
    version: 1,
    pageId: '950',
    pageTitle: 'Checkout PRD',
    spaceId: '1',
    pageVersion: 1,
    extractionId: 'EXT-950-v1',
    intelligenceAnalysisId: 'INT-950-v1',
    projectAssociation: {
      projectId: '10000',
      projectKey: 'CHK',
      projectName: 'Checkout',
      siteUrl: 'https://test.atlassian.net',
    },
    sourceSpecs: {
      engineering: {
        lens: 'engineering',
        included: true,
        isStale: false,
        specificationId: 'ENG-950-v1',
        reviewStatus: 'approved',
      },
      design: {
        lens: 'design',
        included: false,
        isStale: false,
      },
      qa: {
        lens: 'qa',
        included: false,
        isStale: false,
      },
    },
    includedLenses: ['engineering'],
    relevantFindingIds: [],
    approvedClarificationIds: [],
    executiveSummary: 'Checkout plan',
    deduplicationNotes: [],
    unresolvedQuestions: [],
    workItems: [
      {
        workItemId: 'WI-001',
        summary: 'Implement card checkout endpoint',
        description: 'Handles card checkout requests.',
        workItemKind: 'story',
        proposedIssueTypeId: '10002',
        proposedIssueTypeName: 'Story',
        responsibleTeam: 'engineering',
        priority: 'high',
        parentWorkItemId: null,
        dependencyWorkItemIds: [],
        acceptanceCriteria: ['Supports Visa and Mastercard'],
        sourceRequirementIds: ['REQ-F-001'],
        sourceFindingIds: [],
        sourceSpecRefs: [
          {
            lens: 'engineering',
            specificationId: 'ENG-950-v1',
            itemIds: ['ENG-TASK-1'],
            sectionKeys: ['implementationTasks'],
          },
        ],
        evidenceClassification: 'confirmed_requirement',
        aiRationale: 'Derived from REQ-F-001.',
        reviewStatus: 'approved',
        jiraCreationStatus: 'created',
        jiraIssueId: '20001',
        jiraIssueKey: 'CHK-101',
        jiraIssueUrl: 'https://test.atlassian.net/browse/CHK-101',
        validationErrors: [],
      },
      {
        workItemId: 'WI-002',
        summary: 'Add checkout telemetry event',
        description: 'Tracks payment completion telemetry.',
        workItemKind: 'task',
        proposedIssueTypeId: '10003',
        proposedIssueTypeName: 'Task',
        responsibleTeam: 'engineering',
        priority: 'medium',
        parentWorkItemId: null,
        dependencyWorkItemIds: [],
        acceptanceCriteria: ['Logs payment_completed'],
        sourceRequirementIds: ['REQ-F-001'],
        sourceFindingIds: [],
        sourceSpecRefs: [],
        evidenceClassification: 'derived_requirement',
        aiRationale: 'Derived telemetry.',
        reviewStatus: 'approved',
        jiraCreationStatus: 'created',
        jiraIssueId: '20002',
        jiraIssueKey: 'CHK-102',
        jiraIssueUrl: 'https://test.atlassian.net/browse/CHK-102',
        validationErrors: [],
      },
    ],
    requirementCoverage: [],
    validationSummary: {
      totalItems: 2,
      draftCount: 0,
      approvedCount: 2,
      excludedCount: 0,
      createdCount: 2,
      failedCount: 0,
      invalidCount: 0,
      duplicatesMergedCount: 0,
      removedUnknownRequirementIdsCount: 0,
    },
    planStatus: 'created',
    generatedAt: '2026-12-15T08:05:00.000Z',
    lastUpdatedAt: '2026-12-15T08:10:00.000Z',
    provider: 'mock',
    model: 'mock',
    isMock: true,
  };
  await planRepo.save(baselinePlan);

  const mappings: StoredJiraIssueMappingRecord[] = [
    {
      workItemId: 'WI-001',
      deliveryPlanId: 'PLAN-950-v1',
      pageId: '950',
      jiraIssueId: '20001',
      jiraIssueKey: 'CHK-101',
      jiraProjectId: '10000',
      jiraProjectKey: 'CHK',
      jiraIssueUrl: 'https://test.atlassian.net/browse/CHK-101',
      summary: 'Implement card checkout endpoint',
      issueTypeName: 'Story',
      responsibleTeam: 'engineering',
      priority: 'high',
      sourceRequirementIds: ['REQ-F-001'],
      sourceSpecRefs: [],
      createdAt: '2026-12-15T08:10:00.000Z',
      mappingStatus: 'created',
    },
    {
      workItemId: 'WI-002',
      deliveryPlanId: 'PLAN-950-v1',
      pageId: '950',
      jiraIssueId: '20002',
      jiraIssueKey: 'CHK-102',
      jiraProjectId: '10000',
      jiraProjectKey: 'CHK',
      jiraIssueUrl: 'https://test.atlassian.net/browse/CHK-102',
      summary: 'Add checkout telemetry event',
      issueTypeName: 'Task',
      responsibleTeam: 'engineering',
      priority: 'medium',
      sourceRequirementIds: ['REQ-F-001'],
      sourceSpecRefs: [],
      createdAt: '2026-12-15T08:10:00.000Z',
      mappingStatus: 'created',
    },
  ];
  await mappingRepo.upsertMany('950', mappings);

  // Stateful mock Jira client to simulate active issue state, concurrent edit, and PUT update
  let chk101UpdatedAt = '2026-12-15T09:00:00.000Z';
  let chk101Summary = 'Implement card checkout endpoint';
  const putRequests: Array<{ key: string; body: unknown }> = [];

  const mockJiraApi: JiraApiClient = {
    async requestAsUser(route, init) {
      const p = routePath(route);
      const method = init?.method ?? 'GET';
      if (p === '/rest/api/3/serverInfo') {
        return jsonResp(200, { baseUrl: 'https://test.atlassian.net' });
      }
      if (p.startsWith('/rest/api/3/mypermissions')) {
        return jsonResp(200, {
          permissions: {
            BROWSE_PROJECTS: { havePermission: true },
            CREATE_ISSUES: { havePermission: true },
            EDIT_ISSUES: { havePermission: true },
            LINK_ISSUES: { havePermission: true },
          },
        });
      }
      if (p.includes('/rest/api/3/issue/CHK-101') && method === 'GET') {
        return jsonResp(200, {
          id: '20001',
          key: 'CHK-101',
          fields: {
            summary: chk101Summary,
            status: {
              name: 'In Progress',
              statusCategory: { key: 'indeterminate', name: 'In Progress' },
            },
            updated: chk101UpdatedAt,
            issuetype: { name: 'Story' },
          },
        });
      }
      if (p.includes('/rest/api/3/issue/CHK-102') && method === 'GET') {
        return jsonResp(200, {
          id: '20002',
          key: 'CHK-102',
          fields: {
            summary: 'Add checkout telemetry event',
            status: {
              name: 'To Do',
              statusCategory: { key: 'new', name: 'To Do' },
            },
            updated: '2026-12-15T09:00:00.000Z',
            issuetype: { name: 'Task' },
          },
        });
      }
      if (p === '/rest/api/3/issue/CHK-101' && method === 'PUT') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          fields?: { summary?: string };
        };
        putRequests.push({ key: 'CHK-101', body });
        if (body.fields?.summary) {
          chk101Summary = body.fields.summary;
        }
        return jsonResp(204, {});
      }
      return jsonResp(404, { errorMessages: [`Unhandled route ${method} ${p}`] });
    },
  };

  const jira = createJiraService(mockJiraApi);
  const impactService = createChangeImpactService({
    jira,
    aiProvider: mockAi,
    extractionRepository: extRepo,
    intelligenceRepository: intelRepo,
    engineeringSpecRepository: engRepo,
    projectRepository: projectRepo,
    planRepository: planRepo,
    mappingRepository: mappingRepo,
    syncRepository: syncRepo,
  });
  const syncService = createJiraSyncService({
    jira,
    projectRepository: projectRepo,
    planRepository: planRepo,
    mappingRepository: mappingRepo,
    syncRepository: syncRepo,
  });

  // 1. Check detected changes before analysis (no AI call yet)
  const initialGet = await impactService.getChangeImpact(pageV2, null);
  assert.equal(initialGet.ok, true);
  if (initialGet.ok) {
    assert.equal(initialGet.hasSourceChanges, true);
    assert.ok(initialGet.detectedChanges.some((c) => c.sourceType === 'prd'));
    assert.ok(
      initialGet.detectedChanges.some((c) => c.sourceType === 'engineering'),
    );
    assert.equal(initialGet.snapshot, null);
  }

  // 2. Run on-demand AI change impact analysis
  const analyzed = await impactService.analyzeChangeImpact(pageV2, null);
  assert.equal(analyzed.ok, true);
  if (!analyzed.ok) return;
  assert.equal(analyzed.snapshot.proposals.length, 2);
  const prop101 = analyzed.snapshot.proposals.find(
    (p) => p.jiraIssueKey === 'CHK-101',
  );
  const prop102 = analyzed.snapshot.proposals.find(
    (p) => p.jiraIssueKey === 'CHK-102',
  );
  assert.ok(prop101);
  assert.ok(prop102);
  assert.equal(prop101.isActiveOrTerminalState, true);
  assert.ok(prop101.activeStateWarning?.includes('In Progress'));
  assert.equal(prop102.isActiveOrTerminalState, false);
  assert.equal(putRequests.length, 0);

  // 3. Applying without approval must be rejected
  const blockedApply = await syncService.applyApprovedUpdates(pageV2, null, {
    snapshotId: analyzed.snapshot.snapshotId,
  });
  assert.equal(blockedApply.ok, false);
  assert.equal(putRequests.length, 0);

  // 4. Reject CHK-102 -> records rejected sync history without calling Jira PUT
  const rejectRes = await syncService.decideProposal(pageV2, null, {
    snapshotId: analyzed.snapshot.snapshotId,
    proposalId: prop102.proposalId,
    decision: 'rejected',
  });
  assert.equal(rejectRes.ok, true);
  if (rejectRes.ok) {
    assert.ok(
      rejectRes.syncHistory.some(
        (h) =>
          h.jiraIssueKey === 'CHK-102' &&
          h.userApprovalStatus === 'rejected' &&
          h.appliedResult === 'rejected',
      ),
    );
  }
  assert.equal(putRequests.length, 0);

  // 5. Approve CHK-101, then simulate concurrent Jira edit before applying -> conflict!
  const approveRes = await syncService.decideProposal(pageV2, null, {
    snapshotId: analyzed.snapshot.snapshotId,
    proposalId: prop101.proposalId,
    decision: 'approved',
  });
  assert.equal(approveRes.ok, true);

  chk101UpdatedAt = '2026-12-15T10:30:00.000Z';
  const conflictApply = await syncService.applyApprovedUpdates(pageV2, null, {
    snapshotId: analyzed.snapshot.snapshotId,
  });
  assert.equal(conflictApply.ok, true);
  if (!conflictApply.ok) return;
  assert.equal(conflictApply.appliedCount, 0);
  assert.equal(conflictApply.conflictCount, 1);
  assert.equal(putRequests.length, 0);

  // 6. Confirm overwrite -> succeeds via PUT /rest/api/3/issue/CHK-101 and updates sync history + mapping
  const forcedApply = await syncService.applyApprovedUpdates(pageV2, null, {
    snapshotId: analyzed.snapshot.snapshotId,
    proposalIds: [prop101.proposalId],
    forceOverwriteOnConflict: true,
  });
  assert.equal(forcedApply.ok, true);
  if (!forcedApply.ok) return;
  assert.equal(forcedApply.appliedCount, 1);
  assert.equal(forcedApply.conflictCount, 0);
  assert.equal(putRequests.length, 1);
  assert.equal(putRequests[0].key, 'CHK-101');
  assert.ok(
    forcedApply.syncHistory.some(
      (h) => h.jiraIssueKey === 'CHK-101' && h.appliedResult === 'applied',
    ),
  );
  const updatedMappings = await mappingRepo.listByPageId('950');
  const updated101 = updatedMappings.find((m) => m.jiraIssueKey === 'CHK-101');
  assert.equal(updated101?.summary, prop101.proposedSummary);
  assert.ok(updated101?.summary.includes('[PRD Update]'));
});

test('Stage 6 resolvers validate payloads and authorize PRD access before invoking sync service', async () => {
  const mockConfluence = {
    getCurrentPage: async () => ({
      page: { id: '950', title: 'Checkout PRD' } as ConfluencePageData,
      context: null,
    }),
    getPageById: async () => ({
      page: { id: '950', title: 'Checkout PRD' } as ConfluencePageData,
      context: null,
    }),
  } as unknown as ConfluenceService;

  const invalidDecide = await resolveDecideJiraImpactProposal(
    undefined,
    { snapshotId: '', proposalId: 'P1', decision: 'approved' },
    { confluence: mockConfluence },
  );
  assert.equal(invalidDecide.ok, false);
  if (!invalidDecide.ok) {
    assert.equal(invalidDecide.error.code, 'INVALID_INPUT');
  }

  const invalidApply = await resolveApplyApprovedJiraUpdates(
    undefined,
    { snapshotId: '  ' },
    { confluence: mockConfluence },
  );
  assert.equal(invalidApply.ok, false);
  if (!invalidApply.ok) {
    assert.equal(invalidApply.error.code, 'INVALID_INPUT');
  }
});

test('Phase 8 UI panels, Overview Step 7, Launcher Jira row, and theme/responsive CSS render cleanly', () => {
  const noopAsync = async () => false;

  const impactMarkup = renderToStaticMarkup(
    React.createElement(JiraChangeImpactPanel, {
      hasCreatedIssues: true,
      hasSourceChanges: true,
      detectedSourceChanges: [
        {
          sourceType: 'prd',
          description: 'Confluence PRD changed from v1 to v2',
          previousRef: 'v1',
          currentRef: 'v2',
        },
      ],
      impactSnapshot: {
        schemaVersion: '1.0',
        snapshotId: 'IMP-1',
        pageId: '950',
        pageTitle: 'Checkout PRD',
        deliveryPlanId: 'PLAN-950-v1',
        baselinePageVersion: 1,
        currentPageVersion: 2,
        hasSourceChanges: true,
        sourceChanges: [
          {
            sourceType: 'prd',
            description: 'Confluence PRD changed from v1 to v2',
          },
        ],
        affectedRequirementIds: ['REQ-F-001'],
        proposals: [
          {
            proposalId: 'PROP-1',
            jiraIssueId: '20001',
            jiraIssueKey: 'CHK-101',
            jiraIssueUrl: 'https://test.atlassian.net/browse/CHK-101',
            workItemId: 'WI-001',
            currentJiraSummary: 'Old checkout story',
            currentJiraStatus: 'In Progress',
            isActiveOrTerminalState: true,
            activeStateWarning: 'Issue is actively in progress.',
            linkedRequirementIds: ['REQ-F-001'],
            whatChanged: 'PRD updated to v2',
            whyAffected: 'REQ-F-001 added Apple Pay',
            proposedSummary: 'Old checkout story [Updated]',
            proposedDescription: 'Updated description for Apple Pay',
            proposedAcceptanceCriteria: ['Apple Pay succeeds on Safari'],
            aiRationale: 'Reflects updated payment acceptance criteria.',
            confidence: 'high',
            reviewStatus: 'pending_review',
            lastRetrievedAt: '2026-12-15T10:05:00.000Z',
          },
        ],
        analyzedAt: '2026-12-15T10:05:00.000Z',
      },
      syncHistory: [
        {
          syncRecordId: 'SYNC-1',
          proposalId: 'PROP-0',
          jiraIssueId: '20002',
          jiraIssueKey: 'CHK-102',
          sourceRequirementIds: ['REQ-F-001'],
          previousSnapshot: { summary: 'Prev summary', status: 'To Do' },
          proposedChanges: {
            summary: 'New summary',
            description: 'Desc',
            acceptanceCriteria: [],
          },
          userApprovalStatus: 'rejected',
          appliedResult: 'rejected',
          timestamp: '2026-12-15T10:06:00.000Z',
        },
      ],
      isLoading: false,
      isAnalyzing: false,
      isDecidingProposal: false,
      isApplyingSync: false,
      lastSyncResult: null,
      onAnalyzeChangeImpact: noopAsync,
      onDecideProposal: noopAsync,
      onApplyApprovedUpdates: noopAsync,
    }),
  );

  assert.ok(impactMarkup.includes('Source changes detected'));
  assert.ok(impactMarkup.includes('CHK-101'));
  assert.ok(impactMarkup.includes('Active or completed Jira issue'));
  assert.ok(impactMarkup.includes('Current Jira Content'));
  assert.ok(impactMarkup.includes('Proposed Update'));
  assert.ok(impactMarkup.includes('Synchronization History'));
  assert.ok(impactMarkup.includes('ads-ov-activity'));

  const overviewMarkup = renderToStaticMarkup(
    React.createElement(WorkspaceOverviewSection, {
      page: {
        id: '950',
        title: 'Checkout PRD',
        status: 'current',
        contentType: 'page',
        space: { id: '1', key: 'CHK', name: 'Checkout' },
        version: { number: 2 },
        body: {
          representation: 'storage',
          rawValue: '<p>Hi</p>',
          isEmpty: false,
          blocks: [{ type: 'paragraph', text: 'Hi' }],
          plainText: 'Hi',
        },
        retrievedAt: '2026-12-15T10:00:00.000Z',
      },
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
      jiraAssociation: {
        schemaVersion: '1.0',
        pageId: '950',
        pageTitle: 'Checkout PRD',
        spaceId: '1',
        siteUrl: 'https://test.atlassian.net',
        projectId: '10000',
        projectKey: 'CHK',
        projectName: 'Checkout',
        projectTypeKey: 'software',
        issueTypeMappings: {
          epic: {
            kind: 'epic',
            issueTypeId: '1',
            issueTypeName: 'Epic',
            hierarchyLevel: 1,
            subtask: false,
            supported: true,
            suggestionSource: 'exact_default',
          },
          story: {
            kind: 'story',
            issueTypeId: '2',
            issueTypeName: 'Story',
            hierarchyLevel: 0,
            subtask: false,
            supported: true,
            suggestionSource: 'exact_default',
          },
          task: {
            kind: 'task',
            issueTypeId: '3',
            issueTypeName: 'Task',
            hierarchyLevel: 0,
            subtask: false,
            supported: true,
            suggestionSource: 'exact_default',
          },
          subtask: {
            kind: 'subtask',
            issueTypeId: '4',
            issueTypeName: 'Sub-task',
            hierarchyLevel: -1,
            subtask: true,
            supported: true,
            suggestionSource: 'exact_default',
          },
        },
        availableIssueTypes: [],
        permissionsSnapshot: {
          browseProjects: true,
          createIssues: true,
          editIssues: true,
          linkIssues: true,
          checkedAt: '2026-12-15T08:00:00.000Z',
        },
        warnings: [],
        createdAt: '2026-12-15T08:00:00.000Z',
        updatedAt: '2026-12-15T08:00:00.000Z',
        lastVerifiedAt: '2026-12-15T08:00:00.000Z',
      },
      jiraHasSourceChanges: true,
      onNavigateSection: () => {},
    }),
  );
  assert.ok(overviewMarkup.includes('Jira Delivery'));
  assert.ok(overviewMarkup.includes('Open Jira'));

  const launcherMarkup = renderToStaticMarkup(
    React.createElement(LauncherCard, {
      isLoading: false,
      isRefreshing: false,
      isNavigating: false,
      error: null,
      navigationError: null,
      viewContext: null,
      summary: {
        page: {
          id: '950',
          title: 'Checkout PRD',
          status: 'current',
          space: { id: '1', key: 'CHK', name: 'Checkout' },
          version: { number: 2 },
          isEmpty: false,
          retrievedAt: '2026-12-15T10:00:00.000Z',
        },
        freshness: {
          extraction: 'up_to_date',
          intelligence: 'up_to_date',
          engineeringSpec: 'up_to_date',
          publication: 'not_published',
          hasStaleArtifacts: false,
        },
        extraction: {
          exists: true,
          status: 'completed',
          requirementCount: 4,
          pageVersion: 2,
        },
        intelligence: {
          exists: true,
          status: 'completed',
          totalFindings: 1,
          openFindings: 0,
          criticalHighOpenFindings: 0,
          pageVersion: 2,
        },
        engineeringSpec: {
          exists: true,
          status: 'approved',
          specificationId: 'ENG-1',
          pageVersion: 2,
        },
        publication: { eligible: true, status: 'not_published' },
        jira: {
          connected: true,
          projectKey: 'CHK',
          projectName: 'Checkout',
          totalWorkItems: 5,
          approvedWorkItems: 4,
          createdIssueCount: 3,
          hasSourceChanges: true,
        },
        recommendedNextAction: {
          label: 'Open Workspace',
          description: 'Review Jira delivery',
          targetSection: 'jira',
        },
        context: null,
      },
      onRefresh: () => {},
      onOpenWorkspace: () => {},
    }),
  );
  assert.ok(launcherMarkup.includes('Jira Delivery'));
  assert.ok(launcherMarkup.includes('Changes Detected'));

  // Regression check: JiraDeliverySection renders cleanly with Stage 6 props and Change Impact badge
  const jiraSectionMarkup = renderToStaticMarkup(
    React.createElement(JiraDeliverySection, {
      page: null,
      engineeringSpec: null,
      designSpec: null,
      qaSpec: null,
      readiness: 'connected',
      site: null,
      accessibleSites: [],
      association: null,
      permissions: null,
      warnings: [],
      checkedAt: null,
      projects: [],
      selectedProjectMetadata: null,
      isLoadingStatus: false,
      isDiscoveringProjects: false,
      isLoadingMetadata: false,
      isSavingProject: false,
      error: null,
      hasSourceChanges: true,
      onRefreshConnectionStatus: () => {},
      onSearchProjects: () => {},
      onInspectProject: () => {},
      onSaveProject: noopAsync,
      onDisconnectProject: noopAsync,
      onDismissError: () => {},
    }),
  );
  assert.ok(jiraSectionMarkup.includes('Change Impact &amp; Sync'));

  // Theme & Forge globalPage iframe regression check on app.css
  const css = fs.readFileSync(
    path.resolve(process.cwd(), 'src/frontend/styles/app.css'),
    'utf8',
  );
  assert.ok(css.includes('.ads-jira-diff-grid'));
  assert.ok(css.includes('var(--ds-surface-sunken)'));
  assert.ok(css.includes('height: auto;'));
  assert.ok(!css.includes('100vh;\n  overflow: hidden'));
});
