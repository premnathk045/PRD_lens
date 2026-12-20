import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assemblePrdExecutionGraph,
  createPrdExecutionGraphService,
  type PrdExecutionGraphServiceDependencies,
} from '../src/backend/services/PrdExecutionGraphService';
import { deriveExtractionId } from '../src/backend/ai/services/RequirementsIntelligenceService';
import { resolveGetPrdExecutionGraph } from '../src/backend/resolvers/index';
import type {
  ConfluencePageData,
  ConfluencePublicationRecord,
  DeliveryPlanDocument,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredJiraChangeImpactSnapshot,
  StoredJiraIssueMappingRecord,
  StoredJiraProjectAssociation,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
} from '../src/shared/types';
import { GLOBAL_PAGE_MODULE_KEY } from '../src/shared/types';

function makePage(version = 2): ConfluencePageData {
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
      rawValue: '<p>Body</p>',
      isEmpty: false,
      blocks: [],
      plainText: 'Body',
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
    provider: 'mock',
    model: 'mock',
    isMock: true,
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
      problemStatement: 'Checkout takes too long for returning buyers.',
      objectives: [],
      personas: [],
      requirements: [
        {
          id: 'REQ-F-001',
          type: 'functional',
          title: 'Support saved cards at checkout',
          description: 'Customers can pick a saved payment card.',
          sourceEvidence: { quote: 'Users must select saved cards.', section: 'Payments' },
          evidenceClassification: 'explicit',
          priority: 'high',
          confidence: 'high',
        },
        {
          id: 'REQ-F-002',
          type: 'functional',
          title: 'Display order summary before confirm',
          description: 'Order summary shows line items and taxes.',
          sourceEvidence: { quote: 'Show order summary.', section: 'Checkout' },
          evidenceClassification: 'inferred',
          priority: 'medium',
          confidence: 'medium',
        },
        {
          id: 'REQ-NF-001',
          type: 'non_functional',
          title: 'Checkout response under 2 seconds',
          description: 'Confirm action responds quickly.',
          sourceEvidence: { quote: 'Fast confirmation.', section: 'Performance' },
          evidenceClassification: 'explicit',
          priority: 'high',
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
): StoredRequirementsIntelligence {
  const extractionId = deriveExtractionId(extraction);
  return {
    analysisId: 'INT-001',
    schemaVersion: '1.0',
    source: {
      pageId: extraction.pageId,
      pageVersion: extraction.pageVersion,
      extractionId,
    },
    pageTitle: extraction.pageTitle,
    spaceId: extraction.spaceId,
    analysisSummary: {
      overview: 'Two findings surfaced',
      totalFindings: 2,
      criticalFindings: 0,
      highFindings: 1,
      mediumFindings: 1,
      lowFindings: 0,
    },
    generatedAt: '2026-12-19T12:00:00.000Z',
    provider: 'mock',
    model: 'mock',
    isMock: true,
    categorySummary: {
      missing_requirements: 0,
      ambiguities: 1,
      conflicts: 0,
      incomplete_acceptance_criteria: 1,
      unanswered_questions: 0,
      risks: 0,
    },
    findings: [
      {
        id: 'FIND-001',
        category: 'ambiguity',
        title: 'Clarify CVV re-entry rule for saved cards',
        description: 'PRD does not state whether CVV is required.',
        whyItMatters: 'Impacts PCI compliance and UX.',
        severity: 'high',
        confidence: 'high',
        status: 'open',
        relatedRequirementIds: ['REQ-F-001'],
        sourceEvidence: [{ quote: 'Users must select saved cards.', requirementId: 'REQ-F-001' }],
        impact: 'Compliance risk',
        recommendation: 'Confirm CVV policy.',
        clarificationQuestion: 'Is CVV required on saved cards?',
        evidenceVerification: 'verified',
      },
      {
        id: 'FIND-002',
        category: 'incomplete_acceptance_criteria',
        title: 'Define p95 latency target for checkout',
        description: 'No percentile specified.',
        whyItMatters: 'Needed for load test pass/fail criteria.',
        severity: 'medium',
        confidence: 'medium',
        status: 'resolved',
        relatedRequirementIds: ['REQ-NF-001'],
        sourceEvidence: [{ quote: 'Fast confirmation.', requirementId: 'REQ-NF-001' }],
        impact: 'Unclear SLA',
        recommendation: 'Specify p95.',
        clarificationQuestion: 'Should target be p95 < 2s?',
        evidenceVerification: 'verified',
        resolutionNote: 'Confirmed p95 < 2s.',
      },
    ],
  };
}

function makeEngSpec(
  extractionId: string,
  intelligenceAnalysisId: string,
): StoredEngineeringSpecification {
  const baseItem = {
    relatedRequirementIds: ['REQ-F-001'],
    relatedFindingIds: ['FIND-001'],
    sourceEvidence: [{ quote: 'Users must select saved cards.', requirementId: 'REQ-F-001' }],
  };
  const engDoc: StoredEngineeringSpecification['editedSpecification'] = {
    schemaVersion: '1.0',
    specificationId: 'ENG-SPEC-1',
    source: {
      pageId: '123456',
      pageTitle: 'Checkout Redesign PRD',
      pageVersion: 2,
      extractionId,
      intelligenceAnalysisId,
    },
    metadata: {
      team: 'engineering',
      provider: 'mock',
      model: 'mock',
      generatedAt: '2026-12-19T13:00:00.000Z',
      generationStatus: 'draft',
    },
    executiveSummary: 'Engineering summary',
    engineeringOverview: {
      featureOverview: 'Saved cards checkout implementation',
      productBehaviourToImplement: [],
      majorEngineeringConsiderations: [],
      knownTechnicalUnknowns: [],
    },
    engineeringObjectives: [],
    functionalRequirements: [
      {
        ...baseItem,
        id: 'ENG-FR-001',
        title: 'Tokenized saved card selector API',
        description: 'Fetch saved card tokens from vault.',
        expectedBehaviour: 'Return masked saved cards for authenticated buyer.',
        evidenceClassification: 'confirmed_requirement',
        originalRequirementId: 'REQ-F-001',
        clarificationIds: ['ENG-CLR-001'],
      },
    ],
    nonFunctionalRequirements: [],
    systemComponents: [],
    architectureConsiderations: [
      {
        id: 'ENG-ARCH-001',
        title: 'Cache token metadata in session',
        description: 'Recommended approach for low latency.',
        area: 'state_management',
        evidenceClassification: 'recommended_approach',
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: [],
        sourceEvidence: [],
      },
    ],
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
    requirementTraceability: [],
    traceabilitySummary: {
      totalRequirements: 3,
      fullyAddressed: 1,
      partiallyAddressed: 0,
      requiresClarification: 0,
      notApplicable: 0,
      unmappedRequirements: 2,
    },
  };
  return {
    specificationId: 'ENG-SPEC-1',
    pageId: '123456',
    pageTitle: 'Checkout Redesign PRD',
    spaceId: 'SP1',
    pageVersion: 2,
    extractionId,
    intelligenceAnalysisId,
    schemaVersion: '1.0',
    acknowledgedUnresolvedRisks: true,
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-19T13:00:00.000Z',
    lastUpdatedAt: '2026-12-19T14:00:00.000Z',
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [
      {
        id: 'ENG-CLR-001',
        title: 'CVV required for first use only',
        question: 'Require CVV?',
        answer: 'Yes on first checkout per session.',
        approvalStatus: 'approved',
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: ['FIND-001'],
        createdAt: '2026-12-19T13:10:00.000Z',
        updatedAt: '2026-12-19T13:30:00.000Z',
      },
    ],
    review: {
      status: 'approved',
      lastModifiedAt: '2026-12-19T14:00:00.000Z',
      approvedAt: '2026-12-19T14:00:00.000Z',
    },
    originalSpecification: engDoc,
    editedSpecification: engDoc,
  };
}

function makeDesignSpec(
  extractionId: string,
  intelligenceAnalysisId: string,
): StoredDesignSpecification {
  const designDoc: StoredDesignSpecification['editedSpecification'] = {
    schemaVersion: '1.0',
    specificationId: 'DES-SPEC-1',
    source: {
      pageId: '123456',
      pageTitle: 'Checkout Redesign PRD',
      pageVersion: 2,
      extractionId,
      intelligenceAnalysisId,
      engineeringSpecificationId: 'ENG-SPEC-1',
    },
    metadata: {
      team: 'design',
      provider: 'mock',
      model: 'mock',
      generatedAt: '2026-12-19T14:10:00.000Z',
      generationStatus: 'draft',
    },
    executiveSummary: 'Design executive summary',
    designOverview: {
      designObjective: 'Streamlined saved card checkout',
      userProblem: 'Slow card entry at checkout',
      targetPersonas: [],
      primaryUxObjectives: [],
      keyDesignConsiderations: [],
    },
    userJourneys: [
      {
        id: 'DES-UJ-001',
        title: 'Select saved card journey',
        description: 'User picks masked card.',
        journeyName: 'Saved card checkout',
        personaOrRole: 'Returning shopper',
        userGoal: 'Complete checkout quickly',
        entryPoint: 'Checkout page',
        expectedOutcome: 'Order confirmed',
        potentialFrictionPoints: [],
        evidenceClassification: 'confirmed_requirement',
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: ['FIND-001'],
        relatedEngineeringItemIds: ['ENG-FR-001'],
        sourceEvidence: [],
        steps: [
          { stepNumber: 1, actor: 'Shopper', action: 'Open checkout', systemResponse: 'Show saved cards' },
          { stepNumber: 2, actor: 'Shopper', action: 'Choose card', systemResponse: 'Highlight selected card' },
        ],
      },
    ],
    screenRequirements: [],
    uiStatesAndInteractions: [],
    uxAndAccessibilityConsiderations: [],
    designDependencies: [],
    openDesignQuestions: [],
    requirementTraceability: [],
    traceabilitySummary: {
      totalRequirements: 3,
      fullyAddressed: 1,
      partiallyAddressed: 0,
      requiresClarification: 0,
      notApplicable: 0,
      unmappedRequirements: 2,
    },
  };
  return {
    specificationId: 'DES-SPEC-1',
    specificationVersion: 1,
    engineeringSpecificationId: 'ENG-SPEC-1',
    pageId: '123456',
    pageTitle: 'Checkout Redesign PRD',
    spaceId: 'SP1',
    pageVersion: 2,
    extractionId,
    intelligenceAnalysisId,
    schemaVersion: '1.0',
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-19T14:10:00.000Z',
    lastUpdatedAt: '2026-12-19T14:20:00.000Z',
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: {
      status: 'draft',
      lastModifiedAt: '2026-12-19T14:20:00.000Z',
    },
    originalSpecification: designDoc,
    editedSpecification: designDoc,
  };
}

function makeQaSpec(
  extractionId: string,
  intelligenceAnalysisId: string,
): StoredQaSpecification {
  const qaDoc: StoredQaSpecification['editedSpecification'] = {
    schemaVersion: '1.0',
    specificationId: 'QA-SPEC-1',
    source: {
      pageId: '123456',
      pageTitle: 'Checkout Redesign PRD',
      pageVersion: 2,
      extractionId,
      intelligenceAnalysisId,
      engineeringSpecificationId: 'ENG-SPEC-1',
    },
    metadata: {
      team: 'qa',
      provider: 'mock',
      model: 'mock',
      generatedAt: '2026-12-19T14:30:00.000Z',
      generationStatus: 'draft',
    },
    executiveSummary: 'QA executive summary',
    qaOverview: {
      featureArea: 'Saved card checkout',
      testingObjectives: [],
      scopeOfTesting: [],
      outOfScopeForTesting: [],
      keyQualityRisks: [],
      relevantDependencies: [],
    },
    acceptanceCriteria: [
      {
        id: 'QA-AC-001',
        title: 'Saved card appears masked',
        description: 'Last 4 digits shown.',
        given: 'User has saved card',
        when: 'User opens checkout',
        then: 'Card shows last 4 digits',
        priority: 'high',
        verificationMethod: 'automated_e2e',
        isDerived: false,
        evidenceClassification: 'confirmed_requirement',
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: [],
        relatedEngineeringItemIds: ['ENG-FR-001'],
        sourceEvidence: [],
      },
    ],
    functionalTestScenarios: [
      {
        id: 'QA-TS-001',
        title: 'Pay with saved card happy path',
        description: 'End-to-end saved card purchase.',
        scenarioType: 'positive',
        priority: 'high',
        preconditions: [],
        testSteps: ['Select card', 'Confirm'],
        expectedResult: 'Order succeeds',
        relatedAcceptanceCriteriaIds: ['QA-AC-001'],
        evidenceClassification: 'confirmed_requirement',
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: [],
        sourceEvidence: [],
      },
    ],
    edgeCasesAndNegativeTests: [],
    validationAndErrorHandling: [],
    nonFunctionalTesting: [],
    regressionTesting: [],
    openQaQuestions: [],
    requirementCoverage: [],
    testCoverageSummary: {
      totalRequirementsConsidered: 3,
      requirementsWithAcceptanceCriteria: 1,
      requirementsWithFunctionalScenarios: 1,
      requirementsWithEdgeCases: 0,
      requirementsWithInsufficientInfo: 0,
      uncoveredRequirements: 2,
    },
  };
  return {
    specificationId: 'QA-SPEC-1',
    specificationVersion: 1,
    engineeringSpecificationId: 'ENG-SPEC-1',
    pageId: '123456',
    pageTitle: 'Checkout Redesign PRD',
    spaceId: 'SP1',
    pageVersion: 2,
    extractionId,
    intelligenceAnalysisId,
    schemaVersion: '1.0',
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-19T14:30:00.000Z',
    lastUpdatedAt: '2026-12-19T14:40:00.000Z',
    itemEdits: [],
    recommendationDecisions: [],
    clarifications: [],
    review: {
      status: 'approved',
      lastModifiedAt: '2026-12-19T14:40:00.000Z',
      approvedAt: '2026-12-19T14:40:00.000Z',
    },
    originalSpecification: qaDoc,
    editedSpecification: qaDoc,
  };
}

function makeEngPub(): ConfluencePublicationRecord {
  return {
    publicationId: 'PUB-ENG-123456',
    lens: 'engineering',
    sourcePageId: '123456',
    sourcePageTitle: 'Checkout Redesign PRD',
    sourcePageVersion: 2,
    sourceSpaceId: 'SP1',
    specificationId: 'ENG-SPEC-1',
    specificationVersion: 1,
    extractionId: 'ext-x',
    intelligenceAnalysisId: 'INT-001',
    originalSpecificationGeneratedAt: '2026-12-19T13:00:00.000Z',
    approvedSpecificationUpdatedAt: '2026-12-19T14:00:00.000Z',
    publishedPageId: '999001',
    publishedPageTitle: '[PRD Lenses] Engineering Specification — Checkout Redesign PRD',
    publishedPageUrl: 'https://example.atlassian.net/wiki/spaces/PROD/pages/999001',
    publishedPageVersion: 1,
    publicationStatus: 'published',
    publishedAt: '2026-12-19T15:00:00.000Z',
    lastUpdatedAt: '2026-12-19T15:00:00.000Z',
    publicationHistory: [],
  };
}

function makeFullFixture(pageVersion = 2) {
  const page = makePage(pageVersion);
  const extraction = makeExtraction(2);
  const extractionId = deriveExtractionId(extraction);
  const intelligence = makeIntelligence(extraction);
  const engSpec = makeEngSpec(extractionId, intelligence.analysisId);
  const designSpec = makeDesignSpec(extractionId, intelligence.analysisId);
  const qaSpec = makeQaSpec(extractionId, intelligence.analysisId);
  const engPub = makeEngPub();
  const jiraAssociation: StoredJiraProjectAssociation = {
    schemaVersion: '1.0',
    pageId: '123456',
    pageTitle: 'Checkout Redesign PRD',
    spaceId: 'SP1',
    siteUrl: 'https://example.atlassian.net',
    projectId: '10001',
    projectKey: 'CHK',
    projectName: 'Checkout',
    projectTypeKey: 'software',
    issueTypeMappings: {
      epic: { kind: 'epic', issueTypeId: '1', issueTypeName: 'Epic', subtask: false, supported: true, suggestionSource: 'exact_default' },
      story: { kind: 'story', issueTypeId: '2', issueTypeName: 'Story', subtask: false, supported: true, suggestionSource: 'exact_default' },
      task: { kind: 'task', issueTypeId: '3', issueTypeName: 'Task', subtask: false, supported: true, suggestionSource: 'exact_default' },
      subtask: { kind: 'subtask', issueTypeId: '4', issueTypeName: 'Subtask', subtask: true, supported: true, suggestionSource: 'exact_default' },
    },
    availableIssueTypes: [],
    permissionsSnapshot: {
      browseProjects: true,
      createIssues: true,
      editIssues: true,
      linkIssues: true,
      checkedAt: '2026-12-19T15:30:00.000Z',
    },
    warnings: [],
    createdAt: '2026-12-19T15:30:00.000Z',
    updatedAt: '2026-12-19T15:30:00.000Z',
    lastVerifiedAt: '2026-12-19T15:30:00.000Z',
  };
  const deliveryPlan: DeliveryPlanDocument = {
    schemaVersion: '1.0',
    deliveryPlanId: 'PLAN-1',
    version: 1,
    pageId: '123456',
    pageTitle: 'Checkout Redesign PRD',
    spaceId: 'SP1',
    pageVersion: 2,
    extractionId,
    intelligenceAnalysisId: intelligence.analysisId,
    projectAssociation: {
      projectId: '10001',
      projectKey: 'CHK',
      projectName: 'Checkout',
      siteUrl: 'https://example.atlassian.net',
    },
    sourceSpecs: {
      engineering: { lens: 'engineering', included: true, specificationId: 'ENG-SPEC-1', reviewStatus: 'approved', isStale: false, approvedAt: '2026-12-19T14:00:00.000Z', lastUpdatedAt: '2026-12-19T14:00:00.000Z' },
      design: { lens: 'design', included: false, isStale: false },
      qa: { lens: 'qa', included: true, specificationId: 'QA-SPEC-1', reviewStatus: 'approved', isStale: false, approvedAt: '2026-12-19T14:40:00.000Z', lastUpdatedAt: '2026-12-19T14:40:00.000Z' },
    },
    includedLenses: ['engineering', 'qa'],
    relevantFindingIds: ['FIND-001'],
    approvedClarificationIds: ['ENG-CLR-001'],
    executiveSummary: 'Delivery plan summary',
    deduplicationNotes: [],
    unresolvedQuestions: [],
    workItems: [
      {
        workItemId: 'DWI-001',
        summary: 'Saved Cards Checkout Epic',
        description: 'Deliver saved card selection.',
        workItemKind: 'epic',
        proposedIssueTypeId: '1',
        proposedIssueTypeName: 'Epic',
        responsibleTeam: 'engineering',
        priority: 'high',
        parentWorkItemId: null,
        dependencyWorkItemIds: [],
        acceptanceCriteria: [],
        sourceRequirementIds: ['REQ-F-001'],
        sourceFindingIds: ['FIND-001'],
        sourceSpecRefs: [{ lens: 'engineering', specificationId: 'ENG-SPEC-1', itemIds: ['ENG-FR-001'], sectionKeys: ['functionalRequirements'] }],
        evidenceClassification: 'confirmed_requirement',
        aiRationale: 'Core epic',
        reviewStatus: 'approved',
        jiraCreationStatus: 'created',
        jiraIssueId: '20001',
        jiraIssueKey: 'CHK-10',
        jiraIssueUrl: 'https://example.atlassian.net/browse/CHK-10',
        validationErrors: [],
      },
      {
        workItemId: 'DWI-002',
        summary: 'Build saved card selector UI',
        description: 'UI implementation.',
        workItemKind: 'story',
        proposedIssueTypeId: '2',
        proposedIssueTypeName: 'Story',
        responsibleTeam: 'engineering',
        priority: 'high',
        parentWorkItemId: 'DWI-001',
        dependencyWorkItemIds: [],
        acceptanceCriteria: [],
        sourceRequirementIds: ['REQ-F-001'],
        sourceFindingIds: [],
        sourceSpecRefs: [{ lens: 'engineering', specificationId: 'ENG-SPEC-1', itemIds: ['ENG-FR-001'], sectionKeys: ['functionalRequirements'] }],
        evidenceClassification: 'confirmed_requirement',
        aiRationale: 'Child story',
        reviewStatus: 'approved',
        jiraCreationStatus: 'created',
        jiraIssueId: '20002',
        jiraIssueKey: 'CHK-11',
        jiraIssueUrl: 'https://example.atlassian.net/browse/CHK-11',
        validationErrors: [],
      },
      {
        workItemId: 'DWI-003',
        summary: 'Add checkout latency benchmark',
        description: 'Planned not yet created.',
        workItemKind: 'task',
        proposedIssueTypeId: '3',
        proposedIssueTypeName: 'Task',
        responsibleTeam: 'qa',
        priority: 'medium',
        parentWorkItemId: null,
        dependencyWorkItemIds: ['DWI-002'],
        acceptanceCriteria: [],
        sourceRequirementIds: ['REQ-NF-001'],
        sourceFindingIds: ['FIND-002'],
        sourceSpecRefs: [],
        evidenceClassification: 'recommended_approach',
        aiRationale: 'Benchmarks',
        reviewStatus: 'draft',
        jiraCreationStatus: 'not_created',
        validationErrors: [],
      },
    ],
    requirementCoverage: [
      { requirementId: 'REQ-F-001', requirementTitle: 'Support saved cards at checkout', workItemIds: ['DWI-001', 'DWI-002'], teams: ['engineering'] },
      { requirementId: 'REQ-NF-001', requirementTitle: 'Checkout response under 2 seconds', workItemIds: ['DWI-003'], teams: ['qa'] },
    ],
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: '2026-12-19T16:00:00.000Z',
    lastUpdatedAt: '2026-12-19T16:00:00.000Z',
    planStatus: 'partially_created',
    validationSummary: {
      totalItems: 3,
      draftCount: 1,
      approvedCount: 2,
      excludedCount: 0,
      createdCount: 2,
      failedCount: 0,
      invalidCount: 0,
      duplicatesMergedCount: 0,
      removedUnknownRequirementIdsCount: 0,
    },
  };
  const jiraMappings: StoredJiraIssueMappingRecord[] = [
    {
      workItemId: 'DWI-001',
      deliveryPlanId: 'PLAN-1',
      pageId: '123456',
      jiraIssueId: '20001',
      jiraIssueKey: 'CHK-10',
      jiraProjectId: '10001',
      jiraProjectKey: 'CHK',
      jiraIssueUrl: 'https://example.atlassian.net/browse/CHK-10',
      summary: 'Saved Cards Checkout Epic',
      issueTypeName: 'Epic',
      responsibleTeam: 'engineering',
      priority: 'high',
      sourceRequirementIds: ['REQ-F-001'],
      sourceSpecRefs: [{ lens: 'engineering', specificationId: 'ENG-SPEC-1', itemIds: ['ENG-FR-001'], sectionKeys: ['functionalRequirements'] }],
      createdAt: '2026-12-19T16:10:00.000Z',
      mappingStatus: 'created',
      jiraStatus: 'In Progress',
      jiraStatusCategory: 'indeterminate',
    },
    {
      workItemId: 'DWI-002',
      deliveryPlanId: 'PLAN-1',
      pageId: '123456',
      jiraIssueId: '20002',
      jiraIssueKey: 'CHK-11',
      jiraProjectId: '10001',
      jiraProjectKey: 'CHK',
      jiraIssueUrl: 'https://example.atlassian.net/browse/CHK-11',
      summary: 'Build saved card selector UI',
      issueTypeName: 'Story',
      responsibleTeam: 'engineering',
      priority: 'high',
      sourceRequirementIds: ['REQ-F-001'],
      sourceSpecRefs: [{ lens: 'engineering', specificationId: 'ENG-SPEC-1', itemIds: ['ENG-FR-001'], sectionKeys: ['functionalRequirements'] }],
      createdAt: '2026-12-19T16:11:00.000Z',
      mappingStatus: 'created',
      jiraStatus: 'Done',
      jiraStatusCategory: 'done',
    },
    // Historical superseded plan mapping with zero source requirements (unmapped!)
    {
      workItemId: 'DWI-OLD-1',
      deliveryPlanId: 'PLAN-0',
      pageId: '123456',
      jiraIssueId: '19999',
      jiraIssueKey: 'CHK-1',
      jiraProjectId: '10001',
      jiraProjectKey: 'CHK',
      jiraIssueUrl: 'https://example.atlassian.net/browse/CHK-1',
      summary: 'Legacy checkout spike',
      issueTypeName: 'Task',
      responsibleTeam: 'engineering',
      priority: 'low',
      sourceRequirementIds: [],
      sourceSpecRefs: [],
      createdAt: '2026-12-10T10:00:00.000Z',
      mappingStatus: 'created',
      jiraStatus: 'To Do',
      jiraStatusCategory: 'new',
    },
  ];
  const impactSnapshot: StoredJiraChangeImpactSnapshot | null = null;

  return {
    page,
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    savedEngSpec: engSpec,
    savedDesignSpec: designSpec,
    savedQaSpec: qaSpec,
    engPublication: engPub,
    designPublication: null,
    qaPublication: null,
    jiraAssociation,
    deliveryPlan,
    jiraMappings,
    impactSnapshot,
  };
}

test('assembles all 6 stages deterministically with zero fabricated edges', () => {
  const fixture = makeFullFixture(2);
  const graph = assemblePrdExecutionGraph({
    ...fixture,
    refreshedAt: '2026-12-20T10:05:00.000Z',
  });

  assert.equal(graph.schemaVersion, '1.0');
  assert.equal(graph.hasAnalysis, true);
  assert.equal(graph.hasIntelligence, true);
  assert.equal(graph.hasAnyTeamSpec, true);
  assert.equal(graph.hasJiraProject, true);
  assert.equal(graph.isPartial, false);

  assert.equal(graph.summary.totalRequirements, 3);
  assert.equal(graph.summary.openFindings, 1);
  assert.equal(graph.summary.totalFindings, 2);
  assert.equal(graph.summary.approvedTeamSpecs, 2);
  assert.equal(graph.summary.totalTeamSpecsGenerated, 3);
  assert.equal(graph.summary.publishedPages, 1);
  assert.equal(graph.summary.jiraWorkItemsCreated, 3); // CHK-10, CHK-11, historical CHK-1
  assert.equal(graph.summary.jiraPlannedItemsNotCreated, 1); // DWI-003
  assert.equal(graph.summary.unmappedJiraIssuesCount, 1); // CHK-1
  assert.equal(graph.summary.requirementsMappedToJira, 1); // REQ-F-001
  assert.equal(graph.summary.requirementsPartiallyMappedToJira, 1); // REQ-NF-001 (DWI-003 planned)
  assert.equal(graph.summary.requirementsNotMappedToJira, 1); // REQ-F-002
  assert.equal(graph.summary.requirementsMissingSpecCoverage, 2); // REQ-F-002, REQ-NF-001
  assert.equal(graph.summary.requirementsMissingQaCoverage, 2);

  // Confirm NO Design<->QA direct edge exists
  const badCrossLens = graph.edges.filter(
    (e) =>
      (e.source.startsWith('spec:design:') && e.target.startsWith('spec:qa:')) ||
      (e.source.startsWith('spec:qa:') && e.target.startsWith('spec:design:')),
  );
  assert.equal(badCrossLens.length, 0);

  // Confirm NO Publication->Jira edge exists
  const badPubToJira = graph.edges.filter(
    (e) => e.source.startsWith('pub:') && e.target.startsWith('jira:'),
  );
  assert.equal(badPubToJira.length, 0);

  // Confirm FIND-001 connects only to REQ-F-001 (not REQ-F-002 or REQ-NF-001)
  const find001In = graph.edges.filter((e) => e.target === 'finding:FIND-001');
  assert.deepEqual(
    find001In.map((e) => e.source),
    ['req:REQ-F-001'],
  );

  // Confirm cross-lens Design->Engineering & QA->Engineering are dashed suggested edges
  const designToEng = graph.edges.find(
    (e) => e.source === 'spec:engineering:ENG-FR-001' && e.target === 'spec:design:DES-UJ-001',
  );
  assert.ok(designToEng);
  assert.equal(designToEng.confidence, 'suggested');
  assert.equal(designToEng.isCrossLens, true);

  // Confirm QA scenario validates QA acceptance criterion
  const qaAcEdge = graph.edges.find(
    (e) => e.source === 'spec:qa:QA-AC-001' && e.target === 'spec:qa:QA-TS-001',
  );
  assert.ok(qaAcEdge);
  assert.equal(qaAcEdge.relation, 'validates_ac');

  // Confirm spec-level publication edge anchors on group:spec-engineering
  const pubEdge = graph.edges.find((e) => e.relation === 'published_as');
  assert.ok(pubEdge);
  assert.equal(pubEdge.source, 'group:spec-engineering');
  assert.equal(pubEdge.target, 'pub:engineering');

  // Confirm Jira parent-child edge and historical mapping flag
  const parentEdge = graph.edges.find(
    (e) =>
      e.source === 'jira:PLAN-1:DWI-001' &&
      e.target === 'jira:PLAN-1:DWI-002' &&
      e.relation === 'parent_of',
  );
  assert.ok(parentEdge);

  const histNode = graph.nodes.find((n) => n.jiraIssueKey === 'CHK-1');
  assert.ok(histNode);
  assert.equal(histNode.isHistoricalPlanMapping, true);
  assert.equal(histNode.hasMissingCoverage, true);
});

test('marks downstream stages stale and flags source impact when PRD version advances', () => {
  const fixture = makeFullFixture(3); // PRD bumped from v2 -> v3
  const graph = assemblePrdExecutionGraph(fixture);

  assert.equal(graph.sourceImpact.hasSourceChanges, true);
  assert.equal(graph.sourceImpact.baselinePageVersion, 2);
  assert.equal(graph.sourceImpact.currentPageVersion, 3);
  assert.ok(graph.sourceImpact.sourceChanges.some((c) => c.sourceType === 'prd'));

  const prdNode = graph.nodes.find((n) => n.nodeType === 'prd');
  assert.equal(prdNode?.isStale, true);
  assert.equal(graph.summary.staleSpecsCount, 3);
  assert.ok(graph.summary.requirementsNeedsReviewJira >= 1);
});

test('handles partial KVS read failures honestly without reporting false missing coverage', async () => {
  const fixture = makeFullFixture(2);
  const service = createPrdExecutionGraphService({
    extractionRepository: { getByPageId: async () => fixture.savedExtraction },
    intelligenceRepository: { getLatestByPageId: async () => fixture.savedIntelligence },
    engineeringSpecificationRepository: { getLatestByPageId: async () => fixture.savedEngSpec },
    designSpecificationRepository: { getLatestByPageId: async () => fixture.savedDesignSpec },
    qaSpecificationRepository: {
      getLatestByPageId: async () => {
        throw new Error('KVS timeout reading QA spec');
      },
    },
    publicationRepository: { getByPageId: async () => null },
    jiraProjectRepository: { getByPageId: async () => null },
    deliveryPlanRepository: { getLatestByPageId: async () => null },
    jiraIssueMappingRepository: { listByPageId: async () => [] },
    jiraSyncRepository: { getImpactSnapshot: async () => null },
  });

  const graph = await service.getGraph(fixture.page);

  assert.equal(graph.isPartial, true);
  assert.equal(graph.stageHealth.specifications, 'unavailable');
  assert.ok(graph.unavailableStages.some((s) => s.key === 'spec:qa'));
  // Because a spec stage failed, requirements must NOT falsely be flagged missing spec/QA coverage
  assert.equal(graph.summary.requirementsMissingSpecCoverage, 0);
  assert.equal(graph.summary.requirementsMissingQaCoverage, 0);
});

test('performs exactly 12 KVS reads with includeOriginal: false and zero redundant reads', async () => {
  const fixture = makeFullFixture(2);
  let readCount = 0;
  const includeOriginalFlags: Array<boolean | undefined> = [];

  const deps: PrdExecutionGraphServiceDependencies = {
    extractionRepository: {
      getByPageId: async () => {
        readCount += 1;
        return fixture.savedExtraction;
      },
    },
    intelligenceRepository: {
      getLatestByPageId: async () => {
        readCount += 1;
        return fixture.savedIntelligence;
      },
    },
    engineeringSpecificationRepository: {
      getLatestByPageId: async (_id, options) => {
        readCount += 1;
        includeOriginalFlags.push(options?.includeOriginal);
        return fixture.savedEngSpec;
      },
    },
    designSpecificationRepository: {
      getLatestByPageId: async (_id, options) => {
        readCount += 1;
        includeOriginalFlags.push(options?.includeOriginal);
        return fixture.savedDesignSpec;
      },
    },
    qaSpecificationRepository: {
      getLatestByPageId: async (_id, options) => {
        readCount += 1;
        includeOriginalFlags.push(options?.includeOriginal);
        return fixture.savedQaSpec;
      },
    },
    publicationRepository: {
      getByPageId: async () => {
        readCount += 1;
        return null;
      },
    },
    jiraProjectRepository: {
      getByPageId: async () => {
        readCount += 1;
        return fixture.jiraAssociation;
      },
    },
    deliveryPlanRepository: {
      getLatestByPageId: async () => {
        readCount += 1;
        return fixture.deliveryPlan;
      },
    },
    jiraIssueMappingRepository: {
      listByPageId: async () => {
        readCount += 1;
        return fixture.jiraMappings;
      },
    },
    jiraSyncRepository: {
      getImpactSnapshot: async () => {
        readCount += 1;
        return null;
      },
    },
  };

  const service = createPrdExecutionGraphService(deps);
  await service.getGraph(fixture.page);

  assert.equal(readCount, 12);
  assert.deepEqual(includeOriginalFlags, [false, false, false]);
});

test('resolveGetPrdExecutionGraph enforces server-side auth and payload validation', async () => {
  const missing = await resolveGetPrdExecutionGraph(undefined, undefined);
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.error.code, 'MISSING_PAGE_CONTEXT');
  }

  const invalidId = await resolveGetPrdExecutionGraph(
    { moduleKey: GLOBAL_PAGE_MODULE_KEY, extension: { type: 'confluence:globalPage' } },
    { pageId: 'not-a-number!' },
  );
  assert.equal(invalidId.ok, false);
  if (!invalidId.ok) {
    assert.equal(invalidId.error.code, 'INVALID_PAGE_ID');
  }

  const mismatchedLauncher = await resolveGetPrdExecutionGraph(
    {
      moduleKey: 'prd-lenses-content-action',
      extension: { content: { id: '111', type: 'page' } },
    },
    { pageId: '222' },
  );
  assert.equal(mismatchedLauncher.ok, false);
  if (!mismatchedLauncher.ok) {
    assert.equal(mismatchedLauncher.error.code, 'PERMISSION_DENIED');
  }

  const fixture = makeFullFixture(2);
  const okResult = await resolveGetPrdExecutionGraph(
    { moduleKey: GLOBAL_PAGE_MODULE_KEY, extension: { type: 'confluence:globalPage' } },
    { pageId: '123456' },
    {
      confluence: {
        extractContext: () => ({ contentId: '123456' }),
        getCurrentPage: async () => ({ page: fixture.page, context: { contentId: '123456' } }),
      } as never,
      graphService: {
        getGraph: async (page) =>
          assemblePrdExecutionGraph({ ...fixture, page }),
      },
    },
  );
  assert.equal(okResult.ok, true);
  if (okResult.ok) {
    assert.equal(okResult.graph.pageId, '123456');
  }
});
