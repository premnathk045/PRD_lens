import { createHash, randomUUID } from 'node:crypto';
import type {
  ConfluencePageData,
  ExtractionError,
  ExtractionUsageMetadata,
  ExtractedPrdDocument,
  ExtractedRequirement,
  FindingCategory,
  FindingConfidence,
  FindingEvidenceVerification,
  FindingSeverity,
  FindingSourceEvidence,
  IntelligenceError,
  IntelligenceErrorCode,
  IntelligenceFinding,
  IntelligenceValidationSummary,
  PreviousFindingDecision,
  RequirementsIntelligenceDocument,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../../types/index';
import {
  buildRequirementsIntelligenceUserPrompt,
  REQUIREMENTS_INTELLIGENCE_SYSTEM_INSTRUCTION,
} from '../prompts/requirementsIntelligencePrompt';
import { AIProviderError, type AIProvider } from '../providers/AIProvider';
import {
  calculateAnalysisSummary,
  calculateCategorySummary,
  INTELLIGENCE_JSON_SCHEMA,
  INTELLIGENCE_SCHEMA_VERSION,
  validateRawIntelligencePayload,
  validateRequirementsIntelligenceDocument,
} from '../schemas/intelligenceSchema';
import type {
  IntelligenceServiceInput,
  IntelligenceServiceOutput,
  RawIntelligenceFinding,
  RawIntelligencePayload,
} from '../types/Intelligence.types';
import {
  defaultAIProviderFactory,
  type AIProviderFactory,
  type AIProviderRequestOptions,
} from './AIProviderFactory';
import { formatPageForExtraction } from './RequirementsExtractionService';

export const DEFAULT_INTELLIGENCE_MAX_SINGLE_PASS_CHARS = 45_000;
export const DEFAULT_INTELLIGENCE_MAX_BATCH_CHARS = 22_000;
export const DEFAULT_INTELLIGENCE_MAX_TOTAL_CHARS = 200_000;
export const DEFAULT_INTELLIGENCE_MAX_BATCHES = 8;

const SEVERITY_RANK: Record<FindingSeverity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const CONFIDENCE_RANK: Record<FindingConfidence, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

const CATEGORY_PRIORITY_RANK: Record<FindingCategory, number> = {
  conflict: 6,
  incomplete_acceptance_criteria: 5,
  ambiguity: 4,
  missing_requirement: 3,
  risk: 2,
  unanswered_question: 1,
};

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'when',
  'what',
  'which',
  'should',
  'must',
  'could',
  'would',
  'have',
  'has',
  'are',
  'not',
  'into',
  'will',
  'can',
  'does',
  'their',
  'about',
  'there',
  'they',
  'been',
  'being',
  'than',
  'then',
  'only',
  'also',
  'such',
  'user',
  'users',
  'system',
  'requirement',
  'requirements',
]);

export interface RequirementsIntelligenceServiceOptions {
  provider?: AIProvider;
  providerFactory?: AIProviderFactory;
  maxSinglePassChars?: number;
  maxBatchChars?: number;
  maxTotalChars?: number;
  maxBatches?: number;
}

export class IntelligenceServiceError extends Error {
  readonly code: IntelligenceErrorCode;
  readonly retryable: boolean;
  readonly httpStatus?: number;

  constructor(error: IntelligenceError | ExtractionError) {
    super(error.message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'IntelligenceServiceError';
    this.code = error.code;
    this.retryable = error.retryable;
    this.httpStatus = error.httpStatus;
  }

  toIntelligenceError(): IntelligenceError {
    return {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      ...(typeof this.httpStatus === 'number'
        ? { httpStatus: this.httpStatus }
        : {}),
    };
  }
}

export function deriveExtractionId(analysis: StoredPrdAnalysis): string {
  const hash = createHash('sha256')
    .update(
      JSON.stringify({
        pageId: analysis.pageId,
        pageVersion: analysis.pageVersion,
        analyzedAt: analysis.analyzedAt,
        extraction: analysis.extraction,
      }),
    )
    .digest('hex')
    .slice(0, 12);
  return `ext-${analysis.pageId}-v${analysis.pageVersion}-${hash}`;
}

function normalizeForQuoteMatch(text: string): string {
  return text
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/^[#>*\-\s]+/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function tokenizeSignificantWords(text: string): Set<string> {
  const normalized = normalizeForQuoteMatch(text).replace(/[^a-z0-9\s]/g, ' ');
  const tokens = normalized
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
  return new Set(tokens);
}

function calculateTokenJaccard(a: string, b: string): number {
  const setA = tokenizeSignificantWords(a);
  const setB = tokenizeSignificantWords(b);
  if (setA.size === 0 || setB.size === 0) {
    return 0;
  }
  let intersection = 0;
  setA.forEach((token) => {
    if (setB.has(token)) {
      intersection += 1;
    }
  });
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

interface GroundingCorpus {
  normalizedFullText: string;
  normalizedEntries: string[];
  knownSectionsNormalized: Set<string>;
  validRequirementIds: Set<string>;
}

function buildGroundingCorpus(
  extraction: ExtractedPrdDocument,
  page?: ConfluencePageData,
): GroundingCorpus {
  const entries: string[] = [];
  const knownSectionsNormalized = new Set<string>();

  if (page) {
    const formatted = formatPageForExtraction(page);
    if (formatted) {
      entries.push(formatted);
    }
    if (page.body.plainText) {
      entries.push(page.body.plainText);
    }
    for (const block of page.body.blocks) {
      if (block.type === 'heading' && block.text.trim()) {
        knownSectionsNormalized.add(normalizeForQuoteMatch(block.text));
      }
      if ('text' in block && typeof block.text === 'string') {
        entries.push(block.text);
      } else if (block.type === 'list') {
        entries.push(...block.items);
      } else if (block.type === 'taskList') {
        entries.push(...block.items.map((item) => item.text));
      } else if (block.type === 'table') {
        entries.push(...block.headers, ...block.rows.flat());
      }
    }
  }

  entries.push(
    extraction.source.pageTitle,
    extraction.executiveSummary,
    extraction.problemStatement,
    ...extraction.objectives,
    ...extraction.personas,
    ...extraction.constraints,
    ...extraction.assumptions,
    ...extraction.successMetrics,
    ...extraction.acceptanceCriteria,
    ...extraction.integrations,
    ...extraction.outOfScope,
  );

  const validRequirementIds = new Set<string>();
  for (const req of extraction.requirements) {
    validRequirementIds.add(req.id);
    entries.push(req.title, req.description, req.sourceEvidence.quote);
    if (req.sourceEvidence.section) {
      entries.push(req.sourceEvidence.section);
      knownSectionsNormalized.add(
        normalizeForQuoteMatch(req.sourceEvidence.section),
      );
    }
  }

  const normalizedEntries = entries
    .map(normalizeForQuoteMatch)
    .filter((entry) => entry.length > 0);

  return {
    normalizedFullText: normalizedEntries.join(' \n '),
    normalizedEntries,
    knownSectionsNormalized,
    validRequirementIds,
  };
}

function isQuoteVerified(quote: string, corpus: GroundingCorpus): boolean {
  const normalizedQuote = normalizeForQuoteMatch(quote);
  if (normalizedQuote.length < 3) {
    return false;
  }

  if (corpus.normalizedFullText.includes(normalizedQuote)) {
    return true;
  }

  return corpus.normalizedEntries.some((entry) =>
    entry.includes(normalizedQuote),
  );
}

function isSectionVerified(
  section: string,
  corpus: GroundingCorpus,
): boolean {
  const normalized = normalizeForQuoteMatch(section);
  if (!normalized) {
    return false;
  }
  if (corpus.knownSectionsNormalized.has(normalized)) {
    return true;
  }
  return corpus.normalizedFullText.includes(normalized);
}

function buildFallbackSourceFromExtraction(
  extraction: ExtractedPrdDocument,
): string {
  const lines: string[] = [];
  if (extraction.executiveSummary) {
    lines.push(`Executive Summary: ${extraction.executiveSummary}`);
  }
  if (extraction.problemStatement) {
    lines.push(`Problem Statement: ${extraction.problemStatement}`);
  }
  const seenQuotes = new Set<string>();
  for (const req of extraction.requirements) {
    const quote = req.sourceEvidence.quote.trim();
    if (quote && !seenQuotes.has(quote)) {
      seenQuotes.add(quote);
      const section = req.sourceEvidence.section
        ? `[${req.sourceEvidence.section}] `
        : '';
      lines.push(`${section}${quote}`);
    }
  }
  return lines.join('\n');
}

function selectRelevantSourceSections(
  page: ConfluencePageData | undefined,
  extraction: ExtractedPrdDocument,
  requirementsBatch: ExtractedRequirement[],
): string {
  if (!page) {
    // Requirements already include their source quotes; avoid duplicating them.
    return [
      extraction.executiveSummary
        ? `Executive Summary: ${extraction.executiveSummary}`
        : '',
      extraction.problemStatement
        ? `Problem Statement: ${extraction.problemStatement}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  const targetSections = new Set<string>();
  const batchQuotes: string[] = [];
  for (const req of requirementsBatch) {
    if (req.sourceEvidence.section) {
      targetSections.add(normalizeForQuoteMatch(req.sourceEvidence.section));
    }
    const q = normalizeForQuoteMatch(req.sourceEvidence.quote);
    if (q.length >= 6) {
      batchQuotes.push(q);
    }
  }

  const blocks = page.body.blocks;
  if (blocks.length === 0) {
    return page.body.plainText.trim();
  }

  // Group blocks under their headings so we can include any section matching
  // either a requirement's section name or a requirement's quote.
  interface SectionGroup {
    headingLine?: string;
    headingNormalized: string;
    bodyLines: string[];
  }

  const groups: SectionGroup[] = [];
  let currentGroup: SectionGroup = {
    headingNormalized: normalizeForQuoteMatch(page.title),
    bodyLines: [],
  };

  for (const block of blocks) {
    if (block.type === 'heading') {
      if (currentGroup.headingLine || currentGroup.bodyLines.length > 0) {
        groups.push(currentGroup);
      }
      currentGroup = {
        headingLine: `${'#'.repeat(block.level)} ${block.text}`,
        headingNormalized: normalizeForQuoteMatch(block.text),
        bodyLines: [],
      };
      continue;
    }

    if (block.type === 'paragraph' || block.type === 'blockquote') {
      currentGroup.bodyLines.push(block.text);
    } else if (block.type === 'list') {
      currentGroup.bodyLines.push(block.items.map((i) => `- ${i}`).join('\n'));
    } else if (block.type === 'taskList') {
      currentGroup.bodyLines.push(
        block.items
          .map((i) => `${i.done ? '[x]' : '[ ]'} ${i.text}`)
          .join('\n'),
      );
    } else if (block.type === 'table') {
      const tableLines: string[] = [];
      if (block.headers.length > 0) {
        tableLines.push(`| ${block.headers.join(' | ')} |`);
      }
      for (const row of block.rows) {
        tableLines.push(`| ${row.join(' | ')} |`);
      }
      if (tableLines.length > 0) {
        currentGroup.bodyLines.push(tableLines.join('\n'));
      }
    } else if (block.type === 'macro' && block.text) {
      currentGroup.bodyLines.push(`[${block.name}] ${block.text}`);
    }
  }

  if (currentGroup.headingLine || currentGroup.bodyLines.length > 0) {
    groups.push(currentGroup);
  }

  const selectedLines: string[] = [];
  for (const group of groups) {
    if (group.headingLine) {
      selectedLines.push(group.headingLine);
    }
    const groupTextNorm = normalizeForQuoteMatch(group.bodyLines.join(' '));
    const matchesSection = targetSections.has(group.headingNormalized);
    const matchesQuote =
      batchQuotes.length > 0 &&
      batchQuotes.some((quote) => groupTextNorm.includes(quote));

    if (
      (requirementsBatch.length > 0 &&
        (targetSections.size === 0 && batchQuotes.length === 0)) ||
      matchesSection ||
      matchesQuote
    ) {
      selectedLines.push(...group.bodyLines);
    }
  }

  return selectedLines.join('\n\n').trim();
}

function buildRequirementBatches(
  requirements: ExtractedRequirement[],
  maxBatchChars: number,
): ExtractedRequirement[][] {
  if (requirements.length === 0) {
    return [[]];
  }

  const batches: ExtractedRequirement[][] = [];
  let currentBatch: ExtractedRequirement[] = [];
  let currentChars = 0;

  for (const req of requirements) {
    const estimated = JSON.stringify(req).length;
    if (currentBatch.length > 0 && currentChars + estimated > maxBatchChars) {
      batches.push(currentBatch);
      currentBatch = [req];
      currentChars = estimated;
    } else {
      currentBatch.push(req);
      currentChars += estimated;
    }
  }

  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  return batches;
}

function mergeUsageMetadata(
  usages: Array<ExtractionUsageMetadata | undefined>,
): ExtractionUsageMetadata | undefined {
  const defined = usages.filter((u): u is ExtractionUsageMetadata => Boolean(u));
  if (defined.length === 0) {
    return undefined;
  }

  const combined: ExtractionUsageMetadata = {};
  let hasInput = false;
  let hasOutput = false;
  let hasTotal = false;
  let hasThoughts = false;
  let inputSum = 0;
  let outputSum = 0;
  let totalSum = 0;
  let thoughtsSum = 0;

  for (const u of defined) {
    if (typeof u.inputTokens === 'number') {
      hasInput = true;
      inputSum += u.inputTokens;
    }
    if (typeof u.outputTokens === 'number') {
      hasOutput = true;
      outputSum += u.outputTokens;
    }
    if (typeof u.totalTokens === 'number') {
      hasTotal = true;
      totalSum += u.totalTokens;
    }
    if (typeof u.thoughtsTokens === 'number') {
      hasThoughts = true;
      thoughtsSum += u.thoughtsTokens;
    }
  }

  if (hasInput) combined.inputTokens = inputSum;
  if (hasOutput) combined.outputTokens = outputSum;
  if (hasTotal) combined.totalTokens = totalSum;
  if (hasThoughts) combined.thoughtsTokens = thoughtsSum;

  return Object.keys(combined).length > 0 ? combined : undefined;
}

function isRoutineOrOptionalFinding(finding: RawIntelligenceFinding): boolean {
  const text = `${finding.title} ${finding.description} ${finding.impact}`.toLowerCase();
  const hasRoutineMarker =
    /\b(optional|nice[- ]to[- ]have|cosmetic|minor wording|minor detail|tooltip|placeholder text|button color|font size)\b/i.test(
      text,
    );
  const hasSevereMarker =
    /\b(security|privacy|auth|authentication|authorization|permission|compliance|gdpr|hipaa|pci|data loss|corrupt|payment|billing|outage|block|crash)\b/i.test(
      text,
    );
  return hasRoutineMarker && !hasSevereMarker;
}

function shouldDowngradeCriticalSeverity(
  finding: RawIntelligenceFinding,
  evidenceVerification: FindingEvidenceVerification,
): { severity: FindingSeverity; adjusted: boolean; note?: string } {
  if (finding.severity !== 'critical') {
    return { severity: finding.severity, adjusted: false };
  }

  if (isRoutineOrOptionalFinding(finding)) {
    return {
      severity: 'medium',
      adjusted: true,
      note: 'Downgraded severity from critical to medium because the finding describes a routine or optional detail.',
    };
  }

  if (evidenceVerification === 'unverified') {
    return {
      severity: 'high',
      adjusted: true,
      note: 'Capped severity at high because supporting evidence quotes could not be directly verified.',
    };
  }

  if (
    finding.category === 'unanswered_question' &&
    finding.confidence === 'low'
  ) {
    return {
      severity: 'high',
      adjusted: true,
      note: 'Adjusted severity from critical to high for a low-confidence unanswered question.',
    };
  }

  return { severity: finding.severity, adjusted: false };
}

function isIrrelevantOutOfScopeMissingReq(
  finding: RawIntelligenceFinding,
  extraction: ExtractedPrdDocument,
): boolean {
  if (
    finding.category !== 'missing_requirement' ||
    extraction.outOfScope.length === 0
  ) {
    return false;
  }

  const combinedText = `${finding.title} ${finding.description}`;
  return extraction.outOfScope.some((item) => {
    const normalizedItem = normalizeForQuoteMatch(item);
    if (!normalizedItem) {
      return false;
    }
    const jaccard = calculateTokenJaccard(combinedText, item);
    if (jaccard >= 0.55) {
      return true;
    }
    const itemTokens = tokenizeSignificantWords(item);
    if (itemTokens.size > 0 && itemTokens.size <= 3) {
      const titleNorm = normalizeForQuoteMatch(finding.title);
      return titleNorm.includes(normalizedItem);
    }
    return false;
  });
}

function sanitizeAndValidateFinding(
  raw: RawIntelligenceFinding,
  corpus: GroundingCorpus,
  extraction: ExtractedPrdDocument,
  stats: IntelligenceValidationSummary,
): Omit<IntelligenceFinding, 'id' | 'status'> | null {
  if (isIrrelevantOutOfScopeMissingReq(raw, extraction)) {
    stats.droppedUnsupportedCount += 1;
    return null;
  }

  const validationNotes: string[] = [];
  const relatedReqSet = new Set<string>();
  let hadInvalidReqId = false;
  let hadUnsupportedQuote = false;

  for (const rawId of raw.relatedRequirementIds) {
    const trimmedId = rawId.trim();
    if (!trimmedId) {
      continue;
    }
    if (corpus.validRequirementIds.has(trimmedId)) {
      relatedReqSet.add(trimmedId);
    } else {
      hadInvalidReqId = true;
      stats.removedUnknownRequirementIdsCount += 1;
    }
  }

  const verifiedEvidence: FindingSourceEvidence[] = [];
  const seenQuotes = new Set<string>();

  for (const ev of raw.sourceEvidence) {
    const quote = ev.quote.trim();
    let reqId = ev.requirementId?.trim();

    if (reqId && !corpus.validRequirementIds.has(reqId)) {
      hadInvalidReqId = true;
      stats.removedUnknownRequirementIdsCount += 1;
      reqId = undefined;
    } else if (reqId) {
      relatedReqSet.add(reqId);
    }

    if (!quote || !isQuoteVerified(quote, corpus)) {
      hadUnsupportedQuote = true;
      stats.removedUnsupportedQuotesCount += 1;
      continue;
    }

    let section = ev.section?.trim();
    if (section && !isSectionVerified(section, corpus)) {
      section = undefined;
      validationNotes.push(
        'Removed an unverified source section label that did not match the PRD.',
      );
    }

    const dedupeQuoteKey = `${normalizeForQuoteMatch(quote)}::${reqId ?? ''}`;
    if (!seenQuotes.has(dedupeQuoteKey)) {
      seenQuotes.add(dedupeQuoteKey);
      verifiedEvidence.push({
        quote,
        ...(section ? { section } : {}),
        ...(reqId ? { requirementId: reqId } : {}),
      });
    }
  }

  if (hadInvalidReqId) {
    validationNotes.push(
      'Removed one or more unknown requirement IDs not present in the Phase 3 extraction.',
    );
  }
  if (hadUnsupportedQuote) {
    validationNotes.push(
      'Removed one or more source quotes that could not be verified in the PRD or extraction.',
    );
  }

  const relatedRequirementIds = Array.from(relatedReqSet);

  // Conflicts must reference at least two valid requirements or two distinct verified evidence items.
  if (
    raw.category === 'conflict' &&
    relatedRequirementIds.length < 2 &&
    verifiedEvidence.length < 2
  ) {
    stats.droppedUnsupportedCount += 1;
    return null;
  }

  // Drop findings that lack both verified source quotes and valid requirement IDs.
  if (verifiedEvidence.length === 0 && relatedRequirementIds.length === 0) {
    stats.droppedUnsupportedCount += 1;
    return null;
  }

  let evidenceVerification: FindingEvidenceVerification;
  let confidence = raw.confidence;

  if (verifiedEvidence.length === 0) {
    evidenceVerification = 'unverified';
    confidence = 'low';
    validationNotes.push(
      'No verbatim source quote could be verified; finding is anchored only by requirement ID and capped at low confidence.',
    );
  } else if (hadInvalidReqId || hadUnsupportedQuote) {
    evidenceVerification = 'partial';
  } else {
    evidenceVerification = 'verified';
  }

  const severityAdjustment = shouldDowngradeCriticalSeverity(
    raw,
    evidenceVerification,
  );
  if (severityAdjustment.adjusted) {
    stats.severityAdjustmentsCount += 1;
    if (severityAdjustment.note) {
      validationNotes.push(severityAdjustment.note);
    }
  }

  const possibleInterpretations = raw.possibleInterpretations
    ?.map((item) => item.trim())
    .filter((item) => item.length > 0);

  return {
    category: raw.category,
    title: raw.title.trim(),
    description: raw.description.trim(),
    whyItMatters: raw.whyItMatters.trim(),
    ...(possibleInterpretations && possibleInterpretations.length > 0
      ? { possibleInterpretations }
      : {}),
    severity: severityAdjustment.severity,
    confidence,
    relatedRequirementIds,
    sourceEvidence: verifiedEvidence,
    impact: raw.impact.trim(),
    recommendation: raw.recommendation.trim(),
    clarificationQuestion: raw.clarificationQuestion.trim(),
    evidenceVerification,
    ...(validationNotes.length > 0
      ? { validationNotes: Array.from(new Set(validationNotes)) }
      : {}),
  };
}

function shareRequirementOrQuote(
  a: Omit<IntelligenceFinding, 'id' | 'status'>,
  b: Omit<IntelligenceFinding, 'id' | 'status'>,
): boolean {
  const reqSetA = new Set(a.relatedRequirementIds);
  if (b.relatedRequirementIds.some((id) => reqSetA.has(id))) {
    return true;
  }

  const quotesA = new Set(
    a.sourceEvidence.map((ev) => normalizeForQuoteMatch(ev.quote)),
  );
  return b.sourceEvidence.some((ev) =>
    quotesA.has(normalizeForQuoteMatch(ev.quote)),
  );
}

function areFindingsDuplicate(
  a: Omit<IntelligenceFinding, 'id' | 'status'>,
  b: Omit<IntelligenceFinding, 'id' | 'status'>,
): boolean {
  const titleA = normalizeForQuoteMatch(a.title);
  const titleB = normalizeForQuoteMatch(b.title);
  if (titleA === titleB && a.category === b.category) {
    return true;
  }

  const titleSimilarity = calculateTokenJaccard(a.title, b.title);
  if (a.category === b.category && titleSimilarity >= 0.7) {
    return true;
  }

  if (shareRequirementOrQuote(a, b)) {
    const questionSimilarity = calculateTokenJaccard(
      a.clarificationQuestion,
      b.clarificationQuestion,
    );
    const descriptionSimilarity = calculateTokenJaccard(
      a.description,
      b.description,
    );

    if (
      titleSimilarity >= 0.6 ||
      questionSimilarity >= 0.65 ||
      descriptionSimilarity >= 0.65
    ) {
      return true;
    }
  }

  return false;
}

function rankFinding(finding: Omit<IntelligenceFinding, 'id' | 'status'>): number {
  const verifiedScore =
    finding.evidenceVerification === 'verified'
      ? 3
      : finding.evidenceVerification === 'partial'
        ? 2
        : 1;
  return (
    SEVERITY_RANK[finding.severity] * 1000 +
    CONFIDENCE_RANK[finding.confidence] * 100 +
    verifiedScore * 10 +
    CATEGORY_PRIORITY_RANK[finding.category]
  );
}

function mergeTwoFindings(
  primary: Omit<IntelligenceFinding, 'id' | 'status'>,
  secondary: Omit<IntelligenceFinding, 'id' | 'status'>,
): Omit<IntelligenceFinding, 'id' | 'status'> {
  const mergedReqIds = Array.from(
    new Set([...primary.relatedRequirementIds, ...secondary.relatedRequirementIds]),
  );

  const evidenceMap = new Map<string, FindingSourceEvidence>();
  for (const ev of [...primary.sourceEvidence, ...secondary.sourceEvidence]) {
    const key = `${normalizeForQuoteMatch(ev.quote)}::${ev.requirementId ?? ''}`;
    if (!evidenceMap.has(key)) {
      evidenceMap.set(key, ev);
    }
  }

  const mergedInterpretations = Array.from(
    new Set([
      ...(primary.possibleInterpretations ?? []),
      ...(secondary.possibleInterpretations ?? []),
    ]),
  );

  const mergedNotes = Array.from(
    new Set([...(primary.validationNotes ?? []), ...(secondary.validationNotes ?? [])]),
  );

  return {
    ...primary,
    relatedRequirementIds: mergedReqIds,
    sourceEvidence: Array.from(evidenceMap.values()),
    ...(mergedInterpretations.length > 0
      ? { possibleInterpretations: mergedInterpretations }
      : {}),
    ...(mergedNotes.length > 0 ? { validationNotes: mergedNotes } : {}),
  };
}

function deduplicateFindings(
  findings: Array<Omit<IntelligenceFinding, 'id' | 'status'>>,
  stats: IntelligenceValidationSummary,
): Array<Omit<IntelligenceFinding, 'id' | 'status'>> {
  const result: Array<Omit<IntelligenceFinding, 'id' | 'status'>> = [];

  for (const candidate of findings) {
    const duplicateIndex = result.findIndex((existing) =>
      areFindingsDuplicate(existing, candidate),
    );

    if (duplicateIndex === -1) {
      result.push(candidate);
      continue;
    }

    stats.deduplicatedCount += 1;
    const existing = result[duplicateIndex];
    if (rankFinding(candidate) > rankFinding(existing)) {
      result[duplicateIndex] = mergeTwoFindings(candidate, existing);
    } else {
      result[duplicateIndex] = mergeTwoFindings(existing, candidate);
    }
  }

  return result;
}

function findMatchingPriorFinding(
  finding: Omit<IntelligenceFinding, 'id' | 'status'>,
  previousFindings: IntelligenceFinding[],
): IntelligenceFinding | undefined {
  const decidedPrior = previousFindings.filter((p) => p.status !== 'open');
  if (decidedPrior.length === 0) {
    return undefined;
  }

  return decidedPrior.find((prev) => {
    if (prev.category === finding.category) {
      if (
        normalizeForQuoteMatch(prev.title) ===
        normalizeForQuoteMatch(finding.title)
      ) {
        return true;
      }
      if (calculateTokenJaccard(prev.title, finding.title) >= 0.7) {
        return true;
      }
    }
    return (
      shareRequirementOrQuote(finding, prev) &&
      calculateTokenJaccard(prev.title, finding.title) >= 0.6
    );
  });
}

function reconcileWithPreviousAnalysis(
  findings: IntelligenceFinding[],
  previousAnalysis: StoredRequirementsIntelligence | null | undefined,
  currentExtractionId: string,
): IntelligenceFinding[] {
  if (!previousAnalysis) {
    return findings;
  }

  const sameExtraction =
    previousAnalysis.source.extractionId === currentExtractionId;

  return findings.map((finding) => {
    const matchedPrev = findMatchingPriorFinding(
      finding,
      previousAnalysis.findings,
    );
    if (!matchedPrev) {
      return finding;
    }

    const previousDecision: PreviousFindingDecision = {
      analysisId: previousAnalysis.analysisId,
      pageVersion: previousAnalysis.source.pageVersion,
      extractionId: previousAnalysis.source.extractionId,
      status: matchedPrev.status,
      ...(matchedPrev.dismissalReason
        ? { dismissalReason: matchedPrev.dismissalReason }
        : {}),
      ...(matchedPrev.resolutionNote
        ? { resolutionNote: matchedPrev.resolutionNote }
        : {}),
      ...(matchedPrev.statusUpdatedAt
        ? { updatedAt: matchedPrev.statusUpdatedAt }
        : {}),
    };

    if (sameExtraction) {
      return {
        ...finding,
        status: matchedPrev.status,
        ...(matchedPrev.statusUpdatedAt
          ? { statusUpdatedAt: matchedPrev.statusUpdatedAt }
          : {}),
        ...(matchedPrev.dismissalReason
          ? { dismissalReason: matchedPrev.dismissalReason }
          : {}),
        ...(matchedPrev.resolutionNote
          ? { resolutionNote: matchedPrev.resolutionNote }
          : {}),
        previousDecision,
      };
    }

    return {
      ...finding,
      previousDecision,
    };
  });
}

export interface RequirementsIntelligenceService {
  analyseRequirements(
    input: IntelligenceServiceInput,
  ): Promise<IntelligenceServiceOutput>;
}

export function createRequirementsIntelligenceService(
  options: RequirementsIntelligenceServiceOptions = {},
): RequirementsIntelligenceService {
  const providerFactory = options.providerFactory ?? defaultAIProviderFactory;
  const maxSinglePassChars =
    options.maxSinglePassChars ?? DEFAULT_INTELLIGENCE_MAX_SINGLE_PASS_CHARS;
  const maxBatchChars =
    options.maxBatchChars ?? DEFAULT_INTELLIGENCE_MAX_BATCH_CHARS;
  const maxTotalChars =
    options.maxTotalChars ?? DEFAULT_INTELLIGENCE_MAX_TOTAL_CHARS;
  const maxBatches = options.maxBatches ?? DEFAULT_INTELLIGENCE_MAX_BATCHES;

  function resolveProvider(aiOptions?: AIProviderRequestOptions): AIProvider {
    if (options.provider) {
      return options.provider;
    }
    try {
      return providerFactory.createProvider({
        ...aiOptions,
        feature: 'requirements_intelligence',
      });
    } catch (error) {
      if (error instanceof AIProviderError) {
        throw new IntelligenceServiceError({
          code: error.code,
          retryable: error.retryable,
          message: error.message,
          httpStatus: error.httpStatus,
        });
      }
      throw new IntelligenceServiceError({
        code: 'UNKNOWN_ERROR',
        retryable: false,
        message:
          error instanceof Error
            ? error.message
            : 'Invalid AI provider configuration.',
      });
    }
  }

  async function executeSinglePass(
    provider: AIProvider,
    extractionId: string,
    extraction: ExtractedPrdDocument,
    requirementsSubset: ExtractedRequirement[],
    sourceContextText: string,
    batchInfo?: {
      batchIndex: number;
      totalBatches: number;
      mode: 'batch' | 'cross_batch_review';
    },
  ): Promise<{
    payload: RawIntelligencePayload;
    usage?: ExtractionUsageMetadata;
  }> {
    const userPrompt = buildRequirementsIntelligenceUserPrompt({
      extractionId,
      extraction,
      requirementsSubset,
      sourceContextText,
      batchInfo,
    });

    let aiResponse;
    try {
      aiResponse = await provider.generateStructuredOutput({
        systemInstruction: REQUIREMENTS_INTELLIGENCE_SYSTEM_INSTRUCTION,
        userPrompt,
        responseJsonSchema: INTELLIGENCE_JSON_SCHEMA,
      });
    } catch (error) {
      if (error instanceof AIProviderError) {
        throw new IntelligenceServiceError({
          code: error.code,
          message: error.message,
          retryable: error.retryable,
          httpStatus: error.httpStatus,
        });
      }
      throw new IntelligenceServiceError({
        code: 'AI_UNAVAILABLE',
        message: 'AI provider failed during requirements intelligence analysis.',
        retryable: true,
      });
    }

    const validation = validateRawIntelligencePayload(aiResponse.parsedJson);
    if ('issues' in validation) {
      console.error(
        '[RequirementsIntelligenceService] Schema validation failed',
        {
          provider: aiResponse.metadata.provider,
          model: aiResponse.metadata.model,
          issueCount: validation.issues.length,
          firstIssue: validation.issues[0],
        },
      );
      throw new IntelligenceServiceError({
        code: 'SCHEMA_VALIDATION_FAILED',
        retryable: false,
        message: `AI intelligence output failed schema validation: ${validation.issues.slice(0, 3).join('; ')}`,
      });
    }

    return {
      payload: validation.data,
      usage: aiResponse.metadata.usage,
    };
  }

  return {
    async analyseRequirements(
      input: IntelligenceServiceInput,
    ): Promise<IntelligenceServiceOutput> {
      const { savedExtraction, page, previousAnalysis } = input;
      if (!savedExtraction) {
        throw new IntelligenceServiceError({
          code: 'EXTRACTION_REQUIRED',
          retryable: false,
          message:
            'A completed Phase 3 requirements extraction is required before running Requirements Intelligence.',
        });
      }

      if (page) {
        if (page.id !== savedExtraction.pageId) {
          throw new IntelligenceServiceError({
            code: 'INVALID_INPUT',
            retryable: false,
            message:
              'Phase 3 extraction does not match the current Confluence page.',
          });
        }

        if (page.version.number !== savedExtraction.pageVersion) {
          throw new IntelligenceServiceError({
            code: 'STALE_EXTRACTION',
            retryable: false,
            message: `Saved Phase 3 extraction is from page version v${savedExtraction.pageVersion}, while the current Confluence page is v${page.version.number}. Refresh and re-extract the PRD before running Requirements Intelligence.`,
          });
        }
      }

      const extraction = savedExtraction.extraction;
      const extractionId = deriveExtractionId(savedExtraction);
      const formattedSource = page
        ? formatPageForExtraction(page)
        : buildFallbackSourceFromExtraction(extraction);

      if (
        page?.body.isEmpty &&
        extraction.requirements.length === 0 &&
        !extraction.executiveSummary &&
        !extraction.problemStatement
      ) {
        throw new IntelligenceServiceError({
          code: 'EMPTY_PRD',
          retryable: false,
          message:
            'This Confluence page and extraction contain no requirements content to analyse.',
        });
      }

      const serializedExtractionChars = JSON.stringify(extraction).length;
      const combinedChars = serializedExtractionChars + formattedSource.length;

      if (combinedChars > maxTotalChars) {
        throw new IntelligenceServiceError({
          code: 'OVERSIZED_PRD',
          retryable: false,
          message: `The combined PRD and extracted requirements (${combinedChars.toLocaleString()} characters) exceed the intelligence analysis limit (${maxTotalChars.toLocaleString()}). Split large PRDs into smaller Confluence pages.`,
        });
      }

      const provider = resolveProvider(input.aiOptions);
      const passResults: Array<{
        payload: RawIntelligencePayload;
        usage?: ExtractionUsageMetadata;
      }> = [];

      if (combinedChars <= maxSinglePassChars) {
        const result = await executeSinglePass(
          provider,
          extractionId,
          extraction,
          extraction.requirements,
          formattedSource,
        );
        passResults.push(result);
      } else {
        const batches = buildRequirementBatches(
          extraction.requirements,
          maxBatchChars,
        );
        if (batches.length > maxBatches) {
          throw new IntelligenceServiceError({
            code: 'OVERSIZED_PRD',
            retryable: false,
            message: `This extraction requires ${batches.length} intelligence batches, exceeding the limit of ${maxBatches} batches. Split large PRDs into smaller Confluence pages.`,
          });
        }

        const totalPasses = batches.length > 1 ? batches.length + 1 : batches.length;

        for (let i = 0; i < batches.length; i++) {
          const batchReqs = batches[i];
          const batchSource = selectRelevantSourceSections(
            page,
            extraction,
            batchReqs,
          );
          const result = await executeSinglePass(
            provider,
            extractionId,
            extraction,
            batchReqs,
            batchSource,
            {
              batchIndex: i,
              totalBatches: totalPasses,
              mode: 'batch',
            },
          );
          passResults.push(result);
        }

        if (batches.length > 1) {
          const crossBatchSource = selectRelevantSourceSections(
            page,
            extraction,
            [],
          );
          const crossBatchResult = await executeSinglePass(
            provider,
            extractionId,
            extraction,
            extraction.requirements,
            crossBatchSource,
            {
              batchIndex: batches.length,
              totalBatches: totalPasses,
              mode: 'cross_batch_review',
            },
          );
          passResults.push(crossBatchResult);
        }
      }

      const corpus = buildGroundingCorpus(extraction, page);
      const rawFindings = passResults.flatMap((r) => r.payload.findings);
      const validationSummary: IntelligenceValidationSummary = {
        rawFindingsCount: rawFindings.length,
        deduplicatedCount: 0,
        droppedUnsupportedCount: 0,
        removedUnknownRequirementIdsCount: 0,
        removedUnsupportedQuotesCount: 0,
        severityAdjustmentsCount: 0,
      };

      const sanitizedFindings: Array<Omit<IntelligenceFinding, 'id' | 'status'>> =
        [];
      for (const rawFinding of rawFindings) {
        const sanitized = sanitizeAndValidateFinding(
          rawFinding,
          corpus,
          extraction,
          validationSummary,
        );
        if (sanitized) {
          sanitizedFindings.push(sanitized);
        }
      }

      const deduplicated = deduplicateFindings(
        sanitizedFindings,
        validationSummary,
      );

      // Sort deterministically by severity then category priority
      const sorted = [...deduplicated].sort((a, b) => {
        const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
        if (sevDiff !== 0) {
          return sevDiff;
        }
        return (
          CATEGORY_PRIORITY_RANK[b.category] -
          CATEGORY_PRIORITY_RANK[a.category]
        );
      });

      const indexedFindings: IntelligenceFinding[] = sorted.map(
        (finding, index) => ({
          id: `FIND-${String(index + 1).padStart(3, '0')}`,
          ...finding,
          status: 'open',
        }),
      );

      const reconciledFindings = reconcileWithPreviousAnalysis(
        indexedFindings,
        previousAnalysis,
        extractionId,
      );

      const mergedOverview =
        passResults
          .map((r) => r.payload.overview.trim())
          .filter(Boolean)
          .filter((text, index, arr) => arr.indexOf(text) === index)
          .join(' ') ||
        `Requirements intelligence analysis completed across ${extraction.requirements.length} extracted requirements.`;

      const generatedAt = new Date().toISOString();
      const analysisId = `intel-${extraction.source.pageId}-v${extraction.source.pageVersion}-${randomUUID().slice(0, 8)}`;

      const assembledDocument: RequirementsIntelligenceDocument = {
        schemaVersion: INTELLIGENCE_SCHEMA_VERSION,
        source: {
          pageId: extraction.source.pageId,
          pageVersion: extraction.source.pageVersion,
          extractionId,
        },
        analysisSummary: calculateAnalysisSummary(
          mergedOverview,
          reconciledFindings,
        ),
        findings: reconciledFindings,
        categorySummary: calculateCategorySummary(reconciledFindings),
        generatedAt,
        provider: provider.id,
        model: provider.model,
      };

      const docValidation =
        validateRequirementsIntelligenceDocument(assembledDocument);
      if ('issues' in docValidation) {
        throw new IntelligenceServiceError({
          code: 'SCHEMA_VALIDATION_FAILED',
          retryable: false,
          message: `Validated intelligence document failed schema invariant checks: ${docValidation.issues.slice(0, 3).join('; ')}`,
        });
      }

      const usage = mergeUsageMetadata(passResults.map((r) => r.usage));

      return {
        analysisId,
        extractionId,
        document: docValidation.data,
        provider: provider.id,
        model: provider.model,
        isMock: provider.isMock,
        ...(usage ? { usage } : {}),
        batchCount: passResults.length,
        ...(previousAnalysis
          ? { previousAnalysisId: previousAnalysis.analysisId }
          : {}),
        validationSummary,
      };
    },
  };
}

export const requirementsIntelligenceService =
  createRequirementsIntelligenceService();
