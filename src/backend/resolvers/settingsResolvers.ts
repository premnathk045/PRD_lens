import { z } from 'zod';
import {
  DEFAULT_GEMINI_MODEL,
  normalizeSupportedGeminiModel,
  SUPPORTED_GEMINI_MODEL_OPTIONS,
  SUPPORTED_GEMINI_MODELS,
} from '../../shared/aiModels';
import {
  defaultAIProviderFactory,
  type AIProviderFactory,
} from '../ai/services/AIProviderFactory';
import {
  aiUsageRepository,
  AIUsageStorageError,
  type AIUsageRepository,
} from '../repositories/AIUsageRepository';
import {
  userSettingsRepository,
  UserSettingsStorageError,
  type UserSettingsRepository,
} from '../repositories/UserSettingsRepository';
import type {
  AiSettingsState,
  ForgeResolverContext,
  GetAiSettingsResult,
  GetAiUsageDashboardResult,
  SaveAiSettingsRequest,
  SaveAiSettingsResult,
} from '../types/index';

export interface SettingsResolverDependencies {
  userSettingsRepo?: UserSettingsRepository;
  aiUsageRepo?: AIUsageRepository;
  aiProviderFactory?: AIProviderFactory;
}

const saveAiSettingsPayloadSchema = z.object({
  model: z.string().trim().min(1),
});

function buildSettingsState(params: {
  factoryConfig: ReturnType<AIProviderFactory['getConfiguration']>;
  savedModel?: (typeof SUPPORTED_GEMINI_MODELS)[number] | null;
  updatedAt?: string;
  canPersist: boolean;
}): AiSettingsState {
  const envDefault =
    normalizeSupportedGeminiModel(params.factoryConfig.model) ??
    DEFAULT_GEMINI_MODEL;
  const selectedModel = params.savedModel ?? envDefault;

  return {
    providerId: params.factoryConfig.providerId,
    providerLabel: params.factoryConfig.isMock
      ? 'Local Mock Provider'
      : 'Google Gemini',
    isMock: params.factoryConfig.isMock,
    isApiKeyConfigured: params.factoryConfig.hasApiKey,
    selectedModel,
    defaultModel: DEFAULT_GEMINI_MODEL,
    isUsingDefault: !params.savedModel,
    canPersist: params.canPersist,
    ...(params.updatedAt ? { updatedAt: params.updatedAt } : {}),
    supportedModels: SUPPORTED_GEMINI_MODEL_OPTIONS,
  };
}

export async function resolveGetAiSettings(
  resolverContext?: ForgeResolverContext,
  deps: SettingsResolverDependencies = {},
): Promise<GetAiSettingsResult> {
  const userSettingsRepo = deps.userSettingsRepo ?? userSettingsRepository;
  const factory = deps.aiProviderFactory ?? defaultAIProviderFactory;
  const accountId = resolverContext?.accountId?.trim();

  try {
    const factoryConfig = factory.getConfiguration();
    const saved = accountId
      ? await userSettingsRepo.getByAccountId(accountId)
      : null;

    return {
      ok: true,
      settings: buildSettingsState({
        factoryConfig,
        savedModel: saved?.selectedGeminiModel ?? null,
        updatedAt: saved?.updatedAt,
        canPersist: Boolean(accountId),
      }),
    };
  } catch (error) {
    if (error instanceof UserSettingsStorageError) {
      return {
        ok: false,
        error: error.toAiSettingsError(),
      };
    }
    return {
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        message: 'Unable to load application AI settings.',
        retryable: true,
      },
    };
  }
}

export async function resolveSaveAiSettings(
  resolverContext: ForgeResolverContext | undefined,
  payload: SaveAiSettingsRequest | unknown,
  deps: SettingsResolverDependencies = {},
): Promise<SaveAiSettingsResult> {
  const userSettingsRepo = deps.userSettingsRepo ?? userSettingsRepository;
  const factory = deps.aiProviderFactory ?? defaultAIProviderFactory;
  const accountId = resolverContext?.accountId?.trim();

  if (!accountId) {
    return {
      ok: false,
      error: {
        code: 'MISSING_USER_CONTEXT',
        message:
          'Unable to identify the active Confluence user account to save personal settings.',
        retryable: false,
      },
    };
  }

  const parsed = saveAiSettingsPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_MODEL',
        message: `Select one of the supported Gemini models: ${SUPPORTED_GEMINI_MODELS.join(', ')}.`,
        retryable: false,
      },
    };
  }

  const validatedModel = normalizeSupportedGeminiModel(parsed.data.model);
  if (!validatedModel) {
    return {
      ok: false,
      error: {
        code: 'INVALID_MODEL',
        message: `Model "${parsed.data.model}" is not supported. Allowed models: ${SUPPORTED_GEMINI_MODELS.join(', ')}.`,
        retryable: false,
      },
    };
  }

  try {
    const saved = await userSettingsRepo.saveSelectedGeminiModel(
      accountId,
      validatedModel,
    );
    const factoryConfig = factory.getConfiguration();
    return {
      ok: true,
      settings: buildSettingsState({
        factoryConfig,
        savedModel: saved.selectedGeminiModel,
        updatedAt: saved.updatedAt,
        canPersist: true,
      }),
    };
  } catch (error) {
    if (error instanceof UserSettingsStorageError) {
      return {
        ok: false,
        error: error.toAiSettingsError(),
      };
    }
    return {
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        message: 'Unable to save application AI settings.',
        retryable: true,
      },
    };
  }
}

export async function resolveGetAiUsageDashboard(
  _resolverContext?: ForgeResolverContext,
  deps: SettingsResolverDependencies = {},
): Promise<GetAiUsageDashboardResult> {
  const usageRepo = deps.aiUsageRepo ?? aiUsageRepository;

  try {
    const usage = await usageRepo.getUsageDashboard();
    return {
      ok: true,
      usage,
    };
  } catch (error) {
    if (error instanceof AIUsageStorageError) {
      return {
        ok: false,
        error: {
          code: 'STORAGE_ERROR',
          message: error.message,
          retryable: true,
        },
      };
    }
    return {
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        message: 'Unable to load AI usage metrics from Forge storage.',
        retryable: true,
      },
    };
  }
}
