import React, { useId, useMemo, useRef, useState } from 'react';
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

export type PrdCollectionViewMode = 'card' | 'list';

export interface PrdSelectorPanelProps {
  mode: 'welcome' | 'workspace';
  currentPageId?: string | null;
  defaultViewMode?: PrdCollectionViewMode;
  isLoading: boolean;
  recentPrds: SelectablePrdSummary[];
  accessiblePages: SelectablePrdSummary[];
  spaces: ConfluenceSpaceInfo[];
  resolvedDirectPage: SelectablePrdSummary | null;
  directLookupError: ConfluencePageError | null;
  error: ConfluencePageError | null;
  onSearch: (params: { query?: string; spaceId?: string }) => void;
  onSelectPage: (pageId: string) => void;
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

function buildRecentMetricsLabel(item: SelectablePrdSummary): string | null {
  const parts: string[] = [];
  if (typeof item.requirementCount === 'number') {
    parts.push(
      `${item.requirementCount} ${item.requirementCount === 1 ? 'req' : 'reqs'}`,
    );
  }
  if (typeof item.findingCount === 'number') {
    parts.push(
      `${item.findingCount} ${item.findingCount === 1 ? 'finding' : 'findings'}`,
    );
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

const PrdStatusBadges: React.FC<{
  item: SelectablePrdSummary;
  isCurrent: boolean;
  variant: 'recent' | 'accessible';
}> = ({ item, isCurrent, variant }) => {
  if (variant === 'accessible') {
    return isCurrent ? (
      <div className="ads-prd-badges">
        <AdsLozenge appearance="inprogress">Current</AdsLozenge>
      </div>
    ) : null;
  }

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

  if (!isCurrent && !item.isAnalysisStale && !reviewMeta && !pubMeta) {
    return null;
  }

  return (
    <div className="ads-prd-badges">
      {isCurrent && <AdsLozenge appearance="inprogress">Current</AdsLozenge>}
      {item.isAnalysisStale && (
        <AdsLozenge appearance={freshness.appearance} icon={freshness.icon}>
          {`Stale · v${item.analyzedPageVersion}`}
        </AdsLozenge>
      )}
      {reviewMeta && (
        <AdsLozenge appearance={reviewMeta.appearance} icon={reviewMeta.icon}>
          {`Spec: ${reviewMeta.label}`}
        </AdsLozenge>
      )}
      {pubMeta && (
        <AdsLozenge appearance={pubMeta.appearance} icon={pubMeta.icon}>
          {pubMeta.label}
        </AdsLozenge>
      )}
    </div>
  );
};

const PrdViewToggle: React.FC<{
  value: PrdCollectionViewMode;
  controlsId: string;
  onChange: (next: PrdCollectionViewMode) => void;
}> = ({ value, controlsId, onChange }) => {
  const cardBtnRef = useRef<HTMLButtonElement | null>(null);
  const listBtnRef = useRef<HTMLButtonElement | null>(null);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      typeof HTMLElement !== 'undefined' &&
      'focusGroup' in HTMLElement.prototype
    ) {
      return;
    }
    const items = [cardBtnRef.current, listBtnRef.current].filter(
      Boolean,
    ) as HTMLButtonElement[];
    if (items.length < 2) {
      return;
    }
    const activeIndex = items.findIndex((el) => el === document.activeElement);
    if (activeIndex === -1) {
      return;
    }
    const isRtl =
      typeof window !== 'undefined' &&
      getComputedStyle(event.currentTarget).direction === 'rtl';
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (activeIndex + (isRtl ? -1 : 1) + items.length) % items.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (activeIndex + (isRtl ? 1 : -1) + items.length) % items.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = items.length - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      items[nextIndex].focus();
    }
  };

  return (
    <div
      role="toolbar"
      aria-label="PRD layout options"
      aria-controls={controlsId}
      className="ads-view-toolbar"
      onKeyDown={handleKeyDown}
      {...({ focusgroup: 'toolbar wrap' } as React.HTMLAttributes<HTMLDivElement>)}
    >
      <div role="group" aria-label="View mode" className="ads-view-toggle">
        <button
          ref={cardBtnRef}
          type="button"
          className="ads-view-toggle__btn"
          aria-pressed={value === 'card'}
          aria-label="Card view"
          title="Card view"
          onClick={() => onChange('card')}
        >
          <AdsIcon name="overview" size="medium" />
        </button>
        <button
          ref={listBtnRef}
          type="button"
          className="ads-view-toggle__btn"
          aria-pressed={value === 'list'}
          aria-label="List view"
          title="List view"
          onClick={() => onChange('list')}
        >
          <AdsIcon name="list-rows" size="medium" />
        </button>
      </div>
    </div>
  );
};

const PrdDiscoveryCard: React.FC<{
  item: SelectablePrdSummary;
  variant: 'recent' | 'accessible';
  isCurrent: boolean;
  onSelect: (pageId: string) => void;
}> = ({ item, variant, isCurrent, onSelect }) => {
  const shortDate = formatShortDate(
    variant === 'recent'
      ? (item.lastActivityAt ?? item.lastModifiedAt)
      : (item.lastModifiedAt ?? item.lastActivityAt),
  );
  const fullTimestamp = formatTimestamp(
    variant === 'recent'
      ? (item.lastActivityAt ?? item.lastModifiedAt)
      : (item.lastModifiedAt ?? item.lastActivityAt),
  );
  const spaceLabel = formatSpaceName(item.space);
  const metricsLabel =
    variant === 'recent' ? buildRecentMetricsLabel(item) : null;
  const actionLabel =
    variant === 'recent'
      ? isCurrent
        ? 'Reload'
        : 'Open workspace'
      : isCurrent
        ? 'Reload PRD'
        : 'Open PRD';

  return (
    <article
      className={`ads-prd-card ${isCurrent ? 'ads-prd-card--current' : ''}`}
    >
      <div className="ads-prd-card__top">
        <span
          className={`ads-prd-card__icon-box ${
            variant === 'recent' ? 'ads-prd-card__icon-box--workspace' : ''
          }`}
          aria-hidden="true"
        >
          <AdsIcon name="page" size="small" />
        </span>
        <span className="ads-prd-card__version">
          {variant === 'recent' ? `v${item.versionNumber}` : `PRD v${item.versionNumber}`}
        </span>
      </div>

      <div className="ads-prd-card__body">
        <h4 className="ads-prd-card__title" title={item.title}>
          {item.title}
        </h4>
        <p className="ads-prd-card__space" title={spaceLabel}>
          {spaceLabel}
        </p>

        <PrdStatusBadges
          item={item}
          isCurrent={isCurrent}
          variant={variant}
        />

        {metricsLabel && (
          <p className="ads-prd-card__metrics">{metricsLabel}</p>
        )}
      </div>

      <div className="ads-prd-card__footer">
        <span
          className="ads-prd-card__updated"
          title={fullTimestamp ? `Updated ${fullTimestamp}` : undefined}
        >
          {shortDate ? `Updated ${shortDate}` : 'Confluence page'}
        </span>
        <AdsButton
          appearance={variant === 'recent' && !isCurrent ? 'primary' : 'default'}
          spacing="compact"
          iconAfter={
            variant === 'recent' && !isCurrent ? 'arrow-right' : undefined
          }
          onClick={() => onSelect(item.pageId)}
        >
          {actionLabel}
        </AdsButton>
      </div>
    </article>
  );
};

const PrdDiscoveryTable: React.FC<{
  items: SelectablePrdSummary[];
  variant: 'recent' | 'accessible';
  currentPageId?: string | null;
  headingId: string;
  caption: string;
  onSelect: (pageId: string) => void;
}> = ({ items, variant, currentPageId, headingId, caption, onSelect }) => {
  const showDetailsCol = variant === 'recent';

  return (
    <div
      className="ads-prd-table-wrap"
      role="region"
      tabIndex={0}
      aria-labelledby={headingId}
    >
      <table
        className={`ads-prd-table ${
          showDetailsCol ? 'ads-prd-table--recent' : 'ads-prd-table--accessible'
        }`}
      >
        <caption className="ads-sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className="ads-prd-table__col-page">
              Page
            </th>
            <th scope="col" className="ads-prd-table__col-space">
              Space
            </th>
            <th scope="col" className="ads-prd-table__col-version">
              Version
            </th>
            {showDetailsCol && (
              <th scope="col" className="ads-prd-table__col-details">
                Details
              </th>
            )}
            <th scope="col" className="ads-prd-table__col-updated">
              Updated
            </th>
            <th scope="col" className="ads-prd-table__col-action">
              <span className="ads-sr-only">Action</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const isCurrent = currentPageId === item.pageId;
            const spaceLabel = formatSpaceName(item.space);
            const metricsLabel = showDetailsCol
              ? buildRecentMetricsLabel(item)
              : null;
            const dateLabel =
              variant === 'recent'
                ? formatShortDate(item.lastActivityAt ?? item.lastModifiedAt)
                : formatShortDate(item.lastModifiedAt ?? item.lastActivityAt);
            const fullTimestamp = formatTimestamp(
              variant === 'recent'
                ? (item.lastActivityAt ?? item.lastModifiedAt)
                : (item.lastModifiedAt ?? item.lastActivityAt),
            );
            const actionLabel =
              variant === 'recent'
                ? isCurrent
                  ? 'Reload workspace'
                  : 'Open workspace'
                : isCurrent
                  ? 'Reload PRD'
                  : 'Open PRD';

            return (
              <tr
                key={`${variant}-${item.pageId}`}
                className={isCurrent ? 'ads-prd-table__row--current' : undefined}
              >
                <th scope="row" className="ads-prd-table__page-cell">
                  <div className="ads-prd-table__page-inner">
                    <AdsIcon
                      name="page"
                      size="small"
                      className="ads-prd-table__icon"
                    />
                    <div className="ads-prd-table__page-text">
                      <span className="ads-prd-table__title" title={item.title}>
                        {item.title}
                      </span>
                      <PrdStatusBadges
                        item={item}
                        isCurrent={isCurrent}
                        variant={variant}
                      />
                    </div>
                  </div>
                </th>
                <td
                  data-label="Space"
                  className="ads-prd-table__meta-cell ads-prd-table__space-cell"
                  title={spaceLabel}
                >
                  {spaceLabel}
                </td>
                <td
                  data-label="Version"
                  className="ads-prd-table__meta-cell ads-prd-table__version-cell"
                >
                  <code>v{item.versionNumber}</code>
                </td>
                {showDetailsCol && (
                  <td
                    data-label="Details"
                    className="ads-prd-table__meta-cell ads-prd-table__details-cell"
                  >
                    {metricsLabel ?? '—'}
                  </td>
                )}
                <td
                  data-label="Updated"
                  className="ads-prd-table__meta-cell ads-prd-table__updated-cell"
                  title={fullTimestamp ?? undefined}
                >
                  {dateLabel ?? '—'}
                </td>
                <td className="ads-prd-table__action-cell">
                  <AdsButton
                    appearance={
                      variant === 'recent' && !isCurrent ? 'primary' : 'default'
                    }
                    spacing="compact"
                    iconAfter={
                      variant === 'recent' && !isCurrent
                        ? 'arrow-right'
                        : undefined
                    }
                    onClick={() => onSelect(item.pageId)}
                  >
                    {actionLabel}
                  </AdsButton>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export const PrdSelectorPanel: React.FC<PrdSelectorPanelProps> = ({
  mode,
  currentPageId,
  defaultViewMode = 'card',
  isLoading,
  recentPrds,
  accessiblePages,
  spaces,
  resolvedDirectPage,
  directLookupError,
  error,
  onSearch,
  onSelectPage,
  onOpenWelcome,
  onOpenHelpCentre,
}) => {
  const [queryInput, setQueryInput] = useState('');
  const [selectedSpaceId, setSelectedSpaceId] = useState('');
  const [viewMode, setViewMode] =
    useState<PrdCollectionViewMode>(defaultViewMode);
  const [validationMessage, setValidationMessage] = useState<string | null>(
    null,
  );
  const searchInputId = useId();
  const spaceSelectId = useId();
  const searchHelpId = useId();
  const sectionsContainerId = useId();

  const deduplicatedAccessiblePages = useMemo(() => {
    const recentIds = new Set(recentPrds.map((item) => item.pageId));
    return accessiblePages.filter((item) => !recentIds.has(item.pageId));
  }, [accessiblePages, recentPrds]);

  const hasFilters = Boolean(queryInput.trim() || selectedSpaceId);
  const totalVisiblePages =
    recentPrds.length + deduplicatedAccessiblePages.length;
  const hasAnyResults =
    totalVisiblePages > 0 || Boolean(resolvedDirectPage);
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
      ) : (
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

        <form className="ads-discovery-bar" onSubmit={handleSubmit} noValidate>
          <div className="ads-discovery-bar__search">
            <label htmlFor={searchInputId} className="ads-sr-only">
              Page title, Confluence URL, or numeric page ID
            </label>
            <div className="ads-input-with-icon">
              <span className="ads-input-with-icon__icon" aria-hidden="true">
                <AdsIcon name="search" size="small" />
              </span>
              <input
                id={searchInputId}
                type="text"
                className={`ads-input ads-input--with-icon ${
                  queryInput ? 'ads-input--has-clear' : ''
                }`}
                aria-label="Search Confluence PRDs or paste Page URL / ID"
                aria-describedby={searchHelpId}
                aria-invalid={Boolean(validationMessage)}
                placeholder="Search by title, paste a Confluence URL, or enter a page ID..."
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
          </div>

          <div className="ads-discovery-bar__space">
            <label htmlFor={spaceSelectId} className="ads-sr-only">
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

          <div className="ads-discovery-bar__actions">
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

        <span id={searchHelpId} className="ads-discovery-bar__helper">
          Supports title search, full Confluence page URLs, or numeric page IDs.
        </span>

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
              <h3
                id="matched-page-heading"
                className="ads-selector__group-title"
              >
                Matched Confluence page
              </h3>
            </div>
            {viewMode === 'card' ? (
              <div className="ads-prd-grid ads-prd-grid--single">
                <PrdDiscoveryCard
                  item={resolvedDirectPage}
                  variant={
                    resolvedDirectPage.hasSavedAnalysis ? 'recent' : 'accessible'
                  }
                  isCurrent={currentPageId === resolvedDirectPage.pageId}
                  onSelect={onSelectPage}
                />
              </div>
            ) : (
              <PrdDiscoveryTable
                items={[resolvedDirectPage]}
                variant={
                  resolvedDirectPage.hasSavedAnalysis ? 'recent' : 'accessible'
                }
                currentPageId={currentPageId}
                headingId="matched-page-heading"
                caption="Matched Confluence page"
                onSelect={onSelectPage}
              />
            )}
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

      {/* 3. Shared view toggle + Recently opened PRDs & Accessible Confluence pages */}
      {!isInitialLoading && (
        <div id={sectionsContainerId} className="ads-selector-sections">
          <div className="ads-discovery-controls">
            <div className="ads-discovery-controls__summary">
              <span>
                Showing {totalVisiblePages}{' '}
                {totalVisiblePages === 1 ? 'page' : 'pages'}
              </span>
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
            <PrdViewToggle
              value={viewMode}
              controlsId={sectionsContainerId}
              onChange={setViewMode}
            />
          </div>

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
                viewMode === 'card' ? (
                  <div className="ads-prd-grid">
                    {recentPrds.map((item) => (
                      <PrdDiscoveryCard
                        key={`recent-${item.pageId}`}
                        item={item}
                        variant="recent"
                        isCurrent={currentPageId === item.pageId}
                        onSelect={onSelectPage}
                      />
                    ))}
                  </div>
                ) : (
                  <PrdDiscoveryTable
                    items={recentPrds}
                    variant="recent"
                    currentPageId={currentPageId}
                    headingId="recent-prds-heading"
                    caption="Recently opened PRDs"
                    onSelect={onSelectPage}
                  />
                )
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
            ) : viewMode === 'card' ? (
              <div className="ads-prd-grid">
                {deduplicatedAccessiblePages.map((item) => (
                  <PrdDiscoveryCard
                    key={`page-${item.pageId}`}
                    item={item}
                    variant="accessible"
                    isCurrent={currentPageId === item.pageId}
                    onSelect={onSelectPage}
                  />
                ))}
              </div>
            ) : (
              <PrdDiscoveryTable
                items={deduplicatedAccessiblePages}
                variant="accessible"
                currentPageId={currentPageId}
                headingId="accessible-pages-heading"
                caption="Accessible Confluence pages"
                onSelect={onSelectPage}
              />
            )}
          </section>
        </div>
      )}
    </div>
  );
};
