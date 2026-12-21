import kvs from '@forge/kvs';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  jiraProjectEditedConfigSchema,
  legacyStoredBlueprintSchema,
} from '../schemas/jiraProjectCreationSchema';
import type {
  JiraError,
  StoredJiraProjectCreationRecord,
} from '../types/index';
import type { KvsClient } from './analysisRepository';
import {
  assertLensKvsSizeWithinLimit,
  buildLensKey,
  isRecord,
} from './lensStorageUtils';

const RECORD_KEY_PREFIX = 'prd:jira:project-creation:';
const LOCK_KEY_PREFIX = 'prd:jira:project-create-lock:';

const DEFAULT_LOCK_TTL_MS = 90_000;
export const MAX_PROJECT_CREATION_HISTORY_ENTRIES = 5;

const defaultKvsClient: KvsClient = {
  get: <T>(key: string) => kvs.get<T>(key),
  set: <T>(key: string, value: T) => kvs.set<T>(key, value),
  delete: (key: string) => kvs.delete(key),
};

export interface JiraProjectCreationLockRecord {
  lockId: string;
  pageId: string;
  action: 'create_project' | 'retry_setup';
  acquiredAt: string;
  expiresAt: string;
  actorAccountId?: string;
}

const jiraErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  retryable: z.boolean(),
  httpStatus: z.number().int().optional(),
  guidance: z.string().optional(),
});

const sourceStatusSchema = z.enum(['included', 'missing', 'stale', 'unapproved']);

/**
 * Accepts both current deterministic records and legacy pre-refactor blueprint
 * records so existing completed, partially configured, and draft records stay
 * intact without destructive migrations or AI calls.
 */
const storedRecordSchema = z.object({
  schemaVersion: z.literal('1.0'),
  pageId: z.string().min(1),
  pageTitle: z.string().min(1),
  spaceId: z.string().min(1),
  lifecycleStatus: z.enum([
    'not_started',
    'blueprint_generating',
    'blueprint_ready',
    'awaiting_review',
    'ready_to_create',
    'creating',
    'created',
    'partially_configured',
    'failed',
  ]),
  reviewStatus: z.enum([
    'not_reviewed',
    'in_review',
    'ready_to_create',
    'approved_and_created',
  ]),
  blueprintVersion: z.number().int().nonnegative().default(0),
  blueprint: legacyStoredBlueprintSchema.nullable().default(null),
  blueprintMetadata: z
    .object({
      blueprintVersion: z.number().int().positive(),
      generatedAt: z.string().min(1),
      sourcePageVersion: z.number().int().nonnegative(),
      extractionId: z.string().optional(),
      intelligenceAnalysisId: z.string().optional(),
      provider: z.enum(['gemini', 'mock']),
      model: z.string().min(1),
      isMock: z.boolean(),
      usage: z
        .object({
          inputTokens: z.number().optional(),
          outputTokens: z.number().optional(),
          totalTokens: z.number().optional(),
          thoughtsTokens: z.number().optional(),
        })
        .optional(),
      contextSummary: z.object({
        prdTitle: z.string(),
        prdVersion: z.number().int().nonnegative(),
        extraction: z.object({
          status: sourceStatusSchema,
          requirementCount: z.number().optional(),
          pageVersion: z.number().optional(),
        }),
        intelligence: z.object({
          status: sourceStatusSchema,
          findingCount: z.number().optional(),
        }),
        engineeringSpec: z.object({
          status: sourceStatusSchema,
          approvedClarificationsCount: z.number(),
        }),
        designSpec: z.object({
          status: sourceStatusSchema,
          approvedClarificationsCount: z.number(),
        }),
        qaSpec: z.object({
          status: sourceStatusSchema,
          approvedClarificationsCount: z.number(),
        }),
      }),
    })
    .nullable()
    .default(null),
  editedConfig: jiraProjectEditedConfigSchema.nullable().default(null),
  validationSnapshot: z
    .object({
      isValid: z.boolean(),
      canCreate: z.boolean(),
      hasAdminPermission: z.boolean(),
      keyChecked: z.boolean(),
      keyAvailable: z.boolean().nullable(),
      templateSupported: z.boolean(),
      existingAssociationDetected: z.boolean(),
      fieldIssues: z.array(
        z.object({
          field: z.string(),
          message: z.string(),
          severity: z.enum(['error', 'warning']),
        }),
      ),
      manualOnlyItems: z.array(z.string()),
      validatedAt: z.string(),
      configFingerprint: z.string(),
    })
    .nullable()
    .default(null),
  creationAttempt: z
    .object({
      attemptId: z.string().min(1),
      attemptedKey: z.string().min(1),
      attemptedName: z.string().min(1),
      startedAt: z.string().min(1),
      retryRequiresVerification: z.boolean(),
    })
    .nullable()
    .default(null),
  createdProject: z
    .object({
      id: z.string().min(1),
      key: z.string().min(1),
      name: z.string().min(1),
      webUrl: z.string().optional(),
      projectTypeKey: z.string().min(1),
      projectStyle: z.string().optional(),
      createdAt: z.string().min(1),
      verifiedAt: z.string().optional(),
    })
    .nullable()
    .default(null),
  componentResults: z
    .array(
      z.object({
        name: z.string(),
        description: z.string().optional(),
        status: z.enum(['created', 'already_existed', 'failed', 'manual_required']),
        componentId: z.string().optional(),
        error: z.string().optional(),
        reason: z.string().optional(),
      }),
    )
    .default([]),
  appliedLabels: z.array(z.string()).default([]),
  manualPendingItems: z.array(z.string()).default([]),
  lastError: jiraErrorSchema.nullable().default(null),
  history: z
    .array(
      z.object({
        blueprintVersion: z.number().int().positive(),
        generatedAt: z.string().min(1),
        sourcePageVersion: z.number().int().nonnegative(),
        suggestedKey: z.string().min(1),
        suggestedName: z.string().min(1),
        projectTypeKey: z.string().min(1),
        projectTemplateKey: z.string().min(1),
        provider: z.enum(['gemini', 'mock']),
        model: z.string().min(1),
        isMock: z.boolean(),
      }),
    )
    .default([]),
  updatedAt: z.string().min(1),
});

export class JiraProjectCreationStorageError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable = true) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'JiraProjectCreationStorageError';
    this.retryable = retryable;
  }

  toJiraError(): JiraError {
    return {
      code: 'STORAGE_ERROR',
      message: this.message,
      retryable: this.retryable,
    };
  }
}

export interface JiraProjectCreationRepository {
  getByPageId(pageId: string): Promise<StoredJiraProjectCreationRecord | null>;
  save(record: StoredJiraProjectCreationRecord): Promise<void>;
  getActiveLock(pageId: string): Promise<JiraProjectCreationLockRecord | null>;
  acquireLock(params: {
    pageId: string;
    action: 'create_project' | 'retry_setup';
    actorAccountId?: string;
    ttlMs?: number;
  }): Promise<JiraProjectCreationLockRecord | null>;
  releaseLock(pageId: string, lockId: string): Promise<void>;
}

export function createJiraProjectCreationRepository(
  kvsClient: KvsClient = defaultKvsClient,
): JiraProjectCreationRepository {
  return {
    async getByPageId(pageId: string) {
      const key = buildLensKey(RECORD_KEY_PREFIX, pageId);
      let raw: unknown;
      try {
        raw = await kvsClient.get<unknown>(key);
      } catch (error) {
        console.error(
          '[JiraProjectCreationRepository] Failed to read record from KVS',
          { errorName: error instanceof Error ? error.name : 'UnknownError' },
        );
        throw new JiraProjectCreationStorageError(
          'Unable to retrieve saved Jira project creation record from Forge storage.',
          true,
        );
      }
      if (raw === undefined || raw === null) {
        return null;
      }
      const parsed = storedRecordSchema.safeParse(raw);
      if (!parsed.success) {
        console.warn(
          '[JiraProjectCreationRepository] Ignoring incompatible creation record',
          { pageId },
        );
        return null;
      }
      return parsed.data as StoredJiraProjectCreationRecord;
    },

    async save(record: StoredJiraProjectCreationRecord) {
      const key = buildLensKey(RECORD_KEY_PREFIX, record.pageId);
      const boundedRecord: StoredJiraProjectCreationRecord = {
        ...record,
        history: record.history.slice(0, MAX_PROJECT_CREATION_HISTORY_ENTRIES),
      };
      const parsed = storedRecordSchema.safeParse(boundedRecord);
      if (!parsed.success) {
        throw new JiraProjectCreationStorageError(
          `Jira project creation record failed validation before save: ${parsed.error.issues[0]?.message ?? 'invalid'}`,
          false,
        );
      }
      assertLensKvsSizeWithinLimit(
        parsed.data,
        'Jira project creation record',
      );
      try {
        await kvsClient.set(key, parsed.data);
      } catch (error) {
        console.error(
          '[JiraProjectCreationRepository] Failed to write record to KVS',
          { errorName: error instanceof Error ? error.name : 'UnknownError' },
        );
        throw new JiraProjectCreationStorageError(
          'Unable to save Jira project creation record to Forge storage.',
          true,
        );
      }
    },

    async getActiveLock(pageId: string) {
      const key = buildLensKey(LOCK_KEY_PREFIX, pageId);
      try {
        const raw = await kvsClient.get<unknown>(key);
        if (!isRecord(raw)) return null;
        if (
          typeof raw.lockId !== 'string' ||
          typeof raw.expiresAt !== 'string'
        ) {
          return null;
        }
        const expiresMs = Date.parse(raw.expiresAt);
        if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
          return null;
        }
        return raw as unknown as JiraProjectCreationLockRecord;
      } catch {
        return null;
      }
    },

    async acquireLock(params) {
      const existing = await this.getActiveLock(params.pageId);
      if (existing) {
        return null;
      }
      const key = buildLensKey(LOCK_KEY_PREFIX, params.pageId);
      const nowMs = Date.now();
      const ttlMs = params.ttlMs ?? DEFAULT_LOCK_TTL_MS;
      const lock: JiraProjectCreationLockRecord = {
        lockId: randomUUID(),
        pageId: params.pageId,
        action: params.action,
        acquiredAt: new Date(nowMs).toISOString(),
        expiresAt: new Date(nowMs + ttlMs).toISOString(),
        ...(params.actorAccountId
          ? { actorAccountId: params.actorAccountId }
          : {}),
      };
      try {
        await kvsClient.set(key, lock);
        // Re-read to reduce races when two invocations arrive close together.
        const verify = await kvsClient.get<unknown>(key);
        if (!isRecord(verify) || verify.lockId !== lock.lockId) {
          return null;
        }
        return lock;
      } catch {
        return null;
      }
    },

    async releaseLock(pageId: string, lockId: string) {
      const key = buildLensKey(LOCK_KEY_PREFIX, pageId);
      try {
        const raw = await kvsClient.get<unknown>(key);
        if (isRecord(raw) && raw.lockId === lockId) {
          await kvsClient.delete(key);
        }
      } catch {
        // TTL guarantees lock expiry
      }
    },
  };
}

export const jiraProjectCreationRepository =
  createJiraProjectCreationRepository();
