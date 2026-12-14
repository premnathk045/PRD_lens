import React, { useState } from 'react';
import type { CurrentPageStatus } from '../hooks/useCurrentPage';
import type {
  ConfluenceContentBlock,
  ConfluenceErrorCode,
  ConfluencePageContext,
  ConfluencePageData,
  ConfluencePageError,
} from '../types';
import { formatSpaceName, formatTimestamp } from '../utils/statusPresentation';
import {
  AdsButton,
  AdsDisclosure,
  AdsEmptyState,
  AdsLozenge,
  AdsPageHeader,
  AdsSectionMessage,
  AdsSectionSkeleton,
  type AdsLozengeAppearance,
} from './ads';

interface CurrentPrdSectionProps {
  status: CurrentPageStatus;
  page: ConfluencePageData | null;
  context: ConfluencePageContext | null;
  error: ConfluencePageError | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  sourceFreshnessLabel?: string;
  sourceFreshnessPillClass?: string;
  analyzedPageVersion?: number | null;
  isAnalysisStale?: boolean;
  onOpenRequirements?: () => void;
  onOpenOriginalPage?: (url: string) => void;
}

const ERROR_TITLES: Record<ConfluenceErrorCode, string> = {
  MISSING_PAGE_CONTEXT: 'Page Context Unavailable',
  INVALID_PAGE_ID: 'Invalid Confluence Page ID',
  PAGE_ARCHIVED: 'Confluence Page Archived',
  UNSUPPORTED_CONTENT_TYPE: 'Unsupported Content Type',
  PAGE_NOT_FOUND: 'Confluence Page Not Found',
  PERMISSION_DENIED: 'Permission Denied',
  CONFLUENCE_API_ERROR: 'Confluence API Error',
  INVALID_RESPONSE: 'Unexpected Page Response',
  NETWORK_ERROR: 'Network Connection Error',
};

function mapFreshnessPillToAppearance(
  pillClass?: string,
): AdsLozengeAppearance {
  if (!pillClass) {
    return 'default';
  }
  if (pillClass.includes('success')) {
    return 'success';
  }
  if (pillClass.includes('warning')) {
    return 'moved';
  }
  if (pillClass.includes('danger')) {
    return 'removed';
  }
  if (pillClass.includes('scaffold')) {
    return 'inprogress';
  }
  return 'default';
}

const ConfluenceBlockItem: React.FC<{ block: ConfluenceContentBlock }> = ({
  block,
}) => {
  switch (block.type) {
    case 'heading': {
      const levelClass = `prd-block__heading prd-block__heading--h${block.level}`;
      return <p className={levelClass}>{block.text}</p>;
    }
    case 'paragraph':
      return <p className="prd-block__paragraph">{block.text}</p>;
    case 'list':
      return block.ordered ? (
        <ol className="prd-block__list">
          {block.items.map((item, idx) => (
            <li key={`${idx}-${item.slice(0, 24)}`}>{item}</li>
          ))}
        </ol>
      ) : (
        <ul className="prd-block__list">
          {block.items.map((item, idx) => (
            <li key={`${idx}-${item.slice(0, 24)}`}>{item}</li>
          ))}
        </ul>
      );
    case 'taskList':
      return (
        <ul className="prd-block__tasks">
          {block.items.map((item, idx) => (
            <li
              key={`${idx}-${item.text.slice(0, 24)}`}
              className="prd-block__task-item"
            >
              <span
                className={`prd-task-box ${item.done ? 'prd-task-box--done' : ''}`}
                aria-hidden="true"
              >
                {item.done ? '✓' : ''}
              </span>
              <span>{item.text}</span>
            </li>
          ))}
        </ul>
      );
    case 'blockquote':
      return <blockquote className="prd-block__quote">{block.text}</blockquote>;
    case 'code':
      return (
        <div className="prd-block__code-wrap">
          {block.language && (
            <span className="prd-block__code-lang">{block.language}</span>
          )}
          <pre className="prd-block__code">
            <code>{block.text}</code>
          </pre>
        </div>
      );
    case 'table':
      return (
        <div
          className="ads-table-wrap"
          role="region"
          tabIndex={0}
          aria-label="PRD table"
        >
          <table className="ads-table">
            {block.headers.length > 0 && (
              <thead>
                <tr>
                  {block.headers.map((header, idx) => (
                    <th key={`${idx}-${header.slice(0, 20)}`}>{header}</th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {block.rows.map((row, rowIdx) => (
                <tr key={rowIdx}>
                  {row.map((cell, cellIdx) => (
                    <td key={`${rowIdx}-${cellIdx}`}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'macro':
      return (
        <div className="prd-block__macro">
          <div className="prd-block__macro-header">
            <AdsLozenge appearance="inprogress">{block.name}</AdsLozenge>
            {block.title && (
              <strong className="prd-block__macro-title">{block.title}</strong>
            )}
          </div>
          {block.text && <p className="prd-block__macro-body">{block.text}</p>}
        </div>
      );
    case 'divider':
      return <hr className="prd-block__divider" />;
  }
};

export const CurrentPrdSection: React.FC<CurrentPrdSectionProps> = ({
  status,
  page,
  context,
  error,
  isRefreshing,
  onRefresh,
  sourceFreshnessLabel,
  sourceFreshnessPillClass,
  analyzedPageVersion,
  isAnalysisStale = false,
  onOpenRequirements,
  onOpenOriginalPage,
}) => {
  const [showRawSource, setShowRawSource] = useState(false);

  const statusConfig: Record<
    CurrentPageStatus,
    { label: string; appearance: AdsLozengeAppearance }
  > = {
    idle: { label: 'No PRD selected', appearance: 'default' },
    loading: { label: 'Loading', appearance: 'inprogress' },
    success: {
      label: page ? `Version ${page.version.number}` : 'Loaded',
      appearance: 'success',
    },
    empty: {
      label: page ? `Version ${page.version.number} · Empty` : 'Empty',
      appearance: 'moved',
    },
    error: { label: 'Unavailable', appearance: 'removed' },
  };

  const pill = statusConfig[status];
  const retrievedLabel = formatTimestamp(page?.retrievedAt);
  const versionUpdatedLabel = formatTimestamp(page?.version.createdAt);

  const handleOpenOriginal = (
    event: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>,
    url: string,
  ) => {
    event.preventDefault();
    if (onOpenOriginalPage) {
      onOpenOriginalPage(url);
      return;
    }
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <section
      className="ads-workspace-section"
      aria-labelledby="section-current-prd"
      aria-busy={status === 'loading' || isRefreshing}
    >
      <AdsPageHeader
        title="Current PRD"
        titleId="section-current-prd"
        lozenges={
          <>
            <AdsLozenge appearance={pill.appearance}>{pill.label}</AdsLozenge>
            {sourceFreshnessLabel && (
              <AdsLozenge
                appearance={mapFreshnessPillToAppearance(
                  sourceFreshnessPillClass,
                )}
              >
                {sourceFreshnessLabel}
              </AdsLozenge>
            )}
          </>
        }
        subtitle="Read-only view of the live Confluence source document used for extraction and traceability."
        actions={
          <>
            {page?.webUrl && (
              <a
                href={page.webUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ads-btn ads-btn--default ads-btn--spacing-compact ads-link-btn"
                onClick={(e) => handleOpenOriginal(e, page.webUrl!)}
              >
                <span>Open in Confluence</span>
                <span aria-hidden="true">↗</span>
              </a>
            )}
            <AdsButton
              appearance="default"
              spacing="compact"
              iconBefore="refresh"
              onClick={onRefresh}
              isLoading={isRefreshing}
              disabled={status === 'loading' || status === 'idle' || isRefreshing}
            >
              {isRefreshing ? 'Refreshing...' : 'Refresh from Confluence'}
            </AdsButton>
          </>
        }
      />

      {status === 'loading' && (
        <AdsSectionSkeleton
          label="Retrieving Confluence page..."
          description="Fetching page metadata and content via Confluence REST API v2."
          rows={3}
        />
      )}

      {status === 'error' && error && (
        <AdsSectionMessage
          appearance="error"
          title={ERROR_TITLES[error.code]}
          actions={
            error.retryable ? (
              <AdsButton
                appearance="default"
                spacing="compact"
                iconBefore="refresh"
                isLoading={isRefreshing}
                onClick={onRefresh}
              >
                Retry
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
          {context && (
            <AdsDisclosure title="Context details" defaultOpen={false}>
              <dl className="ads-kv-grid">
                <div>
                  <dt>Page ID</dt>
                  <dd>
                    <code>{context.contentId ?? 'Unavailable'}</code>
                  </dd>
                </div>
                <div>
                  <dt>Content Type</dt>
                  <dd>
                    <code>{context.contentType ?? 'Unavailable'}</code>
                  </dd>
                </div>
                <div>
                  <dt>Space</dt>
                  <dd>
                    <code>
                      {context.spaceKey ?? context.spaceId ?? 'Unavailable'}
                    </code>
                  </dd>
                </div>
              </dl>
            </AdsDisclosure>
          )}
        </AdsSectionMessage>
      )}

      {(status === 'success' || status === 'empty') && page && (
        <div className="ads-prd-document">
          {isAnalysisStale && (
            <AdsSectionMessage
              appearance="warning"
              title="Source PRD has changed since last analysis"
              actions={
                onOpenRequirements ? (
                  <AdsButton
                    appearance="primary"
                    spacing="compact"
                    onClick={onOpenRequirements}
                  >
                    Review in Requirements
                  </AdsButton>
                ) : undefined
              }
            >
              Confluence is currently at <strong>v{page.version.number}</strong>
              {typeof analyzedPageVersion === 'number'
                ? `, while your saved extraction was generated from v${analyzedPageVersion}`
                : ''}
              . Re-run Requirements Extraction to keep downstream specifications
              synchronized.
            </AdsSectionMessage>
          )}

          <div className="ads-prd-document__meta-header">
            <h3 className="ads-prd-document__title">{page.title}</h3>
            <div className="ads-inline-meta">
              <span>{formatSpaceName(page.space)}</span>
              <span aria-hidden="true">·</span>
              <span>
                Version <code>v{page.version.number}</code>
                {versionUpdatedLabel ? ` (${versionUpdatedLabel})` : ''}
              </span>
              {retrievedLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Synced {retrievedLabel}</span>
                </>
              )}
            </div>
          </div>

          {status === 'empty' ? (
            <AdsEmptyState
              illustration="analyze-prd"
              heading="This Confluence page has no content yet"
              description="Add product requirements to the Confluence page, then click Refresh from Confluence to load the updated PRD."
              primaryAction={
                <AdsButton
                  appearance="primary"
                  iconBefore="refresh"
                  isLoading={isRefreshing}
                  onClick={onRefresh}
                >
                  Refresh from Confluence
                </AdsButton>
              }
            />
          ) : (
            <article
              className="ads-prd-document__reading-surface"
              aria-label="Confluence page content"
            >
              {page.body.blocks.map((block, index) => (
                <ConfluenceBlockItem key={index} block={block} />
              ))}
            </article>
          )}

          <AdsDisclosure title="Page metadata & source body">
            <dl className="ads-kv-grid">
              <div>
                <dt>Page ID</dt>
                <dd>
                  <code>{page.id}</code>
                </dd>
              </div>
              <div>
                <dt>Space ID</dt>
                <dd>
                  <code>{page.space.id}</code>
                </dd>
              </div>
              <div>
                <dt>Space Key</dt>
                <dd>
                  <code>{page.space.key ?? 'N/A'}</code>
                </dd>
              </div>
              <div>
                <dt>Content Type</dt>
                <dd>
                  <code>
                    {page.contentType}
                    {page.contentSubtype ? ` (${page.contentSubtype})` : ''}
                  </code>
                </dd>
              </div>
              <div>
                <dt>Body Representation</dt>
                <dd>
                  <code>{page.body.representation}</code>
                </dd>
              </div>
              <div>
                <dt>Extension Location</dt>
                <dd>
                  <code>{context?.location ?? 'N/A'}</code>
                </dd>
              </div>
            </dl>

            {page.body.rawValue.length > 0 && (
              <div className="ads-raw-source">
                <AdsButton
                  appearance="link"
                  spacing="compact"
                  iconBefore="code"
                  onClick={() => setShowRawSource((prev) => !prev)}
                >
                  {showRawSource
                    ? 'Hide raw storage body'
                    : 'Show raw storage body'}
                </AdsButton>
                {showRawSource && (
                  <pre className="ads-code-block">
                    <code>{page.body.rawValue}</code>
                  </pre>
                )}
              </div>
            )}
          </AdsDisclosure>
        </div>
      )}
    </section>
  );
};
