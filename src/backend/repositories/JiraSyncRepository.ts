import kvs from '@forge/kvs';
import { z } from 'zod';
import type {
  JiraError,
  JiraSyncRecord,
  StoredJiraChangeImpactSnapshot,
} from '../types/index';
import type { KvsClient } from './analysisRepository';
import { buildLensKey } from './lensStorageUtils';

const IMPACT_KEY_PREFIX = 'prd:jira:impact:';
const SYNC_HISTORY_KEY_PREFIX = 'prd:jira:sync-history:';
const MAX_SYNC_HISTORY = 30;

const defaultKvsClient: KvsClient = {
  get: <T>(key: string) => kvs.get<T>(key),
  set: <T>(key: string, value: T) => kvs.set<T>(key, value),
  delete: (key: string) => kvs.delete(key),
};

const proposalSchema = z.object({
  proposalId: z.string().min(1),
  jiraIssueId: z.string().min(1),
  jiraIssueKey: z.string().min(1),
  jiraIssueUrl: z.string(),
  workItemId: z.string().min(1),
  currentJiraSummary: z.string().min(1),
  currentJiraStatus: z.string().optional(),
  currentJiraStatusCategory: z.string().optional(),
  currentJiraDescriptionPreview: z.string().optional(),
  currentJiraUpdatedAt: z.string().optional(),
  isActiveOrTerminalState: z.boolean(),
  activeStateWarning: z.string().optional(),
  linkedRequirementIds: z.array(z.string()),
  whatChanged: z.string().min(1),
  whyAffected: z.string().min(1),
  proposedSummary: z.string().min(1),
  proposedDescription: z.string().min(1),
  proposedAcceptanceCriteria: z.array(z.string()),
  aiRationale: z.string().min(1),
  confidence: z.enum(['high', 'medium', 'low']),
  reviewStatus: z.enum([
    'pending_review',
    'approved',
    'rejected',
    'applied',
    'conflict',
    'failed',
  ]),
  decidedAt: z.string().optional(),
  appliedAt: z.string().optional(),
  failureDetails: z.string().optional(),
  lastRetrievedAt: z.string().min(1),
});

const snapshotSchema = z.object({
  schemaVersion: z.literal('1.0'),
  snapshotId: z.string().min(1),
  pageId: z.string().min(1),
  pageTitle: z.string().min(1),
  deliveryPlanId: z.string().min(1),
  baselinePageVersion: z.number().int().nonnegative(),
  currentPageVersion: z.number().int().nonnegative(),
  hasSourceChanges: z.boolean(),
  sourceChanges: z.array(
    z.object({
      sourceType: z.enum([
        'prd',
        'extraction',
        'intelligence',
        'engineering',
        'design',
        'qa',
      ]),
      description: z.string().min(1),
      previousRef: z.string().optional(),
      currentRef: z.string().optional(),
    }),
  ),
  affectedRequirementIds: z.array(z.string()),
  proposals: z.array(proposalSchema),
  analyzedAt: z.string().min(1),
  provider: z.enum(['gemini', 'mock']).optional(),
  model: z.string().optional(),
  isMock: z.boolean().optional(),
});

const syncRecordSchema = z.object({
  syncRecordId: z.string().min(1),
  proposalId: z.string().min(1),
  jiraIssueId: z.string().min(1),
  jiraIssueKey: z.string().min(1),
  jiraIssueUrl: z.string().optional(),
  sourceRequirementIds: z.array(z.string()),
  previousSnapshot: z.object({
    summary: z.string().min(1),
    status: z.string().optional(),
    updatedAt: z.string().optional(),
  }),
  proposedChanges: z.object({
    summary: z.string().min(1),
    description: z.string().min(1),
    acceptanceCriteria: z.array(z.string()),
  }),
  userApprovalStatus: z.enum(['approved', 'rejected']),
  appliedResult: z.enum(['applied', 'rejected', 'conflict', 'failed']),
  timestamp: z.string().min(1),
  failureDetails: z.string().optional(),
});

export class JiraSyncStorageError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable = true) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'JiraSyncStorageError';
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

export interface JiraSyncRepository {
  getImpactSnapshot(
    pageId: string,
  ): Promise<StoredJiraChangeImpactSnapshot | null>;
  saveImpactSnapshot(snapshot: StoredJiraChangeImpactSnapshot): Promise<void>;
  getSyncHistory(pageId: string): Promise<JiraSyncRecord[]>;
  appendSyncRecords(
    pageId: string,
    records: readonly JiraSyncRecord[],
  ): Promise<JiraSyncRecord[]>;
}

export function createJiraSyncRepository(
  kvsClient: KvsClient = defaultKvsClient,
): JiraSyncRepository {
  return {
    async getImpactSnapshot(pageId: string) {
      const key = buildLensKey(IMPACT_KEY_PREFIX, pageId);
      try {
        const raw = await kvsClient.get<unknown>(key);
        if (!raw) return null;
        const parsed = snapshotSchema.safeParse(raw);
        return parsed.success ? parsed.data : null;
      } catch {
        throw new JiraSyncStorageError(
          'Unable to read change impact snapshot from Forge storage.',
        );
      }
    },

    async saveImpactSnapshot(snapshot: StoredJiraChangeImpactSnapshot) {
      const key = buildLensKey(IMPACT_KEY_PREFIX, snapshot.pageId);
      const parsed = snapshotSchema.safeParse(snapshot);
      if (!parsed.success) {
        throw new JiraSyncStorageError(
          'Change impact snapshot failed validation before persistence.',
          false,
        );
      }
      try {
        await kvsClient.set(key, parsed.data);
      } catch {
        throw new JiraSyncStorageError(
          'Unable to save change impact snapshot to Forge storage.',
        );
      }
    },

    async getSyncHistory(pageId: string) {
      const key = buildLensKey(SYNC_HISTORY_KEY_PREFIX, pageId);
      try {
        const raw = await kvsClient.get<unknown>(key);
        if (!Array.isArray(raw)) return [];
        return raw
          .map((r) => syncRecordSchema.safeParse(r))
          .filter((r) => r.success)
          .map((r) => r.data);
      } catch {
        return [];
      }
    },

    async appendSyncRecords(pageId: string, records: readonly JiraSyncRecord[]) {
      const key = buildLensKey(SYNC_HISTORY_KEY_PREFIX, pageId);
      const existing = await this.getSyncHistory(pageId);
      const validated = records
        .map((r) => syncRecordSchema.safeParse(r))
        .filter((r) => r.success)
        .map((r) => r.data);
      const next = [...validated, ...existing].slice(0, MAX_SYNC_HISTORY);
      try {
        await kvsClient.set(key, next);
      } catch {
        throw new JiraSyncStorageError(
          'Unable to persist Jira synchronization history.',
        );
      }
      return next;
    },
  };
}

export const jiraSyncRepository = createJiraSyncRepository();
