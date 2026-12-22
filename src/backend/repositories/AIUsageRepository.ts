import {
  getAiFeatureLabel,
  type AiFeatureId,
} from '../../shared/aiModels';
import type {
  AiUsageBreakdownEntry,
  AiUsageCounters,
  AiUsageDashboardData,
  AiUsagePeriodSummary,
  AiUsageRecentEvent,
  ExtractionUsageMetadata,
} from '../../shared/types';
import type { KvsClient } from './analysisRepository';
import {
  assertLensKvsSizeWithinLimit,
  defaultLensKvsClient,
  isRecord,
} from './lensStorageUtils';

export const AI_USAGE_LEDGER_KEY = 'ai:usage:ledger-v1' as const;
const AI_USAGE_SCHEMA_VERSION = '1.0' as const;
const MAX_STORED_MONTHS = 24;
const MAX_RECENT_EVENTS = 20;
const MAX_RECENT_REQUEST_KEYS = 100;

export interface RecordAiUsageEventInput {
  requestKey?: string;
  timestamp?: string;
  feature: AiFeatureId | string;
  model: string;
  success: boolean;
  errorCode?: string;
  usage?: ExtractionUsageMetadata;
}

interface StoredMonthlyBucket {
  monthId: string;
  totals: AiUsageCounters;
  byModel: Record<string, AiUsageCounters>;
  byFeature: Record<string, AiUsageCounters>;
}

interface StoredAiUsageLedger {
  schemaVersion: typeof AI_USAGE_SCHEMA_VERSION;
  updatedAt?: string;
  archivedTotals: AiUsageCounters;
  archivedByModel: Record<string, AiUsageCounters>;
  archivedByFeature: Record<string, AiUsageCounters>;
  months: Record<string, StoredMonthlyBucket>;
  recentEvents: AiUsageRecentEvent[];
  recentRequestKeys: string[];
}

export class AIUsageStorageError extends Error {
  readonly code = 'STORAGE_ERROR' as const;
  readonly retryable = true;

  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'AIUsageStorageError';
  }
}

export function createEmptyUsageCounters(): AiUsageCounters {
  return {
    totalRequests: 0,
    successfulRequests: 0,
    failedRequests: 0,
    requestsWithTokenMetadata: 0,
    requestsWithoutTokenMetadata: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    thoughtsTokens: 0,
  };
}

function toSafeCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : 0;
}

function normalizeCounters(raw: unknown): AiUsageCounters {
  if (!isRecord(raw)) {
    return createEmptyUsageCounters();
  }
  return {
    totalRequests: toSafeCount(raw.totalRequests),
    successfulRequests: toSafeCount(raw.successfulRequests),
    failedRequests: toSafeCount(raw.failedRequests),
    requestsWithTokenMetadata: toSafeCount(raw.requestsWithTokenMetadata),
    requestsWithoutTokenMetadata: toSafeCount(raw.requestsWithoutTokenMetadata),
    inputTokens: toSafeCount(raw.inputTokens),
    outputTokens: toSafeCount(raw.outputTokens),
    totalTokens: toSafeCount(raw.totalTokens),
    thoughtsTokens: toSafeCount(raw.thoughtsTokens),
  };
}

function normalizeCountersMap(raw: unknown): Record<string, AiUsageCounters> {
  if (!isRecord(raw)) {
    return {};
  }
  const result: Record<string, AiUsageCounters> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.trim()) {
      result[k] = normalizeCounters(v);
    }
  }
  return result;
}

function addCounters(target: AiUsageCounters, delta: AiUsageCounters): void {
  target.totalRequests += delta.totalRequests;
  target.successfulRequests += delta.successfulRequests;
  target.failedRequests += delta.failedRequests;
  target.requestsWithTokenMetadata += delta.requestsWithTokenMetadata;
  target.requestsWithoutTokenMetadata += delta.requestsWithoutTokenMetadata;
  target.inputTokens += delta.inputTokens;
  target.outputTokens += delta.outputTokens;
  target.totalTokens += delta.totalTokens;
  target.thoughtsTokens += delta.thoughtsTokens;
}

function mergeCountersMaps(
  target: Record<string, AiUsageCounters>,
  source: Record<string, AiUsageCounters>,
): void {
  for (const [key, counters] of Object.entries(source)) {
    if (!target[key]) {
      target[key] = createEmptyUsageCounters();
    }
    addCounters(target[key], counters);
  }
}

export function getUtcMonthId(isoOrDate: string | Date = new Date()): string {
  const date =
    isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const year = validDate.getUTCFullYear();
  const month = String(validDate.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function formatMonthLabel(monthId: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthId);
  if (!match) {
    return monthId;
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const date = new Date(Date.UTC(year, monthIndex, 1));
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function hasReportedTokenCounts(
  usage: ExtractionUsageMetadata | undefined,
): boolean {
  if (!usage) {
    return false;
  }
  return (
    (typeof usage.inputTokens === 'number' && Number.isFinite(usage.inputTokens)) ||
    (typeof usage.outputTokens === 'number' && Number.isFinite(usage.outputTokens)) ||
    (typeof usage.totalTokens === 'number' && Number.isFinite(usage.totalTokens)) ||
    (typeof usage.thoughtsTokens === 'number' && Number.isFinite(usage.thoughtsTokens))
  );
}

function applyEventToCounters(
  counters: AiUsageCounters,
  event: RecordAiUsageEventInput,
  tokenMetadataAvailable: boolean,
): void {
  counters.totalRequests += 1;
  if (event.success) {
    counters.successfulRequests += 1;
  } else {
    counters.failedRequests += 1;
  }

  if (tokenMetadataAvailable && event.usage) {
    counters.requestsWithTokenMetadata += 1;
    const input = toSafeCount(event.usage.inputTokens);
    const output = toSafeCount(event.usage.outputTokens);
    const thoughts = toSafeCount(event.usage.thoughtsTokens);
    const total =
      typeof event.usage.totalTokens === 'number' &&
      Number.isFinite(event.usage.totalTokens) &&
      event.usage.totalTokens >= 0
        ? event.usage.totalTokens
        : input + output;
    counters.inputTokens += input;
    counters.outputTokens += output;
    counters.totalTokens += total;
    counters.thoughtsTokens += thoughts;
  } else {
    counters.requestsWithoutTokenMetadata += 1;
  }
}

function createEmptyLedger(): StoredAiUsageLedger {
  return {
    schemaVersion: AI_USAGE_SCHEMA_VERSION,
    archivedTotals: createEmptyUsageCounters(),
    archivedByModel: {},
    archivedByFeature: {},
    months: {},
    recentEvents: [],
    recentRequestKeys: [],
  };
}

function parseLedger(raw: unknown): StoredAiUsageLedger {
  if (!isRecord(raw) || raw.schemaVersion !== AI_USAGE_SCHEMA_VERSION) {
    return createEmptyLedger();
  }

  const months: Record<string, StoredMonthlyBucket> = {};
  if (isRecord(raw.months)) {
    for (const [monthId, bucket] of Object.entries(raw.months)) {
      if (!/^\d{4}-\d{2}$/.test(monthId) || !isRecord(bucket)) {
        continue;
      }
      months[monthId] = {
        monthId,
        totals: normalizeCounters(bucket.totals),
        byModel: normalizeCountersMap(bucket.byModel),
        byFeature: normalizeCountersMap(bucket.byFeature),
      };
    }
  }

  const recentEvents: AiUsageRecentEvent[] = Array.isArray(raw.recentEvents)
    ? raw.recentEvents
        .filter((e): e is Record<string, unknown> => isRecord(e))
        .filter(
          (e) =>
            typeof e.timestamp === 'string' &&
            typeof e.feature === 'string' &&
            typeof e.model === 'string' &&
            typeof e.success === 'boolean' &&
            typeof e.tokenMetadataAvailable === 'boolean',
        )
        .slice(0, MAX_RECENT_EVENTS)
        .map((e) => ({
          timestamp: e.timestamp as string,
          feature: e.feature as string,
          model: e.model as string,
          success: e.success as boolean,
          tokenMetadataAvailable: e.tokenMetadataAvailable as boolean,
          ...(typeof e.errorCode === 'string' ? { errorCode: e.errorCode } : {}),
          ...(typeof e.inputTokens === 'number'
            ? { inputTokens: e.inputTokens }
            : {}),
          ...(typeof e.outputTokens === 'number'
            ? { outputTokens: e.outputTokens }
            : {}),
          ...(typeof e.totalTokens === 'number'
            ? { totalTokens: e.totalTokens }
            : {}),
          ...(typeof e.thoughtsTokens === 'number'
            ? { thoughtsTokens: e.thoughtsTokens }
            : {}),
        }))
    : [];

  const recentRequestKeys = Array.isArray(raw.recentRequestKeys)
    ? raw.recentRequestKeys
        .filter((k): k is string => typeof k === 'string' && k.length > 0)
        .slice(-MAX_RECENT_REQUEST_KEYS)
    : [];

  return {
    schemaVersion: AI_USAGE_SCHEMA_VERSION,
    ...(typeof raw.updatedAt === 'string' ? { updatedAt: raw.updatedAt } : {}),
    archivedTotals: normalizeCounters(raw.archivedTotals),
    archivedByModel: normalizeCountersMap(raw.archivedByModel),
    archivedByFeature: normalizeCountersMap(raw.archivedByFeature),
    months,
    recentEvents,
    recentRequestKeys,
  };
}

function toBreakdownList(
  map: Record<string, AiUsageCounters>,
  labelResolver: (key: string) => string,
): AiUsageBreakdownEntry[] {
  return Object.entries(map)
    .map(([key, counters]) => ({
      key,
      label: labelResolver(key),
      ...counters,
    }))
    .sort((a, b) => {
      if (b.totalTokens !== a.totalTokens) {
        return b.totalTokens - a.totalTokens;
      }
      if (b.totalRequests !== a.totalRequests) {
        return b.totalRequests - a.totalRequests;
      }
      return a.label.localeCompare(b.label);
    });
}

function pruneOldMonths(ledger: StoredAiUsageLedger): void {
  const monthKeys = Object.keys(ledger.months).sort();
  while (monthKeys.length > MAX_STORED_MONTHS) {
    const oldestKey = monthKeys.shift();
    if (!oldestKey) {
      break;
    }
    const oldest = ledger.months[oldestKey];
    if (oldest) {
      addCounters(ledger.archivedTotals, oldest.totals);
      mergeCountersMaps(ledger.archivedByModel, oldest.byModel);
      mergeCountersMaps(ledger.archivedByFeature, oldest.byFeature);
      delete ledger.months[oldestKey];
    }
  }
}

export interface AIUsageRepository {
  recordUsageEvent(event: RecordAiUsageEventInput): Promise<{ recorded: boolean }>;
  getUsageDashboard(nowDate?: Date): Promise<AiUsageDashboardData>;
}

export function createAIUsageRepository(
  kvsClient: KvsClient = defaultLensKvsClient,
): AIUsageRepository {
  return {
    async recordUsageEvent(
      event: RecordAiUsageEventInput,
    ): Promise<{ recorded: boolean }> {
      const timestamp = event.timestamp ?? new Date().toISOString();
      const monthId = getUtcMonthId(timestamp);
      const modelKey = event.model.trim() || 'unknown';
      const featureKey = String(event.feature).trim() || 'unknown';
      const requestKey = event.requestKey?.trim();

      let raw: unknown;
      try {
        raw = await kvsClient.get<unknown>(AI_USAGE_LEDGER_KEY);
      } catch (error) {
        console.error('[AIUsageRepository] Failed to read usage ledger', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        return { recorded: false };
      }

      const ledger = parseLedger(raw);
      if (requestKey && ledger.recentRequestKeys.includes(requestKey)) {
        return { recorded: false };
      }

      const tokenMetadataAvailable = hasReportedTokenCounts(event.usage);

      let bucket = ledger.months[monthId];
      if (!bucket) {
        bucket = {
          monthId,
          totals: createEmptyUsageCounters(),
          byModel: {},
          byFeature: {},
        };
        ledger.months[monthId] = bucket;
      }

      applyEventToCounters(bucket.totals, event, tokenMetadataAvailable);

      if (!bucket.byModel[modelKey]) {
        bucket.byModel[modelKey] = createEmptyUsageCounters();
      }
      applyEventToCounters(bucket.byModel[modelKey], event, tokenMetadataAvailable);

      if (!bucket.byFeature[featureKey]) {
        bucket.byFeature[featureKey] = createEmptyUsageCounters();
      }
      applyEventToCounters(
        bucket.byFeature[featureKey],
        event,
        tokenMetadataAvailable,
      );

      const recentEntry: AiUsageRecentEvent = {
        timestamp,
        feature: featureKey,
        model: modelKey,
        success: event.success,
        tokenMetadataAvailable,
        ...(!event.success && event.errorCode
          ? { errorCode: event.errorCode }
          : {}),
        ...(tokenMetadataAvailable && event.usage
          ? {
              ...(typeof event.usage.inputTokens === 'number'
                ? { inputTokens: event.usage.inputTokens }
                : {}),
              ...(typeof event.usage.outputTokens === 'number'
                ? { outputTokens: event.usage.outputTokens }
                : {}),
              ...(typeof event.usage.totalTokens === 'number'
                ? { totalTokens: event.usage.totalTokens }
                : typeof event.usage.inputTokens === 'number' ||
                    typeof event.usage.outputTokens === 'number'
                  ? {
                      totalTokens:
                        toSafeCount(event.usage.inputTokens) +
                        toSafeCount(event.usage.outputTokens),
                    }
                  : {}),
              ...(typeof event.usage.thoughtsTokens === 'number'
                ? { thoughtsTokens: event.usage.thoughtsTokens }
                : {}),
            }
          : {}),
      };

      ledger.recentEvents = [recentEntry, ...ledger.recentEvents].slice(
        0,
        MAX_RECENT_EVENTS,
      );

      if (requestKey) {
        ledger.recentRequestKeys = [
          ...ledger.recentRequestKeys,
          requestKey,
        ].slice(-MAX_RECENT_REQUEST_KEYS);
      }

      ledger.updatedAt = timestamp;
      pruneOldMonths(ledger);

      try {
        assertLensKvsSizeWithinLimit(ledger, 'AI usage ledger');
        await kvsClient.set(AI_USAGE_LEDGER_KEY, ledger);
        return { recorded: true };
      } catch (error) {
        console.error('[AIUsageRepository] Failed to persist usage ledger', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        return { recorded: false };
      }
    },

    async getUsageDashboard(
      nowDate: Date = new Date(),
    ): Promise<AiUsageDashboardData> {
      const currentMonthId = getUtcMonthId(nowDate);
      let raw: unknown;
      try {
        raw = await kvsClient.get<unknown>(AI_USAGE_LEDGER_KEY);
      } catch (error) {
        console.error('[AIUsageRepository] Failed to load usage ledger', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new AIUsageStorageError(
          'Unable to load AI usage metrics from Forge storage.',
        );
      }

      const ledger = parseLedger(raw);
      const allTimeTotals = normalizeCounters(ledger.archivedTotals);
      const allTimeByModel = normalizeCountersMap(ledger.archivedByModel);
      const allTimeByFeature = normalizeCountersMap(ledger.archivedByFeature);

      const monthIds = Array.from(
        new Set([currentMonthId, ...Object.keys(ledger.months)]),
      ).sort((a, b) => b.localeCompare(a));

      const months: AiUsagePeriodSummary[] = monthIds.map((monthId) => {
        const bucket = ledger.months[monthId];
        if (!bucket) {
          return {
            periodId: monthId,
            label: `${formatMonthLabel(monthId)} (UTC)`,
            totals: createEmptyUsageCounters(),
            byModel: [],
            byFeature: [],
          };
        }
        addCounters(allTimeTotals, bucket.totals);
        mergeCountersMaps(allTimeByModel, bucket.byModel);
        mergeCountersMaps(allTimeByFeature, bucket.byFeature);
        return {
          periodId: monthId,
          label: `${formatMonthLabel(monthId)} (UTC)`,
          totals: bucket.totals,
          byModel: toBreakdownList(bucket.byModel, (k) => k),
          byFeature: toBreakdownList(bucket.byFeature, getAiFeatureLabel),
        };
      });

      const allTime: AiUsagePeriodSummary = {
        periodId: 'all-time',
        label: 'All time',
        totals: allTimeTotals,
        byModel: toBreakdownList(allTimeByModel, (k) => k),
        byFeature: toBreakdownList(allTimeByFeature, getAiFeatureLabel),
      };

      return {
        schemaVersion: AI_USAGE_SCHEMA_VERSION,
        currentMonthId,
        ...(ledger.updatedAt ? { updatedAt: ledger.updatedAt } : {}),
        allTime,
        months,
        recentEvents: ledger.recentEvents,
      };
    },
  };
}

export const aiUsageRepository = createAIUsageRepository();
