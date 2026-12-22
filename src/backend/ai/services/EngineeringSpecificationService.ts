import { randomUUID } from 'node:crypto';
import type {
  ArchitectureArea,
  ConfluencePageData,
  EngineeringAcceptanceCriterionItem,
  EngineeringApiRequirementItem,
  EngineeringArchitectureConsiderationItem,
  EngineeringAssumptionItem,
  EngineeringBusinessLogicItem,
  EngineeringClarification,
  EngineeringCoverageStatus,
  EngineeringDataRequirementItem,
  EngineeringDependencyItem,
  EngineeringErrorHandlingItem,
  EngineeringEvidenceClassification,
  EngineeringFunctionalRequirementItem,
  EngineeringImplementationConsiderationItem,
  EngineeringIntegrationRequirementItem,
  EngineeringNonFunctionalRequirementItem,
  EngineeringObjectiveItem,
  EngineeringOpenQuestionItem,
  EngineeringPerformanceRequirementItem,
  EngineeringRequirementTraceabilityEntry,
  EngineeringRiskItem,
  EngineeringSecurityRequirementItem,
  EngineeringSourceEvidence,
  EngineeringSpecError,
  EngineeringSpecErrorCode,
  EngineeringSpecificationDocument,
  EngineeringSpecItemBase,
  EngineeringSpecSectionKey,
  EngineeringSpecValidationSummary,
  EngineeringSystemComponentItem,
  EngineeringTechnicalConstraintItem,
  ErrorScenarioType,
  ExtractedPrdDocument,
  ExtractedRequirement,
  ExtractionError,
  ExtractionUsageMetadata,
  ImplementationConsiderationType,
  IntelligenceFinding,
  NonFunctionalCategory,
  PerformanceMetricType,
  SecurityDomain,
  StoredRequirementsIntelligence,
  TechnicalConstraintCategory,
} from '../../types/index';
import {
  buildEngineeringSpecificationUserPrompt,
  ENGINEERING_SPECIFICATION_SYSTEM_INSTRUCTION,
} from '../prompts/engineeringSpecificationPrompt';
import { AIProviderError, type AIProvider } from '../providers/AIProvider';
import {
  ARCHITECTURE_AREAS,
  calculateTraceabilitySummary,
  ENGINEERING_SPEC_JSON_SCHEMA,
  ENGINEERING_SPEC_SCHEMA_VERSION,
  ENGINEERING_SPEC_SECTION_KEYS,
  ERROR_SCENARIO_TYPES,
  IMPLEMENTATION_CONSIDERATION_TYPES,
  NON_FUNCTIONAL_CATEGORIES,
  PERFORMANCE_METRIC_TYPES,
  SECURITY_DOMAINS,
  TECHNICAL_CONSTRAINT_CATEGORIES,
  validateEngineeringSpecificationDocument,
  validateRawEngineeringSpecPayload,
} from '../schemas/engineeringSpecificationSchema';
import type {
  EngineeringSpecServiceInput,
  EngineeringSpecServiceOutput,
  RawEngineeringSpecItem,
  RawEngineeringSpecPayload,
  RawNotApplicableRequirementHint,
} from '../types/EngineeringSpecification.types';
import {
  defaultAIProviderFactory,
  type AIProviderFactory,
  type AIProviderRequestOptions,
} from './AIProviderFactory';
import { formatPageForExtraction } from './RequirementsExtractionService';
import { deriveExtractionId } from './RequirementsIntelligenceService';

export const DEFAULT_ENG_SPEC_MAX_SINGLE_PASS_CHARS = 45_000;
export const DEFAULT_ENG_SPEC_MAX_BATCH_CHARS = 22_000;
export const DEFAULT_ENG_SPEC_MAX_TOTAL_CHARS = 200_000;
export const DEFAULT_ENG_SPEC_MAX_BATCHES = 8;

const SECTION_ID_PREFIX: Record<EngineeringSpecSectionKey, string> = {
  engineeringObjectives: 'ENG-OBJ',
  functionalRequirements: 'ENG-FR',
  nonFunctionalRequirements: 'ENG-NFR',
  systemComponents: 'ENG-COMP',
  architectureConsiderations: 'ENG-ARCH',
  apiRequirements: 'ENG-API',
  dataRequirements: 'ENG-DATA',
  businessLogic: 'ENG-BL',
  securityRequirements: 'ENG-SEC',
  performanceRequirements: 'ENG-PERF',
  errorHandling: 'ENG-ERR',
  integrationRequirements: 'ENG-INT',
  technicalConstraints: 'ENG-CON',
  dependencies: 'ENG-DEP',
  engineeringAssumptions: 'ENG-ASM',
  engineeringRisks: 'ENG-RISK',
  openQuestions: 'ENG-Q',
  engineeringAcceptanceCriteria: 'ENG-AC',
  implementationConsiderations: 'ENG-IMP',
};

const SUBSTANTIVE_SECTION_KEYS = new Set<EngineeringSpecSectionKey>([
  'functionalRequirements',
  'nonFunctionalRequirements',
  'systemComponents',
  'architectureConsiderations',
  'apiRequirements',
  'dataRequirements',
  'businessLogic',
  'securityRequirements',
  'performanceRequirements',
  'errorHandling',
  'integrationRequirements',
  'technicalConstraints',
  'engineeringAcceptanceCriteria',
]);

export interface EngineeringSpecificationServiceOptions {
  provider?: AIProvider;
  providerFactory?: AIProviderFactory;
  maxSinglePassChars?: number;
  maxBatchChars?: number;
  maxTotalChars?: number;
  maxBatches?: number;
}

export class EngineeringSpecServiceError extends Error {
  readonly code: EngineeringSpecErrorCode;
  readonly retryable: boolean;
  readonly httpStatus?: number;

  constructor(error: EngineeringSpecError | ExtractionError) {
    super(error.message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'EngineeringSpecServiceError';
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

export function getUnresolvedHighSeverityFindings(
  intelligence: StoredRequirementsIntelligence,
): IntelligenceFinding[] {
  return intelligence.findings.filter(
    (finding) =>
      (finding.severity === 'critical' || finding.severity === 'high') &&
      (finding.status === 'open' || finding.status === 'accepted'),
  );
}

function normalizeForMatch(text: string): string {
  return text
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/^[#>*\-\s]+/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function cleanStringArray(values: readonly string[] | undefined): string[] {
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

function cleanOptionalString(value: string | undefined): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

interface EngineeringGroundingCorpus {
  normalizedFullText: string;
  normalizedEntries: string[];
  knownSectionsNormalized: Set<string>;
  requirementsById: Map<string, ExtractedRequirement>;
  findingsById: Map<string, IntelligenceFinding>;
  clarificationsById: Map<string, EngineeringClarification>;
  approvedClarificationIds: Set<string>;
}

function buildGroundingCorpus(
  extraction: ExtractedPrdDocument,
  intelligence: StoredRequirementsIntelligence,
  clarifications: readonly EngineeringClarification[],
  page?: ConfluencePageData,
): EngineeringGroundingCorpus {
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
    entries.push(finding.title, finding.description, finding.clarificationQuestion);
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
    clarificationsById,
    approvedClarificationIds,
  };
}

function isQuoteVerified(
  quote: string,
  corpus: EngineeringGroundingCorpus,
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

function isSectionVerified(
  section: string,
  corpus: EngineeringGroundingCorpus,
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
    return buildFallbackSourceFromExtraction(extraction);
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

function coerceSubEnum<T extends string>(
  raw: string | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  if (!raw) {
    return fallback;
  }
  const normalized = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const match = allowed.find((val) => val === normalized);
  return match ?? fallback;
}

function sanitizeBaseFields(
  raw: RawEngineeringSpecItem,
  corpus: EngineeringGroundingCorpus,
  stats: EngineeringSpecValidationSummary,
  options: {
    forcedClassification?: EngineeringEvidenceClassification;
    disallowConfirmed?: boolean;
    fallbackForConfirmed?: EngineeringEvidenceClassification;
    disallowConfirmedReason?: string;
    extraReqIds?: string[];
  } = {},
): Omit<EngineeringSpecItemBase, 'id'> {
  const validationNotes: string[] = [];
  const reqSet = new Set<string>();
  const findingSet = new Set<string>();
  const clarificationSet = new Set<string>();

  for (const candidateReqId of [
    ...raw.relatedRequirementIds,
    ...(options.extraReqIds ?? []),
  ]) {
    const trimmed = candidateReqId.trim();
    if (!trimmed) {
      continue;
    }
    if (corpus.requirementsById.has(trimmed)) {
      reqSet.add(trimmed);
    } else {
      stats.removedUnknownRequirementIdsCount += 1;
      validationNotes.push(
        `Removed unknown Phase 3 requirement reference "${trimmed}".`,
      );
    }
  }

  for (const candidateFindingId of raw.relatedFindingIds) {
    const trimmed = candidateFindingId.trim();
    if (!trimmed) {
      continue;
    }
    if (corpus.findingsById.has(trimmed)) {
      findingSet.add(trimmed);
    } else {
      stats.removedUnknownFindingIdsCount += 1;
      validationNotes.push(
        `Removed unknown Phase 4 finding reference "${trimmed}".`,
      );
    }
  }

  for (const candidateClarId of raw.clarificationIds ?? []) {
    const trimmed = candidateClarId.trim();
    if (trimmed && corpus.clarificationsById.has(trimmed)) {
      clarificationSet.add(trimmed);
    }
  }

  const verifiedEvidence: EngineeringSourceEvidence[] = [];
  const seenQuotes = new Set<string>();

  for (const ev of raw.sourceEvidence) {
    const quote = ev.quote.trim();
    let reqId = ev.requirementId?.trim();

    if (reqId && !corpus.requirementsById.has(reqId)) {
      stats.removedUnknownRequirementIdsCount += 1;
      validationNotes.push(
        `Removed unknown requirement reference "${reqId}" from source evidence.`,
      );
      reqId = undefined;
    } else if (reqId) {
      reqSet.add(reqId);
    }

    if (!quote || !isQuoteVerified(quote, corpus)) {
      stats.removedUnsupportedQuotesCount += 1;
      validationNotes.push(
        'Removed unverified source evidence quote not present in source PRD or Phase 3/4 context.',
      );
      continue;
    }

    let section = ev.section?.trim();
    if (section && !isSectionVerified(section, corpus)) {
      section = undefined;
    }

    const dedupeKey = `${normalizeForMatch(quote)}::${reqId ?? ''}`;
    if (!seenQuotes.has(dedupeKey)) {
      seenQuotes.add(dedupeKey);
      verifiedEvidence.push({
        quote,
        ...(section ? { section } : {}),
        ...(reqId ? { requirementId: reqId } : {}),
      });
    }
  }

  const relatedRequirementIds = Array.from(reqSet);
  const relatedFindingIds = Array.from(findingSet);
  const clarificationIds = Array.from(clarificationSet);

  const hasVerifiedQuote = verifiedEvidence.length > 0;
  const hasExplicitRequirement = relatedRequirementIds.some(
    (id) => corpus.requirementsById.get(id)?.evidenceClassification === 'explicit',
  );
  const hasApprovedClarification = clarificationIds.some((id) =>
    corpus.approvedClarificationIds.has(id),
  );
  const hasConfirmedGround =
    hasVerifiedQuote || hasExplicitRequirement || hasApprovedClarification;
  const hasDerivedGround =
    hasVerifiedQuote ||
    relatedRequirementIds.length > 0 ||
    relatedFindingIds.length > 0 ||
    hasApprovedClarification;

  let evidenceClassification = raw.evidenceClassification;

  if (
    options.forcedClassification &&
    evidenceClassification !== options.forcedClassification
  ) {
    evidenceClassification = options.forcedClassification;
    stats.classificationAdjustmentsCount += 1;
  } else if (
    options.disallowConfirmed &&
    evidenceClassification === 'confirmed_requirement'
  ) {
    evidenceClassification =
      options.fallbackForConfirmed ?? 'recommended_approach';
    stats.classificationAdjustmentsCount += 1;
    if (options.disallowConfirmedReason) {
      validationNotes.push(options.disallowConfirmedReason);
    }
  } else if (
    evidenceClassification === 'confirmed_requirement' &&
    !hasConfirmedGround
  ) {
    evidenceClassification = hasDerivedGround ? 'derived_requirement' : 'assumption';
    stats.classificationAdjustmentsCount += 1;
    validationNotes.push(
      'Adjusted classification from confirmed_requirement because no explicit PRD quote, explicit requirement, or approved clarification supported confirmation.',
    );
  } else if (
    evidenceClassification === 'derived_requirement' &&
    !hasDerivedGround
  ) {
    evidenceClassification = 'assumption';
    stats.classificationAdjustmentsCount += 1;
    validationNotes.push(
      'Adjusted classification from derived_requirement to assumption because no source requirement or evidence anchored the derivation.',
    );
  }

  const rationale = cleanOptionalString(raw.rationale);

  return {
    title: raw.title.trim(),
    description: raw.description.trim(),
    evidenceClassification,
    relatedRequirementIds,
    relatedFindingIds,
    sourceEvidence: verifiedEvidence,
    ...(rationale ? { rationale } : {}),
    ...(clarificationIds.length > 0 ? { clarificationIds } : {}),
    ...(validationNotes.length > 0
      ? { validationNotes: Array.from(new Set(validationNotes)) }
      : {}),
  };
}

function deduplicateItemsByTitle<
  T extends Omit<EngineeringSpecItemBase, 'id'>,
>(items: T[]): T[] {
  const map = new Map<string, T>();

  for (const item of items) {
    const key = normalizeForMatch(item.title);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, item);
      continue;
    }

    // Merge traceability arrays when combining identical items across batches
    const mergedReqIds = Array.from(
      new Set([...existing.relatedRequirementIds, ...item.relatedRequirementIds]),
    );
    const mergedFindingIds = Array.from(
      new Set([...existing.relatedFindingIds, ...item.relatedFindingIds]),
    );
    const evidenceMap = new Map<string, EngineeringSourceEvidence>();
    for (const ev of [...existing.sourceEvidence, ...item.sourceEvidence]) {
      const evKey = `${normalizeForMatch(ev.quote)}::${ev.requirementId ?? ''}`;
      if (!evidenceMap.has(evKey)) {
        evidenceMap.set(evKey, ev);
      }
    }
    const mergedValidationNotes = Array.from(
      new Set([
        ...(existing.validationNotes ?? []),
        ...(item.validationNotes ?? []),
      ]),
    );
    const preferred =
      item.description.length > existing.description.length ? item : existing;
    map.set(key, {
      ...preferred,
      relatedRequirementIds: mergedReqIds,
      relatedFindingIds: mergedFindingIds,
      sourceEvidence: Array.from(evidenceMap.values()),
      ...(mergedValidationNotes.length > 0
        ? { validationNotes: mergedValidationNotes }
        : {}),
    });
  }

  return Array.from(map.values());
}

function assignDeterministicIds<T extends Omit<EngineeringSpecItemBase, 'id'>>(
  sectionKey: EngineeringSpecSectionKey,
  items: T[],
): Array<T & { id: string }> {
  const prefix = SECTION_ID_PREFIX[sectionKey];
  return items.map((item, idx) => ({
    ...item,
    id: `${prefix}-${String(idx + 1).padStart(3, '0')}`,
  }));
}

function buildRequirementTraceability(params: {
  extraction: ExtractedPrdDocument;
  intelligence: StoredRequirementsIntelligence;
  documentSections: Pick<
    EngineeringSpecificationDocument,
    EngineeringSpecSectionKey
  >;
  notApplicableHints: Map<string, string>;
  validationSummary: EngineeringSpecValidationSummary;
}): EngineeringRequirementTraceabilityEntry[] {
  const {
    extraction,
    intelligence,
    documentSections,
    notApplicableHints,
    validationSummary,
  } = params;

  const findingsById = new Map<string, IntelligenceFinding>();
  for (const finding of intelligence.findings) {
    findingsById.set(finding.id, finding);
  }

  return extraction.requirements.map((req) => {
    const linkedItems: Array<{
      sectionKey: EngineeringSpecSectionKey;
      item: EngineeringSpecItemBase;
    }> = [];

    for (const sectionKey of ENGINEERING_SPEC_SECTION_KEYS) {
      const sectionItems = documentSections[sectionKey] as EngineeringSpecItemBase[];
      for (const item of sectionItems) {
        const extraOrigId =
          sectionKey === 'functionalRequirements'
            ? (item as EngineeringFunctionalRequirementItem)
                .originalRequirementId
            : undefined;
        if (
          item.relatedRequirementIds.includes(req.id) ||
          extraOrigId === req.id
        ) {
          linkedItems.push({ sectionKey, item });
        }
      }
    }

    const engineeringItemIds = linkedItems.map((entry) => entry.item.id);
    const findingIdSet = new Set<string>();
    for (const finding of intelligence.findings) {
      if (finding.relatedRequirementIds.includes(req.id)) {
        findingIdSet.add(finding.id);
      }
    }
    for (const entry of linkedItems) {
      for (const fId of entry.item.relatedFindingIds) {
        if (findingsById.has(fId)) {
          findingIdSet.add(fId);
        }
      }
    }
    const relatedFindingIds = Array.from(findingIdSet);

    const evidenceClassifications = Array.from(
      new Set(linkedItems.map((entry) => entry.item.evidenceClassification)),
    );

    const unresolvedLinkedFindings = relatedFindingIds
      .map((id) => findingsById.get(id))
      .filter(
        (f): f is IntelligenceFinding =>
          f !== undefined && (f.status === 'open' || f.status === 'accepted'),
      );

    const hasHighOrCriticalUnresolvedFinding = unresolvedLinkedFindings.some(
      (f) => f.severity === 'critical' || f.severity === 'high',
    );

    const hasUnresolvedQuestionItem = linkedItems.some(
      (entry) =>
        entry.item.evidenceClassification === 'unresolved_question' ||
        entry.sectionKey === 'openQuestions',
    );

    const hasSubstantiveCoverage = linkedItems.some(
      (entry) =>
        SUBSTANTIVE_SECTION_KEYS.has(entry.sectionKey) &&
        (entry.item.evidenceClassification === 'confirmed_requirement' ||
          entry.item.evidenceClassification === 'derived_requirement'),
    );

    const hasAssumptionOrCandidateOnly = linkedItems.some(
      (entry) =>
        entry.item.evidenceClassification === 'assumption' ||
        (entry.sectionKey === 'engineeringAcceptanceCriteria' &&
          (entry.item as EngineeringAcceptanceCriterionItem).approvalStatus ===
            'candidate_requires_approval'),
    );

    let coverageStatus: EngineeringCoverageStatus;
    let coverageNotes: string | undefined;

    const naReason = notApplicableHints.get(req.id);
    if (
      naReason &&
      linkedItems.length === 0 &&
      !hasHighOrCriticalUnresolvedFinding
    ) {
      coverageStatus = 'not_applicable';
      coverageNotes = naReason;
    } else if (linkedItems.length === 0) {
      coverageStatus = 'requires_clarification';
      coverageNotes =
        'Missing traceability: no Engineering Specification item references this Phase 3 requirement.';
      validationSummary.missingTraceabilityCount += 1;
      validationSummary.unmappedRequirementIds.push(req.id);
    } else if (
      hasHighOrCriticalUnresolvedFinding ||
      (!hasSubstantiveCoverage && hasUnresolvedQuestionItem)
    ) {
      coverageStatus = 'requires_clarification';
      if (hasHighOrCriticalUnresolvedFinding) {
        coverageNotes =
          'Linked to unresolved high or critical Requirements Intelligence findings.';
      }
    } else if (
      hasUnresolvedQuestionItem ||
      unresolvedLinkedFindings.length > 0 ||
      !hasSubstantiveCoverage ||
      hasAssumptionOrCandidateOnly
    ) {
      coverageStatus = 'partially_addressed';
    } else {
      coverageStatus = 'fully_addressed';
    }

    return {
      originalRequirementId: req.id,
      originalRequirementTitle: req.title,
      originalRequirementCategory: req.type,
      engineeringItemIds,
      relatedFindingIds,
      evidenceClassifications,
      coverageStatus,
      ...(coverageNotes ? { coverageNotes } : {}),
    };
  });
}

export interface EngineeringSpecificationService {
  generateSpecification(
    input: EngineeringSpecServiceInput,
  ): Promise<EngineeringSpecServiceOutput>;
}

export function createEngineeringSpecificationService(
  options: EngineeringSpecificationServiceOptions = {},
): EngineeringSpecificationService {
  const providerFactory = options.providerFactory ?? defaultAIProviderFactory;
  const maxSinglePassChars =
    options.maxSinglePassChars ?? DEFAULT_ENG_SPEC_MAX_SINGLE_PASS_CHARS;
  const maxBatchChars =
    options.maxBatchChars ?? DEFAULT_ENG_SPEC_MAX_BATCH_CHARS;
  const maxTotalChars =
    options.maxTotalChars ?? DEFAULT_ENG_SPEC_MAX_TOTAL_CHARS;
  const maxBatches = options.maxBatches ?? DEFAULT_ENG_SPEC_MAX_BATCHES;

  function resolveProvider(aiOptions?: AIProviderRequestOptions): AIProvider {
    if (options.provider) {
      return options.provider;
    }
    try {
      return providerFactory.createProvider({
        ...aiOptions,
        feature: 'engineering_spec',
      });
    } catch (error) {
      if (error instanceof AIProviderError) {
        throw new EngineeringSpecServiceError({
          code: error.code,
          retryable: error.retryable,
          message: error.message,
          httpStatus: error.httpStatus,
        });
      }
      throw new EngineeringSpecServiceError({
        code: 'UNKNOWN_ERROR',
        retryable: false,
        message:
          error instanceof Error
            ? error.message
            : 'Invalid AI provider configuration.',
      });
    }
  }

  async function executeSinglePass(params: {
    provider: AIProvider;
    extractionId: string;
    intelligenceAnalysisId: string;
    extraction: ExtractedPrdDocument;
    requirementsSubset: ExtractedRequirement[];
    intelligence: StoredRequirementsIntelligence;
    findingsSubset: IntelligenceFinding[];
    clarifications: EngineeringClarification[];
    sourceContextText: string;
    batchInfo?: { batchIndex: number; totalBatches: number };
  }): Promise<{
    payload: RawEngineeringSpecPayload;
    usage?: ExtractionUsageMetadata;
  }> {
    const userPrompt = buildEngineeringSpecificationUserPrompt({
      extractionId: params.extractionId,
      intelligenceAnalysisId: params.intelligenceAnalysisId,
      extraction: params.extraction,
      requirementsSubset: params.requirementsSubset,
      intelligence: params.intelligence,
      findingsSubset: params.findingsSubset,
      clarifications: params.clarifications,
      sourceContextText: params.sourceContextText,
      batchInfo: params.batchInfo,
    });

    let aiResponse;
    try {
      aiResponse = await params.provider.generateStructuredOutput({
        systemInstruction: ENGINEERING_SPECIFICATION_SYSTEM_INSTRUCTION,
        userPrompt,
        responseJsonSchema: ENGINEERING_SPEC_JSON_SCHEMA,
      });
    } catch (error) {
      if (
        error instanceof AIProviderError ||
        (typeof error === 'object' &&
          error !== null &&
          (error as { name?: unknown }).name === 'AIProviderError' &&
          typeof (error as { code?: unknown }).code === 'string')
      ) {
        const providerErr = error as AIProviderError;
        throw new EngineeringSpecServiceError({
          code: providerErr.code,
          message: providerErr.message,
          retryable: Boolean(providerErr.retryable),
          httpStatus: providerErr.httpStatus,
        });
      }
      throw new EngineeringSpecServiceError({
        code: 'AI_UNAVAILABLE',
        message:
          'AI provider failed while generating the Engineering Specification.',
        retryable: true,
      });
    }

    const validation = validateRawEngineeringSpecPayload(aiResponse.parsedJson);
    if ('issues' in validation) {
      console.error(
        '[EngineeringSpecificationService] Schema validation failed',
        {
          provider: aiResponse.metadata.provider,
          model: aiResponse.metadata.model,
          issueCount: validation.issues.length,
          firstIssue: validation.issues[0],
        },
      );
      throw new EngineeringSpecServiceError({
        code: 'SCHEMA_VALIDATION_FAILED',
        retryable: false,
        message: `AI engineering specification failed schema validation: ${validation.issues.slice(0, 3).join('; ')}`,
      });
    }

    return {
      payload: validation.data,
      usage: aiResponse.metadata.usage,
    };
  }

  return {
    async generateSpecification(
      input: EngineeringSpecServiceInput,
    ): Promise<EngineeringSpecServiceOutput> {
      const {
        savedExtraction,
        savedIntelligence,
        page,
        clarifications = [],
        previousSpecification,
        acknowledgeUnresolvedRisks = false,
      } = input;

      if (!savedExtraction) {
        throw new EngineeringSpecServiceError({
          code: 'EXTRACTION_REQUIRED',
          retryable: false,
          message:
            'A completed Phase 3 requirements extraction is required before generating an Engineering Specification.',
        });
      }

      if (page) {
        if (page.id !== savedExtraction.pageId) {
          throw new EngineeringSpecServiceError({
            code: 'INVALID_INPUT',
            retryable: false,
            message:
              'Phase 3 extraction does not match the current Confluence page.',
          });
        }
        if (page.version.number !== savedExtraction.pageVersion) {
          throw new EngineeringSpecServiceError({
            code: 'STALE_EXTRACTION',
            retryable: false,
            message: `Saved Phase 3 extraction is from page version v${savedExtraction.pageVersion}, while the current Confluence page is v${page.version.number}. Refresh and re-extract requirements first.`,
          });
        }
      }

      const extractionId = deriveExtractionId(savedExtraction);

      if (!savedIntelligence) {
        throw new EngineeringSpecServiceError({
          code: 'INTELLIGENCE_REQUIRED',
          retryable: false,
          message:
            'A completed Phase 4 Requirements Intelligence analysis is required before generating an Engineering Specification.',
        });
      }

      if (
        savedIntelligence.source.pageId !== savedExtraction.pageId ||
        savedIntelligence.source.pageVersion !== savedExtraction.pageVersion ||
        savedIntelligence.source.extractionId !== extractionId ||
        (page && savedIntelligence.source.pageVersion !== page.version.number)
      ) {
        throw new EngineeringSpecServiceError({
          code: 'STALE_INTELLIGENCE',
          retryable: false,
          message:
            'Saved Phase 4 Requirements Intelligence is stale or mismatched against the current PRD and Phase 3 extraction. Re-run Requirements Intelligence first.',
        });
      }

      const unresolvedHighFindings =
        getUnresolvedHighSeverityFindings(savedIntelligence);
      if (unresolvedHighFindings.length > 0 && !acknowledgeUnresolvedRisks) {
        throw new EngineeringSpecServiceError({
          code: 'HIGH_SEVERITY_ACKNOWLEDGEMENT_REQUIRED',
          retryable: true,
          message: `${unresolvedHighFindings.length} high or critical Requirements Intelligence finding(s) remain unresolved. Acknowledge that these unresolved engineering questions and risks will be preserved in the specification before generating.`,
        });
      }

      const extraction = savedExtraction.extraction;
      const formattedSource = page
        ? formatPageForExtraction(page)
        : buildFallbackSourceFromExtraction(extraction);

      if (
        page?.body.isEmpty &&
        extraction.requirements.length === 0 &&
        !extraction.executiveSummary
      ) {
        throw new EngineeringSpecServiceError({
          code: 'EMPTY_PRD',
          retryable: false,
          message:
            'This Confluence page and extraction contain no PRD content to generate an Engineering Specification.',
        });
      }

      const serializedContextSize =
        JSON.stringify(extraction).length +
        JSON.stringify(savedIntelligence.findings).length +
        JSON.stringify(clarifications).length;
      const combinedChars = serializedContextSize + formattedSource.length;

      if (combinedChars > maxTotalChars) {
        throw new EngineeringSpecServiceError({
          code: 'OVERSIZED_PRD',
          retryable: false,
          message: `The combined PRD, extraction, and intelligence context (${combinedChars.toLocaleString()} characters) exceeds the processing limit (${maxTotalChars.toLocaleString()}). Split very large PRDs into smaller Confluence pages.`,
        });
      }

      const provider = resolveProvider(input.aiOptions);
      const passResults: Array<{
        payload: RawEngineeringSpecPayload;
        usage?: ExtractionUsageMetadata;
      }> = [];

      if (combinedChars <= maxSinglePassChars) {
        passResults.push(
          await executeSinglePass({
            provider,
            extractionId,
            intelligenceAnalysisId: savedIntelligence.analysisId,
            extraction,
            requirementsSubset: extraction.requirements,
            intelligence: savedIntelligence,
            findingsSubset: savedIntelligence.findings,
            clarifications,
            sourceContextText: formattedSource,
          }),
        );
      } else {
        const batches = buildRequirementBatches(
          extraction.requirements,
          maxBatchChars,
        );
        if (batches.length > maxBatches) {
          throw new EngineeringSpecServiceError({
            code: 'OVERSIZED_PRD',
            retryable: false,
            message: `This PRD requires ${batches.length} generation batches, exceeding the limit of ${maxBatches}. Split very large PRDs into smaller Confluence pages.`,
          });
        }

        for (let i = 0; i < batches.length; i++) {
          const batchReqs = batches[i];
          const batchReqIds = new Set(batchReqs.map((r) => r.id));
          const batchFindings = savedIntelligence.findings.filter(
            (f) =>
              f.relatedRequirementIds.length === 0 ||
              f.relatedRequirementIds.some((id) => batchReqIds.has(id)),
          );
          const batchSource = selectRelevantSourceSections(
            page,
            extraction,
            batchReqs,
          );

          passResults.push(
            await executeSinglePass({
              provider,
              extractionId,
              intelligenceAnalysisId: savedIntelligence.analysisId,
              extraction,
              requirementsSubset: batchReqs,
              intelligence: savedIntelligence,
              findingsSubset: batchFindings,
              clarifications,
              sourceContextText: batchSource,
              batchInfo: {
                batchIndex: i,
                totalBatches: batches.length,
              },
            }),
          );
        }
      }

      const corpus = buildGroundingCorpus(
        extraction,
        savedIntelligence,
        clarifications,
        page,
      );

      const validationSummary: EngineeringSpecValidationSummary = {
        removedUnknownRequirementIdsCount: 0,
        removedUnknownFindingIdsCount: 0,
        removedUnsupportedQuotesCount: 0,
        classificationAdjustmentsCount: 0,
        synthesizedHighSeverityItemsCount: 0,
        missingTraceabilityCount: 0,
        unmappedRequirementIds: [],
      };

      const allRawItems = passResults.flatMap((r) => r.payload.items);
      const bySection = (key: EngineeringSpecSectionKey) =>
        allRawItems.filter((item) => item.section === key);

      const rawObjectives = bySection('engineeringObjectives');
      const rawFunctional = bySection('functionalRequirements');
      const rawNonFunctional = bySection('nonFunctionalRequirements');
      const rawComponents = bySection('systemComponents');
      const rawArchitecture = bySection('architectureConsiderations');
      const rawApis = bySection('apiRequirements');
      const rawData = bySection('dataRequirements');
      const rawBusinessLogic = bySection('businessLogic');
      const rawSecurity = bySection('securityRequirements');
      const rawPerformance = bySection('performanceRequirements');
      const rawErrorHandling = bySection('errorHandling');
      const rawIntegrations = bySection('integrationRequirements');
      const rawConstraints = bySection('technicalConstraints');
      const rawDependencies = bySection('dependencies');
      const rawAssumptions = bySection('engineeringAssumptions');
      const rawRisks = bySection('engineeringRisks');
      const rawQuestions = bySection('openQuestions');
      const rawAcceptance = bySection('engineeringAcceptanceCriteria');
      const rawImplementation = bySection('implementationConsiderations');

      const objectivesSanitized = deduplicateItemsByTitle(
        rawObjectives.map((item) =>
          sanitizeBaseFields(item, corpus, validationSummary),
        ),
      );

      const functionalSanitized = deduplicateItemsByTitle(
        rawFunctional.map((item) => {
          const origReqIdRaw = cleanOptionalString(item.originalRequirementId);
          let validOrigReqId: string | undefined;
          if (origReqIdRaw) {
            if (corpus.requirementsById.has(origReqIdRaw)) {
              validOrigReqId = origReqIdRaw;
            } else {
              validationSummary.removedUnknownRequirementIdsCount += 1;
            }
          }
          const base = sanitizeBaseFields(item, corpus, validationSummary, {
            extraReqIds: validOrigReqId ? [validOrigReqId] : [],
          });
          const implNotes = cleanOptionalString(item.implementationNotes);
          const result: Omit<EngineeringFunctionalRequirementItem, 'id'> = {
            ...base,
            ...(validOrigReqId ?? base.relatedRequirementIds[0]
              ? {
                  originalRequirementId:
                    validOrigReqId ?? base.relatedRequirementIds[0],
                }
              : {}),
            expectedBehaviour:
              cleanOptionalString(item.expectedBehaviour) ??
              cleanOptionalString(item.expectedOutcome) ??
              item.description.trim(),
            ...(implNotes ? { implementationNotes: implNotes } : {}),
          };
          return result;
        }),
      );

      const nonFunctionalSanitized = deduplicateItemsByTitle(
        rawNonFunctional.map((item) => {
          const base = sanitizeBaseFields(item, corpus, validationSummary);
          const targetMetric = cleanOptionalString(item.targetMetric);
          const missingTargetQuestion = cleanOptionalString(
            item.missingTargetNote,
          );
          const result: Omit<EngineeringNonFunctionalRequirementItem, 'id'> = {
            ...base,
            category: coerceSubEnum<NonFunctionalCategory>(
              item.subCategory,
              NON_FUNCTIONAL_CATEGORIES,
              'other',
            ),
            ...(targetMetric ? { targetMetric } : {}),
            ...(missingTargetQuestion ? { missingTargetQuestion } : {}),
          };
          return result;
        }),
      );

      const componentsSanitized = deduplicateItemsByTitle(
        rawComponents.map((item) => {
          const componentStatus = item.componentStatus ?? 'proposed';
          const isProposed = componentStatus === 'proposed';
          const base = sanitizeBaseFields(item, corpus, validationSummary, {
            disallowConfirmed: isProposed,
            fallbackForConfirmed: 'recommended_approach',
            disallowConfirmedReason:
              'Proposed system components cannot be classified as confirmed_requirement; adjusted to recommended_approach.',
          });
          const result: Omit<EngineeringSystemComponentItem, 'id'> = {
            ...base,
            name: item.title.trim(),
            responsibility:
              cleanOptionalString(item.responsibility) ??
              item.description.trim(),
            componentStatus,
          };
          return result;
        }),
      );

      const architectureSanitized = deduplicateItemsByTitle(
        rawArchitecture.map((item) => {
          const base = sanitizeBaseFields(item, corpus, validationSummary);
          const confirmedConstraint = cleanOptionalString(
            item.confirmedConstraint,
          );
          const recommendedApproach = cleanOptionalString(
            item.recommendedApproach,
          );
          const result: Omit<EngineeringArchitectureConsiderationItem, 'id'> = {
            ...base,
            area: coerceSubEnum<ArchitectureArea>(
              item.subCategory,
              ARCHITECTURE_AREAS,
              'other',
            ),
            ...(confirmedConstraint ? { confirmedConstraint } : {}),
            ...(recommendedApproach ? { recommendedApproach } : {}),
          };
          return result;
        }),
      );

      const apiSanitized = deduplicateItemsByTitle(
        rawApis.map((item) => {
          const contractStatus = item.contractStatus ?? 'requires_api_design';
          const requiresDesign = contractStatus === 'requires_api_design';
          const base = sanitizeBaseFields(item, corpus, validationSummary, {
            disallowConfirmed: requiresDesign,
            fallbackForConfirmed: 'recommended_approach',
            disallowConfirmedReason:
              'API operations requiring design without an explicit PRD contract cannot be classified as confirmed_requirement.',
          });
          const result: Omit<EngineeringApiRequirementItem, 'id'> = {
            ...base,
            operation:
              cleanOptionalString(item.operation) ?? item.title.trim(),
            purpose:
              cleanOptionalString(item.purpose) ?? item.description.trim(),
            resourceOrEntity:
              cleanOptionalString(item.resourceOrEntity) ?? 'Unspecified',
            inputConsiderations: (item.inputConsiderations ?? '').trim(),
            outputConsiderations: (item.outputConsiderations ?? '').trim(),
            authRequirements: (item.authRequirements ?? '').trim(),
            errorScenarios: cleanStringArray(item.errorScenarios),
            contractStatus,
          };
          return result;
        }),
      );

      const dataSanitized = deduplicateItemsByTitle(
        rawData.map((item) => {
          const modellingStatus = item.modellingStatus ?? 'proposed_modelling';
          const isProposedModelling = modellingStatus === 'proposed_modelling';
          const base = sanitizeBaseFields(item, corpus, validationSummary, {
            disallowConfirmed: isProposedModelling,
            fallbackForConfirmed: 'recommended_approach',
            disallowConfirmedReason:
              'Proposed data modelling suggestions cannot be classified as confirmed_requirement.',
          });
          const result: Omit<EngineeringDataRequirementItem, 'id'> = {
            ...base,
            entityName:
              cleanOptionalString(item.entityName) ?? item.title.trim(),
            importantAttributes: cleanStringArray(item.importantAttributes),
            relationships: cleanStringArray(item.relationships),
            dataOwnership: (item.dataOwnership ?? '').trim(),
            validationRequirements: cleanStringArray(
              item.validationRequirements,
            ),
            lifecycleConsiderations: (item.lifecycleConsiderations ?? '').trim(),
            retentionAndDeletion: (item.retentionAndDeletion ?? '').trim(),
            sensitiveDataConsiderations: (
              item.sensitiveDataConsiderations ?? ''
            ).trim(),
            modellingStatus,
          };
          return result;
        }),
      );

      const businessLogicSanitized = deduplicateItemsByTitle(
        rawBusinessLogic.map((item) => {
          const base = sanitizeBaseFields(item, corpus, validationSummary);
          const triggerOrCondition = cleanOptionalString(
            item.triggerOrCondition,
          );
          const result: Omit<EngineeringBusinessLogicItem, 'id'> = {
            ...base,
            ...(triggerOrCondition ? { triggerOrCondition } : {}),
            expectedOutcome:
              cleanOptionalString(item.expectedOutcome) ??
              cleanOptionalString(item.expectedBehaviour) ??
              item.description.trim(),
          };
          return result;
        }),
      );

      const securitySanitized = deduplicateItemsByTitle(
        rawSecurity.map((item) => {
          const base = sanitizeBaseFields(item, corpus, validationSummary);
          const unresolvedDecision = cleanOptionalString(
            item.unresolvedDecision,
          );
          const result: Omit<EngineeringSecurityRequirementItem, 'id'> = {
            ...base,
            domain: coerceSubEnum<SecurityDomain>(
              item.subCategory,
              SECURITY_DOMAINS,
              'other',
            ),
            ...(unresolvedDecision ? { unresolvedDecision } : {}),
          };
          return result;
        }),
      );

      const performanceSanitized = deduplicateItemsByTitle(
        rawPerformance.map((item) => {
          const base = sanitizeBaseFields(item, corpus, validationSummary);
          const confirmedTarget = cleanOptionalString(item.targetMetric);
          const missingTargetNote = cleanOptionalString(item.missingTargetNote);
          const result: Omit<EngineeringPerformanceRequirementItem, 'id'> = {
            ...base,
            metricType: coerceSubEnum<PerformanceMetricType>(
              item.subCategory,
              PERFORMANCE_METRIC_TYPES,
              'other',
            ),
            ...(confirmedTarget ? { confirmedTarget } : {}),
            ...(missingTargetNote ? { missingTargetNote } : {}),
          };
          return result;
        }),
      );

      const errorHandlingSanitized = deduplicateItemsByTitle(
        rawErrorHandling.map((item) => {
          const base = sanitizeBaseFields(item, corpus, validationSummary);
          const recoveryStrategy = cleanOptionalString(item.recoveryStrategy);
          const result: Omit<EngineeringErrorHandlingItem, 'id'> = {
            ...base,
            scenarioType: coerceSubEnum<ErrorScenarioType>(
              item.subCategory,
              ERROR_SCENARIO_TYPES,
              'other',
            ),
            expectedBehaviour:
              cleanOptionalString(item.expectedBehaviour) ??
              item.description.trim(),
            ...(recoveryStrategy ? { recoveryStrategy } : {}),
          };
          return result;
        }),
      );

      const integrationsSanitized = deduplicateItemsByTitle(
        rawIntegrations.map((item) => {
          const base = sanitizeBaseFields(item, corpus, validationSummary);
          const result: Omit<EngineeringIntegrationRequirementItem, 'id'> = {
            ...base,
            systemName:
              cleanOptionalString(item.systemName) ?? item.title.trim(),
            purpose:
              cleanOptionalString(item.purpose) ?? item.description.trim(),
            informationExchanged: (item.informationExchanged ?? '').trim(),
            communicationDirection:
              item.communicationDirection ?? 'unspecified',
            knownConstraints: cleanStringArray(item.knownConstraints),
            unresolvedQuestions: cleanStringArray(item.unresolvedQuestions),
          };
          return result;
        }),
      );

      const constraintsSanitized = deduplicateItemsByTitle(
        rawConstraints.map((item) => {
          const base = sanitizeBaseFields(item, corpus, validationSummary);
          const result: Omit<EngineeringTechnicalConstraintItem, 'id'> = {
            ...base,
            constraintCategory: coerceSubEnum<TechnicalConstraintCategory>(
              item.subCategory,
              TECHNICAL_CONSTRAINT_CATEGORIES,
              'other',
            ),
          };
          return result;
        }),
      );

      const dependenciesSanitized = deduplicateItemsByTitle(
        rawDependencies.map((item) => {
          const dependencyType = item.dependencyType ?? 'derived';
          const isRecOrUnresolved =
            dependencyType === 'recommended' ||
            dependencyType === 'unresolved';
          const base = sanitizeBaseFields(item, corpus, validationSummary, {
            disallowConfirmed: isRecOrUnresolved,
            fallbackForConfirmed:
              dependencyType === 'unresolved'
                ? 'unresolved_question'
                : 'recommended_approach',
          });
          const result: Omit<EngineeringDependencyItem, 'id'> = {
            ...base,
            dependencyType,
            target:
              cleanOptionalString(item.dependencyTarget) ?? item.title.trim(),
          };
          return result;
        }),
      );

      const assumptionsSanitized = deduplicateItemsByTitle(
        rawAssumptions.map((item) =>
          sanitizeBaseFields(item, corpus, validationSummary, {
            forcedClassification: 'assumption',
          }),
        ),
      ) as Array<Omit<EngineeringAssumptionItem, 'id'>>;

      const risksSanitized = deduplicateItemsByTitle(
        rawRisks.map((item) => {
          const base = sanitizeBaseFields(item, corpus, validationSummary);
          const result: Omit<EngineeringRiskItem, 'id'> = {
            ...base,
            technicalConsequence:
              cleanOptionalString(item.technicalConsequence) ??
              item.description.trim(),
            severity: item.severityOrPriority ?? 'medium',
            suggestedMitigation:
              cleanOptionalString(item.suggestedMitigation) ??
              'Review mitigation options during technical planning.',
          };
          return result;
        }),
      );

      const questionsSanitized = deduplicateItemsByTitle(
        rawQuestions.map((item) => {
          const base = sanitizeBaseFields(item, corpus, validationSummary, {
            forcedClassification: 'unresolved_question',
          });
          const result: Omit<EngineeringOpenQuestionItem, 'id'> = {
            ...base,
            question: cleanOptionalString(item.question) ?? item.title.trim(),
            whyItMatters:
              cleanOptionalString(item.whyItMatters) ?? item.description.trim(),
            priority: item.severityOrPriority ?? 'medium',
            blocksImplementation: item.blocksImplementation ?? false,
          };
          return result;
        }),
      );

      const acceptanceSanitized = deduplicateItemsByTitle(
        rawAcceptance.map((item) => {
          const approvalStatus =
            item.approvalStatus ?? 'candidate_requires_approval';
          const isCandidate = approvalStatus === 'candidate_requires_approval';
          const base = sanitizeBaseFields(item, corpus, validationSummary, {
            disallowConfirmed: isCandidate,
            fallbackForConfirmed: 'recommended_approach',
            disallowConfirmedReason:
              'Candidate acceptance criteria requiring approval were adjusted away from confirmed_requirement.',
          });
          const gapIdentified = cleanOptionalString(item.gapIdentified);
          const result: Omit<EngineeringAcceptanceCriterionItem, 'id'> = {
            ...base,
            approvalStatus,
            ...(gapIdentified ? { gapIdentified } : {}),
          };
          return result;
        }),
      );

      const implementationSanitized = deduplicateItemsByTitle(
        rawImplementation.map((item) => {
          const base = sanitizeBaseFields(item, corpus, validationSummary);
          const result: Omit<EngineeringImplementationConsiderationItem, 'id'> = {
            ...base,
            considerationType: coerceSubEnum<ImplementationConsiderationType>(
              item.subCategory,
              IMPLEMENTATION_CONSIDERATION_TYPES,
              'other',
            ),
          };
          return result;
        }),
      );

      // Ensure NO unresolved critical/high Phase 4 finding is silently omitted.
      const coveredQuestionFindingIds = new Set(
        questionsSanitized.flatMap((q) => q.relatedFindingIds),
      );
      const coveredRiskFindingIds = new Set(
        risksSanitized.flatMap((r) => r.relatedFindingIds),
      );

      for (const finding of unresolvedHighFindings) {
        if (!coveredQuestionFindingIds.has(finding.id)) {
          questionsSanitized.push({
            title: finding.title,
            description: finding.description,
            evidenceClassification: 'unresolved_question',
            relatedRequirementIds: [...finding.relatedRequirementIds],
            relatedFindingIds: [finding.id],
            sourceEvidence: [...finding.sourceEvidence],
            question: finding.clarificationQuestion,
            whyItMatters: finding.whyItMatters,
            priority: finding.severity,
            blocksImplementation: finding.severity === 'critical',
            validationNotes: [
              `Automatically preserved from unresolved ${finding.severity}-severity Phase 4 finding ${finding.id}.`,
            ],
          });
          coveredQuestionFindingIds.add(finding.id);
          validationSummary.synthesizedHighSeverityItemsCount += 1;
        }

        if (
          finding.category === 'risk' &&
          !coveredRiskFindingIds.has(finding.id)
        ) {
          risksSanitized.push({
            title: finding.title,
            description: finding.description,
            evidenceClassification: 'unresolved_question',
            relatedRequirementIds: [...finding.relatedRequirementIds],
            relatedFindingIds: [finding.id],
            sourceEvidence: [...finding.sourceEvidence],
            technicalConsequence: finding.impact,
            severity: finding.severity,
            suggestedMitigation: finding.recommendation,
            validationNotes: [
              `Automatically preserved from unresolved ${finding.severity}-severity Phase 4 risk ${finding.id}.`,
            ],
          });
          coveredRiskFindingIds.add(finding.id);
          validationSummary.synthesizedHighSeverityItemsCount += 1;
        }
      }

      const documentSections = {
        engineeringObjectives: assignDeterministicIds(
          'engineeringObjectives',
          objectivesSanitized,
        ) as EngineeringObjectiveItem[],
        functionalRequirements: assignDeterministicIds(
          'functionalRequirements',
          functionalSanitized,
        ),
        nonFunctionalRequirements: assignDeterministicIds(
          'nonFunctionalRequirements',
          nonFunctionalSanitized,
        ),
        systemComponents: assignDeterministicIds(
          'systemComponents',
          componentsSanitized,
        ),
        architectureConsiderations: assignDeterministicIds(
          'architectureConsiderations',
          architectureSanitized,
        ),
        apiRequirements: assignDeterministicIds(
          'apiRequirements',
          apiSanitized,
        ),
        dataRequirements: assignDeterministicIds(
          'dataRequirements',
          dataSanitized,
        ),
        businessLogic: assignDeterministicIds(
          'businessLogic',
          businessLogicSanitized,
        ),
        securityRequirements: assignDeterministicIds(
          'securityRequirements',
          securitySanitized,
        ),
        performanceRequirements: assignDeterministicIds(
          'performanceRequirements',
          performanceSanitized,
        ),
        errorHandling: assignDeterministicIds(
          'errorHandling',
          errorHandlingSanitized,
        ),
        integrationRequirements: assignDeterministicIds(
          'integrationRequirements',
          integrationsSanitized,
        ),
        technicalConstraints: assignDeterministicIds(
          'technicalConstraints',
          constraintsSanitized,
        ),
        dependencies: assignDeterministicIds(
          'dependencies',
          dependenciesSanitized,
        ),
        engineeringAssumptions: assignDeterministicIds(
          'engineeringAssumptions',
          assumptionsSanitized,
        ) as EngineeringAssumptionItem[],
        engineeringRisks: assignDeterministicIds(
          'engineeringRisks',
          risksSanitized,
        ),
        openQuestions: assignDeterministicIds(
          'openQuestions',
          questionsSanitized,
        ),
        engineeringAcceptanceCriteria: assignDeterministicIds(
          'engineeringAcceptanceCriteria',
          acceptanceSanitized,
        ),
        implementationConsiderations: assignDeterministicIds(
          'implementationConsiderations',
          implementationSanitized,
        ),
      };

      const notApplicableHints = new Map<string, string>();
      for (const pass of passResults) {
        for (const hint of pass.payload.notApplicableRequirements ??
          ([] as RawNotApplicableRequirementHint[])) {
          const reqId = hint.requirementId.trim();
          const reason = hint.reason.trim();
          if (reqId && reason && corpus.requirementsById.has(reqId)) {
            notApplicableHints.set(reqId, reason);
          }
        }
      }

      const requirementTraceability = buildRequirementTraceability({
        extraction,
        intelligence: savedIntelligence,
        documentSections,
        notApplicableHints,
        validationSummary,
      });

      const mergedExecSummary =
        cleanStringArray(passResults.map((r) => r.payload.executiveSummary)).join(
          ' ',
        ) ||
        `Engineering specification generated for "${extraction.source.pageTitle}" across ${extraction.requirements.length} product requirements.`;

      const firstPass = passResults[0]?.payload;
      const engineeringOverview = {
        featureOverview:
          cleanOptionalString(firstPass?.featureOverview) ?? mergedExecSummary,
        productBehaviourToImplement: cleanStringArray(
          passResults.flatMap((r) => r.payload.productBehaviourToImplement),
        ),
        majorEngineeringConsiderations: cleanStringArray(
          passResults.flatMap((r) => r.payload.majorEngineeringConsiderations),
        ),
        knownTechnicalUnknowns: cleanStringArray([
          ...passResults.flatMap((r) => r.payload.knownTechnicalUnknowns),
          ...documentSections.openQuestions.map((q) => q.question),
        ]),
      };

      const generatedAt = new Date().toISOString();
      const specificationId = `ENG-SPEC-${extraction.source.pageId}-v${extraction.source.pageVersion}-${randomUUID().slice(0, 8)}`;

      const assembledDocument: EngineeringSpecificationDocument = {
        schemaVersion: ENGINEERING_SPEC_SCHEMA_VERSION,
        specificationId,
        source: {
          pageId: extraction.source.pageId,
          pageTitle: extraction.source.pageTitle,
          pageVersion: extraction.source.pageVersion,
          extractionId,
          intelligenceAnalysisId: savedIntelligence.analysisId,
        },
        metadata: {
          team: 'engineering',
          provider: provider.id,
          model: provider.model,
          generatedAt,
          generationStatus: 'draft',
        },
        executiveSummary: mergedExecSummary,
        engineeringOverview,
        ...documentSections,
        requirementTraceability,
        traceabilitySummary: calculateTraceabilitySummary(
          requirementTraceability,
        ),
      };

      const docValidation =
        validateEngineeringSpecificationDocument(assembledDocument);
      if ('issues' in docValidation) {
        throw new EngineeringSpecServiceError({
          code: 'SCHEMA_VALIDATION_FAILED',
          retryable: false,
          message: `Validated engineering specification failed schema checks: ${docValidation.issues.slice(0, 3).join('; ')}`,
        });
      }

      const usage = mergeUsageMetadata(passResults.map((r) => r.usage));

      return {
        specificationId,
        extractionId,
        intelligenceAnalysisId: savedIntelligence.analysisId,
        document: docValidation.data,
        provider: provider.id,
        model: provider.model,
        isMock: provider.isMock,
        ...(usage ? { usage } : {}),
        batchCount: passResults.length,
        ...(previousSpecification
          ? { previousSpecificationId: previousSpecification.specificationId }
          : {}),
        acknowledgedUnresolvedRisks: acknowledgeUnresolvedRisks,
        validationSummary,
      };
    },
  };
}

export const engineeringSpecificationService =
  createEngineeringSpecificationService();
