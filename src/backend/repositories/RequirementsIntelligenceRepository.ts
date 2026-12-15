import kvs from '@forge/kvs';
import { createPrdMetadataRepository } from './PrdMetadataRepository';
import { validateStoredRequirementsIntelligence } from '../ai/schemas/intelligenceSchema';
import type {
  ConfluencePageData,
  FindingStatus,
  IntelligenceError,
  IntelligenceErrorCode,
  IntelligenceHistoryEntry,
  IntelligenceJobRecord,
  StoredRequirementsIntelligence,
} from '../types/index';
import type { KvsClient } from './analysisRepository';

const LATEST_KEY_PREFIX = 'prd:intelligence:latest:';
const VERSION_KEY_PREFIX = 'prd:intelligence:version:';
const HISTORY_KEY_PREFIX = 'prd:intelligence:history:';
const JOB_KEY_PREFIX = 'prd:intelligence:job:';
const JOB_INPUT_KEY_PREFIX = 'prd:intelligence:job-input:';
const MAX_KVS_VALUE_BYTES = 120 * 1024; // Safety margin below Forge KVS 128 KiB limit
const MAX_HISTORY_ENTRIES = 10;

const defaultKvsClient: KvsClient = {
  get: <T>(key: string) => kvs.get<T>(key),
  set: <T>(key: string, value: T) => kvs.set<T>(key, value),
  delete: (key: string) => kvs.delete(key),
};

export interface IntelligenceJobInput {
  page: ConfluencePageData;
  expectedExtractionId: string;
  expectedExtractionPageVersion: number;
}

export class IntelligenceStorageError extends Error {
  readonly code: IntelligenceErrorCode;
  readonly retryable: boolean;

  constructor(
    message: string,
    retryable = true,
    code: IntelligenceErrorCode = 'STORAGE_ERROR',
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'IntelligenceStorageError';
    this.code = code;
    this.retryable = retryable;
  }

  toIntelligenceError(): IntelligenceError {
    return {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
    };
  }
}

export interface RequirementsIntelligenceRepository {
  getLatestByPageId(
    pageId: string,
  ): Promise<StoredRequirementsIntelligence | null>;
  getVersion(
    pageId: string,
    analysisId: string,
  ): Promise<StoredRequirementsIntelligence | null>;
  getHistoryByPageId(pageId: string): Promise<IntelligenceHistoryEntry[]>;
  save(analysis: StoredRequirementsIntelligence): Promise<IntelligenceHistoryEntry[]>;
  updateFindingStatus(params: {
    pageId: string;
    analysisId: string;
    findingId: string;
    status: FindingStatus;
    note?: string;
  }): Promise<{
    intelligence: StoredRequirementsIntelligence;
    history: IntelligenceHistoryEntry[];
  }>;
  getJobByPageId(pageId: string): Promise<IntelligenceJobRecord | null>;
  saveJob(job: IntelligenceJobRecord): Promise<void>;
  getJobInput(jobRunId: string): Promise<IntelligenceJobInput | null>;
  saveJobInput(jobRunId: string, input: IntelligenceJobInput): Promise<void>;
  deleteJobInput(jobRunId: string): Promise<void>;
}

function sanitizeKeySegment(segment: string): string {
  const sanitized = segment.trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!sanitized) {
    throw new IntelligenceStorageError(
      'Cannot build storage key for empty identifier.',
      false,
    );
  }
  return sanitized;
}

function buildKey(prefix: string, ...segments: string[]): string {
  const key = `${prefix}${segments.map(sanitizeKeySegment).join(':')}`;
  if (key.length > 500) {
    throw new IntelligenceStorageError(
      'Identifier exceeds Forge KVS key length limit.',
      false,
    );
  }
  return key;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidJobRecord(value: unknown): value is IntelligenceJobRecord {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.jobRunId === 'string' &&
    typeof value.pageId === 'string' &&
    typeof value.pageVersion === 'number' &&
    typeof value.extractionId === 'string' &&
    (value.status === 'pending' ||
      value.status === 'running' ||
      value.status === 'completed' ||
      value.status === 'failed') &&
    typeof value.startedAt === 'string' &&
    typeof value.updatedAt === 'string'
  );
}

function isValidHistoryEntry(value: unknown): value is IntelligenceHistoryEntry {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.analysisId === 'string' &&
    typeof value.pageId === 'string' &&
    typeof value.pageVersion === 'number' &&
    typeof value.extractionId === 'string' &&
    typeof value.generatedAt === 'string' &&
    typeof value.totalFindings === 'number'
  );
}

function assertKvsSizeWithinLimit(value: unknown, label: string): void {
  const serialized = JSON.stringify(value);
  const byteLength = Buffer.byteLength(serialized, 'utf8');
  if (byteLength > MAX_KVS_VALUE_BYTES) {
    throw new IntelligenceStorageError(
      `${label} size (${byteLength} bytes) exceeds Forge KVS record limit (${MAX_KVS_VALUE_BYTES} bytes).`,
      false,
    );
  }
}

export function buildHistoryEntry(
  analysis: StoredRequirementsIntelligence,
): IntelligenceHistoryEntry {
  let openCount = 0;
  let acceptedCount = 0;
  let dismissedCount = 0;
  let resolvedCount = 0;

  for (const finding of analysis.findings) {
    switch (finding.status) {
      case 'open':
        openCount += 1;
        break;
      case 'accepted':
        acceptedCount += 1;
        break;
      case 'dismissed':
        dismissedCount += 1;
        break;
      case 'resolved':
        resolvedCount += 1;
        break;
    }
  }

  return {
    analysisId: analysis.analysisId,
    pageId: analysis.source.pageId,
    pageVersion: analysis.source.pageVersion,
    extractionId: analysis.source.extractionId,
    schemaVersion: analysis.schemaVersion,
    generatedAt: analysis.generatedAt,
    provider: analysis.provider,
    model: analysis.model,
    isMock: analysis.isMock,
    totalFindings: analysis.analysisSummary.totalFindings,
    criticalFindings: analysis.analysisSummary.criticalFindings,
    highFindings: analysis.analysisSummary.highFindings,
    openCount,
    acceptedCount,
    dismissedCount,
    resolvedCount,
  };
}

export function createRequirementsIntelligenceRepository(
  kvsClient: KvsClient = defaultKvsClient,
): RequirementsIntelligenceRepository {
  const metaRepo = createPrdMetadataRepository(kvsClient);
  async function readStoredRecord(
    key: string,
  ): Promise<StoredRequirementsIntelligence | null> {
    let raw: unknown;
    try {
      raw = await kvsClient.get<unknown>(key);
    } catch (error) {
      console.error(
        '[RequirementsIntelligenceRepository] Failed to read from Forge KVS',
        {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        },
      );
      throw new IntelligenceStorageError(
        'Unable to read saved requirements intelligence from Forge storage.',
        true,
      );
    }

    if (raw === undefined || raw === null) {
      return null;
    }

    const validation = validateStoredRequirementsIntelligence(raw);
    if ('issues' in validation) {
      console.warn(
        '[RequirementsIntelligenceRepository] Ignoring incompatible stored intelligence record',
        { key },
      );
      return null;
    }

    return validation.data;
  }

  async function readHistory(pageId: string): Promise<IntelligenceHistoryEntry[]> {
    const key = buildKey(HISTORY_KEY_PREFIX, pageId);
    try {
      const raw = await kvsClient.get<unknown>(key);
      if (!Array.isArray(raw)) {
        return [];
      }
      return raw.filter(isValidHistoryEntry);
    } catch (error) {
      console.error(
        '[RequirementsIntelligenceRepository] Failed to read history from Forge KVS',
        {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        },
      );
      throw new IntelligenceStorageError(
        'Unable to read requirements intelligence history from Forge storage.',
        true,
      );
    }
  }

  return {
    async getLatestByPageId(
      pageId: string,
    ): Promise<StoredRequirementsIntelligence | null> {
      const key = buildKey(LATEST_KEY_PREFIX, pageId);
      return readStoredRecord(key);
    },

    async getVersion(
      pageId: string,
      analysisId: string,
    ): Promise<StoredRequirementsIntelligence | null> {
      const versionKey = buildKey(VERSION_KEY_PREFIX, pageId, analysisId);
      const versioned = await readStoredRecord(versionKey);
      if (versioned) {
        return versioned;
      }

      const latest = await readStoredRecord(buildKey(LATEST_KEY_PREFIX, pageId));
      if (latest && latest.analysisId === analysisId) {
        return latest;
      }
      return null;
    },

    async getHistoryByPageId(
      pageId: string,
    ): Promise<IntelligenceHistoryEntry[]> {
      return readHistory(pageId);
    },

    async save(
      analysis: StoredRequirementsIntelligence,
    ): Promise<IntelligenceHistoryEntry[]> {
      const validation = validateStoredRequirementsIntelligence(analysis);
      if ('issues' in validation) {
        throw new IntelligenceStorageError(
          'Refusing to persist invalid requirements intelligence document.',
          false,
        );
      }

      const pageId = analysis.source.pageId;
      const latestKey = buildKey(LATEST_KEY_PREFIX, pageId);
      const versionKey = buildKey(
        VERSION_KEY_PREFIX,
        pageId,
        analysis.analysisId,
      );
      const historyKey = buildKey(HISTORY_KEY_PREFIX, pageId);

      assertKvsSizeWithinLimit(analysis, 'Requirements intelligence');

      const existingHistory = await readHistory(pageId);
      const newEntry = buildHistoryEntry(analysis);
      const deduplicatedHistory = [
        newEntry,
        ...existingHistory.filter(
          (entry) => entry.analysisId !== analysis.analysisId,
        ),
      ];
      const nextHistory = deduplicatedHistory.slice(0, MAX_HISTORY_ENTRIES);
      const evicted = deduplicatedHistory.slice(MAX_HISTORY_ENTRIES);

      assertKvsSizeWithinLimit(nextHistory, 'Intelligence history index');

      try {
        await kvsClient.set(versionKey, analysis);
        await kvsClient.set(historyKey, nextHistory);
        await kvsClient.set(latestKey, analysis);
      } catch (error) {
        console.error(
          '[RequirementsIntelligenceRepository] Failed to write to Forge KVS',
          {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
        );
        throw new IntelligenceStorageError(
          'Intelligence analysis succeeded, but saving the results to Forge storage failed. Any previously saved analysis remains preserved.',
          true,
        );
      }

      await metaRepo.upsertPatch(pageId, {
        findingCount: analysis.analysisSummary.totalFindings,
        intelligenceGeneratedAt: analysis.generatedAt,
      });

      for (const oldEntry of evicted) {
        try {
          await kvsClient.delete(
            buildKey(VERSION_KEY_PREFIX, pageId, oldEntry.analysisId),
          );
        } catch {
          // Best-effort cleanup of evicted historical snapshots.
        }
      }

      return nextHistory;
    },

    async updateFindingStatus({
      pageId,
      analysisId,
      findingId,
      status,
      note,
    }): Promise<{
      intelligence: StoredRequirementsIntelligence;
      history: IntelligenceHistoryEntry[];
    }> {
      const latestKey = buildKey(LATEST_KEY_PREFIX, pageId);
      const versionKey = buildKey(VERSION_KEY_PREFIX, pageId, analysisId);
      const historyKey = buildKey(HISTORY_KEY_PREFIX, pageId);

      const [latestRecord, versionRecord, existingHistory] = await Promise.all([
        readStoredRecord(latestKey),
        readStoredRecord(versionKey),
        readHistory(pageId),
      ]);

      const targetRecord =
        versionRecord ??
        (latestRecord && latestRecord.analysisId === analysisId
          ? latestRecord
          : null);

      if (!targetRecord) {
        throw new IntelligenceStorageError(
          `Saved intelligence analysis "${analysisId}" was not found.`,
          false,
          'ANALYSIS_NOT_FOUND',
        );
      }

      const targetIndex = targetRecord.findings.findIndex(
        (item) => item.id === findingId,
      );
      if (targetIndex === -1) {
        throw new IntelligenceStorageError(
          `Finding "${findingId}" was not found in analysis "${analysisId}".`,
          false,
          'FINDING_NOT_FOUND',
        );
      }

      const trimmedNote = note?.trim();
      const now = new Date().toISOString();
      const currentFinding = targetRecord.findings[targetIndex];
      const updatedFinding = {
        ...currentFinding,
        status,
        statusUpdatedAt: now,
      };

      if (status === 'dismissed') {
        if (trimmedNote) {
          updatedFinding.dismissalReason = trimmedNote;
        } else {
          delete updatedFinding.dismissalReason;
        }
        delete updatedFinding.resolutionNote;
      } else if (status === 'resolved') {
        if (trimmedNote) {
          updatedFinding.resolutionNote = trimmedNote;
        } else {
          delete updatedFinding.resolutionNote;
        }
        delete updatedFinding.dismissalReason;
      } else {
        delete updatedFinding.dismissalReason;
        delete updatedFinding.resolutionNote;
      }

      const nextFindings = [...targetRecord.findings];
      nextFindings[targetIndex] = updatedFinding;

      const updatedRecord: StoredRequirementsIntelligence = {
        ...targetRecord,
        findings: nextFindings,
      };

      assertKvsSizeWithinLimit(updatedRecord, 'Updated requirements intelligence');

      const updatedEntry = buildHistoryEntry(updatedRecord);
      const nextHistory = existingHistory.some(
        (item) => item.analysisId === analysisId,
      )
        ? existingHistory.map((item) =>
            item.analysisId === analysisId ? updatedEntry : item,
          )
        : [updatedEntry, ...existingHistory].slice(0, MAX_HISTORY_ENTRIES);

      try {
        await kvsClient.set(versionKey, updatedRecord);
        await kvsClient.set(historyKey, nextHistory);
        if (!latestRecord || latestRecord.analysisId === analysisId) {
          await kvsClient.set(latestKey, updatedRecord);
        }
      } catch (error) {
        console.error(
          '[RequirementsIntelligenceRepository] Failed to update finding status',
          {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
        );
        throw new IntelligenceStorageError(
          'Unable to persist finding decision in Forge storage.',
          true,
        );
      }

      if (!latestRecord || latestRecord.analysisId === analysisId) {
        await metaRepo.upsertPatch(pageId, {
          findingCount: updatedRecord.analysisSummary.totalFindings,
          intelligenceGeneratedAt: updatedRecord.generatedAt,
        });
      }

      return {
        intelligence: updatedRecord,
        history: nextHistory,
      };
    },

    async getJobByPageId(pageId: string): Promise<IntelligenceJobRecord | null> {
      const key = buildKey(JOB_KEY_PREFIX, pageId);
      try {
        const raw = await kvsClient.get<unknown>(key);
        if (raw === undefined || raw === null) {
          return null;
        }
        return isValidJobRecord(raw) ? raw : null;
      } catch (error) {
        console.error(
          '[RequirementsIntelligenceRepository] Failed to read job from Forge KVS',
          {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
        );
        throw new IntelligenceStorageError(
          'Unable to read intelligence analysis job status from Forge storage.',
          true,
        );
      }
    },

    async saveJob(job: IntelligenceJobRecord): Promise<void> {
      const key = buildKey(JOB_KEY_PREFIX, job.pageId);
      assertKvsSizeWithinLimit(job, 'Intelligence job status');
      try {
        await kvsClient.set(key, job);
      } catch (error) {
        console.error(
          '[RequirementsIntelligenceRepository] Failed to save job to Forge KVS',
          {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
        );
        throw new IntelligenceStorageError(
          'Unable to persist intelligence job status in Forge storage.',
          true,
        );
      }
    },

    async getJobInput(jobRunId: string): Promise<IntelligenceJobInput | null> {
      const key = buildKey(JOB_INPUT_KEY_PREFIX, jobRunId);
      try {
        const raw = await kvsClient.get<IntelligenceJobInput>(key);
        return raw ?? null;
      } catch (error) {
        console.error(
          '[RequirementsIntelligenceRepository] Failed to read job input from KVS',
          {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
        );
        throw new IntelligenceStorageError(
          'Unable to read queued intelligence input from Forge storage.',
          true,
        );
      }
    },

    async saveJobInput(
      jobRunId: string,
      input: IntelligenceJobInput,
    ): Promise<void> {
      const key = buildKey(JOB_INPUT_KEY_PREFIX, jobRunId);
      const compactInput: IntelligenceJobInput = {
        ...input,
        page: {
          ...input.page,
          body: {
            ...input.page.body,
            rawValue: '',
          },
        },
      };
      assertKvsSizeWithinLimit(compactInput, 'Queued intelligence input');
      try {
        await kvsClient.set(key, compactInput);
      } catch (error) {
        console.error(
          '[RequirementsIntelligenceRepository] Failed to save job input to KVS',
          {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
        );
        throw new IntelligenceStorageError(
          'Unable to stage intelligence analysis input in Forge storage.',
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

export const requirementsIntelligenceRepository =
  createRequirementsIntelligenceRepository();
