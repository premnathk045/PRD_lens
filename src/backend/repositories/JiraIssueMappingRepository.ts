import kvs from '@forge/kvs';
import { z } from 'zod';
import type {
  JiraError,
  StoredJiraIssueMappingRecord,
} from '../types/index';
import type { KvsClient } from './analysisRepository';
import { buildLensKey } from './lensStorageUtils';

const MAPPINGS_KEY_PREFIX = 'prd:jira:mappings:';

const defaultKvsClient: KvsClient = {
  get: <T>(key: string) => kvs.get<T>(key),
  set: <T>(key: string, value: T) => kvs.set<T>(key, value),
  delete: (key: string) => kvs.delete(key),
};

const specRefSchema = z.object({
  lens: z.enum(['engineering', 'design', 'qa']),
  specificationId: z.string().min(1),
  specificationVersion: z.number().optional(),
  itemIds: z.array(z.string()),
  sectionKeys: z.array(z.string()),
});

const mappingRecordSchema = z.object({
  workItemId: z.string().min(1),
  deliveryPlanId: z.string().min(1),
  pageId: z.string().min(1),
  jiraIssueId: z.string(),
  jiraIssueKey: z.string(),
  jiraProjectId: z.string().min(1),
  jiraProjectKey: z.string().min(1),
  jiraIssueUrl: z.string(),
  summary: z.string().min(1),
  issueTypeName: z.string().min(1),
  responsibleTeam: z.enum(['engineering', 'design', 'qa']),
  priority: z.enum(['critical', 'high', 'medium', 'low']),
  sourceRequirementIds: z.array(z.string()),
  sourceSpecRefs: z.array(specRefSchema),
  createdAt: z.string().min(1),
  lastRetrievedAt: z.string().optional(),
  mappingStatus: z.enum(['created', 'failed']),
  lastError: z.string().optional(),
  jiraStatus: z.string().optional(),
  jiraStatusCategory: z.string().optional(),
  jiraAssignee: z.string().optional(),
  jiraPriority: z.string().optional(),
  jiraUpdatedAt: z.string().optional(),
});

export class JiraIssueMappingStorageError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable = true) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'JiraIssueMappingStorageError';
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

export interface JiraIssueMappingRepository {
  listByPageId(pageId: string): Promise<StoredJiraIssueMappingRecord[]>;
  upsertMany(
    pageId: string,
    records: readonly StoredJiraIssueMappingRecord[],
  ): Promise<StoredJiraIssueMappingRecord[]>;
}

export function createJiraIssueMappingRepository(
  kvsClient: KvsClient = defaultKvsClient,
): JiraIssueMappingRepository {
  return {
    async listByPageId(pageId: string) {
      const key = buildLensKey(MAPPINGS_KEY_PREFIX, pageId);
      let raw: unknown;
      try {
        raw = await kvsClient.get<unknown>(key);
      } catch (error) {
        console.error('[JiraIssueMappingRepository] Failed to read mappings', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new JiraIssueMappingStorageError(
          'Unable to read Jira issue mappings from Forge storage.',
          true,
        );
      }

      if (!Array.isArray(raw)) {
        return [];
      }

      return raw
        .map((r) => mappingRecordSchema.safeParse(r))
        .filter((r) => r.success)
        .map((r) => r.data);
    },

    async upsertMany(
      pageId: string,
      records: readonly StoredJiraIssueMappingRecord[],
    ) {
      const key = buildLensKey(MAPPINGS_KEY_PREFIX, pageId);
      const existing = await this.listByPageId(pageId);
      const byCompoundKey = new Map<string, StoredJiraIssueMappingRecord>();

      for (const rec of existing) {
        byCompoundKey.set(`${rec.deliveryPlanId}:${rec.workItemId}`, rec);
      }

      for (const rec of records) {
        const parsed = mappingRecordSchema.safeParse(rec);
        if (!parsed.success) {
          throw new JiraIssueMappingStorageError(
            `Invalid Jira issue mapping record for ${rec.workItemId}.`,
            false,
          );
        }
        byCompoundKey.set(
          `${parsed.data.deliveryPlanId}:${parsed.data.workItemId}`,
          parsed.data,
        );
      }

      const merged = Array.from(byCompoundKey.values());
      try {
        await kvsClient.set(key, merged);
      } catch (error) {
        console.error('[JiraIssueMappingRepository] Failed to write mappings', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new JiraIssueMappingStorageError(
          'Unable to save Jira issue mappings to Forge storage.',
          true,
        );
      }

      return merged;
    },
  };
}

export const jiraIssueMappingRepository = createJiraIssueMappingRepository();
