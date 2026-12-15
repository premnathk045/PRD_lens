import kvs from '@forge/kvs';
import { createPrdMetadataRepository } from './PrdMetadataRepository';
import {
  applyEditsToSpecificationDocument,
  validateStoredEngineeringSpecification,
} from '../ai/schemas/engineeringSpecificationSchema';
import type {
  ClarificationApprovalStatus,
  ConfluencePageData,
  EngineeringAcceptanceCriterionItem,
  EngineeringClarification,
  EngineeringDataRequirementItem,
  EngineeringItemEdit,
  EngineeringRecommendationDecision,
  EngineeringReviewStatus,
  EngineeringSpecError,
  EngineeringSpecErrorCode,
  EngineeringSpecHistoryEntry,
  EngineeringSpecificationDocument,
  EngineeringSpecJobRecord,
  EngineeringSpecSectionKey,
  EngineeringSystemComponentItem,
  EngineeringApiRequirementItem,
  RecommendationDecisionStatus,
  StoredEngineeringSpecification,
} from '../types/index';
import type { KvsClient } from './analysisRepository';

const LATEST_KEY_PREFIX = 'prd:eng-spec:latest:';
const VERSION_KEY_PREFIX = 'prd:eng-spec:version:';
const ORIG_KEY_PREFIX = 'prd:eng-spec:orig:';
const HISTORY_KEY_PREFIX = 'prd:eng-spec:history:';
const JOB_KEY_PREFIX = 'prd:eng-spec:job:';
const JOB_INPUT_KEY_PREFIX = 'prd:eng-spec:job-input:';
const MAX_KVS_VALUE_BYTES = 120 * 1024; // Safety margin below Forge KVS 128 KiB limit
const MAX_HISTORY_ENTRIES = 10;

const defaultKvsClient: KvsClient = {
  get: <T>(key: string) => kvs.get<T>(key),
  set: <T>(key: string, value: T) => kvs.set<T>(key, value),
  delete: (key: string) => kvs.delete(key),
};

export interface EngineeringSpecJobInput {
  page: ConfluencePageData;
  expectedExtractionId: string;
  expectedIntelligenceAnalysisId: string;
  expectedPageVersion: number;
  acknowledgeUnresolvedRisks: boolean;
}

interface OffloadedSpecEnvelope {
  __offloadedOriginal: true;
  originalKey: string;
  recordWithoutOriginal: Omit<
    StoredEngineeringSpecification,
    'originalSpecification'
  >;
}

export class EngineeringSpecStorageError extends Error {
  readonly code: EngineeringSpecErrorCode;
  readonly retryable: boolean;

  constructor(
    message: string,
    retryable = true,
    code: EngineeringSpecErrorCode = 'STORAGE_ERROR',
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'EngineeringSpecStorageError';
    this.code = code;
    this.retryable = retryable;
  }

  toEngineeringSpecError(): EngineeringSpecError {
    return {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
    };
  }
}

export interface EngineeringSpecificationRepository {
  getLatestByPageId(
    pageId: string,
    options?: { includeOriginal?: boolean },
  ): Promise<StoredEngineeringSpecification | null>;
  getVersion(
    pageId: string,
    specificationId: string,
    options?: { includeOriginal?: boolean },
  ): Promise<StoredEngineeringSpecification | null>;
  getOriginalSpecification?(
    pageId: string,
    specificationId: string,
  ): Promise<EngineeringSpecificationDocument | null>;
  getHistoryByPageId(pageId: string): Promise<EngineeringSpecHistoryEntry[]>;
  save(
    spec: StoredEngineeringSpecification,
  ): Promise<EngineeringSpecHistoryEntry[]>;
  editItem(params: {
    pageId: string;
    specificationId: string;
    sectionKey: EngineeringSpecSectionKey | 'executiveSummary';
    itemId: string;
    title: string;
    description: string;
    rationale?: string;
    resetToOriginal?: boolean;
    actorAccountId?: string;
  }): Promise<{
    specification: StoredEngineeringSpecification;
    history: EngineeringSpecHistoryEntry[];
  }>;
  decideRecommendation(params: {
    pageId: string;
    specificationId: string;
    sectionKey: EngineeringSpecSectionKey;
    itemId: string;
    status: RecommendationDecisionStatus;
    note?: string;
    actorAccountId?: string;
  }): Promise<{
    specification: StoredEngineeringSpecification;
    history: EngineeringSpecHistoryEntry[];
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
    specification: StoredEngineeringSpecification;
    history: EngineeringSpecHistoryEntry[];
  }>;
  updateReviewStatus(params: {
    pageId: string;
    specificationId: string;
    status: EngineeringReviewStatus;
    reviewNotes?: string;
    actorAccountId?: string;
  }): Promise<{
    specification: StoredEngineeringSpecification;
    history: EngineeringSpecHistoryEntry[];
  }>;
  getJobByPageId(pageId: string): Promise<EngineeringSpecJobRecord | null>;
  saveJob(job: EngineeringSpecJobRecord): Promise<void>;
  getJobInput(jobRunId: string): Promise<EngineeringSpecJobInput | null>;
  saveJobInput(jobRunId: string, input: EngineeringSpecJobInput): Promise<void>;
  deleteJobInput(jobRunId: string): Promise<void>;
}

function sanitizeKeySegment(segment: string): string {
  const sanitized = segment.trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!sanitized) {
    throw new EngineeringSpecStorageError(
      'Cannot build storage key for empty identifier.',
      false,
    );
  }
  return sanitized;
}

function buildKey(prefix: string, ...segments: string[]): string {
  const key = `${prefix}${segments.map(sanitizeKeySegment).join(':')}`;
  if (key.length > 500) {
    throw new EngineeringSpecStorageError(
      'Identifier exceeds Forge KVS key length limit.',
      false,
    );
  }
  return key;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOffloadedEnvelope(value: unknown): value is OffloadedSpecEnvelope {
  return (
    isRecord(value) &&
    value.__offloadedOriginal === true &&
    typeof value.originalKey === 'string' &&
    isRecord(value.recordWithoutOriginal)
  );
}

function isValidJobRecord(value: unknown): value is EngineeringSpecJobRecord {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.jobRunId === 'string' &&
    typeof value.pageId === 'string' &&
    typeof value.pageVersion === 'number' &&
    typeof value.extractionId === 'string' &&
    typeof value.intelligenceAnalysisId === 'string' &&
    (value.status === 'pending' ||
      value.status === 'running' ||
      value.status === 'completed' ||
      value.status === 'failed') &&
    typeof value.startedAt === 'string' &&
    typeof value.updatedAt === 'string'
  );
}

function isValidHistoryEntry(
  value: unknown,
): value is EngineeringSpecHistoryEntry {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.specificationId === 'string' &&
    typeof value.pageId === 'string' &&
    typeof value.pageVersion === 'number' &&
    typeof value.extractionId === 'string' &&
    typeof value.intelligenceAnalysisId === 'string' &&
    typeof value.generatedAt === 'string' &&
    typeof value.lastUpdatedAt === 'string'
  );
}

function getByteLength(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), 'utf8');
}

function assertKvsSizeWithinLimit(value: unknown, label: string): void {
  const byteLength = getByteLength(value);
  if (byteLength > MAX_KVS_VALUE_BYTES) {
    throw new EngineeringSpecStorageError(
      `${label} size (${byteLength} bytes) exceeds Forge KVS record limit (${MAX_KVS_VALUE_BYTES} bytes).`,
      false,
    );
  }
}

export function buildEngineeringSpecHistoryEntry(
  spec: StoredEngineeringSpecification,
): EngineeringSpecHistoryEntry {
  let acceptedCount = 0;
  let rejectedCount = 0;
  for (const decision of spec.recommendationDecisions) {
    if (decision.status === 'accepted') {
      acceptedCount += 1;
    } else if (decision.status === 'rejected') {
      rejectedCount += 1;
    }
  }

  return {
    specificationId: spec.specificationId,
    pageId: spec.pageId,
    pageVersion: spec.pageVersion,
    extractionId: spec.extractionId,
    intelligenceAnalysisId: spec.intelligenceAnalysisId,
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
    openQuestionsCount: spec.editedSpecification.openQuestions.length,
  };
}

function isEligibleRecommendationItem(
  sectionKey: EngineeringSpecSectionKey,
  item: Record<string, unknown>,
): boolean {
  if (item.evidenceClassification === 'recommended_approach') {
    return true;
  }
  if (
    sectionKey === 'engineeringAcceptanceCriteria' &&
    (item as unknown as EngineeringAcceptanceCriterionItem).approvalStatus ===
      'candidate_requires_approval'
  ) {
    return true;
  }
  if (
    sectionKey === 'systemComponents' &&
    (item as unknown as EngineeringSystemComponentItem).componentStatus ===
      'proposed'
  ) {
    return true;
  }
  if (
    sectionKey === 'apiRequirements' &&
    (item as unknown as EngineeringApiRequirementItem).contractStatus ===
      'requires_api_design'
  ) {
    return true;
  }
  if (
    sectionKey === 'dataRequirements' &&
    (item as unknown as EngineeringDataRequirementItem).modellingStatus ===
      'proposed_modelling'
  ) {
    return true;
  }
  return false;
}

export function createEngineeringSpecificationRepository(
  kvsClient: KvsClient = defaultKvsClient,
): EngineeringSpecificationRepository {
  const metaRepo = createPrdMetadataRepository(kvsClient);
  async function readStoredRecord(
    key: string,
    includeOriginal = true,
  ): Promise<StoredEngineeringSpecification | null> {
    let raw: unknown;
    try {
      raw = await kvsClient.get<unknown>(key);
    } catch (error) {
      console.error(
        '[EngineeringSpecificationRepository] Failed to read from Forge KVS',
        {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        },
      );
      throw new EngineeringSpecStorageError(
        'Unable to read saved engineering specification from Forge storage.',
        true,
      );
    }

    if (raw === undefined || raw === null) {
      return null;
    }

    let hydrated: unknown = raw;
    let offloadedWithoutOriginal = false;
    if (isOffloadedEnvelope(raw)) {
      if (includeOriginal) {
        let originalSpec: unknown;
        try {
          originalSpec = await kvsClient.get<EngineeringSpecificationDocument>(
            raw.originalKey,
          );
        } catch (error) {
          console.error(
            '[EngineeringSpecificationRepository] Failed to read companion original specification from Forge KVS',
            {
              errorName: error instanceof Error ? error.name : 'UnknownError',
            },
          );
          throw new EngineeringSpecStorageError(
            'Unable to read original engineering specification baseline from Forge storage.',
            true,
          );
        }
        if (!originalSpec) {
          return null;
        }
        hydrated = {
          ...raw.recordWithoutOriginal,
          originalSpecification: originalSpec,
        };
      } else {
        hydrated = {
          ...raw.recordWithoutOriginal,
          originalSpecification: raw.recordWithoutOriginal.editedSpecification,
        };
        offloadedWithoutOriginal = true;
      }
    }

    const validation = validateStoredEngineeringSpecification(hydrated);
    if ('issues' in validation) {
      console.warn(
        '[EngineeringSpecificationRepository] Ignoring incompatible stored engineering specification record',
        { key },
      );
      return null;
    }

    if (offloadedWithoutOriginal) {
      return {
        ...validation.data,
        originalSpecification:
          undefined as unknown as EngineeringSpecificationDocument,
        originalSpecificationOffloaded: true,
      };
    }

    return validation.data;
  }

  async function writeRecordToKeys(
    spec: StoredEngineeringSpecification,
    keys: {
      versionKey: string;
      latestKey?: string;
      historyKey: string;
      nextHistory: EngineeringSpecHistoryEntry[];
      origKey: string;
    },
  ): Promise<void> {
    assertKvsSizeWithinLimit(keys.nextHistory, 'Engineering specification history');

    const {
      originalSpecificationOffloaded: isOffloaded,
      originalSpecification: origSpec,
      ...cleanSpec
    } = spec;

    let valueToPersist: StoredEngineeringSpecification | OffloadedSpecEnvelope =
      cleanSpec as StoredEngineeringSpecification;
    let needsOffloadedOrig = false;

    if (isOffloaded || !origSpec) {
      const envelope: OffloadedSpecEnvelope = {
        __offloadedOriginal: true,
        originalKey: keys.origKey,
        recordWithoutOriginal: cleanSpec,
      };
      assertKvsSizeWithinLimit(
        envelope,
        'Edited engineering specification record',
      );
      valueToPersist = envelope;
    } else {
      const fullSpec = { ...cleanSpec, originalSpecification: origSpec };
      const fullSize = getByteLength(fullSpec);
      valueToPersist = fullSpec;

      if (fullSize > MAX_KVS_VALUE_BYTES) {
        assertKvsSizeWithinLimit(origSpec, 'Original engineering specification');
        const envelope: OffloadedSpecEnvelope = {
          __offloadedOriginal: true,
          originalKey: keys.origKey,
          recordWithoutOriginal: cleanSpec,
        };
        assertKvsSizeWithinLimit(
          envelope,
          'Edited engineering specification record',
        );
        valueToPersist = envelope;
        needsOffloadedOrig = true;
      }
    }

    try {
      if (needsOffloadedOrig && origSpec) {
        await kvsClient.set(keys.origKey, origSpec);
      }
      await kvsClient.set(keys.versionKey, valueToPersist);
      await kvsClient.set(keys.historyKey, keys.nextHistory);
      if (keys.latestKey) {
        await kvsClient.set(keys.latestKey, valueToPersist);
      }
    } catch (error) {
      console.error(
        '[EngineeringSpecificationRepository] Failed to write to Forge KVS',
        {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        },
      );
      throw new EngineeringSpecStorageError(
        'Engineering specification update failed while writing to Forge storage. Any previously saved specification remains preserved.',
        true,
      );
    }

    if (keys.latestKey) {
      await metaRepo.upsertPatch(spec.pageId, {
        engineeringReviewStatus: spec.review.status,
        engineeringUpdatedAt: spec.lastUpdatedAt,
      });
    }
  }

  async function readHistory(
    pageId: string,
  ): Promise<EngineeringSpecHistoryEntry[]> {
    const key = buildKey(HISTORY_KEY_PREFIX, pageId);
    try {
      const raw = await kvsClient.get<unknown>(key);
      if (!Array.isArray(raw)) {
        return [];
      }
      return raw.filter(isValidHistoryEntry);
    } catch (error) {
      console.error(
        '[EngineeringSpecificationRepository] Failed to read history from Forge KVS',
        {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        },
      );
      throw new EngineeringSpecStorageError(
        'Unable to read engineering specification history from Forge storage.',
        true,
      );
    }
  }

  async function loadTargetSpec(
    pageId: string,
    specificationId: string,
    includeOriginal = false,
  ) {
    const latestKey = buildKey(LATEST_KEY_PREFIX, pageId);
    const versionKey = buildKey(VERSION_KEY_PREFIX, pageId, specificationId);
    const historyKey = buildKey(HISTORY_KEY_PREFIX, pageId);
    const origKey = buildKey(ORIG_KEY_PREFIX, pageId, specificationId);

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
      throw new EngineeringSpecStorageError(
        `Saved engineering specification "${specificationId}" was not found.`,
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
      origKey,
      existingHistory,
    };
  }

  function nextReviewOnModification(
    current: StoredEngineeringSpecification['review'],
    now: string,
    actorAccountId?: string,
  ): StoredEngineeringSpecification['review'] {
    return {
      status: current.status === 'approved' || current.status === 'draft'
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

  return {
    async getLatestByPageId(
      pageId: string,
      options?: { includeOriginal?: boolean },
    ): Promise<StoredEngineeringSpecification | null> {
      const key = buildKey(LATEST_KEY_PREFIX, pageId);
      return readStoredRecord(key, options?.includeOriginal ?? true);
    },

    async getVersion(
      pageId: string,
      specificationId: string,
      options?: { includeOriginal?: boolean },
    ): Promise<StoredEngineeringSpecification | null> {
      const includeOriginal = options?.includeOriginal ?? true;
      const versionKey = buildKey(VERSION_KEY_PREFIX, pageId, specificationId);
      const versioned = await readStoredRecord(versionKey, includeOriginal);
      if (versioned) {
        return versioned;
      }

      const latest = await readStoredRecord(
        buildKey(LATEST_KEY_PREFIX, pageId),
        includeOriginal,
      );
      if (latest && latest.specificationId === specificationId) {
        return latest;
      }
      return null;
    },

    async getOriginalSpecification(
      pageId: string,
      specificationId: string,
    ): Promise<EngineeringSpecificationDocument | null> {
      const { readOffloadedOriginal, isRecord } = await import(
        './lensStorageUtils'
      );
      const extractInline = (raw: unknown) =>
        isRecord(raw) && isRecord(raw.originalSpecification)
          ? (raw.originalSpecification as unknown as EngineeringSpecificationDocument)
          : null;
      const validateOrig = (raw: unknown) => {
        if (!isRecord(raw)) return { ok: false as const };
        return {
          ok: true as const,
          data: raw as unknown as EngineeringSpecificationDocument,
        };
      };
      const fromVersion = await readOffloadedOriginal({
        kvsClient,
        key: buildKey(VERSION_KEY_PREFIX, pageId, specificationId),
        origKeyPrefix: ORIG_KEY_PREFIX,
        pageId,
        specificationId,
        extractInline,
        validateOriginal: validateOrig,
        label: 'EngineeringSpecificationRepository',
      });
      if (fromVersion) return fromVersion;
      const latest = await readStoredRecord(
        buildKey(LATEST_KEY_PREFIX, pageId),
        true,
      );
      return latest && latest.specificationId === specificationId
        ? latest.originalSpecification
        : null;
    },

    async getHistoryByPageId(
      pageId: string,
    ): Promise<EngineeringSpecHistoryEntry[]> {
      return readHistory(pageId);
    },

    async save(
      spec: StoredEngineeringSpecification,
    ): Promise<EngineeringSpecHistoryEntry[]> {
      const validation = validateStoredEngineeringSpecification(spec);
      if ('issues' in validation) {
        throw new EngineeringSpecStorageError(
          `Refusing to persist invalid engineering specification: ${validation.issues.slice(0, 3).join('; ')}`,
          false,
        );
      }

      const pageId = spec.pageId;
      const latestKey = buildKey(LATEST_KEY_PREFIX, pageId);
      const versionKey = buildKey(
        VERSION_KEY_PREFIX,
        pageId,
        spec.specificationId,
      );
      const origKey = buildKey(ORIG_KEY_PREFIX, pageId, spec.specificationId);
      const historyKey = buildKey(HISTORY_KEY_PREFIX, pageId);

      const existingHistory = await readHistory(pageId);
      const newEntry = buildEngineeringSpecHistoryEntry(spec);
      const deduplicatedHistory = [
        newEntry,
        ...existingHistory.filter(
          (entry) => entry.specificationId !== spec.specificationId,
        ),
      ];
      const nextHistory = deduplicatedHistory.slice(0, MAX_HISTORY_ENTRIES);
      const evicted = deduplicatedHistory.slice(MAX_HISTORY_ENTRIES);

      await writeRecordToKeys(spec, {
        versionKey,
        latestKey,
        historyKey,
        nextHistory,
        origKey,
      });

      for (const oldEntry of evicted) {
        try {
          await Promise.all([
            kvsClient.delete(
              buildKey(VERSION_KEY_PREFIX, pageId, oldEntry.specificationId),
            ),
            kvsClient.delete(
              buildKey(ORIG_KEY_PREFIX, pageId, oldEntry.specificationId),
            ),
          ]);
        } catch {
          // Best-effort cleanup of evicted historical snapshots.
        }
      }

      return nextHistory;
    },

    async editItem({
      pageId,
      specificationId,
      sectionKey,
      itemId,
      title,
      description,
      rationale,
      resetToOriginal = false,
      actorAccountId,
    }) {
      const {
        targetRecord,
        latestRecord,
        latestKey,
        versionKey,
        historyKey,
        origKey,
        existingHistory,
      } = await loadTargetSpec(pageId, specificationId, resetToOriginal);

      let originalTitle: string;
      let originalDescription: string;
      let originalRationale: string | undefined;

      if (sectionKey === 'executiveSummary') {
        if (itemId !== 'EXECUTIVE_SUMMARY') {
          throw new EngineeringSpecStorageError(
            `Executive summary edit must target itemId "EXECUTIVE_SUMMARY", got "${itemId}".`,
            false,
            'ITEM_NOT_FOUND',
          );
        }
        originalTitle = 'Executive Summary';
        originalDescription =
          targetRecord.originalSpecification.executiveSummary;
      } else {
        const origSection = targetRecord.originalSpecification[
          sectionKey
        ] as Array<{
          id: string;
          title: string;
          description: string;
          rationale?: string;
        }>;
        const origItem = origSection.find((item) => item.id === itemId);
        if (!origItem) {
          throw new EngineeringSpecStorageError(
            `Engineering specification item "${itemId}" was not found in section "${sectionKey}".`,
            false,
            'ITEM_NOT_FOUND',
          );
        }
        originalTitle = origItem.title;
        originalDescription = origItem.description;
        originalRationale = origItem.rationale;
      }

      const now = new Date().toISOString();
      const filteredEdits = targetRecord.itemEdits.filter(
        (edit) => !(edit.itemId === itemId && edit.sectionKey === sectionKey),
      );

      let nextEdits: EngineeringItemEdit[];
      if (resetToOriginal) {
        nextEdits = filteredEdits;
      } else {
        const cleanedRationale = rationale?.trim();
        const editEntry: EngineeringItemEdit = {
          itemId,
          sectionKey,
          originalTitle,
          originalDescription,
          ...(originalRationale ? { originalRationale } : {}),
          editedTitle: title.trim(),
          editedDescription: description.trim(),
          ...(cleanedRationale ? { editedRationale: cleanedRationale } : {}),
          updatedAt: now,
          ...(actorAccountId ? { updatedByAccountId: actorAccountId } : {}),
        };
        nextEdits = [...filteredEdits, editEntry];
      }

      const nextEditedSpec = applyEditsToSpecificationDocument(
        targetRecord.originalSpecification,
        nextEdits,
      );

      const updatedRecord: StoredEngineeringSpecification = {
        ...targetRecord,
        editedSpecification: nextEditedSpec,
        itemEdits: nextEdits,
        lastUpdatedAt: now,
        review: nextReviewOnModification(
          targetRecord.review,
          now,
          actorAccountId,
        ),
      };

      const validation = validateStoredEngineeringSpecification(
        updatedRecord.originalSpecificationOffloaded
          ? {
              ...updatedRecord,
              originalSpecification: updatedRecord.editedSpecification,
            }
          : updatedRecord,
      );
      if ('issues' in validation) {
        throw new EngineeringSpecStorageError(
          `Edited engineering specification failed validation: ${validation.issues.slice(0, 3).join('; ')}`,
          false,
          'INVALID_INPUT',
        );
      }

      const updatedEntry = buildEngineeringSpecHistoryEntry(updatedRecord);
      const nextHistory = existingHistory.some(
        (entry) => entry.specificationId === specificationId,
      )
        ? existingHistory.map((entry) =>
            entry.specificationId === specificationId ? updatedEntry : entry,
          )
        : [updatedEntry, ...existingHistory].slice(0, MAX_HISTORY_ENTRIES);

      await writeRecordToKeys(updatedRecord, {
        versionKey,
        latestKey:
          !latestRecord || latestRecord.specificationId === specificationId
            ? latestKey
            : undefined,
        historyKey,
        nextHistory,
        origKey,
      });

      return {
        specification: updatedRecord,
        history: nextHistory,
      };
    },

    async decideRecommendation({
      pageId,
      specificationId,
      sectionKey,
      itemId,
      status,
      note,
      actorAccountId,
    }) {
      const {
        targetRecord,
        latestRecord,
        latestKey,
        versionKey,
        historyKey,
        origKey,
        existingHistory,
      } = await loadTargetSpec(pageId, specificationId, false);

      const sectionItems = targetRecord.editedSpecification[
        sectionKey
      ] as unknown as Array<Record<string, unknown>>;
      const targetItem = sectionItems.find((item) => item.id === itemId);

      if (!targetItem) {
        throw new EngineeringSpecStorageError(
          `Item "${itemId}" was not found in section "${sectionKey}".`,
          false,
          'ITEM_NOT_FOUND',
        );
      }

      if (!isEligibleRecommendationItem(sectionKey, targetItem)) {
        throw new EngineeringSpecStorageError(
          `Item "${itemId}" is not an AI recommendation or candidate proposal and cannot be marked accepted or rejected.`,
          false,
          'INVALID_INPUT',
        );
      }

      const now = new Date().toISOString();
      const trimmedNote = note?.trim();
      const otherDecisions = targetRecord.recommendationDecisions.filter(
        (d) => !(d.itemId === itemId && d.sectionKey === sectionKey),
      );

      const decisionRecord: EngineeringRecommendationDecision = {
        itemId,
        sectionKey,
        status,
        ...(trimmedNote ? { note: trimmedNote } : {}),
        decidedAt: now,
        ...(actorAccountId ? { decidedByAccountId: actorAccountId } : {}),
      };

      const nextDecisions =
        status === 'pending' && !trimmedNote
          ? otherDecisions
          : [...otherDecisions, decisionRecord];

      const updatedRecord: StoredEngineeringSpecification = {
        ...targetRecord,
        recommendationDecisions: nextDecisions,
        lastUpdatedAt: now,
        review: nextReviewOnModification(
          targetRecord.review,
          now,
          actorAccountId,
        ),
      };

      const updatedEntry = buildEngineeringSpecHistoryEntry(updatedRecord);
      const nextHistory = existingHistory.some(
        (entry) => entry.specificationId === specificationId,
      )
        ? existingHistory.map((entry) =>
            entry.specificationId === specificationId ? updatedEntry : entry,
          )
        : [updatedEntry, ...existingHistory].slice(0, MAX_HISTORY_ENTRIES);

      await writeRecordToKeys(updatedRecord, {
        versionKey,
        latestKey:
          !latestRecord || latestRecord.specificationId === specificationId
            ? latestKey
            : undefined,
        historyKey,
        nextHistory,
        origKey,
      });

      return {
        specification: updatedRecord,
        history: nextHistory,
      };
    },

    async upsertClarification({
      pageId,
      specificationId,
      clarificationId,
      title,
      question,
      answer,
      approvalStatus,
      relatedRequirementIds,
      relatedFindingIds,
      actorAccountId,
    }) {
      const {
        targetRecord,
        latestRecord,
        latestKey,
        versionKey,
        historyKey,
        origKey,
        existingHistory,
      } = await loadTargetSpec(pageId, specificationId, false);

      const knownReqIds = new Set(
        targetRecord.editedSpecification.requirementTraceability.map(
          (entry) => entry.originalRequirementId,
        ),
      );
      const invalidReqIds = relatedRequirementIds
        .map((id) => id.trim())
        .filter((id) => id.length > 0 && !knownReqIds.has(id));
      if (invalidReqIds.length > 0) {
        throw new EngineeringSpecStorageError(
          `Unknown requirement ID(s) in clarification: ${invalidReqIds.join(', ')}`,
          false,
          'INVALID_INPUT',
        );
      }

      const now = new Date().toISOString();
      const cleanedReqIds = Array.from(
        new Set(relatedRequirementIds.map((id) => id.trim()).filter(Boolean)),
      );
      const cleanedFindingIds = Array.from(
        new Set(relatedFindingIds.map((id) => id.trim()).filter(Boolean)),
      );

      let nextClarifications: EngineeringClarification[];
      if (clarificationId) {
        const existingIndex = targetRecord.clarifications.findIndex(
          (c) => c.id === clarificationId,
        );
        if (existingIndex === -1) {
          throw new EngineeringSpecStorageError(
            `Engineering clarification "${clarificationId}" was not found.`,
            false,
            'ITEM_NOT_FOUND',
          );
        }
        const existing = targetRecord.clarifications[existingIndex];
        const updatedClr: EngineeringClarification = {
          ...existing,
          title: title.trim(),
          question: question.trim(),
          answer: answer.trim(),
          approvalStatus,
          relatedRequirementIds: cleanedReqIds,
          relatedFindingIds: cleanedFindingIds,
          updatedAt: now,
          ...(approvalStatus === 'approved'
            ? {
                approvedAt: existing.approvedAt ?? now,
                ...(actorAccountId
                  ? { approvedByAccountId: actorAccountId }
                  : existing.approvedByAccountId
                    ? { approvedByAccountId: existing.approvedByAccountId }
                    : {}),
              }
            : {}),
        };
        if (approvalStatus !== 'approved') {
          delete updatedClr.approvedAt;
          delete updatedClr.approvedByAccountId;
        }
        nextClarifications = [...targetRecord.clarifications];
        nextClarifications[existingIndex] = updatedClr;
      } else {
        const maxSequence = targetRecord.clarifications.reduce((max, clr) => {
          const match = /^ENG-CLR-(\d+)$/.exec(clr.id);
          return match ? Math.max(max, Number(match[1])) : max;
        }, 0);
        const newId = `ENG-CLR-${String(maxSequence + 1).padStart(3, '0')}`;
        const newClr: EngineeringClarification = {
          id: newId,
          title: title.trim(),
          question: question.trim(),
          answer: answer.trim(),
          approvalStatus,
          relatedRequirementIds: cleanedReqIds,
          relatedFindingIds: cleanedFindingIds,
          createdAt: now,
          updatedAt: now,
          ...(actorAccountId ? { authorAccountId: actorAccountId } : {}),
          ...(approvalStatus === 'approved'
            ? {
                approvedAt: now,
                ...(actorAccountId
                  ? { approvedByAccountId: actorAccountId }
                  : {}),
              }
            : {}),
        };
        nextClarifications = [...targetRecord.clarifications, newClr];
      }

      const updatedRecord: StoredEngineeringSpecification = {
        ...targetRecord,
        clarifications: nextClarifications,
        lastUpdatedAt: now,
        review: nextReviewOnModification(
          targetRecord.review,
          now,
          actorAccountId,
        ),
      };

      const updatedEntry = buildEngineeringSpecHistoryEntry(updatedRecord);
      const nextHistory = existingHistory.some(
        (entry) => entry.specificationId === specificationId,
      )
        ? existingHistory.map((entry) =>
            entry.specificationId === specificationId ? updatedEntry : entry,
          )
        : [updatedEntry, ...existingHistory].slice(0, MAX_HISTORY_ENTRIES);

      await writeRecordToKeys(updatedRecord, {
        versionKey,
        latestKey:
          !latestRecord || latestRecord.specificationId === specificationId
            ? latestKey
            : undefined,
        historyKey,
        nextHistory,
        origKey,
      });

      return {
        specification: updatedRecord,
        history: nextHistory,
      };
    },

    async updateReviewStatus({
      pageId,
      specificationId,
      status,
      reviewNotes,
      actorAccountId,
    }) {
      const {
        targetRecord,
        latestRecord,
        latestKey,
        versionKey,
        historyKey,
        origKey,
        existingHistory,
      } = await loadTargetSpec(pageId, specificationId, false);

      const now = new Date().toISOString();
      const trimmedNotes = reviewNotes?.trim();

      const nextReview: StoredEngineeringSpecification['review'] = {
        status,
        lastModifiedAt: now,
        ...(actorAccountId ? { lastModifiedByAccountId: actorAccountId } : {}),
        ...(trimmedNotes
          ? { reviewNotes: trimmedNotes }
          : reviewNotes === undefined && targetRecord.review.reviewNotes
            ? { reviewNotes: targetRecord.review.reviewNotes }
            : {}),
        ...(status === 'approved'
          ? {
              approvedAt: now,
              ...(actorAccountId ? { approvedByAccountId: actorAccountId } : {}),
            }
          : {}),
      };

      const updatedRecord: StoredEngineeringSpecification = {
        ...targetRecord,
        review: nextReview,
        lastUpdatedAt: now,
      };

      const updatedEntry = buildEngineeringSpecHistoryEntry(updatedRecord);
      const nextHistory = existingHistory.some(
        (entry) => entry.specificationId === specificationId,
      )
        ? existingHistory.map((entry) =>
            entry.specificationId === specificationId ? updatedEntry : entry,
          )
        : [updatedEntry, ...existingHistory].slice(0, MAX_HISTORY_ENTRIES);

      await writeRecordToKeys(updatedRecord, {
        versionKey,
        latestKey:
          !latestRecord || latestRecord.specificationId === specificationId
            ? latestKey
            : undefined,
        historyKey,
        nextHistory,
        origKey,
      });

      return {
        specification: updatedRecord,
        history: nextHistory,
      };
    },

    async getJobByPageId(
      pageId: string,
    ): Promise<EngineeringSpecJobRecord | null> {
      const key = buildKey(JOB_KEY_PREFIX, pageId);
      try {
        const raw = await kvsClient.get<unknown>(key);
        if (raw === undefined || raw === null) {
          return null;
        }
        return isValidJobRecord(raw) ? raw : null;
      } catch (error) {
        console.error(
          '[EngineeringSpecificationRepository] Failed to read job from Forge KVS',
          {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
        );
        throw new EngineeringSpecStorageError(
          'Unable to read engineering specification generation job status from Forge storage.',
          true,
        );
      }
    },

    async saveJob(job: EngineeringSpecJobRecord): Promise<void> {
      const key = buildKey(JOB_KEY_PREFIX, job.pageId);
      assertKvsSizeWithinLimit(job, 'Engineering specification job status');
      try {
        await kvsClient.set(key, job);
      } catch (error) {
        console.error(
          '[EngineeringSpecificationRepository] Failed to save job to Forge KVS',
          {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
        );
        throw new EngineeringSpecStorageError(
          'Unable to persist engineering specification job status in Forge storage.',
          true,
        );
      }
    },

    async getJobInput(jobRunId: string): Promise<EngineeringSpecJobInput | null> {
      const key = buildKey(JOB_INPUT_KEY_PREFIX, jobRunId);
      try {
        const raw = await kvsClient.get<EngineeringSpecJobInput>(key);
        return raw ?? null;
      } catch (error) {
        console.error(
          '[EngineeringSpecificationRepository] Failed to read job input from KVS',
          {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
        );
        throw new EngineeringSpecStorageError(
          'Unable to read queued engineering specification input from Forge storage.',
          true,
        );
      }
    },

    async saveJobInput(
      jobRunId: string,
      input: EngineeringSpecJobInput,
    ): Promise<void> {
      const key = buildKey(JOB_INPUT_KEY_PREFIX, jobRunId);
      const compactInput: EngineeringSpecJobInput = {
        ...input,
        page: {
          ...input.page,
          body: {
            ...input.page.body,
            rawValue: '',
          },
        },
      };
      assertKvsSizeWithinLimit(
        compactInput,
        'Queued engineering specification input',
      );
      try {
        await kvsClient.set(key, compactInput);
      } catch (error) {
        console.error(
          '[EngineeringSpecificationRepository] Failed to save job input to KVS',
          {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
        );
        throw new EngineeringSpecStorageError(
          'Unable to stage engineering specification input in Forge storage.',
          true,
        );
      }
    },

    async deleteJobInput(jobRunId: string): Promise<void> {
      const key = buildKey(JOB_INPUT_KEY_PREFIX, jobRunId);
      try {
        await kvsClient.delete(key);
      } catch {
        // Best-effort cleanup of transient input snapshot.
      }
    },
  };
}

export const engineeringSpecificationRepository =
  createEngineeringSpecificationRepository();
