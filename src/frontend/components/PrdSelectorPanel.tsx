import React, { useId, useMemo, useState } from 'react';
import type {
  ConfluencePageError,
  ConfluenceSpaceInfo,
  SelectablePrdSummary,
} from '../types';
import {
  formatShortDate,
  formatSpaceName,
  formatTimestamp,
  getFreshnessPresentation,
  getPublicationStatusPresentation,
  getReviewStatusPresentation,
} from '../utils/statusPresentation';
import {
  AdsButton,
  AdsEmptyState,
  AdsIcon,
  AdsLozenge,
  AdsSectionMessage,
  AdsSectionSkeleton,
} from './ads';

export interface PrdSelectorPanelProps {
  mode: 'welcome' | 'workspace' | 'switch';
  currentPageId?: string | null;
  isLoading: boolean;
  recentPrds: SelectablePrdSummary[];
  accessiblePages: SelectablePrdSummary[];
  spaces: ConfluenceSpaceInfo[];
  resolvedDirectPage: SelectablePrdSummary | null;
  directLookupError: ConfluencePageError | null;
  error: ConfluencePageError | null;
  onSearch: (params: { query?: string; spaceId?: string }) => void;
  onSelectPage: (pageId: string) => void;
  onCancel?: () => void;
  onOpenWelcome?: () => void;
  onOpenHelpCentre?: () => void;
}

function looksLikeDirectUrlOrId(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  return /^\d{1,30}$/.test(trimmed) || /^https?:\/\//i.test(trimmed);
}

function validateDirectUrlInput(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    const hasQueryId = /^\d{1,30}$/.test(
      parsed.searchParams.get('pageId')?.trim() ?? '',
    );
    const hasPathId = /\/pages\/\d{1,30}(?:\/|$)/i.test(parsed.pathname);
    if (!hasQueryId && !hasPathId) {
      return 'This URL does not include a Confluence page ID. Paste a Confluence page link (e.g. .../pages/123456) or search by title instead.';
    }
  } catch {
    return 'Enter a valid Confluence page URL, numeric page ID, or search by PRD title.';
  }
  return null;
}

const RecentPrdRow: React.FC<{
  item: SelectablePrdSummary;
  isCurrent: boolean;
  onSelect: (pageId: string) => void;
}> = ({ item, isCurrent, onSelect }) => {
  const updatedLabel = formatTimestamp(
    item.lastActivityAt ?? item.lastModifiedAt,
  );
  const freshness = getFreshnessPresentation({
    hasAnalysis: item.hasSavedAnalysis,
    isStale: item.isAnalysisStale,
  });
  const reviewMeta = item.engineeringReviewStatus
    ? getReviewStatusPresentation(item.engineeringReviewStatus)
    : null;
  const pubMeta =
    item.publicationStatus && item.publicationStatus !== 'not_published'
      ? getPublicationStatusPresentation(item.publicationStatus)
      : null;

  return (
    <article
      className={`ads-workspace-card-row ${isCurrent ? 'ads-workspace-card-row--current' : ''
        }`}
    >
      <div className="ads-workspace-card-row__main">
        <div className="ads-workspace-card-row__top">
          <h4 className="ads-workspace-card-row__title">{item.title}</h4>
          <div className="ads-workspace-card-row__statuses">
            {isCurrent && (
              <AdsLozenge appearance="inprogress">Current</AdsLozenge>
            )}
            {item.isAnalysisStale && (
              <AdsLozenge
                appearance={freshness.appearance}
                icon={freshness.icon}
              >
                {`Stale · analysed v${item.analyzedPageVersion}`}
              </AdsLozenge>
            )}
            {reviewMeta && (
              <AdsLozenge
                appearance={reviewMeta.appearance}
                icon={reviewMeta.icon}
              >
                {`Spec: ${reviewMeta.label}`}
              </AdsLozenge>
            )}
            {pubMeta && (
              <AdsLozenge appearance={pubMeta.appearance} icon={pubMeta.icon}>
                {pubMeta.label}
              </AdsLozenge>
            )}
          </div>
        </div>

        <dl className="ads-workspace-card-row__facts">
          <div className="ads-workspace-fact">
            <dt>Space</dt>
            <dd>{formatSpaceName(item.space)}</dd>
          </div>
          <div className="ads-workspace-fact">
            <dt>Source</dt>
            <dd>
              <code>v{item.versionNumber}</code>
            </dd>
          </div>
          {typeof item.requirementCount === 'number' && (
            <div className="ads-workspace-fact">
              <dt>Requirements</dt>
              <dd>{item.requirementCount}</dd>
            </div>
          )}
          {typeof item.findingCount === 'number' && (
            <div className="ads-workspace-fact">
              <dt>Findings</dt>
              <dd>{item.findingCount}</dd>
            </div>
          )}
          {updatedLabel && (
            <div className="ads-workspace-fact">
              <dt>Updated</dt>
              <dd>{updatedLabel}</dd>
            </div>
          )}
        </dl>
      </div>

      <div className="ads-workspace-card-row__action">
        <AdsButton
          appearance={isCurrent ? 'default' : 'primary'}
          spacing="compact"
          iconAfter={isCurrent ? undefined : 'arrow-right'}
          onClick={() => onSelect(item.pageId)}
        >
          {isCurrent ? 'Reload workspace' : 'Open workspace'}
        </AdsButton>
      </div>
    </article>
  );
};

const AccessiblePageRow: React.FC<{
  item: SelectablePrdSummary;
  isCurrent: boolean;
  onSelect: (pageId: string) => void;
}> = ({ item, isCurrent, onSelect }) => {
  const modifiedLabel = formatShortDate(
    item.lastModifiedAt ?? item.lastActivityAt,
  );

  return (
    <article
      className={`ads-directory-row ${isCurrent ? 'ads-directory-row--current' : ''
        }`}
    >
      <div className="ads-directory-row__main">
        <div className="ads-directory-row__title-line">
          <AdsIcon
            name="page"
            size="small"
            className="ads-directory-row__icon"
          />
          <h4 className="ads-directory-row__title">{item.title}</h4>
          {isCurrent && (
            <AdsLozenge appearance="inprogress">Current</AdsLozenge>
          )}
        </div>
        <div className="ads-directory-row__meta">
          <span>{formatSpaceName(item.space)}</span>
          <span aria-hidden="true">·</span>
          <span>PRD v{item.versionNumber}</span>
          {modifiedLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span>Updated {modifiedLabel}</span>
            </>
          )}
        </div>
      </div>

      <AdsButton
        appearance={isCurrent ? 'default' : 'default'}
        spacing="compact"
        onClick={() => onSelect(item.pageId)}
      >
        {isCurrent ? 'Reload PRD' : 'Open PRD'}
      </AdsButton>
    </article>
  );
};

export const PrdSelectorPanel: React.FC<PrdSelectorPanelProps> = ({
  mode,
  currentPageId,
  isLoading,
  recentPrds,
  accessiblePages,
  spaces,
  resolvedDirectPage,
  directLookupError,
  error,
  onSearch,
  onSelectPage,
  onCancel,
  onOpenWelcome,
  onOpenHelpCentre,
}) => {
  const [queryInput, setQueryInput] = useState('');
  const [selectedSpaceId, setSelectedSpaceId] = useState('');
  const [validationMessage, setValidationMessage] = useState<string | null>(
    null,
  );
  const searchInputId = useId();
  const spaceSelectId = useId();
  const searchHelpId = useId();

  const deduplicatedAccessiblePages = useMemo(() => {
    const recentIds = new Set(recentPrds.map((item) => item.pageId));
    return accessiblePages.filter((item) => !recentIds.has(item.pageId));
  }, [accessiblePages, recentPrds]);

  const hasFilters = Boolean(queryInput.trim() || selectedSpaceId);
  const hasAnyResults =
    recentPrds.length > 0 ||
    deduplicatedAccessiblePages.length > 0 ||
    Boolean(resolvedDirectPage);
  const isInitialLoading = isLoading && !hasAnyResults;
  const isRefreshingExisting = isLoading && hasAnyResults;

  const triggerSearch = (nextQuery: string, nextSpace: string) => {
    const urlIssue = validateDirectUrlInput(nextQuery);
    if (urlIssue) {
      setValidationMessage(urlIssue);
      return;
    }
    setValidationMessage(null);
    onSearch({
      ...(nextQuery.trim() ? { query: nextQuery.trim() } : {}),
      ...(nextSpace ? { spaceId: nextSpace } : {}),
    });
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    triggerSearch(queryInput, selectedSpaceId);
  };

  const handleClearFilters = () => {
    setQueryInput('');
    setSelectedSpaceId('');
    setValidationMessage(null);
    onSearch({});
  };

  const submitLabel = isLoading
    ? 'Searching...'
    : looksLikeDirectUrlOrId(queryInput)
      ? 'Find & Open'
      : 'Search';

  return (
    <div className="ads-selector">
      {/* 1. Page introduction */}
      {mode === 'welcome' ? (
        <section className="ads-welcome" aria-labelledby="welcome-hero-heading">
          <div className="ads-welcome__intro">
            <h2 id="welcome-hero-heading" className="ads-welcome__title">
              Welcome to PRD Lenses
            </h2>
            <p className="ads-welcome__subtitle">
              Select a Confluence PRD to begin working.
            </p>
          </div>
        </section>
      ) : mode === 'workspace' ? (
        <section
          className="ads-selector-intro"
          aria-labelledby="workspace-selector-heading"
        >
          <div className="ads-selector-intro__text">
            <h1
              id="workspace-selector-heading"
              className="ads-selector-intro__title"
            >
              Your PRD workspaces
            </h1>
            <p className="ads-selector-intro__subtitle">
              Select an existing workspace or open a Confluence page to start
              turning product requirements into execution-ready specifications.
            </p>
          </div>
          {(onOpenWelcome || onOpenHelpCentre) && (
            <div className="ads-button-row">
              {onOpenWelcome && (
                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  onClick={onOpenWelcome}
                >
                  Overview &amp; Welcome
                </AdsButton>
              )}
              {onOpenHelpCentre && (
                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  iconBefore="info"
                  onClick={onOpenHelpCentre}
                >
                  Help Centre
                </AdsButton>
              )}
            </div>
          )}
        </section>
      ) : (
        <div className="ads-dialog-subhead">
          <div>
            <h2 className="ads-dialog-subhead__title">Switch PRD workspace</h2>
            <p className="ads-text-subtle">
              Choose another Confluence PRD or search by title, URL, or page ID.
            </p>
          </div>
          {onCancel && (
            <AdsButton
              appearance="subtle"
              spacing="compact"
              iconBefore="close"
              onClick={onCancel}
            >
              Close
            </AdsButton>
          )}
        </div>
      )}

      {/* 2. PRD search and discovery */}
      <section
        className="ads-selector-search-card"
        aria-labelledby="open-prd-heading"
      >
        <div className="ads-selector-search-card__head">
          <div className="ads-selector__heading-group">
            <h2 id="open-prd-heading" className="ads-section-title">
              Find a Confluence PRD
            </h2>
            {isRefreshingExisting && (
              <span className="ads-inline-status" role="status">
                Refreshing list...
              </span>
            )}
          </div>
          <AdsButton
            appearance="subtle"
            spacing="compact"
            iconBefore="refresh"
            isLoading={isLoading}
            disabled={isLoading}
            onClick={() => triggerSearch(queryInput, selectedSpaceId)}
          >
            {isLoading ? 'Refreshing...' : 'Refresh list'}
          </AdsButton>
        </div>

        <form className="ads-selector__search" onSubmit={handleSubmit} noValidate>
          <div className="ads-field ads-selector__search-field">
            <label htmlFor={searchInputId} className="ads-field__label">
              Page title, Confluence URL, or numeric page ID
            </label>
            <div className="ads-input-with-icon">
              <span className="ads-input-with-icon__icon" aria-hidden="true">
                <AdsIcon name="search" size="small" />
              </span>
              <input
                id={searchInputId}
                type="text"
                className={`ads-input ads-input--with-icon ${queryInput ? 'ads-input--has-clear' : ''
                  }`}
                aria-label="Search Confluence PRDs or paste Page URL / ID"
                aria-describedby={searchHelpId}
                aria-invalid={Boolean(validationMessage)}
                placeholder="Search by PRD title, paste a Confluence URL, or enter a page ID..."
                value={queryInput}
                onChange={(e) => {
                  setQueryInput(e.target.value);
                  if (validationMessage) {
                    setValidationMessage(null);
                  }
                }}
              />
              {queryInput && (
                <button
                  type="button"
                  className="ads-input-clear"
                  aria-label="Clear search query"
                  onClick={() => {
                    setQueryInput('');
                    setValidationMessage(null);
                    onSearch({
                      ...(selectedSpaceId ? { spaceId: selectedSpaceId } : {}),
                    });
                  }}
                >
                  <AdsIcon name="close" size="small" />
                </button>
              )}
            </div>
            <span id={searchHelpId} className="ads-field__helper">
              Supports title search, full Confluence page URLs, or numeric IDs.
            </span>
          </div>

          <div className="ads-field ads-selector__space-field">
            <label htmlFor={spaceSelectId} className="ads-field__label">
              Confluence space
            </label>
            <select
              id={spaceSelectId}
              className="ads-select"
              aria-label="Filter by Confluence space"
              value={selectedSpaceId}
              onChange={(e) => {
                const nextSpace = e.target.value;
                setSelectedSpaceId(nextSpace);
                triggerSearch(queryInput, nextSpace);
              }}
            >
              <option value="">All spaces</option>
              {spaces.map((space) => (
                <option key={space.id} value={space.id}>
                  {formatSpaceName(space)}
                </option>
              ))}
            </select>
          </div>

          <div className="ads-selector__submit-wrap">
            <AdsButton
              type="submit"
              appearance="primary"
              isLoading={isLoading}
              disabled={isLoading}
            >
              {submitLabel}
            </AdsButton>
          </div>
        </form>

        {validationMessage && (
          <AdsSectionMessage appearance="warning" title="Check your page link">
            {validationMessage}
          </AdsSectionMessage>
        )}

        {directLookupError && (
          <AdsSectionMessage
            appearance="error"
            title="Unable to open direct page link"
          >
            {directLookupError.message}
          </AdsSectionMessage>
        )}

        {resolvedDirectPage && (
          <div className="ads-selector__group">
            <div className="ads-selector__group-head">
              <h3 className="ads-selector__group-title">
                Matched Confluence page
              </h3>
            </div>
            <div className="ads-workspace-list">
              {resolvedDirectPage.hasSavedAnalysis ? (
                <RecentPrdRow
                  item={resolvedDirectPage}
                  isCurrent={currentPageId === resolvedDirectPage.pageId}
                  onSelect={onSelectPage}
                />
              ) : (
                <AccessiblePageRow
                  item={resolvedDirectPage}
                  isCurrent={currentPageId === resolvedDirectPage.pageId}
                  onSelect={onSelectPage}
                />
              )}
            </div>
          </div>
        )}
      </section>

      {error && (
        <AdsSectionMessage
          appearance="error"
          title="Unable to load Confluence pages"
          actions={
            error.retryable ? (
              <AdsButton
                appearance="default"
                spacing="compact"
                iconBefore="refresh"
                onClick={() => triggerSearch(queryInput, selectedSpaceId)}
              >
                Retry
              </AdsButton>
            ) : undefined
          }
        >
          {error.message}
        </AdsSectionMessage>
      )}

      {/* Initial loading state */}
      {isInitialLoading && (
        <div className="ads-stack-lg">
          <AdsSectionSkeleton
            label="Loading your PRD workspaces and accessible Confluence pages..."
            description="Checking saved workspaces and Confluence page permissions."
            rows={4}
          />
        </div>
      )}

      {/* 3. Recently opened / analysed PRD workspaces & Accessible Confluence pages */}
      {!isInitialLoading && (
        <div className="ads-selector-sections">
          {/* Recently opened PRDs */}
          {(recentPrds.length > 0 || (!hasFilters && !error)) && (
            <section
              className="ads-selector__group"
              aria-labelledby="recent-prds-heading"
            >
              <div className="ads-selector__group-head">
                <div>
                  <h3
                    id="recent-prds-heading"
                    className="ads-selector__group-title"
                  >
                    {mode === 'welcome'
                      ? `Recently Analysed PRDs (${recentPrds.length})`
                      : `Recently opened PRDs (${recentPrds.length})`}
                  </h3>
                  <p className="ads-selector__group-desc">
                    Resume existing PRD Lenses workspaces with saved
                    requirements, findings, and specifications.
                  </p>
                </div>
              </div>

              {recentPrds.length > 0 ? (
                <div className="ads-workspace-list">
                  {recentPrds.map((item) => (
                    <RecentPrdRow
                      key={`recent-${item.pageId}`}
                      item={item}
                      isCurrent={currentPageId === item.pageId}
                      onSelect={onSelectPage}
                    />
                  ))}
                </div>
              ) : (
                <div className="ads-inline-empty-note">
                  <span>
                    No saved PRD workspaces yet. Open any Confluence page below
                    to start analysing a PRD.
                  </span>
                </div>
              )}
            </section>
          )}

          {/* Accessible Confluence pages */}
          <section
            className="ads-selector__group"
            aria-labelledby="accessible-pages-heading"
          >
            <div className="ads-selector__group-head">
              <div>
                <h3
                  id="accessible-pages-heading"
                  className="ads-selector__group-title"
                >
                  Accessible Confluence pages ({deduplicatedAccessiblePages.length})
                </h3>
                <p className="ads-selector__group-desc">
                  Recently modified pages you can view in Confluence.
                </p>
              </div>
              {hasFilters && (
                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  onClick={handleClearFilters}
                >
                  Clear filters
                </AdsButton>
              )}
            </div>

            {deduplicatedAccessiblePages.length === 0 ? (
              recentPrds.length > 0 || resolvedDirectPage ? (
                <div className="ads-inline-empty-note">
                  <span>
                    {hasFilters
                      ? 'All matching Confluence pages appear in the sections above.'
                      : 'All currently listed Confluence pages already have active workspaces above.'}
                  </span>
                </div>
              ) : hasFilters ? (
                <AdsEmptyState
                  illustration="find-gaps"
                  heading="No matching Confluence pages found"
                  description={
                    <>
                      No accessible Confluence pages matched your current search
                      or space filter. Try another title, clear filters, or
                      paste a Confluence page URL or numeric page ID above.
                    </>
                  }
                  primaryAction={
                    <AdsButton appearance="default" onClick={handleClearFilters}>
                      Clear search filters
                    </AdsButton>
                  }
                />
              ) : (
                <AdsEmptyState
                  illustration="analyze-prd"
                  heading="No accessible Confluence pages available"
                  description={
                    <>
                      Confluence did not return any active pages for your
                      account. Verify your Confluence space permissions, paste a
                      page URL above, or launch PRD Lenses directly from any
                      page via <strong>More actions (•••) → PRD Lenses</strong>.
                    </>
                  }
                  primaryAction={
                    <AdsButton
                      appearance="default"
                      iconBefore="refresh"
                      onClick={() => triggerSearch(queryInput, selectedSpaceId)}
                    >
                      Refresh list
                    </AdsButton>
                  }
                />
              )
            ) : (
              <div className="ads-directory-list">
                {deduplicatedAccessiblePages.map((item) => (
                  <AccessiblePageRow
                    key={`page-${item.pageId}`}
                    item={item}
                    isCurrent={currentPageId === item.pageId}
                    onSelect={onSelectPage}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
