import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchEngineeringPublicationStatus,
  publishEngineeringSpecToConfluence,
  updatePublishedEngineeringSpecInConfluence,
} from '../services/forgeBridgeService';
import type {
  ConfluencePageData,
  ConfluencePublicationError,
  ConfluencePublicationRecord,
  ConfluencePublicationStatus,
  GetEngineeringPublicationStatusResult,
  PublishingEligibilityResult,
  StoredEngineeringSpecification,
} from '../types';

export interface UseEngineeringPublicationOptions {
  page: ConfluencePageData | null;
  specification: StoredEngineeringSpecification | null;
  isGlobalMode?: boolean;
  targetPageId?: string | null;
  onPageSynced: (page: ConfluencePageData) => void;
  disableAutoFetch?: boolean;
  preloaded?: GetEngineeringPublicationStatusResult | null;
}

export interface UseEngineeringPublicationResult {
  publication: ConfluencePublicationRecord | null;
  effectiveStatus: ConfluencePublicationStatus;
  eligibility: PublishingEligibilityResult | null;
  isLoadingStatus: boolean;
  isPublishing: boolean;
  lastSuccessAction: 'created' | 'updated' | 'recovered' | null;
  recoveredFromConfluence: boolean;
  error: ConfluencePublicationError | null;
  refreshStatus: () => Promise<void>;
  publishNew: () => Promise<boolean>;
  updatePublished: (options?: {
    expectedPublishedPageVersion?: number;
  }) => Promise<boolean>;
  dismissError: () => void;
  clearLastSuccess: () => void;
}

export function useEngineeringPublication({
  page,
  specification,
  isGlobalMode = false,
  targetPageId = null,
  onPageSynced,
  disableAutoFetch = false,
  preloaded,
}: UseEngineeringPublicationOptions): UseEngineeringPublicationResult {
  const hydratedSigRef = useRef<string | null>(null);
  const [publication, setPublication] =
    useState<ConfluencePublicationRecord | null>(null);
  const [effectiveStatus, setEffectiveStatus] =
    useState<ConfluencePublicationStatus>('not_published');
  const [eligibility, setEligibility] =
    useState<PublishingEligibilityResult | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [lastSuccessAction, setLastSuccessAction] = useState<
    'created' | 'updated' | 'recovered' | null
  >(null);
  const [recoveredFromConfluence, setRecoveredFromConfluence] = useState(false);
  const [error, setError] = useState<ConfluencePublicationError | null>(null);

  const inFlightRef = useRef(false);
  const activeTargetRef = useRef<string | null>(
    isGlobalMode ? targetPageId : page?.id ?? null,
  );
  activeTargetRef.current = isGlobalMode ? targetPageId : page?.id ?? null;

  useEffect(() => {
    if (!isGlobalMode) {
      return;
    }
    inFlightRef.current = false;
    setPublication(null);
    setEffectiveStatus('not_published');
    setEligibility(null);
    setIsLoadingStatus(false);
    setIsPublishing(false);
    setLastSuccessAction(null);
    setRecoveredFromConfluence(false);
    setError(null);
  }, [isGlobalMode, targetPageId]);

  const refreshStatus = useCallback(async () => {
    if (isGlobalMode && (!targetPageId || page?.id !== targetPageId)) {
      setIsLoadingStatus(false);
      return;
    }

    const requestedPageId = isGlobalMode ? targetPageId : null;
    setIsLoadingStatus(true);
    try {
      const result = await fetchEngineeringPublicationStatus(
        isGlobalMode && requestedPageId
          ? { pageId: requestedPageId }
          : undefined,
      );
      if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
        return;
      }
      if (result.ok) {
        setPublication(result.publication);
        setEffectiveStatus(result.effectiveStatus);
        setEligibility(result.eligibility);
        setRecoveredFromConfluence(Boolean(result.recoveredFromConfluence));
        setError(null);
      } else {
        if (result.publication) {
          setPublication(result.publication);
        }
        if (result.error.code !== 'MISSING_PAGE_CONTEXT') {
          setError(result.error);
        }
      }
    } finally {
      setIsLoadingStatus(false);
    }
  }, [isGlobalMode, page?.id, targetPageId]);

  useEffect(() => {
    if (!preloaded) {
      return;
    }
    hydratedSigRef.current = `${page?.id ?? ''}|${page?.version.number ?? ''}|${specification?.specificationId ?? ''}|${specification?.lastUpdatedAt ?? ''}|${specification?.review.status ?? ''}`;
    if (preloaded.ok) {
      setPublication(preloaded.publication);
      setEffectiveStatus(preloaded.effectiveStatus);
      setEligibility(preloaded.eligibility);
      setRecoveredFromConfluence(Boolean(preloaded.recoveredFromConfluence));
      setError(null);
    } else {
      if (preloaded.publication) {
        setPublication(preloaded.publication);
      }
      if (preloaded.error.code !== 'MISSING_PAGE_CONTEXT') {
        setError(preloaded.error);
      }
    }
    setIsLoadingStatus(false);
  }, [preloaded]);

  useEffect(() => {
    const sig = `${page?.id ?? ''}|${page?.version.number ?? ''}|${specification?.specificationId ?? ''}|${specification?.lastUpdatedAt ?? ''}|${specification?.review.status ?? ''}`;
    if (disableAutoFetch) {
      if (hydratedSigRef.current === null || sig === hydratedSigRef.current) {
        return;
      }
      hydratedSigRef.current = sig;
    }
    void refreshStatus();
  }, [
    disableAutoFetch,
    refreshStatus,
    page?.id,
    page?.version.number,
    specification?.specificationId,
    specification?.lastUpdatedAt,
    specification?.review.status,
  ]);

  const publishNew = useCallback(async (): Promise<boolean> => {
    if (inFlightRef.current || isPublishing) {
      return false;
    }

    const requestedPageId = isGlobalMode ? targetPageId : page?.id ?? null;
    inFlightRef.current = true;
    setIsPublishing(true);
    setError(null);
    setLastSuccessAction(null);

    try {
      const result = await publishEngineeringSpecToConfluence({
        ...(isGlobalMode && requestedPageId ? { pageId: requestedPageId } : {}),
        ...(typeof page?.version.number === 'number'
          ? { expectedPageVersion: page.version.number }
          : {}),
        ...(specification
          ? {
              expectedSpecificationId: specification.specificationId,
              expectedSpecificationUpdatedAt: specification.lastUpdatedAt,
            }
          : {}),
      });

      if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
        return false;
      }

      if (result.page) {
        onPageSynced(result.page);
      }

      if (result.ok) {
        setPublication(result.publication);
        setEffectiveStatus(result.effectiveStatus);
        setEligibility(result.eligibility);
        setLastSuccessAction(result.action);
        setRecoveredFromConfluence(result.action === 'recovered');
        setError(null);
        return true;
      }

      if (result.publication) {
        setPublication(result.publication);
      }
      setEffectiveStatus(result.effectiveStatus);
      if (result.eligibility) {
        setEligibility(result.eligibility);
      }
      setError(result.error);
      return false;
    } finally {
      inFlightRef.current = false;
      setIsPublishing(false);
    }
  }, [
    isGlobalMode,
    isPublishing,
    onPageSynced,
    page?.id,
    page?.version.number,
    specification,
    targetPageId,
  ]);

  const updatePublished = useCallback(
    async (options?: {
      expectedPublishedPageVersion?: number;
    }): Promise<boolean> => {
      if (inFlightRef.current || isPublishing) {
        return false;
      }

      const requestedPageId = isGlobalMode ? targetPageId : page?.id ?? null;
      inFlightRef.current = true;
      setIsPublishing(true);
      setError(null);
      setLastSuccessAction(null);

      try {
        const result = await updatePublishedEngineeringSpecInConfluence({
          ...(isGlobalMode && requestedPageId
            ? { pageId: requestedPageId }
            : {}),
          ...(typeof page?.version.number === 'number'
            ? { expectedPageVersion: page.version.number }
            : {}),
          ...(specification
            ? {
                expectedSpecificationId: specification.specificationId,
                expectedSpecificationUpdatedAt: specification.lastUpdatedAt,
              }
            : {}),
          ...(typeof options?.expectedPublishedPageVersion === 'number'
            ? {
                expectedPublishedPageVersion:
                  options.expectedPublishedPageVersion,
              }
            : {}),
        });

        if (isGlobalMode && activeTargetRef.current !== requestedPageId) {
          return false;
        }

        if (result.page) {
          onPageSynced(result.page);
        }

        if (result.ok) {
          setPublication(result.publication);
          setEffectiveStatus(result.effectiveStatus);
          setEligibility(result.eligibility);
          setLastSuccessAction(result.action);
          setRecoveredFromConfluence(false);
          setError(null);
          return true;
        }

        if (result.publication) {
          setPublication(result.publication);
        }
        setEffectiveStatus(result.effectiveStatus);
        if (result.eligibility) {
          setEligibility(result.eligibility);
        }
        setError(result.error);
        return false;
      } finally {
        inFlightRef.current = false;
        setIsPublishing(false);
      }
    },
    [
      isGlobalMode,
      isPublishing,
      onPageSynced,
      page?.id,
      page?.version.number,
      specification,
      targetPageId,
    ],
  );

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  const clearLastSuccess = useCallback(() => {
    setLastSuccessAction(null);
  }, []);

  return {
    publication,
    effectiveStatus,
    eligibility,
    isLoadingStatus,
    isPublishing,
    lastSuccessAction,
    recoveredFromConfluence,
    error,
    refreshStatus,
    publishNew,
    updatePublished,
    dismissError,
    clearLastSuccess,
  };
}
