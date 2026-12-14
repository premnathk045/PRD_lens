import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchCurrentPage } from '../services/forgeBridgeService';
import type {
  ConfluencePageContext,
  ConfluencePageData,
  ConfluencePageError,
} from '../types';

export type CurrentPageStatus =
  | 'idle'
  | 'loading'
  | 'success'
  | 'empty'
  | 'error';

export interface UseCurrentPageOptions {
  mode?: 'content-action' | 'global-page';
  pageId?: string | null;
}

export interface UseCurrentPageResult {
  status: CurrentPageStatus;
  page: ConfluencePageData | null;
  context: ConfluencePageContext | null;
  error: ConfluencePageError | null;
  isRefreshing: boolean;
  refreshPage: () => Promise<ConfluencePageData | null>;
  syncPageData: (nextPage: ConfluencePageData) => void;
}

export function useCurrentPage(
  options: UseCurrentPageOptions = {},
): UseCurrentPageResult {
  const mode = options.mode ?? 'content-action';
  const targetPageId =
    mode === 'global-page' ? options.pageId?.trim() || null : null;

  const [status, setStatus] = useState<CurrentPageStatus>(
    mode === 'global-page' && !targetPageId ? 'idle' : 'loading',
  );
  const [page, setPage] = useState<ConfluencePageData | null>(null);
  const [context, setContext] = useState<ConfluencePageContext | null>(null);
  const [error, setError] = useState<ConfluencePageError | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const requestSeqRef = useRef(0);

  const loadPage = useCallback(
    async (
      isInitialLoad: boolean,
      pageIdToLoad: string | null,
    ): Promise<ConfluencePageData | null> => {
      if (mode === 'global-page' && !pageIdToLoad) {
        requestSeqRef.current += 1;
        setPage(null);
        setContext(null);
        setError(null);
        setIsRefreshing(false);
        setStatus('idle');
        return null;
      }

      const seq = ++requestSeqRef.current;

      if (isInitialLoad) {
        setPage(null);
        setError(null);
        setStatus('loading');
      } else {
        setIsRefreshing(true);
      }

      const result = await fetchCurrentPage(
        mode === 'global-page' && pageIdToLoad
          ? { pageId: pageIdToLoad }
          : undefined,
      );

      if (seq !== requestSeqRef.current) {
        return null;
      }

      if (result.ok) {
        setPage(result.page);
        setContext(result.context);
        setError(null);
        setStatus(result.page.body.isEmpty ? 'empty' : 'success');
        setIsRefreshing(false);
        return result.page;
      }

      setPage(null);
      setContext(result.context);
      setError(result.error);
      setStatus('error');
      setIsRefreshing(false);
      return null;
    },
    [mode],
  );

  useEffect(() => {
    void loadPage(true, targetPageId);
  }, [loadPage, targetPageId]);

  const refreshPage = useCallback(async (): Promise<ConfluencePageData | null> => {
    return loadPage(false, targetPageId);
  }, [loadPage, targetPageId]);

  const syncPageData = useCallback(
    (nextPage: ConfluencePageData) => {
      if (mode === 'global-page' && targetPageId && nextPage.id !== targetPageId) {
        return;
      }
      setPage(nextPage);
      setError(null);
      setStatus(nextPage.body.isEmpty ? 'empty' : 'success');
    },
    [mode, targetPageId],
  );

  return {
    status,
    page,
    context,
    error,
    isRefreshing,
    refreshPage,
    syncPageData,
  };
}
