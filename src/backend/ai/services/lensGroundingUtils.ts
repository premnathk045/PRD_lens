import type {
  ConfluencePageData,
  EngineeringClarification,
  EngineeringSpecError,
  EngineeringSpecErrorCode,
  EngineeringSpecSectionKey,
  ExtractedPrdDocument,
  ExtractedRequirement,
  ExtractionError,
  ExtractionUsageMetadata,
  IntelligenceFinding,
  LensEvidenceClassification,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../../types/index';
import { ENGINEERING_SPEC_SECTION_KEYS } from '../schemas/engineeringSpecificationSchema';
import { AIProviderError } from '../providers/AIProvider';
import { formatPageForExtraction } from './RequirementsExtractionService';
import { deriveExtractionId } from './RequirementsIntelligenceService';

export const DEFAULT_LENS_MAX_SINGLE_PASS_CHARS = 45_000;
export const DEFAULT_LENS_MAX_BATCH_CHARS = 22_000;
export const DEFAULT_LENS_MAX_TOTAL_CHARS = 200_000;
export const DEFAULT_LENS_MAX_BATCHES = 8;

export class LensServiceError extends Error {
  readonly code: EngineeringSpecErrorCode;
  readonly retryable: boolean;
  readonly httpStatus?: number;

  constructor(error: EngineeringSpecError | ExtractionError) {
    super(error.message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'LensServiceError';
    this.code = error.code;
    this.retryable = error.retryable;
    this.httpStatus = error.httpStatus;
  }

  toEngineeringSpecError(): EngineeringSpecError {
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

export function normalizeForMatch(text: string): string {
  return text
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/^[#>*\-\s]+/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function cleanStringArray(
  values: readonly string[] | undefined,
): string[] {
  if (!values) {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of values) {
    const trimmed = val.trim();
    if (!trimmed) {
      continue;
    }
    const norm = normalizeForMatch(trimmed);
    if (!seen.has(norm)) {
      seen.add(norm);
      out.push(trimmed);
    }
  }
  return out;
}

export function cleanOptionalString(
  value: string | undefined,
): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function coerceEnum<T extends string>(
  raw: string | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  if (!raw) {
    return fallback;
  }
  const normalized = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const direct = allowed.find((a) => a === normalized);
  if (direct) {
    return direct;
  }
  return fallback;
}

export interface LensGroundingCorpus {
  normalizedFullText: string;
  normalizedEntries: string[];
  knownSectionsNormalized: Set<string>;
  requirementsById: Map<string, ExtractedRequirement>;
  findingsById: Map<string, IntelligenceFinding>;
  engineeringItemsById: Map<
    string,
    { id: string; section: EngineeringSpecSectionKey; title: string }
  >;
  clarificationsById: Map<string, EngineeringClarification>;
  approvedClarificationIds: Set<string>;
}

export function collectEngineeringItemIndex(
  engineeringSpec?: StoredEngineeringSpecification | null,
): Map<string, { id: string; section: EngineeringSpecSectionKey; title: string }> {
  const map = new Map<
    string,
    { id: string; section: EngineeringSpecSectionKey; title: string }
  >();
  if (!engineeringSpec) {
    return map;
  }
  const doc = engineeringSpec.editedSpecification;
  for (const section of ENGINEERING_SPEC_SECTION_KEYS) {
    for (const item of doc[section] ?? []) {
      map.set(item.id, { id: item.id, section, title: item.title });
    }
  }
  return map;
}

export function buildLensGroundingCorpus(params: {
  extraction: ExtractedPrdDocument;
  intelligence: StoredRequirementsIntelligence;
  clarifications: readonly EngineeringClarification[];
  engineeringSpec?: StoredEngineeringSpecification | null;
  page?: ConfluencePageData;
}): LensGroundingCorpus {
  const { extraction, intelligence, clarifications, engineeringSpec, page } =
    params;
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
        knownSectionsNormalized.add(normalizeForMatch(block.text));
      }
      if ('text' in block && typeof block.text === 'string') {
        entries.push(block.text);
      } else if (block.type === 'list') {
        entries.push(...block.items);
      } else if (block.type === 'taskList') {
        entries.push(...block.items.map((i) => i.text));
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

  const requirementsById = new Map<string, ExtractedRequirement>();
  for (const req of extraction.requirements) {
    requirementsById.set(req.id, req);
    entries.push(req.title, req.description, req.sourceEvidence.quote);
    if (req.sourceEvidence.section) {
      entries.push(req.sourceEvidence.section);
      knownSectionsNormalized.add(normalizeForMatch(req.sourceEvidence.section));
    }
  }

  const findingsById = new Map<string, IntelligenceFinding>();
  for (const finding of intelligence.findings) {
    findingsById.set(finding.id, finding);
    entries.push(
      finding.title,
      finding.description,
      finding.clarificationQuestion,
    );
    if (finding.resolutionNote) {
      entries.push(finding.resolutionNote);
    }
    for (const ev of finding.sourceEvidence) {
      entries.push(ev.quote);
      if (ev.section) {
        entries.push(ev.section);
        knownSectionsNormalized.add(normalizeForMatch(ev.section));
      }
    }
  }

  const engineeringItemsById = collectEngineeringItemIndex(engineeringSpec);

  const clarificationsById = new Map<string, EngineeringClarification>();
  const approvedClarificationIds = new Set<string>();
  for (const clr of clarifications) {
    clarificationsById.set(clr.id, clr);
    if (clr.approvalStatus === 'approved') {
      approvedClarificationIds.add(clr.id);
      entries.push(clr.title, clr.question, clr.answer);
    }
  }

  const normalizedEntries = entries
    .map(normalizeForMatch)
    .filter((entry) => entry.length > 0);

  return {
    normalizedFullText: normalizedEntries.join(' \n '),
    normalizedEntries,
    knownSectionsNormalized,
    requirementsById,
    findingsById,
    engineeringItemsById,
    clarificationsById,
    approvedClarificationIds,
  };
}

export function isQuoteVerified(
  quote: string,
  corpus: LensGroundingCorpus,
): boolean {
  const normalizedQuote = normalizeForMatch(quote);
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

export function isSectionVerified(
  section: string,
  corpus: LensGroundingCorpus,
): boolean {
  const normalized = normalizeForMatch(section);
  if (!normalized) {
    return false;
  }
  if (corpus.knownSectionsNormalized.has(normalized)) {
    return true;
  }
  return corpus.normalizedFullText.includes(normalized);
}

export function selectRelevantSourceSections(
  page: ConfluencePageData | undefined,
  extraction: ExtractedPrdDocument,
  requirementsBatch: ExtractedRequirement[],
): string {
  if (!page) {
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

  if (page.body.blocks.length === 0) {
    return page.body.plainText.trim();
  }

  const targetSections = new Set<string>();
  const batchQuotes: string[] = [];
  for (const req of requirementsBatch) {
    if (req.sourceEvidence.section) {
      targetSections.add(normalizeForMatch(req.sourceEvidence.section));
    }
    const q = normalizeForMatch(req.sourceEvidence.quote);
    if (q.length >= 6) {
      batchQuotes.push(q);
    }
  }

  interface SectionGroup {
    headingLine?: string;
    headingNormalized: string;
    bodyLines: string[];
  }

  const groups: SectionGroup[] = [];
  let currentGroup: SectionGroup = {
    headingNormalized: normalizeForMatch(page.title),
    bodyLines: [],
  };

  for (const block of page.body.blocks) {
    if (block.type === 'heading') {
      if (currentGroup.headingLine || currentGroup.bodyLines.length > 0) {
        groups.push(currentGroup);
      }
      currentGroup = {
        headingLine: `${'#'.repeat(block.level)} ${block.text}`,
        headingNormalized: normalizeForMatch(block.text),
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
    const groupTextNorm = normalizeForMatch(group.bodyLines.join(' '));
    const matchesSection = targetSections.has(group.headingNormalized);
    const matchesQuote =
      batchQuotes.length > 0 &&
      batchQuotes.some((quote) => groupTextNorm.includes(quote));

    if (
      (targetSections.size === 0 && batchQuotes.length === 0) ||
      matchesSection ||
      matchesQuote
    ) {
      selectedLines.push(...group.bodyLines);
    }
  }

  return selectedLines.join('\n\n').trim();
}

export function buildRequirementBatches(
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

export function mergeUsageMetadata(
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

export function validateUpstreamPreconditions(params: {
  lensLabel: string;
  savedExtraction: StoredPrdAnalysis;
  savedIntelligence: StoredRequirementsIntelligence;
  page?: ConfluencePageData;
  maxTotalChars: number;
}): {
  extractionId: string;
  intelligenceAnalysisId: string;
  totalSourceChars: number;
} {
  const { lensLabel, savedExtraction, savedIntelligence, page, maxTotalChars } =
    params;

  if (!savedExtraction?.extraction) {
    throw new LensServiceError({
      code: 'EXTRACTION_REQUIRED',
      retryable: false,
      message: `Complete Phase 3 Requirements Extraction before generating a ${lensLabel}.`,
    });
  }

  if (page && savedExtraction.pageVersion !== page.version.number) {
    throw new LensServiceError({
      code: 'STALE_EXTRACTION',
      retryable: true,
      message: `Phase 3 extraction ran on PRD v${savedExtraction.pageVersion}, while the current PRD is v${page.version.number}. Re-extract requirements first.`,
    });
  }

  const extractionId = deriveExtractionId(savedExtraction);

  if (!savedIntelligence?.analysisId) {
    throw new LensServiceError({
      code: 'INTELLIGENCE_REQUIRED',
      retryable: false,
      message: `Run Phase 4 Requirements Intelligence before generating a ${lensLabel}.`,
    });
  }

  if (
    savedIntelligence.source.extractionId !== extractionId ||
    (page && savedIntelligence.source.pageVersion !== page.version.number)
  ) {
    throw new LensServiceError({
      code: 'STALE_INTELLIGENCE',
      retryable: true,
      message: `Phase 4 Requirements Intelligence is outdated relative to the current PRD or extraction. Refresh intelligence before generating a ${lensLabel}.`,
    });
  }

  const totalSourceChars =
    (page ? formatPageForExtraction(page).length : 0) +
    JSON.stringify(savedExtraction.extraction).length +
    JSON.stringify(savedIntelligence.findings).length;

  if (totalSourceChars > maxTotalChars) {
    throw new LensServiceError({
      code: 'OVERSIZED_PRD',
      retryable: false,
      message: `PRD and upstream intelligence (${totalSourceChars.toLocaleString()} characters) exceed the maximum ${lensLabel} limit (${maxTotalChars.toLocaleString()} characters).`,
    });
  }

  return {
    extractionId,
    intelligenceAnalysisId: savedIntelligence.analysisId,
    totalSourceChars,
  };
}

export function sanitizeItemEvidenceAndLinks(params: {
  rawRelatedReqIds: readonly string[];
  rawRelatedFindingIds: readonly string[];
  rawRelatedEngItemIds?: readonly string[];
  rawClarificationIds?: readonly string[];
  rawSourceEvidence: ReadonlyArray<{
    quote: string;
    section?: string;
    requirementId?: string;
  }>;
  rawClassification: LensEvidenceClassification;
  corpus: LensGroundingCorpus;
  counters: {
    removedUnknownRequirementIdsCount: number;
    removedUnknownFindingIdsCount: number;
    removedUnsupportedQuotesCount: number;
    classificationAdjustmentsCount: number;
  };
}): {
  relatedRequirementIds: string[];
  relatedFindingIds: string[];
  relatedEngineeringItemIds: string[];
  clarificationIds: string[];
  sourceEvidence: Array<{ quote: string; section?: string; requirementId?: string }>;
  evidenceClassification: LensEvidenceClassification;
  validationNotes: string[];
} {
  const { corpus, counters } = params;
  const validationNotes: string[] = [];

  const relatedRequirementIds: string[] = [];
  const seenReqIds = new Set<string>();
  for (const reqId of params.rawRelatedReqIds) {
    const trimmed = reqId.trim();
    if (!trimmed) continue;
    if (!corpus.requirementsById.has(trimmed)) {
      counters.removedUnknownRequirementIdsCount += 1;
      continue;
    }
    if (!seenReqIds.has(trimmed)) {
      seenReqIds.add(trimmed);
      relatedRequirementIds.push(trimmed);
    }
  }

  const relatedFindingIds: string[] = [];
  const seenFindingIds = new Set<string>();
  for (const findId of params.rawRelatedFindingIds) {
    const trimmed = findId.trim();
    if (!trimmed) continue;
    if (!corpus.findingsById.has(trimmed)) {
      counters.removedUnknownFindingIdsCount += 1;
      continue;
    }
    if (!seenFindingIds.has(trimmed)) {
      seenFindingIds.add(trimmed);
      relatedFindingIds.push(trimmed);
    }
  }

  const relatedEngineeringItemIds: string[] = [];
  const seenEngIds = new Set<string>();
  for (const engId of params.rawRelatedEngItemIds ?? []) {
    const trimmed = engId.trim();
    if (!trimmed) continue;
    if (!corpus.engineeringItemsById.has(trimmed)) {
      continue;
    }
    if (!seenEngIds.has(trimmed)) {
      seenEngIds.add(trimmed);
      relatedEngineeringItemIds.push(trimmed);
    }
  }

  const clarificationIds: string[] = [];
  const seenClarIds = new Set<string>();
  for (const clrId of params.rawClarificationIds ?? []) {
    const trimmed = clrId.trim();
    if (!trimmed) continue;
    if (!corpus.approvedClarificationIds.has(trimmed)) {
      continue;
    }
    if (!seenClarIds.has(trimmed)) {
      seenClarIds.add(trimmed);
      clarificationIds.push(trimmed);
    }
  }

  const sourceEvidence: Array<{
    quote: string;
    section?: string;
    requirementId?: string;
  }> = [];
  const seenQuotes = new Set<string>();
  for (const ev of params.rawSourceEvidence) {
    const quote = ev.quote.trim();
    if (!quote || !isQuoteVerified(quote, corpus)) {
      counters.removedUnsupportedQuotesCount += 1;
      continue;
    }
    const norm = normalizeForMatch(quote);
    if (seenQuotes.has(norm)) continue;
    seenQuotes.add(norm);

    const verifiedReqId =
      ev.requirementId && corpus.requirementsById.has(ev.requirementId.trim())
        ? ev.requirementId.trim()
        : undefined;
    if (verifiedReqId && !seenReqIds.has(verifiedReqId)) {
      seenReqIds.add(verifiedReqId);
      relatedRequirementIds.push(verifiedReqId);
    }
    const verifiedSection =
      ev.section && isSectionVerified(ev.section, corpus)
        ? ev.section.trim()
        : undefined;

    sourceEvidence.push({
      quote,
      ...(verifiedSection ? { section: verifiedSection } : {}),
      ...(verifiedReqId ? { requirementId: verifiedReqId } : {}),
    });
  }

  let evidenceClassification = params.rawClassification;
  const hasExplicitReqSupport = relatedRequirementIds.some(
    (id) =>
      corpus.requirementsById.get(id)?.evidenceClassification === 'explicit',
  );
  const hasApprovedClarification = clarificationIds.length > 0;
  const hasVerifiedSupport =
    sourceEvidence.length > 0 || relatedRequirementIds.length > 0;

  if (
    evidenceClassification === 'confirmed_requirement' &&
    !hasExplicitReqSupport &&
    !hasApprovedClarification
  ) {
    evidenceClassification = hasVerifiedSupport
      ? 'derived_requirement'
      : 'recommended_approach';
    counters.classificationAdjustmentsCount += 1;
    validationNotes.push(
      'Downgraded from confirmed_requirement because no explicit PRD requirement or approved clarification supported it.',
    );
  }

  // Inherit cross-lens Engineering item IDs sharing the same requirements if none supplied
  if (relatedEngineeringItemIds.length === 0 && relatedRequirementIds.length > 0) {
    // Callers can enrich via requirement-to-engineering map when desired.
  }

  return {
    relatedRequirementIds,
    relatedFindingIds,
    relatedEngineeringItemIds,
    clarificationIds,
    sourceEvidence,
    evidenceClassification,
    validationNotes,
  };
}

export function mapAIProviderError(
  error: unknown,
  lensLabel: string,
): LensServiceError {
  if (error instanceof LensServiceError) {
    return error;
  }
  if (error instanceof AIProviderError) {
    return new LensServiceError({
      code: error.code,
      message: error.message,
      retryable: error.retryable,
      httpStatus: error.httpStatus,
    });
  }
  return new LensServiceError({
    code: 'UNKNOWN_ERROR',
    retryable: true,
    message: `Unexpected error while generating ${lensLabel}.`,
  });
}

export function buildSpecificationId(
  prefix: 'DES-SPEC' | 'QA-SPEC',
  pageId: string,
  pageVersion: number,
  suffix: string,
): string {
  const safePage = pageId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${prefix}-${safePage}-v${pageVersion}-${suffix}`;
}
