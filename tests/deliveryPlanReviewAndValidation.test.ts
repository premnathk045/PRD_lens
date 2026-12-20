import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MockAIProvider } from '../src/backend/ai/providers/MockAIProvider';
import { createDeliveryPlanGenerator } from '../src/backend/ai/services/DeliveryPlanGenerator';
import { createDesignSpecificationService } from '../src/backend/ai/services/DesignSpecificationService';
import { createEngineeringSpecificationService } from '../src/backend/ai/services/EngineeringSpecificationService';
import { createQaSpecificationService } from '../src/backend/ai/services/QaSpecificationService';
import { deriveExtractionId } from '../src/backend/ai/services/RequirementsIntelligenceService';
import type { KvsClient } from '../src/backend/repositories/analysisRepository';
import { createAnalysisRepository } from '../src/backend/repositories/analysisRepository';
import { createDeliveryPlanRepository } from '../src/backend/repositories/DeliveryPlanRepository';
import { createJiraProjectRepository } from '../src/backend/repositories/JiraProjectRepository';
import { createDeliveryPlanService } from '../src/backend/services/DeliveryPlanService';
import { validateDeliveryWorkItems } from '../src/backend/services/WorkItemValidationService';
import type {
  ConfluencePageData,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredJiraProjectAssociation,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
} from '../src/backend/types/index';
import { DeliveryPlanReviewPanel } from '../src/frontend/components/DeliveryPlanReviewPanel';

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

function makePage(): ConfluencePageData {
  return {
    id: '777',
    title: 'Notifications PRD',
    status: 'current',
    contentType: 'page',
    space: { id: '20', key: 'NOTIF', name: 'Notifications' },
    version: { number: 1 },
    body: {
      representation: 'storage',
      rawValue: '<p>Users receive email alerts on status changes.</p>',
      isEmpty: false,
      blocks: [
        {
          type: 'paragraph',
          text: 'Users receive email alerts on status changes.',
        },
      ],
      plainText: 'Users receive email alerts on status changes.',
    },
    retrievedAt: '2026-12-15T00:00:00.000Z',
  };
}

function makeAssociation(): StoredJiraProjectAssociation {
  return {
    schemaVersion: '1.0',
    pageId: '777',
    pageTitle: 'Notifications PRD',
    spaceId: '20',
    siteUrl: 'https://acme.atlassian.net',
    projectId: '10010',
    projectKey: 'NOTIF',
    projectName: 'Notifications',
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

async function seedGeneratedPlan() {
  const kvs = createInMemoryKvs();
  const page = makePage();
  const extraction: StoredPrdAnalysis = {
    pageId: '777',
    pageTitle: 'Notifications PRD',
    spaceId: '20',
    pageVersion: 1,
    schemaVersion: '1.0',
    extraction: {
      schemaVersion: '1.0',
      source: {
        pageId: '777',
        pageTitle: 'Notifications PRD',
        spaceId: '20',
        pageVersion: 1,
      },
      executiveSummary: 'Email alerts.',
      problemStatement: 'Users miss updates.',
      objectives: ['Send email alerts'],
      personas: ['Member'],
      requirements: [
        {
          id: 'REQ-F-001',
          type: 'functional',
          title: 'Send email alert',
          description: 'Users receive email alerts on status changes.',
          sourceEvidence: {
            quote: 'Users receive email alerts on status changes.',
          },
          evidenceClassification: 'explicit',
          priority: 'high',
          confidence: 'high',
        },
      ],
      constraints: [],
      assumptions: [],
      successMetrics: [],
      acceptanceCriteria: ['Email is sent when status changes.'],
      integrations: [],
      outOfScope: [],
    },
    provider: 'mock',
    model: 'mock',
    analyzedAt: '2026-12-15T00:00:00.000Z',
    isMock: true,
  };
  const intelligence: StoredRequirementsIntelligence = {
    schemaVersion: '1.0',
    analysisId: 'INTEL-777-v1',
    pageTitle: 'Notifications PRD',
    spaceId: '20',
    isMock: true,
    source: {
      pageId: '777',
      pageVersion: 1,
      extractionId: deriveExtractionId(extraction),
    },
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

  const provider = new MockAIProvider();
  const engOut = await createEngineeringSpecificationService({ provider }).generateSpecification({
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    page,
    acknowledgeUnresolvedRisks: true,
  });
  const eng: StoredEngineeringSpecification = {
    specificationId: engOut.specificationId,
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: 1,
    extractionId: engOut.extractionId,
    intelligenceAnalysisId: engOut.intelligenceAnalysisId,
    schemaVersion: '1.0',
    originalSpecification: engOut.document,
    editedSpecification: structuredClone(engOut.document),
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: { status: 'approved', lastModifiedAt: '2026-12-15T00:00:00.000Z' },
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-15T00:00:00.000Z',
    lastUpdatedAt: '2026-12-15T00:00:00.000Z',
    acknowledgedUnresolvedRisks: true,
  };
  const desOut = await createDesignSpecificationService({ provider }).generateSpecification({
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    page,
    savedEngineeringSpec: eng,
  });
  const design: StoredDesignSpecification = {
    specificationId: desOut.specificationId,
    specificationVersion: 1,
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: 1,
    extractionId: desOut.extractionId,
    intelligenceAnalysisId: desOut.intelligenceAnalysisId,
    schemaVersion: '1.0',
    originalSpecification: desOut.document,
    editedSpecification: structuredClone(desOut.document),
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: { status: 'approved', lastModifiedAt: '2026-12-15T00:00:00.000Z' },
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-15T00:00:00.000Z',
    lastUpdatedAt: '2026-12-15T00:00:00.000Z',
  };
  const qaOut = await createQaSpecificationService({ provider }).generateSpecification({
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    page,
    savedEngineeringSpec: eng,
  });
  const qa: StoredQaSpecification = {
    specificationId: qaOut.specificationId,
    specificationVersion: 1,
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: 1,
    extractionId: qaOut.extractionId,
    intelligenceAnalysisId: qaOut.intelligenceAnalysisId,
    schemaVersion: '1.0',
    originalSpecification: qaOut.document,
    editedSpecification: structuredClone(qaOut.document),
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: { status: 'approved', lastModifiedAt: '2026-12-15T00:00:00.000Z' },
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-15T00:00:00.000Z',
    lastUpdatedAt: '2026-12-15T00:00:00.000Z',
  };

  const association = makeAssociation();
  const plan = await createDeliveryPlanGenerator({ aiProvider: provider }).generateDeliveryPlan({
    page,
    association,
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    engineeringSpec: eng,
    designSpec: design,
    qaSpec: qa,
  });

  const extractionRepo = createAnalysisRepository(kvs);
  const projectRepo = createJiraProjectRepository(kvs);
  const planRepo = createDeliveryPlanRepository(kvs);
  await extractionRepo.save(extraction);
  await projectRepo.save(association);
  await planRepo.save(plan);

  const service = createDeliveryPlanService({
    extractionRepository: extractionRepo,
    projectRepository: projectRepo,
    planRepository: planRepo,
  });

  return { page, association, plan, service };
}

test('DeliveryPlanService supports editing, approving, excluding, parent warning, and invalid approval rejection', async () => {
  const { page, plan, service } = await seedGeneratedPlan();
  const epic = plan.workItems.find((w) => w.workItemKind === 'epic');
  const story = plan.workItems.find((w) => w.workItemKind === 'story');
  const subtask = plan.workItems.find((w) => w.workItemKind === 'subtask');
  assert.ok(epic && story && subtask);

  // Edit summary and approve epic
  const editRes = await service.updateWorkItem(page, null, {
    deliveryPlanId: plan.deliveryPlanId,
    workItemId: epic.workItemId,
    summary: 'Edited Epic Title',
    reviewStatus: 'approved',
  });
  assert.equal(editRes.ok, true);
  if (editRes.ok) {
    assert.equal(editRes.plan.workItems[0]?.summary, 'Edited Epic Title');
    assert.equal(editRes.plan.workItems[0]?.reviewStatus, 'approved');
  }

  // Excluding parent warns about child items and invalidates approved child
  await service.updateWorkItem(page, null, {
    deliveryPlanId: plan.deliveryPlanId,
    workItemId: story.workItemId,
    reviewStatus: 'approved',
  });
  const excludeEpic = await service.updateWorkItem(page, null, {
    deliveryPlanId: plan.deliveryPlanId,
    workItemId: epic.workItemId,
    reviewStatus: 'excluded',
  });
  assert.equal(excludeEpic.ok, true);
  if (excludeEpic.ok) {
    assert.ok(excludeEpic.warnings.some((w) => w.includes('child work item')));
    const updatedStory = excludeEpic.plan.workItems.find(
      (w) => w.workItemId === story.workItemId,
    );
    assert.ok((updatedStory?.validationErrors.length ?? 0) > 0);
  }

  // Attempting to approve a subtask whose parent is excluded is rejected
  await service.updateWorkItem(page, null, {
    deliveryPlanId: plan.deliveryPlanId,
    workItemId: story.workItemId,
    reviewStatus: 'excluded',
  });
  const badApprove = await service.updateWorkItem(page, null, {
    deliveryPlanId: plan.deliveryPlanId,
    workItemId: subtask.workItemId,
    reviewStatus: 'approved',
  });
  assert.equal(badApprove.ok, false);
  if (!badApprove.ok) {
    assert.equal(badApprove.error.code, 'VALIDATION_ERROR');
  }
});

test('WorkItemValidationService detects circular dependencies and invalid parent hierarchies', () => {
  const association = makeAssociation();
  const res = validateDeliveryWorkItems(
    [
      {
        workItemId: 'DWI-001',
        summary: 'Task A',
        description: 'Desc A',
        workItemKind: 'task',
        proposedIssueTypeId: '3',
        proposedIssueTypeName: 'Task',
        responsibleTeam: 'engineering',
        priority: 'medium',
        parentWorkItemId: null,
        dependencyWorkItemIds: ['DWI-002'],
        acceptanceCriteria: [],
        sourceRequirementIds: [],
        sourceFindingIds: [],
        sourceSpecRefs: [],
        evidenceClassification: 'derived_requirement',
        aiRationale: 'Rationale',
        reviewStatus: 'draft',
        jiraCreationStatus: 'not_created',
        validationErrors: [],
      },
      {
        workItemId: 'DWI-002',
        summary: 'Task B',
        description: 'Desc B',
        workItemKind: 'task',
        proposedIssueTypeId: '3',
        proposedIssueTypeName: 'Task',
        responsibleTeam: 'qa',
        priority: 'medium',
        parentWorkItemId: null,
        dependencyWorkItemIds: ['DWI-001'],
        acceptanceCriteria: [],
        sourceRequirementIds: [],
        sourceFindingIds: [],
        sourceSpecRefs: [],
        evidenceClassification: 'derived_requirement',
        aiRationale: 'Rationale',
        reviewStatus: 'draft',
        jiraCreationStatus: 'not_created',
        validationErrors: [],
      },
    ],
    association.issueTypeMappings,
  );
  assert.equal(res.hasBlockingErrors, true);
  assert.ok(
    res.workItems[0]?.validationErrors.some((e) =>
      e.includes('Circular dependency'),
    ),
  );
});

test('DeliveryPlanReviewPanel renders hierarchical tree, counters, and detail inspector', async () => {
  const { association, plan } = await seedGeneratedPlan();
  const html = renderToStaticMarkup(
    React.createElement(DeliveryPlanReviewPanel, {
      association,
      plan,
      history: [],
      sourceReadiness: {
        hasProjectAssociation: true,
        engineering: {
          lens: 'engineering',
          included: true,
          reviewStatus: 'approved',
          isStale: false,
        },
        design: {
          lens: 'design',
          included: true,
          reviewStatus: 'approved',
          isStale: false,
        },
        qa: {
          lens: 'qa',
          included: true,
          reviewStatus: 'approved',
          isStale: false,
        },
        allApprovedAndCurrent: true,
        anyApprovedAndCurrent: true,
      },
      extractedRequirements: [],
      isLoadingPlan: false,
      isGeneratingPlan: false,
      isSavingMutation: false,
      viewingHistoricalPlan: false,
      reusedCachedPlan: false,
      planError: null,
      planWarnings: [],
      onGeneratePlan: () => {},
      onUpdateWorkItem: async () => true,
      onBulkUpdateReview: async () => true,
      onViewVersion: () => {},
      onDismissError: () => {},
      onClearWarnings: () => {},
      onOpenProjectSetup: () => {},
    }),
  );
  assert.ok(html.includes('Delivery Plan v1'));
  assert.ok(html.includes('DWI-001'));
  assert.ok(html.includes('Approve all valid items'));
  assert.ok(html.includes('AI Rationale'));
  assert.ok(html.includes('aria-label="Delivery plan approval progress"'));
  assert.ok(html.includes('ads-jira2-filter-bar'));
});
