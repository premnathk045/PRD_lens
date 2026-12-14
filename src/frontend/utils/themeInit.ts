let initialized = false;

/**
 * Synchronizes Atlassian Design System tokens with the active Confluence
 * light/dark theme inside Forge, falling back to `@atlaskit/tokens` auto mode
 * when running in standalone browser preview.
 */
export function initAtlassianTheme(): void {
  if (initialized || typeof window === 'undefined') {
    return;
  }
  initialized = true;

  void (async () => {
    try {
      const { view } = await import('@forge/bridge');
      await Promise.race([
        view.theme.enable(),
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error('Theme enable timeout')), 1500);
        }),
      ]);
    } catch {
      const { setGlobalTheme } = await import(
        '@atlaskit/tokens/set-global-theme'
      );
      await setGlobalTheme({
        colorMode: 'auto',
        light: 'light',
        dark: 'dark',
        spacing: 'spacing',
        typography: 'typography',
      }).catch(() => undefined);
    }
  })();
}
