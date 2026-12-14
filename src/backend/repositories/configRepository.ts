/**
 * Configuration & storage status repository module backed by `@forge/kvs`.
 */
export interface ConfigRepository {
  getModuleStatus(): { configured: boolean; storageBackend: string };
}

export const configRepository: ConfigRepository = {
  getModuleStatus() {
    return {
      configured: true,
      storageBackend: '@forge/kvs',
    };
  },
};
