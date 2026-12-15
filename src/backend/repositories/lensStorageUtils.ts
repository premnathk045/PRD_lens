import kvs from '@forge/kvs';
import { randomUUID } from 'node:crypto';
import type {
  ClarificationApprovalStatus,
  EngineeringClarification,
  EngineeringReviewStatus,
  EngineeringSpecError,
  EngineeringSpecErrorCode,
  EngineeringSpecJobRecord,
} from '../types/index';
import type { KvsClient } from './analysisRepository';

export const MAX_LENS_KVS_VALUE_BYTES = 120 * 1024;
export const MAX_LENS_HISTORY_ENTRIES = 10;

export const defaultLensKvsClient: KvsClient = {
  get: <T>(key: string) => kvs.get<T>(key),
  set: <T>(key: string, value: T) => kvs.set<T>(key, value),
  delete: (key: string) => kvs.delete(key),
};

export class LensStorageError extends Error {
  readonly code: EngineeringSpecErrorCode;
  readonly retryable: boolean;

  constructor(
    message: string,
    retryable = true,
    code: EngineeringSpecErrorCode = 'STORAGE_ERROR',
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'LensStorageError';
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

export interface OffloadedLensSpecEnvelope<TRecord> {
  __offloadedOriginal: true;
  originalKey: string;
  recordWithoutOriginal: Omit<TRecord, 'originalSpecification'>;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sanitizeLensKeySegment(segment: string): string {
  const sanitized = segment.trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!sanitized) {
    throw new LensStorageError(
      'Cannot build storage key for empty identifier.',
      false,
    );
  }
  return sanitized;
}

export function buildLensKey(prefix: string, ...segments: string[]): string {
  const key = `${prefix}${segments.map(sanitizeLensKeySegment).join(':')}`;
  if (key.length > 500) {
    throw new LensStorageError(
      'Identifier exceeds Forge KVS key length limit.',
      false,
    );
  }
  return key;
}

export function isOffloadedLensEnvelope(
  value: unknown,
): value is OffloadedLensSpecEnvelope<unknown> {
  return (
    isRecord(value) &&
    value.__offloadedOriginal === true &&
    typeof value.originalKey === 'string' &&
    isRecord(value.recordWithoutOriginal)
  );
}

export function assertLensKvsSizeWithinLimit(
  value: unknown,
  label: string,
): void {
  const byteLength = Buffer.byteLength(JSON.stringify(value), 'utf8');
  if (byteLength > MAX_LENS_KVS_VALUE_BYTES) {
    throw new LensStorageError(
      `${label} size (${byteLength} bytes) exceeds Forge KVS record limit (${MAX_LENS_KVS_VALUE_BYTES} bytes).`,
      false,
    );
  }
}

export function isValidLensJobRecord(
  value: unknown,
): value is EngineeringSpecJobRecord {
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

export async function readOffloadableRecord<
  TRecord extends {
    originalSpecification: TDoc;
    editedSpecification: TDoc;
    originalSpecificationOffloaded?: boolean;
  },
  TDoc,
>(params: {
  kvsClient: KvsClient;
  key: string;
  validator: (raw: unknown) => { ok: true; data: TRecord } | { ok: false };
  label: string;
  includeOriginal?: boolean;
}): Promise<TRecord | null> {
  const includeOriginal = params.includeOriginal ?? true;
  let raw: unknown;
  try {
    raw = await params.kvsClient.get<unknown>(params.key);
  } catch (error) {
    console.error(`[${params.label}] Failed to read from Forge KVS`, {
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    throw new LensStorageError(
      `Unable to read saved ${params.label} from Forge storage.`,
      true,
    );
  }

  if (raw === undefined || raw === null) {
    return null;
  }

  let hydrated: unknown = raw;
  let offloadedWithoutOriginal = false;
  if (isOffloadedLensEnvelope(raw)) {
    if (includeOriginal) {
      try {
        const original = await params.kvsClient.get<unknown>(raw.originalKey);
        if (!original) {
          return null;
        }
        hydrated = {
          ...raw.recordWithoutOriginal,
          originalSpecification: original,
        };
      } catch {
        throw new LensStorageError(
          `Unable to read companion original ${params.label} snapshot from Forge storage.`,
          true,
        );
      }
    } else {
      hydrated = {
        ...raw.recordWithoutOriginal,
        originalSpecification: (
          raw.recordWithoutOriginal as Record<string, unknown>
        ).editedSpecification,
      };
      offloadedWithoutOriginal = true;
    }
  }

  const parsed = params.validator(hydrated);
  if (!parsed.ok) {
    console.warn(`[${params.label}] Ignoring incompatible stored record`, {
      key: params.key,
    });
    return null;
  }

  if (offloadedWithoutOriginal) {
    return {
      ...parsed.data,
      originalSpecification: undefined as unknown as TDoc,
      originalSpecificationOffloaded: true,
    };
  }

  return parsed.data;
}

export async function readOffloadedOriginal<TDoc>(params: {
  kvsClient: KvsClient;
  key: string;
  origKeyPrefix: string;
  pageId: string;
  specificationId: string;
  extractInline: (raw: unknown) => TDoc | null;
  validateOriginal: (raw: unknown) => { ok: true; data: TDoc } | { ok: false };
  label: string;
}): Promise<TDoc | null> {
  let raw: unknown;
  try {
    raw = await params.kvsClient.get<unknown>(params.key);
  } catch {
    throw new LensStorageError(
      `Unable to read saved ${params.label} from Forge storage.`,
      true,
    );
  }
  if (raw === undefined || raw === null) {
    return null;
  }
  if (isOffloadedLensEnvelope(raw)) {
    let original: unknown;
    try {
      original = await params.kvsClient.get<unknown>(raw.originalKey);
    } catch {
      throw new LensStorageError(
        `Unable to read companion original ${params.label} snapshot from Forge storage.`,
        true,
      );
    }
    if (!original) {
      return null;
    }
    const parsed = params.validateOriginal(original);
    return parsed.ok ? parsed.data : null;
  }
  const inline = params.extractInline(raw);
  if (!inline) {
    return null;
  }
  const parsed = params.validateOriginal(inline);
  return parsed.ok ? parsed.data : null;
}

export async function writeOffloadableRecord<
  TRecord extends {
    specificationId: string;
    pageId: string;
    originalSpecification: TDoc;
    originalSpecificationOffloaded?: boolean;
  },
  TDoc,
>(params: {
  kvsClient: KvsClient;
  key: string;
  origKeyPrefix: string;
  record: TRecord;
  label: string;
}): Promise<void> {
  const {
    originalSpecificationOffloaded: isOffloaded,
    originalSpecification: origSpec,
    ...cleanRecord
  } = params.record;

  if (isOffloaded || !origSpec) {
    const originalKey = buildLensKey(
      params.origKeyPrefix,
      params.record.pageId,
      params.record.specificationId,
    );
    const envelope: OffloadedLensSpecEnvelope<TRecord> = {
      __offloadedOriginal: true,
      originalKey,
      recordWithoutOriginal: cleanRecord as Omit<TRecord, 'originalSpecification'>,
    };
    assertLensKvsSizeWithinLimit(envelope, `Edited ${params.label}`);
    await params.kvsClient.set(params.key, envelope);
    return;
  }

  const recordToMeasure = {
    ...cleanRecord,
    originalSpecification: origSpec,
  };
  const byteLength = Buffer.byteLength(JSON.stringify(recordToMeasure), 'utf8');
  if (byteLength <= MAX_LENS_KVS_VALUE_BYTES) {
    await params.kvsClient.set(params.key, recordToMeasure);
    return;
  }

  const originalKey = buildLensKey(
    params.origKeyPrefix,
    params.record.pageId,
    params.record.specificationId,
  );
  assertLensKvsSizeWithinLimit(origSpec, `Original ${params.label}`);
  await params.kvsClient.set(originalKey, origSpec);

  const envelope: OffloadedLensSpecEnvelope<TRecord> = {
    __offloadedOriginal: true,
    originalKey,
    recordWithoutOriginal: cleanRecord as Omit<TRecord, 'originalSpecification'>,
  };
  assertLensKvsSizeWithinLimit(envelope, `Edited ${params.label}`);
  await params.kvsClient.set(params.key, envelope);
}

export function buildUpdatedClarificationsList(params: {
  existing: EngineeringClarification[];
  clarificationId?: string;
  title: string;
  question: string;
  answer: string;
  approvalStatus: ClarificationApprovalStatus;
  relatedRequirementIds: string[];
  relatedFindingIds: string[];
  actorAccountId?: string;
  now: string;
}): EngineeringClarification[] {
  const existingIdx = params.clarificationId
    ? params.existing.findIndex((c) => c.id === params.clarificationId)
    : -1;

  if (params.clarificationId && existingIdx === -1) {
    throw new LensStorageError(
      `Clarification "${params.clarificationId}" was not found.`,
      false,
      'ITEM_NOT_FOUND',
    );
  }

  const next = [...params.existing];
  const prev = existingIdx >= 0 ? next[existingIdx] : undefined;
  const id = params.clarificationId ?? `CLR-${randomUUID().slice(0, 8)}`;

  const updated: EngineeringClarification = {
    id,
    title: params.title.trim(),
    question: params.question.trim(),
    answer: params.answer.trim(),
    approvalStatus: params.approvalStatus,
    relatedRequirementIds: Array.from(
      new Set(params.relatedRequirementIds.map((s) => s.trim()).filter(Boolean)),
    ),
    relatedFindingIds: Array.from(
      new Set(params.relatedFindingIds.map((s) => s.trim()).filter(Boolean)),
    ),
    createdAt: prev?.createdAt ?? params.now,
    updatedAt: params.now,
    ...(prev?.authorAccountId ?? params.actorAccountId
      ? { authorAccountId: prev?.authorAccountId ?? params.actorAccountId }
      : {}),
    ...(params.approvalStatus === 'approved'
      ? {
          approvedAt:
            prev?.approvalStatus === 'approved' && prev.approvedAt
              ? prev.approvedAt
              : params.now,
          ...(params.actorAccountId
            ? { approvedByAccountId: params.actorAccountId }
            : prev?.approvedByAccountId
              ? { approvedByAccountId: prev.approvedByAccountId }
              : {}),
        }
      : {}),
    ...(prev?.carriedOverFromSpecId
      ? { carriedOverFromSpecId: prev.carriedOverFromSpecId }
      : {}),
  };

  if (existingIdx >= 0) {
    next[existingIdx] = updated;
  } else {
    next.push(updated);
  }

  return next;
}

export function buildUpdatedReviewMetadata(params: {
  status: EngineeringReviewStatus;
  reviewNotes?: string;
  actorAccountId?: string;
  now: string;
}) {
  const trimmedNotes = params.reviewNotes?.trim();
  return {
    status: params.status,
    lastModifiedAt: params.now,
    ...(params.actorAccountId
      ? { lastModifiedByAccountId: params.actorAccountId }
      : {}),
    ...(params.status === 'approved'
      ? {
          approvedAt: params.now,
          ...(params.actorAccountId
            ? { approvedByAccountId: params.actorAccountId }
            : {}),
        }
      : {}),
    ...(trimmedNotes ? { reviewNotes: trimmedNotes } : {}),
  };
}
