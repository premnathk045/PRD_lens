import type {
  ConfluenceContentBlock,
  ConfluencePageData,
  ExtractedPrdDocument,
  ExtractedRequirement,
  ExtractionError,
  ExtractionErrorCode,
  ExtractionUsageMetadata,
  RequirementCategory,
} from '../../types/index';
import {
  buildRequirementsExtractionUserPrompt,
  REQUIREMENTS_EXTRACTION_SYSTEM_INSTRUCTION,
} from '../prompts/requirementsExtractionPrompt';
import { AIProviderError, type AIProvider } from '../providers/AIProvider';
import {
  EXTRACTION_JSON_SCHEMA,
  EXTRACTION_SCHEMA_VERSION,
  validateExtractedPrdDocument,
  validateRawExtractionPayload,
} from '../schemas/requirementsSchema';
import type {
  ExtractionServiceOutput,
  PrdSectionChunk,
  RawExtractedRequirement,
  RawExtractionPayload,
} from '../types/Extraction.types';
import {
  defaultAIProviderFactory,
  type AIProviderFactory,
  type AIProviderRequestOptions,
} from './AIProviderFactory';

export const DEFAULT_MAX_SINGLE_PASS_CHARS = 40_000;
export const DEFAULT_MAX_CHUNK_CHARS = 28_000;
export const DEFAULT_MAX_TOTAL_CHARS = 140_000;
export const DEFAULT_MAX_CHUNKS = 5;

const CATEGORY_PREFIX_MAP: Record<RequirementCategory, string> = {
  functional: 'F',
  non_functional: 'NF',
  business_rule: 'BR',
  technical_constraint: 'TC',
  data_requirement: 'DR',
  integration: 'INT',
};

export interface RequirementsExtractionServiceOptions {
  provider?: AIProvider;
  providerFactory?: AIProviderFactory;
  maxSinglePassChars?: number;
  maxChunkChars?: number;
  maxTotalChars?: number;
  maxChunks?: number;
}

export class ExtractionServiceError extends Error {
  readonly code: ExtractionErrorCode;
  readonly retryable: boolean;
  readonly httpStatus?: number;

  constructor(error: ExtractionError) {
    super(error.message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'ExtractionServiceError';
    this.code = error.code;
    this.retryable = error.retryable;
    this.httpStatus = error.httpStatus;
  }

  toExtractionError(): ExtractionError {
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

export function formatBlockForPrompt(block: ConfluenceContentBlock): string {
  switch (block.type) {
    case 'heading':
      return `${'#'.repeat(block.level)} ${block.text}`;
    case 'paragraph':
      return block.text;
    case 'blockquote':
      return block.text
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
    case 'list':
      return block.items
        .map((item, idx) => (block.ordered ? `${idx + 1}. ${item}` : `- ${item}`))
        .join('\n');
    case 'taskList':
      return block.items
        .map((item) => `${item.done ? '[x]' : '[ ]'} ${item.text}`)
        .join('\n');
    case 'code':
      return [
        block.language ? `\`\`\`${block.language}` : '```',
        block.text,
        '```',
      ].join('\n');
    case 'table': {
      const lines: string[] = [];
      if (block.headers.length > 0) {
        lines.push(`| ${block.headers.join(' | ')} |`);
      }
      for (const row of block.rows) {
        lines.push(`| ${row.join(' | ')} |`);
      }
      return lines.join('\n');
    }
    case 'macro': {
      const label = block.title
        ? `[${block.name}: ${block.title}]`
        : `[${block.name}]`;
      return block.text ? `${label} ${block.text}` : label;
    }
    case 'divider':
      return '---';
  }
}

export function formatPageForExtraction(page: ConfluencePageData): string {
  if (page.body.blocks.length > 0) {
    return page.body.blocks.map(formatBlockForPrompt).join('\n\n').trim();
  }
  return page.body.plainText.trim();
}

export function splitPageIntoSectionChunks(
  page: ConfluencePageData,
  maxChunkChars: number,
): PrdSectionChunk[] {
  const blocks = page.body.blocks;
  if (blocks.length === 0) {
    const plain = page.body.plainText.trim();
    return splitPlainTextByLimit(plain, page.title, maxChunkChars);
  }

  interface RawSection {
    heading: string;
    lines: string[];
    chars: number;
  }

  const sections: RawSection[] = [];
  let currentSection: RawSection = {
    heading: page.title,
    lines: [],
    chars: 0,
  };

  for (const block of blocks) {
    const rendered = formatBlockForPrompt(block);
    const isMajorHeading =
      block.type === 'heading' && (block.level === 1 || block.level === 2);

    if (isMajorHeading && currentSection.lines.length > 0) {
      sections.push(currentSection);
      currentSection = {
        heading: block.text,
        lines: [rendered],
        chars: rendered.length,
      };
      continue;
    }

    if (isMajorHeading && currentSection.lines.length === 0) {
      currentSection.heading = block.text;
    }

    // If adding this block would exceed maxChunkChars on its own, flush current section first
    if (
      currentSection.lines.length > 0 &&
      currentSection.chars + rendered.length + 2 > maxChunkChars
    ) {
      sections.push(currentSection);
      currentSection = {
        heading: currentSection.heading,
        lines: [rendered],
        chars: rendered.length,
      };
      continue;
    }

    currentSection.lines.push(rendered);
    currentSection.chars += rendered.length + 2;
  }

  if (currentSection.lines.length > 0) {
    sections.push(currentSection);
  }

  // Coalesce adjacent small sections into chunks up to maxChunkChars
  const chunks: PrdSectionChunk[] = [];
  let bufferLines: string[] = [];
  let bufferHeading = sections[0]?.heading ?? page.title;
  let bufferChars = 0;

  for (const section of sections) {
    const sectionText = section.lines.join('\n\n');
    if (sectionText.length > maxChunkChars) {
      if (bufferLines.length > 0) {
        const text = bufferLines.join('\n\n');
        chunks.push({
          index: chunks.length,
          heading: bufferHeading,
          text,
          estimatedChars: text.length,
        });
        bufferLines = [];
        bufferChars = 0;
      }

      const subChunks = splitPlainTextByLimit(
        sectionText,
        section.heading,
        maxChunkChars,
      );
      for (const sub of subChunks) {
        chunks.push({
          index: chunks.length,
          heading: sub.heading,
          text: sub.text,
          estimatedChars: sub.estimatedChars,
        });
      }
      bufferHeading = section.heading;
      continue;
    }

    if (
      bufferLines.length > 0 &&
      bufferChars + sectionText.length + 2 > maxChunkChars
    ) {
      const text = bufferLines.join('\n\n');
      chunks.push({
        index: chunks.length,
        heading: bufferHeading,
        text,
        estimatedChars: text.length,
      });
      bufferLines = [sectionText];
      bufferHeading = section.heading;
      bufferChars = sectionText.length;
    } else {
      if (bufferLines.length === 0) {
        bufferHeading = section.heading;
      }
      bufferLines.push(sectionText);
      bufferChars += sectionText.length + 2;
    }
  }

  if (bufferLines.length > 0) {
    const text = bufferLines.join('\n\n');
    chunks.push({
      index: chunks.length,
      heading: bufferHeading,
      text,
      estimatedChars: text.length,
    });
  }

  return chunks;
}

function splitPlainTextByLimit(
  text: string,
  heading: string,
  maxChunkChars: number,
): PrdSectionChunk[] {
  const trimmed = text.trim();
  if (!trimmed) {
    return [];
  }
  if (trimmed.length <= maxChunkChars) {
    return [
      {
        index: 0,
        heading,
        text: trimmed,
        estimatedChars: trimmed.length,
      },
    ];
  }

  const paragraphs = trimmed.split(/\n{2,}/);
  const chunks: PrdSectionChunk[] = [];
  let currentParts: string[] = [];
  let currentLength = 0;

  for (const para of paragraphs) {
    if (para.length > maxChunkChars) {
      if (currentParts.length > 0) {
        const joined = currentParts.join('\n\n');
        chunks.push({
          index: chunks.length,
          heading,
          text: joined,
          estimatedChars: joined.length,
        });
        currentParts = [];
        currentLength = 0;
      }

      for (let offset = 0; offset < para.length; offset += maxChunkChars) {
        const slice = para.slice(offset, offset + maxChunkChars);
        chunks.push({
          index: chunks.length,
          heading,
          text: slice,
          estimatedChars: slice.length,
        });
      }
      continue;
    }

    if (
      currentParts.length > 0 &&
      currentLength + para.length + 2 > maxChunkChars
    ) {
      const joined = currentParts.join('\n\n');
      chunks.push({
        index: chunks.length,
        heading,
        text: joined,
        estimatedChars: joined.length,
      });
      currentParts = [para];
      currentLength = para.length;
    } else {
      currentParts.push(para);
      currentLength += para.length + 2;
    }
  }

  if (currentParts.length > 0) {
    const joined = currentParts.join('\n\n');
    chunks.push({
      index: chunks.length,
      heading,
      text: joined,
      estimatedChars: joined.length,
    });
  }

  return chunks;
}

function deduplicateStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) {
      continue;
    }
    const normalized = trimmed.toLowerCase().replace(/\s+/g, ' ');
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(trimmed);
    }
  }

  return result;
}

function normalizeComparisonKey(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function deduplicateRequirements(
  requirements: RawExtractedRequirement[],
): RawExtractedRequirement[] {
  const map = new Map<string, RawExtractedRequirement>();

  for (const req of requirements) {
    const titleKey = `${req.type}::${normalizeComparisonKey(req.title)}`;
    const quoteKey = `${req.type}::${normalizeComparisonKey(req.description)}::${normalizeComparisonKey(req.sourceEvidence.quote)}`;
    const existingByTitle = map.get(titleKey);
    const existingByQuote = map.get(quoteKey);
    const existing = existingByTitle ?? existingByQuote;

    if (!existing) {
      map.set(titleKey, req);
      continue;
    }

    // Prefer explicit over inferred, and longer/richer description when identical title
    const replaceWithIncoming =
      (existing.evidenceClassification === 'inferred' &&
        req.evidenceClassification === 'explicit') ||
      (existing.evidenceClassification === req.evidenceClassification &&
        req.description.length > existing.description.length);

    if (replaceWithIncoming) {
      map.set(titleKey, req);
    }
  }

  return Array.from(map.values());
}

export function assignDeterministicRequirementIds(
  requirements: RawExtractedRequirement[],
): ExtractedRequirement[] {
  const counters: Record<RequirementCategory, number> = {
    functional: 0,
    non_functional: 0,
    business_rule: 0,
    technical_constraint: 0,
    data_requirement: 0,
    integration: 0,
  };

  return requirements.map((req) => {
    counters[req.type] += 1;
    const prefix = CATEGORY_PREFIX_MAP[req.type];
    const sequence = String(counters[req.type]).padStart(3, '0');
    const normalizedSection = req.sourceEvidence.section?.trim();

    return {
      id: `REQ-${prefix}-${sequence}`,
      type: req.type,
      title: req.title.trim(),
      description: req.description.trim(),
      sourceEvidence: {
        quote: req.sourceEvidence.quote.trim(),
        ...(normalizedSection ? { section: normalizedSection } : {}),
      },
      evidenceClassification: req.evidenceClassification,
      priority: req.priority,
      confidence: req.confidence,
    };
  });
}

function mergeUsageMetadata(
  usages: Array<ExtractionUsageMetadata | undefined>,
): ExtractionUsageMetadata | undefined {
  const definedUsages = usages.filter(
    (u): u is ExtractionUsageMetadata => Boolean(u),
  );
  if (definedUsages.length === 0) {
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

  for (const u of definedUsages) {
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

function combinePayloads(payloads: RawExtractionPayload[]): RawExtractionPayload {
  if (payloads.length === 1) {
    return payloads[0];
  }

  const summaries = deduplicateStrings(
    payloads.map((p) => p.executiveSummary).filter(Boolean),
  );
  const problems = deduplicateStrings(
    payloads.map((p) => p.problemStatement).filter(Boolean),
  );

  return {
    executiveSummary: summaries.join(' '),
    problemStatement: problems.join(' '),
    objectives: deduplicateStrings(payloads.flatMap((p) => p.objectives)),
    personas: deduplicateStrings(payloads.flatMap((p) => p.personas)),
    requirements: deduplicateRequirements(
      payloads.flatMap((p) => p.requirements),
    ),
    constraints: deduplicateStrings(payloads.flatMap((p) => p.constraints)),
    assumptions: deduplicateStrings(payloads.flatMap((p) => p.assumptions)),
    successMetrics: deduplicateStrings(
      payloads.flatMap((p) => p.successMetrics),
    ),
    acceptanceCriteria: deduplicateStrings(
      payloads.flatMap((p) => p.acceptanceCriteria),
    ),
    integrations: deduplicateStrings(payloads.flatMap((p) => p.integrations)),
    outOfScope: deduplicateStrings(payloads.flatMap((p) => p.outOfScope)),
  };
}

export interface RequirementsExtractionService {
  extractFromPage(
    page: ConfluencePageData,
    aiOptions?: AIProviderRequestOptions,
  ): Promise<ExtractionServiceOutput>;
}

export function createRequirementsExtractionService(
  options: RequirementsExtractionServiceOptions = {},
): RequirementsExtractionService {
  const providerFactory = options.providerFactory ?? defaultAIProviderFactory;
  const maxSinglePassChars =
    options.maxSinglePassChars ?? DEFAULT_MAX_SINGLE_PASS_CHARS;
  const maxChunkChars = options.maxChunkChars ?? DEFAULT_MAX_CHUNK_CHARS;
  const maxTotalChars = options.maxTotalChars ?? DEFAULT_MAX_TOTAL_CHARS;
  const maxChunks = options.maxChunks ?? DEFAULT_MAX_CHUNKS;

  function resolveProvider(aiOptions?: AIProviderRequestOptions): AIProvider {
    if (options.provider) {
      return options.provider;
    }
    try {
      return providerFactory.createProvider({
        ...aiOptions,
        feature: 'requirements_extraction',
      });
    } catch (error) {
      if (error instanceof AIProviderError) {
        throw new ExtractionServiceError({
          code: error.code,
          retryable: error.retryable,
          message: error.message,
          httpStatus: error.httpStatus,
        });
      }
      throw new ExtractionServiceError({
        code: 'UNKNOWN_ERROR',
        retryable: false,
        message:
          error instanceof Error
            ? error.message
            : 'Invalid AI provider configuration.',
      });
    }
  }

  async function runChunkExtraction(
    provider: AIProvider,
    page: ConfluencePageData,
    contentText: string,
    chunkInfo?: {
      chunkIndex: number;
      totalChunks: number;
      sectionHeading: string;
    },
  ): Promise<{
    payload: RawExtractionPayload;
    usage?: ExtractionUsageMetadata;
  }> {
    const userPrompt = buildRequirementsExtractionUserPrompt({
      page,
      contentText,
      chunkInfo,
    });

    let aiResponse;
    try {
      aiResponse = await provider.generateStructuredOutput({
        systemInstruction: REQUIREMENTS_EXTRACTION_SYSTEM_INSTRUCTION,
        userPrompt,
        responseJsonSchema: EXTRACTION_JSON_SCHEMA,
      });
    } catch (error) {
      if (error instanceof AIProviderError) {
        throw new ExtractionServiceError({
          code: error.code,
          message: error.message,
          retryable: error.retryable,
          httpStatus: error.httpStatus,
        });
      }
      throw new ExtractionServiceError({
        code: 'AI_UNAVAILABLE',
        message: 'AI provider failed during requirements extraction.',
        retryable: true,
      });
    }

    const validation = validateRawExtractionPayload(aiResponse.parsedJson);
    if ('issues' in validation) {
      console.error('[RequirementsExtractionService] Schema validation failed', {
        provider: aiResponse.metadata.provider,
        model: aiResponse.metadata.model,
        issueCount: validation.issues.length,
        firstIssue: validation.issues[0],
      });
      throw new ExtractionServiceError({
        code: 'SCHEMA_VALIDATION_FAILED',
        retryable: false,
        message: `AI output failed schema validation: ${validation.issues.slice(0, 3).join('; ')}`,
      });
    }

    return {
      payload: validation.data,
      usage: aiResponse.metadata.usage,
    };
  }

  return {
    async extractFromPage(
      page: ConfluencePageData,
      aiOptions?: AIProviderRequestOptions,
    ): Promise<ExtractionServiceOutput> {
      const formattedText = formatPageForExtraction(page);

      if (page.body.isEmpty || formattedText.length === 0) {
        throw new ExtractionServiceError({
          code: 'EMPTY_PRD',
          retryable: false,
          message:
            'This Confluence page has no content to analyse. Add PRD content and refresh before running analysis.',
        });
      }

      if (formattedText.length > maxTotalChars) {
        throw new ExtractionServiceError({
          code: 'OVERSIZED_PRD',
          retryable: false,
          message: `This PRD is too large to analyse in a single synchronous Forge request (${formattedText.length.toLocaleString()} characters; limit ${maxTotalChars.toLocaleString()}). Split it into smaller linked Confluence pages and try again.`,
        });
      }

      const provider = resolveProvider(aiOptions);

      let chunks: PrdSectionChunk[];
      if (formattedText.length <= maxSinglePassChars) {
        chunks = [
          {
            index: 0,
            heading: page.title,
            text: formattedText,
            estimatedChars: formattedText.length,
          },
        ];
      } else {
        chunks = splitPageIntoSectionChunks(page, maxChunkChars);
        if (chunks.length > maxChunks) {
          throw new ExtractionServiceError({
            code: 'OVERSIZED_PRD',
            retryable: false,
            message: `This PRD spans ${chunks.length} large sections, exceeding the synchronous extraction limit of ${maxChunks} chunks. Reduce document size or split into separate pages.`,
          });
        }
      }

      const chunkResults: Array<{
        payload: RawExtractionPayload;
        usage?: ExtractionUsageMetadata;
      }> = [];

      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const result = await runChunkExtraction(
          provider,
          page,
          chunk.text,
          chunks.length > 1
            ? {
                chunkIndex: i,
                totalChunks: chunks.length,
                sectionHeading: chunk.heading,
              }
            : undefined,
        );
        chunkResults.push(result);
      }

      const combinedPayload = combinePayloads(
        chunkResults.map((result) => result.payload),
      );
      const normalizedRequirements = assignDeterministicRequirementIds(
        combinedPayload.requirements,
      );

      const assembledDocument: ExtractedPrdDocument = {
        schemaVersion: EXTRACTION_SCHEMA_VERSION,
        source: {
          pageId: page.id,
          pageTitle: page.title,
          spaceId: page.space.id,
          pageVersion: page.version.number,
        },
        executiveSummary: combinedPayload.executiveSummary,
        problemStatement: combinedPayload.problemStatement,
        objectives: combinedPayload.objectives,
        personas: combinedPayload.personas,
        requirements: normalizedRequirements,
        constraints: combinedPayload.constraints,
        assumptions: combinedPayload.assumptions,
        successMetrics: combinedPayload.successMetrics,
        acceptanceCriteria: combinedPayload.acceptanceCriteria,
        integrations: combinedPayload.integrations,
        outOfScope: combinedPayload.outOfScope,
      };

      const finalValidation = validateExtractedPrdDocument(assembledDocument);
      if ('issues' in finalValidation) {
        throw new ExtractionServiceError({
          code: 'SCHEMA_VALIDATION_FAILED',
          retryable: false,
          message: `Combined extraction failed validation: ${finalValidation.issues.slice(0, 3).join('; ')}`,
        });
      }

      const usage = mergeUsageMetadata(chunkResults.map((r) => r.usage));

      return {
        extraction: finalValidation.data,
        provider: provider.id,
        model: provider.model,
        isMock: provider.isMock,
        analyzedAt: new Date().toISOString(),
        ...(usage ? { usage } : {}),
        chunkCount: chunks.length,
      };
    },
  };
}

export const requirementsExtractionService =
  createRequirementsExtractionService();
