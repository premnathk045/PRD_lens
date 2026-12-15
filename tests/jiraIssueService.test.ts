import assert from 'node:assert/strict';
import test from 'node:test';
import type { Route } from '@forge/api';
import type { KvsClient } from '../src/backend/repositories/analysisRepository';
import { createDeliveryPlanRepository } from '../src/backend/repositories/DeliveryPlanRepository';
import { createJiraIssueMappingRepository } from '../src/backend/repositories/JiraIssueMappingRepository';
import { createJiraProjectRepository } from '../src/backend/repositories/JiraProjectRepository';
import { createJiraIssueService } from '../src/backend/services/JiraIssueService';
import {
  createJiraService,
  type JiraApiClient,
  type JiraRequestInit,
  type JiraRequestResult,
} from '../src/backend/services/jiraService';
import type {
  ConfluencePageData,
  DeliveryPlanDocument,
  StoredJiraProjectAssociation,
} from '../src/backend/types/index';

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
    statusText: status === 200 || status === 201 ? 'OK' : 'Error',
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function routePath(r: Route): string {
  return (r as unknown as { value?: string }).value ?? String(r);
}

function makePage(): ConfluencePageData {
  return {
    id: '888',
    title: 'Billing PRD',
    status: 'current',
    contentType: 'page',
    space: { id: '30', key: 'BIL', name: 'Billing' },
    version: { number: 1 },
    webUrl: 'https://acme.atlassian.net/wiki/spaces/BIL/pages/888',
    body: {
      representation: 'storage',
      rawValue: '<p>Billing</p>',
      isEmpty: false,
      blocks: [{ type: 'paragraph', text: 'Billing' }],
      plainText: 'Billing',
    },
    retrievedAt: '2026-12-15T00:00:00.000Z',
  };
}

function makeAssociation(): StoredJiraProjectAssociation {
  return {
    schemaVersion: '1.0',
    pageId: '888',
    pageTitle: 'Billing PRD',
    spaceId: '30',
    siteUrl: 'https://acme.atlassian.net',
    projectId: '10030',
    projectKey: 'BIL',
    projectName: 'Billing',
    projectTypeKey: 'software',
    issueTypeMappings: {
      epic: {
        kind: 'epic',
        issueTypeId: '1',
        issueTypeName: 'Epic',
        subtask: false,
        hierarchyLevel: 1,
        supported: true,
        suggestionSource: 'exact_default',
      },
      story: {
        kind: 'story',
        issueTypeId: '2',
        issueTypeName: 'Story',
        subtask: false,
        hierarchyLevel: 0,
        supported: true,
        suggestionSource: 'exact_default',
      },
      task: {
        kind: 'task',
        issueTypeId: '3',
        issueTypeName: 'Task',
        subtask: false,
        hierarchyLevel: 0,
        supported: true,
        suggestionSource: 'exact_default',
      },
      subtask: {
        kind: 'subtask',
        issueTypeId: '4',
        issueTypeName: 'Sub-task',
        subtask: true,
        hierarchyLevel: -1,
        supported: true,
        suggestionSource: 'exact_default',
      },
    },
    availableIssueTypes: [
      { id: '1', name: 'Epic', subtask: false, hierarchyLevel: 1 },
      { id: '2', name: 'Story', subtask: false, hierarchyLevel: 0 },
      { id: '3', name: 'Task', subtask: false, hierarchyLevel: 0 },
      { id: '4', name: 'Sub-task', subtask: true, hierarchyLevel: -1 },
    ],
    acceptanceCriteriaFieldKey: 'customfield_10042',
    acceptanceCriteriaFieldName: 'Acceptance Criteria',
    defaultLabels: ['prd-lenses'],
    permissionsSnapshot: {
      browseProjects: true,
      createIssues: true,
      editIssues: true,
      linkIssues: true,
      checkedAt: '2026-12-15T00:00:00.000Z',
    },
    warnings: [],
    createdAt: '2026-12-15T00:00:00.000Z',
    updatedAt: '2026-12-15T00:00:00.000Z',
    lastVerifiedAt: '2026-12-15T00:00:00.000Z',
  };
}

function makePlan(): DeliveryPlanDocument {
  return {
    schemaVersion: '1.0',
    deliveryPlanId: 'JDP-888-v1-abc',
    version: 1,
    pageId: '888',
    pageTitle: 'Billing PRD',
    spaceId: '30',
    pageVersion: 1,
    extractionId: 'ext-1',
    intelligenceAnalysisId: 'int-1',
    projectAssociation: {
      projectId: '10030',
      projectKey: 'BIL',
      projectName: 'Billing',
      siteUrl: 'https://acme.atlassian.net',
    },
    sourceSpecs: {
      engineering: { lens: 'engineering', included: true, isStale: false, reviewStatus: 'approved' },
      design: { lens: 'design', included: true, isStale: false, reviewStatus: 'approved' },
      qa: { lens: 'qa', included: true, isStale: false, reviewStatus: 'approved' },
    },
    includedLenses: ['engineering', 'design', 'qa'],
    relevantFindingIds: [],
    approvedClarificationIds: [],
    executiveSummary: 'Billing plan',
    deduplicationNotes: [],
    unresolvedQuestions: [],
    workItems: [
      {
        workItemId: 'DWI-004',
        summary: 'Subtask under story',
        description: 'Implement validation',
        workItemKind: 'subtask',
        proposedIssueTypeId: '4',
        proposedIssueTypeName: 'Sub-task',
        responsibleTeam: 'engineering',
        priority: 'medium',
        parentWorkItemId: 'DWI-002',
        dependencyWorkItemIds: [],
        acceptanceCriteria: ['Rejects invalid invoice'],
        sourceRequirementIds: ['REQ-F-001'],
        sourceFindingIds: [],
        sourceSpecRefs: [],
        evidenceClassification: 'derived_requirement',
        aiRationale: 'Sub-task',
        reviewStatus: 'approved',
        jiraCreationStatus: 'not_created',
        validationErrors: [],
      },
      {
        workItemId: 'DWI-002',
        summary: 'Invoice API Story',
        description: 'Create invoice endpoint',
        workItemKind: 'story',
        proposedIssueTypeId: '2',
        proposedIssueTypeName: 'Story',
        responsibleTeam: 'engineering',
        priority: 'high',
        parentWorkItemId: 'DWI-001',
        dependencyWorkItemIds: [],
        acceptanceCriteria: ['Invoice is persisted'],
        sourceRequirementIds: ['REQ-F-001'],
        sourceFindingIds: [],
        sourceSpecRefs: [],
        evidenceClassification: 'confirmed_requirement',
        aiRationale: 'Core story',
        reviewStatus: 'approved',
        jiraCreationStatus: 'not_created',
        validationErrors: [],
      },
      {
        workItemId: 'DWI-001',
        summary: 'Billing Epic',
        description: 'Top-level billing epic',
        workItemKind: 'epic',
        proposedIssueTypeId: '1',
        proposedIssueTypeName: 'Epic',
        responsibleTeam: 'engineering',
        priority: 'high',
        parentWorkItemId: null,
        dependencyWorkItemIds: [],
        acceptanceCriteria: [],
        sourceRequirementIds: ['REQ-F-001'],
        sourceFindingIds: [],
        sourceSpecRefs: [],
        evidenceClassification: 'confirmed_requirement',
        aiRationale: 'Top epic',
        reviewStatus: 'approved',
        jiraCreationStatus: 'not_created',
        validationErrors: [],
      },
      {
        workItemId: 'DWI-003',
        summary: 'QA Billing Verification',
        description: 'Verify invoice flow',
        workItemKind: 'task',
        proposedIssueTypeId: '3',
        proposedIssueTypeName: 'Task',
        responsibleTeam: 'qa',
        priority: 'high',
        parentWorkItemId: 'DWI-001',
        dependencyWorkItemIds: ['DWI-002'],
        acceptanceCriteria: ['E2E tests pass'],
        sourceRequirementIds: ['REQ-F-001'],
        sourceFindingIds: [],
        sourceSpecRefs: [],
        evidenceClassification: 'derived_requirement',
        aiRationale: 'QA verification',
        reviewStatus: 'approved',
        jiraCreationStatus: 'not_created',
        validationErrors: [],
      },
      {
        workItemId: 'DWI-005',
        summary: 'Draft Design Polish (not approved)',
        description: 'Should never be created',
        workItemKind: 'task',
        proposedIssueTypeId: '3',
        proposedIssueTypeName: 'Task',
        responsibleTeam: 'design',
        priority: 'low',
        parentWorkItemId: 'DWI-001',
        dependencyWorkItemIds: [],
        acceptanceCriteria: [],
        sourceRequirementIds: [],
        sourceFindingIds: [],
        sourceSpecRefs: [],
        evidenceClassification: 'recommended_approach',
        aiRationale: 'Draft item',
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
    planStatus: 'partially_approved',
    validationSummary: {
      totalItems: 5,
      draftCount: 1,
      approvedCount: 4,
      excludedCount: 0,
      createdCount: 0,
      failedCount: 0,
      invalidCount: 0,
      duplicatesMergedCount: 0,
      removedUnknownRequirementIdsCount: 0,
    },
  };
}

test('JiraIssueService creates approved issues in safe order, resolves parent keys, creates links, handles partial failures, and retries idempotently', async () => {
  const kvs = createInMemoryKvs();
  const projectRepo = createJiraProjectRepository(kvs);
  const planRepo = createDeliveryPlanRepository(kvs);
  const mappingRepo = createJiraIssueMappingRepository(kvs);

  await projectRepo.save(makeAssociation());
  await planRepo.save(makePlan());

  const createdPayloads: Array<Record<string, unknown>> = [];
  const createdLinks: Array<Record<string, unknown>> = [];
  let failThirdCreate = true;
  let seq = 0;

  const apiClient: JiraApiClient = {
    async requestAsUser(path: Route, init?: JiraRequestInit) {
      const url = routePath(path);
      if (url.startsWith('/rest/api/3/mypermissions')) {
        return jsonResp(200, {
          permissions: {
            BROWSE_PROJECTS: { havePermission: true },
            CREATE_ISSUES: { havePermission: true },
            EDIT_ISSUES: { havePermission: true },
            LINK_ISSUES: { havePermission: true },
          },
        });
      }
      if (url === '/rest/api/3/priority') {
        return jsonResp(200, [{ id: '2', name: 'High' }, { id: '3', name: 'Medium' }]);
      }
      if (url === '/rest/api/3/issueLinkType') {
        return jsonResp(200, {
          issueLinkTypes: [{ id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }],
        });
      }
      if (url.includes('/rest/api/3/issue/createmeta/BIL/issuetypes/')) {
        return jsonResp(200, {
          fields: [
            { fieldId: 'summary', name: 'Summary', required: true, schema: { type: 'string' } },
            { fieldId: 'description', name: 'Description', required: false, schema: { type: 'doc' } },
            { fieldId: 'priority', name: 'Priority', required: false, schema: { type: 'priority' } },
            { fieldId: 'labels', name: 'Labels', required: false, schema: { type: 'array' } },
            { fieldId: 'parent', name: 'Parent', required: false, schema: { type: 'issuelink' } },
            { fieldId: 'customfield_10042', name: 'Acceptance Criteria', required: false, schema: { type: 'string' } },
          ],
        });
      }
      if (url === '/rest/api/3/issue' && init?.method === 'POST') {
        const body = JSON.parse(init.body ?? '{}') as { fields: Record<string, unknown> };
        createdPayloads.push(body.fields);
        if (failThirdCreate && body.fields.summary === 'QA Billing Verification') {
          failThirdCreate = false;
          return jsonResp(500, { message: 'Temporary Jira error' });
        }
        seq += 1;
        return jsonResp(201, { id: String(100 + seq), key: `BIL-${seq}` });
      }
      if (url === '/rest/api/3/issueLink' && init?.method === 'POST') {
        createdLinks.push(JSON.parse(init.body ?? '{}') as Record<string, unknown>);
        return jsonResp(201, {});
      }
      return jsonResp(404, {});
    },
  };

  const service = createJiraIssueService({
    jira: createJiraService(apiClient),
    projectRepository: projectRepo,
    planRepository: planRepo,
    mappingRepository: mappingRepo,
  });

  // First run: 3 succeed (Epic BIL-1, Story BIL-2, Sub-task BIL-3), 1 fails (QA Task), 1 draft ignored
  const res1 = await service.createApprovedIssues(makePage(), null, {
    deliveryPlanId: 'JDP-888-v1-abc',
  });
  assert.equal(res1.ok, true);
  if (res1.ok) {
    assert.equal(res1.summary.totalApproved, 4);
    assert.equal(res1.summary.createdNowCount, 3);
    assert.equal(res1.summary.failedCount, 1);
    assert.equal(createdPayloads.length, 4);
    // Order: Epic first, then Story/Task, then Subtask last
    assert.equal(createdPayloads[0]?.summary, 'Billing Epic');
    assert.equal(createdPayloads[1]?.summary, 'Invoice API Story');
    assert.deepEqual(createdPayloads[1]?.parent, { key: 'BIL-1' });
    assert.equal(createdPayloads[3]?.summary, 'Subtask under story');
    assert.deepEqual(createdPayloads[3]?.parent, { key: 'BIL-2' });
    // Custom AC field mapped & ADF description used
    assert.equal(createdPayloads[1]?.customfield_10042, '- Invoice is persisted');
    assert.equal((createdPayloads[1]?.description as { type: string }).type, 'doc');
    // Draft item was NOT created
    const draftItem = res1.plan.workItems.find((w) => w.workItemId === 'DWI-005');
    assert.equal(draftItem?.jiraCreationStatus, 'not_created');
  }

  // Retry failed only -> creates ONLY QA Billing Verification (BIL-4) and creates dependency link BIL-2 -> BIL-4
  const res2 = await service.createApprovedIssues(makePage(), null, {
    deliveryPlanId: 'JDP-888-v1-abc',
    retryFailedOnly: true,
  });
  assert.equal(res2.ok, true);
  if (res2.ok) {
    assert.equal(res2.summary.createdNowCount, 1);
    assert.equal(res2.summary.alreadyCreatedCount, 3);
    assert.equal(res2.summary.failedCount, 0);
    assert.equal(createdPayloads.length, 5); // Only 1 extra issue created!
    assert.equal(res2.summary.linksCreatedCount, 1);
    assert.equal((createdLinks[0]?.outwardIssue as { key: string }).key, 'BIL-2');
    assert.equal((createdLinks[0]?.inwardIssue as { key: string }).key, 'BIL-4');
  }
});
