import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchSelectablePrds } from '../services/forgeBridgeService';
import type {
  ConfluencePageError,
  ConfluenceSpaceInfo,
  ListSelectablePrdsRequest,
  SelectablePrdSummary,
} from '../types';

export interface UseSelectablePrdsResult {
  isLoading: boolean;
  recentPrds: SelectablePrdSummary[];
  accessiblePages: SelectablePrdSummary[];
  spaces: ConfluenceSpaceInfo[];
  resolvedDirectPage: SelectablePrdSummary | null;
  directLookupError: ConfluencePageError | null;
  error: ConfluencePageError | null;
  search: (request?: ListSelectablePrdsRequest) => Promise<void>;
}

export function useSelectablePrds(
  autoLoad = true,
): UseSelectablePrdsResult {
  const [isLoading, setIsLoading] = useState(autoLoad);
  const [recentPrds, setRecentPrds] = useState<SelectablePrdSummary[]>([]);
  const [accessiblePages, setAccessiblePages] = useState<
    SelectablePrdSummary[]
  >([]);
  const [spaces, setSpaces] = useState<ConfluenceSpaceInfo[]>([]);
  const [resolvedDirectPage, setResolvedDirectPage] =
    useState<SelectablePrdSummary | null>(null);
  const [directLookupError, setDirectLookupError] =
    useState<ConfluencePageError | null>(null);
  const [error, setError] = useState<ConfluencePageError | null>(null);

  const reqSeqRef = useRef(0);

  const search = useCallback(async (request?: ListSelectablePrdsRequest) => {
    const seq = ++reqSeqRef.current;
    setIsLoading(true);
    setError(null);

    const res = await fetchSelectablePrds(request);
    if (seq !== reqSeqRef.current) {
      return;
    }

    if (res.ok) {
      setRecentPrds(res.recentPrds);
      setAccessiblePages(res.accessiblePages);
      setSpaces(res.spaces);
      setResolvedDirectPage(res.resolvedDirectPage ?? null);
      setDirectLookupError(res.directLookupError ?? null);
      setError(null);
    } else {
      setError(res.error);
    }

    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (autoLoad) {
      void search();
    }
  }, [autoLoad, search]);

  return {
    isLoading,
    recentPrds,
    accessiblePages,
    spaces,
    resolvedDirectPage,
    directLookupError,
    error,
    search,
  };
}
