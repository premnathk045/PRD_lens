import type { WorkspaceSectionId } from '../types';

export type AppViewId = 'welcome' | 'workspace' | 'help' | 'settings';

export const VALID_APP_VIEWS: readonly AppViewId[] = [
  'welcome',
  'workspace',
  'help',
  'settings',
] as const;

export const WELCOME_ONBOARDING_STORAGE_KEY =
  'prd_lenses_welcome_seen_v1' as const;

export const VALID_WORKSPACE_SECTIONS: readonly WorkspaceSectionId[] = [
  'overview',
  'current-prd',
  'requirements',
  'intelligence',
  'execution-map',
  'team-lenses',
  'publications',
  'jira',
] as const;

export interface WorkspaceRouteState {
  pageId: string | null;
  section: WorkspaceSectionId;
}

export interface AppRouteState extends WorkspaceRouteState {
  view: AppViewId;
}

export function isValidAppView(
  value: string | null | undefined,
): value is AppViewId {
  if (!value) {
    return false;
  }
  return (VALID_APP_VIEWS as readonly string[]).includes(value);
}

export function isValidWorkspaceSection(
  value: string | null | undefined,
): value is WorkspaceSectionId {
  if (!value) {
    return false;
  }
  return (VALID_WORKSPACE_SECTIONS as readonly string[]).includes(value);
}

function extractQueryString(location: {
  pathname?: string;
  search?: string;
}): string {
  let queryString = location.search ?? '';
  if (!queryString && location.pathname && location.pathname.includes('?')) {
    queryString = location.pathname.slice(location.pathname.indexOf('?'));
  }
  return queryString;
}

export function parseAppView(location: {
  pathname?: string;
  search?: string;
}): AppViewId | null {
  const params = new URLSearchParams(extractQueryString(location));
  const rawView = params.get('view')?.trim() ?? '';
  return isValidAppView(rawView) ? rawView : null;
}

export function parseWorkspaceLocation(location: {
  pathname?: string;
  search?: string;
}): WorkspaceRouteState {
  const params = new URLSearchParams(extractQueryString(location));
  const rawPageId = params.get('pageId')?.trim() ?? '';
  const pageId = rawPageId.length > 0 ? rawPageId : null;
  const rawSection = params.get('section')?.trim() ?? '';
  const section: WorkspaceSectionId = isValidWorkspaceSection(rawSection)
    ? rawSection
    : 'overview';

  return {
    pageId,
    section,
  };
}

export function hasCompletedWelcomeOnboarding(
  storage?: Pick<Storage, 'getItem'> | null,
): boolean {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) {
      return false;
    }
    return target.getItem(WELCOME_ONBOARDING_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markWelcomeOnboardingSeen(
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    target?.setItem(WELCOME_ONBOARDING_STORAGE_KEY, '1');
  } catch {
    // Ignore storage restrictions in sandboxed iframes or SSR.
  }
}

export function resolveInitialAppRoute(
  location: { pathname?: string; search?: string },
  options?: { hasSeenWelcome?: boolean },
): AppRouteState {
  const workspace = parseWorkspaceLocation(location);
  const explicitView = parseAppView(location);

  let view: AppViewId;
  if (explicitView) {
    view = explicitView;
  } else if (workspace.pageId) {
    view = 'workspace';
  } else {
    view = options?.hasSeenWelcome ? 'workspace' : 'welcome';
  }

  return {
    view,
    pageId: workspace.pageId,
    section: workspace.section,
  };
}

export function buildWorkspaceSearch(
  pageId: string | null,
  section: WorkspaceSectionId = 'overview',
): string {
  const params = new URLSearchParams();
  if (pageId && pageId.trim().length > 0) {
    params.set('pageId', pageId.trim());
    if (section !== 'overview') {
      params.set('section', section);
    }
  } else if (section !== 'overview') {
    params.set('section', section);
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

export function buildAppRouteSearch(state: AppRouteState): string {
  const params = new URLSearchParams();
  const normalizedPageId =
    state.pageId && state.pageId.trim().length > 0 ? state.pageId.trim() : null;

  if (
    state.view === 'welcome' ||
    state.view === 'help' ||
    state.view === 'settings'
  ) {
    params.set('view', state.view);
    if (normalizedPageId) {
      params.set('pageId', normalizedPageId);
      if (state.section !== 'overview') {
        params.set('section', state.section);
      }
    }
  } else if (normalizedPageId) {
    return buildWorkspaceSearch(normalizedPageId, state.section);
  } else {
    params.set('view', 'workspace');
  }

  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

export function buildGlobalPageModulePath(
  pageId?: string | null,
  section: WorkspaceSectionId = 'overview',
): string {
  return buildWorkspaceSearch(pageId ?? null, section);
}

export interface WorkspaceHistoryAdapter {
  isForgeHost: boolean;
  getState: () => WorkspaceRouteState;
  getAppState: (options?: { hasSeenWelcome?: boolean }) => AppRouteState;
  navigate: (
    next: WorkspaceRouteState,
    options?: { replace?: boolean },
  ) => void;
  navigateApp: (
    next: AppRouteState,
    options?: { replace?: boolean },
  ) => void;
  subscribe: (listener: (next: WorkspaceRouteState) => void) => () => void;
  subscribeApp: (
    listener: (next: AppRouteState) => void,
    options?: { hasSeenWelcome?: boolean },
  ) => () => void;
}

export async function createWorkspaceHistoryAdapter(
  createForgeHistory?: () => Promise<{
    location: { pathname?: string; search?: string };
    push: (descriptor: { pathname?: string; search?: string }) => void;
    replace: (descriptor: { pathname?: string; search?: string }) => void;
    listen: (
      listener: (location: { pathname?: string; search?: string }) => void,
    ) => () => void;
  }>,
): Promise<WorkspaceHistoryAdapter> {
  try {
    if (!createForgeHistory) {
      throw new Error('Forge bridge history provider unavailable');
    }
    const forgeHistory = await createForgeHistory();
    const basePathname = forgeHistory.location.pathname || '/';

    const navigateSearch = (
      search: string,
      options?: { replace?: boolean },
    ) => {
      const currentSearch = forgeHistory.location.search ?? '';
      if (currentSearch === search) {
        return;
      }
      const descriptor = {
        pathname: forgeHistory.location.pathname || basePathname,
        search,
      };
      if (options?.replace) {
        forgeHistory.replace(descriptor);
      } else {
        forgeHistory.push(descriptor);
      }
    };

    return {
      isForgeHost: true,
      getState() {
        return parseWorkspaceLocation(forgeHistory.location);
      },
      getAppState(options) {
        return resolveInitialAppRoute(forgeHistory.location, {
          hasSeenWelcome:
            options?.hasSeenWelcome ?? hasCompletedWelcomeOnboarding(),
        });
      },
      navigate(next, options) {
        navigateSearch(buildWorkspaceSearch(next.pageId, next.section), options);
      },
      navigateApp(next, options) {
        navigateSearch(buildAppRouteSearch(next), options);
      },
      subscribe(listener) {
        return forgeHistory.listen((loc) => {
          listener(parseWorkspaceLocation(loc));
        });
      },
      subscribeApp(listener, options) {
        return forgeHistory.listen((loc) => {
          listener(
            resolveInitialAppRoute(loc, {
              hasSeenWelcome:
                options?.hasSeenWelcome ?? hasCompletedWelcomeOnboarding(),
            }),
          );
        });
      },
    };
  } catch {
    const navigateWindowSearch = (
      search: string,
      options?: { replace?: boolean },
    ) => {
      if (typeof window === 'undefined' || !window.history) {
        return;
      }
      const targetUrl = `${window.location.pathname}${search}${window.location.hash}`;
      if (window.location.search === search) {
        return;
      }
      if (options?.replace) {
        window.history.replaceState(null, '', targetUrl);
      } else {
        window.history.pushState(null, '', targetUrl);
      }
    };

    return {
      isForgeHost: false,
      getState() {
        if (typeof window === 'undefined') {
          return { pageId: null, section: 'overview' };
        }
        return parseWorkspaceLocation(window.location);
      },
      getAppState(options) {
        if (typeof window === 'undefined') {
          return {
            view: options?.hasSeenWelcome ? 'workspace' : 'welcome',
            pageId: null,
            section: 'overview',
          };
        }
        return resolveInitialAppRoute(window.location, {
          hasSeenWelcome:
            options?.hasSeenWelcome ?? hasCompletedWelcomeOnboarding(),
        });
      },
      navigate(next, options) {
        navigateWindowSearch(
          buildWorkspaceSearch(next.pageId, next.section),
          options,
        );
      },
      navigateApp(next, options) {
        navigateWindowSearch(buildAppRouteSearch(next), options);
      },
      subscribe(listener) {
        if (typeof window === 'undefined') {
          return () => {};
        }
        const handler = () => {
          listener(parseWorkspaceLocation(window.location));
        };
        window.addEventListener('popstate', handler);
        return () => {
          window.removeEventListener('popstate', handler);
        };
      },
      subscribeApp(listener, options) {
        if (typeof window === 'undefined') {
          return () => {};
        }
        const handler = () => {
          listener(
            resolveInitialAppRoute(window.location, {
              hasSeenWelcome:
                options?.hasSeenWelcome ?? hasCompletedWelcomeOnboarding(),
            }),
          );
        };
        window.addEventListener('popstate', handler);
        return () => {
          window.removeEventListener('popstate', handler);
        };
      },
    };
  }
}
