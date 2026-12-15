import kvs from '@forge/kvs';
import { createPrdMetadataRepository } from './PrdMetadataRepository';
import {
  EXTRACTION_SCHEMA_VERSION,
  validateExtractedPrdDocument,
} from '../ai/schemas/requirementsSchema';
import type {
  AnalysisJobRecord,
  ConfluencePageData,
  ExtractionError,
  StoredPrdAnalysis,
} from '../types/index';

const ANALYSIS_KEY_PREFIX = 'prd:analysis:';
const JOB_KEY_PREFIX = 'prd:job:';
const JOB_INPUT_KEY_PREFIX = 'prd:job-input:';
const MAX_KVS_VALUE_BYTES = 120 * 1024; // Safety margin below Forge KVS 128 KiB limit

export interface KvsClient {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
}

const defaultKvsClient: KvsClient = {
  get: <T>(key: string) => kvs.get<T>(key),
  set: <T>(key: string, value: T) => kvs.set<T>(key, value),
  delete: (key: string) => kvs.delete(key),
};

export class AnalysisStorageError extends Error {
  readonly code = 'STORAGE_ERROR' as const;
  readonly retryable: boolean;

  constructor(message: string, retryable = true) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'AnalysisStorageError';
    this.retryable = retryable;
  }

  toExtractionError(): ExtractionError {
    return {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
    };
  }
}

export interface AnalysisRepository {
  getByPageId(pageId: string): Promise<StoredPrdAnalysis | null>;
  save(analysis: StoredPrdAnalysis): Promise<void>;
  getJobByPageId(pageId: string): Promise<AnalysisJobRecord | null>;
  saveJob(job: AnalysisJobRecord): Promise<void>;
  getJobInput(jobRunId: string): Promise<ConfluencePageData | null>;
  saveJobInput(jobRunId: string, page: ConfluencePageData): Promise<void>;
  deleteJobInput(jobRunId: string): Promise<void>;
}

function buildKey(prefix: string, id: string): string {
  const sanitized = id.trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!sanitized) {
    throw new AnalysisStorageError(
      'Cannot build storage key for empty identifier.',
      false,
    );
  }
  const key = `${prefix}${sanitized}`;
  if (key.length > 500) {
    throw new AnalysisStorageError(
      'Identifier exceeds Forge KVS key length limit.',
      false,
    );
  }
  return key;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidStoredAnalysis(value: unknown): value is StoredPrdAnalysis {
  if (!isRecord(value)) {
    return false;
  }
  if (
    typeof value.pageId !== 'string' ||
    typeof value.pageTitle !== 'string' ||
    typeof value.spaceId !== 'string' ||
    typeof value.pageVersion !== 'number' ||
    value.schemaVersion !== EXTRACTION_SCHEMA_VERSION ||
    (value.provider !== 'gemini' && value.provider !== 'mock') ||
    typeof value.model !== 'string' ||
    typeof value.analyzedAt !== 'string' ||
    typeof value.isMock !== 'boolean'
  ) {
    return false;
  }

  const docCheck = validateExtractedPrdDocument(value.extraction);
  return docCheck.ok;
}

function isValidJobRecord(value: unknown): value is AnalysisJobRecord {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.jobRunId === 'string' &&
    typeof value.pageId === 'string' &&
    typeof value.pageVersion === 'number' &&
    (value.status === 'pending' ||
      value.status === 'running' ||
      value.status === 'completed' ||
      value.status === 'failed') &&
    typeof value.startedAt === 'string' &&
    typeof value.updatedAt === 'string'
  );
}

function assertKvsSizeWithinLimit(value: unknown, label: string): void {
  const serialized = JSON.stringify(value);
  const byteLength = Buffer.byteLength(serialized, 'utf8');
  if (byteLength > MAX_KVS_VALUE_BYTES) {
    throw new AnalysisStorageError(
      `${label} size (${byteLength} bytes) exceeds Forge KVS record limit (${MAX_KVS_VALUE_BYTES} bytes).`,
      false,
    );
  }
}

export function createAnalysisRepository(
  kvsClient: KvsClient = defaultKvsClient,
): AnalysisRepository {
  const metaRepo = createPrdMetadataRepository(kvsClient);
  return {
    async getByPageId(pageId: string): Promise<StoredPrdAnalysis | null> {
      const key = buildKey(ANALYSIS_KEY_PREFIX, pageId);
      let raw: unknown;
      try {
        raw = await kvsClient.get<unknown>(key);
      } catch (error) {
        console.error('[AnalysisRepository] Failed to read from Forge KVS', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new AnalysisStorageError(
          'Unable to read saved PRD analysis from Forge storage.',
          true,
        );
      }

      if (raw === undefined || raw === null) {
        return null;
      }

      if (!isValidStoredAnalysis(raw)) {
        console.warn('[AnalysisRepository] Ignoring incompatible stored record', {
          key,
        });
        return null;
      }

      return raw;
    },

    async save(analysis: StoredPrdAnalysis): Promise<void> {
      const validation = validateExtractedPrdDocument(analysis.extraction);
      if (!validation.ok) {
        throw new AnalysisStorageError(
          'Refusing to persist invalid extraction document.',
          false,
        );
      }

      const key = buildKey(ANALYSIS_KEY_PREFIX, analysis.pageId);
      assertKvsSizeWithinLimit(analysis, 'Extracted analysis');

      try {
        await kvsClient.set(key, analysis);
      } catch (error) {
        console.error('[AnalysisRepository] Failed to write to Forge KVS', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new AnalysisStorageError(
          'Analysis succeeded, but saving the results to Forge storage failed. Any previously saved analysis remains preserved.',
          true,
        );
      }

      await metaRepo.upsertPatch(analysis.pageId, {
        pageTitle: analysis.pageTitle,
        spaceId: analysis.spaceId,
        hasSavedAnalysis: true,
        requirementCount: analysis.extraction.requirements.length,
        analyzedPageVersion: analysis.pageVersion,
        analyzedAt: analysis.analyzedAt,
      });
    },

    async getJobByPageId(pageId: string): Promise<AnalysisJobRecord | null> {
      const key = buildKey(JOB_KEY_PREFIX, pageId);
      try {
        const raw = await kvsClient.get<unknown>(key);
        if (raw === undefined || raw === null) {
          return null;
        }
        return isValidJobRecord(raw) ? raw : null;
      } catch (error) {
        console.error('[AnalysisRepository] Failed to read job from Forge KVS', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new AnalysisStorageError(
          'Unable to read analysis job status from Forge storage.',
          true,
        );
      }
    },

    async saveJob(job: AnalysisJobRecord): Promise<void> {
      const key = buildKey(JOB_KEY_PREFIX, job.pageId);
      assertKvsSizeWithinLimit(job, 'Analysis job status');
      try {
        await kvsClient.set(key, job);
      } catch (error) {
        console.error('[AnalysisRepository] Failed to save job to Forge KVS', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new AnalysisStorageError(
          'Unable to persist analysis job status in Forge storage.',
          true,
        );
      }
    },

    async getJobInput(jobRunId: string): Promise<ConfluencePageData | null> {
      const key = buildKey(JOB_INPUT_KEY_PREFIX, jobRunId);
      try {
        const raw = await kvsClient.get<ConfluencePageData>(key);
        return raw ?? null;
      } catch (error) {
        console.error('[AnalysisRepository] Failed to read job input from KVS', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new AnalysisStorageError(
          'Unable to read queued PRD payload from Forge storage.',
          true,
        );
      }
    },

    async saveJobInput(
      jobRunId: string,
      page: ConfluencePageData,
    ): Promise<void> {
      const key = buildKey(JOB_INPUT_KEY_PREFIX, jobRunId);
      // Strip raw XHTML/ADF markup from transient job snapshot to stay well within KVS 128 KiB limit.
      const compactPage: ConfluencePageData = {
        ...page,
        body: {
          ...page.body,
          rawValue: '',
        },
      };
      assertKvsSizeWithinLimit(compactPage, 'Queued PRD snapshot');
      try {
        await kvsClient.set(key, compactPage);
      } catch (error) {
        console.error('[AnalysisRepository] Failed to save job input to KVS', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new AnalysisStorageError(
          'Unable to stage PRD content for background analysis in Forge storage.',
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

export const analysisRepository = createAnalysisRepository();
