import kvs from '@forge/kvs';
import { z } from 'zod';
import type { JiraError, StoredJiraProjectAssociation } from '../types/index';
import type { KvsClient } from './analysisRepository';

const JIRA_PROJECT_KEY_PREFIX = 'prd:jira:project:';

const defaultKvsClient: KvsClient = {
  get: <T>(key: string) => kvs.get<T>(key),
  set: <T>(key: string, value: T) => kvs.set<T>(key, value),
  delete: (key: string) => kvs.delete(key),
};

const issueTypeInfoSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  subtask: z.boolean(),
  hierarchyLevel: z.number().optional(),
  iconUrl: z.string().optional(),
});

const issueTypeMappingEntrySchema = z.object({
  kind: z.enum(['epic', 'story', 'task', 'subtask']),
  issueTypeId: z.string().nullable(),
  issueTypeName: z.string().nullable(),
  subtask: z.boolean(),
  hierarchyLevel: z.number().optional(),
  supported: z.boolean(),
  suggestionSource: z.enum([
    'exact_default',
    'hierarchy_fallback',
    'manual',
    'unsupported',
  ]),
  limitationReason: z.string().optional(),
  alternativeKind: z.enum(['epic', 'story', 'task', 'subtask']).optional(),
});

const storedJiraProjectAssociationSchema = z.object({
  schemaVersion: z.literal('1.0'),
  pageId: z.string().min(1),
  pageTitle: z.string().min(1),
  spaceId: z.string().min(1),
  cloudId: z.string().optional(),
  siteUrl: z.string().min(1),
  siteName: z.string().optional(),
  projectId: z.string().min(1),
  projectKey: z.string().min(1),
  projectName: z.string().min(1),
  projectTypeKey: z.string().min(1),
  projectStyle: z.string().optional(),
  projectWebUrl: z.string().optional(),
  issueTypeMappings: z.object({
    epic: issueTypeMappingEntrySchema,
    story: issueTypeMappingEntrySchema,
    task: issueTypeMappingEntrySchema,
    subtask: issueTypeMappingEntrySchema,
  }),
  availableIssueTypes: z.array(issueTypeInfoSchema),
  acceptanceCriteriaFieldKey: z.string().optional(),
  acceptanceCriteriaFieldName: z.string().optional(),
  defaultLabels: z.array(z.string()).optional(),
  permissionsSnapshot: z.object({
    browseProjects: z.boolean(),
    createIssues: z.boolean(),
    editIssues: z.boolean(),
    linkIssues: z.boolean(),
    checkedAt: z.string().min(1),
  }),
  warnings: z.array(z.string()),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  lastVerifiedAt: z.string().min(1),
});

export class JiraProjectStorageError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable = true) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'JiraProjectStorageError';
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

export interface JiraProjectRepository {
  getByPageId(pageId: string): Promise<StoredJiraProjectAssociation | null>;
  save(association: StoredJiraProjectAssociation): Promise<void>;
  deleteByPageId(pageId: string): Promise<boolean>;
}

function buildKey(pageId: string): string {
  const sanitized = pageId.trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!sanitized) {
    throw new JiraProjectStorageError(
      'Cannot build Jira project association key for empty page ID.',
      false,
    );
  }
  return `${JIRA_PROJECT_KEY_PREFIX}${sanitized}`;
}

export function createJiraProjectRepository(
  kvsClient: KvsClient = defaultKvsClient,
): JiraProjectRepository {
  return {
    async getByPageId(
      pageId: string,
    ): Promise<StoredJiraProjectAssociation | null> {
      const key = buildKey(pageId);
      let raw: unknown;
      try {
        raw = await kvsClient.get<unknown>(key);
      } catch (error) {
        console.error('[JiraProjectRepository] Failed to read from Forge KVS', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new JiraProjectStorageError(
          'Unable to retrieve saved Jira project association from Forge storage.',
          true,
        );
      }

      if (raw === undefined || raw === null) {
        return null;
      }

      const parsed = storedJiraProjectAssociationSchema.safeParse(raw);
      if (!parsed.success) {
        console.warn(
          '[JiraProjectRepository] Ignoring incompatible Jira project association record',
          { pageId },
        );
        return null;
      }

      return parsed.data as StoredJiraProjectAssociation;
    },

    async save(association: StoredJiraProjectAssociation): Promise<void> {
      const key = buildKey(association.pageId);
      const parsed = storedJiraProjectAssociationSchema.safeParse(association);
      if (!parsed.success) {
        throw new JiraProjectStorageError(
          'Jira project association failed schema validation before persistence.',
          false,
        );
      }

      try {
        await kvsClient.set(key, parsed.data);
      } catch (error) {
        console.error('[JiraProjectRepository] Failed to write to Forge KVS', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new JiraProjectStorageError(
          'Unable to save Jira project association to Forge storage.',
          true,
        );
      }
    },

    async deleteByPageId(pageId: string): Promise<boolean> {
      const key = buildKey(pageId);
      try {
        const existing = await kvsClient.get<unknown>(key);
        if (existing === undefined || existing === null) {
          return false;
        }
        await kvsClient.delete(key);
        return true;
      } catch (error) {
        console.error('[JiraProjectRepository] Failed to delete from Forge KVS', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new JiraProjectStorageError(
          'Unable to remove Jira project association from Forge storage.',
          true,
        );
      }
    },
  };
}

export const jiraProjectRepository = createJiraProjectRepository();
