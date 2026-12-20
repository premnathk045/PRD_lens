import assert from 'node:assert/strict';
import test from 'node:test';
import { deriveExtractionId } from '../src/backend/ai/services/RequirementsIntelligenceService';
import {
  handleAssessPrdChangeImpact,
  handleAssessPrdReadiness,
  handleGetPrdWorkspaceContext,
  handleGetTraceabilityGaps,
  handlePrepareJiraDeliveryPlan,
  type RovoActionDependencies,
} from '../src/backend/rovo/rovoActionHandlers';
import type { ConfluenceService } from '../src/backend/services/confluenceService';
import type { JiraService } from '../src/backend/services/jiraService';
import type {
  ConfluencePageData,
  ConfluencePublicationRecord,
  DeliveryPlanDocument,
  EngineeringReviewStatus,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredJiraChangeImpactSnapshot,
  StoredJiraIssueMappingRecord,
  StoredJiraProjectAssociation,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
} from '../src/shared/types';

function makePage(version = 2, isEmpty = false): ConfluencePageData {
  return {
    id: '123456',
    title: 'Checkout Redesign PRD',
    status: 'current',
    contentType: 'page',
    space: { id: 'SP1', key: 'PROD', name: 'Product' },
    version: { number: version, createdAt: '2026-12-19T10:00:00.000Z' },
    webUrl: 'https://example.atlassian.net/wiki/spaces/PROD/pages/123456',
    body: {
      representation: 'storage',
      rawValue: isEmpty ? '' : '<p>Body</p>',
      isEmpty,
      blocks: [],
      plainText: isEmpty ? '' : 'Body',
    },
    retrievedAt: '2026-12-20T10:00:00.000Z',
  };
}

function makeExtraction(pageVersion = 2): StoredPrdAnalysis {
  return {
    pageId: '123456',
    pageTitle: 'Checkout Redesign PRD',
    spaceId: 'SP1',
    pageVersion,
    schemaVersion: '1.0',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    isMock: false,
    analyzedAt: '2026-12-19T11:00:00.000Z',
    extraction: {
      schemaVersion: '1.0',
      source: {
        pageId: '123456',
        pageTitle: 'Checkout Redesign PRD',
        spaceId: 'SP1',
        pageVersion,
      },
      executiveSummary: 'Checkout redesign summary',
      problemStatement: 'Checkout takes too long.',
      objectives: [],
      personas: [],
      requirements: [
        {
          id: 'REQ-F-001',
          type: 'functional',
          title: 'Support saved cards at checkout',
          description: 'Customers can select a saved card.',
          sourceEvidence: { quote: 'Select saved cards.', section: 'Payments' },
          evidenceClassification: 'explicit',
          priority: 'high',
          confidence: 'high',
        },
        {
          id: 'REQ-F-002',
          type: 'functional',
          title: 'Show order summary before confirm',
          description: 'Show line items and taxes.',
          sourceEvidence: { quote: 'Show order summary.', section: 'Checkout' },
          evidenceClassification: 'inferred',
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

function makeIntelligence(
  extraction: StoredPrdAnalysis,
  options: {
    findings?: StoredRequirementsIntelligence['findings'];
  } = {},
): StoredRequirementsIntelligence {
  const extractionId = deriveExtractionId(extraction);
  const findings = options.findings ?? [];
  return {
    analysisId: 'INT-123456-V1',
    pageTitle: 'Checkout Redesign PRD',
    spaceId: 'SP1',
    schemaVersion: '1.0',
    source: {
      pageId: '123456',
      pageVersion: extraction.pageVersion,
      extractionId,
    },
    analysisSummary: {
      overview: 'Overview',
      totalFindings: findings.length,
      criticalFindings: findings.filter((f) => f.severity === 'critical').length,
      highFindings: findings.filter((f) => f.severity === 'high').length,
      mediumFindings: findings.filter((f) => f.severity === 'medium').length,
      lowFindings: findings.filter((f) => f.severity === 'low').length,
    },
    categorySummary: {
      missing_requirements: findings.filter((f) => f.category === 'missing_requirement').length,
      ambiguities: findings.filter((f) => f.category === 'ambiguity').length,
      conflicts: findings.filter((f) => f.category === 'conflict').length,
      incomplete_acceptance_criteria: findings.filter(
        (f) => f.category === 'incomplete_acceptance_criteria',
      ).length,
      unanswered_questions: findings.filter((f) => f.category === 'unanswered_question').length,
      risks: findings.filter((f) => f.category === 'risk').length,
    },
    findings,
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    isMock: false,
    generatedAt: '2026-12-19T12:00:00.000Z',
  };
}

function makeEngSpec(
  extraction: StoredPrdAnalysis,
  intelligence: StoredRequirementsIntelligence,
  reviewStatus: EngineeringReviewStatus = 'approved',
  pageVersionOverride?: number,
): StoredEngineeringSpecification {
  const pageVersion = pageVersionOverride ?? extraction.pageVersion;
  return {
    specificationId: 'ENG-1',
    pageId: '123456',
    pageTitle: 'Checkout Redesign PRD',
    spaceId: 'SP1',
    pageVersion,
    extractionId: deriveExtractionId(extraction),
    intelligenceAnalysisId: intelligence.analysisId,
    schemaVersion: '1.0',
    originalSpecification: {} as StoredEngineeringSpecification['originalSpecification'],
    editedSpecification: {
      schemaVersion: '1.0',
      executiveSummary: 'Eng summary',
      engineeringObjectives: [],
      functionalRequirements: [
        {
          id: 'ENG-FR-001',
          title: 'Saved card tokenization API',
          description: 'API endpoint for saved cards.',
          rationale: 'Supports REQ-F-001.',
          evidenceClassification: 'confirmed_requirement',
          priority: 'high',
          relatedRequirementIds: ['REQ-F-001'],
          relatedFindingIds: [],
          sourceEvidence: [],
          clarificationIds: [],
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
    } as unknown as StoredEngineeringSpecification['editedSpecification'],
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [
      {
        id: 'CLR-1',
        title: 'Card vault provider',
        question: 'Which vault handles tokens?',
        answer: 'Existing PCI vault.',
        approvalStatus: 'approved',
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: [],
        createdAt: '2026-12-19T12:10:00.000Z',
        updatedAt: '2026-12-19T12:15:00.000Z',
      },
    ],
    review: {
      status: reviewStatus,
      lastModifiedAt: '2026-12-19T13:00:00.000Z',
    },
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    isMock: false,
    generatedAt: '2026-12-19T12:05:00.000Z',
    lastUpdatedAt: '2026-12-19T13:00:00.000Z',
    acknowledgedUnresolvedRisks: false,
  };
}

function makeDesignSpec(
  extraction: StoredPrdAnalysis,
  intelligence: StoredRequirementsIntelligence,
  reviewStatus: EngineeringReviewStatus = 'approved',
): StoredDesignSpecification {
  return {
    specificationId: 'DES-1',
    specificationVersion: 1,
    pageId: '123456',
    pageTitle: 'Checkout Redesign PRD',
    spaceId: 'SP1',
    pageVersion: extraction.pageVersion,
    extractionId: deriveExtractionId(extraction),
    intelligenceAnalysisId: intelligence.analysisId,
    engineeringSpecificationId: 'ENG-1',
    schemaVersion: '1.0',
    originalSpecification: {} as StoredDesignSpecification['originalSpecification'],
    editedSpecification: {
      schemaVersion: '1.0',
      executiveSummary: 'Design summary',
      userJourneys: [],
      screenRequirements: [],
      uiStatesAndInteractions: [],
      uxAndAccessibilityConsiderations: [],
      designDependencies: [],
      openDesignQuestions: [],
    } as unknown as StoredDesignSpecification['editedSpecification'],
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: { status: reviewStatus, lastModifiedAt: '2026-12-19T13:00:00.000Z' },
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    isMock: false,
    generatedAt: '2026-12-19T12:10:00.000Z',
    lastUpdatedAt: '2026-12-19T13:00:00.000Z',
  };
}

function makeQaSpec(
  extraction: StoredPrdAnalysis,
  intelligence: StoredRequirementsIntelligence,
  reviewStatus: EngineeringReviewStatus = 'approved',
  coverReq2 = false,
): StoredQaSpecification {
  return {
    specificationId: 'QA-1',
    specificationVersion: 1,
    pageId: '123456',
    pageTitle: 'Checkout Redesign PRD',
    spaceId: 'SP1',
    pageVersion: extraction.pageVersion,
    extractionId: deriveExtractionId(extraction),
    intelligenceAnalysisId: intelligence.analysisId,
    engineeringSpecificationId: 'ENG-1',
    schemaVersion: '1.0',
    originalSpecification: {} as StoredQaSpecification['originalSpecification'],
    editedSpecification: {
      schemaVersion: '1.0',
      executiveSummary: 'QA summary',
      acceptanceCriteria: [
        {
          id: 'QA-AC-001',
          title: 'Saved card selection succeeds',
          description: 'Verify saved card flow.',
          rationale: 'Covers REQ-F-001.',
          evidenceClassification: 'confirmed_requirement',
          priority: 'high',
          relatedRequirementIds: coverReq2 ? ['REQ-F-001', 'REQ-F-002'] : ['REQ-F-001'],
          relatedFindingIds: [],
          sourceEvidence: [],
          clarificationIds: [],
        },
      ],
      functionalTestScenarios: [],
      edgeCasesAndNegativeTests: [],
      validationAndErrorHandling: [],
      nonFunctionalTesting: [],
      regressionTesting: [],
      openQaQuestions: [],
    } as unknown as StoredQaSpecification['editedSpecification'],
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: { status: reviewStatus, lastModifiedAt: '2026-12-19T13:00:00.000Z' },
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    isMock: false,
    generatedAt: '2026-12-19T12:15:00.000Z',
    lastUpdatedAt: '2026-12-19T13:00:00.000Z',
  };
}

function makePub(
  lens: 'engineering' | 'design' | 'qa',
  specId: string,
  published = true,
): ConfluencePublicationRecord {
  return {
    publicationId: `PUB-${lens}`,
    lens,
    sourcePageId: '123456',
    sourcePageTitle: 'Checkout Redesign PRD',
    sourcePageVersion: 2,
    sourceSpaceId: 'SP1',
    specificationId: specId,
    specificationVersion: 1,
    extractionId: 'EXT-1',
    intelligenceAnalysisId: 'INT-123456-V1',
    originalSpecificationGeneratedAt: '2026-12-19T12:00:00.000Z',
    approvedSpecificationUpdatedAt: '2026-12-19T13:00:00.000Z',
    publicationStatus: published ? 'published' : 'not_published',
    publishedPageTitle: `[PRD Lenses] ${lens}`,
    ...(published
      ? {
          publishedPageId: `999-${lens}`,
          publishedPageUrl: `https://example.atlassian.net/wiki/pages/999-${lens}`,
          publishedPageVersion: 1,
        }
      : {}),
    lastUpdatedAt: '2026-12-19T14:00:00.000Z',
  } as unknown as ConfluencePublicationRecord;
}

function makeAssociation(): StoredJiraProjectAssociation {
  return {
    schemaVersion: '1.0',
    pageId: '123456',
    pageTitle: 'Checkout Redesign PRD',
    siteUrl: 'https://example.atlassian.net',
    siteName: 'example.atlassian.net',
    projectId: '10001',
    projectKey: 'CHK',
    projectName: 'Checkout',
    projectTypeKey: 'software',
    issueTypeMapping: {},
    permissions: { canBrowse: true, canCreateIssues: true, canEditIssues: true, canLinkIssues: true },
    connectedAt: '2026-12-19T12:00:00.000Z',
    updatedAt: '2026-12-19T12:00:00.000Z',
  } as unknown as StoredJiraProjectAssociation;
}

function makePlan(
  extraction: StoredPrdAnalysis,
  intelligence: StoredRequirementsIntelligence,
  pageVersionOverride?: number,
): DeliveryPlanDocument {
  const pageVersion = pageVersionOverride ?? extraction.pageVersion;
  return {
    schemaVersion: '1.0',
    deliveryPlanId: 'PLAN-1',
    version: 1,
    pageId: '123456',
    pageTitle: 'Checkout Redesign PRD',
    spaceId: 'SP1',
    pageVersion,
    extractionId: deriveExtractionId(extraction),
    intelligenceAnalysisId: intelligence.analysisId,
    projectAssociation: {
      projectId: '10001',
      projectKey: 'CHK',
      projectName: 'Checkout',
      siteUrl: 'https://example.atlassian.net',
    },
    sourceSpecs: {
      engineering: { lens: 'engineering', included: true, specificationId: 'ENG-1', reviewStatus: 'approved', isStale: false, approvedAt: '2026-12-19T13:00:00.000Z' },
      design: { lens: 'design', included: true, specificationId: 'DES-1', reviewStatus: 'approved', isStale: false, approvedAt: '2026-12-19T13:00:00.000Z' },
      qa: { lens: 'qa', included: true, specificationId: 'QA-1', reviewStatus: 'approved', isStale: false, approvedAt: '2026-12-19T13:00:00.000Z' },
    },
    includedLenses: ['engineering', 'design', 'qa'],
    relevantFindingIds: [],
    approvedClarificationIds: ['CLR-1'],
    executiveSummary: 'Delivery plan summary',
    deduplicationNotes: [],
    unresolvedQuestions: [],
    workItems: [
      {
        workItemId: 'WI-1',
        summary: 'Implement saved card API',
        description: 'Build API for saved cards.',
        acceptanceCriteria: ['Saved cards load'],
        workItemKind: 'story',
        proposedIssueTypeId: '10001',
        proposedIssueTypeName: 'Story',
        parentWorkItemId: null,
        responsibleTeam: 'engineering',
        priority: 'High',
        labels: [],
        sourceRequirementIds: ['REQ-F-001'],
        sourceFindingIds: [],
        sourceSpecRefs: [{ lens: 'engineering', specificationId: 'ENG-1', itemIds: ['ENG-FR-001'], sectionKeys: ['functionalRequirements'] }],
        dependencyWorkItemIds: ['WI-2'],
        evidenceClassification: 'confirmed_requirement',
        aiRationale: 'Maps directly to ENG-FR-001.',
        reviewStatus: 'pending_review',
        validationErrors: [],
        validationWarnings: [],
        jiraCreationStatus: 'created',
        jiraIssueKey: 'CHK-101',
        jiraIssueId: '20101',
        jiraIssueUrl: 'https://example.atlassian.net/browse/CHK-101',
      } as unknown as DeliveryPlanDocument['workItems'][number],
      {
        workItemId: 'WI-2',
        summary: 'Verify saved card vault config',
        description: 'Confirm PCI vault credentials.',
        acceptanceCriteria: ['Vault verified'],
        workItemKind: 'task',
        proposedIssueTypeId: '10002',
        proposedIssueTypeName: 'Task',
        parentWorkItemId: null,
        responsibleTeam: 'engineering',
        priority: 'Medium',
        labels: [],
        sourceRequirementIds: ['REQ-F-001'],
        sourceFindingIds: [],
        sourceSpecRefs: [],
        dependencyWorkItemIds: [],
        evidenceClassification: 'confirmed_requirement',
        aiRationale: 'Prerequisite for WI-1.',
        reviewStatus: 'pending_review',
        validationErrors: [],
        validationWarnings: [],
        jiraCreationStatus: 'not_created',
      } as unknown as DeliveryPlanDocument['workItems'][number],
    ],
    requirementCoverage: [
      {
        requirementId: 'REQ-F-001',
        requirementTitle: 'Support saved cards at checkout',
        linkedWorkItemIds: ['WI-1', 'WI-2'],
        status: 'covered',
      } as unknown as DeliveryPlanDocument['requirementCoverage'][number],
      {
        requirementId: 'REQ-F-002',
        requirementTitle: 'Show order summary before confirm',
        linkedWorkItemIds: [],
        status: 'not_covered',
      } as unknown as DeliveryPlanDocument['requirementCoverage'][number],
    ],
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    isMock: false,
    generatedAt: '2026-12-19T14:00:00.000Z',
    lastUpdatedAt: '2026-12-19T14:00:00.000Z',
    planStatus: 'draft',
    validationSummary: {
      totalItems: 2,
      draftCount: 2,
      approvedCount: 0,
      excludedCount: 0,
      createdCount: 1,
      failedCount: 0,
      invalidCount: 0,
      duplicatesMergedCount: 0,
      removedUnknownRequirementIdsCount: 0,
    },
  } as DeliveryPlanDocument;
}

function makeDeps(overrides: {
  pageResult?: Awaited<ReturnType<ConfluenceService['getCurrentPage']>>;
  extraction?: StoredPrdAnalysis | null;
  intelligence?: StoredRequirementsIntelligence | null;
  engSpec?: StoredEngineeringSpecification | null;
  designSpec?: StoredDesignSpecification | null;
  qaSpec?: StoredQaSpecification | null;
  engPub?: ConfluencePublicationRecord | null;
  designPub?: ConfluencePublicationRecord | null;
  qaPub?: ConfluencePublicationRecord | null;
  jiraAssociation?: StoredJiraProjectAssociation | null;
  deliveryPlan?: DeliveryPlanDocument | null;
  jiraMappings?: StoredJiraIssueMappingRecord[];
  impactSnapshot?: StoredJiraChangeImpactSnapshot | null;
  failKeys?: Set<string>;
  includeJobData?: boolean;
  jiraProjectResult?: Awaited<ReturnType<JiraService['getProject']>>;
  generatePlanResult?: Awaited<ReturnType<NonNullable<RovoActionDependencies['planService']>['generatePlan']>>;
}) {
  const reads: string[] = [];
  const failKeys = overrides.failKeys ?? new Set<string>();
  const track = async <T>(key: string, value: T): Promise<T> => {
    reads.push(key);
    if (failKeys.has(key)) {
      throw new Error(`Simulated failure reading ${key}`);
    }
    return value;
  };

  const confluence: ConfluenceService = {
    getModuleStatus: () => ({ configured: true, apiTarget: 'test' }),
    extractContext: (ext, meta) => ({
      contentId: ext?.content?.id,
      contentType: ext?.content?.type,
      spaceId: ext?.space?.id,
      spaceKey: ext?.space?.key,
      siteUrl: meta?.siteUrl,
      moduleKey: meta?.moduleKey,
    }),
    getCurrentPage: async () =>
      overrides.pageResult ?? {
        ok: true,
        page: makePage(2),
        context: { contentId: '123456', contentType: 'page' },
      },
  };

  const jira: Pick<JiraService, 'getProject'> = {
    getProject: async () =>
      overrides.jiraProjectResult ?? {
        ok: true,
        project: { id: '10001', key: 'CHK', name: 'Checkout', projectTypeKey: 'software' },
        fallbackIssueTypes: [],
      },
  };

  const deps: RovoActionDependencies = {
    confluence,
    jira: jira as JiraService,
    projectRepo: {
      getByPageId: () => track('jira:project', overrides.jiraAssociation ?? null),
    },
    repos: {
      extractionRepository: {
        getByPageId: () => track('extraction', overrides.extraction ?? null),
        getJobByPageId: () => track('job:extraction', null),
      },
      intelligenceRepository: {
        getLatestByPageId: () => track('intelligence', overrides.intelligence ?? null),
        getJobByPageId: () => track('job:intelligence', null),
      },
      engineeringSpecRepository: {
        getLatestByPageId: (_id, opts) => {
          assert.equal(opts?.includeOriginal, false);
          return track('spec:engineering', overrides.engSpec ?? null);
        },
        getJobByPageId: () => track('job:engineering', null),
      },
      designSpecRepository: {
        getLatestByPageId: (_id, opts) => {
          assert.equal(opts?.includeOriginal, false);
          return track('spec:design', overrides.designSpec ?? null);
        },
        getJobByPageId: () => track('job:design', null),
      },
      qaSpecRepository: {
        getLatestByPageId: (_id, opts) => {
          assert.equal(opts?.includeOriginal, false);
          return track('spec:qa', overrides.qaSpec ?? null);
        },
        getJobByPageId: () => track('job:qa', null),
      },
      publicationRepository: {
        getByPageId: (_id, lens) =>
          track(
            `pub:${lens}`,
            lens === 'engineering'
              ? overrides.engPub ?? null
              : lens === 'design'
                ? overrides.designPub ?? null
                : overrides.qaPub ?? null,
          ),
      },
      jiraProjectRepository: {
        getByPageId: () => track('jira:project', overrides.jiraAssociation ?? null),
      },
      deliveryPlanRepository: {
        getLatestByPageId: () => track('jira:plan', overrides.deliveryPlan ?? null),
        getJobByPageId: () => track('job:plan', null),
      },
      jiraIssueMappingRepository: {
        listByPageId: () => track('jira:mappings', overrides.jiraMappings ?? []),
      },
      jiraSyncRepository: {
        getImpactSnapshot: () => track('jira:impact', overrides.impactSnapshot ?? null),
      },
    },
    ...(overrides.generatePlanResult
      ? {
          planService: {
            generatePlan: async (_page, _ctx, req) => {
              assert.equal(req?.allowPartialSpecs, false);
              return overrides.generatePlanResult!;
            },
          },
        }
      : {}),
  };

  return { deps, reads };
}

test('auth guard rejects missing, invalid, and unauthorized PRDs with zero KVS reads', async () => {
  const { deps, reads } = makeDeps({});
  const missing = await handleGetPrdWorkspaceContext({}, {});
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.error.code, 'MISSING_PAGE_ID');
  assert.equal(reads.length, 0);

  const invalid = await handleGetPrdWorkspaceContext({ pageId: 'not-a-page-id' }, {}, deps);
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.error.code, 'INVALID_PAGE_ID');
  assert.equal(reads.length, 0);

  const deniedSetup = makeDeps({
    pageResult: {
      ok: false,
      context: null,
      error: {
        code: 'PERMISSION_DENIED',
        httpStatus: 403,
        message: 'Forbidden',
        retryable: false,
      },
    },
  });
  const denied = await handleAssessPrdReadiness({ pageId: '123456' }, {}, deniedSetup.deps);
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.error.code, 'PERMISSION_DENIED');
  assert.equal(deniedSetup.reads.length, 0);
});

test('Action A returns compact overview with exactly 12 KVS reads and accepts Confluence URLs', async () => {
  const extraction = makeExtraction(2);
  const intelligence = makeIntelligence(extraction, {
    findings: [
      {
        id: 'F-001',
        category: 'missing_requirement',
        title: 'Missing refund rule',
        description: 'Refund flow unspecified.',
        whyItMatters: 'High financial risk.',
        severity: 'critical',
        confidence: 'high',
        status: 'open',
        relatedRequirementIds: ['REQ-F-001'],
        sourceEvidence: [],
        impact: 'Blocks checkout.',
        recommendation: 'Define refund rule.',
        clarificationQuestion: 'How are refunds processed?',
      },
    ],
  });
  const { deps, reads } = makeDeps({
    extraction,
    intelligence,
    engSpec: makeEngSpec(extraction, intelligence, 'approved'),
    designSpec: makeDesignSpec(extraction, intelligence, 'approved'),
    qaSpec: makeQaSpec(extraction, intelligence, 'approved'),
    engPub: makePub('engineering', 'ENG-1', true),
    designPub: makePub('design', 'DES-1', false),
    qaPub: makePub('qa', 'QA-1', true),
    jiraAssociation: makeAssociation(),
    deliveryPlan: makePlan(extraction, intelligence),
  });

  const res = await handleGetPrdWorkspaceContext(
    { pageId: 'https://example.atlassian.net/wiki/spaces/PROD/pages/123456/Checkout' },
    {},
    deps,
  );
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(reads.length, 12);
  assert.equal(res.prd.pageId, '123456');
  assert.equal(res.intelligence.criticalOpenFindings, 1);
  assert.equal(res.teamSpecs.design.publicationStatus, 'not_published');
  assert.equal(res.jira.projectKey, 'CHK');
  assert.equal(res.traceabilitySummary.partially_mapped, 1);
  assert.equal(res.traceabilitySummary.not_mapped, 1);
  // Ensure full raw body / secrets are never present.
  assert.equal(JSON.stringify(res).includes('rawValue'), false);
});

test('Action B classifies readiness categorically using 18 KVS reads and no numeric score', async () => {
  const extraction = makeExtraction(2);
  const intelligence = makeIntelligence(extraction, {
    findings: [
      {
        id: 'F-CRIT',
        category: 'conflict',
        title: 'Conflicting timeout requirements',
        description: 'Section A says 2s, Section B says 10s.',
        whyItMatters: 'SLA mismatch.',
        severity: 'critical',
        confidence: 'high',
        status: 'open',
        relatedRequirementIds: ['REQ-F-001'],
        sourceEvidence: [],
        impact: 'Architecture ambiguity.',
        recommendation: 'Confirm target SLA.',
        clarificationQuestion: 'Which SLA applies?',
      },
    ],
  });
  const blockedSetup = makeDeps({
    extraction,
    intelligence,
    engSpec: makeEngSpec(extraction, intelligence, 'approved'),
    designSpec: makeDesignSpec(extraction, intelligence, 'draft'),
    qaSpec: null,
  });

  const blockedRes = await handleAssessPrdReadiness({ pageId: '123456' }, {}, blockedSetup.deps);
  assert.equal(blockedRes.ok, true);
  if (!blockedRes.ok) return;

  assert.equal(blockedSetup.reads.length, 18);
  assert.equal(blockedRes.assessment.classification, 'blocked');
  assert.ok(blockedRes.assessment.blockers.some((b) => b.sourceRef === 'F-CRIT'));
  assert.equal(blockedRes.assessment.teamReadiness.qa.classification, 'blocked');
  assert.equal(blockedRes.assessment.teamReadiness.design.classification, 'conditionally_ready');
  assert.equal('score' in blockedRes.assessment, false);

  // Clean ready case (all approved, published, QA covers all reqs, no open findings)
  const readySetup = makeDeps({
    extraction,
    intelligence: makeIntelligence(extraction, { findings: [] }),
    engSpec: makeEngSpec(extraction, makeIntelligence(extraction, { findings: [] }), 'approved'),
    designSpec: makeDesignSpec(extraction, makeIntelligence(extraction, { findings: [] }), 'approved'),
    qaSpec: makeQaSpec(extraction, makeIntelligence(extraction, { findings: [] }), 'approved', true),
    engPub: makePub('engineering', 'ENG-1', true),
    designPub: makePub('design', 'DES-1', true),
    qaPub: makePub('qa', 'QA-1', true),
    jiraAssociation: makeAssociation(),
    deliveryPlan: makePlan(extraction, makeIntelligence(extraction, { findings: [] })),
  });
  const readyRes = await handleAssessPrdReadiness({ pageId: '123456' }, {}, readySetup.deps);
  assert.equal(readyRes.ok, true);
  if (!readyRes.ok) return;
  assert.ok(
    readyRes.assessment.classification === 'conditionally_ready' ||
      readyRes.assessment.classification === 'ready',
  );
});

test('Action C preserves coverage states and distinguishes unavailable storage stages from real gaps', async () => {
  const extraction = makeExtraction(2);
  const intelligence = makeIntelligence(extraction);
  const { deps, reads } = makeDeps({
    extraction,
    intelligence,
    engSpec: makeEngSpec(extraction, intelligence, 'approved'),
    designSpec: makeDesignSpec(extraction, intelligence, 'approved'),
    qaSpec: null,
    failKeys: new Set(['spec:qa']),
    jiraAssociation: makeAssociation(),
    deliveryPlan: makePlan(extraction, intelligence),
    jiraMappings: [
      {
        schemaVersion: '1.0',
        pageId: '123456',
        deliveryPlanId: 'PLAN-0',
        workItemId: 'WI-ORPHAN',
        jiraIssueId: '20999',
        jiraIssueKey: 'CHK-999',
        jiraProjectId: '10001',
        jiraProjectKey: 'CHK',
        jiraIssueUrl: 'https://example.atlassian.net/browse/CHK-999',
        summary: 'Unlinked legacy task',
        issueTypeName: 'Task',
        responsibleTeam: 'engineering',
        priority: 'low',
        sourceRequirementIds: [],
        sourceSpecRefs: [],
        mappingStatus: 'created',
        createdAt: '2026-12-18T10:00:00.000Z',
      } as StoredJiraIssueMappingRecord,
    ],
  });

  const res = await handleGetTraceabilityGaps({ pageId: '123456' }, {}, deps);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(reads.length, 12);
  assert.equal(res.isPartial, true);
  assert.ok(res.unavailableStages.some((s) => s.key === 'spec:qa'));
  // Because spec:qa failed to load, do NOT report missingQaCoverage as confirmed lack of coverage.
  assert.equal(res.missingQaCoverage.totalCount, 0);
  assert.equal(res.coverageStateCounts.partially_mapped, 1);
  assert.equal(res.coverageStateCounts.not_mapped, 1);
  assert.equal(res.jiraIssuesWithoutRequirements.totalCount, 1);
  assert.equal(res.jiraIssuesWithoutRequirements.items[0].jiraIssueKey, 'CHK-999');
});

test('Action D is read-only, flags active Jira work, and discloses missing historical version diffs', async () => {
  const oldExtraction = makeExtraction(1);
  const intelligence = makeIntelligence(oldExtraction);
  const staleEng = makeEngSpec(oldExtraction, intelligence, 'approved', 1);
  const plan = makePlan(oldExtraction, intelligence, 1);
  const { deps, reads } = makeDeps({
    pageResult: {
      ok: true,
      page: makePage(3),
      context: { contentId: '123456', contentType: 'page' },
    },
    extraction: oldExtraction,
    intelligence,
    engSpec: staleEng,
    deliveryPlan: plan,
    jiraMappings: [
      {
        schemaVersion: '1.0',
        pageId: '123456',
        deliveryPlanId: 'PLAN-1',
        workItemId: 'WI-1',
        jiraIssueId: '20101',
        jiraIssueKey: 'CHK-101',
        jiraProjectId: '10001',
        jiraProjectKey: 'CHK',
        jiraIssueUrl: 'https://example.atlassian.net/browse/CHK-101',
        summary: 'Implement saved card API',
        issueTypeName: 'Story',
        responsibleTeam: 'engineering',
        priority: 'high',
        sourceRequirementIds: ['REQ-F-001'],
        sourceSpecRefs: [],
        mappingStatus: 'created',
        jiraStatus: 'In Progress',
        jiraStatusCategory: 'indeterminate',
        createdAt: '2026-12-19T14:00:00.000Z',
      } as StoredJiraIssueMappingRecord,
    ],
  });

  const res = await handleAssessPrdChangeImpact({ pageId: '123456', sourceVersion: 2 }, {}, deps);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(reads.length, 12);
  assert.equal(res.readOnly, true);
  assert.equal(res.baselineInfo.historicalDiffAvailable, false);
  assert.ok(res.baselineInfo.limitations.some((l) => l.includes('v2')));
  assert.ok(res.confirmedSourceChanges.some((c) => c.sourceType === 'prd'));
  assert.equal(res.potentialDownstreamImpact.potentiallyAffectedSpecs[0].isStale, true);
  assert.ok(
    res.potentialDownstreamImpact.potentiallyAffectedJiraIssues.items[0].activeOrTerminalWarning,
  );
});

test('Action E enforces Jira access, blocks missing specs, queues draft plan, and never creates Jira issues', async () => {
  // 1. Missing Jira project association -> blocked
  const noProj = makeDeps({ jiraAssociation: null });
  const r1 = await handlePrepareJiraDeliveryPlan({ pageId: '123456' }, {}, noProj.deps);
  assert.equal(r1.ok, true);
  if (r1.ok) {
    assert.equal(r1.status, 'blocked');
    assert.equal(r1.jiraIssuesCreated, false);
    assert.equal(r1.blockers[0].code, 'JIRA_PROJECT_REQUIRED');
  }

  // 2. Live Jira project permission denied -> error
  const deniedJira = makeDeps({
    jiraAssociation: makeAssociation(),
    jiraProjectResult: {
      ok: false,
      error: {
        code: 'PERMISSION_DENIED',
        httpStatus: 403,
        message: 'Forbidden',
        retryable: false,
      },
    },
  });
  const r2 = await handlePrepareJiraDeliveryPlan({ pageId: '123456' }, {}, deniedJira.deps);
  assert.equal(r2.ok, false);
  if (!r2.ok) assert.equal(r2.error.code, 'PERMISSION_DENIED');

  // 3. Unapproved spec -> blocked with unavailableLenses
  const unapproved = makeDeps({
    jiraAssociation: makeAssociation(),
    generatePlanResult: {
      ok: false,
      error: {
        code: 'APPROVED_SPECS_REQUIRED',
        retryable: false,
        message: 'All three specs must be approved.',
        unavailableLenses: [
          { lens: 'qa', reason: 'No qa specification yet.', reviewStatus: 'missing', isStale: false },
        ],
      },
      savedPlan: null,
      history: [],
      context: { contentId: '123456' },
    },
  });
  const r3 = await handlePrepareJiraDeliveryPlan({ pageId: '123456' }, {}, unapproved.deps);
  assert.equal(r3.ok, true);
  if (r3.ok) {
    assert.equal(r3.status, 'blocked');
    assert.equal(r3.jiraIssuesCreated, false);
    assert.equal(r3.blockers[0].lens, 'qa');
  }

  // 4. Async queued draft plan -> queued, reviewRequired: true, jiraIssuesCreated: false
  const queued = makeDeps({
    jiraAssociation: makeAssociation(),
    generatePlanResult: {
      ok: true,
      status: 'pending',
      job: {
        jobRunId: 'JOB-123',
        pageId: '123456',
        pageVersion: 2,
        extractionId: 'EXT-1',
        intelligenceAnalysisId: 'INT-1',
        includedLenses: ['engineering', 'design', 'qa'],
        status: 'pending',
        startedAt: '2026-12-20T10:00:00.000Z',
        updatedAt: '2026-12-20T10:00:00.000Z',
      },
      savedPlan: null,
      history: [],
      context: { contentId: '123456' },
    },
  });
  const r4 = await handlePrepareJiraDeliveryPlan({ pageId: '123456' }, {}, queued.deps);
  assert.equal(r4.ok, true);
  if (r4.ok) {
    assert.equal(r4.status, 'queued');
    assert.equal(r4.jobRunId, 'JOB-123');
    assert.equal(r4.reviewRequired, true);
    assert.equal(r4.jiraIssuesCreated, false);
  }

  // 5. Reused cached draft plan -> existing_ready with dependencies
  const extraction = makeExtraction(2);
  const intelligence = makeIntelligence(extraction);
  const plan = makePlan(extraction, intelligence);
  const existing = makeDeps({
    jiraAssociation: makeAssociation(),
    generatePlanResult: {
      ok: true,
      status: 'completed',
      plan,
      history: [],
      reusedCached: true,
      context: { contentId: '123456' },
    },
  });
  const r5 = await handlePrepareJiraDeliveryPlan({ pageId: '123456' }, {}, existing.deps);
  assert.equal(r5.ok, true);
  if (r5.ok) {
    assert.equal(r5.status, 'existing_ready');
    assert.equal(r5.deliveryPlanId, 'PLAN-1');
    assert.equal(r5.reviewRequired, true);
    assert.equal(r5.jiraIssuesCreated, false);
    assert.equal(r5.reusedCached, true);
    assert.equal(r5.sampleDependencies?.length, 1);
  }
});
