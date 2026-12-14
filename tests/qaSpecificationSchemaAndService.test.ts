import assert from 'node:assert/strict';
import test from 'node:test';
import { MockAIProvider } from '../src/backend/ai/providers/MockAIProvider';
import {
  applyEditsToQaSpecDocument,
  calculateQaTestCoverageSummary,
  QA_SPEC_JSON_SCHEMA,
  validateDecideQaRecommendationRequest,
  validateEditQaSpecItemRequest,
  validateQaSpecificationDocument,
  validateRawQaSpecPayload,
  validateResolveQaOpenQuestionRequest,
} from '../src/backend/ai/schemas/qaSpecificationSchema';
import { createQaSpecificationService } from '../src/backend/ai/services/QaSpecificationService';
import { deriveExtractionId } from '../src/backend/ai/services/RequirementsIntelligenceService';
import type { RawQaSpecPayload } from '../src/backend/ai/types/QaSpecification.types';
import {
  createAnalysisRepository,
  type KvsClient,
} from '../src/backend/repositories/analysisRepository';
import { createQaSpecificationRepository } from '../src/backend/repositories/QaSpecificationRepository';
import { createRequirementsIntelligenceRepository } from '../src/backend/repositories/RequirementsIntelligenceRepository';
import {
  resolveEditQaSpecItem,
  resolveGenerateQaSpec,
  resolveGetQaSpecVersion,
  resolveQaSpecStatus,
  resolveResolveQaOpenQuestion,
  resolveSavedQaSpec,
  resolveUpdateQaSpecReview,
} from '../src/backend/resolvers/teamLensResolvers';
import type { ConfluenceService } from '../src/backend/services/confluenceService';
import type {
  ConfluencePageData,
  ForgeResolverContext,
  QaSpecificationDocument,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../src/backend/types/index';
import {
  processAnalysisJob,
  type AnalysisQueuePayload,
} from '../src/backend/workers/analysisConsumer';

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

function createSamplePage(
  pageId = 'page-qa-1',
  versionNumber = 2,
): ConfluencePageData {
  return {
    id: pageId,
    title: 'Checkout Payments & Audit PRD',
    status: 'current',
    contentType: 'page',
    space: { id: 'space-1', key: 'PRD', name: 'Product' },
    version: { number: versionNumber },
    body: {
      representation: 'storage',
      rawValue: '<p>Sample</p>',
      isEmpty: false,
      blocks: [
        { type: 'heading', level: 1, text: 'Order Submission' },
        {
          type: 'paragraph',
          text: 'Duplicate order submissions within 5 seconds must be rejected cleanly.',
        },
        { type: 'heading', level: 1, text: 'Reliability' },
        {
          type: 'paragraph',
          text: 'Checkout must stay reliable during holiday traffic spikes.',
        },
      ],
      plainText: [
        'Order Submission',
        'Duplicate order submissions within 5 seconds must be rejected cleanly.',
        'Reliability',
        'Checkout must stay reliable during holiday traffic spikes.',
      ].join('\n'),
    },
    retrievedAt: '2026-12-14T00:00:00.000Z',
  };
}

function createSampleExtraction(
  pageId = 'page-qa-1',
  pageVersion = 2,
): StoredPrdAnalysis {
  return {
    pageId,
    pageTitle: 'Checkout Payments & Audit PRD',
    spaceId: 'space-1',
    pageVersion,
    schemaVersion: '1.0',
    analyzedAt: '2026-12-14T01:00:00.000Z',
    provider: 'mock',
    model: 'mock',
    isMock: true,
    extraction: {
      schemaVersion: '1.0',
      source: {
        pageId,
        pageTitle: 'Checkout Payments & Audit PRD',
        spaceId: 'space-1',
        pageVersion,
      },
      executiveSummary: 'Checkout validation PRD.',
      problemStatement: 'Duplicate submissions and holiday spikes cause failures.',
      objectives: ['Prevent duplicate orders', 'Maintain checkout reliability'],
      personas: ['Shopper'],
      requirements: [
        {
          id: 'REQ-F-001',
          type: 'functional',
          title: 'Prevent duplicate submissions',
          description:
            'Duplicate order submissions within 5 seconds must be rejected cleanly.',
          sourceEvidence: {
            quote:
              'Duplicate order submissions within 5 seconds must be rejected cleanly.',
            section: 'Order Submission',
          },
          evidenceClassification: 'explicit',
          priority: 'high',
          confidence: 'high',
        },
        {
          id: 'REQ-NF-001',
          type: 'non_functional',
          title: 'Peak traffic reliability',
          description:
            'Checkout must stay reliable during holiday traffic spikes.',
          sourceEvidence: {
            quote:
              'Checkout must stay reliable during holiday traffic spikes.',
            section: 'Reliability',
          },
          evidenceClassification: 'explicit',
          priority: 'medium',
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
  };
}

function createSampleIntelligence(
  extraction: StoredPrdAnalysis,
): StoredRequirementsIntelligence {
  const extractionId = deriveExtractionId(extraction);
  return {
    analysisId: `intel-${extraction.pageId}-v${extraction.pageVersion}-22223333`,
    pageTitle: extraction.pageTitle,
    spaceId: extraction.spaceId,
    schemaVersion: '1.0',
    generatedAt: '2026-12-14T02:00:00.000Z',
    provider: 'mock',
    model: 'mock',
    isMock: true,
    source: {
      pageId: extraction.pageId,
      pageVersion: extraction.pageVersion,
      extractionId,
    },
    analysisSummary: {
      overview: '1 high ambiguity detected.',
      totalFindings: 1,
      criticalFindings: 0,
      highFindings: 1,
      mediumFindings: 0,
      lowFindings: 0,
    },
    categorySummary: {
      missing_requirements: 0,
      ambiguities: 1,
      conflicts: 0,
      incomplete_acceptance_criteria: 0,
      unanswered_questions: 0,
      risks: 0,
    },
    findings: [
      {
        id: 'FIND-001',
        category: 'ambiguity',
        severity: 'high',
        confidence: 'high',
        title: 'Peak traffic RPS threshold undefined',
        description:
          'Reliability requirement does not define exact requests per second or target error budget.',
        whyItMatters: 'Load test thresholds cannot be invented by QA.',
        impact: 'Performance tests may validate unrealistic concurrency.',
        sourceEvidence: [
          {
            requirementId: 'REQ-NF-001',
            quote:
              'Checkout must stay reliable during holiday traffic spikes.',
            section: 'Reliability',
          },
        ],
        relatedRequirementIds: ['REQ-NF-001'],
        clarificationQuestion:
          'What exact RPS and latency SLO define holiday peak traffic?',
        recommendation: 'Confirm target throughput and error rate with SRE.',
        evidenceVerification: 'verified',
        status: 'open',
      },
    ],
  };
}

function createSampleEngineeringSpecWithGaps(
  extraction: StoredPrdAnalysis,
  intelligence: StoredRequirementsIntelligence,
): StoredEngineeringSpecification {
  const doc = {
    schemaVersion: '1.0' as const,
    specificationId: `ENG-SPEC-${extraction.pageId}-v${extraction.pageVersion}-eng1`,
    source: {
      pageId: extraction.pageId,
      pageTitle: extraction.pageTitle,
      pageVersion: extraction.pageVersion,
      extractionId: intelligence.source.extractionId,
      intelligenceAnalysisId: intelligence.analysisId,
    },
    metadata: {
      team: 'engineering' as const,
      provider: 'mock' as const,
      model: 'mock',
      generatedAt: '2026-12-14T02:30:00.000Z',
      generationStatus: 'draft' as const,
    },
    executiveSummary: 'Engineering summary',
    engineeringOverview: {
      featureOverview: 'Idempotency key validation',
      productBehaviourToImplement: ['Reject duplicate submissions'],
      majorEngineeringConsiderations: ['Peak throughput unspecified'],
      knownTechnicalUnknowns: ['Peak RPS target'],
    },
    engineeringObjectives: [],
    functionalRequirements: [
      {
        id: 'ENG-FR-001',
        originalRequirementId: 'REQ-F-001',
        title: 'Idempotency key enforcement',
        description: 'Enforce 5-second idempotency window on order POST.',
        expectedBehaviour: 'Return HTTP 409 on duplicate.',
        evidenceClassification: 'confirmed_requirement' as const,
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: [],
        sourceEvidence: [
          {
            quote:
              'Duplicate order submissions within 5 seconds must be rejected cleanly.',
            section: 'Order Submission',
            requirementId: 'REQ-F-001',
          },
        ],
      },
    ],
    nonFunctionalRequirements: [],
    systemComponents: [],
    architectureConsiderations: [],
    apiRequirements: [],
    dataRequirements: [],
    businessLogic: [],
    securityRequirements: [],
    performanceRequirements: [
      {
        id: 'ENG-PERF-001',
        metricType: 'throughput' as const,
        metricOrAspect: 'Peak checkout throughput',
        title: 'Peak checkout throughput',
        description: 'Handle peak spikes without degradation.',
        evidenceClassification: 'unresolved_question' as const,
        relatedRequirementIds: ['REQ-NF-001'],
        relatedFindingIds: ['FIND-001'],
        sourceEvidence: [
          {
            quote:
              'Checkout must stay reliable during holiday traffic spikes.',
            section: 'Reliability',
            requirementId: 'REQ-NF-001',
          },
        ],
        missingTargetNote: 'Target RPS and p95 latency threshold undefined in PRD.',
      },
    ],
    errorHandling: [],
    integrationRequirements: [],
    technicalConstraints: [],
    dependencies: [],
    engineeringAssumptions: [],
    engineeringRisks: [],
    openQuestions: [],
    engineeringAcceptanceCriteria: [],
    implementationConsiderations: [],
    requirementTraceability: [
      {
        originalRequirementId: 'REQ-F-001',
        originalRequirementTitle: 'Prevent duplicate submissions',
        originalRequirementCategory: 'functional' as const,
        engineeringItemIds: ['ENG-FR-001'],
        relatedFindingIds: [],
        evidenceClassifications: ['confirmed_requirement' as const],
        coverageStatus: 'fully_addressed' as const,
      },
      {
        originalRequirementId: 'REQ-NF-001',
        originalRequirementTitle: 'Peak traffic reliability',
        originalRequirementCategory: 'non_functional' as const,
        engineeringItemIds: ['ENG-PERF-001'],
        relatedFindingIds: ['FIND-001'],
        evidenceClassifications: ['unresolved_question' as const],
        coverageStatus: 'requires_clarification' as const,
      },
    ],
    traceabilitySummary: {
      totalRequirements: 2,
      fullyAddressed: 1,
      partiallyAddressed: 0,
      requiresClarification: 1,
      notApplicable: 0,
      unmappedRequirements: 0,
    },
  };

  return {
    specificationId: doc.specificationId,
    pageId: extraction.pageId,
    pageTitle: extraction.pageTitle,
    spaceId: extraction.spaceId,
    pageVersion: extraction.pageVersion,
    extractionId: intelligence.source.extractionId,
    intelligenceAnalysisId: intelligence.analysisId,
    schemaVersion: '1.0',
    originalSpecification: doc,
    editedSpecification: doc,
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: {
      status: 'draft',
      lastModifiedAt: '2026-12-14T02:30:00.000Z',
    },
    acknowledgedUnresolvedRisks: false,
    generatedAt: '2026-12-14T02:30:00.000Z',
    lastUpdatedAt: '2026-12-14T02:30:00.000Z',
    provider: 'mock',
    model: 'mock',
    isMock: true,
  };
}

test('QA_SPEC_JSON_SCHEMA is Gemini-compatible without $schema, $defs, or $ref', () => {
  const serialized = JSON.stringify(QA_SPEC_JSON_SCHEMA);
  assert.equal(serialized.includes('"$schema"'), false);
  assert.equal(serialized.includes('"$defs"'), false);
  assert.equal(serialized.includes('"$ref"'), false);
});

test('QA specification schemas validate structure, coverage summaries, and edits cleanly', () => {
  const rawPayload: RawQaSpecPayload = {
    executiveSummary: 'QA summary',
    featureArea: 'Order submission idempotency',
    testingObjectives: ['Verify duplicate prevention'],
    scopeOfTesting: ['Order POST flow'],
    outOfScopeForTesting: ['Automated runner setup'],
    keyQualityRisks: ['Missing RPS SLA'],
    relevantDependencies: ['Payment gateway'],
    items: [
      {
        section: 'acceptanceCriteria',
        title: 'Reject duplicate submissions within 5 seconds',
        description: 'System blocks second submission within idempotency window.',
        evidenceClassification: 'confirmed_requirement',
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: [],
        sourceEvidence: [
          {
            quote:
              'Duplicate order submissions within 5 seconds must be rejected cleanly.',
            requirementId: 'REQ-F-001',
          },
        ],
        given: 'An order submission is in flight',
        when: 'The user submits again within 5 seconds',
        then: 'The duplicate request is rejected cleanly',
        priority: 'high',
        verificationMethod: 'automated_integration',
        isDerived: false,
      },
    ],
  };

  assert.equal(validateRawQaSpecPayload(rawPayload).ok, true);

  assert.equal(
    validateEditQaSpecItemRequest({
      specificationId: 'QA-SPEC-1',
      sectionKey: 'acceptanceCriteria',
      itemId: 'QA-AC-001',
      title: 'Updated AC Title',
      description: 'Updated AC description.',
    }).ok,
    true,
  );
  assert.equal(
    validateDecideQaRecommendationRequest({
      specificationId: 'QA-SPEC-1',
      sectionKey: 'nonFunctionalTesting',
      itemId: 'QA-NFR-001',
      status: 'accepted',
    }).ok,
    true,
  );
  assert.equal(
    validateResolveQaOpenQuestionRequest({
      specificationId: 'QA-SPEC-1',
      itemId: 'QA-OQ-001',
      resolved: true,
      resolutionNote: 'Confirmed 500 RPS target.',
    }).ok,
    true,
  );

  const reqCoverage = [
    {
      originalRequirementId: 'REQ-F-001',
      originalRequirementTitle: 'Prevent duplicate submissions',
      originalRequirementCategory: 'functional' as const,
      qaItemIds: ['QA-AC-001', 'QA-SCN-001', 'QA-EDGE-001'],
      relatedFindingIds: [],
      relatedEngineeringItemIds: ['ENG-FR-001'],
      hasAcceptanceCriteria: true,
      hasFunctionalScenarios: true,
      hasEdgeCases: true,
      hasInsufficientInfo: false,
      evidenceClassifications: ['confirmed_requirement' as const],
      coverageStatus: 'fully_addressed' as const,
    },
    {
      originalRequirementId: 'REQ-NF-001',
      originalRequirementTitle: 'Peak traffic reliability',
      originalRequirementCategory: 'non_functional' as const,
      qaItemIds: ['QA-OQ-001'],
      relatedFindingIds: ['FIND-001'],
      relatedEngineeringItemIds: ['ENG-PERF-001'],
      hasAcceptanceCriteria: false,
      hasFunctionalScenarios: false,
      hasEdgeCases: false,
      hasInsufficientInfo: true,
      evidenceClassifications: ['unresolved_question' as const],
      coverageStatus: 'requires_clarification' as const,
    },
    {
      originalRequirementId: 'REQ-NF-002',
      originalRequirementTitle: 'Unmapped metric',
      originalRequirementCategory: 'non_functional' as const,
      qaItemIds: [],
      relatedFindingIds: [],
      relatedEngineeringItemIds: [],
      hasAcceptanceCriteria: false,
      hasFunctionalScenarios: false,
      hasEdgeCases: false,
      hasInsufficientInfo: true,
      evidenceClassifications: [],
      coverageStatus: 'requires_clarification' as const,
    },
  ];
  const covSummary = calculateQaTestCoverageSummary(reqCoverage);
  assert.equal(covSummary.totalRequirementsConsidered, 3);
  assert.equal(covSummary.requirementsWithAcceptanceCriteria, 1);
  assert.equal(covSummary.requirementsWithFunctionalScenarios, 1);
  assert.equal(covSummary.requirementsWithEdgeCases, 1);
  assert.equal(covSummary.requirementsWithInsufficientInfo, 2);
  assert.equal(covSummary.uncoveredRequirements, 1);

  const validDoc: QaSpecificationDocument = {
    schemaVersion: '1.0',
    specificationId: 'QA-SPEC-page-qa-1-v2-abcd1234',
    source: {
      pageId: 'page-qa-1',
      pageTitle: 'Checkout Payments & Audit PRD',
      pageVersion: 2,
      extractionId: 'ext-1',
      intelligenceAnalysisId: 'intel-1',
    },
    metadata: {
      team: 'qa',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      generatedAt: '2026-12-14T03:00:00.000Z',
      generationStatus: 'draft',
    },
    executiveSummary: 'QA summary.',
    qaOverview: {
      featureArea: 'Checkout reliability',
      testingObjectives: ['Prevent duplicates'],
      scopeOfTesting: ['Idempotency'],
      outOfScopeForTesting: ['Test execution engine'],
      keyQualityRisks: ['Missing RPS thresholds'],
      relevantDependencies: ['Payment API'],
    },
    acceptanceCriteria: [
      {
        id: 'QA-AC-001',
        title: 'Reject duplicate submissions',
        description: 'System blocks duplicates within 5 seconds.',
        given: 'Order already submitted',
        when: 'User clicks Pay again within 5 seconds',
        then: 'Duplicate is blocked and single order exists',
        priority: 'high',
        verificationMethod: 'automated_integration',
        isDerived: false,
        evidenceClassification: 'confirmed_requirement',
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: [],
        sourceEvidence: [
          {
            quote:
              'Duplicate order submissions within 5 seconds must be rejected cleanly.',
            requirementId: 'REQ-F-001',
          },
        ],
      },
    ],
    functionalTestScenarios: [],
    edgeCasesAndNegativeTests: [],
    validationAndErrorHandling: [],
    nonFunctionalTesting: [],
    regressionTesting: [],
    openQaQuestions: [],
    requirementCoverage: reqCoverage,
    testCoverageSummary: covSummary,
  };

  assert.equal(validateQaSpecificationDocument(validDoc).ok, true);

  const edited = applyEditsToQaSpecDocument(validDoc, [
    {
      sectionKey: 'acceptanceCriteria',
      itemId: 'QA-AC-001',
      originalTitle: 'Reject duplicate submissions',
      originalDescription: 'System blocks duplicates within 5 seconds.',
      editedTitle: 'Strict 5s Duplicate Rejection',
      editedDescription: 'Returns conflict status without charging twice.',
      updatedAt: '2026-12-14T03:10:00.000Z',
    },
  ]);
  assert.equal(validDoc.acceptanceCriteria[0].title, 'Reject duplicate submissions');
  assert.equal(edited.acceptanceCriteria[0].title, 'Strict 5s Duplicate Rejection');
});

test('QaSpecificationService generates sections A-I, computes honest coverage gaps, flags missing thresholds, and links Engineering gaps', async () => {
  const page = createSamplePage();
  const extraction = createSampleExtraction();
  const intelligence = createSampleIntelligence(extraction);
  const engSpec = createSampleEngineeringSpecWithGaps(extraction, intelligence);

  const service = createQaSpecificationService({
    provider: new MockAIProvider(),
  });
  const result = await service.generateSpecification({
    page,
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    savedEngineeringSpec: engSpec,
  });

  assert.equal(result.document.metadata.team, 'qa');
  assert.ok(result.document.acceptanceCriteria.length >= 1);
  assert.ok(result.document.functionalTestScenarios.length >= 1);
  assert.ok(result.document.edgeCasesAndNegativeTests.length >= 1);
  assert.ok(result.document.validationAndErrorHandling.length >= 1);
  assert.ok(result.document.nonFunctionalTesting.length >= 1);
  assert.ok(result.document.regressionTesting.length >= 1);
  assert.ok(result.document.openQaQuestions.length >= 1);

  for (const ac of result.document.acceptanceCriteria) {
    if (ac.isDerived) {
      assert.notEqual(ac.evidenceClassification, 'confirmed_requirement');
    }
  }

  assert.equal(
    result.document.testCoverageSummary.totalRequirementsConsidered,
    extraction.extraction.requirements.length,
  );

  const nfCoverage = result.document.requirementCoverage.find(
    (c) => c.originalRequirementId === 'REQ-NF-001',
  );
  assert.ok(nfCoverage);
  assert.ok(nfCoverage.relatedEngineeringItemIds.includes('ENG-PERF-001'));
  assert.equal(nfCoverage.hasInsufficientInfo, true);
  assert.ok(nfCoverage.qaItemIds.length >= 1);
});

test('QA Lens persistence, review workflow, failed regeneration preservation, and cross-PRD isolation work end-to-end', async () => {
  const kvs = createInMemoryKvs();
  const analysisRepo = createAnalysisRepository(kvs);
  const intelRepo = createRequirementsIntelligenceRepository(kvs);
  const qaRepo = createQaSpecificationRepository(kvs);

  const pageB = createSamplePage('page-QA-B', 1);
  const extA = createSampleExtraction('page-QA-A', 2);
  const intelA = createSampleIntelligence(extA);

  await analysisRepo.save(extA);
  await intelRepo.save(intelA);

  let currentVersionA = 2;
  const confluence: ConfluenceService = {
    getModuleStatus: () => ({ configured: true, apiTarget: 'Confluence v2' }),
    extractContext: (ext) =>
      ext?.content?.id ? { contentId: ext.content.id, contentType: 'page' } : null,
    async getCurrentPage(ctx) {
      const id = ctx?.extension?.content?.id ?? 'page-QA-A';
      const page =
        id === 'page-QA-B'
          ? pageB
          : createSamplePage('page-QA-A', currentVersionA);
      return {
        ok: true,
        context: {
          contentId: page.id,
          contentType: 'page',
          spaceId: page.space.id,
        },
        page,
      };
    },
  };

  const enqueued: AnalysisQueuePayload[] = [];
  const deps = {
    confluence,
    extractionRepository: analysisRepo,
    intelligenceRepository: intelRepo,
    qaSpecRepository: qaRepo,
    queueClient: {
      async enqueue(payload: AnalysisQueuePayload) {
        enqueued.push(payload);
        return `qa-job-${enqueued.length}`;
      },
    },
  };

  const ctxA: ForgeResolverContext = {
    extension: { content: { id: 'page-QA-A', type: 'page' } },
    accountId: 'qa-engineer-1',
  };

  const triggerRes = await resolveGenerateQaSpec(ctxA, { pageId: 'page-QA-A' }, deps);
  assert.equal(triggerRes.ok, true);
  assert.equal(triggerRes.status, 'pending');
  assert.equal(enqueued.length, 1);

  await processAnalysisJob(enqueued[0], {
    repository: analysisRepo,
    intelligenceRepository: intelRepo,
    qaSpecRepository: qaRepo,
    qaSpecService: createQaSpecificationService({
      provider: new MockAIProvider(),
    }),
  });

  const savedA = await resolveSavedQaSpec(ctxA, deps, { pageId: 'page-QA-A' });
  assert.equal(savedA.ok, true);
  assert.ok(savedA.specification);
  const firstSpec = savedA.specification;

  const ctxB: ForgeResolverContext = {
    extension: { content: { id: 'page-QA-B', type: 'page' } },
    accountId: 'qa-engineer-2',
  };
  const savedB = await resolveSavedQaSpec(ctxB, deps, { pageId: 'page-QA-B' });
  assert.equal(savedB.ok, true);
  assert.equal(savedB.specification, null);

  const firstAc = firstSpec.editedSpecification.acceptanceCriteria[0];
  const editRes = await resolveEditQaSpecItem(
    ctxA,
    {
      pageId: 'page-QA-A',
      specificationId: firstSpec.specificationId,
      sectionKey: 'acceptanceCriteria',
      itemId: firstAc.id,
      title: 'Edited Duplicate Rejection AC',
      description: 'Edited testable Given/When/Then criteria.',
    },
    deps,
  );
  assert.equal(editRes.ok, true);
  assert.equal(
    editRes.specification.editedSpecification.acceptanceCriteria[0].title,
    'Edited Duplicate Rejection AC',
  );

  const firstOq = firstSpec.editedSpecification.openQaQuestions[0];
  if (firstOq) {
    const resOq = await resolveResolveQaOpenQuestion(
      ctxA,
      {
        pageId: 'page-QA-A',
        specificationId: firstSpec.specificationId,
        itemId: firstOq.id,
        resolved: true,
        resolutionNote: 'Confirmed 400 RPS peak budget with SRE.',
      },
      deps,
    );
    assert.equal(resOq.ok, true);
    assert.equal(
      resOq.specification.editedSpecification.openQaQuestions[0].resolved,
      true,
    );
  }

  const approveRes = await resolveUpdateQaSpecReview(
    ctxA,
    {
      pageId: 'page-QA-A',
      specificationId: firstSpec.specificationId,
      status: 'approved',
      reviewNotes: 'QA plan approved.',
    },
    deps,
  );
  assert.equal(approveRes.ok, true);
  assert.equal(approveRes.specification.review.status, 'approved');

  await qaRepo.saveJobInput('qa-job-fail', {
    page: createSamplePage('page-QA-A', 2),
    expectedPageVersion: 2,
    expectedExtractionId: intelA.source.extractionId,
    expectedIntelligenceAnalysisId: intelA.analysisId,
  });
  await qaRepo.saveJob({
    jobRunId: 'qa-job-fail',
    pageId: 'page-QA-A',
    pageVersion: 2,
    extractionId: intelA.source.extractionId,
    intelligenceAnalysisId: intelA.analysisId,
    status: 'pending',
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  await processAnalysisJob(
    {
      jobType: 'qa_spec',
      jobRunId: 'qa-job-fail',
      pageId: 'page-QA-A',
      pageVersion: 2,
      extractionId: intelA.source.extractionId,
      intelligenceAnalysisId: intelA.analysisId,
    },
    {
      repository: analysisRepo,
      intelligenceRepository: intelRepo,
      qaSpecRepository: qaRepo,
      qaSpecService: createQaSpecificationService({
        provider: {
          id: 'gemini',
          model: 'gemini-fail',
          isMock: false,
          async generateStructuredOutput() {
            throw new Error('Simulated QA AI failure');
          },
        },
      }),
    },
  );

  const statusAfterFail = await resolveQaSpecStatus(
    ctxA,
    deps,
    { pageId: 'page-QA-A' },
  );
  assert.equal(statusAfterFail.ok, true);
  assert.equal(statusAfterFail.job?.status, 'failed');

  const preserved = await resolveGetQaSpecVersion(
    ctxA,
    { pageId: 'page-QA-A', specificationId: firstSpec.specificationId },
    deps,
  );
  assert.equal(preserved.ok, true);
  assert.equal(preserved.specification?.review.status, 'approved');
  assert.equal(
    preserved.specification?.editedSpecification.acceptanceCriteria[0].title,
    'Edited Duplicate Rejection AC',
  );

  currentVersionA = 3;
  const staleRes = await resolveSavedQaSpec(ctxA, deps, { pageId: 'page-QA-A' });
  assert.equal(staleRes.ok, true);
  assert.ok(staleRes.specification);
  assert.notEqual(staleRes.specification.pageVersion, currentVersionA);
});
