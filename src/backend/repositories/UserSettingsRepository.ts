import {
  DEFAULT_GEMINI_MODEL,
  normalizeSupportedGeminiModel,
  type SupportedGeminiModelId,
} from '../../shared/aiModels';
import type { AiSettingsError, AiSettingsErrorCode } from '../../shared/types';
import type { KvsClient } from './analysisRepository';
import {
  buildLensKey,
  defaultLensKvsClient,
  isRecord,
} from './lensStorageUtils';

const USER_SETTINGS_KEY_PREFIX = 'settings:user:';
const USER_SETTINGS_SCHEMA_VERSION = '1.0' as const;

export interface StoredUserSettings {
  schemaVersion: typeof USER_SETTINGS_SCHEMA_VERSION;
  accountId: string;
  selectedGeminiModel: SupportedGeminiModelId;
  updatedAt: string;
}

export class UserSettingsStorageError extends Error {
  readonly code: AiSettingsErrorCode;
  readonly retryable: boolean;

  constructor(
    code: AiSettingsErrorCode,
    message: string,
    retryable = code === 'STORAGE_ERROR',
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'UserSettingsStorageError';
    this.code = code;
    this.retryable = retryable;
  }

  toAiSettingsError(): AiSettingsError {
    return {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
    };
  }
}

function parseStoredUserSettings(
  raw: unknown,
  expectedAccountId: string,
): StoredUserSettings | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (raw.schemaVersion !== USER_SETTINGS_SCHEMA_VERSION) {
    return null;
  }
  if (
    typeof raw.accountId !== 'string' ||
    raw.accountId.trim() !== expectedAccountId
  ) {
    return null;
  }
  const model = normalizeSupportedGeminiModel(raw.selectedGeminiModel);
  if (!model) {
    return null;
  }
  if (typeof raw.updatedAt !== 'string' || !raw.updatedAt.trim()) {
    return null;
  }
  return {
    schemaVersion: USER_SETTINGS_SCHEMA_VERSION,
    accountId: expectedAccountId,
    selectedGeminiModel: model,
    updatedAt: raw.updatedAt,
  };
}

export interface UserSettingsRepository {
  getByAccountId(accountId?: string): Promise<StoredUserSettings | null>;
  getEffectiveGeminiModel(
    accountId?: string,
    fallbackEnvModel?: string,
  ): Promise<SupportedGeminiModelId>;
  saveSelectedGeminiModel(
    accountId: string | undefined,
    model: unknown,
    nowIso?: string,
  ): Promise<StoredUserSettings>;
}

export function createUserSettingsRepository(
  kvsClient: KvsClient = defaultLensKvsClient,
): UserSettingsRepository {
  return {
    async getByAccountId(
      accountId?: string,
    ): Promise<StoredUserSettings | null> {
      const normalizedAccountId = accountId?.trim();
      if (!normalizedAccountId) {
        return null;
      }

      const key = buildLensKey(USER_SETTINGS_KEY_PREFIX, normalizedAccountId);
      let raw: unknown;
      try {
        raw = await kvsClient.get<unknown>(key);
      } catch (error) {
        console.error('[UserSettingsRepository] Failed to read user settings', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new UserSettingsStorageError(
          'STORAGE_ERROR',
          'Unable to read your saved application settings from Forge storage.',
          true,
        );
      }

      if (raw === undefined || raw === null) {
        return null;
      }

      const parsed = parseStoredUserSettings(raw, normalizedAccountId);
      if (!parsed) {
        console.warn(
          '[UserSettingsRepository] Ignoring incompatible user settings record',
          { key },
        );
        return null;
      }
      return parsed;
    },

    async getEffectiveGeminiModel(
      accountId?: string,
      fallbackEnvModel?: string,
    ): Promise<SupportedGeminiModelId> {
      try {
        const saved = await this.getByAccountId(accountId);
        if (saved) {
          return saved.selectedGeminiModel;
        }
      } catch (error) {
        console.warn(
          '[UserSettingsRepository] Falling back to default Gemini model after read failure',
          {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
        );
      }
      return (
        normalizeSupportedGeminiModel(fallbackEnvModel) ?? DEFAULT_GEMINI_MODEL
      );
    },

    async saveSelectedGeminiModel(
      accountId: string | undefined,
      model: unknown,
      nowIso = new Date().toISOString(),
    ): Promise<StoredUserSettings> {
      const normalizedAccountId = accountId?.trim();
      if (!normalizedAccountId) {
        throw new UserSettingsStorageError(
          'MISSING_USER_CONTEXT',
          'Unable to identify the active Confluence user account to save personal settings.',
          false,
        );
      }

      const validatedModel = normalizeSupportedGeminiModel(model);
      if (!validatedModel) {
        throw new UserSettingsStorageError(
          'INVALID_MODEL',
          'Selected AI model is not in the supported Gemini model allowlist.',
          false,
        );
      }

      const record: StoredUserSettings = {
        schemaVersion: USER_SETTINGS_SCHEMA_VERSION,
        accountId: normalizedAccountId,
        selectedGeminiModel: validatedModel,
        updatedAt: nowIso,
      };

      const key = buildLensKey(USER_SETTINGS_KEY_PREFIX, normalizedAccountId);
      try {
        await kvsClient.set(key, record);
      } catch (error) {
        console.error('[UserSettingsRepository] Failed to save user settings', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        throw new UserSettingsStorageError(
          'STORAGE_ERROR',
          'Unable to save your application settings to Forge storage. Please try again.',
          true,
        );
      }

      return record;
    },
  };
}

export const userSettingsRepository = createUserSettingsRepository();
