import { useEffect, useState } from 'react';
import { fetchLensOriginalSpecification } from '../services/forgeBridgeService';

export function useLazyOriginalSpec<TDoc>(params: {
  lens: 'engineering' | 'design' | 'qa';
  pageId?: string;
  specificationId?: string;
  inlineOriginal?: TDoc;
  isRequested: boolean;
}) {
  const [loadedMap, setLoadedMap] = useState<Record<string, TDoc>>({});
  const [loadingSpecId, setLoadingSpecId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const specId = params.specificationId;
  const cachedOriginal = specId ? loadedMap[specId] : undefined;
  const resolvedOriginal = params.inlineOriginal ?? cachedOriginal;

  useEffect(() => {
    if (
      !params.isRequested ||
      !specId ||
      resolvedOriginal !== undefined ||
      loadingSpecId === specId
    ) {
      return;
    }

    let cancelled = false;
    setLoadingSpecId(specId);
    setError(null);

    void fetchLensOriginalSpecification({
      ...(params.pageId ? { pageId: params.pageId } : {}),
      lens: params.lens,
      specificationId: specId,
    }).then((res) => {
      if (cancelled) return;
      setLoadingSpecId(null);
      if (res.ok && res.originalSpecification) {
        setLoadedMap((prev) => ({
          ...prev,
          [specId]: res.originalSpecification as TDoc,
        }));
      } else if (!res.ok) {
        setError(res.error.message);
      } else {
        setError('Original AI baseline is unavailable for this specification.');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    params.isRequested,
    params.lens,
    params.pageId,
    specId,
    resolvedOriginal,
    loadingSpecId,
  ]);

  return {
    originalSpecification: resolvedOriginal,
    isLoadingOriginal: Boolean(specId && loadingSpecId === specId),
    originalError: error,
  };
}
