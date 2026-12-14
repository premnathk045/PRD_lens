import React, { useState } from 'react';
import type {
  ConfluencePageData,
  ConfluencePublicationError,
  ConfluencePublicationErrorCode,
  ConfluencePublicationRecord,
  ConfluencePublicationStatus,
  EngineeringReviewMetadata,
  PublishingEligibilityResult,
  TeamLensId,
} from '../types';
import {
  formatTimestamp,
  getPublicationStatusPresentation,
  getReviewStatusPresentation,
} from '../utils/statusPresentation';
import {
  AdsButton,
  AdsConfirmDialog,
  AdsDisclosure,
  AdsEmptyState,
  AdsLozenge,
  AdsSectionMessage,
} from './ads';

export interface PublishableSpecSummary {
  specificationId: string;
  pageId: string;
  pageTitle: string;
  pageVersion: number;
  lastUpdatedAt: string;
  review: EngineeringReviewMetadata;
}

export interface EngineeringPublishingPanelProps {
  lens?: TeamLensId;
  page: ConfluencePageData | null;
  specification: PublishableSpecSummary | null;
  viewingHistoricalVersion: boolean;
  publication: ConfluencePublicationRecord | null;
  effectiveStatus: ConfluencePublicationStatus;
  eligibility: PublishingEligibilityResult | null;
  isLoadingStatus: boolean;
  isPublishing: boolean;
  lastSuccessAction: 'created' | 'updated' | 'recovered' | null;
  recoveredFromConfluence: boolean;
  error: ConfluencePublicationError | null;
  onPublishNew: () => Promise<boolean>;
  onUpdatePublished: (options?: {
    expectedPublishedPageVersion?: number;
  }) => Promise<boolean>;
  onRefreshStatus: () => void;
  onDismissError: () => void;
  onOpenPublishedPage?: (url: string) => void;
}

type ConfirmActionMode = 'create' | 'update' | 'overwrite_conflict';

const ERROR_TITLES: Record<ConfluencePublicationErrorCode, string> = {
  MISSING_PAGE_CONTEXT: 'Confluence Page Context Unavailable',
  INVALID_PAGE_ID: 'Invalid Confluence Page ID',
  PAGE_ARCHIVED: 'Confluence Page Archived',
  UNSUPPORTED_CONTENT_TYPE: 'Unsupported Content Type',
  PAGE_NOT_FOUND: 'Confluence Page Not Found',
  PERMISSION_DENIED: 'Insufficient Confluence Permissions',
  CONFLUENCE_API_ERROR: 'Confluence API Request Failed',
  INVALID_RESPONSE: 'Unexpected Confluence Response',
  NETWORK_ERROR: 'Network Error Reaching Confluence',
  STORAGE_ERROR: 'Forge Storage Error',
  INVALID_INPUT: 'Invalid Publication Request',
  SPECIFICATION_NOT_FOUND: 'Engineering Specification Required',
  SPEC_NOT_APPROVED: 'Specification Approval Required',
  SOURCE_PAGE_MISMATCH: 'Source PRD Mismatch',
  STALE_SPECIFICATION: 'Engineering Specification Is Stale',
  STALE_EXTRACTION: 'Phase 3 Extraction Is Stale',
  STALE_INTELLIGENCE: 'Phase 4 Intelligence Is Stale',
  INVALID_SPECIFICATION_DATA: 'Invalid Specification Data',
  INVALID_CONTENT: 'Invalid Confluence Document Content',
  PUBLICATION_NOT_FOUND: 'No Existing Publication Found',
  PUBLICATION_ALREADY_EXISTS: 'Published Page Already Exists',
  TITLE_CONFLICT: 'Child Page Title Already Exists',
  PUBLISH_IN_PROGRESS: 'Publishing Already In Progress',
  CONFLUENCE_VERSION_CONFLICT: 'Confluence Page Version Conflict',
  VERSION_CONFLICT: 'Source PRD Version Changed',
  UNAUTHORIZED_TARGET_PAGE: 'Invalid Target Page',
  METADATA_PERSISTENCE_FAILED: 'Metadata Persistence Failed',
};

function getReviewLabel(
  spec: PublishableSpecSummary | null,
): string {
  if (!spec) {
    return 'Not generated';
  }
  switch (spec.review.status) {
    case 'approved':
      return 'Approved';
    case 'in_review':
      return 'In Review';
    case 'draft':
      return 'Draft';
  }
}

function getLensPublishingCopy(lens: TeamLensId) {
  switch (lens) {
    case 'design':
      return {
        specName: 'Design Specification',
        lensName: 'Design Lens',
        titlePrefix: '[PRD Lenses] Design Specification',
      };
    case 'qa':
      return {
        specName: 'QA Specification',
        lensName: 'QA Lens',
        titlePrefix: '[PRD Lenses] QA Specification',
      };
    case 'engineering':
      return {
        specName: 'Engineering Specification',
        lensName: 'Engineering Lens',
        titlePrefix: '[PRD Lenses] Engineering Specification',
      };
  }
}

export const EngineeringPublishingPanel: React.FC<
  EngineeringPublishingPanelProps
> = ({
  lens = 'engineering',
  page,
  specification,
  viewingHistoricalVersion,
  publication,
  effectiveStatus,
  eligibility,
  isLoadingStatus,
  isPublishing,
  lastSuccessAction,
  recoveredFromConfluence,
  error,
  onPublishNew,
  onUpdatePublished,
  onRefreshStatus,
  onDismissError,
  onOpenPublishedPage,
}) => {
  const [confirmMode, setConfirmMode] = useState<ConfirmActionMode | null>(null);
  const [conflictOverrideVersion, setConflictOverrideVersion] = useState<
    number | undefined
  >(undefined);

  const handleCloseDialog = () => {
    if (isPublishing) {
      return;
    }
    setConfirmMode(null);
    setConflictOverrideVersion(undefined);
  };

  const handleOpenConfirm = (
    mode: ConfirmActionMode,
    overrideVersion?: number,
  ) => {
    setConflictOverrideVersion(overrideVersion);
    setConfirmMode(mode);
  };

  const handleConfirmSubmit = async () => {
    const mode = confirmMode;
    const overrideVer = conflictOverrideVersion;
    if (!mode) {
      return;
    }

    try {
      await (mode === 'create'
        ? onPublishNew()
        : onUpdatePublished(
            typeof overrideVer === 'number'
              ? { expectedPublishedPageVersion: overrideVer }
              : undefined,
          ));
    } finally {
      setConfirmMode(null);
      setConflictOverrideVersion(undefined);
    }
  };

  const handleViewPublished = (
    event: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>,
    url: string,
  ) => {
    event.preventDefault();
    if (onOpenPublishedPage) {
      onOpenPublishedPage(url);
      return;
    }
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const lensCopy = getLensPublishingCopy(lens);
  const hasPublishedPage = Boolean(publication?.publishedPageId);
  const statusMeta = getPublicationStatusPresentation(effectiveStatus);
  const proposedTitle =
    eligibility?.proposedChildTitle ??
    (page ? `${lensCopy.titlePrefix} — ${page.title}` : lensCopy.titlePrefix);
  const sourceTitle = page?.title ?? specification?.pageTitle ?? 'Unavailable';
  const sourceVersion = page?.version.number ?? specification?.pageVersion ?? 0;

  const disabledReasons: string[] = [];
  if (viewingHistoricalVersion) {
    disabledReasons.push(
      `Return to the latest ${lensCopy.specName} before publishing to Confluence.`,
    );
  }
  if (eligibility && !eligibility.eligible) {
    for (const reason of eligibility.reasons) {
      disabledReasons.push(reason.message);
    }
  } else if (!specification) {
    disabledReasons.push(
      `Generate, review, and approve a ${lensCopy.specName} before publishing.`,
    );
  } else if (specification.review.status !== 'approved') {
    disabledReasons.push(
      `Explicitly approve the ${lensCopy.specName} before publishing to Confluence.`,
    );
  }

  const canPublishNew =
    !hasPublishedPage &&
    !viewingHistoricalVersion &&
    !isPublishing &&
    !isLoadingStatus &&
    Boolean(eligibility?.canCreateNew);

  const canUpdateExisting =
    hasPublishedPage &&
    !viewingHistoricalVersion &&
    !isPublishing &&
    !isLoadingStatus &&
    Boolean(eligibility?.canUpdateExisting);

  const targetSpecVersion =
    eligibility?.targetSpecificationVersion ??
    (hasPublishedPage && publication
      ? publication.specificationVersion + 1
      : 1);

  return (
    <div
      className="ads-publish-panel"
      aria-busy={isPublishing || isLoadingStatus}
    >
      <div className="ads-publish-panel__head">
        <div className="ads-publish-panel__title-group">
          <h3 className="ads-section-title">Publish to Confluence</h3>
          <AdsLozenge appearance={statusMeta.appearance} icon={statusMeta.icon}>
            {statusMeta.label}
          </AdsLozenge>
          {eligibility?.eligible && !viewingHistoricalVersion ? (
            <AdsLozenge appearance="success" icon="check-circle">
              Eligible to Publish
            </AdsLozenge>
          ) : (
            <AdsLozenge appearance="default">Not Eligible Yet</AdsLozenge>
          )}
        </div>

        <div className="ads-button-row">
          <AdsButton
            appearance="subtle"
            spacing="compact"
            iconBefore="refresh"
            disabled={isPublishing || isLoadingStatus}
            isLoading={isLoadingStatus}
            onClick={onRefreshStatus}
          >
            {isLoadingStatus ? 'Checking Status...' : 'Refresh Publish Status'}
          </AdsButton>

          {publication?.publishedPageUrl && (
            <AdsButton
              appearance="default"
              spacing="compact"
              iconAfter="external-link"
              onClick={(e) =>
                handleViewPublished(e, publication.publishedPageUrl!)
              }
            >
              View Published Page
            </AdsButton>
          )}

          {!hasPublishedPage ? (
            <AdsButton
              appearance="primary"
              spacing="compact"
              iconBefore="publish"
              disabled={!canPublishNew}
              isLoading={isPublishing}
              onClick={() => handleOpenConfirm('create')}
            >
              {isPublishing ? 'Publishing...' : 'Publish to Confluence'}
            </AdsButton>
          ) : (
            <AdsButton
              appearance="primary"
              spacing="compact"
              iconBefore="publish"
              disabled={!canUpdateExisting}
              isLoading={isPublishing}
              onClick={() => handleOpenConfirm('update')}
            >
              {isPublishing ? 'Updating...' : 'Update Published Page'}
            </AdsButton>
          )}
        </div>
      </div>

      {/* Metadata Summary Grid */}
      <dl className="ads-kv-grid ads-publish-kv">
        <div>
          <dt>Approval Status</dt>
          <dd>
            {specification ? (
              <AdsLozenge
                appearance={
                  getReviewStatusPresentation(specification.review.status)
                    .appearance
                }
                icon={
                  getReviewStatusPresentation(specification.review.status).icon
                }
              >
                {getReviewStatusPresentation(specification.review.status).label}
              </AdsLozenge>
            ) : (
              getReviewLabel(specification)
            )}
          </dd>
        </div>
        <div>
          <dt>Source PRD &amp; Freshness</dt>
          <dd>
            {sourceTitle} (<code>v{sourceVersion}</code>)
            {eligibility?.isSpecStale && (
              <>
                {' · '}
                <AdsLozenge appearance="moved" icon="warning">
                  Stale
                </AdsLozenge>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>Specification Version</dt>
          <dd>
            {specification
              ? `Rev v${targetSpecVersion} · ${specification.specificationId}`
              : 'None'}
          </dd>
        </div>
        <div>
          <dt>Destination Child Title</dt>
          <dd>{proposedTitle}</dd>
        </div>
      </dl>

      {!hasPublishedPage && !specification && !isPublishing && (
        <AdsEmptyState
          illustration="publish-confluence"
          compact
          heading="No specification published yet"
          description={`Generate, review, and approve a ${lensCopy.specName} in ${lensCopy.lensName} before publishing a Confluence child page.`}
        />
      )}

      {/* In-progress Banner */}
      {isPublishing && (
        <AdsSectionMessage
          appearance="information"
          title={
            hasPublishedPage
              ? 'Updating Published Confluence Page...'
              : 'Publishing Child Page to Confluence...'
          }
        >
          Rendering Atlassian Document Format (ADF) content, writing to
          Confluence via REST API v2, verifying the page, and saving
          publication metadata.
        </AdsSectionMessage>
      )}

      {/* Success Banner */}
      {!isPublishing && lastSuccessAction && publication?.publishedPageId && (
        <AdsSectionMessage
          appearance="success"
          title={
            lastSuccessAction === 'updated'
              ? 'Published Confluence Page Updated'
              : lastSuccessAction === 'recovered'
                ? 'Existing PRD Lenses Publication Recovered'
                : `${lensCopy.specName} Published to Confluence`
          }
        >
          <p>
            <AdsLozenge appearance="success">
              Spec v{publication.specificationVersion} · Confluence Page v
              {publication.publishedPageVersion}
            </AdsLozenge>
          </p>
          <p>
            Child page <strong>{publication.publishedPageTitle}</strong> (ID:{' '}
            <code>{publication.publishedPageId}</code>) published on{' '}
            {formatTimestamp(publication.lastUpdatedAt) ?? '—'}.
          </p>
          {publication.publishedPageUrl && (
            <p>
              <a
                href={publication.publishedPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ads-inline-link"
                onClick={(e) =>
                  handleViewPublished(e, publication.publishedPageUrl!)
                }
              >
                Open {publication.publishedPageTitle} in Confluence ↗
              </a>
            </p>
          )}
        </AdsSectionMessage>
      )}

      {/* Existing Publication Details */}
      {hasPublishedPage && publication && !lastSuccessAction && (
        <div className="ads-publish-existing">
          <div className="ads-publish-existing__meta">
            <span>
              <strong>Published Child Page:</strong>{' '}
              {publication.publishedPageUrl ? (
                <a
                  href={publication.publishedPageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ads-inline-link"
                  onClick={(e) =>
                    handleViewPublished(e, publication.publishedPageUrl!)
                  }
                >
                  {publication.publishedPageTitle} ↗
                </a>
              ) : (
                publication.publishedPageTitle
              )}{' '}
              (<code>ID {publication.publishedPageId}</code> · Confluence v
              {publication.publishedPageVersion})
            </span>
            <span>
              <strong>Last Published Spec:</strong> v
              {publication.specificationVersion} (
              <code>{publication.specificationId}</code>) from PRD v
              {publication.sourcePageVersion} on{' '}
              {formatTimestamp(publication.lastUpdatedAt) ?? '—'}
            </span>
          </div>
          {recoveredFromConfluence && (
            <p className="ads-text-subtle">
              Recovered existing PRD Lenses child page metadata directly from
              Confluence.
            </p>
          )}
          {effectiveStatus === 'update_available' && (
            <p className="ads-text-subtle">
              A newer approved {lensCopy.specName} is available. Click{' '}
              <strong>Update Published Page</strong> to publish v
              {targetSpecVersion}.
            </p>
          )}
        </div>
      )}

      {/* Eligibility Blockers */}
      {disabledReasons.length > 0 && (
        <AdsSectionMessage
          appearance="warning"
          title="Why publishing is currently disabled:"
          role="status"
        >
          <ul className="ads-bullet-list">
            {disabledReasons.map((reason, idx) => (
              <li key={`${idx}-${reason.slice(0, 24)}`}>{reason}</li>
            ))}
          </ul>
        </AdsSectionMessage>
      )}

      {/* Failure Alert */}
      {error && (
        <AdsSectionMessage
          appearance="error"
          title={ERROR_TITLES[error.code]}
          onDismiss={onDismissError}
          actions={
            error.code === 'CONFLUENCE_VERSION_CONFLICT' &&
            typeof error.latestPublishedPageVersion === 'number' &&
            hasPublishedPage ? (
              <AdsButton
                appearance="warning"
                spacing="compact"
                disabled={isPublishing || !canUpdateExisting}
                onClick={() =>
                  handleOpenConfirm(
                    'overwrite_conflict',
                    error.latestPublishedPageVersion,
                  )
                }
              >
                Confirm Overwrite of Confluence v
                {error.latestPublishedPageVersion}
              </AdsButton>
            ) : undefined
          }
        >
          <p>{error.message}</p>
          {typeof error.httpStatus === 'number' && (
            <p>
              <AdsLozenge appearance="removed">HTTP {error.httpStatus}</AdsLozenge>
            </p>
          )}
        </AdsSectionMessage>
      )}

      {/* Publication History */}
      {publication && publication.publicationHistory.length > 0 && (
        <AdsDisclosure
          title={`Confluence Publication History (${
            publication.publicationHistory.length
          } ${publication.publicationHistory.length === 1 ? 'event' : 'events'})`}
        >
          <div className="ads-history-list">
            {publication.publicationHistory.map((entry, idx) => (
              <div
                key={`${entry.publishedAt}-${entry.specificationVersion}-${idx}`}
                className="ads-history-row"
              >
                <div className="ads-history-row__meta">
                  <AdsLozenge appearance="default">
                    {entry.action.toUpperCase()}
                  </AdsLozenge>
                  <strong>Spec v{entry.specificationVersion}</strong>
                  <code>{entry.specificationId}</code>
                  <span>Source PRD v{entry.sourcePageVersion}</span>
                  <span>Confluence Page v{entry.publishedPageVersion}</span>
                  <span className="ads-text-subtle">
                    {formatTimestamp(entry.publishedAt) ?? '—'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </AdsDisclosure>
      )}

      {/* Native Modal Confirmation Dialog */}
      <AdsConfirmDialog
        isOpen={confirmMode !== null}
        title={
          confirmMode === 'create'
            ? 'Confirm Publish to Confluence'
            : confirmMode === 'overwrite_conflict'
              ? 'Confirm Overwrite of Modified Confluence Page'
              : 'Confirm Update of Published Confluence Page'
        }
        description={
          confirmMode === 'create'
            ? 'PRD Lenses will create a new child page under the original PRD without modifying the source PRD.'
            : 'PRD Lenses will update its existing generated child page in Confluence.'
        }
        confirmLabel={
          isPublishing
            ? 'Publishing...'
            : confirmMode === 'create'
              ? 'Confirm & Publish'
              : 'Confirm & Update Page'
        }
        confirmAppearance={
          confirmMode === 'overwrite_conflict' ? 'warning' : 'primary'
        }
        isBusy={isPublishing}
        onConfirm={() => void handleConfirmSubmit()}
        onCancel={handleCloseDialog}
      >
        <dl className="ads-dialog-kv">
          <div>
            <dt>Destination</dt>
            <dd>
              Child page of <strong>{sourceTitle}</strong> (Page ID:{' '}
              <code>{page?.id ?? specification?.pageId ?? '—'}</code>)
            </dd>
          </div>
          <div>
            <dt>Proposed Page Title</dt>
            <dd>
              <strong>{proposedTitle}</strong>
            </dd>
          </div>
          <div>
            <dt>Action</dt>
            <dd>
              {confirmMode === 'create'
                ? 'Create new child page'
                : confirmMode === 'overwrite_conflict' &&
                    typeof conflictOverrideVersion === 'number'
                  ? `Update existing page (overwrite Confluence v${conflictOverrideVersion} → v${conflictOverrideVersion + 1})`
                  : `Update existing page (ID: ${publication?.publishedPageId ?? '—'})`}
            </dd>
          </div>
          <div>
            <dt>Specification Version</dt>
            <dd>
              Revision <strong>v{targetSpecVersion}</strong> (
              <code>{specification?.specificationId ?? '—'}</code>)
            </dd>
          </div>
        </dl>

        {confirmMode !== 'create' && (
          <AdsSectionMessage appearance="warning" role="note">
            <strong>Content Replacement Notice:</strong> Updating an existing
            PRD Lenses child page replaces its generated content with the latest
            approved {lensCopy.specName}.
          </AdsSectionMessage>
        )}
      </AdsConfirmDialog>
    </div>
  );
};
