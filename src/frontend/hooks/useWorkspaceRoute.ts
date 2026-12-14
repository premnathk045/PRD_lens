import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createWorkspaceHistoryAdapter,
  markWelcomeOnboardingSeen,
  type AppRouteState,
  type AppViewId,
  type WorkspaceHistoryAdapter,
} from '../routing/workspaceRouting';
import { createForgeHistory } from '../services/forgeBridgeService';
import type { WorkspaceSectionId } from '../types';

export interface UseWorkspaceRouteResult {
  isReady: boolean;
  isForgeHost: boolean;
  view: AppViewId;
  pageId: string | null;
  section: WorkspaceSectionId;
  setView: (view: AppViewId) => void;
  openWorkspace: () => void;
  selectPrd: (pageId: string | null, section?: WorkspaceSectionId) => void;
  setSection: (section: WorkspaceSectionId) => void;
}

export function useWorkspaceRoute(): UseWorkspaceRouteResult {
  const [isReady, setIsReady] = useState(false);
  const [isForgeHost, setIsForgeHost] = useState(false);
  const [routeState, setRouteState] = useState<AppRouteState>({
    view: 'workspace',
    pageId: null,
    section: 'overview',
  });

  const adapterRef = useRef<WorkspaceHistoryAdapter | null>(null);
  const routeStateRef = useRef<AppRouteState>(routeState);
  routeStateRef.current = routeState;

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    async function init() {
      const adapter = await createWorkspaceHistoryAdapter(createForgeHistory);
      if (!active) {
        return;
      }
      adapterRef.current = adapter;
      setIsForgeHost(adapter.isForgeHost);

      const initial = adapter.getAppState();
      if (initial.view === 'workspace' && initial.pageId) {
        markWelcomeOnboardingSeen();
      }
      setRouteState(initial);
      setIsReady(true);

      unsubscribe = adapter.subscribeApp((next) => {
        if (active) {
          setRouteState(next);
        }
      });
    }

    void init();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const setView = useCallback((view: AppViewId) => {
    if (view === 'workspace') {
      markWelcomeOnboardingSeen();
    }
    const next: AppRouteState = {
      view,
      pageId: routeStateRef.current.pageId,
      section: routeStateRef.current.section,
    };
    setRouteState(next);
    adapterRef.current?.navigateApp(next);
  }, []);

  const openWorkspace = useCallback(() => {
    setView('workspace');
  }, [setView]);

  const selectPrd = useCallback(
    (pageId: string | null, section: WorkspaceSectionId = 'overview') => {
      markWelcomeOnboardingSeen();
      const normalized = pageId && pageId.trim().length > 0 ? pageId.trim() : null;
      const next: AppRouteState = {
        view: 'workspace',
        pageId: normalized,
        section: normalized ? section : 'overview',
      };
      setRouteState(next);
      adapterRef.current?.navigateApp(next);
    },
    [],
  );

  const setSection = useCallback((section: WorkspaceSectionId) => {
    markWelcomeOnboardingSeen();
    const next: AppRouteState = {
      view: 'workspace',
      pageId: routeStateRef.current.pageId,
      section,
    };
    setRouteState(next);
    adapterRef.current?.navigateApp(next);
  }, []);

  return {
    isReady,
    isForgeHost,
    view: routeState.view,
    pageId: routeState.pageId,
    section: routeState.section,
    setView,
    openWorkspace,
    selectPrd,
    setSection,
  };
}
