import { defaultAIProviderFactory } from '../ai/services/AIProviderFactory';

/**
 * AI orchestration status module reporting active provider configuration.
 */
export interface AiService {
  getModuleStatus(): { configured: boolean; provider: string };
}

export const aiService: AiService = {
  getModuleStatus() {
    const config = defaultAIProviderFactory.getConfiguration();
    return {
      configured: config.hasApiKey || config.isMock,
      provider: `${config.providerId} (${config.model})`,
    };
  },
};
