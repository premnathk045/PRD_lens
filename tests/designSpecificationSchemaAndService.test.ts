import assert from 'node:assert/strict';
import test from 'node:test';
import { MockAIProvider } from '../src/backend/ai/providers/MockAIProvider';
import {
  applyEditsToDesignSpecDocument,
  calculateDesignTraceabilitySummary,
  DESIGN_SPEC_JSON_SCHEMA,
  validateDecideDesignRecommendationRequest,
  validateDesignSpecificationDocument,
  validateEditDesignSpecItemRequest,
  validateRawDesignSpecPayload,
  validateResolveDesignOpenQuestionRequest,
} from '../src/backend/ai/schemas/designSpecificationSchema';
import { createDesignSpecificationService } from '../src/backend/ai/services/DesignSpecificationService';
import { deriveExtractionId } from '../src/backend/ai/services/RequirementsIntelligenceService';
import type { RawDesignSpecPayload } from '../src/backend/ai/types/DesignSpecification.types';
import {
  createAnalysisRepository,
  type KvsClient,
} from '../src/backend/repositories/analysisRepository';
import { createDesignSpecificationRepository } from '../src/backend/repositories/DesignSpecificationRepository';
import { createRequirementsIntelligenceRepository } from '../src/backend/repositories/RequirementsIntelligenceRepository';
import {
  resolveDecideDesignRecommendation,
  resolveDesignSpecStatus,
  resolveEditDesignSpecItem,
  resolveGenerateDesignSpec,
  resolveGetDesignSpecVersion,
  resolveResolveDesignOpenQuestion,
  resolveSavedDesignSpec,
  resolveUpdateDesignSpecReview,
} from '../src/backend/resolvers/teamLensResolvers';
import type { ConfluenceService } from '../src/backend/services/confluenceService';
import type {
  ConfluencePageData,
  DesignSpecificationDocument,
  ForgeResolverContext,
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
  pageId = 'page-design-1',
  versionNumber = 2,
): ConfluencePageData {
  return {
    id: pageId,
    title: 'Checkout Experience Redesign PRD',
    status: 'current',
    contentType: 'page',
    space: { id: 'space-1', key: 'PRD', name: 'Product' },
    version: { number: versionNumber },
    body: {
      representation: 'storage',
      rawValue: '<p>Sample</p>',
      isEmpty: false,
      blocks: [
        { type: 'heading', level: 1, text: 'User Onboarding & Checkout' },
        {
          type: 'paragraph',
          text: 'Shoppers must see real-time shipping estimates before entering payment details.',
        },
        { type: 'heading', level: 1, text: 'Accessibility & Form Errors' },
        {
          type: 'paragraph',
          text: 'Validation errors must appear inline beside invalid fields.',
        },
      ],
      plainText: [
        'User Onboarding & Checkout',
        'Shoppers must see real-time shipping estimates before entering payment details.',
        'Accessibility & Form Errors',
        'Validation errors must appear inline beside invalid fields.',
      ].join('\n'),
    },
    retrievedAt: '2026-12-14T00:00:00.000Z',
  };
}

function createSampleExtraction(
  pageId = 'page-design-1',
  pageVersion = 2,
): StoredPrdAnalysis {
  return {
    pageId,
    pageTitle: 'Checkout Experience Redesign PRD',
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
        pageTitle: 'Checkout Experience Redesign PRD',
        spaceId: 'space-1',
        pageVersion,
      },
      executiveSummary: 'Checkout redesign specification.',
      problemStatement: 'Users drop off due to hidden shipping fees.',
      objectives: ['Surface shipping fees before payment'],
      personas: ['Shopper'],
      requirements: [
        {
          id: 'REQ-F-001',
          type: 'functional',
          title: 'Real-time shipping estimator',
          description:
            'Shoppers must see real-time shipping estimates before entering payment details.',
          sourceEvidence: {
            quote:
              'Shoppers must see real-time shipping estimates before entering payment details.',
            section: 'User Onboarding & Checkout',
          },
          evidenceClassification: 'explicit',
          priority: 'high',
          confidence: 'high',
        },
        {
          id: 'REQ-F-002',
          type: 'functional',
          title: 'Inline validation errors',
          description:
            'Validation errors must appear inline beside invalid fields.',
          sourceEvidence: {
            quote: 'Validation errors must appear inline beside invalid fields.',
            section: 'Accessibility & Form Errors',
          },
          evidenceClassification: 'explicit',
          priority: 'medium',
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
  };
}

function createSampleIntelligence(
  extraction: StoredPrdAnalysis,
): StoredRequirementsIntelligence {
  const extractionId = deriveExtractionId(extraction);
  return {
    analysisId: `intel-${extraction.pageId}-v${extraction.pageVersion}-11112222`,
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
      overview: '1 high finding detected.',
      totalFindings: 1,
      criticalFindings: 0,
      highFindings: 1,
      mediumFindings: 0,
      lowFindings: 0,
    },
    categorySummary: {
      missing_requirements: 1,
      ambiguities: 0,
      conflicts: 0,
      incomplete_acceptance_criteria: 0,
      unanswered_questions: 0,
      risks: 0,
    },
    findings: [
      {
        id: 'FIND-001',
        category: 'missing_requirement',
        severity: 'high',
        confidence: 'high',
        title: 'Shipping API timeout fallback UI unspecified',
        description:
          'The PRD does not specify what UI state or fallback appears if the shipping estimate service times out.',
        whyItMatters: 'Prevents users from being blocked at checkout.',
        impact: 'Users could be unable to complete checkout on carrier failure.',
        sourceEvidence: [
          {
            requirementId: 'REQ-F-001',
            quote:
              'Shoppers must see real-time shipping estimates before entering payment details.',
            section: 'User Onboarding & Checkout',
          },
        ],
        relatedRequirementIds: ['REQ-F-001'],
        clarificationQuestion:
          'What fallback should appear if real-time shipping rates fail to load?',
        recommendation:
          'Define a fallback state with retry or flat-rate fallback option.',
        evidenceVerification: 'verified',
        status: 'open',
      },
    ],
  };
}

function createSampleEngineeringSpec(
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
      featureOverview: 'Shipping estimate endpoint & inline validation',
      productBehaviourToImplement: ['Shipping rates calculation'],
      majorEngineeringConsiderations: ['Timeout handling on carrier API'],
      knownTechnicalUnknowns: ['Carrier timeout SLA'],
    },
    engineeringObjectives: [],
    functionalRequirements: [
      {
        id: 'ENG-FR-001',
        originalRequirementId: 'REQ-F-001',
        title: 'Shipping estimate backend endpoint',
        description: 'Expose rate lookup API with 2s timeout budget.',
        expectedBehaviour: 'Return rate quote options or timeout error.',
        evidenceClassification: 'confirmed_requirement' as const,
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: ['FIND-001'],
        sourceEvidence: [
          {
            quote:
              'Shoppers must see real-time shipping estimates before entering payment details.',
            section: 'User Onboarding & Checkout',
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
    performanceRequirements: [],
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
        originalRequirementTitle: 'Real-time shipping estimator',
        originalRequirementCategory: 'functional' as const,
        engineeringItemIds: ['ENG-FR-001'],
        relatedFindingIds: ['FIND-001'],
        evidenceClassifications: ['confirmed_requirement' as const],
        coverageStatus: 'fully_addressed' as const,
      },
    ],
    traceabilitySummary: {
      totalRequirements: 1,
      fullyAddressed: 1,
      partiallyAddressed: 0,
      requiresClarification: 0,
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

test('DESIGN_SPEC_JSON_SCHEMA is Gemini-compatible without $schema, $defs, or $ref', () => {
  const serialized = JSON.stringify(DESIGN_SPEC_JSON_SCHEMA);
  assert.equal(serialized.includes('"$schema"'), false);
  assert.equal(serialized.includes('"$defs"'), false);
  assert.equal(serialized.includes('"$ref"'), false);
});

test('Design specification document & request validators validate structure, counts, and edits cleanly', () => {
  const rawPayload: RawDesignSpecPayload = {
    executiveSummary: 'Design summary',
    designObjective: 'Streamline shipping estimation before payment',
    userProblem: 'Users lack early shipping visibility.',
    targetPersonas: [
      {
        name: 'Shopper',
        role: 'End customer',
        evidenceClassification: 'confirmed_requirement',
      },
    ],
    primaryUxObjectives: ['Minimize checkout friction'],
    keyDesignConsiderations: ['Mobile form layout'],
    items: [
      {
        section: 'userJourneys',
        title: 'Estimate Shipping Before Payment',
        description: 'Shopper enters postal code and reviews shipping options.',
        evidenceClassification: 'confirmed_requirement',
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: [],
        sourceEvidence: [
          {
            quote:
              'Shoppers must see real-time shipping estimates before entering payment details.',
            requirementId: 'REQ-F-001',
          },
        ],
        journeyName: 'Estimate Shipping Before Payment',
        personaOrRole: 'Shopper',
        userGoal: 'Know total shipping cost upfront',
        entryPoint: 'Cart summary',
        steps: [
          {
            stepNumber: 1,
            actor: 'Shopper',
            action: 'Enter postal code',
            systemResponse: 'Fetch shipping estimate',
          },
        ],
        expectedOutcome: 'Shipping rates appear.',
      },
    ],
  };

  assert.equal(validateRawDesignSpecPayload(rawPayload).ok, true);

  assert.equal(
    validateEditDesignSpecItemRequest({
      specificationId: 'DES-SPEC-1',
      sectionKey: 'userJourneys',
      itemId: 'DES-JRN-001',
      title: 'Updated Journey Title',
      description: 'Updated description text',
    }).ok,
    true,
  );
  assert.equal(
    validateDecideDesignRecommendationRequest({
      specificationId: 'DES-SPEC-1',
      sectionKey: 'uxAndAccessibilityConsiderations',
      itemId: 'DES-UX-001',
      status: 'accepted',
    }).ok,
    true,
  );
  assert.equal(
    validateResolveDesignOpenQuestionRequest({
      specificationId: 'DES-SPEC-1',
      itemId: 'DES-OQ-001',
      resolved: true,
      resolutionNote: 'Confirmed flat fallback of $5.',
    }).ok,
    true,
  );

  const traceability = [
    {
      originalRequirementId: 'REQ-F-001',
      originalRequirementTitle: 'Real-time shipping estimator',
      originalRequirementCategory: 'functional' as const,
      designItemIds: ['DES-JRN-001'],
      relatedFindingIds: ['FIND-001'],
      relatedEngineeringItemIds: ['ENG-FR-001'],
      evidenceClassifications: ['confirmed_requirement' as const],
      coverageStatus: 'fully_addressed' as const,
    },
  ];
  const validDoc: DesignSpecificationDocument = {
    schemaVersion: '1.0',
    specificationId: 'DES-SPEC-page-design-1-v2-abcd1234',
    source: {
      pageId: 'page-design-1',
      pageTitle: 'Checkout Experience Redesign PRD',
      pageVersion: 2,
      extractionId: 'ext-1',
      intelligenceAnalysisId: 'intel-1',
    },
    metadata: {
      team: 'design',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      generatedAt: '2026-12-14T03:00:00.000Z',
      generationStatus: 'draft',
    },
    executiveSummary: 'Executive design summary.',
    designOverview: {
      designObjective: 'Make shipping fees transparent.',
      userProblem: 'Hidden checkout costs increase abandonment.',
      targetPersonas: [
        {
          name: 'Shopper',
          role: 'Buyer',
          evidenceClassification: 'confirmed_requirement',
        },
      ],
      primaryUxObjectives: ['Early cost clarity'],
      keyDesignConsiderations: ['Fallback state on timeout'],
    },
    userJourneys: [
      {
        id: 'DES-JRN-001',
        journeyName: 'Shipping estimation',
        title: 'Shipping estimation',
        description: 'Shopper views shipping estimates.',
        personaOrRole: 'Shopper',
        userGoal: 'Check shipping fee',
        entryPoint: 'Checkout page',
        steps: [
          {
            stepNumber: 1,
            actor: 'Shopper',
            action: 'Submit postal code',
            systemResponse: 'Render shipping rate options',
          },
        ],
        expectedOutcome: 'Options selectable',
        potentialFrictionPoints: ['Slow carrier response'],
        evidenceClassification: 'confirmed_requirement',
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: ['FIND-001'],
        sourceEvidence: [
          { quote: 'real-time shipping estimates', requirementId: 'REQ-F-001' },
        ],
      },
    ],
    screenRequirements: [],
    uiStatesAndInteractions: [],
    uxAndAccessibilityConsiderations: [],
    designDependencies: [],
    openDesignQuestions: [],
    requirementTraceability: traceability,
    traceabilitySummary: calculateDesignTraceabilitySummary(traceability),
  };

  assert.equal(validateDesignSpecificationDocument(validDoc).ok, true);

  const edited = applyEditsToDesignSpecDocument(validDoc, [
    {
      sectionKey: 'userJourneys',
      itemId: 'DES-JRN-001',
      originalTitle: 'Shipping estimation',
      originalDescription: 'Shopper views shipping estimates.',
      editedTitle: 'Postal Code Shipping Estimation',
      editedDescription: 'Shopper views tiered estimates by postal code.',
      updatedAt: '2026-12-14T03:05:00.000Z',
    },
  ]);
  assert.equal(validDoc.userJourneys[0].title, 'Shipping estimation');
  assert.equal(edited.userJourneys[0].title, 'Postal Code Shipping Estimation');
});

test('DesignSpecificationService generates traceable sections A-G, enforces guardrails, and links Engineering items', async () => {
  const page = createSamplePage();
  const extraction = createSampleExtraction();
  const intelligence = createSampleIntelligence(extraction);
  const engSpec = createSampleEngineeringSpec(extraction, intelligence);

  const service = createDesignSpecificationService({
    provider: new MockAIProvider(),
  });
  const result = await service.generateSpecification({
    page,
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    savedEngineeringSpec: engSpec,
  });

  assert.equal(result.document.metadata.team, 'design');
  assert.ok(result.document.userJourneys.length >= 1);
  assert.ok(result.document.screenRequirements.length >= 1);
  assert.ok(result.document.uiStatesAndInteractions.length >= 1);
  assert.ok(result.document.uxAndAccessibilityConsiderations.length >= 1);
  assert.ok(result.document.designDependencies.length >= 1);
  assert.ok(result.document.openDesignQuestions.length >= 1);

  for (const uxItem of result.document.uxAndAccessibilityConsiderations) {
    assert.notEqual(uxItem.evidenceClassification, 'confirmed_requirement');
  }

  const traceReq1 = result.document.requirementTraceability.find(
    (row) => row.originalRequirementId === 'REQ-F-001',
  );
  assert.ok(traceReq1);
  assert.ok(traceReq1.designItemIds.length >= 1);
  assert.deepEqual(traceReq1.relatedEngineeringItemIds, ['ENG-FR-001']);

  const customService = createDesignSpecificationService({
    provider: {
      id: 'gemini',
      model: 'gemini-test',
      isMock: false,
      async generateStructuredOutput() {
        const payload: RawDesignSpecPayload = {
          executiveSummary: 'Summary',
          designObjective: 'Objective',
          userProblem: 'Problem',
          targetPersonas: [
            {
              name: 'Enterprise Finance Auditor',
              role: 'Compliance reviewer',
              evidenceClassification: 'confirmed_requirement',
            },
          ],
          primaryUxObjectives: ['Fast estimation'],
          keyDesignConsiderations: ['Fallback state'],
          items: [
            {
              section: 'userJourneys',
              title: 'Ungrounded claim',
              description: 'Claims confirmation with invalid quote',
              evidenceClassification: 'confirmed_requirement',
              relatedRequirementIds: ['REQ-F-001', 'REQ-UNKNOWN-99'],
              relatedFindingIds: ['FIND-999'],
              relatedEngineeringItemIds: ['ENG-FR-001', 'ENG-INVALID'],
              sourceEvidence: [
                {
                  quote: 'Completely fabricated quote not in PRD',
                  requirementId: 'REQ-F-001',
                },
              ],
              steps: [
                {
                  stepNumber: 1,
                  actor: 'Shopper',
                  action: 'Open modal',
                  systemResponse: 'Show modal',
                },
              ],
            },
            {
              section: 'screenRequirements',
              title: 'Unverified custom dashboard',
              description: 'Claims confirmation with no PRD backing.',
              evidenceClassification: 'confirmed_requirement',
              relatedRequirementIds: [],
              relatedFindingIds: [],
              sourceEvidence: [
                { quote: 'Fabricated quote with zero PRD backing' },
              ],
              screenName: 'Custom Dashboard',
            },
            {
              section: 'uxAndAccessibilityConsiderations',
              title: 'Keyboard navigation',
              description: 'Support tab ordering across all inputs.',
              evidenceClassification: 'confirmed_requirement',
              relatedRequirementIds: ['REQ-F-002'],
              relatedFindingIds: [],
              sourceEvidence: [],
              uxCategory: 'keyboard_accessibility',
            },
            {
              section: 'uxAndAccessibilityConsiderations',
              title: 'Inline field error display',
              description: 'Validation errors appear inline beside invalid fields.',
              evidenceClassification: 'confirmed_requirement',
              relatedRequirementIds: ['REQ-F-002'],
              relatedFindingIds: [],
              sourceEvidence: [
                {
                  quote:
                    'Validation errors must appear inline beside invalid fields.',
                  requirementId: 'REQ-F-002',
                },
              ],
              uxCategory: 'form_usability',
            },
          ],
        };
        return {
          rawText: JSON.stringify(payload),
          parsedJson: payload,
          metadata: { provider: 'gemini', model: 'gemini-test', isMock: false },
        };
      },
    },
  });

  const guarded = await customService.generateSpecification({
    page,
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    savedEngineeringSpec: engSpec,
  });

  assert.equal(
    guarded.document.designOverview.targetPersonas[0].evidenceClassification,
    'recommended_approach',
  );
  // Fabricated quote stripped from evidence while unknown req/finding/eng IDs removed
  assert.equal(guarded.document.userJourneys[0].sourceEvidence.length, 0);
  assert.deepEqual(guarded.document.userJourneys[0].relatedRequirementIds, [
    'REQ-F-001',
  ]);
  assert.deepEqual(guarded.document.userJourneys[0].relatedFindingIds, []);
  assert.deepEqual(guarded.document.userJourneys[0].relatedEngineeringItemIds, [
    'ENG-FR-001',
  ]);
  // Ungrounded screen claim with no explicit req/clarification downgraded to recommended_approach
  assert.equal(
    guarded.document.screenRequirements[0].evidenceClassification,
    'recommended_approach',
  );
  // UX item without verified quote downgraded to recommended_approach; explicitly quoted UX requirement kept
  assert.equal(
    guarded.document.uxAndAccessibilityConsiderations[0].evidenceClassification,
    'recommended_approach',
  );
  assert.equal(
    guarded.document.uxAndAccessibilityConsiderations[1].evidenceClassification,
    'confirmed_requirement',
  );
  assert.ok(
    guarded.document.openDesignQuestions.some((q) =>
      q.relatedFindingIds.includes('FIND-001'),
    ),
  );
});

test('Design Lens persistence, review workflow, failed regeneration preservation, and cross-PRD isolation work end-to-end', async () => {
  const kvs = createInMemoryKvs();
  const analysisRepo = createAnalysisRepository(kvs);
  const intelRepo = createRequirementsIntelligenceRepository(kvs);
  const designRepo = createDesignSpecificationRepository(kvs);

  const pageB = createSamplePage('page-B', 1);
  const extA = createSampleExtraction('page-A', 2);
  const intelA = createSampleIntelligence(extA);

  await analysisRepo.save(extA);
  await intelRepo.save(intelA);

  let currentPageVersionA = 2;
  const confluence: ConfluenceService = {
    getModuleStatus: () => ({ configured: true, apiTarget: 'Confluence v2' }),
    extractContext: (ext) =>
      ext?.content?.id ? { contentId: ext.content.id, contentType: 'page' } : null,
    async getCurrentPage(ctx) {
      const id = ctx?.extension?.content?.id ?? 'page-A';
      const page =
        id === 'page-B' ? pageB : createSamplePage('page-A', currentPageVersionA);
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
    designSpecRepository: designRepo,
    queueClient: {
      async enqueue(payload: AnalysisQueuePayload) {
        enqueued.push(payload);
        return `job-${enqueued.length}`;
      },
    },
  };

  const ctxA: ForgeResolverContext = {
    extension: { content: { id: 'page-A', type: 'page' } },
    accountId: 'designer-1',
  };

  const triggerRes = await resolveGenerateDesignSpec(ctxA, { pageId: 'page-A' }, deps);
  assert.equal(triggerRes.ok, true);
  assert.equal(triggerRes.status, 'pending');
  assert.equal(enqueued.length, 1);

  const dupRes = await resolveGenerateDesignSpec(ctxA, { pageId: 'page-A' }, deps);
  assert.equal(dupRes.ok, true);
  assert.equal(dupRes.status, 'pending');
  assert.equal(enqueued.length, 1);

  await processAnalysisJob(enqueued[0], {
    repository: analysisRepo,
    intelligenceRepository: intelRepo,
    designSpecRepository: designRepo,
    designSpecService: createDesignSpecificationService({
      provider: new MockAIProvider(),
    }),
  });

  const savedRes = await resolveSavedDesignSpec(ctxA, deps, { pageId: 'page-A' });
  assert.equal(savedRes.ok, true);
  assert.ok(savedRes.specification);
  const firstSpec = savedRes.specification;

  const ctxB: ForgeResolverContext = {
    extension: { content: { id: 'page-B', type: 'page' } },
    accountId: 'designer-2',
  };
  const savedB = await resolveSavedDesignSpec(ctxB, deps, { pageId: 'page-B' });
  assert.equal(savedB.ok, true);
  assert.equal(savedB.specification, null);

  const firstJourney = firstSpec.editedSpecification.userJourneys[0];
  const editRes = await resolveEditDesignSpecItem(
    ctxA,
    {
      pageId: 'page-A',
      specificationId: firstSpec.specificationId,
      sectionKey: 'userJourneys',
      itemId: firstJourney.id,
      title: 'Edited Checkout Shipping Journey',
      description: 'Refined user journey flow after design critique.',
    },
    deps,
  );
  assert.equal(editRes.ok, true);
  assert.equal(
    editRes.specification.editedSpecification.userJourneys[0].title,
    'Edited Checkout Shipping Journey',
  );

  const firstUx = firstSpec.editedSpecification.uxAndAccessibilityConsiderations[0];
  if (firstUx) {
    const recRes = await resolveDecideDesignRecommendation(
      ctxA,
      {
        pageId: 'page-A',
        specificationId: firstSpec.specificationId,
        sectionKey: 'uxAndAccessibilityConsiderations',
        itemId: firstUx.id,
        status: 'accepted',
        note: 'Adopt in v1.',
      },
      deps,
    );
    assert.equal(recRes.ok, true);
    assert.equal(recRes.specification.recommendationDecisions[0].status, 'accepted');
  }

  const firstOq = firstSpec.editedSpecification.openDesignQuestions[0];
  if (firstOq) {
    const oqRes = await resolveResolveDesignOpenQuestion(
      ctxA,
      {
        pageId: 'page-A',
        specificationId: firstSpec.specificationId,
        itemId: firstOq.id,
        resolved: true,
        resolutionNote: 'Show $5 fallback estimate.',
      },
      deps,
    );
    assert.equal(oqRes.ok, true);
    assert.equal(
      oqRes.specification.editedSpecification.openDesignQuestions[0].resolved,
      true,
    );
  }

  const approveRes = await resolveUpdateDesignSpecReview(
    ctxA,
    {
      pageId: 'page-A',
      specificationId: firstSpec.specificationId,
      status: 'approved',
      reviewNotes: 'Signed off by Product Design.',
    },
    deps,
  );
  assert.equal(approveRes.ok, true);
  assert.equal(approveRes.specification.review.status, 'approved');

  const regenPayload: AnalysisQueuePayload = {
    jobType: 'design_spec',
    jobRunId: 'job-fail-regen',
    pageId: 'page-A',
    pageVersion: 2,
    extractionId: intelA.source.extractionId,
    intelligenceAnalysisId: intelA.analysisId,
  };
  await designRepo.saveJobInput('job-fail-regen', {
    page: createSamplePage('page-A', 2),
    expectedPageVersion: 2,
    expectedExtractionId: intelA.source.extractionId,
    expectedIntelligenceAnalysisId: intelA.analysisId,
  });
  await designRepo.saveJob({
    jobRunId: 'job-fail-regen',
    pageId: 'page-A',
    pageVersion: 2,
    extractionId: intelA.source.extractionId,
    intelligenceAnalysisId: intelA.analysisId,
    status: 'pending',
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  await processAnalysisJob(regenPayload, {
    repository: analysisRepo,
    intelligenceRepository: intelRepo,
    designSpecRepository: designRepo,
    designSpecService: createDesignSpecificationService({
      provider: {
        id: 'gemini',
        model: 'gemini-fail',
        isMock: false,
        async generateStructuredOutput() {
          throw new Error('Simulated AI outage');
        },
      },
    }),
  });

  const jobStatusAfterFail = await resolveDesignSpecStatus(
    ctxA,
    deps,
    { pageId: 'page-A' },
  );
  assert.equal(jobStatusAfterFail.ok, true);
  assert.equal(jobStatusAfterFail.job?.status, 'failed');

  const preserved = await resolveGetDesignSpecVersion(
    ctxA,
    { pageId: 'page-A', specificationId: firstSpec.specificationId },
    deps,
  );
  assert.equal(preserved.ok, true);
  assert.equal(preserved.specification?.review.status, 'approved');
  assert.equal(
    preserved.specification?.editedSpecification.userJourneys[0].title,
    'Edited Checkout Shipping Journey',
  );

  currentPageVersionA = 3;
  const staleCheck = await resolveSavedDesignSpec(ctxA, deps, { pageId: 'page-A' });
  assert.equal(staleCheck.ok, true);
  assert.ok(staleCheck.specification);
  assert.notEqual(staleCheck.specification.pageVersion, currentPageVersionA);
});
