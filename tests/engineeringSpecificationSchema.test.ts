import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyEditsToSpecificationDocument,
  calculateTraceabilitySummary,
  ENGINEERING_SPEC_JSON_SCHEMA,
  validateDecideEngineeringRecommendationRequest,
  validateEditEngineeringSpecItemRequest,
  validateEngineeringSpecificationDocument,
  validateRawEngineeringSpecPayload,
  validateUpdateEngineeringSpecReviewRequest,
  validateUpsertEngineeringClarificationRequest,
} from '../src/backend/ai/schemas/engineeringSpecificationSchema';
import type { EngineeringSpecificationDocument } from '../src/backend/types/index';

function createValidDocument(): EngineeringSpecificationDocument {
  const traceability = [
    {
      originalRequirementId: 'REQ-F-001',
      originalRequirementTitle: 'Ticket update notifications',
      originalRequirementCategory: 'functional' as const,
      engineeringItemIds: ['ENG-FR-001'],
      relatedFindingIds: ['FIND-001'],
      evidenceClassifications: ['confirmed_requirement' as const],
      coverageStatus: 'requires_clarification' as const,
      coverageNotes: 'Linked to open finding FIND-001.',
    },
  ];

  return {
    schemaVersion: '1.0',
    specificationId: 'ENG-SPEC-100-v3-abc12345',
    source: {
      pageId: '100',
      pageTitle: 'Support Notifications PRD',
      pageVersion: 3,
      extractionId: 'ext-100-v3-111122223333',
      intelligenceAnalysisId: 'intel-100-v3-44445555',
    },
    metadata: {
      team: 'engineering',
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      generatedAt: '2026-12-12T00:00:00.000Z',
      generationStatus: 'draft',
    },
    executiveSummary: 'Engineering overview for ticket update notifications.',
    engineeringOverview: {
      featureOverview: 'Notify users when support tickets change.',
      productBehaviourToImplement: ['Send ticket update notifications'],
      majorEngineeringConsiderations: ['Delivery channels are undefined'],
      knownTechnicalUnknowns: ['Which notification channels are required?'],
    },
    engineeringObjectives: [],
    functionalRequirements: [
      {
        id: 'ENG-FR-001',
        originalRequirementId: 'REQ-F-001',
        title: 'Notify users on ticket update',
        description:
          'The system must notify users when support tickets are updated.',
        expectedBehaviour: 'Trigger notification workflow upon ticket change.',
        evidenceClassification: 'confirmed_requirement',
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: ['FIND-001'],
        sourceEvidence: [
          {
            quote:
              'Users should receive notifications when support tickets are updated.',
            section: 'Notifications',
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
    engineeringAcceptanceCriteria: [
      {
        id: 'ENG-AC-001',
        title: 'Candidate delivery check',
        description: 'Verify delivery status is recorded on ticket update.',
        approvalStatus: 'candidate_requires_approval',
        gapIdentified: 'PRD does not define verifiable acceptance criteria.',
        evidenceClassification: 'recommended_approach',
        relatedRequirementIds: ['REQ-F-001'],
        relatedFindingIds: [],
        sourceEvidence: [],
      },
    ],
    implementationConsiderations: [],
    requirementTraceability: traceability,
    traceabilitySummary: calculateTraceabilitySummary(traceability),
  };
}

test('ENGINEERING_SPEC_JSON_SCHEMA is clean Gemini-compatible JSON Schema without $schema, $defs, or $ref', () => {
  const serialized = JSON.stringify(ENGINEERING_SPEC_JSON_SCHEMA);
  assert.equal('$schema' in ENGINEERING_SPEC_JSON_SCHEMA, false);
  assert.equal(serialized.includes('"$defs"'), false);
  assert.equal(serialized.includes('"$ref"'), false);
  assert.equal(ENGINEERING_SPEC_JSON_SCHEMA.type, 'object');
  assert.ok(serialized.length < 10_000);
  const properties = ENGINEERING_SPEC_JSON_SCHEMA.properties as Record<
    string,
    unknown
  >;
  assert.ok(properties.executiveSummary);
  assert.ok(properties.featureOverview);
  assert.ok(properties.items);
});

test('validates complete EngineeringSpecificationDocument and rejects candidate AC marked confirmed_requirement', () => {
  const validDoc = createValidDocument();
  assert.equal(validateEngineeringSpecificationDocument(validDoc).ok, true);

  const invalidCandidateAc = createValidDocument();
  invalidCandidateAc.engineeringAcceptanceCriteria[0].evidenceClassification =
    'confirmed_requirement';
  const candidateCheck =
    validateEngineeringSpecificationDocument(invalidCandidateAc);
  assert.equal(candidateCheck.ok, false);
  if (!candidateCheck.ok) {
    assert.match(candidateCheck.issues[0], /Candidate acceptance criteria requiring approval/i);
  }
});

test('rejects duplicate item IDs across sections and mismatched traceabilitySummary counts', () => {
  const dupDoc = createValidDocument();
  dupDoc.engineeringObjectives.push({
    id: 'ENG-FR-001',
    title: 'Duplicate ID',
    description: 'Conflicts with ENG-FR-001',
    evidenceClassification: 'derived_requirement',
    relatedRequirementIds: ['REQ-F-001'],
    relatedFindingIds: [],
    sourceEvidence: [],
  });
  const dupCheck = validateEngineeringSpecificationDocument(dupDoc);
  assert.equal(dupCheck.ok, false);
  if (!dupCheck.ok) {
    assert.match(dupCheck.issues[0], /Duplicate engineering specification item ID/);
  }

  const badSummaryDoc = createValidDocument();
  badSummaryDoc.traceabilitySummary.fullyAddressed = 99;
  const sumCheck = validateEngineeringSpecificationDocument(badSummaryDoc);
  assert.equal(sumCheck.ok, false);
});

test('validates raw payload and request schemas for editing, recommendations, clarifications, and review status', () => {
  const rawResult = validateRawEngineeringSpecPayload({
    executiveSummary: 'Overview',
    featureOverview: 'Feature overview',
    productBehaviourToImplement: ['Behaviour'],
    majorEngineeringConsiderations: [],
    knownTechnicalUnknowns: [],
    items: [],
  });
  assert.equal(rawResult.ok, true);

  assert.equal(
    validateEditEngineeringSpecItemRequest({
      specificationId: 'ENG-SPEC-1',
      sectionKey: 'functionalRequirements',
      itemId: 'ENG-FR-001',
      title: 'Updated title',
      description: 'Updated description',
    }).ok,
    true,
  );
  assert.equal(
    validateEditEngineeringSpecItemRequest({
      specificationId: 'ENG-SPEC-1',
      sectionKey: 'functionalRequirements',
      itemId: 'ENG-FR-001',
      title: '  ',
      description: 'Valid description',
    }).ok,
    false,
  );

  assert.equal(
    validateDecideEngineeringRecommendationRequest({
      specificationId: 'ENG-SPEC-1',
      sectionKey: 'systemComponents',
      itemId: 'ENG-COMP-001',
      status: 'accepted',
      note: 'Approved in arch review',
    }).ok,
    true,
  );

  assert.equal(
    validateUpsertEngineeringClarificationRequest({
      specificationId: 'ENG-SPEC-1',
      title: 'Channels',
      question: 'Which channels?',
      answer: 'Email + In-App',
      approvalStatus: 'approved',
      relatedRequirementIds: ['REQ-F-001'],
      relatedFindingIds: ['FIND-001'],
    }).ok,
    true,
  );

  assert.equal(
    validateUpdateEngineeringSpecReviewRequest({
      specificationId: 'ENG-SPEC-1',
      status: 'approved',
      reviewNotes: 'LGTM',
    }).ok,
    true,
  );
  assert.equal(
    validateUpdateEngineeringSpecReviewRequest({
      specificationId: 'ENG-SPEC-1',
      status: 'auto_approved',
    }).ok,
    false,
  );
});

test('applyEditsToSpecificationDocument updates edited document without mutating original document', () => {
  const original = createValidDocument();
  const edited = applyEditsToSpecificationDocument(original, [
    {
      itemId: 'ENG-FR-001',
      sectionKey: 'functionalRequirements',
      originalTitle: original.functionalRequirements[0].title,
      originalDescription: original.functionalRequirements[0].description,
      editedTitle: 'Updated Notification Requirement',
      editedDescription: 'Send notifications via approved channels.',
      editedRationale: 'Added after PM alignment.',
      updatedAt: '2026-12-12T01:00:00.000Z',
    },
    {
      itemId: 'EXECUTIVE_SUMMARY',
      sectionKey: 'executiveSummary',
      originalTitle: 'Executive Summary',
      originalDescription: original.executiveSummary,
      editedTitle: 'Executive Summary',
      editedDescription: 'Updated executive summary.',
      updatedAt: '2026-12-12T01:05:00.000Z',
    },
  ]);

  assert.equal(original.functionalRequirements[0].title, 'Notify users on ticket update');
  assert.equal(original.executiveSummary, 'Engineering overview for ticket update notifications.');
  assert.equal(edited.functionalRequirements[0].title, 'Updated Notification Requirement');
  assert.equal(edited.functionalRequirements[0].rationale, 'Added after PM alignment.');
  assert.equal(edited.executiveSummary, 'Updated executive summary.');
});
