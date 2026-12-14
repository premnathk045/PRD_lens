import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EXTRACTION_JSON_SCHEMA,
  validateExtractedPrdDocument,
  validateRawExtractionPayload,
} from '../src/backend/ai/schemas/requirementsSchema';

function createValidRawPayload() {
  return {
    executiveSummary: 'Notification system for support tickets.',
    problemStatement: 'Customers miss ticket updates.',
    objectives: ['Keep customers informed on ticket progress'],
    personas: ['Support Customer', 'Support Agent'],
    requirements: [
      {
        id: 'REQ-F-001',
        type: 'functional',
        title: 'User receives ticket update notifications',
        description:
          'Users should receive notifications when support tickets are updated.',
        sourceEvidence: {
          quote:
            'Users should receive notifications when support tickets are updated.',
          section: 'Notifications',
        },
        evidenceClassification: 'explicit',
        priority: 'unspecified',
        confidence: 'high',
      },
    ],
    constraints: [],
    assumptions: [],
    successMetrics: [],
    acceptanceCriteria: [],
    integrations: [],
    outOfScope: [],
  };
}

test('EXTRACTION_JSON_SCHEMA is clean Gemini-compatible JSON Schema', () => {
  assert.equal('$schema' in EXTRACTION_JSON_SCHEMA, false);
  assert.equal(EXTRACTION_JSON_SCHEMA.type, 'object');
  const properties = EXTRACTION_JSON_SCHEMA.properties as Record<
    string,
    unknown
  >;
  assert.ok(properties.requirements);
  assert.ok(properties.executiveSummary);
});

test('validates valid raw extraction payload and complete PRD document', () => {
  const raw = createValidRawPayload();
  const rawResult = validateRawExtractionPayload(raw);
  assert.equal(rawResult.ok, true);

  const docResult = validateExtractedPrdDocument({
    schemaVersion: '1.0',
    source: {
      pageId: '123456',
      pageTitle: 'Support Notifications PRD',
      spaceId: 'SPACE_1',
      pageVersion: 3,
    },
    ...raw,
  });
  assert.equal(docResult.ok, true);
});

test('rejects invalid JSON string or unexpected non-object AI response format', () => {
  assert.throws(() => JSON.parse('{not-valid-json'));

  for (const invalidInput of [null, 'string', 42, ['array'], {}]) {
    const result = validateRawExtractionPayload(invalidInput);
    assert.equal(result.ok, false);
  }
});

test('rejects missing required fields in raw extraction payload', () => {
  const missingQuote = createValidRawPayload();
  missingQuote.requirements[0].sourceEvidence.quote = '   ';

  const quoteResult = validateRawExtractionPayload(missingQuote);
  assert.equal(quoteResult.ok, false);

  const missingSummary = createValidRawPayload() as Record<string, unknown>;
  delete missingSummary.executiveSummary;
  const summaryResult = validateRawExtractionPayload(missingSummary);
  assert.equal(summaryResult.ok, false);
});

test('rejects invalid requirement categories and evidence classifications', () => {
  const invalidCategory = createValidRawPayload();
  (invalidCategory.requirements[0] as Record<string, unknown>).type =
    'security_guess';

  const catResult = validateRawExtractionPayload(invalidCategory);
  assert.equal(catResult.ok, false);
  if (!catResult.ok) {
    assert.match(catResult.issues[0], /requirements\.0\.type/);
  }

  const invalidEvidence = createValidRawPayload();
  (
    invalidEvidence.requirements[0] as Record<string, unknown>
  ).evidenceClassification = 'speculative';

  const evResult = validateRawExtractionPayload(invalidEvidence);
  assert.equal(evResult.ok, false);
  if (!evResult.ok) {
    assert.match(evResult.issues[0], /evidenceClassification/);
  }
});

test('rejects duplicate requirement IDs in final ExtractedPrdDocument validation', () => {
  const raw = createValidRawPayload();
  raw.requirements.push({
    ...raw.requirements[0],
    id: 'REQ-F-001',
    title: 'Duplicate ID requirement',
  });

  const docResult = validateExtractedPrdDocument({
    schemaVersion: '1.0',
    source: {
      pageId: '123456',
      pageTitle: 'Example PRD',
      spaceId: 'SPACE_1',
      pageVersion: 1,
    },
    ...raw,
  });

  assert.equal(docResult.ok, false);
  if (!docResult.ok) {
    assert.match(docResult.issues[0], /Duplicate requirement ID "REQ-F-001"/);
  }
});
