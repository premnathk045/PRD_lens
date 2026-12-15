import kvs from '@forge/kvs';
import { z } from 'zod';
import {
  deliveryPlanDocumentSchema,
} from '../ai/schemas/deliveryPlanSchema';
import type {
  ConfluencePageData,
  DeliveryPlanDocument,
  DeliveryPlanError,
  DeliveryPlanHistoryEntry,
  DeliveryPlanJobRecord,
  TeamLensId,
} from '../types/index';
import type { KvsClient } from './analysisRepository';
import {
  buildLensKey,
  isRecord,
  MAX_LENS_HISTORY_ENTRIES,
  MAX_LENS_KVS_VALUE_BYTES,
} from './lensStorageUtils';

const LATEST_KEY_PREFIX = 'prd:jira:plan:latest:';
const VERSION_KEY_PREFIX = 'prd:jira:plan:version:';
const HISTORY_KEY_PREFIX = 'prd:jira:plan:history:';
const JOB_KEY_PREFIX = 'prd:jira:plan:job:';
const JOB_INPUT_KEY_PREFIX = 'prd:jira:plan:job-input:';

const defaultKvsClient: KvsClient = {
  get: <T>(key: string) => kvs.get<T>(key),
  set: <T>(key: string, value: T) => kvs.set<T>(key, value),
  delete: (key: string) => kvs.delete(key),
};

export interface DeliveryPlanJobInput {
  page: ConfluencePageData;
  selectedLenses?: TeamLensId[];
  allowPartialSpecs?: boolean;
  expectedPageVersion?: number;
}

export class DeliveryPlanStorageError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable = true) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'DeliveryPlanStorageError';
    this.retryable = retryable;
  }

  toDeliveryPlanError(): DeliveryPlanError {
    return {
      code: 'STORAGE_ERROR',
      message: this.message,
      retryable: this.retryable,
    };
  }
}

export interface DeliveryPlanRepository {
  getLatestByPageId(pageId: string): Promise<DeliveryPlanDocument | null>;
  getVersion(
    pageId: string,
    deliveryPlanId: string,
  ): Promise<DeliveryPlanDocument | null>;
  getHistoryByPageId(pageId: string): Promise<DeliveryPlanHistoryEntry[]>;
  save(plan: DeliveryPlanDocument): Promise<DeliveryPlanHistoryEntry[]>;
  getJobByPageId(pageId: string): Promise<DeliveryPlanJobRecord | null>;
  saveJob(job: DeliveryPlanJobRecord): Promise<void>;
  getJobInput(jobRunId: string): Promise<DeliveryPlanJobInput | null>;
  saveJobInput(jobRunId: string, input: DeliveryPlanJobInput): Promise<void>;
  deleteJobInput(jobRunId: string): Promise<void>;
}

const historyEntrySchema = z.object({
  deliveryPlanId: z.string().min(1),
  version: z.number().int().positive(),
  pageId: z.string().min(1),
  pageVersion: z.number().int().nonnegative(),
  projectKey: z.string().min(1),
  includedLenses: z.array(z.enum(['engineering', 'design', 'qa'])),
  totalItems: z.number().int().nonnegative(),
  approvedCount: z.number().int().nonnegative(),
  createdCount: z.number().int().nonnegative(),
  planStatus: z.enum([
    'draft',
    'partially_approved',
    'approved',
    'partially_created',
    'created',
  ]),
  generatedAt: z.string().min(1),
  lastUpdatedAt: z.string().min(1),
  provider: z.enum(['gemini', 'mock']),
  model: z.string().min(1),
  isMock: z.boolean(),
});

function toHistoryEntry(plan: DeliveryPlanDocument): DeliveryPlanHistoryEntry {
  return {
    deliveryPlanId: plan.deliveryPlanId,
    version: plan.version,
    pageId: plan.pageId,
    pageVersion: plan.pageVersion,
    projectKey: plan.projectAssociation.projectKey,
    includedLenses: plan.includedLenses,
    totalItems: plan.validationSummary.totalItems,
    approvedCount: plan.validationSummary.approvedCount,
    createdCount: plan.validationSummary.createdCount,
    planStatus: plan.planStatus,
    generatedAt: plan.generatedAt,
    lastUpdatedAt: plan.lastUpdatedAt,
    provider: plan.provider,
    model: plan.model,
    isMock: plan.isMock,
  };
}

function assertSizeWithinKvsLimit(value: unknown, label: string): void {
  const byteLength = Buffer.byteLength(JSON.stringify(value), 'utf8');
  if (byteLength > MAX_LENS_KVS_VALUE_BYTES) {
    throw new DeliveryPlanStorageError(
      `${label} size (${byteLength} bytes) exceeds Forge KVS record limit (${MAX_LENS_KVS_VALUE_BYTES} bytes).`,
      false,
    );
  }
}

export function createDeliveryPlanRepository(
  kvsClient: KvsClient = defaultKvsClient,
): DeliveryPlanRepository {
  async function readHistory(pageId: string): Promise<DeliveryPlanHistoryEntry[]> {
    const key = buildLensKey(HISTORY_KEY_PREFIX, pageId);
    try {
      const raw = await kvsClient.get<unknown>(key);
      if (!Array.isArray(raw)) {
        return [];
      }
      return raw
        .map((item) => historyEntrySchema.safeParse(item))
        .filter((r) => r.success)
        .map((r) => r.data);
    } catch {
      return [];
    }
  }

  return {
    async getLatestByPageId(pageId: string) {
      const key = buildLensKey(LATEST_KEY_PREFIX, pageId);
      let raw: unknown;
      try {
        raw = await kvsClient.get<unknown>(key);
      } catch (error) {
        console.error('[DeliveryPlanRepository] Failed to read latest plan', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new DeliveryPlanStorageError(
          'Unable to read saved Jira delivery plan from Forge storage.',
          true,
        );
      }

      if (raw === undefined || raw === null) {
        return null;
      }

      const parsed = deliveryPlanDocumentSchema.safeParse(raw);
      if (!parsed.success) {
        console.warn('[DeliveryPlanRepository] Ignoring incompatible delivery plan record', {
          pageId,
        });
        return null;
      }
      return parsed.data as DeliveryPlanDocument;
    },

    async getVersion(pageId: string, deliveryPlanId: string) {
      const key = buildLensKey(VERSION_KEY_PREFIX, pageId, deliveryPlanId);
      let raw: unknown;
      try {
        raw = await kvsClient.get<unknown>(key);
      } catch {
        throw new DeliveryPlanStorageError(
          'Unable to read requested Jira delivery plan version from Forge storage.',
          true,
        );
      }
      if (!raw) return null;
      const parsed = deliveryPlanDocumentSchema.safeParse(raw);
      return parsed.success ? (parsed.data as DeliveryPlanDocument) : null;
    },

    async getHistoryByPageId(pageId: string) {
      return readHistory(pageId);
    },

    async save(plan: DeliveryPlanDocument) {
      const parsed = deliveryPlanDocumentSchema.safeParse(plan);
      if (!parsed.success) {
        throw new DeliveryPlanStorageError(
          'Delivery plan failed schema validation before persistence.',
          false,
        );
      }

      const latestKey = buildLensKey(LATEST_KEY_PREFIX, plan.pageId);
      const versionKey = buildLensKey(
        VERSION_KEY_PREFIX,
        plan.pageId,
        plan.deliveryPlanId,
      );
      const historyKey = buildLensKey(HISTORY_KEY_PREFIX, plan.pageId);

      const normalizedPlan = parsed.data as DeliveryPlanDocument;
      assertSizeWithinKvsLimit(normalizedPlan, 'Jira Delivery Plan');

      const existingHistory = await readHistory(plan.pageId);
      const entry = toHistoryEntry(normalizedPlan);
      const nextHistory = [
        entry,
        ...existingHistory.filter(
          (h) => h.deliveryPlanId !== normalizedPlan.deliveryPlanId,
        ),
      ].slice(0, MAX_LENS_HISTORY_ENTRIES);

      try {
        await kvsClient.set(versionKey, normalizedPlan);
        await kvsClient.set(latestKey, normalizedPlan);
        await kvsClient.set(historyKey, nextHistory);
      } catch (error) {
        console.error('[DeliveryPlanRepository] Failed to save delivery plan', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new DeliveryPlanStorageError(
          'Unable to save Jira delivery plan to Forge storage.',
          true,
        );
      }

      return nextHistory;
    },

    async getJobByPageId(pageId: string) {
      const key = buildLensKey(JOB_KEY_PREFIX, pageId);
      try {
        const raw = await kvsClient.get<unknown>(key);
        if (!isRecord(raw)) return null;
        if (
          typeof raw.jobRunId === 'string' &&
          typeof raw.pageId === 'string' &&
          typeof raw.pageVersion === 'number' &&
          Array.isArray(raw.includedLenses) &&
          typeof raw.status === 'string'
        ) {
          return raw as unknown as DeliveryPlanJobRecord;
        }
        return null;
      } catch {
        return null;
      }
    },

    async saveJob(job: DeliveryPlanJobRecord) {
      const key = buildLensKey(JOB_KEY_PREFIX, job.pageId);
      try {
        await kvsClient.set(key, job);
      } catch {
        throw new DeliveryPlanStorageError(
          'Unable to persist delivery plan generation job state.',
          true,
        );
      }
    },

    async getJobInput(jobRunId: string) {
      const key = buildLensKey(JOB_INPUT_KEY_PREFIX, jobRunId);
      try {
        const raw = await kvsClient.get<unknown>(key);
        if (!isRecord(raw) || !isRecord(raw.page)) {
          return null;
        }
        return raw as unknown as DeliveryPlanJobInput;
      } catch {
        return null;
      }
    },

    async saveJobInput(jobRunId: string, input: DeliveryPlanJobInput) {
      const key = buildLensKey(JOB_INPUT_KEY_PREFIX, jobRunId);
      assertSizeWithinKvsLimit(input, 'Delivery plan job input');
      try {
        await kvsClient.set(key, input);
      } catch {
        throw new DeliveryPlanStorageError(
          'Unable to persist queued delivery plan job input.',
          true,
        );
      }
    },

    async deleteJobInput(jobRunId: string) {
      const key = buildLensKey(JOB_INPUT_KEY_PREFIX, jobRunId);
      try {
        await kvsClient.delete(key);
      } catch {
        // Non-fatal cleanup
      }
    },
  };
}

export const deliveryPlanRepository = createDeliveryPlanRepository();
