import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateAnalysisSummary,
  calculateCategorySummary,
  INTELLIGENCE_JSON_SCHEMA,
  validateRawIntelligencePayload,
  validateRequirementsIntelligenceDocument,
  validateUpdateFindingStatusRequest,
} from '../src/backend/ai/schemas/intelligenceSchema';

function createValidDocument() {
  const findings = [
    {
      id: 'FIND-001',
      category: 'ambiguity' as const,
      title: 'Notification delivery method is undefined',
      description:
        'The PRD states that users receive notifications but does not specify the delivery channel.',
      whyItMatters:
        'Backend and frontend architecture depend on whether email, in-app, or push channels are required.',
      possibleInterpretations: ['In-app toast only', 'Email + in-app inbox'],
      severity: 'high' as const,
      confidence: 'high' as const,
      status: 'open' as const,
      relatedRequirementIds: ['REQ-F-001'],
      sourceEvidence: [
        {
          quote:
            'Users should receive notifications when support tickets are updated.',
          section: 'Notifications',
          requirementId: 'REQ-F-001',
        },
      ],
      impact: 'Implementation decisions may differ between teams.',
      recommendation: 'Clarify the required notification channels.',
      clarificationQuestion: 'Which notification channels should be supported?',
      evidenceVerification: 'verified' as const,
    },
  ];

  return {
    schemaVersion: '1.0' as const,
    source: {
      pageId: '123456',
      pageVersion: 3,
      extractionId: 'ext-123456-v3-abcdef123456',
    },
    analysisSummary: calculateAnalysisSummary(
      'One high-severity ambiguity identified around notification delivery.',
      findings,
    ),
    findings,
    categorySummary: calculateCategorySummary(findings),
    generatedAt: '2026-12-12T00:00:00.000Z',
    provider: 'gemini' as const,
    model: 'gemini-3.8-flash',
  };
}

test('INTELLIGENCE_JSON_SCHEMA is clean Gemini-compatible JSON Schema', () => {
  assert.equal('$schema' in INTELLIGENCE_JSON_SCHEMA, false);
  assert.equal(INTELLIGENCE_JSON_SCHEMA.type, 'object');
  const properties = INTELLIGENCE_JSON_SCHEMA.properties as Record<
    string,
    unknown
  >;
  assert.ok(properties.overview);
  assert.ok(properties.findings);
});

test('validates valid raw intelligence payload and complete intelligence document', () => {
  const rawResult = validateRawIntelligencePayload({
    overview: 'Analysis overview',
    findings: [
      {
        category: 'missing_requirement',
        title: 'Missing error handling for failed ticket updates',
        description: 'No failure behavior is specified if ticket lookup fails.',
        whyItMatters: 'Users may see silent failures without retry guidance.',
        severity: 'medium',
        confidence: 'high',
        relatedRequirementIds: ['REQ-F-001'],
        sourceEvidence: [
          {
            quote:
              'Users should receive notifications when support tickets are updated.',
            section: 'Notifications',
            requirementId: 'REQ-F-001',
          },
        ],
        impact: 'Support escalations from silent notification drops.',
        recommendation: 'Define fallback and retry behavior on API errors.',
        clarificationQuestion:
          'What should happen if the ticket notification service fails?',
      },
    ],
  });
  assert.equal(rawResult.ok, true);

  const doc = createValidDocument();
  const docResult = validateRequirementsIntelligenceDocument(doc);
  assert.equal(docResult.ok, true);
});

test('rejects invalid summary counts, duplicate finding IDs, and ungrounded findings', () => {
  const mismatchedDoc = createValidDocument();
  mismatchedDoc.analysisSummary.totalFindings = 99;
  const countCheck = validateRequirementsIntelligenceDocument(mismatchedDoc);
  assert.equal(countCheck.ok, false);

  const dupDoc = createValidDocument();
  dupDoc.findings.push({
    ...dupDoc.findings[0],
    title: 'Duplicate ID finding',
  });
  dupDoc.analysisSummary = calculateAnalysisSummary(
    dupDoc.analysisSummary.overview,
    dupDoc.findings,
  );
  dupDoc.categorySummary = calculateCategorySummary(dupDoc.findings);
  const dupCheck = validateRequirementsIntelligenceDocument(dupDoc);
  assert.equal(dupCheck.ok, false);
  if (!dupCheck.ok) {
    assert.match(dupCheck.issues[0], /Duplicate finding ID/);
  }

  const ungroundedDoc = createValidDocument();
  ungroundedDoc.findings[0].sourceEvidence = [];
  ungroundedDoc.findings[0].relatedRequirementIds = [];
  const ungroundedCheck =
    validateRequirementsIntelligenceDocument(ungroundedDoc);
  assert.equal(ungroundedCheck.ok, false);
});

test('validates finding status update payloads and rejects invalid statuses or overly long notes', () => {
  const valid = validateUpdateFindingStatusRequest({
    analysisId: 'intel-1',
    findingId: 'FIND-001',
    status: 'dismissed',
    note: 'Out of scope for MVP',
  });
  assert.equal(valid.ok, true);

  const invalidStatus = validateUpdateFindingStatusRequest({
    analysisId: 'intel-1',
    findingId: 'FIND-001',
    status: 'approved_requirement',
  });
  assert.equal(invalidStatus.ok, false);

  const longNote = validateUpdateFindingStatusRequest({
    analysisId: 'intel-1',
    findingId: 'FIND-001',
    status: 'resolved',
    note: 'x'.repeat(1001),
  });
  assert.equal(longNote.ok, false);
});
