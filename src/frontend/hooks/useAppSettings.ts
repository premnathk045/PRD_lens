import { useCallback, useEffect, useState } from 'react';
import {
  fetchAiSettings,
  fetchAiUsageDashboard,
  saveAiSettings,
} from '../services/forgeBridgeService';
import type {
  AiSettingsError,
  AiSettingsState,
  AiUsageDashboardData,
  SupportedGeminiModelId,
} from '../types';

export interface UseAppSettingsOptions {
  enabled?: boolean;
  onNotify?: (params: {
    appearance: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
  }) => void;
}

export function useAppSettings(options: UseAppSettingsOptions = {}) {
  const { enabled = true, onNotify } = options;

  const [settings, setSettings] = useState<AiSettingsState | null>(null);
  const [usage, setUsage] = useState<AiUsageDashboardData | null>(null);
  const [isLoadingSettings, setIsLoadingSettings] = useState(false);
  const [isLoadingUsage, setIsLoadingUsage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState<AiSettingsError | null>(
    null,
  );
  const [usageError, setUsageError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<AiSettingsError | null>(null);

  const loadSettings = useCallback(async () => {
    setIsLoadingSettings(true);
    setSettingsError(null);
    try {
      const res = await fetchAiSettings();
      if (!res.ok) {
        setSettingsError(res.error);
        return;
      }
      setSettings(res.settings);
    } finally {
      setIsLoadingSettings(false);
    }
  }, []);

  const loadUsage = useCallback(async () => {
    setIsLoadingUsage(true);
    setUsageError(null);
    try {
      const res = await fetchAiUsageDashboard();
      if (!res.ok) {
        setUsageError(res.error.message);
        return;
      }
      setUsage(res.usage);
    } finally {
      setIsLoadingUsage(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    await Promise.all([loadSettings(), loadUsage()]);
  }, [loadSettings, loadUsage]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    void loadAll();
  }, [enabled, loadAll]);

  const updateModel = useCallback(
    async (model: SupportedGeminiModelId): Promise<boolean> => {
      setIsSaving(true);
      setSaveError(null);
      try {
        const res = await saveAiSettings({ model });
        if (!res.ok) {
          setSaveError(res.error);
          onNotify?.({
            appearance: 'error',
            title: 'Could not save AI model setting',
            description: res.error.message,
          });
          return false;
        }
        setSettings(res.settings);
        onNotify?.({
          appearance: 'success',
          title: 'AI model preference saved',
          description: `New AI workflows will use ${res.settings.selectedModel}.`,
        });
        return true;
      } finally {
        setIsSaving(false);
      }
    },
    [onNotify],
  );

  return {
    settings,
    usage,
    isLoadingSettings,
    isLoadingUsage,
    isSaving,
    settingsError,
    usageError,
    saveError,
    loadSettings,
    loadUsage,
    loadAll,
    updateModel,
    clearSaveError: () => setSaveError(null),
  };
}
