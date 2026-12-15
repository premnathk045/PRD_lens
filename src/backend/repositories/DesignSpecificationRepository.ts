import { createPrdMetadataRepository } from './PrdMetadataRepository';
import {
  applyEditsToDesignSpecDocument,
  validateStoredDesignSpecification,
} from '../ai/schemas/designSpecificationSchema';
import type {
  ClarificationApprovalStatus,
  ConfluencePageData,
  DesignItemEdit,
  DesignRecommendationDecision,
  DesignSpecHistoryEntry,
  DesignSpecJobRecord,
  DesignSpecSectionKey,
  EngineeringReviewStatus,
  RecommendationDecisionStatus,
  StoredDesignSpecification,
} from '../types/index';
import type { KvsClient } from './analysisRepository';
import {
  assertLensKvsSizeWithinLimit,
  buildLensKey,
  buildUpdatedClarificationsList,
  buildUpdatedReviewMetadata,
  defaultLensKvsClient,
  isRecord,
  isValidLensJobRecord,
  LensStorageError,
  MAX_LENS_HISTORY_ENTRIES,
  readOffloadableRecord,
  writeOffloadableRecord,
} from './lensStorageUtils';

const LATEST_KEY_PREFIX = 'prd:design-spec:latest:';
const VERSION_KEY_PREFIX = 'prd:design-spec:version:';
const ORIG_KEY_PREFIX = 'prd:design-spec:orig:';
const HISTORY_KEY_PREFIX = 'prd:design-spec:history:';
const JOB_KEY_PREFIX = 'prd:design-spec:job:';
const JOB_INPUT_KEY_PREFIX = 'prd:design-spec:job-input:';

export interface DesignSpecJobInput {
  page: ConfluencePageData;
  expectedExtractionId: string;
  expectedIntelligenceAnalysisId: string;
  expectedPageVersion: number;
}

export interface DesignSpecificationRepository {
  getLatestByPageId(
    pageId: string,
    options?: { includeOriginal?: boolean },
  ): Promise<StoredDesignSpecification | null>;
  getVersion(
    pageId: string,
    specificationId: string,
    options?: { includeOriginal?: boolean },
  ): Promise<StoredDesignSpecification | null>;
  getOriginalSpecification?(
    pageId: string,
    specificationId: string,
  ): Promise<StoredDesignSpecification['originalSpecification'] | null>;
  getHistoryByPageId(pageId: string): Promise<DesignSpecHistoryEntry[]>;
  save(spec: StoredDesignSpecification): Promise<DesignSpecHistoryEntry[]>;
  editItem(params: {
    pageId: string;
    specificationId: string;
    sectionKey: DesignSpecSectionKey | 'executiveSummary';
    itemId: string;
    title: string;
    description: string;
    rationale?: string;
    resetToOriginal?: boolean;
    actorAccountId?: string;
  }): Promise<{
    specification: StoredDesignSpecification;
    history: DesignSpecHistoryEntry[];
  }>;
  decideRecommendation(params: {
    pageId: string;
    specificationId: string;
    sectionKey: DesignSpecSectionKey;
    itemId: string;
    status: RecommendationDecisionStatus;
    note?: string;
    actorAccountId?: string;
  }): Promise<{
    specification: StoredDesignSpecification;
    history: DesignSpecHistoryEntry[];
  }>;
  resolveOpenQuestion(params: {
    pageId: string;
    specificationId: string;
    itemId: string;
    resolved: boolean;
    resolutionNote?: string;
    actorAccountId?: string;
  }): Promise<{
    specification: StoredDesignSpecification;
    history: DesignSpecHistoryEntry[];
  }>;
  upsertClarification(params: {
    pageId: string;
    specificationId: string;
    clarificationId?: string;
    title: string;
    question: string;
    answer: string;
    approvalStatus: ClarificationApprovalStatus;
    relatedRequirementIds: string[];
    relatedFindingIds: string[];
    actorAccountId?: string;
  }): Promise<{
    specification: StoredDesignSpecification;
    history: DesignSpecHistoryEntry[];
  }>;
  updateReviewStatus(params: {
    pageId: string;
    specificationId: string;
    status: EngineeringReviewStatus;
    reviewNotes?: string;
    actorAccountId?: string;
  }): Promise<{
    specification: StoredDesignSpecification;
    history: DesignSpecHistoryEntry[];
  }>;
  getJobByPageId(pageId: string): Promise<DesignSpecJobRecord | null>;
  saveJob(job: DesignSpecJobRecord): Promise<void>;
  getJobInput(jobRunId: string): Promise<DesignSpecJobInput | null>;
  saveJobInput(jobRunId: string, input: DesignSpecJobInput): Promise<void>;
  deleteJobInput(jobRunId: string): Promise<void>;
}

function isValidHistoryEntry(value: unknown): value is DesignSpecHistoryEntry {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.specificationId === 'string' &&
    typeof value.specificationVersion === 'number' &&
    typeof value.pageId === 'string' &&
    typeof value.pageVersion === 'number' &&
    typeof value.extractionId === 'string' &&
    typeof value.intelligenceAnalysisId === 'string' &&
    typeof value.generatedAt === 'string' &&
    typeof value.lastUpdatedAt === 'string'
  );
}

export function buildDesignSpecHistoryEntry(
  spec: StoredDesignSpecification,
): DesignSpecHistoryEntry {
  let acceptedCount = 0;
  let rejectedCount = 0;
  for (const decision of spec.recommendationDecisions) {
    if (decision.status === 'accepted') acceptedCount += 1;
    else if (decision.status === 'rejected') rejectedCount += 1;
  }

  const openQuestionsCount = spec.editedSpecification.openDesignQuestions.length;
  const resolvedQuestionsCount =
    spec.editedSpecification.openDesignQuestions.filter((q) => q.resolved).length;

  return {
    specificationId: spec.specificationId,
    specificationVersion: spec.specificationVersion,
    pageId: spec.pageId,
    pageVersion: spec.pageVersion,
    extractionId: spec.extractionId,
    intelligenceAnalysisId: spec.intelligenceAnalysisId,
    ...(spec.engineeringSpecificationId
      ? { engineeringSpecificationId: spec.engineeringSpecificationId }
      : {}),
    schemaVersion: spec.schemaVersion,
    reviewStatus: spec.review.status,
    generatedAt: spec.generatedAt,
    lastUpdatedAt: spec.lastUpdatedAt,
    provider: spec.provider,
    model: spec.model,
    isMock: spec.isMock,
    editCount: spec.itemEdits.length,
    acceptedRecommendationsCount: acceptedCount,
    rejectedRecommendationsCount: rejectedCount,
    clarificationsCount: spec.clarifications.length,
    openQuestionsCount,
    resolvedQuestionsCount,
  };
}

function nextReviewOnModification(
  current: StoredDesignSpecification['review'],
  now: string,
  actorAccountId?: string,
): StoredDesignSpecification['review'] {
  return {
    status:
      current.status === 'approved' || current.status === 'draft'
        ? 'in_review'
        : current.status,
    lastModifiedAt: now,
    ...(actorAccountId
      ? { lastModifiedByAccountId: actorAccountId }
      : current.lastModifiedByAccountId
        ? { lastModifiedByAccountId: current.lastModifiedByAccountId }
        : {}),
    ...(current.reviewNotes ? { reviewNotes: current.reviewNotes } : {}),
  };
}

function isEligibleDesignRecommendationItem(
  sectionKey: DesignSpecSectionKey,
  item: Record<string, unknown>,
): boolean {
  if (item.evidenceClassification === 'recommended_approach') {
    return true;
  }
  if (sectionKey === 'uxAndAccessibilityConsiderations') {
    return item.evidenceClassification !== 'confirmed_requirement';
  }
  if (sectionKey === 'screenRequirements') {
    const els = Array.isArray(item.requiredUiElements)
      ? item.requiredUiElements
      : [];
    return els.some(
      (e) =>
        isRecord(e) && e.sourceStatus === 'suggested_ui',
    );
  }
  return false;
}

export function createDesignSpecificationRepository(
  kvsClient: KvsClient = defaultLensKvsClient,
): DesignSpecificationRepository {
  const metaRepo = createPrdMetadataRepository(kvsClient);
  async function readStoredRecord(
    key: string,
    includeOriginal = true,
  ): Promise<StoredDesignSpecification | null> {
    return readOffloadableRecord({
      kvsClient,
      key,
      validator: validateStoredDesignSpecification,
      label: 'DesignSpecificationRepository',
      includeOriginal,
    });
  }

  async function readHistory(pageId: string): Promise<DesignSpecHistoryEntry[]> {
    const key = buildLensKey(HISTORY_KEY_PREFIX, pageId);
    try {
      const raw = await kvsClient.get<unknown>(key);
      if (!Array.isArray(raw)) {
        return [];
      }
      return raw.filter(isValidHistoryEntry);
    } catch (error) {
      console.error('[DesignSpecificationRepository] Failed to read history', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
      throw new LensStorageError(
        'Unable to read Design Specification history from Forge storage.',
        true,
      );
    }
  }

  async function loadTargetSpec(
    pageId: string,
    specificationId: string,
    includeOriginal = false,
  ) {
    const latestKey = buildLensKey(LATEST_KEY_PREFIX, pageId);
    const versionKey = buildLensKey(VERSION_KEY_PREFIX, pageId, specificationId);
    const historyKey = buildLensKey(HISTORY_KEY_PREFIX, pageId);

    const [latestRecord, versionRecord, existingHistory] = await Promise.all([
      readStoredRecord(latestKey, includeOriginal),
      readStoredRecord(versionKey, includeOriginal),
      readHistory(pageId),
    ]);

    const targetRecord =
      versionRecord ??
      (latestRecord && latestRecord.specificationId === specificationId
        ? latestRecord
        : null);

    if (!targetRecord) {
      throw new LensStorageError(
        `Saved Design Specification "${specificationId}" was not found.`,
        false,
        'SPECIFICATION_NOT_FOUND',
      );
    }

    return {
      targetRecord,
      latestRecord,
      latestKey,
      versionKey,
      historyKey,
      existingHistory,
    };
  }

  async function persistUpdatedRecord(params: {
    updated: StoredDesignSpecification;
    latestRecord: StoredDesignSpecification | null;
    latestKey: string;
    versionKey: string;
    historyKey: string;
    existingHistory: DesignSpecHistoryEntry[];
  }): Promise<{
    specification: StoredDesignSpecification;
    history: DesignSpecHistoryEntry[];
  }> {
    const recordToValidate = params.updated.originalSpecificationOffloaded
      ? {
          ...params.updated,
          originalSpecification: params.updated.editedSpecification,
        }
      : params.updated;
    const validation = validateStoredDesignSpecification(recordToValidate);
    if ('issues' in validation) {
      throw new LensStorageError(
        `Updated Design Specification failed validation: ${validation.issues[0] ?? 'schema mismatch'}`,
        false,
        'INVALID_INPUT',
      );
    }

    const nextEntry = buildDesignSpecHistoryEntry(params.updated);
    const nextHistory = [
      nextEntry,
      ...params.existingHistory.filter(
        (e) => e.specificationId !== params.updated.specificationId,
      ),
    ].slice(0, MAX_LENS_HISTORY_ENTRIES);

    try {
      await writeOffloadableRecord({
        kvsClient,
        key: params.versionKey,
        origKeyPrefix: ORIG_KEY_PREFIX,
        record: params.updated,
        label: 'Design Specification',
      });
      if (
        !params.latestRecord ||
        params.latestRecord.specificationId === params.updated.specificationId
      ) {
        await writeOffloadableRecord({
          kvsClient,
          key: params.latestKey,
          origKeyPrefix: ORIG_KEY_PREFIX,
          record: params.updated,
          label: 'Design Specification',
        });
      }
      assertLensKvsSizeWithinLimit(nextHistory, 'Design specification history');
      await kvsClient.set(params.historyKey, nextHistory);
    } catch (error) {
      if (error instanceof LensStorageError) {
        throw error;
      }
      throw new LensStorageError(
        'Failed to save updated Design Specification to Forge storage.',
        true,
      );
    }

    if (
      !params.latestRecord ||
      params.latestRecord.specificationId === params.updated.specificationId
    ) {
      await metaRepo.upsertPatch(params.updated.pageId, {
        designReviewStatus: params.updated.review.status,
        designUpdatedAt: params.updated.lastUpdatedAt,
      });
    }

    return { specification: params.updated, history: nextHistory };
  }

  return {
    async getLatestByPageId(
      pageId: string,
      options?: { includeOriginal?: boolean },
    ): Promise<StoredDesignSpecification | null> {
      return readStoredRecord(
        buildLensKey(LATEST_KEY_PREFIX, pageId),
        options?.includeOriginal ?? true,
      );
    },

    async getVersion(
      pageId: string,
      specificationId: string,
      options?: { includeOriginal?: boolean },
    ): Promise<StoredDesignSpecification | null> {
      const includeOriginal = options?.includeOriginal ?? true;
      const versioned = await readStoredRecord(
        buildLensKey(VERSION_KEY_PREFIX, pageId, specificationId),
        includeOriginal,
      );
      if (versioned) {
        return versioned;
      }
      const latest = await readStoredRecord(
        buildLensKey(LATEST_KEY_PREFIX, pageId),
        includeOriginal,
      );
      return latest && latest.specificationId === specificationId
        ? latest
        : null;
    },

    async getOriginalSpecification(
      pageId: string,
      specificationId: string,
    ): Promise<StoredDesignSpecification['originalSpecification'] | null> {
      const { readOffloadedOriginal, isRecord } = await import(
        './lensStorageUtils'
      );
      const extractInline = (raw: unknown) =>
        isRecord(raw) && isRecord(raw.originalSpecification)
          ? (raw.originalSpecification as unknown as StoredDesignSpecification['originalSpecification'])
          : null;
      const validateOrig = (raw: unknown) => {
        if (!isRecord(raw)) return { ok: false as const };
        return {
          ok: true as const,
          data: raw as unknown as StoredDesignSpecification['originalSpecification'],
        };
      };
      const fromVersion = await readOffloadedOriginal({
        kvsClient,
        key: buildLensKey(VERSION_KEY_PREFIX, pageId, specificationId),
        origKeyPrefix: ORIG_KEY_PREFIX,
        pageId,
        specificationId,
        extractInline,
        validateOriginal: validateOrig,
        label: 'DesignSpecificationRepository',
      });
      if (fromVersion) return fromVersion;
      const latest = await readStoredRecord(
        buildLensKey(LATEST_KEY_PREFIX, pageId),
        true,
      );
      return latest && latest.specificationId === specificationId
        ? latest.originalSpecification
        : null;
    },

    async getHistoryByPageId(
      pageId: string,
    ): Promise<DesignSpecHistoryEntry[]> {
      return readHistory(pageId);
    },

    async save(
      spec: StoredDesignSpecification,
    ): Promise<DesignSpecHistoryEntry[]> {
      const validation = validateStoredDesignSpecification(spec);
      if ('issues' in validation) {
        throw new LensStorageError(
          `Refusing to persist invalid Design Specification: ${validation.issues.slice(0, 3).join('; ')}`,
          false,
        );
      }

      const pageId = spec.pageId;
      const latestKey = buildLensKey(LATEST_KEY_PREFIX, pageId);
      const versionKey = buildLensKey(
        VERSION_KEY_PREFIX,
        pageId,
        spec.specificationId,
      );
      const historyKey = buildLensKey(HISTORY_KEY_PREFIX, pageId);

      const existingHistory = await readHistory(pageId);
      const newEntry = buildDesignSpecHistoryEntry(spec);
      const deduplicated = [
        newEntry,
        ...existingHistory.filter(
          (entry) => entry.specificationId !== spec.specificationId,
        ),
      ];
      const nextHistory = deduplicated.slice(0, MAX_LENS_HISTORY_ENTRIES);
      const evicted = deduplicated.slice(MAX_LENS_HISTORY_ENTRIES);

      try {
        await writeOffloadableRecord({
          kvsClient,
          key: versionKey,
          origKeyPrefix: ORIG_KEY_PREFIX,
          record: spec,
          label: 'Design Specification',
        });
        await writeOffloadableRecord({
          kvsClient,
          key: latestKey,
          origKeyPrefix: ORIG_KEY_PREFIX,
          record: spec,
          label: 'Design Specification',
        });
        assertLensKvsSizeWithinLimit(
          nextHistory,
          'Design specification history',
        );
        await kvsClient.set(historyKey, nextHistory);
      } catch (error) {
        if (error instanceof LensStorageError) {
          throw error;
        }
        throw new LensStorageError(
          'Failed to save Design Specification to Forge storage.',
          true,
        );
      }

      for (const oldEntry of evicted) {
        try {
          await kvsClient.delete(
            buildLensKey(VERSION_KEY_PREFIX, pageId, oldEntry.specificationId),
          );
          await kvsClient.delete(
            buildLensKey(ORIG_KEY_PREFIX, pageId, oldEntry.specificationId),
          );
        } catch {
          // Best-effort eviction cleanup
        }
      }

      await metaRepo.upsertPatch(pageId, {
        designReviewStatus: spec.review.status,
        designUpdatedAt: spec.lastUpdatedAt,
      });

      return nextHistory;
    },

    async editItem(params) {
      const loaded = await loadTargetSpec(
        params.pageId,
        params.specificationId,
        Boolean(params.resetToOriginal),
      );
      const { targetRecord } = loaded;
      const now = new Date().toISOString();

      let nextEdits: DesignItemEdit[];
      if (params.sectionKey === 'executiveSummary') {
        if (params.resetToOriginal) {
          nextEdits = targetRecord.itemEdits.filter(
            (e) =>
              !(
                e.sectionKey === 'executiveSummary' &&
                e.itemId === params.itemId
              ),
          );
        } else {
          const newEdit: DesignItemEdit = {
            itemId: params.itemId,
            sectionKey: 'executiveSummary',
            originalTitle: 'Executive Summary',
            originalDescription:
              targetRecord.originalSpecification.executiveSummary,
            editedTitle: 'Executive Summary',
            editedDescription: params.description.trim(),
            updatedAt: now,
            ...(params.actorAccountId
              ? { updatedByAccountId: params.actorAccountId }
              : {}),
          };
          nextEdits = [
            ...targetRecord.itemEdits.filter(
              (e) =>
                !(
                  e.sectionKey === 'executiveSummary' &&
                  e.itemId === params.itemId
                ),
            ),
            newEdit,
          ];
        }
      } else {
        const origList = targetRecord.originalSpecification[
          params.sectionKey
        ] as Array<{
          id: string;
          title: string;
          description: string;
          rationale?: string;
        }>;
        const origItem = origList.find((i) => i.id === params.itemId);
        if (!origItem) {
          throw new LensStorageError(
            `Design Specification item "${params.itemId}" was not found in section "${params.sectionKey}".`,
            false,
            'ITEM_NOT_FOUND',
          );
        }

        if (params.resetToOriginal) {
          nextEdits = targetRecord.itemEdits.filter(
            (e) =>
              !(e.sectionKey === params.sectionKey && e.itemId === params.itemId),
          );
        } else {
          const newEdit: DesignItemEdit = {
            itemId: params.itemId,
            sectionKey: params.sectionKey,
            originalTitle: origItem.title,
            originalDescription: origItem.description,
            ...(origItem.rationale
              ? { originalRationale: origItem.rationale }
              : {}),
            editedTitle: params.title.trim(),
            editedDescription: params.description.trim(),
            ...(params.rationale?.trim()
              ? { editedRationale: params.rationale.trim() }
              : {}),
            updatedAt: now,
            ...(params.actorAccountId
              ? { updatedByAccountId: params.actorAccountId }
              : {}),
          };
          nextEdits = [
            ...targetRecord.itemEdits.filter(
              (e) =>
                !(
                  e.sectionKey === params.sectionKey &&
                  e.itemId === params.itemId
                ),
            ),
            newEdit,
          ];
        }
      }

      // Preserve resolved open question flags across item edits
      const editedDoc = applyEditsToDesignSpecDocument(
        targetRecord.originalSpecification,
        nextEdits,
      );
      const prevQuestions = new Map(
        targetRecord.editedSpecification.openDesignQuestions.map((q) => [
          q.id,
          q,
        ]),
      );
      editedDoc.openDesignQuestions = editedDoc.openDesignQuestions.map((q) => {
        const prev = prevQuestions.get(q.id);
        return prev
          ? {
              ...q,
              resolved: prev.resolved,
              ...(prev.resolutionNote
                ? { resolutionNote: prev.resolutionNote }
                : {}),
              ...(prev.resolvedAt ? { resolvedAt: prev.resolvedAt } : {}),
              ...(prev.resolvedByAccountId
                ? { resolvedByAccountId: prev.resolvedByAccountId }
                : {}),
            }
          : q;
      });

      const updated: StoredDesignSpecification = {
        ...targetRecord,
        editedSpecification: editedDoc,
        itemEdits: nextEdits,
        review: nextReviewOnModification(
          targetRecord.review,
          now,
          params.actorAccountId,
        ),
        lastUpdatedAt: now,
      };

      return persistUpdatedRecord({ ...loaded, updated });
    },

    async decideRecommendation(params) {
      const loaded = await loadTargetSpec(params.pageId, params.specificationId);
      const { targetRecord } = loaded;
      const items = targetRecord.editedSpecification[
        params.sectionKey
      ] as unknown as Array<Record<string, unknown>>;
      const item = items.find((i) => i.id === params.itemId);
      if (!item) {
        throw new LensStorageError(
          `Design Specification item "${params.itemId}" was not found in "${params.sectionKey}".`,
          false,
          'ITEM_NOT_FOUND',
        );
      }
      if (!isEligibleDesignRecommendationItem(params.sectionKey, item)) {
        throw new LensStorageError(
          `Item "${params.itemId}" is not an AI-proposed design recommendation.`,
          false,
          'INVALID_INPUT',
        );
      }

      const now = new Date().toISOString();
      const trimmedNote = params.note?.trim();
      const filtered = targetRecord.recommendationDecisions.filter(
        (d) =>
          !(d.sectionKey === params.sectionKey && d.itemId === params.itemId),
      );
      const nextDecisions: DesignRecommendationDecision[] =
        params.status === 'pending'
          ? filtered
          : [
              ...filtered,
              {
                itemId: params.itemId,
                sectionKey: params.sectionKey,
                status: params.status,
                ...(trimmedNote ? { note: trimmedNote } : {}),
                decidedAt: now,
                ...(params.actorAccountId
                  ? { decidedByAccountId: params.actorAccountId }
                  : {}),
              },
            ];

      const updated: StoredDesignSpecification = {
        ...targetRecord,
        recommendationDecisions: nextDecisions,
        review: nextReviewOnModification(
          targetRecord.review,
          now,
          params.actorAccountId,
        ),
        lastUpdatedAt: now,
      };

      return persistUpdatedRecord({ ...loaded, updated });
    },

    async resolveOpenQuestion(params) {
      const loaded = await loadTargetSpec(params.pageId, params.specificationId);
      const { targetRecord } = loaded;
      const questions = targetRecord.editedSpecification.openDesignQuestions;
      const idx = questions.findIndex((q) => q.id === params.itemId);
      if (idx === -1) {
        throw new LensStorageError(
          `Open design question "${params.itemId}" was not found.`,
          false,
          'ITEM_NOT_FOUND',
        );
      }

      const now = new Date().toISOString();
      const trimmedNote = params.resolutionNote?.trim();
      const updatedQuestions = questions.map((q, i) => {
        if (i !== idx) return q;
        if (!params.resolved) {
          const {
            resolutionNote: _rn,
            resolvedAt: _ra,
            resolvedByAccountId: _rb,
            ...rest
          } = q;
          return {
            ...rest,
            resolved: false,
          };
        }
        return {
          ...q,
          resolved: true,
          ...(trimmedNote ? { resolutionNote: trimmedNote } : {}),
          resolvedAt: now,
          ...(params.actorAccountId
            ? { resolvedByAccountId: params.actorAccountId }
            : {}),
        };
      });

      const updated: StoredDesignSpecification = {
        ...targetRecord,
        editedSpecification: {
          ...targetRecord.editedSpecification,
          openDesignQuestions: updatedQuestions,
        },
        review: nextReviewOnModification(
          targetRecord.review,
          now,
          params.actorAccountId,
        ),
        lastUpdatedAt: now,
      };

      return persistUpdatedRecord({ ...loaded, updated });
    },

    async upsertClarification(params) {
      const loaded = await loadTargetSpec(params.pageId, params.specificationId);
      const { targetRecord } = loaded;
      const now = new Date().toISOString();

      const nextClarifications = buildUpdatedClarificationsList({
        existing: targetRecord.clarifications,
        clarificationId: params.clarificationId,
        title: params.title,
        question: params.question,
        answer: params.answer,
        approvalStatus: params.approvalStatus,
        relatedRequirementIds: params.relatedRequirementIds,
        relatedFindingIds: params.relatedFindingIds,
        actorAccountId: params.actorAccountId,
        now,
      });

      const updated: StoredDesignSpecification = {
        ...targetRecord,
        clarifications: nextClarifications,
        review: nextReviewOnModification(
          targetRecord.review,
          now,
          params.actorAccountId,
        ),
        lastUpdatedAt: now,
      };

      return persistUpdatedRecord({ ...loaded, updated });
    },

    async updateReviewStatus(params) {
      const loaded = await loadTargetSpec(params.pageId, params.specificationId);
      const { targetRecord } = loaded;
      const now = new Date().toISOString();

      const updated: StoredDesignSpecification = {
        ...targetRecord,
        review: buildUpdatedReviewMetadata({
          status: params.status,
          reviewNotes: params.reviewNotes,
          actorAccountId: params.actorAccountId,
          now,
        }),
        lastUpdatedAt: now,
      };

      return persistUpdatedRecord({ ...loaded, updated });
    },

    async getJobByPageId(pageId: string): Promise<DesignSpecJobRecord | null> {
      try {
        const raw = await kvsClient.get<unknown>(
          buildLensKey(JOB_KEY_PREFIX, pageId),
        );
        return isValidLensJobRecord(raw) ? raw : null;
      } catch (error) {
        console.error('[DesignSpecificationRepository] Failed to read job', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new LensStorageError(
          'Unable to read Design Specification job status from Forge storage.',
          true,
        );
      }
    },

    async saveJob(job: DesignSpecJobRecord): Promise<void> {
      try {
        await kvsClient.set(buildLensKey(JOB_KEY_PREFIX, job.pageId), job);
      } catch (error) {
        console.error('[DesignSpecificationRepository] Failed to save job', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new LensStorageError(
          'Unable to persist Design Specification job status to Forge storage.',
          true,
        );
      }
    },

    async getJobInput(jobRunId: string): Promise<DesignSpecJobInput | null> {
      try {
        const raw = await kvsClient.get<unknown>(
          buildLensKey(JOB_INPUT_KEY_PREFIX, jobRunId),
        );
        if (!isRecord(raw) || !isRecord(raw.page)) {
          return null;
        }
        return raw as unknown as DesignSpecJobInput;
      } catch {
        return null;
      }
    },

    async saveJobInput(
      jobRunId: string,
      input: DesignSpecJobInput,
    ): Promise<void> {
      const key = buildLensKey(JOB_INPUT_KEY_PREFIX, jobRunId);
      assertLensKvsSizeWithinLimit(input, 'Design specification job input');
      try {
        await kvsClient.set(key, input);
      } catch (error) {
        console.error(
          '[DesignSpecificationRepository] Failed to save job input',
          { errorName: error instanceof Error ? error.name : 'UnknownError' },
        );
        throw new LensStorageError(
          'Unable to queue Design Specification job input snapshot in Forge storage.',
          true,
        );
      }
    },

    async deleteJobInput(jobRunId: string): Promise<void> {
      try {
        await kvsClient.delete(buildLensKey(JOB_INPUT_KEY_PREFIX, jobRunId));
      } catch {
        // Best-effort cleanup
      }
    },
  };
}

export const designSpecificationRepository =
  createDesignSpecificationRepository();
