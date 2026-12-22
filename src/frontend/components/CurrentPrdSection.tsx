import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CurrentPageStatus } from '../hooks/useCurrentPage';
import type {
  ConfluenceContentBlock,
  ConfluenceErrorCode,
  ConfluencePageContext,
  ConfluencePageData,
  ConfluencePageError,
} from '../types';
import { formatTimestamp } from '../utils/statusPresentation';
import { isEmbeddedInIframe } from './WorkspaceSidebar';
import {
  AdsButton,
  AdsDisclosure,
  AdsEmptyState,
  AdsIcon,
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

// Matches --ads-confluence-header-height (56px) + --ads-prd-rail-gap (16px) in app.css.
const CONFLUENCE_HEADER_HEIGHT_PX = 56;
const RAIL_STICKY_GAP_PX = 16;
const RAIL_STICKY_BOTTOM_GAP_PX = 16;
const RAIL_STICKY_TOP_OFFSET_PX =
  CONFLUENCE_HEADER_HEIGHT_PX + RAIL_STICKY_GAP_PX;
const RAIL_MIN_HEIGHT_PX = 240;
const RAIL_BAND_HEIGHT_PX = 200;
const RAIL_MAX_PROBE_BANDS = 80;
const RAIL_BAND_THRESHOLDS = Array.from({ length: 101 }, (_, i) => i / 100);
const RAIL_STACK_MEDIA_QUERY = '(max-width: 1080px)';

export interface StickyRailMetricsInput {
  columnTop: number;
  columnHeight: number;
  railHeight: number;
  intersectionTop: number;
  visibleSliceHeight: number;
  clippedAtTop: boolean;
  clippedAtBottom: boolean;
  knownViewportHeight: number | null;
}

export interface StickyRailMetrics {
  stickyOffset: number;
  maxHeight: number | null;
  knownViewportHeight: number | null;
}

/**
 * Computes sticky translate offset and viewport-constrained max-height for the
 * Current PRD rail inside an auto-resized cross-origin Forge iframe.
 */
export function computeStickyRailMetrics(
  input: StickyRailMetricsInput,
): StickyRailMetrics {
  const {
    columnTop,
    columnHeight,
    railHeight,
    intersectionTop,
    visibleSliceHeight,
    clippedAtTop,
    clippedAtBottom,
    knownViewportHeight,
  } = input;

  // When the column spans both above and below the outer scrollport,
  // visibleSliceHeight matches the real Confluence viewport height.
  const updatedKnownViewportHeight =
    clippedAtTop && clippedAtBottom && visibleSliceHeight > 0
      ? visibleSliceHeight
      : knownViewportHeight;

  const measuredViewportHeight =
    updatedKnownViewportHeight ??
    (clippedAtBottom && visibleSliceHeight > 0 ? visibleSliceHeight : null);

  const naturalOffset = clippedAtTop
    ? Math.max(0, intersectionTop - columnTop)
    : 0;
  const easedGap = clippedAtTop
    ? Math.min(RAIL_STICKY_TOP_OFFSET_PX, naturalOffset)
    : 0;

  let maxHeight: number | null = null;
  if (measuredViewportHeight !== null) {
    const reservedTop = clippedAtTop ? easedGap : 0;
    maxHeight = Math.max(
      RAIL_MIN_HEIGHT_PX,
      Math.round(
        measuredViewportHeight - reservedTop - RAIL_STICKY_BOTTOM_GAP_PX,
      ),
    );
  }

  if (!clippedAtTop) {
    return {
      stickyOffset: 0,
      maxHeight,
      knownViewportHeight: updatedKnownViewportHeight,
    };
  }

  const effectiveRailHeight =
    maxHeight !== null ? Math.min(railHeight, maxHeight) : railHeight;
  const maxOffset = Math.max(0, columnHeight - effectiveRailHeight);
  const stickyOffset = Math.round(
    Math.min(maxOffset, naturalOffset + easedGap),
  );

  return {
    stickyOffset,
    maxHeight,
    knownViewportHeight: updatedKnownViewportHeight,
  };
}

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

interface HeadingOutlineItem {
  id: string;
  blockIndex: number;
  level: number;
  text: string;
}

function slugifyHeading(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 48);
  return cleaned || 'section';
}

function computeDocumentStats(page: ConfluencePageData | null): {
  headings: number;
  tables: number;
  tasks: number;
  words: number;
  readMinutes: number;
} {
  if (!page) {
    return { headings: 0, tables: 0, tasks: 0, words: 0, readMinutes: 1 };
  }
  let headings = 0;
  let tables = 0;
  let tasks = 0;
  for (const block of page.body.blocks) {
    if (block.type === 'heading') {
      headings += 1;
    } else if (block.type === 'table') {
      tables += 1;
    } else if (block.type === 'taskList') {
      tasks += block.items.length;
    }
  }
  const rawWords = page.body.plainText.trim();
  const words = rawWords ? rawWords.split(/\s+/).length : 0;
  const readMinutes = Math.max(1, Math.ceil(words / 220));
  return { headings, tables, tasks, words, readMinutes };
}

const ConfluenceBlockItem: React.FC<{
  block: ConfluenceContentBlock;
  headingId?: string;
}> = ({ block, headingId }) => {
  switch (block.type) {
    case 'heading': {
      const levelClass = `prd-block__heading prd-block__heading--h${block.level} ads-prd-editorial-heading ads-prd-editorial-heading--h${block.level}`;
      return (
        <p id={headingId} tabIndex={headingId ? -1 : undefined} className={levelClass}>
          {block.text}
        </p>
      );
    }
    case 'paragraph':
      return <p className="prd-block__paragraph ads-prd-measure">{block.text}</p>;
    case 'list':
      return block.ordered ? (
        <ol className="prd-block__list ads-prd-measure">
          {block.items.map((item, idx) => (
            <li key={`${idx}-${item.slice(0, 24)}`}>{item}</li>
          ))}
        </ol>
      ) : (
        <ul className="prd-block__list ads-prd-measure">
          {block.items.map((item, idx) => (
            <li key={`${idx}-${item.slice(0, 24)}`}>{item}</li>
          ))}
        </ul>
      );
    case 'taskList':
      return (
        <ul className="prd-block__tasks ads-prd-measure">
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
              <span className={item.done ? 'ads-prd-task-done' : undefined}>
                {item.text}
              </span>
            </li>
          ))}
        </ul>
      );
    case 'blockquote':
      return (
        <blockquote className="prd-block__quote ads-prd-measure">
          {block.text}
        </blockquote>
      );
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
          className="ads-table-wrap ads-prd-table-wrap"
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
        <div className="prd-block__macro ads-prd-measure">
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
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const [iframeMode, setIframeMode] = useState(false);
  const [stickyOffset, setStickyOffset] = useState(0);
  const [iframeMaxHeight, setIframeMaxHeight] = useState<number | null>(null);
  const [bandCount, setBandCount] = useState(0);
  const idPrefix = useId().replace(/:/g, '');

  const railColumnRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLElement | null>(null);
  const probeTrackRef = useRef<HTMLDivElement | null>(null);
  const tocListRef = useRef<HTMLUListElement | null>(null);
  const knownViewportHeightRef = useRef<number | null>(null);

  const outlineItems = useMemo<HeadingOutlineItem[]>(() => {
    if (!page) {
      return [];
    }
    const items: HeadingOutlineItem[] = [];
    page.body.blocks.forEach((block, blockIndex) => {
      if (block.type === 'heading' && block.level <= 3 && block.text.trim()) {
        items.push({
          id: `${idPrefix}-h-${blockIndex}-${slugifyHeading(block.text)}`,
          blockIndex,
          level: block.level,
          text: block.text.trim(),
        });
      }
    });
    return items;
  }, [idPrefix, page]);

  const headingIdByBlockIndex = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of outlineItems) {
      map.set(item.blockIndex, item.id);
    }
    return map;
  }, [outlineItems]);

  const docStats = useMemo(() => computeDocumentStats(page), [page]);

  useEffect(() => {
    if (outlineItems.length === 0) {
      setActiveHeadingId(null);
      return;
    }
    setActiveHeadingId(outlineItems[0].id);

    if (typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) => a.boundingClientRect.top - b.boundingClientRect.top,
          );
        if (visible[0]?.target.id) {
          setActiveHeadingId(visible[0].target.id);
        }
      },
      { rootMargin: '-12% 0px -70% 0px', threshold: 0 },
    );

    for (const item of outlineItems) {
      const el = document.getElementById(item.id);
      if (el) {
        observer.observe(el);
      }
    }

    return () => observer.disconnect();
  }, [outlineItems]);

  // Keep the active outline item visible inside the independently scrolling
  // outline list without affecting the main document scroll position.
  useEffect(() => {
    if (!activeHeadingId || !tocListRef.current) {
      return;
    }
    const container = tocListRef.current;
    if (container.scrollHeight <= container.clientHeight) {
      return;
    }
    const buttons = container.querySelectorAll<HTMLButtonElement>(
      '[data-outline-id]',
    );
    let activeButton: HTMLButtonElement | null = null;
    for (const button of buttons) {
      if (button.dataset.outlineId === activeHeadingId) {
        activeButton = button;
        break;
      }
    }
    if (!activeButton) {
      return;
    }
    const containerRect = container.getBoundingClientRect();
    const itemRect = activeButton.getBoundingClientRect();
    const padding = 8;

    if (itemRect.top < containerRect.top + padding) {
      container.scrollTop += itemRect.top - containerRect.top - padding;
    } else if (itemRect.bottom > containerRect.bottom - padding) {
      container.scrollTop += itemRect.bottom - containerRect.bottom + padding;
    }
  }, [activeHeadingId]);

  // Detect embedded Forge iframe mode on the client only (keeps SSR output clean).
  useEffect(() => {
    setIframeMode(isEmbeddedInIframe());
  }, []);

  // Measure rail column height inside embedded Forge iframe to size the
  // IntersectionObserver band track without mutating document flow height.
  useEffect(() => {
    if (!iframeMode || status !== 'success' || !page || typeof window === 'undefined') {
      setBandCount(0);
      setStickyOffset(0);
      setIframeMaxHeight(null);
      knownViewportHeightRef.current = null;
      return;
    }

    const column = railColumnRef.current;
    if (!column) {
      setBandCount(0);
      return;
    }

    const measure = () => {
      const height = column.getBoundingClientRect().height;
      const needed =
        height > 0
          ? Math.min(
              RAIL_MAX_PROBE_BANDS,
              Math.max(1, Math.ceil(height / RAIL_BAND_HEIGHT_PX)),
            )
          : 0;
      setBandCount((prev) => (prev === needed ? prev : needed));
    };

    measure();

    const handleResize = () => {
      knownViewportHeightRef.current = null;
      measure();
    };

    if (typeof ResizeObserver !== 'undefined') {
      const resizeObserver = new ResizeObserver(measure);
      resizeObserver.observe(column);
      window.addEventListener('resize', handleResize);
      return () => {
        resizeObserver.disconnect();
        window.removeEventListener('resize', handleResize);
      };
    }

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [iframeMode, status, page?.id]);

  // Cross-origin iframe sticky tracking: matches WorkspaceSidebar so the rail
  // tracks the outer Confluence scrollport and caps height to the real viewport.
  useEffect(() => {
    if (
      !iframeMode ||
      status !== 'success' ||
      !page ||
      bandCount === 0 ||
      typeof window === 'undefined' ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }

    const column = railColumnRef.current;
    const rail = railRef.current;
    const track = probeTrackRef.current;
    if (!column || !rail || !track) {
      return;
    }

    const narrowQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia(RAIL_STACK_MEDIA_QUERY)
        : null;

    const bandState = new Map<
      number,
      {
        isIntersecting: boolean;
        top: number;
        intersectionTop: number;
        intersectionBottom: number;
      }
    >();

    let observer: IntersectionObserver | null = null;
    let rafId: number | null = null;

    const applyStickyPosition = () => {
      rafId = null;

      if (narrowQuery?.matches) {
        setStickyOffset((prev) => (prev === 0 ? prev : 0));
        setIframeMaxHeight((prev) => (prev === null ? prev : null));
        knownViewportHeightRef.current = null;
        return;
      }

      let firstVisibleIndex = Infinity;
      let lastVisibleIndex = -1;
      let firstVisible: { top: number; intersectionTop: number } | null = null;
      let minIntersectionTop = Infinity;
      let maxIntersectionBottom = -Infinity;

      bandState.forEach((state, idx) => {
        if (!state.isIntersecting) {
          return;
        }
        if (idx < firstVisibleIndex) {
          firstVisibleIndex = idx;
          firstVisible = state;
        }
        if (idx > lastVisibleIndex) {
          lastVisibleIndex = idx;
        }
        if (state.intersectionTop < minIntersectionTop) {
          minIntersectionTop = state.intersectionTop;
        }
        if (state.intersectionBottom > maxIntersectionBottom) {
          maxIntersectionBottom = state.intersectionBottom;
        }
      });

      if (!firstVisible) {
        return;
      }

      const { top, intersectionTop } = firstVisible as {
        top: number;
        intersectionTop: number;
      };
      const columnTop = top - firstVisibleIndex * RAIL_BAND_HEIGHT_PX;
      const columnHeight = column.getBoundingClientRect().height;
      const visibleSliceHeight = Math.max(
        0,
        maxIntersectionBottom - minIntersectionTop,
      );
      const clippedAtTop =
        firstVisibleIndex > 0 || intersectionTop > top + 0.5;
      const lastState = bandState.get(lastVisibleIndex);
      const effectiveBandBottom = Math.min(
        columnTop + (lastVisibleIndex + 1) * RAIL_BAND_HEIGHT_PX,
        columnTop + columnHeight,
      );
      const clippedAtBottom = lastState
        ? lastState.intersectionBottom < effectiveBandBottom - 0.5
        : false;

      const metrics = computeStickyRailMetrics({
        columnTop,
        columnHeight,
        railHeight: rail.getBoundingClientRect().height,
        intersectionTop,
        visibleSliceHeight,
        clippedAtTop,
        clippedAtBottom,
        knownViewportHeight: knownViewportHeightRef.current,
      });

      knownViewportHeightRef.current = metrics.knownViewportHeight;
      setIframeMaxHeight((prev) =>
        prev === metrics.maxHeight ? prev : metrics.maxHeight,
      );
      setStickyOffset((prev) =>
        prev === metrics.stickyOffset ? prev : metrics.stickyOffset,
      );
    };

    const scheduleUpdate = () => {
      if (rafId !== null) {
        return;
      }
      rafId = window.requestAnimationFrame(applyStickyPosition);
    };

    const connectObserver = () => {
      observer?.disconnect();
      observer = null;
      bandState.clear();

      if (narrowQuery?.matches) {
        setStickyOffset((prev) => (prev === 0 ? prev : 0));
        setIframeMaxHeight((prev) => (prev === null ? prev : null));
        knownViewportHeightRef.current = null;
        return;
      }

      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const rawIndex = (entry.target as HTMLElement).dataset.bandIndex;
            const idx = rawIndex ? Number.parseInt(rawIndex, 10) : NaN;
            if (Number.isNaN(idx)) {
              continue;
            }
            bandState.set(idx, {
              isIntersecting: entry.isIntersecting,
              top: entry.boundingClientRect.top,
              intersectionTop: entry.intersectionRect.top,
              intersectionBottom: entry.intersectionRect.bottom,
            });
          }
          scheduleUpdate();
        },
        {
          root: null,
          threshold: RAIL_BAND_THRESHOLDS,
        },
      );

      const bands = track.querySelectorAll<HTMLElement>('[data-band-index]');
      bands.forEach((band) => observer?.observe(band));
    };

    connectObserver();

    if (narrowQuery && typeof narrowQuery.addEventListener === 'function') {
      narrowQuery.addEventListener('change', connectObserver);
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      if (narrowQuery && typeof narrowQuery.removeEventListener === 'function') {
        narrowQuery.removeEventListener('change', connectObserver);
      }
      observer?.disconnect();
    };
  }, [iframeMode, bandCount, status, page?.id]);

  const railStyle: React.CSSProperties | undefined = iframeMode
    ? ({
        transform: `translate3d(0, ${stickyOffset}px, 0)`,
        ...(iframeMaxHeight !== null
          ? { '--ads-prd-rail-max-height': `${iframeMaxHeight}px` }
          : {}),
      } as React.CSSProperties)
    : undefined;

  const handleJumpToHeading = (headingId: string) => {
    setActiveHeadingId(headingId);
    const el = document.getElementById(headingId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.focus({ preventScroll: true });
    }
  };

  const statusConfig: Record<
    CurrentPageStatus,
    { label: string; appearance: AdsLozengeAppearance }
  > = {
    idle: { label: 'No PRD selected', appearance: 'default' },
    loading: { label: 'Loading', appearance: 'inprogress' },
    success: {
      label: page ? `v${page.version.number}` : 'Loaded',
      appearance: 'success',
    },
    empty: {
      label: page ? `v${page.version.number} · Empty` : 'Empty',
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
      className="ads-workspace-section ads-prd-section"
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
        subtitle="Read-only live Confluence source document used for extraction and traceability."
        actions={
          <>
            {page?.webUrl && (
              <a
                href={page.webUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ads-btn ads-btn--subtle ads-btn--spacing-compact ads-link-btn"
                onClick={(e) => handleOpenOriginal(e, page.webUrl!)}
              >
                <span>Open in Confluence</span>
                <AdsIcon name="external-link" size="small" />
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
        <div className="ads-prd-body">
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
            <div className="ads-prd-layout">
              <article
                className="ads-prd-sheet"
                aria-label="Confluence page content"
              >
                {page.body.blocks.map((block, index) => (
                  <ConfluenceBlockItem
                    key={index}
                    block={block}
                    headingId={headingIdByBlockIndex.get(index)}
                  />
                ))}
              </article>

              <div ref={railColumnRef} className="ads-prd-rail-column">
                {iframeMode && bandCount > 0 && (
                  <div
                    ref={probeTrackRef}
                    className="ads-prd-rail-probe-track"
                    aria-hidden="true"
                  >
                    {Array.from({ length: bandCount }, (_, idx) => (
                      <div
                        key={idx}
                        data-band-index={idx}
                        className="ads-prd-rail-probe-band"
                        style={{
                          top: `${idx * RAIL_BAND_HEIGHT_PX}px`,
                          height: `${RAIL_BAND_HEIGHT_PX}px`,
                        }}
                      />
                    ))}
                  </div>
                )}

                <aside
                  ref={railRef}
                  className={`ads-prd-rail${
                    iframeMode ? ' ads-prd-rail--iframe-sticky' : ''
                  }`}
                  style={railStyle}
                  aria-label="Document outline and details"
                >
                  {outlineItems.length > 0 && (
                    <nav
                      className="ads-prd-rail__card ads-prd-rail__card--outline"
                      aria-label="On this page"
                    >
                      <h3 className="ads-prd-rail__title">On this page</h3>
                      <ul ref={tocListRef} className="ads-prd-toc">
                        {outlineItems.map((item) => {
                          const isActive = activeHeadingId === item.id;
                          return (
                            <li key={item.id}>
                              <button
                                type="button"
                                data-outline-id={item.id}
                                aria-current={isActive ? 'true' : undefined}
                                className={`ads-prd-toc__link ads-prd-toc__link--l${item.level} ${isActive ? 'ads-prd-toc__link--active' : ''}`}
                                onClick={() => handleJumpToHeading(item.id)}
                              >
                                {item.text}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </nav>
                  )}

                  <div className="ads-prd-rail__meta">
                    <section
                      className="ads-prd-rail__card ads-prd-rail__card--info"
                      aria-label="Document info"
                    >
                      <h3 className="ads-prd-rail__title">Document info</h3>
                      <dl className="ads-prd-info-list">
                        <div className="ads-prd-info-row">
                          <dt>Sections</dt>
                          <dd>{docStats.headings}</dd>
                        </div>
                        <div className="ads-prd-info-row">
                          <dt>Tables</dt>
                          <dd>{docStats.tables}</dd>
                        </div>
                        {docStats.tasks > 0 && (
                          <div className="ads-prd-info-row">
                            <dt>Tasks</dt>
                            <dd>{docStats.tasks}</dd>
                          </div>
                        )}
                        <div className="ads-prd-info-row">
                          <dt>Words</dt>
                          <dd>{docStats.words.toLocaleString()}</dd>
                        </div>
                        <div className="ads-prd-info-row">
                          <dt>Read time</dt>
                          <dd>~{docStats.readMinutes} min</dd>
                        </div>
                        {versionUpdatedLabel && (
                          <div className="ads-prd-info-row ads-prd-info-row--stack">
                            <dt>Updated in Confluence</dt>
                            <dd>{versionUpdatedLabel}</dd>
                          </div>
                        )}
                        {retrievedLabel && (
                          <div className="ads-prd-info-row ads-prd-info-row--stack">
                            <dt>Synced</dt>
                            <dd>{retrievedLabel}</dd>
                          </div>
                        )}
                      </dl>
                    </section>

                    <AdsDisclosure
                      title="Technical details"
                      defaultOpen={false}
                      className="ads-prd-rail__disclosure"
                    >
                      <dl className="ads-prd-info-list ads-prd-info-list--compact">
                        <div className="ads-prd-info-row ads-prd-info-row--stack">
                          <dt>Page ID</dt>
                          <dd>
                            <code>{page.id}</code>
                          </dd>
                        </div>
                        <div className="ads-prd-info-row ads-prd-info-row--stack">
                          <dt>Space ID</dt>
                          <dd>
                            <code>{page.space.id}</code>
                          </dd>
                        </div>
                        <div className="ads-prd-info-row ads-prd-info-row--stack">
                          <dt>Space Key</dt>
                          <dd>
                            <code>{page.space.key ?? 'N/A'}</code>
                          </dd>
                        </div>
                        <div className="ads-prd-info-row ads-prd-info-row--stack">
                          <dt>Content Type</dt>
                          <dd>
                            <code>
                              {page.contentType}
                              {page.contentSubtype
                                ? ` (${page.contentSubtype})`
                                : ''}
                            </code>
                          </dd>
                        </div>
                        <div className="ads-prd-info-row ads-prd-info-row--stack">
                          <dt>Format</dt>
                          <dd>
                            <code>{page.body.representation}</code>
                          </dd>
                        </div>
                        {context?.location && (
                          <div className="ads-prd-info-row ads-prd-info-row--stack">
                            <dt>Location</dt>
                            <dd>
                              <code>{context.location}</code>
                            </dd>
                          </div>
                        )}
                      </dl>

                      {page.body.rawValue.length > 0 && (
                        <div className="ads-prd-raw-toggle">
                          <AdsButton
                            appearance="link"
                            spacing="compact"
                            iconBefore="code"
                            onClick={() => setShowRawSource((prev) => !prev)}
                          >
                            {showRawSource
                              ? 'Hide raw storage body'
                              : 'View raw storage body'}
                          </AdsButton>
                        </div>
                      )}
                    </AdsDisclosure>
                  </div>
                </aside>
              </div>
            </div>
          )}

          {showRawSource && page.body.rawValue.length > 0 && (
            <div className="ads-raw-panel">
              <div className="ads-raw-panel__head">
                <strong>Raw Confluence Storage Body</strong>
                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  onClick={() => setShowRawSource(false)}
                >
                  Close
                </AdsButton>
              </div>
              <pre className="ads-code-block">
                <code>{page.body.rawValue}</code>
              </pre>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
