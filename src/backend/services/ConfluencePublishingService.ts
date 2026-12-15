import { randomUUID } from 'node:crypto';
import { route } from '@forge/api';
import { z } from 'zod';
import { validateStoredDesignSpecification } from '../ai/schemas/designSpecificationSchema';
import { validateStoredEngineeringSpecification } from '../ai/schemas/engineeringSpecificationSchema';
import { validateStoredQaSpecification } from '../ai/schemas/qaSpecificationSchema';
import { deriveExtractionId } from '../ai/services/RequirementsIntelligenceService';
import {
  analysisRepository,
  AnalysisStorageError,
  type AnalysisRepository,
} from '../repositories/analysisRepository';
import {
  buildPublicationId,
  confluencePublicationRepository,
  ConfluencePublicationStorageError,
  type ConfluencePublicationRepository,
} from '../repositories/ConfluencePublicationRepository';
import {
  designSpecificationRepository,
  type DesignSpecificationRepository,
} from '../repositories/DesignSpecificationRepository';
import {
  engineeringSpecificationRepository,
  EngineeringSpecStorageError,
  type EngineeringSpecificationRepository,
} from '../repositories/EngineeringSpecificationRepository';
import { LensStorageError } from '../repositories/lensStorageUtils';
import {
  qaSpecificationRepository,
  type QaSpecificationRepository,
} from '../repositories/QaSpecificationRepository';
import {
  IntelligenceStorageError,
  requirementsIntelligenceRepository,
  type RequirementsIntelligenceRepository,
} from '../repositories/RequirementsIntelligenceRepository';
import type {
  ConfluencePageContext,
  ConfluencePageData,
  ConfluencePublicationError,
  ConfluencePublicationErrorCode,
  ConfluencePublicationHistoryEntry,
  ConfluencePublicationRecord,
  ConfluencePublicationStatus,
  CurrentPageResult,
  EngineeringReviewMetadata,
  ForgeResolverContext,
  GetEngineeringPublicationStatusResult,
  PublishEngineeringSpecRequest,
  PublishEngineeringSpecResult,
  PublishingEligibilityReason,
  PublishingEligibilityResult,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
  TeamLensId,
  UpdatePublishedEngineeringSpecRequest,
} from '../types/index';
import { parseConfluenceBody } from './confluenceBodyParser';
import {
  buildSafeWebUrl,
  confluenceService,
  defaultConfluenceApiClient,
  type ConfluenceApiClient,
  type ConfluenceRequestResult,
  type ConfluenceService,
} from './confluenceService';
import {
  buildPublishedDesignSpecTitle,
  renderDesignSpecificationToAdf,
} from './DesignSpecificationConfluenceRenderer';
import {
  buildPublishedEngineeringSpecTitle,
  engineeringSpecificationConfluenceRenderer,
  type EngineeringSpecificationConfluenceRenderer,
} from './EngineeringSpecificationConfluenceRenderer';
import {
  buildPublishedQaSpecTitle,
  renderQaSpecificationToAdf,
} from './QaSpecificationConfluenceRenderer';

const MAX_READ_ATTEMPTS = 2;

export interface ConfluencePublishingDependencies {
  confluence?: ConfluenceService;
  apiClient?: ConfluenceApiClient;
  extractionRepository?: AnalysisRepository;
  intelligenceRepository?: RequirementsIntelligenceRepository;
  engineeringSpecRepository?: EngineeringSpecificationRepository;
  designSpecRepository?: DesignSpecificationRepository;
  qaSpecRepository?: QaSpecificationRepository;
  publicationRepository?: ConfluencePublicationRepository;
  renderer?: EngineeringSpecificationConfluenceRenderer;
}

export interface PreloadedPublicationInputs {
  page?: ConfluencePageData;
  context?: ConfluencePageContext;
  savedExtraction?: StoredPrdAnalysis | null;
  savedIntelligence?: StoredRequirementsIntelligence | null;
  rawSpec?:
    | StoredEngineeringSpecification
    | StoredDesignSpecification
    | StoredQaSpecification
    | null;
  existingPublication?: ConfluencePublicationRecord | null;
  activeLock?: Awaited<ReturnType<ConfluencePublicationRepository['getActiveLock']>>;
}

export interface ConfluencePublishingService {
  getPublicationStatus(
    resolverContext?: ForgeResolverContext,
    lens?: TeamLensId,
    preloaded?: PreloadedPublicationInputs,
  ): Promise<GetEngineeringPublicationStatusResult>;
  publish(
    resolverContext?: ForgeResolverContext,
    payload?: PublishEngineeringSpecRequest,
    lens?: TeamLensId,
  ): Promise<PublishEngineeringSpecResult>;
  updatePublished(
    resolverContext?: ForgeResolverContext,
    payload?: UpdatePublishedEngineeringSpecRequest,
    lens?: TeamLensId,
  ): Promise<PublishEngineeringSpecResult>;
}

const publishRequestSchema = z
  .object({
    expectedPageVersion: z.number().int().nonnegative().optional(),
    expectedSpecificationId: z.string().trim().min(1).optional(),
    expectedSpecificationUpdatedAt: z.string().trim().min(1).optional(),
  })
  .passthrough();

const updatePublishedRequestSchema = z
  .object({
    expectedPageVersion: z.number().int().nonnegative().optional(),
    expectedSpecificationId: z.string().trim().min(1).optional(),
    expectedSpecificationUpdatedAt: z.string().trim().min(1).optional(),
    expectedPublishedPageVersion: z.number().int().positive().optional(),
    targetPublishedPageId: z.string().trim().min(1).optional(),
  })
  .passthrough();

interface ParsedConfluencePageRecord {
  id: string;
  title: string;
  status: string;
  spaceId: string;
  parentId?: string;
  versionNumber: number;
  webUrl?: string;
  plainTextBody?: string;
}

type DiscoveryOutcome =
  | { kind: 'none' }
  | {
      kind: 'found_prd_lenses_page';
      page: ParsedConfluencePageRecord;
      extractedSpecId?: string;
    }
  | {
      kind: 'title_conflict';
      conflictingPageId: string;
      conflictingParentId?: string;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asStringId(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function isSafePathId(id: string): boolean {
  return id.trim().length > 0 && !/[/?#\\]|\.\./.test(id);
}

function mapCurrentPageError(
  error: Extract<CurrentPageResult, { ok: false }>['error'],
): ConfluencePublicationError {
  return {
    code: error.code,
    message: error.message,
    retryable: error.retryable,
    ...(typeof error.httpStatus === 'number'
      ? { httpStatus: error.httpStatus }
      : {}),
  };
}

function toStoragePublicationError(
  error: unknown,
  fallbackMessage: string,
): ConfluencePublicationError {
  if (error instanceof ConfluencePublicationStorageError) {
    return error.toPublicationError();
  }
  if (error instanceof EngineeringSpecStorageError || error instanceof LensStorageError) {
    const code: ConfluencePublicationErrorCode =
      error.code === 'SPECIFICATION_NOT_FOUND'
        ? 'SPECIFICATION_NOT_FOUND'
        : 'STORAGE_ERROR';
    return {
      code,
      message: error.message,
      retryable: error.retryable,
    };
  }
  if (
    error instanceof IntelligenceStorageError ||
    error instanceof AnalysisStorageError
  ) {
    return {
      code: 'STORAGE_ERROR',
      message: error.message,
      retryable: error.retryable,
    };
  }
  return {
    code: 'STORAGE_ERROR',
    message: fallbackMessage,
    retryable: true,
  };
}

function extractPlainTextFromRawBody(bodyPayload: unknown): string | undefined {
  if (!isRecord(bodyPayload)) {
    return undefined;
  }
  const formats: Array<'atlas_doc_format' | 'storage' | 'view'> = [
    'atlas_doc_format',
    'storage',
    'view',
  ];
  for (const fmt of formats) {
    const entry = bodyPayload[fmt];
    if (!isRecord(entry)) {
      continue;
    }
    let rawValue: string | undefined;
    if (typeof entry.value === 'string') {
      rawValue = entry.value;
    } else if (fmt === 'atlas_doc_format' && isRecord(entry.value)) {
      rawValue = JSON.stringify(entry.value);
    }
    if (rawValue === undefined) {
      continue;
    }
    try {
      const parsed = parseConfluenceBody(fmt, rawValue);
      return parsed.plainText;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function parseConfluencePageRecord(
  payload: unknown,
  fallbackSiteUrl?: string,
): ParsedConfluencePageRecord | null {
  if (!isRecord(payload)) {
    return null;
  }
  const id = asStringId(payload.id);
  const title = asNonEmptyString(payload.title);
  const spaceId = asStringId(payload.spaceId);
  const versionObj = isRecord(payload.version) ? payload.version : null;
  const versionNumber =
    versionObj && typeof versionObj.number === 'number'
      ? versionObj.number
      : null;

  if (
    !id ||
    !title ||
    !spaceId ||
    versionNumber === null ||
    !Number.isFinite(versionNumber) ||
    versionNumber < 1
  ) {
    return null;
  }

  const links = isRecord(payload._links) ? payload._links : undefined;
  const webUrl = buildSafeWebUrl(links, fallbackSiteUrl);
  const plainTextBody = extractPlainTextFromRawBody(payload.body);

  return {
    id,
    title,
    status: asNonEmptyString(payload.status) ?? 'current',
    spaceId,
    ...(asStringId(payload.parentId)
      ? { parentId: asStringId(payload.parentId) }
      : {}),
    versionNumber,
    ...(webUrl ? { webUrl } : {}),
    ...(plainTextBody !== undefined ? { plainTextBody } : {}),
  };
}

function mapHttpError(
  status: number,
  actionLabel: string,
): ConfluencePublicationError {
  if (status === 401 || status === 403) {
    return {
      code: 'PERMISSION_DENIED',
      httpStatus: status,
      retryable: false,
      message: `Permission denied when ${actionLabel} in Confluence. Verify your space permissions and confirm app permissions have been approved.`,
    };
  }
  if (status === 404) {
    return {
      code: 'PAGE_NOT_FOUND',
      httpStatus: 404,
      retryable: false,
      message: `Target Confluence page or space could not be found while ${actionLabel}.`,
    };
  }
  if (status === 400) {
    return {
      code: 'INVALID_CONTENT',
      httpStatus: 400,
      retryable: false,
      message: `Confluence rejected the page payload while ${actionLabel}. Verify the page title and specification content.`,
    };
  }
  if (status === 409) {
    return {
      code: 'CONFLUENCE_VERSION_CONFLICT',
      httpStatus: 409,
      retryable: true,
      message: `Confluence reported a version or page conflict while ${actionLabel}.`,
    };
  }
  return {
    code: 'CONFLUENCE_API_ERROR',
    httpStatus: status,
    retryable: status === 429 || status >= 500,
    message: `Confluence REST API returned HTTP ${status} while ${actionLabel}.`,
  };
}

function hasPrdLensesProvenance(
  pageRecord: ParsedConfluencePageRecord,
  sourcePageId: string,
  expectedTitle: string,
): { isPrdLenses: boolean; extractedSpecId?: string } {
  const plainText = pageRecord.plainTextBody;
  if (plainText !== undefined) {
    const hasAppMarker =
      plainText.includes('PRD Lenses') &&
      (plainText.includes(sourcePageId) ||
        plainText.includes('Engineering Specification') ||
        plainText.includes('Design Specification') ||
        plainText.includes('QA Specification'));
    const specMatch = /(?:ENG|DES|QA)-SPEC-[A-Za-z0-9_-]+/.exec(plainText);
    return {
      isPrdLenses: hasAppMarker,
      ...(specMatch ? { extractedSpecId: specMatch[0] } : {}),
    };
  }
  // Fallback when Confluence response omitted body (e.g., lightweight unit test mock)
  return {
    isPrdLenses:
      pageRecord.title === expectedTitle &&
      pageRecord.parentId === sourcePageId,
  };
}

type PublishableLensSpecification =
  | {
      lens: 'engineering';
      raw: StoredEngineeringSpecification;
      specificationId: string;
      pageId: string;
      sourcePageId: string;
      spaceId: string;
      pageTitle: string;
      pageVersion: number;
      editedSourcePageVersion: number;
      extractionId: string;
      intelligenceAnalysisId: string;
      generatedAt: string;
      lastUpdatedAt: string;
      review: EngineeringReviewMetadata;
    }
  | {
      lens: 'design';
      raw: StoredDesignSpecification;
      specificationId: string;
      pageId: string;
      sourcePageId: string;
      spaceId: string;
      pageTitle: string;
      pageVersion: number;
      editedSourcePageVersion: number;
      extractionId: string;
      intelligenceAnalysisId: string;
      generatedAt: string;
      lastUpdatedAt: string;
      review: EngineeringReviewMetadata;
    }
  | {
      lens: 'qa';
      raw: StoredQaSpecification;
      specificationId: string;
      pageId: string;
      sourcePageId: string;
      spaceId: string;
      pageTitle: string;
      pageVersion: number;
      editedSourcePageVersion: number;
      extractionId: string;
      intelligenceAnalysisId: string;
      generatedAt: string;
      lastUpdatedAt: string;
      review: EngineeringReviewMetadata;
    };

function wrapPublishableSpec(
  lens: TeamLensId,
  raw:
    | StoredEngineeringSpecification
    | StoredDesignSpecification
    | StoredQaSpecification
    | null,
): PublishableLensSpecification | null {
  if (!raw) return null;
  if (lens === 'engineering') {
    const s = raw as StoredEngineeringSpecification;
    return {
      lens: 'engineering',
      raw: s,
      specificationId: s.specificationId,
      pageId: s.pageId,
      sourcePageId: s.editedSpecification.source.pageId,
      spaceId: s.spaceId,
      pageTitle: s.pageTitle,
      pageVersion: s.pageVersion,
      editedSourcePageVersion: s.editedSpecification.source.pageVersion,
      extractionId: s.extractionId,
      intelligenceAnalysisId: s.intelligenceAnalysisId,
      generatedAt: s.generatedAt,
      lastUpdatedAt: s.lastUpdatedAt,
      review: s.review,
    };
  }
  if (lens === 'design') {
    const s = raw as StoredDesignSpecification;
    return {
      lens: 'design',
      raw: s,
      specificationId: s.specificationId,
      pageId: s.pageId,
      sourcePageId: s.editedSpecification.source.pageId,
      spaceId: s.spaceId,
      pageTitle: s.pageTitle,
      pageVersion: s.pageVersion,
      editedSourcePageVersion: s.editedSpecification.source.pageVersion,
      extractionId: s.extractionId,
      intelligenceAnalysisId: s.intelligenceAnalysisId,
      generatedAt: s.generatedAt,
      lastUpdatedAt: s.lastUpdatedAt,
      review: s.review,
    };
  }
  const s = raw as StoredQaSpecification;
  return {
    lens: 'qa',
    raw: s,
    specificationId: s.specificationId,
    pageId: s.pageId,
    sourcePageId: s.editedSpecification.source.pageId,
    spaceId: s.spaceId,
    pageTitle: s.pageTitle,
    pageVersion: s.pageVersion,
    editedSourcePageVersion: s.editedSpecification.source.pageVersion,
    extractionId: s.extractionId,
    intelligenceAnalysisId: s.intelligenceAnalysisId,
    generatedAt: s.generatedAt,
    lastUpdatedAt: s.lastUpdatedAt,
    review: s.review,
  };
}

function getLensDisplayLabel(lens: TeamLensId): string {
  switch (lens) {
    case 'engineering':
      return 'Engineering Specification';
    case 'design':
      return 'Design Specification';
    case 'qa':
      return 'QA Specification';
  }
}

function getLensChildTitle(lens: TeamLensId, sourcePageTitle: string): string {
  switch (lens) {
    case 'engineering':
      return buildPublishedEngineeringSpecTitle(sourcePageTitle);
    case 'design':
      return buildPublishedDesignSpecTitle(sourcePageTitle);
    case 'qa':
      return buildPublishedQaSpecTitle(sourcePageTitle);
  }
}

function countAcceptedRecommendations(
  spec: StoredEngineeringSpecification,
): number {
  return spec.recommendationDecisions.filter((d) => d.status === 'accepted')
    .length;
}

export function createConfluencePublishingService(
  deps: ConfluencePublishingDependencies = {},
): ConfluencePublishingService {
  const confluence = deps.confluence ?? confluenceService;
  const apiClient = deps.apiClient ?? defaultConfluenceApiClient;
  const extractionRepo = deps.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;
  const designSpecRepo =
    deps.designSpecRepository ?? designSpecificationRepository;
  const qaSpecRepo = deps.qaSpecRepository ?? qaSpecificationRepository;
  const pubRepo = deps.publicationRepository ?? confluencePublicationRepository;
  const renderer =
    deps.renderer ?? engineeringSpecificationConfluenceRenderer;

  async function loadLensSpec(
    pageId: string,
    lens: TeamLensId,
  ): Promise<PublishableLensSpecification | null> {
    if (lens === 'engineering') {
      return wrapPublishableSpec(
        'engineering',
        await engSpecRepo.getLatestByPageId(pageId, { includeOriginal: false }),
      );
    }
    if (lens === 'design') {
      return wrapPublishableSpec(
        'design',
        await designSpecRepo.getLatestByPageId(pageId, { includeOriginal: false }),
      );
    }
    return wrapPublishableSpec(
      'qa',
      await qaSpecRepo.getLatestByPageId(pageId, { includeOriginal: false }),
    );
  }

  function validateLensSpec(spec: PublishableLensSpecification): boolean {
    if (spec.lens === 'engineering') {
      return !('issues' in validateStoredEngineeringSpecification(spec.raw));
    }
    if (spec.lens === 'design') {
      return validateStoredDesignSpecification(spec.raw).ok;
    }
    return validateStoredQaSpecification(spec.raw).ok;
  }

  function renderLensSpec(params: {
    spec: PublishableLensSpecification;
    sourcePage: ConfluencePageData;
    specificationVersion: number;
    publishedAtIso: string;
    extraction: StoredPrdAnalysis | null;
    intelligence: StoredRequirementsIntelligence | null;
  }) {
    const { spec, sourcePage, specificationVersion, publishedAtIso, extraction, intelligence } = params;
    if (spec.lens === 'engineering') {
      return renderer.render({
        specification: spec.raw,
        sourcePage,
        specificationVersion,
        publishedAtIso,
        extraction,
        intelligence,
      });
    }
    if (spec.lens === 'design') {
      return renderDesignSpecificationToAdf({
        specification: spec.raw,
        sourcePage,
        specificationVersion,
        publishedAtIso,
        extraction,
      });
    }
    return renderQaSpecificationToAdf({
      specification: spec.raw,
      sourcePage,
      specificationVersion,
      publishedAtIso,
      extraction,
    });
  }

  // Guards synchronous parallel calls inside the same function instance before KVS roundtrip.
  const inFlightPages = new Set<string>();

  async function requestReadWithBoundedRetry(
    pathBuilder: () => ReturnType<typeof route>,
  ): Promise<ConfluenceRequestResult> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_READ_ATTEMPTS; attempt++) {
      try {
        const res = await apiClient.requestAsUser(pathBuilder(), {
          method: 'GET',
        });
        if ((res.status === 429 || res.status >= 500) && attempt < MAX_READ_ATTEMPTS) {
          continue;
        }
        return res;
      } catch (err) {
        lastError = err;
        if (attempt === MAX_READ_ATTEMPTS) {
          throw lastError;
        }
      }
    }
    throw lastError ?? new Error('Confluence read failed');
  }

  async function fetchConfluencePageById(
    pageId: string,
    siteUrl?: string,
    includeBody = false,
  ): Promise<
    | { ok: true; page: ParsedConfluencePageRecord }
    | { ok: false; error: ConfluencePublicationError }
  > {
    if (!isSafePathId(pageId)) {
      return {
        ok: false,
        error: {
          code: 'UNAUTHORIZED_TARGET_PAGE',
          message: 'Invalid Confluence page identifier.',
          retryable: false,
        },
      };
    }

    let response: ConfluenceRequestResult;
    try {
      response = await requestReadWithBoundedRetry(() =>
        includeBody
          ? route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`
          : route`/wiki/api/v2/pages/${pageId}`,
      );
    } catch {
      return {
        ok: false,
        error: {
          code: 'NETWORK_ERROR',
          message:
            'Unable to reach Confluence to verify the published page. Check your connection and try again.',
          retryable: true,
        },
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        error: mapHttpError(response.status, 'verifying the Confluence page'),
      };
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      return {
        ok: false,
        error: {
          code: 'INVALID_RESPONSE',
          message:
            'Received an unreadable JSON response from Confluence while verifying the page.',
          retryable: true,
        },
      };
    }

    const parsed = parseConfluencePageRecord(json, siteUrl);
    if (!parsed) {
      return {
        ok: false,
        error: {
          code: 'INVALID_RESPONSE',
          message:
            'Confluence returned incomplete page metadata while verifying the page.',
          retryable: false,
        },
      };
    }

    return { ok: true, page: parsed };
  }

  async function findExistingChildPageInConfluence(
    sourcePage: ConfluencePageData,
    expectedTitle: string,
    siteUrl?: string,
  ): Promise<
    | { ok: true; outcome: DiscoveryOutcome }
    | { ok: false; error: ConfluencePublicationError }
  > {
    if (!isSafePathId(sourcePage.space.id)) {
      return { ok: true, outcome: { kind: 'none' } };
    }

    let response: ConfluenceRequestResult;
    try {
      response = await requestReadWithBoundedRetry(() =>
        route`/wiki/api/v2/pages?space-id=${sourcePage.space.id}&title=${expectedTitle}&status=current&limit=25`,
      );
    } catch {
      return {
        ok: false,
        error: {
          code: 'NETWORK_ERROR',
          message:
            'Unable to check Confluence for an existing published child page.',
          retryable: true,
        },
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        error: mapHttpError(
          response.status,
          'checking for an existing published Confluence page',
        ),
      };
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      return {
        ok: false,
        error: {
          code: 'INVALID_RESPONSE',
          message:
            'Received an unreadable JSON response when checking for existing Confluence pages.',
          retryable: true,
        },
      };
    }

    const results = isRecord(json) && Array.isArray(json.results) ? json.results : [];
    const exactTitleMatches = results
      .map((item) => parseConfluencePageRecord(item, siteUrl))
      .filter(
        (item): item is ParsedConfluencePageRecord =>
          item !== null &&
          item.title === expectedTitle &&
          item.status === 'current',
      );

    if (exactTitleMatches.length === 0) {
      return { ok: true, outcome: { kind: 'none' } };
    }

    const childMatch = exactTitleMatches.find(
      (item) =>
        item.parentId === sourcePage.id &&
        item.spaceId === sourcePage.space.id,
    );

    if (!childMatch) {
      const other = exactTitleMatches[0];
      return {
        ok: true,
        outcome: {
          kind: 'title_conflict',
          conflictingPageId: other.id,
          ...(other.parentId ? { conflictingParentId: other.parentId } : {}),
        },
      };
    }

    // Fetch full page with ADF body to confirm PRD Lenses provenance.
    const verified = await fetchConfluencePageById(
      childMatch.id,
      siteUrl,
      true,
    );
    if ('error' in verified) {
      return { ok: false, error: verified.error };
    }

    const provenance = hasPrdLensesProvenance(
      verified.page,
      sourcePage.id,
      expectedTitle,
    );
    if (!provenance.isPrdLenses) {
      return {
        ok: true,
        outcome: {
          kind: 'title_conflict',
          conflictingPageId: verified.page.id,
          ...(verified.page.parentId
            ? { conflictingParentId: verified.page.parentId }
            : {}),
        },
      };
    }

    return {
      ok: true,
      outcome: {
        kind: 'found_prd_lenses_page',
        page: verified.page,
        ...(provenance.extractedSpecId
          ? { extractedSpecId: provenance.extractedSpecId }
          : {}),
      },
    };
  }

  function evaluateEligibility(params: {
    lens: TeamLensId;
    page: ConfluencePageData;
    savedExtraction: StoredPrdAnalysis | null;
    savedIntelligence: StoredRequirementsIntelligence | null;
    savedSpec: PublishableLensSpecification | null;
    existingPublication: ConfluencePublicationRecord | null;
    isPublishingInProgress: boolean;
    titleConflict?: {
      conflictingPageId: string;
      conflictingParentId?: string;
    };
  }): {
    eligibility: PublishingEligibilityResult;
    effectiveStatus: ConfluencePublicationStatus;
  } {
    const {
      lens,
      page,
      savedExtraction,
      savedIntelligence,
      savedSpec,
      existingPublication,
      isPublishingInProgress,
      titleConflict,
    } = params;

    const lensLabel = getLensDisplayLabel(lens);
    const reasons: PublishingEligibilityReason[] = [];
    const proposedChildTitle = getLensChildTitle(lens, page.title);
    const hasPublishedPage = Boolean(existingPublication?.publishedPageId);

    let isSpecStale = false;
    let currentSpecApproved = false;
    let isValidSpec = false;

    if (!savedSpec) {
      reasons.push({
        code: 'SPECIFICATION_NOT_FOUND',
        message: `Generate a ${lensLabel} before publishing to Confluence.`,
      });
    } else {
      if (!validateLensSpec(savedSpec)) {
        reasons.push({
          code: 'INVALID_SPECIFICATION_DATA',
          message: `The saved ${lensLabel} failed structural validation and cannot be published.`,
        });
      } else {
        isValidSpec = true;
      }

      if (
        savedSpec.pageId !== page.id ||
        savedSpec.sourcePageId !== page.id ||
        savedSpec.spaceId !== page.space.id
      ) {
        reasons.push({
          code: 'SOURCE_PAGE_MISMATCH',
          message: `The ${lensLabel} does not match the currently opened Confluence PRD page.`,
        });
      }

      if (!savedExtraction) {
        isSpecStale = true;
        reasons.push({
          code: 'STALE_EXTRACTION',
          message: `Phase 3 Requirements Extraction is missing for this PRD. Refresh extraction, rerun Requirements Intelligence, and regenerate the ${lensLabel}.`,
        });
      } else if (savedExtraction.pageVersion !== page.version.number) {
        isSpecStale = true;
        reasons.push({
          code: 'STALE_EXTRACTION',
          message: `The source PRD updated to v${page.version.number} since Phase 3 extraction ran (v${savedExtraction.pageVersion}). Refresh extraction, rerun Requirements Intelligence, and regenerate the ${lensLabel}.`,
        });
      } else {
        const currentExtractionId = deriveExtractionId(savedExtraction);
        if (!savedIntelligence) {
          isSpecStale = true;
          reasons.push({
            code: 'STALE_INTELLIGENCE',
            message: `Phase 4 Requirements Intelligence is missing. Rerun Requirements Intelligence and regenerate the ${lensLabel} before publishing.`,
          });
        } else if (
          savedIntelligence.source.pageVersion !== page.version.number ||
          savedIntelligence.source.extractionId !== currentExtractionId
        ) {
          isSpecStale = true;
          reasons.push({
            code: 'STALE_INTELLIGENCE',
            message: `Phase 4 Requirements Intelligence is outdated relative to the current PRD version. Rerun Requirements Intelligence and regenerate the ${lensLabel}.`,
          });
        } else if (
          savedSpec.pageVersion !== page.version.number ||
          savedSpec.editedSourcePageVersion !== page.version.number ||
          savedSpec.extractionId !== currentExtractionId ||
          savedSpec.intelligenceAnalysisId !== savedIntelligence.analysisId
        ) {
          isSpecStale = true;
          reasons.push({
            code: 'STALE_SPECIFICATION',
            message: `This ${lensLabel} was generated for PRD v${savedSpec.pageVersion}, while the live PRD or upstream analysis has changed (current PRD v${page.version.number}). Refresh extraction, rerun Requirements Intelligence, and regenerate/review the ${lensLabel}.`,
          });
        }
      }

      currentSpecApproved = savedSpec.review.status === 'approved';
      if (!currentSpecApproved) {
        const statusLabel =
          savedSpec.review.status === 'in_review' ? 'In Review' : 'Draft';
        reasons.push({
          code: 'SPEC_NOT_APPROVED',
          message: `This ${lensLabel} is currently "${statusLabel}". Explicitly approve the specification before publishing to Confluence.`,
        });
      }
    }

    if (isPublishingInProgress) {
      reasons.push({
        code: 'PUBLISH_IN_PROGRESS',
        message:
          'A Confluence publishing operation is already in progress for this PRD.',
      });
    }

    if (titleConflict && !hasPublishedPage) {
      reasons.push({
        code: 'TITLE_CONFLICT',
        message: `A Confluence page titled "${proposedChildTitle}" already exists in this space (page ID ${titleConflict.conflictingPageId}) and was not created by PRD Lenses for this PRD. Rename or remove it before publishing.`,
      });
    }

    const eligible = reasons.length === 0 && isValidSpec;
    const hasUpdateAvailable = Boolean(
      hasPublishedPage &&
        existingPublication &&
        savedSpec &&
        currentSpecApproved &&
        !isSpecStale &&
        (savedSpec.specificationId !== existingPublication.specificationId ||
          savedSpec.lastUpdatedAt !==
            existingPublication.approvedSpecificationUpdatedAt),
    );

    const targetSpecificationVersion = existingPublication?.publishedPageId
      ? hasUpdateAvailable
        ? existingPublication.specificationVersion + 1
        : existingPublication.specificationVersion
      : 1;

    let effectiveStatus: ConfluencePublicationStatus = 'not_published';
    if (isPublishingInProgress) {
      effectiveStatus = 'publishing';
    } else if (hasPublishedPage) {
      effectiveStatus = hasUpdateAvailable ? 'update_available' : 'published';
    } else if (existingPublication?.publicationStatus === 'failed') {
      effectiveStatus = 'failed';
    }

    return {
      eligibility: {
        eligible,
        reasons,
        canCreateNew: eligible && !hasPublishedPage,
        canUpdateExisting: eligible && hasPublishedPage,
        hasUpdateAvailable,
        proposedChildTitle,
        targetSpecificationVersion,
        currentSpecApproved,
        isSpecStale,
        sourcePageVersion: page.version.number,
        ...(savedSpec ? { specificationId: savedSpec.specificationId } : {}),
      },
      effectiveStatus,
    };
  }

  function buildRecoveredRecord(params: {
    lens: TeamLensId;
    sourcePage: ConfluencePageData;
    remotePage: ParsedConfluencePageRecord;
    savedSpec: PublishableLensSpecification | null;
    extractedSpecId?: string;
    actorAccountId?: string;
  }): ConfluencePublicationRecord {
    const {
      lens,
      sourcePage,
      remotePage,
      savedSpec,
      extractedSpecId,
      actorAccountId,
    } = params;
    const now = new Date().toISOString();
    const specId =
      extractedSpecId ?? savedSpec?.specificationId ?? 'RECOVERED-SPEC';
    const matchesCurrentSpec =
      Boolean(savedSpec) && savedSpec?.specificationId === specId;
    const specVersion = 1;
    const pubId = buildPublicationId(sourcePage.id, lens);
    const origGenAt =
      matchesCurrentSpec && savedSpec
        ? savedSpec.generatedAt
        : now;
    const approvedUpdatedAt =
      matchesCurrentSpec && savedSpec
        ? savedSpec.lastUpdatedAt
        : now;

    const historyEntry: ConfluencePublicationHistoryEntry = {
      publicationId: pubId,
      action: 'recovered',
      specificationId: specId,
      specificationVersion: specVersion,
      sourcePageId: sourcePage.id,
      sourcePageTitle: sourcePage.title,
      sourcePageVersion:
        matchesCurrentSpec && savedSpec
          ? savedSpec.pageVersion
          : sourcePage.version.number,
      extractionId:
        matchesCurrentSpec && savedSpec ? savedSpec.extractionId : 'recovered',
      intelligenceAnalysisId:
        matchesCurrentSpec && savedSpec
          ? savedSpec.intelligenceAnalysisId
          : 'recovered',
      originalSpecificationGeneratedAt: origGenAt,
      approvedSpecificationUpdatedAt: approvedUpdatedAt,
      ...(matchesCurrentSpec && savedSpec?.review.approvedAt
        ? { approvedAt: savedSpec.review.approvedAt }
        : {}),
      ...(matchesCurrentSpec && savedSpec?.review.approvedByAccountId
        ? { approvedByAccountId: savedSpec.review.approvedByAccountId }
        : {}),
      publishedPageId: remotePage.id,
      publishedPageTitle: remotePage.title,
      ...(remotePage.webUrl ? { publishedPageUrl: remotePage.webUrl } : {}),
      publishedPageVersion: remotePage.versionNumber,
      publishedAt: now,
      ...(actorAccountId ? { publishedByAccountId: actorAccountId } : {}),
    };

    return {
      publicationId: pubId,
      lens,
      sourcePageId: sourcePage.id,
      sourcePageTitle: sourcePage.title,
      sourcePageVersion: historyEntry.sourcePageVersion,
      sourceSpaceId: sourcePage.space.id,
      specificationId: specId,
      specificationVersion: specVersion,
      extractionId: historyEntry.extractionId,
      intelligenceAnalysisId: historyEntry.intelligenceAnalysisId,
      originalSpecificationGeneratedAt: origGenAt,
      approvedSpecificationUpdatedAt: approvedUpdatedAt,
      ...(historyEntry.approvedAt ? { approvedAt: historyEntry.approvedAt } : {}),
      ...(historyEntry.approvedByAccountId
        ? { approvedByAccountId: historyEntry.approvedByAccountId }
        : {}),
      publishedPageId: remotePage.id,
      publishedPageTitle: remotePage.title,
      ...(remotePage.webUrl ? { publishedPageUrl: remotePage.webUrl } : {}),
      publishedPageVersion: remotePage.versionNumber,
      publicationStatus: 'published',
      publishedAt: now,
      lastUpdatedAt: now,
      ...(actorAccountId ? { lastPublishedByAccountId: actorAccountId } : {}),
      publicationHistory: [historyEntry],
    };
  }

  function hasTamperedClientIdentifiers(
    rawPayload: unknown,
    expectedSourcePageId: string,
    expectedPublishedPageId?: string,
  ): string | null {
    if (!isRecord(rawPayload)) {
      return null;
    }
    const clientPageId = asStringId(rawPayload.pageId);
    const clientSourcePageId = asStringId(rawPayload.sourcePageId);
    if (
      (clientPageId && clientPageId !== expectedSourcePageId) ||
      (clientSourcePageId && clientSourcePageId !== expectedSourcePageId)
    ) {
      return 'Target source PRD identifier does not match the current Confluence page context.';
    }
    const clientPublishedId =
      asStringId(rawPayload.targetPublishedPageId) ??
      asStringId(rawPayload.publishedPageId);
    if (
      clientPublishedId &&
      (!expectedPublishedPageId || clientPublishedId !== expectedPublishedPageId)
    ) {
      return 'Cannot update an arbitrary Confluence page. Updates are restricted to the PRD Lenses child page recorded for this PRD.';
    }
    return null;
  }

  async function persistFailedAttemptIfNoExisting(params: {
    lens: TeamLensId;
    page: ConfluencePageData;
    savedSpec: PublishableLensSpecification | null;
    existingPublication: ConfluencePublicationRecord | null;
    error: ConfluencePublicationError;
    actorAccountId?: string;
  }): Promise<ConfluencePublicationRecord | null> {
    const {
      lens,
      page,
      savedSpec,
      existingPublication,
      error,
      actorAccountId,
    } = params;
    if (existingPublication?.publishedPageId) {
      return existingPublication;
    }
    if (!savedSpec) {
      return null;
    }
    const now = new Date().toISOString();
    return pubRepo.recordFailureSafely({
      publicationId: buildPublicationId(page.id, lens),
      lens,
      sourcePageId: page.id,
      sourcePageTitle: page.title,
      sourcePageVersion: page.version.number,
      sourceSpaceId: page.space.id,
      specificationId: savedSpec.specificationId,
      specificationVersion: 1,
      extractionId: savedSpec.extractionId,
      intelligenceAnalysisId: savedSpec.intelligenceAnalysisId,
      originalSpecificationGeneratedAt: savedSpec.generatedAt,
      approvedSpecificationUpdatedAt: savedSpec.lastUpdatedAt,
      ...(savedSpec.review.approvedAt
        ? { approvedAt: savedSpec.review.approvedAt }
        : {}),
      ...(savedSpec.review.approvedByAccountId
        ? { approvedByAccountId: savedSpec.review.approvedByAccountId }
        : {}),
      publishedPageTitle: getLensChildTitle(lens, page.title),
      publicationStatus: 'failed',
      lastUpdatedAt: now,
      ...(actorAccountId ? { lastPublishedByAccountId: actorAccountId } : {}),
      lastError: error,
      publicationHistory: [],
    });
  }

  return {
    async getPublicationStatus(
      resolverContext?: ForgeResolverContext,
      lens: TeamLensId = 'engineering',
      preloaded?: PreloadedPublicationInputs,
    ): Promise<GetEngineeringPublicationStatusResult> {
      const pageResult =
        preloaded?.page && preloaded?.context
          ? { page: preloaded.page, context: preloaded.context }
          : await confluence.getCurrentPage(resolverContext);
      if ('error' in pageResult) {
        const contextPageId = pageResult.context?.contentId;
        let existingPub: ConfluencePublicationRecord | null = null;
        if (contextPageId) {
          try {
            existingPub = await pubRepo.getByPageId(contextPageId, lens);
          } catch {
            existingPub = null;
          }
        }
        return {
          ok: false,
          error: mapCurrentPageError(pageResult.error),
          publication: existingPub,
          context: pageResult.context,
        };
      }

      const { page, context } = pageResult;
      const inFlightKey = `${page.id}:${lens}`;

      let savedExtraction: StoredPrdAnalysis | null = null;
      let savedIntelligence: StoredRequirementsIntelligence | null = null;
      let savedSpec: PublishableLensSpecification | null = null;
      let existingPublication: ConfluencePublicationRecord | null = null;
      let activeLock: Awaited<ReturnType<ConfluencePublicationRepository['getActiveLock']>> = null;

      try {
        [
          savedExtraction,
          savedIntelligence,
          savedSpec,
          existingPublication,
          activeLock,
        ] = await Promise.all([
          preloaded && 'savedExtraction' in preloaded
            ? Promise.resolve(preloaded.savedExtraction ?? null)
            : extractionRepo.getByPageId(page.id),
          preloaded && 'savedIntelligence' in preloaded
            ? Promise.resolve(preloaded.savedIntelligence ?? null)
            : intelligenceRepo.getLatestByPageId(page.id),
          preloaded && 'rawSpec' in preloaded
            ? Promise.resolve(
                wrapPublishableSpec(lens, (preloaded.rawSpec ?? null) as never),
              )
            : loadLensSpec(page.id, lens),
          preloaded && 'existingPublication' in preloaded
            ? Promise.resolve(preloaded.existingPublication ?? null)
            : pubRepo.getByPageId(page.id, lens),
          preloaded && 'activeLock' in preloaded
            ? Promise.resolve(preloaded.activeLock ?? null)
            : pubRepo.getActiveLock(page.id, lens),
        ]);
      } catch (error) {
        return {
          ok: false,
          error: toStoragePublicationError(
            error,
            'Unable to retrieve Confluence publication status from Forge storage.',
          ),
          publication: null,
          context,
        };
      }

      let recoveredFromConfluence = false;
      let titleConflict:
        | { conflictingPageId: string; conflictingParentId?: string }
        | undefined;

      if (!existingPublication?.publishedPageId) {
        const expectedTitle = getLensChildTitle(lens, page.title);
        const discovery = await findExistingChildPageInConfluence(
          page,
          expectedTitle,
          context.siteUrl ?? page.webUrl,
        );
        if ('outcome' in discovery) {
          if (discovery.outcome.kind === 'found_prd_lenses_page') {
            const recovered = buildRecoveredRecord({
              lens,
              sourcePage: page,
              remotePage: discovery.outcome.page,
              savedSpec,
              extractedSpecId: discovery.outcome.extractedSpecId,
              actorAccountId: resolverContext?.accountId,
            });
            try {
              existingPublication = await pubRepo.saveSuccess(recovered);
              recoveredFromConfluence = true;
            } catch {
              existingPublication = recovered;
            }
          } else if (discovery.outcome.kind === 'title_conflict') {
            titleConflict = {
              conflictingPageId: discovery.outcome.conflictingPageId,
              conflictingParentId: discovery.outcome.conflictingParentId,
            };
          }
        }
      }

      const { eligibility, effectiveStatus } = evaluateEligibility({
        lens,
        page,
        savedExtraction,
        savedIntelligence,
        savedSpec,
        existingPublication,
        isPublishingInProgress:
          Boolean(activeLock) || inFlightPages.has(inFlightKey),
        titleConflict,
      });

      return {
        ok: true,
        publication: existingPublication,
        effectiveStatus,
        eligibility,
        ...(recoveredFromConfluence ? { recoveredFromConfluence: true } : {}),
        context,
      };
    },

    async publish(
      resolverContext?: ForgeResolverContext,
      payload?: PublishEngineeringSpecRequest,
      lens: TeamLensId = 'engineering',
    ): Promise<PublishEngineeringSpecResult> {
      const lensLabel = getLensDisplayLabel(lens);
      const pageResult = await confluence.getCurrentPage(resolverContext);
      if ('error' in pageResult) {
        const contextPageId = pageResult.context?.contentId;
        let existingPub: ConfluencePublicationRecord | null = null;
        if (contextPageId) {
          try {
            existingPub = await pubRepo.getByPageId(contextPageId, lens);
          } catch {
            existingPub = null;
          }
        }
        return {
          ok: false,
          error: mapCurrentPageError(pageResult.error),
          publication: existingPub,
          effectiveStatus: existingPub?.publishedPageId
            ? 'published'
            : 'not_published',
          eligibility: null,
          page: null,
          context: pageResult.context,
        };
      }

      const { page, context } = pageResult;
      const inFlightKey = `${page.id}:${lens}`;

      const parsedPayload = publishRequestSchema.safeParse(payload ?? {});
      if (!parsedPayload.success) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Invalid publish request payload.',
            retryable: false,
          },
          publication: null,
          effectiveStatus: 'not_published',
          eligibility: null,
          page,
          context,
        };
      }

      const tamperMessage = hasTamperedClientIdentifiers(payload, page.id);
      if (tamperMessage) {
        return {
          ok: false,
          error: {
            code: 'UNAUTHORIZED_TARGET_PAGE',
            message: tamperMessage,
            retryable: false,
          },
          publication: null,
          effectiveStatus: 'not_published',
          eligibility: null,
          page,
          context,
        };
      }

      if (inFlightPages.has(inFlightKey)) {
        return {
          ok: false,
          error: {
            code: 'PUBLISH_IN_PROGRESS',
            message:
              'A publishing operation is already running for this PRD. Wait for it to finish before retrying.',
            retryable: true,
          },
          publication: null,
          effectiveStatus: 'publishing',
          eligibility: null,
          page,
          context,
        };
      }

      inFlightPages.add(inFlightKey);
      const lockId = randomUUID();
      let lockAcquired = false;

      let existingPublication: ConfluencePublicationRecord | null = null;
      let savedExtraction: StoredPrdAnalysis | null = null;
      let savedIntelligence: StoredRequirementsIntelligence | null = null;
      let savedSpec: PublishableLensSpecification | null = null;

      try {
        [
          savedExtraction,
          savedIntelligence,
          savedSpec,
          existingPublication,
        ] = await Promise.all([
          extractionRepo.getByPageId(page.id),
          intelligenceRepo.getLatestByPageId(page.id),
          loadLensSpec(page.id, lens),
          pubRepo.getByPageId(page.id, lens),
        ]);

        const initialEval = evaluateEligibility({
          lens,
          page,
          savedExtraction,
          savedIntelligence,
          savedSpec,
          existingPublication,
          isPublishingInProgress: false,
        });

        // Optimistic checks against stale client snapshot
        if (
          typeof parsedPayload.data.expectedPageVersion === 'number' &&
          parsedPayload.data.expectedPageVersion !== page.version.number
        ) {
          const err: ConfluencePublicationError = {
            code: 'VERSION_CONFLICT',
            message: `Confluence PRD updated from v${parsedPayload.data.expectedPageVersion} to v${page.version.number}. Refresh extraction, rerun Requirements Intelligence, and regenerate/review the ${lensLabel} before publishing.`,
            retryable: false,
          };
          return {
            ok: false,
            error: err,
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        if (
          savedSpec &&
          ((parsedPayload.data.expectedSpecificationId &&
            parsedPayload.data.expectedSpecificationId !==
              savedSpec.specificationId) ||
            (parsedPayload.data.expectedSpecificationUpdatedAt &&
              parsedPayload.data.expectedSpecificationUpdatedAt !==
                savedSpec.lastUpdatedAt))
        ) {
          return {
            ok: false,
            error: {
              code: 'STALE_SPECIFICATION',
              message: `The ${lensLabel} changed while preparing publication. Review the latest specification before publishing.`,
              retryable: true,
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        if (!initialEval.eligibility.eligible || !savedSpec) {
          const primaryReason = initialEval.eligibility.reasons[0] ?? {
            code: 'SPEC_NOT_APPROVED' as const,
            message: 'Specification is not eligible for publishing.',
          };
          return {
            ok: false,
            error: {
              code: primaryReason.code,
              message: primaryReason.message,
              retryable: false,
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        // Prevent duplicate creation when a publication already exists in KVS
        if (existingPublication?.publishedPageId) {
          return {
            ok: false,
            error: {
              code: 'PUBLICATION_ALREADY_EXISTS',
              message: `A published ${lensLabel} page ("${existingPublication.publishedPageTitle}") already exists for this PRD. Use Update Published Page instead of creating a duplicate page.`,
              retryable: false,
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        lockAcquired = await pubRepo.acquireLock({
          sourcePageId: page.id,
          lens,
          lockId,
          action: 'create',
          specificationId: savedSpec.specificationId,
          actorAccountId: resolverContext?.accountId,
        });

        if (!lockAcquired) {
          return {
            ok: false,
            error: {
              code: 'PUBLISH_IN_PROGRESS',
              message:
                'Another publishing operation is currently in progress for this PRD.',
              retryable: true,
            },
            publication: existingPublication,
            effectiveStatus: 'publishing',
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        // Re-check Confluence by predictable child title to prevent duplicates and recover partial failures.
        const expectedTitle = getLensChildTitle(lens, page.title);
        const discovery = await findExistingChildPageInConfluence(
          page,
          expectedTitle,
          context.siteUrl ?? page.webUrl,
        );
        if ('error' in discovery) {
          const fallbackPub = await persistFailedAttemptIfNoExisting({
            lens,
            page,
            savedSpec,
            existingPublication,
            error: discovery.error,
            actorAccountId: resolverContext?.accountId,
          });
          return {
            ok: false,
            error: discovery.error,
            publication: fallbackPub,
            effectiveStatus: fallbackPub ? 'failed' : 'not_published',
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        if (discovery.outcome.kind === 'title_conflict') {
          const conflictErr: ConfluencePublicationError = {
            code: 'TITLE_CONFLICT',
            message: `A Confluence page titled "${expectedTitle}" already exists in this space (page ID ${discovery.outcome.conflictingPageId}) and was not created by PRD Lenses for this PRD. Rename or move it before publishing.`,
            retryable: false,
          };
          const fallbackPub = await persistFailedAttemptIfNoExisting({
            lens,
            page,
            savedSpec,
            existingPublication,
            error: conflictErr,
            actorAccountId: resolverContext?.accountId,
          });
          return {
            ok: false,
            error: conflictErr,
            publication: fallbackPub,
            effectiveStatus: fallbackPub ? 'failed' : 'not_published',
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        if (discovery.outcome.kind === 'found_prd_lenses_page') {
          const recoveredRecord = buildRecoveredRecord({
            lens,
            sourcePage: page,
            remotePage: discovery.outcome.page,
            savedSpec,
            extractedSpecId: discovery.outcome.extractedSpecId,
            actorAccountId: resolverContext?.accountId,
          });

          const savedRecovered = await pubRepo.saveSuccess(recoveredRecord);
          const postEval = evaluateEligibility({
            lens,
            page,
            savedExtraction,
            savedIntelligence,
            savedSpec,
            existingPublication: savedRecovered,
            isPublishingInProgress: false,
          });

          const isSameSpec =
            !discovery.outcome.extractedSpecId ||
            discovery.outcome.extractedSpecId === savedSpec.specificationId;

          if (isSameSpec) {
            return {
              ok: true,
              action: 'recovered',
              publication: savedRecovered,
              effectiveStatus: postEval.effectiveStatus,
              eligibility: postEval.eligibility,
              page,
              context,
            };
          }

          return {
            ok: false,
            error: {
              code: 'PUBLICATION_ALREADY_EXISTS',
              message: `Recovered an existing PRD Lenses child page ("${savedRecovered.publishedPageTitle}"). Use Update Published Page to update it with the latest specification.`,
              retryable: false,
            },
            publication: savedRecovered,
            effectiveStatus: postEval.effectiveStatus,
            eligibility: postEval.eligibility,
            page,
            context,
          };
        }

        // Render ADF content
        const nowIso = new Date().toISOString();
        let rendered;
        try {
          rendered = renderLensSpec({
            spec: savedSpec,
            sourcePage: page,
            specificationVersion: 1,
            publishedAtIso: nowIso,
            extraction: savedExtraction,
            intelligence: savedIntelligence,
          });
        } catch {
          const renderErr: ConfluencePublicationError = {
            code: 'INVALID_CONTENT',
            message: `Unable to render the ${lensLabel} into valid Confluence ADF content.`,
            retryable: false,
          };
          const fallbackPub = await persistFailedAttemptIfNoExisting({
            lens,
            page,
            savedSpec,
            existingPublication,
            error: renderErr,
            actorAccountId: resolverContext?.accountId,
          });
          return {
            ok: false,
            error: renderErr,
            publication: fallbackPub,
            effectiveStatus: fallbackPub ? 'failed' : 'not_published',
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        // Create child page via Confluence Cloud REST API v2
        let createRes: ConfluenceRequestResult;
        try {
          createRes = await apiClient.requestAsUser(
            route`/wiki/api/v2/pages`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                spaceId: page.space.id,
                status: 'current',
                title: rendered.title,
                parentId: page.id,
                body: {
                  representation: rendered.bodyRepresentation,
                  value: rendered.serializedBody,
                },
              }),
            },
          );
        } catch {
          const netErr: ConfluencePublicationError = {
            code: 'NETWORK_ERROR',
            message:
              'Network error while creating the Confluence child page. Retry safely—PRD Lenses checks for existing child pages before creating another.',
            retryable: true,
          };
          const fallbackPub = await persistFailedAttemptIfNoExisting({
            lens,
            page,
            savedSpec,
            existingPublication,
            error: netErr,
            actorAccountId: resolverContext?.accountId,
          });
          return {
            ok: false,
            error: netErr,
            publication: fallbackPub,
            effectiveStatus: fallbackPub ? 'failed' : 'not_published',
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        if (!createRes.ok) {
          const apiErr = mapHttpError(createRes.status, 'creating the child page');
          const fallbackPub = await persistFailedAttemptIfNoExisting({
            lens,
            page,
            savedSpec,
            existingPublication,
            error: apiErr,
            actorAccountId: resolverContext?.accountId,
          });
          return {
            ok: false,
            error: apiErr,
            publication: fallbackPub,
            effectiveStatus: fallbackPub ? 'failed' : 'not_published',
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        let createdJson: unknown;
        try {
          createdJson = await createRes.json();
        } catch {
          const parseErr: ConfluencePublicationError = {
            code: 'INVALID_RESPONSE',
            message:
              'Confluence returned an unreadable response after creating the child page.',
            retryable: true,
          };
          return {
            ok: false,
            error: parseErr,
            publication: existingPublication,
            effectiveStatus: 'failed',
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        const createdParsed = parseConfluencePageRecord(
          createdJson,
          context.siteUrl ?? page.webUrl,
        );
        if (!createdParsed) {
          const invalidErr: ConfluencePublicationError = {
            code: 'INVALID_RESPONSE',
            message:
              'Confluence response after page creation was missing required page identifiers.',
            retryable: false,
          };
          return {
            ok: false,
            error: invalidErr,
            publication: existingPublication,
            effectiveStatus: 'failed',
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        // Retrieve & verify created page
        const verifiedResult = await fetchConfluencePageById(
          createdParsed.id,
          context.siteUrl ?? page.webUrl,
          false,
        );
        if ('error' in verifiedResult) {
          return {
            ok: false,
            error: verifiedResult.error,
            publication: existingPublication,
            effectiveStatus: 'failed',
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        const verifiedPage = verifiedResult.page;
        if (
          verifiedPage.parentId !== page.id ||
          verifiedPage.spaceId !== page.space.id
        ) {
          return {
            ok: false,
            error: {
              code: 'INVALID_RESPONSE',
              message:
                'Created Confluence page could not be verified as a child of the source PRD.',
              retryable: false,
            },
            publication: existingPublication,
            effectiveStatus: 'failed',
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        const publicationId = buildPublicationId(page.id, lens);
        const historyEntry: ConfluencePublicationHistoryEntry = {
          publicationId,
          action: 'created',
          specificationId: savedSpec.specificationId,
          specificationVersion: 1,
          sourcePageId: page.id,
          sourcePageTitle: page.title,
          sourcePageVersion: page.version.number,
          extractionId: savedSpec.extractionId,
          intelligenceAnalysisId: savedSpec.intelligenceAnalysisId,
          originalSpecificationGeneratedAt: savedSpec.generatedAt,
          approvedSpecificationUpdatedAt: savedSpec.lastUpdatedAt,
          ...(savedSpec.review.approvedAt
            ? { approvedAt: savedSpec.review.approvedAt }
            : {}),
          ...(savedSpec.review.approvedByAccountId
            ? { approvedByAccountId: savedSpec.review.approvedByAccountId }
            : {}),
          publishedPageId: verifiedPage.id,
          publishedPageTitle: verifiedPage.title,
          ...(verifiedPage.webUrl
            ? { publishedPageUrl: verifiedPage.webUrl }
            : {}),
          publishedPageVersion: verifiedPage.versionNumber,
          publishedAt: nowIso,
          ...(resolverContext?.accountId
            ? { publishedByAccountId: resolverContext.accountId }
            : {}),
        };

        const recordToSave: ConfluencePublicationRecord = {
          publicationId,
          lens,
          sourcePageId: page.id,
          sourcePageTitle: page.title,
          sourcePageVersion: page.version.number,
          sourceSpaceId: page.space.id,
          specificationId: savedSpec.specificationId,
          specificationVersion: 1,
          extractionId: savedSpec.extractionId,
          intelligenceAnalysisId: savedSpec.intelligenceAnalysisId,
          originalSpecificationGeneratedAt: savedSpec.generatedAt,
          approvedSpecificationUpdatedAt: savedSpec.lastUpdatedAt,
          ...(savedSpec.review.approvedAt
            ? { approvedAt: savedSpec.review.approvedAt }
            : {}),
          ...(savedSpec.review.approvedByAccountId
            ? { approvedByAccountId: savedSpec.review.approvedByAccountId }
            : {}),
          publishedPageId: verifiedPage.id,
          publishedPageTitle: verifiedPage.title,
          ...(verifiedPage.webUrl
            ? { publishedPageUrl: verifiedPage.webUrl }
            : {}),
          publishedPageVersion: verifiedPage.versionNumber,
          publicationStatus: 'published',
          publishedAt: nowIso,
          lastUpdatedAt: nowIso,
          ...(resolverContext?.accountId
            ? { lastPublishedByAccountId: resolverContext.accountId }
            : {}),
          publicationHistory: [historyEntry],
        };

        const persisted = await pubRepo.saveSuccess(recordToSave);
        const postEval = evaluateEligibility({
          lens,
          page,
          savedExtraction,
          savedIntelligence,
          savedSpec,
          existingPublication: persisted,
          isPublishingInProgress: false,
        });

        return {
          ok: true,
          action: 'created',
          publication: persisted,
          effectiveStatus: postEval.effectiveStatus,
          eligibility: postEval.eligibility,
          page,
          context,
        };
      } catch (error) {
        return {
          ok: false,
          error: toStoragePublicationError(
            error,
            'An unexpected error occurred while publishing to Confluence.',
          ),
          publication: existingPublication,
          effectiveStatus: existingPublication?.publishedPageId
            ? 'published'
            : 'failed',
          eligibility: null,
          page,
          context,
        };
      } finally {
        inFlightPages.delete(inFlightKey);
        if (lockAcquired) {
          await pubRepo.releaseLock(page.id, lockId, lens);
        }
      }
    },

    async updatePublished(
      resolverContext?: ForgeResolverContext,
      payload?: UpdatePublishedEngineeringSpecRequest,
      lens: TeamLensId = 'engineering',
    ): Promise<PublishEngineeringSpecResult> {
      const lensLabel = getLensDisplayLabel(lens);
      const pageResult = await confluence.getCurrentPage(resolverContext);
      if ('error' in pageResult) {
        const contextPageId = pageResult.context?.contentId;
        let existingPub: ConfluencePublicationRecord | null = null;
        if (contextPageId) {
          try {
            existingPub = await pubRepo.getByPageId(contextPageId, lens);
          } catch {
            existingPub = null;
          }
        }
        return {
          ok: false,
          error: mapCurrentPageError(pageResult.error),
          publication: existingPub,
          effectiveStatus: existingPub?.publishedPageId
            ? 'published'
            : 'not_published',
          eligibility: null,
          page: null,
          context: pageResult.context,
        };
      }

      const { page, context } = pageResult;
      const inFlightKey = `${page.id}:${lens}`;

      const parsedPayload = updatePublishedRequestSchema.safeParse(
        payload ?? {},
      );
      if (!parsedPayload.success) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Invalid update publication request payload.',
            retryable: false,
          },
          publication: null,
          effectiveStatus: 'not_published',
          eligibility: null,
          page,
          context,
        };
      }

      if (inFlightPages.has(inFlightKey)) {
        return {
          ok: false,
          error: {
            code: 'PUBLISH_IN_PROGRESS',
            message:
              'A publishing operation is already in progress for this PRD.',
            retryable: true,
          },
          publication: null,
          effectiveStatus: 'publishing',
          eligibility: null,
          page,
          context,
        };
      }

      inFlightPages.add(inFlightKey);
      const lockId = randomUUID();
      let lockAcquired = false;
      let existingPublication: ConfluencePublicationRecord | null = null;

      try {
        const [savedExtraction, savedIntelligence, savedSpec, loadedPub] =
          await Promise.all([
            extractionRepo.getByPageId(page.id),
            intelligenceRepo.getLatestByPageId(page.id),
            loadLensSpec(page.id, lens),
            pubRepo.getByPageId(page.id, lens),
          ]);

        existingPublication = loadedPub;

        const tamperMessage = hasTamperedClientIdentifiers(
          payload,
          page.id,
          existingPublication?.publishedPageId,
        );
        if (tamperMessage) {
          return {
            ok: false,
            error: {
              code: 'UNAUTHORIZED_TARGET_PAGE',
              message: tamperMessage,
              retryable: false,
            },
            publication: existingPublication,
            effectiveStatus: existingPublication?.publishedPageId
              ? 'published'
              : 'not_published',
            eligibility: null,
            page,
            context,
          };
        }

        const initialEval = evaluateEligibility({
          lens,
          page,
          savedExtraction,
          savedIntelligence,
          savedSpec,
          existingPublication,
          isPublishingInProgress: false,
        });

        if (!existingPublication?.publishedPageId) {
          return {
            ok: false,
            error: {
              code: 'PUBLICATION_NOT_FOUND',
              message:
                'No previously published PRD Lenses child page exists for this PRD. Use Publish to Confluence to create one first.',
              retryable: false,
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        if (
          typeof parsedPayload.data.expectedPageVersion === 'number' &&
          parsedPayload.data.expectedPageVersion !== page.version.number
        ) {
          return {
            ok: false,
            error: {
              code: 'VERSION_CONFLICT',
              message: `Confluence PRD updated from v${parsedPayload.data.expectedPageVersion} to v${page.version.number}. Refresh extraction, rerun Requirements Intelligence, and regenerate/review the ${lensLabel} before updating.`,
              retryable: false,
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        if (
          savedSpec &&
          ((parsedPayload.data.expectedSpecificationId &&
            parsedPayload.data.expectedSpecificationId !==
              savedSpec.specificationId) ||
            (parsedPayload.data.expectedSpecificationUpdatedAt &&
              parsedPayload.data.expectedSpecificationUpdatedAt !==
                savedSpec.lastUpdatedAt))
        ) {
          return {
            ok: false,
            error: {
              code: 'STALE_SPECIFICATION',
              message: `The ${lensLabel} changed while preparing the update. Review the latest specification before updating.`,
              retryable: true,
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        if (!initialEval.eligibility.eligible || !savedSpec) {
          const primaryReason = initialEval.eligibility.reasons[0] ?? {
            code: 'SPEC_NOT_APPROVED' as const,
            message: 'Specification is not eligible for updating.',
          };
          return {
            ok: false,
            error: {
              code: primaryReason.code,
              message: primaryReason.message,
              retryable: false,
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        lockAcquired = await pubRepo.acquireLock({
          sourcePageId: page.id,
          lens,
          lockId,
          action: 'update',
          specificationId: savedSpec.specificationId,
          actorAccountId: resolverContext?.accountId,
        });

        if (!lockAcquired) {
          return {
            ok: false,
            error: {
              code: 'PUBLISH_IN_PROGRESS',
              message:
                'Another publishing operation is currently in progress for this PRD.',
              retryable: true,
            },
            publication: existingPublication,
            effectiveStatus: 'publishing',
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        const targetPageId = existingPublication.publishedPageId;
        const remoteCheck = await fetchConfluencePageById(
          targetPageId,
          context.siteUrl ?? page.webUrl,
          false,
        );
        if ('error' in remoteCheck) {
          return {
            ok: false,
            error: remoteCheck.error,
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        const remotePage = remoteCheck.page;
        if (remotePage.status !== 'current') {
          return {
            ok: false,
            error: {
              code: 'PAGE_NOT_FOUND',
              message: `The published child page (${targetPageId}) is no longer active in Confluence (status: ${remotePage.status}).`,
              retryable: false,
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        if (
          remotePage.parentId !== page.id ||
          remotePage.spaceId !== page.space.id
        ) {
          return {
            ok: false,
            error: {
              code: 'UNAUTHORIZED_TARGET_PAGE',
              message:
                'The recorded Confluence page is no longer a child of this PRD page and cannot be updated automatically.',
              retryable: false,
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        const expectedRemoteVersion =
          parsedPayload.data.expectedPublishedPageVersion ??
          existingPublication.publishedPageVersion;
        if (
          typeof expectedRemoteVersion === 'number' &&
          remotePage.versionNumber !== expectedRemoteVersion
        ) {
          return {
            ok: false,
            error: {
              code: 'CONFLUENCE_VERSION_CONFLICT',
              httpStatus: 409,
              latestPublishedPageVersion: remotePage.versionNumber,
              retryable: true,
              message: `The published Confluence page was modified externally (expected Confluence page v${expectedRemoteVersion}, current version is v${remotePage.versionNumber}). Confirm if you want to overwrite Confluence v${remotePage.versionNumber} with this specification.`,
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        const nextSpecificationVersion =
          existingPublication.specificationVersion + 1;
        const nowIso = new Date().toISOString();

        let rendered;
        try {
          rendered = renderLensSpec({
            spec: savedSpec,
            sourcePage: page,
            specificationVersion: nextSpecificationVersion,
            publishedAtIso: nowIso,
            extraction: savedExtraction,
            intelligence: savedIntelligence,
          });
        } catch {
          return {
            ok: false,
            error: {
              code: 'INVALID_CONTENT',
              message: `Unable to render the ${lensLabel} into valid Confluence ADF content.`,
              retryable: false,
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        const nextConfluenceVersion = remotePage.versionNumber + 1;
        let updateRes: ConfluenceRequestResult;
        try {
          updateRes = await apiClient.requestAsUser(
            route`/wiki/api/v2/pages/${targetPageId}`,
            {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                id: targetPageId,
                status: 'current',
                title: rendered.title,
                body: {
                  representation: rendered.bodyRepresentation,
                  value: rendered.serializedBody,
                },
                version: {
                  number: nextConfluenceVersion,
                  message: `Updated ${lensLabel} v${nextSpecificationVersion} from PRD Lenses (source PRD v${page.version.number})`,
                },
              }),
            },
          );
        } catch {
          return {
            ok: false,
            error: {
              code: 'NETWORK_ERROR',
              message:
                'Network error while updating the Confluence child page. Previous publication metadata remains intact.',
              retryable: true,
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        if (updateRes.status === 409) {
          // Retrieve latest Confluence version safely without blindly retrying PUT.
          const latestAfterConflict = await fetchConfluencePageById(
            targetPageId,
            context.siteUrl ?? page.webUrl,
            false,
          );
          const observedVersion =
            'page' in latestAfterConflict
              ? latestAfterConflict.page.versionNumber
              : undefined;
          return {
            ok: false,
            error: {
              code: 'CONFLUENCE_VERSION_CONFLICT',
              httpStatus: 409,
              ...(observedVersion !== undefined
                ? { latestPublishedPageVersion: observedVersion }
                : {}),
              retryable: true,
              message: observedVersion
                ? `Confluence reported a version conflict while updating the published page. The latest version in Confluence is v${observedVersion}; review the page before attempting another update.`
                : 'Confluence reported a version conflict while updating the published page. Review the page before attempting another update.',
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        if (!updateRes.ok) {
          return {
            ok: false,
            error: mapHttpError(updateRes.status, 'updating the published page'),
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        // Verify updated page via Confluence API
        const verifiedResult = await fetchConfluencePageById(
          targetPageId,
          context.siteUrl ?? page.webUrl,
          false,
        );
        if ('error' in verifiedResult) {
          return {
            ok: false,
            error: verifiedResult.error,
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        const verifiedPage = verifiedResult.page;
        if (
          verifiedPage.parentId !== page.id ||
          verifiedPage.spaceId !== page.space.id ||
          verifiedPage.versionNumber < nextConfluenceVersion
        ) {
          return {
            ok: false,
            error: {
              code: 'INVALID_RESPONSE',
              message:
                'Updated Confluence page verification failed.',
              retryable: false,
            },
            publication: existingPublication,
            effectiveStatus: initialEval.effectiveStatus,
            eligibility: initialEval.eligibility,
            page,
            context,
          };
        }

        const historyEntry: ConfluencePublicationHistoryEntry = {
          publicationId: existingPublication.publicationId,
          action: 'updated',
          specificationId: savedSpec.specificationId,
          specificationVersion: nextSpecificationVersion,
          sourcePageId: page.id,
          sourcePageTitle: page.title,
          sourcePageVersion: page.version.number,
          extractionId: savedSpec.extractionId,
          intelligenceAnalysisId: savedSpec.intelligenceAnalysisId,
          originalSpecificationGeneratedAt: savedSpec.generatedAt,
          approvedSpecificationUpdatedAt: savedSpec.lastUpdatedAt,
          ...(savedSpec.review.approvedAt
            ? { approvedAt: savedSpec.review.approvedAt }
            : {}),
          ...(savedSpec.review.approvedByAccountId
            ? { approvedByAccountId: savedSpec.review.approvedByAccountId }
            : {}),
          publishedPageId: verifiedPage.id,
          publishedPageTitle: verifiedPage.title,
          ...(verifiedPage.webUrl
            ? { publishedPageUrl: verifiedPage.webUrl }
            : existingPublication.publishedPageUrl
              ? { publishedPageUrl: existingPublication.publishedPageUrl }
              : {}),
          publishedPageVersion: verifiedPage.versionNumber,
          publishedAt: nowIso,
          ...(resolverContext?.accountId
            ? { publishedByAccountId: resolverContext.accountId }
            : {}),
        };

        const updatedRecord: ConfluencePublicationRecord = {
          ...existingPublication,
          sourcePageTitle: page.title,
          sourcePageVersion: page.version.number,
          sourceSpaceId: page.space.id,
          specificationId: savedSpec.specificationId,
          specificationVersion: nextSpecificationVersion,
          extractionId: savedSpec.extractionId,
          intelligenceAnalysisId: savedSpec.intelligenceAnalysisId,
          originalSpecificationGeneratedAt: savedSpec.generatedAt,
          approvedSpecificationUpdatedAt: savedSpec.lastUpdatedAt,
          ...(savedSpec.review.approvedAt
            ? { approvedAt: savedSpec.review.approvedAt }
            : {}),
          ...(savedSpec.review.approvedByAccountId
            ? { approvedByAccountId: savedSpec.review.approvedByAccountId }
            : {}),
          publishedPageId: verifiedPage.id,
          publishedPageTitle: verifiedPage.title,
          ...(verifiedPage.webUrl
            ? { publishedPageUrl: verifiedPage.webUrl }
            : existingPublication.publishedPageUrl
              ? { publishedPageUrl: existingPublication.publishedPageUrl }
              : {}),
          publishedPageVersion: verifiedPage.versionNumber,
          publicationStatus: 'published',
          publishedAt: existingPublication.publishedAt ?? nowIso,
          lastUpdatedAt: nowIso,
          ...(resolverContext?.accountId
            ? { lastPublishedByAccountId: resolverContext.accountId }
            : {}),
          publicationHistory: [
            historyEntry,
            ...existingPublication.publicationHistory,
          ],
        };

        const persisted = await pubRepo.saveSuccess(updatedRecord);
        const postEval = evaluateEligibility({
          lens,
          page,
          savedExtraction,
          savedIntelligence,
          savedSpec,
          existingPublication: persisted,
          isPublishingInProgress: false,
        });

        return {
          ok: true,
          action: 'updated',
          publication: persisted,
          effectiveStatus: postEval.effectiveStatus,
          eligibility: postEval.eligibility,
          page,
          context,
        };
      } catch (error) {
        return {
          ok: false,
          error: toStoragePublicationError(
            error,
            'An unexpected error occurred while updating the published Confluence page.',
          ),
          publication: existingPublication,
          effectiveStatus: existingPublication?.publishedPageId
            ? 'published'
            : 'not_published',
          eligibility: null,
          page,
          context,
        };
      } finally {
        inFlightPages.delete(inFlightKey);
        if (lockAcquired) {
          await pubRepo.releaseLock(page.id, lockId, lens);
        }
      }
    },
  };
}

export const confluencePublishingService: ConfluencePublishingService =
  createConfluencePublishingService();

export { countAcceptedRecommendations };
