/**
 * Central catalog and allowlist for external AI models and workflow features.
 */

export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash' as const;
export const GEMINI_FLASH_LITE_MODEL = 'gemini-3.5-flash-lite' as const;

export const SUPPORTED_GEMINI_MODELS = [
  DEFAULT_GEMINI_MODEL,
  GEMINI_FLASH_LITE_MODEL,
] as const;

export type SupportedGeminiModelId = (typeof SUPPORTED_GEMINI_MODELS)[number];

export interface SupportedAiModelOption {
  id: SupportedGeminiModelId;
  label: string;
  tierLabel: string;
  description: string;
  isDefault: boolean;
}

export const SUPPORTED_GEMINI_MODEL_OPTIONS: ReadonlyArray<SupportedAiModelOption> =
  [
    {
      id: DEFAULT_GEMINI_MODEL,
      label: 'gemini-3.8-flash',
      tierLabel: 'Default',
      description:
        'Balanced Gemini Flash model recommended for PRD extraction, intelligence analysis, team specifications, and delivery planning.',
      isDefault: true,
    },
    {
      id: GEMINI_FLASH_LITE_MODEL,
      label: 'gemini-3.5-flash-lite',
      tierLabel: 'Lightweight',
      description:
        'Faster, lightweight Gemini Flash Lite alternative optimized for lower-latency structured processing.',
      isDefault: false,
    },
  ];

export function isSupportedGeminiModel(
  value: unknown,
): value is SupportedGeminiModelId {
  return (
    typeof value === 'string' &&
    (SUPPORTED_GEMINI_MODELS as readonly string[]).includes(value.trim())
  );
}

export function normalizeSupportedGeminiModel(
  value: unknown,
): SupportedGeminiModelId | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return isSupportedGeminiModel(trimmed) ? trimmed : null;
}

export const AI_FEATURE_IDS = [
  'requirements_extraction',
  'requirements_intelligence',
  'engineering_spec',
  'design_spec',
  'qa_spec',
  'delivery_plan',
  'jira_change_impact',
] as const;

export type AiFeatureId = (typeof AI_FEATURE_IDS)[number];

export const AI_FEATURE_LABELS: Record<AiFeatureId, string> = {
  requirements_extraction: 'Requirements Extraction',
  requirements_intelligence: 'Requirements Intelligence',
  engineering_spec: 'Engineering Lens',
  design_spec: 'Design Lens',
  qa_spec: 'QA Lens',
  delivery_plan: 'Jira Delivery Planning',
  jira_change_impact: 'Jira Change Impact',
};

export function getAiFeatureLabel(feature: string): string {
  if (feature in AI_FEATURE_LABELS) {
    return AI_FEATURE_LABELS[feature as AiFeatureId];
  }
  return feature;
}
