import assert from 'node:assert/strict';
import test from 'node:test';
import { MockAIProvider } from '../src/backend/ai/providers/MockAIProvider';
import { createEngineeringSpecificationService } from '../src/backend/ai/services/EngineeringSpecificationService';
import { createRequirementsExtractionService } from '../src/backend/ai/services/RequirementsExtractionService';
import {
  createRequirementsIntelligenceService,
  deriveExtractionId,
} from '../src/backend/ai/services/RequirementsIntelligenceService';
import {
  buildPublishedEngineeringSpecTitle,
  renderEngineeringSpecificationToAdf,
  validateAdfDocument,
  type AdfBlockNode,
} from '../src/backend/services/EngineeringSpecificationConfluenceRenderer';
import type {
  ConfluencePageData,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../src/backend/types/index';

function createSamplePage(title = 'Checkout Notifications PRD'): ConfluencePageData {
  return {
    id: '12345',
    title,
    status: 'current',
    contentType: 'page',
    space: { id: '67890', key: 'PRD', name: 'Product' },
    version: { number: 3 },
    webUrl: 'https://example.atlassian.net/wiki/spaces/PRD/pages/12345',
    body: {
      representation: 'storage',
      rawValue:
        '<p>Users must receive real-time email alerts when support tickets are updated. All data must remain encrypted at rest.</p>',
      isEmpty: false,
      blocks: [
        { type: 'heading', level: 1, text: 'Notifications' },
        {
          type: 'paragraph',
          text: 'Users must receive real-time email alerts when support tickets are updated. All data must remain encrypted at rest.',
        },
      ],
      plainText:
        'Notifications\nUsers must receive real-time email alerts when support tickets are updated. All data must remain encrypted at rest.',
    },
    retrievedAt: '2026-12-12T00:00:00.000Z',
  };
}

async function buildFullSpecFixture(page: ConfluencePageData): Promise<{
  extraction: StoredPrdAnalysis;
  intelligence: StoredRequirementsIntelligence;
  specification: StoredEngineeringSpecification;
}> {
  const extService = createRequirementsExtractionService({
    provider: new MockAIProvider(),
  });
  const extOut = await extService.extractFromPage(page);
  const extraction: StoredPrdAnalysis = {
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: page.version.number,
    schemaVersion: '1.0',
    extraction: extOut.extraction,
    provider: extOut.provider,
    model: extOut.model,
    analyzedAt: extOut.analyzedAt,
    isMock: true,
  };

  const intelService = createRequirementsIntelligenceService({
    provider: new MockAIProvider(),
  });
  const intelOut = await intelService.analyseRequirements({
    savedExtraction: extraction,
    page,
  });
  const intelligence: StoredRequirementsIntelligence = {
    ...intelOut.document,
    analysisId: intelOut.analysisId,
    pageTitle: page.title,
    spaceId: page.space.id,
    isMock: true,
  };

  const specService = createEngineeringSpecificationService({
    provider: new MockAIProvider(),
  });
  const specOut = await specService.generateSpecification({
    savedExtraction: extraction,
    savedIntelligence: intelligence,
    page,
    acknowledgeUnresolvedRisks: true,
  });

  // Ensure every optional section is exercised with deterministic test entries
  const doc = structuredClone(specOut.document);
  const firstReqId = extraction.extraction.requirements[0].id;
  if (doc.businessLogic.length === 0) {
    doc.businessLogic.push({
      id: 'ENG-BL-001',
      title: 'Ticket update alert trigger',
      description: 'Emit alert when ticket status changes.',
      evidenceClassification: 'confirmed_requirement',
      relatedRequirementIds: [firstReqId],
      relatedFindingIds: [],
      sourceEvidence: [],
      triggerOrCondition: 'Ticket status transitions',
      expectedOutcome: 'Send alert to assignee',
    });
  }
  if (doc.dependencies.length === 0) {
    doc.dependencies.push({
      id: 'ENG-DEP-001',
      title: 'Email delivery gateway',
      description: 'Depends on outbound email notification relay.',
      evidenceClassification: 'derived_requirement',
      relatedRequirementIds: [firstReqId],
      relatedFindingIds: [],
      sourceEvidence: [],
      dependencyType: 'derived',
      target: 'Outbound Email Relay',
    });
  }
  if (doc.errorHandling.length === 0) {
    doc.errorHandling.push({
      id: 'ENG-ERR-001',
      title: 'Email relay timeout handling',
      description: 'Handle upstream SMTP timeout safely.',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReqId],
      relatedFindingIds: [],
      sourceEvidence: [],
      scenarioType: 'timeout',
      expectedBehaviour: 'Log transient failure and retry with backoff.',
      recoveryStrategy: 'Bounded exponential backoff',
    });
  }
  if (doc.engineeringAssumptions.length === 0) {
    doc.engineeringAssumptions.push({
      id: 'ENG-ASM-001',
      title: 'Workspace notification preferences exist',
      description: 'Assumes per-user email preferences are available.',
      evidenceClassification: 'assumption',
      relatedRequirementIds: [firstReqId],
      relatedFindingIds: [],
      sourceEvidence: [],
    });
  }
  if (
    !doc.architectureConsiderations.some(
      (a) => a.confirmedConstraint && a.recommendedApproach,
    )
  ) {
    doc.architectureConsiderations.push({
      id: 'ENG-ARCH-TEST-001',
      title: 'Notification delivery boundary',
      description: 'Separate confirmed encryption mandate from async queue recommendation.',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReqId],
      relatedFindingIds: [],
      sourceEvidence: [],
      area: 'service_boundaries',
      confirmedConstraint: 'All notification payloads must be encrypted at rest.',
      recommendedApproach: 'Use an asynchronous worker queue for email dispatch.',
    });
  }

  const specification: StoredEngineeringSpecification = {
    specificationId: specOut.specificationId,
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    pageVersion: page.version.number,
    extractionId: deriveExtractionId(extraction),
    intelligenceAnalysisId: intelligence.analysisId,
    schemaVersion: '1.0',
    originalSpecification: structuredClone(doc),
    editedSpecification: doc,
    itemEdits: [],
    recommendationDecisions: doc.systemComponents[0]
      ? [
          {
            itemId: doc.systemComponents[0].id,
            sectionKey: 'systemComponents',
            status: 'accepted',
            note: 'Approved by architecture review',
            decidedAt: '2026-12-12T10:00:00.000Z',
          },
        ]
      : [],
    clarifications: [
      {
        id: 'ENG-CLR-001',
        title: 'Notification channels',
        question: 'Which channels are in MVP?',
        answer: 'Email and in-app alerts.',
        approvalStatus: 'approved',
        relatedRequirementIds: [extraction.extraction.requirements[0].id],
        relatedFindingIds: [],
        createdAt: '2026-12-12T09:00:00.000Z',
        updatedAt: '2026-12-12T09:30:00.000Z',
      },
    ],
    review: {
      status: 'approved',
      lastModifiedAt: '2026-12-12T11:00:00.000Z',
      approvedAt: '2026-12-12T11:00:00.000Z',
      approvedByAccountId: 'user-lead-1',
      reviewNotes: 'Approved for implementation.',
    },
    provider: 'mock',
    model: 'mock',
    isMock: true,
    generatedAt: doc.metadata.generatedAt,
    lastUpdatedAt: '2026-12-12T11:00:00.000Z',
    acknowledgedUnresolvedRisks: true,
  };

  return { extraction, intelligence, specification };
}

function collectHeadingTexts(blocks: AdfBlockNode[]): string[] {
  const headings: string[] = [];
  for (const block of blocks) {
    if (block.type === 'heading') {
      const text = block.content
        .map((n) => (n.type === 'text' ? n.text : n.type === 'status' ? `[${n.attrs.text}]` : ''))
        .join('');
      headings.push(text);
    }
  }
  return headings;
}

test('builds deterministic Confluence child page title and safely truncates overly long titles', () => {
  assert.equal(
    buildPublishedEngineeringSpecTitle('Checkout Notifications PRD'),
    '[PRD Lenses] Engineering Specification — Checkout Notifications PRD',
  );

  const longTitle = 'A'.repeat(300);
  const truncated = buildPublishedEngineeringSpecTitle(longTitle);
  assert.ok(truncated.length <= 255);
  assert.ok(truncated.startsWith('[PRD Lenses] Engineering Specification — '));
  assert.ok(truncated.endsWith('…'));
});

test('renders approved Engineering Specification into valid ADF with all sections, classifications, and traceability', async () => {
  const page = createSamplePage();
  const { extraction, intelligence, specification } =
    await buildFullSpecFixture(page);

  const rendered = renderEngineeringSpecificationToAdf({
    specification,
    sourcePage: page,
    specificationVersion: 1,
    publishedAtIso: '2026-12-12T12:00:00.000Z',
    extraction,
    intelligence,
  });

  assert.equal(rendered.bodyRepresentation, 'atlas_doc_format');
  assert.equal(
    rendered.title,
    '[PRD Lenses] Engineering Specification — Checkout Notifications PRD',
  );
  assert.equal(rendered.traceabilityRenderMode, 'table');

  const adfValidation = validateAdfDocument(rendered.adfDocument);
  assert.equal(adfValidation.valid, true, adfValidation.issues.join('; '));

  const headings = collectHeadingTexts(rendered.adfDocument.content);
  for (const expectedSection of [
    'Executive Summary',
    'Functional Requirements',
    'Non-Functional Requirements',
    'System Components and Architecture Considerations',
    'API and Data Requirements',
    'Business Logic',
    'Security and Performance',
    'Error Handling',
    'Dependencies',
    'Engineering Assumptions',
    'Engineering Risks',
    'Open Questions',
    'Engineering Acceptance Criteria',
    'Implementation Considerations',
    'Requirement Traceability',
  ]) {
    assert.ok(
      headings.includes(expectedSection),
      `Expected heading "${expectedSection}" in rendered ADF`,
    );
  }

  // Verify evidence classifications & governance labels are preserved
  const serialized = rendered.serializedBody;
  for (const marker of [
    'CONFIRMED REQUIREMENT',
    'DERIVED REQUIREMENT',
    'RECOMMENDED APPROACH',
    'ASSUMPTION',
    'UNRESOLVED QUESTION',
    'PRD Lenses',
    'Engineering Specification',
    'APPROVED',
    specification.specificationId,
    'REQ-F-001',
    'FIND-001',
    'Confirmed Technical Constraint (PRD-Backed)',
    'AI-Recommended Approach (Advisory)',
  ]) {
    assert.ok(serialized.includes(marker), `Expected marker "${marker}"`);
  }

  // Never emits raw JSON payloads of the spec schema
  assert.equal(serialized.includes('"editedSpecification"'), false);
  assert.equal(serialized.includes('"originalSpecification"'), false);

  // Never fabricates fake URLs for internal REQ-/FIND-/ENG- IDs
  const links: string[] = [];
  JSON.stringify(rendered.adfDocument, (key, value) => {
    if (key === 'href' && typeof value === 'string') {
      links.push(value);
    }
    return value;
  });
  assert.deepEqual(Array.from(new Set(links)), [
    'https://example.atlassian.net/wiki/spaces/PRD/pages/12345',
  ]);
  assert.equal(links.length, 2);
});

test('omits empty optional sections gracefully and falls back to structured traceability sections for large specs', async () => {
  const page = createSamplePage();
  const { extraction, intelligence, specification } =
    await buildFullSpecFixture(page);

  // Clear optional sections
  specification.editedSpecification.businessLogic = [];
  specification.editedSpecification.dependencies = [];
  specification.editedSpecification.errorHandling = [];
  specification.editedSpecification.engineeringAssumptions = [];

  // Expand traceability to > 25 rows to verify structured sections fallback instead of wide/cramped table
  const baseRow = specification.editedSpecification.requirementTraceability[0];
  specification.editedSpecification.requirementTraceability = Array.from(
    { length: 28 },
    (_, idx) => ({
      ...baseRow,
      originalRequirementId: `REQ-F-${String(idx + 1).padStart(3, '0')}`,
      originalRequirementTitle: `Requirement ${idx + 1}`,
    }),
  );
  specification.editedSpecification.traceabilitySummary = {
    totalRequirements: 28,
    fullyAddressed: 28,
    partiallyAddressed: 0,
    requiresClarification: 0,
    notApplicable: 0,
    unmappedRequirements: 0,
  };

  const rendered = renderEngineeringSpecificationToAdf({
    specification,
    sourcePage: page,
    specificationVersion: 2,
    publishedAtIso: '2026-12-12T12:30:00.000Z',
    extraction,
    intelligence,
  });

  const validation = validateAdfDocument(rendered.adfDocument);
  assert.equal(validation.valid, true, validation.issues.join('; '));
  assert.equal(rendered.traceabilityRenderMode, 'sections');

  const headings = collectHeadingTexts(rendered.adfDocument.content);
  assert.equal(headings.includes('Business Logic'), false);
  assert.equal(headings.includes('Dependencies'), false);
  assert.equal(headings.includes('Error Handling'), false);
  assert.equal(headings.includes('Engineering Assumptions'), false);
  assert.ok(headings.includes('Requirement Traceability'));
  assert.ok(
    headings.some((h) => h.includes('REQ-F-028')),
    'Structured traceability section should render REQ-F-028',
  );
});

test('strips control characters and validates ADF invariants', async () => {
  const page = createSamplePage('Clean\u0007 Title\u0000');
  const { extraction, intelligence, specification } =
    await buildFullSpecFixture(page);
  specification.editedSpecification.executiveSummary =
    'Safe summary\u0000 with control chars\u0008 removed.';

  const rendered = renderEngineeringSpecificationToAdf({
    specification,
    sourcePage: page,
    specificationVersion: 1,
    publishedAtIso: '2026-12-12T12:00:00.000Z',
    extraction,
    intelligence,
  });

  assert.equal(
    rendered.title,
    '[PRD Lenses] Engineering Specification — Clean Title',
  );
  assert.equal(rendered.serializedBody.includes('\u0000'), false);
  assert.equal(rendered.serializedBody.includes('\u0008'), false);
  assert.equal(
    validateAdfDocument({ version: 1, type: 'doc', content: [] }).valid,
    false,
  );
  assert.equal(
    validateAdfDocument({
      version: 1,
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '' }] }],
    }).valid,
    false,
  );
});
