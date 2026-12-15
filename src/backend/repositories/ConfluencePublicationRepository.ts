import kvs from '@forge/kvs';
import { createPrdMetadataRepository } from './PrdMetadataRepository';
import { z } from 'zod';
import type {
  ConfluencePublicationError,
  ConfluencePublicationErrorCode,
  ConfluencePublicationRecord,
  TeamLensId,
} from '../types/index';
import type { KvsClient } from './analysisRepository';

const PUB_LATEST_PREFIX = 'prd:pub:latest:';
const PUB_LOCK_PREFIX = 'prd:pub:lock:';
const MAX_KVS_VALUE_BYTES = 120 * 1024;
const MAX_HISTORY_ENTRIES = 25;
const DEFAULT_LOCK_TTL_MS = 60_000;

const defaultKvsClient: KvsClient = {
  get: <T>(key: string) => kvs.get<T>(key),
  set: <T>(key: string, value: T) => kvs.set<T>(key, value),
  delete: (key: string) => kvs.delete(key),
};

export interface ConfluencePublishLockRecord {
  lockId: string;
  sourcePageId: string;
  lens: TeamLensId;
  action: 'create' | 'update';
  specificationId: string;
  acquiredAt: string;
  expiresAt: string;
  actorAccountId?: string;
}

const publicationErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  retryable: z.boolean(),
  httpStatus: z.number().int().optional(),
  latestPublishedPageVersion: z.number().int().positive().optional(),
});

const publicationHistoryEntrySchema = z.object({
  publicationId: z.string().trim().min(1),
  action: z.enum(['created', 'updated', 'recovered']),
  specificationId: z.string().trim().min(1),
  specificationVersion: z.number().int().positive(),
  sourcePageId: z.string().trim().min(1),
  sourcePageTitle: z.string().trim().min(1),
  sourcePageVersion: z.number().int().nonnegative(),
  extractionId: z.string().trim().min(1),
  intelligenceAnalysisId: z.string().trim().min(1),
  originalSpecificationGeneratedAt: z.string().trim().min(1),
  approvedSpecificationUpdatedAt: z.string().trim().min(1),
  approvedAt: z.string().trim().min(1).optional(),
  approvedByAccountId: z.string().trim().min(1).optional(),
  publishedPageId: z.string().trim().min(1),
  publishedPageTitle: z.string().trim().min(1),
  publishedPageUrl: z.string().trim().min(1).optional(),
  publishedPageVersion: z.number().int().positive(),
  publishedAt: z.string().trim().min(1),
  publishedByAccountId: z.string().trim().min(1).optional(),
});

export const confluencePublicationRecordSchema = z.object({
  publicationId: z.string().trim().min(1),
  lens: z.enum(['engineering', 'design', 'qa']),
  sourcePageId: z.string().trim().min(1),
  sourcePageTitle: z.string().trim().min(1),
  sourcePageVersion: z.number().int().nonnegative(),
  sourceSpaceId: z.string().trim().min(1),
  specificationId: z.string().trim().min(1),
  specificationVersion: z.number().int().positive(),
  extractionId: z.string().trim().min(1),
  intelligenceAnalysisId: z.string().trim().min(1),
  originalSpecificationGeneratedAt: z.string().trim().min(1),
  approvedSpecificationUpdatedAt: z.string().trim().min(1),
  approvedAt: z.string().trim().min(1).optional(),
  approvedByAccountId: z.string().trim().min(1).optional(),
  publishedPageId: z.string().trim().min(1).optional(),
  publishedPageTitle: z.string().trim().min(1),
  publishedPageUrl: z.string().trim().min(1).optional(),
  publishedPageVersion: z.number().int().positive().optional(),
  publicationStatus: z.enum([
    'not_published',
    'publishing',
    'published',
    'update_available',
    'failed',
  ]),
  publishedAt: z.string().trim().min(1).optional(),
  lastUpdatedAt: z.string().trim().min(1),
  lastPublishedByAccountId: z.string().trim().min(1).optional(),
  lastError: publicationErrorSchema.optional(),
  publicationHistory: z.array(publicationHistoryEntrySchema),
});

export class ConfluencePublicationStorageError extends Error {
  readonly code: ConfluencePublicationErrorCode;
  readonly retryable: boolean;

  constructor(
    message: string,
    retryable = true,
    code: ConfluencePublicationErrorCode = 'STORAGE_ERROR',
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'ConfluencePublicationStorageError';
    this.code = code;
    this.retryable = retryable;
  }

  toPublicationError(): ConfluencePublicationError {
    return {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
    };
  }
}

export interface ConfluencePublicationRepository {
  getByPageId(
    sourcePageId: string,
    lens?: TeamLensId,
  ): Promise<ConfluencePublicationRecord | null>;
  saveSuccess(
    record: ConfluencePublicationRecord,
  ): Promise<ConfluencePublicationRecord>;
  recordFailureSafely(
    record: ConfluencePublicationRecord,
  ): Promise<ConfluencePublicationRecord | null>;
  getActiveLock(
    sourcePageId: string,
    lens?: TeamLensId,
  ): Promise<ConfluencePublishLockRecord | null>;
  acquireLock(params: {
    sourcePageId: string;
    lens?: TeamLensId;
    lockId: string;
    action: 'create' | 'update';
    specificationId: string;
    actorAccountId?: string;
    ttlMs?: number;
  }): Promise<boolean>;
  releaseLock(
    sourcePageId: string,
    lockId: string,
    lens?: TeamLensId,
  ): Promise<void>;
}

function sanitizeSegment(segment: string): string {
  const sanitized = segment.trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!sanitized) {
    throw new ConfluencePublicationStorageError(
      'Cannot build publication storage key for empty identifier.',
      false,
    );
  }
  return sanitized;
}

function buildKey(
  prefix: string,
  sourcePageId: string,
  lens: TeamLensId = 'engineering',
): string {
  const key = `${prefix}${sanitizeSegment(sourcePageId)}:${lens}`;
  if (key.length > 500) {
    throw new ConfluencePublicationStorageError(
      'Publication storage key exceeds Forge KVS key length limit.',
      false,
    );
  }
  return key;
}

function assertSizeWithinLimit(value: unknown): void {
  const byteLength = Buffer.byteLength(JSON.stringify(value), 'utf8');
  if (byteLength > MAX_KVS_VALUE_BYTES) {
    throw new ConfluencePublicationStorageError(
      `Publication metadata size (${byteLength} bytes) exceeds Forge KVS record limit (${MAX_KVS_VALUE_BYTES} bytes).`,
      false,
    );
  }
}

function isValidLockRecord(value: unknown): value is ConfluencePublishLockRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.lockId === 'string' &&
    typeof obj.sourcePageId === 'string' &&
    (obj.lens === 'engineering' ||
      obj.lens === 'design' ||
      obj.lens === 'qa') &&
    (obj.action === 'create' || obj.action === 'update') &&
    typeof obj.specificationId === 'string' &&
    typeof obj.acquiredAt === 'string' &&
    typeof obj.expiresAt === 'string'
  );
}

function isLockActive(lock: ConfluencePublishLockRecord, nowMs = Date.now()): boolean {
  const expiresMs = Date.parse(lock.expiresAt);
  if (!Number.isFinite(expiresMs)) {
    return false;
  }
  return expiresMs > nowMs;
}

export function buildPublicationId(
  sourcePageId: string,
  lens: TeamLensId = 'engineering',
): string {
  const prefix =
    lens === 'engineering'
      ? 'PUB-ENG'
      : lens === 'design'
        ? 'PUB-DES'
        : 'PUB-QA';
  return `${prefix}-${sanitizeSegment(sourcePageId)}`;
}

export function createConfluencePublicationRepository(
  kvsClient: KvsClient = defaultKvsClient,
): ConfluencePublicationRepository {
  const metaRepo = createPrdMetadataRepository(kvsClient);
  async function readExisting(
    sourcePageId: string,
    lens: TeamLensId = 'engineering',
  ): Promise<ConfluencePublicationRecord | null> {
    const key = buildKey(PUB_LATEST_PREFIX, sourcePageId, lens);
    let raw: unknown;
    try {
      raw = await kvsClient.get<unknown>(key);
    } catch (error) {
      console.error('[ConfluencePublicationRepository] Failed to read from Forge KVS', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
      throw new ConfluencePublicationStorageError(
        'Unable to read Confluence publication metadata from Forge storage.',
        true,
      );
    }

    if (raw === undefined || raw === null) {
      return null;
    }

    const parsed = confluencePublicationRecordSchema.safeParse(raw);
    if (!parsed.success) {
      console.warn(
        '[ConfluencePublicationRepository] Ignoring incompatible publication metadata record',
        { key },
      );
      return null;
    }

    return parsed.data as ConfluencePublicationRecord;
  }

  return {
    async getByPageId(
      sourcePageId: string,
      lens: TeamLensId = 'engineering',
    ): Promise<ConfluencePublicationRecord | null> {
      return readExisting(sourcePageId, lens);
    },

    async saveSuccess(
      record: ConfluencePublicationRecord,
    ): Promise<ConfluencePublicationRecord> {
      if (!record.publishedPageId) {
        throw new ConfluencePublicationStorageError(
          'Cannot save successful publication without a published Confluence page ID.',
          false,
        );
      }

      const trimmedRecord: ConfluencePublicationRecord = {
        ...record,
        publicationStatus: 'published',
        publicationHistory: record.publicationHistory.slice(0, MAX_HISTORY_ENTRIES),
      };
      delete trimmedRecord.lastError;

      const parsed = confluencePublicationRecordSchema.safeParse(trimmedRecord);
      if (!parsed.success) {
        throw new ConfluencePublicationStorageError(
          `Refusing to persist invalid publication metadata: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
          false,
        );
      }

      const key = buildKey(PUB_LATEST_PREFIX, record.sourcePageId, record.lens);
      assertSizeWithinLimit(parsed.data);

      try {
        await kvsClient.set(key, parsed.data);
      } catch (error) {
        console.error('[ConfluencePublicationRepository] Failed to save publication to Forge KVS', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new ConfluencePublicationStorageError(
          'The Confluence page was published, but saving publication metadata to Forge storage failed.',
          true,
          'METADATA_PERSISTENCE_FAILED',
        );
      }

      const pubPatch =
        record.lens === 'design'
          ? {
              designPublicationStatus: parsed.data.publicationStatus,
              designPublicationUpdatedAt: parsed.data.lastUpdatedAt,
            }
          : record.lens === 'qa'
            ? {
                qaPublicationStatus: parsed.data.publicationStatus,
                qaPublicationUpdatedAt: parsed.data.lastUpdatedAt,
              }
            : {
                publicationStatus: parsed.data.publicationStatus,
                publicationUpdatedAt: parsed.data.lastUpdatedAt,
              };
      await metaRepo.upsertPatch(record.sourcePageId, pubPatch);

      return parsed.data as ConfluencePublicationRecord;
    },

    async recordFailureSafely(
      record: ConfluencePublicationRecord,
    ): Promise<ConfluencePublicationRecord | null> {
      // Never overwrite a previously successful publication record with a failure state.
      let existing: ConfluencePublicationRecord | null = null;
      try {
        existing = await readExisting(record.sourcePageId, record.lens);
      } catch {
        return null;
      }

      if (existing?.publishedPageId && existing.publicationStatus === 'published') {
        return existing;
      }

      const failedRecord: ConfluencePublicationRecord = {
        ...record,
        publicationStatus: 'failed',
        publicationHistory: [],
      };
      delete failedRecord.publishedPageId;
      delete failedRecord.publishedPageVersion;
      delete failedRecord.publishedPageUrl;
      delete failedRecord.publishedAt;

      const parsed = confluencePublicationRecordSchema.safeParse(failedRecord);
      if (!parsed.success) {
        return existing;
      }

      try {
        const key = buildKey(PUB_LATEST_PREFIX, record.sourcePageId, record.lens);
        assertSizeWithinLimit(parsed.data);
        await kvsClient.set(key, parsed.data);
        const failPatch =
          record.lens === 'design'
            ? {
                designPublicationStatus: parsed.data.publicationStatus,
                designPublicationUpdatedAt: parsed.data.lastUpdatedAt,
              }
            : record.lens === 'qa'
              ? {
                  qaPublicationStatus: parsed.data.publicationStatus,
                  qaPublicationUpdatedAt: parsed.data.lastUpdatedAt,
                }
              : {
                  publicationStatus: parsed.data.publicationStatus,
                  publicationUpdatedAt: parsed.data.lastUpdatedAt,
                };
        await metaRepo.upsertPatch(record.sourcePageId, failPatch);
        return parsed.data as ConfluencePublicationRecord;
      } catch {
        return existing;
      }
    },

    async getActiveLock(
      sourcePageId: string,
      lens: TeamLensId = 'engineering',
    ): Promise<ConfluencePublishLockRecord | null> {
      const key = buildKey(PUB_LOCK_PREFIX, sourcePageId, lens);
      try {
        const raw = await kvsClient.get<unknown>(key);
        if (!isValidLockRecord(raw)) {
          return null;
        }
        return isLockActive(raw) ? raw : null;
      } catch {
        return null;
      }
    },

    async acquireLock({
      sourcePageId,
      lens = 'engineering',
      lockId,
      action,
      specificationId,
      actorAccountId,
      ttlMs = DEFAULT_LOCK_TTL_MS,
    }): Promise<boolean> {
      const key = buildKey(PUB_LOCK_PREFIX, sourcePageId, lens);
      const existing = await kvsClient.get<unknown>(key);
      if (isValidLockRecord(existing) && isLockActive(existing)) {
        return false;
      }

      const now = Date.now();
      const lock: ConfluencePublishLockRecord = {
        lockId,
        sourcePageId,
        lens,
        action,
        specificationId,
        acquiredAt: new Date(now).toISOString(),
        expiresAt: new Date(now + ttlMs).toISOString(),
        ...(actorAccountId ? { actorAccountId } : {}),
      };

      await kvsClient.set(key, lock);
      const verified = await kvsClient.get<unknown>(key);
      return isValidLockRecord(verified) && verified.lockId === lockId;
    },

    async releaseLock(
      sourcePageId: string,
      lockId: string,
      lens: TeamLensId = 'engineering',
    ): Promise<void> {
      const key = buildKey(PUB_LOCK_PREFIX, sourcePageId, lens);
      try {
        const existing = await kvsClient.get<unknown>(key);
        if (isValidLockRecord(existing) && existing.lockId === lockId) {
          await kvsClient.delete(key);
        }
      } catch {
        // Best-effort lock cleanup; TTL prevents permanent lock retention.
      }
    },
  };
}

export const confluencePublicationRepository =
  createConfluencePublicationRepository();
