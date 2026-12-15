import kvs from '@forge/kvs';
import type {
  ConfluencePublicationStatus,
  EngineeringReviewStatus,
} from '../../shared/types';
import type { KvsClient } from './analysisRepository';

const META_KEY_PREFIX = 'prd:meta:';

const defaultMetaKvsClient: KvsClient = {
  get: <T>(key: string) => kvs.get<T>(key),
  set: <T>(key: string, value: T) => kvs.set<T>(key, value),
  delete: (key: string) => kvs.delete(key),
};

export interface StoredPrdMetadata {
  schemaVersion: '1.0';
  pageId: string;
  pageTitle?: string;
  spaceId?: string;
  hasSavedAnalysis: boolean;
  requirementCount?: number;
  analyzedPageVersion?: number;
  analyzedAt?: string;
  findingCount?: number;
  intelligenceGeneratedAt?: string;
  engineeringReviewStatus?: EngineeringReviewStatus;
  engineeringUpdatedAt?: string;
  designReviewStatus?: EngineeringReviewStatus;
  designUpdatedAt?: string;
  qaReviewStatus?: EngineeringReviewStatus;
  qaUpdatedAt?: string;
  publicationStatus?: ConfluencePublicationStatus;
  publicationUpdatedAt?: string;
  designPublicationStatus?: ConfluencePublicationStatus;
  designPublicationUpdatedAt?: string;
  qaPublicationStatus?: ConfluencePublicationStatus;
  qaPublicationUpdatedAt?: string;
  lastActivityAt?: string;
}

export type PrdMetadataPatch = Partial<
  Omit<StoredPrdMetadata, 'schemaVersion' | 'pageId'>
>;

export interface PrdMetadataRepository {
  getByPageId(pageId: string): Promise<StoredPrdMetadata | null>;
  save(metadata: StoredPrdMetadata): Promise<void>;
  upsertPatch(pageId: string, patch: PrdMetadataPatch): Promise<void>;
}

function buildMetaKey(pageId: string): string {
  const sanitized = pageId.trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!sanitized) {
    throw new Error('Cannot build PRD metadata key for empty pageId.');
  }
  return `${META_KEY_PREFIX}${sanitized}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidStoredPrdMetadata(value: unknown): value is StoredPrdMetadata {
  return (
    isRecord(value) &&
    value.schemaVersion === '1.0' &&
    typeof value.pageId === 'string' &&
    value.pageId.length > 0 &&
    typeof value.hasSavedAnalysis === 'boolean'
  );
}

function computeLastActivityAt(meta: StoredPrdMetadata): string | undefined {
  const timestamps = [
    meta.analyzedAt,
    meta.intelligenceGeneratedAt,
    meta.engineeringUpdatedAt,
    meta.designUpdatedAt,
    meta.qaUpdatedAt,
    meta.publicationUpdatedAt,
    meta.designPublicationUpdatedAt,
    meta.qaPublicationUpdatedAt,
  ].filter((t): t is string => Boolean(t));

  if (timestamps.length === 0) {
    return undefined;
  }
  timestamps.sort((a, b) => Date.parse(b) - Date.parse(a));
  return timestamps[0];
}

export function createPrdMetadataRepository(
  kvsClient: KvsClient = defaultMetaKvsClient,
): PrdMetadataRepository {
  return {
    async getByPageId(pageId: string): Promise<StoredPrdMetadata | null> {
      try {
        const key = buildMetaKey(pageId);
        const raw = await kvsClient.get<unknown>(key);
        return isValidStoredPrdMetadata(raw) ? raw : null;
      } catch {
        return null;
      }
    },

    async save(metadata: StoredPrdMetadata): Promise<void> {
      const key = buildMetaKey(metadata.pageId);
      const lastActivityAt = computeLastActivityAt(metadata);
      await kvsClient.set(key, {
        ...metadata,
        ...(lastActivityAt ? { lastActivityAt } : {}),
      });
    },

    async upsertPatch(pageId: string, patch: PrdMetadataPatch): Promise<void> {
      try {
        const key = buildMetaKey(pageId);
        const existingRaw = await kvsClient.get<unknown>(key);
        const base: StoredPrdMetadata = isValidStoredPrdMetadata(existingRaw)
          ? existingRaw
          : {
              schemaVersion: '1.0',
              pageId,
              hasSavedAnalysis: false,
            };
        const merged: StoredPrdMetadata = {
          ...base,
          ...patch,
          schemaVersion: '1.0',
          pageId,
        };
        const lastActivityAt = computeLastActivityAt(merged);
        if (lastActivityAt) {
          merged.lastActivityAt = lastActivityAt;
        }
        await kvsClient.set(key, merged);
      } catch {
        // Metadata index is derived from authoritative records; never fail primary writes.
      }
    },
  };
}

export const prdMetadataRepository = createPrdMetadataRepository();
