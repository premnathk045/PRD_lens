import assert from 'node:assert/strict';
import test from 'node:test';
import { MockAIProvider } from '../src/backend/ai/providers/MockAIProvider';
import {
  DELIVERY_PLAN_JSON_SCHEMA,
} from '../src/backend/ai/schemas/deliveryPlanSchema';
import {
  createDeliveryPlanGenerator,
  DeliveryPlanGeneratorError,
} from '../src/backend/ai/services/DeliveryPlanGenerator';
import { createDesignSpecificationService } from '../src/backend/ai/services/DesignSpecificationService';
import { createEngineeringSpecificationService } from '../src/backend/ai/services/EngineeringSpecificationService';
import { createQaSpecificationService } from '../src/backend/ai/services/QaSpecificationService';
import { deriveExtractionId } from '../src/backend/ai/services/RequirementsIntelligenceService';
import type { KvsClient } from '../src/backend/repositories/analysisRepository';
import { createAnalysisRepository } from '../src/backend/repositories/analysisRepository';
import { createDeliveryPlanRepository } from '../src/backend/repositories/DeliveryPlanRepository';
import { createDesignSpecificationRepository } from '../src/backend/repositories/DesignSpecificationRepository';
import { createEngineeringSpecificationRepository } from '../src/backend/repositories/EngineeringSpecificationRepository';
import { createJiraProjectRepository } from '../src/backend/repositories/JiraProjectRepository';
import { createQaSpecificationRepository } from '../src/backend/repositories/QaSpecificationRepository';
import { createRequirementsIntelligenceRepository } from '../src/backend/repositories/RequirementsIntelligenceRepository';
import { createDeliveryPlanService } from '../src/backend/services/DeliveryPlanService';
import { processDeliveryPlanJob } from '../src/backend/workers/analysisConsumer';
import type {
  ConfluencePageData,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredJiraProjectAssociation,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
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

function makePage(version = 2): ConfluencePageData {
  return {
    id: '555',
    title: 'Payments Checkout PRD',
    status: 'current',
    contentType: 'page',
    space: { id: '10', key: 'PAY', name: 'Payments' },
    version: { number: version },
    body: {
      representation: 'storage',
      rawValue: '<p>Users can pay with saved cards and receive receipts.</p>',
      isEmpty: false,
      blocks: [
        {
          type: 'paragraph',
          text: 'Users can pay with saved cards and receive receipts.',
        },
      ],
      plainText: 'Users can pay with saved cards and receive receipts.',
    },
    retrievedAt: '2026-12-15T00:00:00.000Z',
  };
}

function makeAssociation(supportsSubtask = true): StoredJiraProjectAssociation {
  return {
    schemaVersion: '1.0',
    pageId: '555',
    pageTitle: 'Payments Checkout PRD',
    spaceId: '10',
    siteUrl: 'https://acme.atlassian.net',
    siteName: 'Acme Jira',
    projectId: '10001',
    projectKey: 'PAY',
    projectName: 'Payments',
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
        issueTypeId: supportsSubtask ? '4' : null,
        issueTypeName: supportsSubtask ? 'Sub-task' : null,
        subtask: true,
        hierarchyLevel: -1,
        supported: supportsSubtask,
        suggestionSource: supportsSubtask ? 'exact_default' : 'unsupported',
      },
    },
    availableIssueTypes: [
      { id: '1', name: 'Epic', subtask: false, hierarchyLevel: 1 },
      { id: '2', name: 'Story', subtask: false, hierarchyLevel: 0 },
      { id: '3', name: 'Task', subtask: false, hierarchyLevel: 0 },
      ...(supportsSubtask
        ? [{ id: '4', name: 'Sub-task', subtask: true, hierarchyLevel: -1 }]
        : []),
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

function makeExtraction(pageVersion = 2): StoredPrdAnalysis {
  return {
    pageId: '555',
    pageTitle: 'Payments Checkout PRD',
    spaceId: '10',
    pageVersion,
    schemaVersion: '1.0',
    extraction: {
      schemaVersion: '1.0',
      source: {
        pageId: '555',
        pageTitle: 'Payments Checkout PRD',
        spaceId: '10',
        pageVersion,
      },
      executiveSummary: 'Saved card checkout.',
      problemStatement: 'Users re-enter cards on every purchase.',
      objectives: ['Enable saved card checkout'],
      personas: ['Shopper'],
      requirements: [
        {
          id: 'REQ-F-001',
          type: 'functional',
          title: 'Pay with saved card',
          description: 'Users can pay with saved cards and receive receipts.',
          sourceEvidence: {
            quote: 'Users can pay with saved cards and receive receipts.',
            section: 'Overview',
          },
          evidenceClassification: 'explicit',
          priority: 'high',
          confidence: 'high',
        },
        {
          id: 'REQ-NF-001',
          type: 'non_functional',
          title: 'Checkout reliability',
          description: 'Handle payment timeout cleanly.',
          sourceEvidence: {
            quote: 'Users can pay with saved cards and receive receipts.',
            section: 'Overview',
          },
          evidenceClassification: 'inferred',
          priority: 'medium',
          confidence: 'medium',
        },
      ],
      constraints: [],
      assumptions: [],
      successMetrics: [],
      acceptanceCriteria: ['Payment with saved card succeeds and sends receipt.'],
      integrations: [],
      outOfScope: [],
    },
    provider: 'mock',
    model: 'mock',
    analyzedAt: '2026-12-15T00:00:00.000Z',
    isMock: true,
  };
}

function makeIntelligence(
  extraction: StoredPrdAnalysis,
): StoredRequirementsIntelligence {
  const extractionId = deriveExtractionId(extraction);
  return {
    schemaVersion: '1.0',
    analysisId: 'INTEL-555-v2',
    pageTitle: extraction.pageTitle,
    spaceId: extraction.spaceId,
    isMock: true,
    source: {
      pageId: extraction.pageId,
      pageVersion: extraction.pageVersion,
      extractionId,
    },
    analysisSummary: {
      overview: 'Mock intelligence',
      totalFindings: 1,
      criticalFindings: 0,
      highFindings: 0,
      mediumFindings: 1,
      lowFindings: 0,
    },
    findings: [
      {
        id: 'FIND-001',
        category: 'ambiguity',
        title: 'Confirm receipt delivery channel',
        description: 'Receipt channel is unspecified.',
        whyItMatters: 'Engineering and QA need channel expectations.',
        severity: 'medium',
        confidence: 'medium',
        status: 'open',
        relatedRequirementIds: ['REQ-F-001'],
        sourceEvidence: [
          {
            quote: 'Users can pay with saved cards and receive receipts.',
            requirementId: 'REQ-F-001',
          },
        ],
        impact: 'Receipt format ambiguity',
        recommendation: 'Confirm email vs in-app receipt',
        clarificationQuestion: 'Should receipts be sent by email?',
      },
    ],
    categorySummary: {
      missing_requirements: 0,
      ambiguities: 1,
      conflicts: 0,
      incomplete_acceptance_criteria: 0,
      unanswered_questions: 0,
      risks: 0,
    },
    generatedAt: '2026-12-15T00:00:00.000Z',
    provider: 'mock',
    model: 'mock',
  };
}

async function buildApprovedSpecs(
  page: ConfluencePageData,
  extraction: StoredPrdAnalysis,
  intelligence: StoredRequirementsIntelligence,
  approveAll = true,
): Promise<{
  eng: StoredEngineeringSpecification;
  design: StoredDesignSpecification;
  qa: StoredQaSpecification;
}> {
  const provider = new MockAIProvider();
  const engSvc = createEngineeringSpecificationService({ provider });
  const desSvc = createDesignSpecificationService({ provider });
  const qaSvc = createQaSpecificationService({ provider });

  const engOut = await engSvc.generateSpecification({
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
    pageVersion: page.version.number,
    extractionId: engOut.extractionId,
    intelligenceAnalysisId: engOut.intelligenceAnalysisId,
    schemaVersion: '1.0',
    originalSpecification: engOut.document,
    editedSpecification: structuredClone(engOut.document),
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: {
      status: 'approved',
      approvedAt: '2026-12-15T00:00:00.000Z',
      lastModifiedAt: '2026-12-15T00:00:00.000Z',
    },
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-15T00:00:00.000Z',
    lastUpdatedAt: '2026-12-15T00:00:00.000Z',
    acknowledgedUnresolvedRisks: true,
  };

  const desOut = await desSvc.generateSpecification({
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
    pageVersion: page.version.number,
    extractionId: desOut.extractionId,
    intelligenceAnalysisId: desOut.intelligenceAnalysisId,
    schemaVersion: '1.0',
    originalSpecification: desOut.document,
    editedSpecification: structuredClone(desOut.document),
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: {
      status: approveAll ? 'approved' : 'draft',
      lastModifiedAt: '2026-12-15T00:00:00.000Z',
    },
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-15T00:00:00.000Z',
    lastUpdatedAt: '2026-12-15T00:00:00.000Z',
  };

  const qaOut = await qaSvc.generateSpecification({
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
    pageVersion: page.version.number,
    extractionId: qaOut.extractionId,
    intelligenceAnalysisId: qaOut.intelligenceAnalysisId,
    schemaVersion: '1.0',
    originalSpecification: qaOut.document,
    editedSpecification: structuredClone(qaOut.document),
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: {
      status: 'approved',
      lastModifiedAt: '2026-12-15T00:00:00.000Z',
    },
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-15T00:00:00.000Z',
    lastUpdatedAt: '2026-12-15T00:00:00.000Z',
  };

  return { eng, design, qa };
}

test('DELIVERY_PLAN_JSON_SCHEMA is Gemini-compatible without $schema, $defs, or $ref', () => {
  const serialized = JSON.stringify(DELIVERY_PLAN_JSON_SCHEMA);
  assert.equal('$schema' in DELIVERY_PLAN_JSON_SCHEMA, false);
  assert.equal(serialized.includes('"$defs"'), false);
  assert.equal(serialized.includes('"$ref"'), false);
});

test('DeliveryPlanGenerator synthesizes all 3 approved lenses, deduplicates, validates hierarchy, and preserves traceability', async () => {
  const page = makePage(2);
  const extraction = makeExtraction(2);
  const intelligence = makeIntelligence(extraction);
  const { eng, design, qa } = await buildApprovedSpecs(
    page,
    extraction,
    intelligence,
    true,
  );
  const association = makeAssociation(true);

  const generator = createDeliveryPlanGenerator({
    aiProvider: new MockAIProvider(),
  });

  const plan = await generator.generateDeliveryPlan({
    page,
    association,
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    engineeringSpec: eng,
    designSpec: design,
    qaSpec: qa,
  });

  assert.equal(plan.includedLenses.length, 3);
  assert.equal(plan.subsetDisclosure, undefined);
  assert.ok(plan.workItems.length >= 4);
  assert.ok(plan.workItems.every((w) => w.reviewStatus === 'draft'));
  assert.ok(plan.workItems.every((w) => w.jiraCreationStatus === 'not_created'));
  assert.ok(plan.workItems.every((w) => w.validationErrors.length === 0));
  assert.ok(plan.requirementCoverage.some((rc) => rc.workItemIds.length > 0));
});

test('DeliveryPlanGenerator blocks unapproved specs by default and discloses partial subsets when explicitly allowed', async () => {
  const page = makePage(2);
  const extraction = makeExtraction(2);
  const intelligence = makeIntelligence(extraction);
  const { eng, design, qa } = await buildApprovedSpecs(
    page,
    extraction,
    intelligence,
    false, // Design is draft
  );
  const association = makeAssociation(true);
  const generator = createDeliveryPlanGenerator({
    aiProvider: new MockAIProvider(),
  });

  await assert.rejects(
    () =>
      generator.generateDeliveryPlan({
        page,
        association,
        savedExtraction: extraction,
        savedIntelligence: intelligence,
        engineeringSpec: eng,
        designSpec: design,
        qaSpec: qa,
      }),
    (err: unknown) =>
      err instanceof DeliveryPlanGeneratorError &&
      err.code === 'APPROVED_SPECS_REQUIRED' &&
      err.unavailableLenses?.some((u) => u.lens === 'design'),
  );

  // Partial subset with allowPartialSpecs=true works and discloses exclusion
  const partial = await generator.generateDeliveryPlan({
    page,
    association,
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    engineeringSpec: eng,
    designSpec: design,
    qaSpec: qa,
    allowPartialSpecs: true,
  });
  assert.deepEqual(partial.includedLenses, ['engineering', 'qa']);
  assert.ok(partial.subsetDisclosure?.includes('design'));
  assert.equal(
    partial.workItems.some((w) => w.responsibleTeam === 'design'),
    false,
  );
});

test('DeliveryPlanGenerator strips unknown req IDs, downgrades ungrounded confirmed claims, and deduplicates overlapping items', async () => {
  const page = makePage(2);
  const extraction = makeExtraction(2);
  const intelligence = makeIntelligence(extraction);
  const { eng, design, qa } = await buildApprovedSpecs(
    page,
    extraction,
    intelligence,
    true,
  );

  const customProvider = new MockAIProvider(async () => ({
    rawText: '{}',
    parsedJson: {
      executiveSummary: 'Custom plan',
      workItems: [
        {
          tempId: 'E1',
          summary: 'Implement Checkout API',
          description: 'Build checkout backend endpoint.',
          workItemKind: 'story',
          responsibleTeam: 'engineering',
          priority: 'high',
          parentTempId: null,
          dependencyTempIds: [],
          sourceRequirementIds: ['REQ-F-001', 'REQ-FAKE-999'],
          sourceSpecItemIds: ['ENG-FR-001'],
          evidenceClassification: 'confirmed_requirement',
          aiRationale: 'Derived from FR',
        },
        {
          tempId: 'E2',
          summary: 'Implement Checkout API',
          description: 'Duplicate item with same title.',
          workItemKind: 'story',
          responsibleTeam: 'engineering',
          priority: 'high',
          parentTempId: null,
          dependencyTempIds: [],
          sourceRequirementIds: ['REQ-NF-001'],
          sourceSpecItemIds: ['ENG-FR-001'],
          evidenceClassification: 'confirmed_requirement',
          aiRationale: 'Duplicate',
        },
        {
          tempId: 'D1',
          summary: 'Unconfirmed UX experiment',
          description: 'Try new UI layout.',
          workItemKind: 'task',
          responsibleTeam: 'design',
          priority: 'low',
          parentTempId: null,
          dependencyTempIds: ['E2'], // References merged duplicate -> remaps to E1!
          sourceRequirementIds: ['REQ-NF-001'], // Inferred, not explicit
          sourceSpecItemIds: [],
          evidenceClassification: 'confirmed_requirement',
          aiRationale: 'UX experiment',
        },
      ],
    },
    metadata: { provider: 'mock', model: 'mock', isMock: true },
  }));

  const generator = createDeliveryPlanGenerator({ aiProvider: customProvider });
  const plan = await generator.generateDeliveryPlan({
    page,
    association: makeAssociation(false),
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    engineeringSpec: eng,
    designSpec: design,
    qaSpec: qa,
  });

  assert.equal(plan.workItems.length, 2);
  assert.equal(plan.validationSummary.duplicatesMergedCount, 1);
  assert.equal(plan.validationSummary.removedUnknownRequirementIdsCount, 1);
  assert.deepEqual(plan.workItems[0]?.sourceRequirementIds, [
    'REQ-F-001',
    'REQ-NF-001',
  ]);
  assert.deepEqual(plan.workItems[1]?.dependencyWorkItemIds, ['DWI-001']);
  // Ungrounded confirmed_requirement was downgraded
  assert.equal(plan.workItems[1]?.evidenceClassification, 'derived_requirement');
});

test('DeliveryPlanService & analysisConsumer preserve prior delivery plan when regeneration fails', async () => {
  const kvs = createInMemoryKvs();
  const extractionRepo = createAnalysisRepository(kvs);
  const intelRepo = createRequirementsIntelligenceRepository(kvs);
  const engRepo = createEngineeringSpecificationRepository(kvs);
  const desRepo = createDesignSpecificationRepository(kvs);
  const qaRepo = createQaSpecificationRepository(kvs);
  const projectRepo = createJiraProjectRepository(kvs);
  const planRepo = createDeliveryPlanRepository(kvs);

  const page = makePage(2);
  const extraction = makeExtraction(2);
  const intelligence = makeIntelligence(extraction);
  const { eng, design, qa } = await buildApprovedSpecs(
    page,
    extraction,
    intelligence,
    true,
  );

  await extractionRepo.save(extraction);
  await intelRepo.save(intelligence);
  await engRepo.save(eng);
  await desRepo.save(design);
  await qaRepo.save(qa);
  await projectRepo.save(makeAssociation(true));

  const queuedPayloads: Array<Record<string, unknown>> = [];
  const service = createDeliveryPlanService({
    projectRepository: projectRepo,
    planRepository: planRepo,
    extractionRepository: extractionRepo,
    intelligenceRepository: intelRepo,
    engineeringSpecRepository: engRepo,
    designSpecRepository: desRepo,
    qaSpecRepository: qaRepo,
    queueClient: {
      async enqueue(p) {
        queuedPayloads.push(p);
        return 'job-1';
      },
    },
  });

  const genRes = await service.generatePlan(page, { contentId: '555' });
  assert.equal(genRes.ok, true);
  if (genRes.ok && genRes.status === 'pending') {
    await processDeliveryPlanJob(
      {
        jobType: 'delivery_plan',
        jobRunId: genRes.job.jobRunId,
        pageId: page.id,
        pageVersion: page.version.number,
      },
      {
        repository: extractionRepo,
        intelligenceRepository: intelRepo,
        engineeringSpecRepository: engRepo,
        designSpecRepository: desRepo,
        qaSpecRepository: qaRepo,
        jiraProjectRepository: projectRepo,
        deliveryPlanRepository: planRepo,
        deliveryPlanGenerator: createDeliveryPlanGenerator({
          aiProvider: new MockAIProvider(),
        }),
      },
    );
  }

  const savedAfter = await planRepo.getLatestByPageId(page.id);
  assert.ok(savedAfter);
  const firstPlanId = savedAfter.deliveryPlanId;

  // Now force regenerate with a failing AI provider -> prior plan remains intact
  const failGen = await service.generatePlan(
    page,
    { contentId: '555' },
    { forceRegenerate: true },
  );
  assert.equal(failGen.ok, true);
  if (failGen.ok && failGen.status === 'pending') {
    await processDeliveryPlanJob(
      {
        jobType: 'delivery_plan',
        jobRunId: failGen.job.jobRunId,
        pageId: page.id,
        pageVersion: page.version.number,
      },
      {
        repository: extractionRepo,
        intelligenceRepository: intelRepo,
        engineeringSpecRepository: engRepo,
        designSpecRepository: desRepo,
        qaSpecRepository: qaRepo,
        jiraProjectRepository: projectRepo,
        deliveryPlanRepository: planRepo,
        deliveryPlanGenerator: createDeliveryPlanGenerator({
          aiProvider: new MockAIProvider(async () => {
            throw new Error('Simulated AI failure');
          }),
        }),
      },
    );
  }

  const preserved = await planRepo.getLatestByPageId(page.id);
  assert.equal(preserved?.deliveryPlanId, firstPlanId);
});
