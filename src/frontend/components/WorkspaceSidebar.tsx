import React, { useEffect, useId, useRef, useState } from 'react';
import type { WorkspaceSectionId } from '../types';
import { AdsIcon, type AdsIconName } from './ads';

export interface SidebarNavItem {
  key: string;
  section?: WorkspaceSectionId;
  label: string;
  icon: AdsIconName;
  badge?: string | null;
  disabled?: boolean;
  onClick?: () => void;
}

export interface SidebarNavGroup {
  heading: string;
  items: SidebarNavItem[];
}

export interface WorkspaceSidebarProps {
  groups: SidebarNavGroup[];
  activeSection: WorkspaceSectionId;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onSelectSection: (section: WorkspaceSectionId) => void;
}

interface ActiveTooltip {
  key: string;
  label: string;
  badge?: string | null;
  top: number;
}

type CollapsedBadgeDotTone = 'danger' | 'warning' | 'success';

const STICKY_TOP_GAP_PX = 16;
const BAND_HEIGHT_PX = 200;
const MAX_PROBE_BANDS = 80;
const BAND_THRESHOLDS = Array.from({ length: 101 }, (_, i) => i / 100);

function getCollapsedBadgeDotTone(
  badge?: string | null,
): CollapsedBadgeDotTone | null {
  if (!badge) {
    return null;
  }
  const normalized = badge.toLowerCase();
  if (normalized === 'failed') {
    return 'danger';
  }
  if (normalized === 'update' || normalized === 'impact') {
    return 'warning';
  }
  if (normalized.startsWith('published')) {
    return 'success';
  }
  return null;
}

/**
 * Finds the actual vertical scroll container ancestor for a node, returning
 * `null` when scrolling occurs on the document/viewport root.
 */
export function getScrollParent(node: HTMLElement | null): HTMLElement | null {
  if (typeof window === 'undefined' || !node) {
    return null;
  }
  let current = node.parentElement;
  while (
    current &&
    current !== document.body &&
    current !== document.documentElement
  ) {
    const overflowY = window.getComputedStyle(current).overflowY;
    if (/(auto|scroll|overlay)/.test(overflowY)) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

/**
 * Detects when the workspace is embedded inside an iframe (such as Atlassian
 * Forge's auto-resized cross-origin `confluence:globalPage` iframe, where
 * scrolling happens in the parent Confluence `div#AkMain` scrollport).
 */
export function isEmbeddedInIframe(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  groups,
  activeSection,
  isCollapsed,
  onToggleCollapse,
  onSelectSection,
}) => {
  const navId = useId();
  const columnRef = useRef<HTMLDivElement | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const probeTrackRef = useRef<HTMLDivElement | null>(null);
  const hideTooltipTimerRef = useRef<number | null>(null);

  const [isStuck, setIsStuck] = useState(false);
  const [iframeMode, setIframeMode] = useState(false);
  const [stickyOffset, setStickyOffset] = useState(0);
  const [bandCount, setBandCount] = useState(0);
  const [activeTooltip, setActiveTooltip] = useState<ActiveTooltip | null>(
    null,
  );

  // Detect embedded Forge iframe mode on the client only (keeps SSR output clean).
  useEffect(() => {
    setIframeMode(isEmbeddedInIframe());
  }, []);

  // Native sticky stuck-state detection for standalone / same-origin scrollports.
  useEffect(() => {
    if (
      iframeMode ||
      typeof window === 'undefined' ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }

    const sidebar = sidebarRef.current;
    const sentinel = sentinelRef.current;
    if (!sidebar || !sentinel) {
      return;
    }

    const narrowQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(max-width: 920px)')
        : null;

    let observer: IntersectionObserver | null = null;

    const connectObserver = () => {
      observer?.disconnect();
      observer = null;

      if (narrowQuery?.matches) {
        setIsStuck(false);
        return;
      }

      const computedStyle = window.getComputedStyle(sidebar);
      if (computedStyle.position !== 'sticky') {
        setIsStuck(false);
        return;
      }

      const root = getScrollParent(sidebar);
      const topOffset = Math.max(0, parseFloat(computedStyle.top) || 0);

      observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry) {
            return;
          }
          const rootTop = entry.rootBounds ? entry.rootBounds.top : 0;
          const stuck =
            !entry.isIntersecting && entry.boundingClientRect.top <= rootTop;
          setIsStuck(stuck);
        },
        {
          root,
          threshold: [0],
          rootMargin: `-${Math.round(topOffset)}px 0px 0px 0px`,
        },
      );
      observer.observe(sentinel);
    };

    connectObserver();

    if (narrowQuery && typeof narrowQuery.addEventListener === 'function') {
      narrowQuery.addEventListener('change', connectObserver);
      return () => {
        narrowQuery.removeEventListener('change', connectObserver);
        observer?.disconnect();
      };
    }

    return () => {
      observer?.disconnect();
    };
  }, [iframeMode]);

  // Measure sidebar column height inside embedded Forge iframe to size the
  // IntersectionObserver band track without mutating document flow height.
  useEffect(() => {
    if (!iframeMode || typeof window === 'undefined') {
      setBandCount(0);
      setStickyOffset(0);
      return;
    }

    const column = columnRef.current;
    if (!column) {
      return;
    }

    const measure = () => {
      const height = column.getBoundingClientRect().height;
      const needed =
        height > 0
          ? Math.min(MAX_PROBE_BANDS, Math.max(1, Math.ceil(height / BAND_HEIGHT_PX)))
          : 0;
      setBandCount((prev) => (prev === needed ? prev : needed));
    };

    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const resizeObserver = new ResizeObserver(measure);
      resizeObserver.observe(column);
      return () => {
        resizeObserver.disconnect();
      };
    }

    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
    };
  }, [iframeMode]);

  // Cross-origin iframe sticky tracking: W3C IntersectionObserver with root:null
  // reports each band's intersectionRect clipped by the outer Confluence
  // scrollport (div#AkMain), letting us smoothly translate the sidebar panel
  // with zero iframe-resizer changes and zero forced reflows.
  useEffect(() => {
    if (
      !iframeMode ||
      bandCount === 0 ||
      typeof window === 'undefined' ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }

    const column = columnRef.current;
    const sidebar = sidebarRef.current;
    const track = probeTrackRef.current;
    if (!column || !sidebar || !track) {
      return;
    }

    const narrowQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(max-width: 920px)')
        : null;

    const bandState = new Map<
      number,
      { isIntersecting: boolean; top: number; intersectionTop: number }
    >();

    let observer: IntersectionObserver | null = null;
    let rafId: number | null = null;

    const applyStickyPosition = () => {
      rafId = null;

      if (narrowQuery?.matches) {
        setStickyOffset(0);
        setIsStuck(false);
        return;
      }

      let firstVisibleIndex = Infinity;
      let firstVisible: { top: number; intersectionTop: number } | null = null;

      bandState.forEach((state, idx) => {
        if (state.isIntersecting && idx < firstVisibleIndex) {
          firstVisibleIndex = idx;
          firstVisible = state;
        }
      });

      if (!firstVisible) {
        return;
      }

      const { top, intersectionTop } = firstVisible as {
        top: number;
        intersectionTop: number;
      };
      const columnTop = top - firstVisibleIndex * BAND_HEIGHT_PX;
      const clippedAtTop =
        firstVisibleIndex > 0 || intersectionTop > top + 0.5;

      if (!clippedAtTop) {
        setStickyOffset(0);
        setIsStuck(false);
        return;
      }

      const naturalOffset = Math.max(0, intersectionTop - columnTop);
      const columnHeight = column.getBoundingClientRect().height;
      const sidebarHeight = sidebar.getBoundingClientRect().height;
      const maxOffset = Math.max(0, columnHeight - sidebarHeight);
      const easedGap = Math.min(STICKY_TOP_GAP_PX, naturalOffset);
      const nextOffset = Math.round(
        Math.min(maxOffset, naturalOffset + easedGap),
      );

      setStickyOffset(nextOffset);
      setIsStuck(nextOffset > 0);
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
        setStickyOffset(0);
        setIsStuck(false);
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
            });
          }
          scheduleUpdate();
        },
        {
          root: null,
          threshold: BAND_THRESHOLDS,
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
  }, [iframeMode, bandCount]);

  // Dismiss any active collapsed tooltip when expanding or pressing Escape.
  useEffect(() => {
    if (!isCollapsed) {
      setActiveTooltip(null);
    }
  }, [isCollapsed]);

  useEffect(() => {
    if (!activeTooltip || typeof window === 'undefined') {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveTooltip(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeTooltip]);

  useEffect(() => {
    return () => {
      if (
        hideTooltipTimerRef.current !== null &&
        typeof window !== 'undefined'
      ) {
        window.clearTimeout(hideTooltipTimerRef.current);
      }
    };
  }, []);

  const clearHideTimer = () => {
    if (hideTooltipTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(hideTooltipTimerRef.current);
      hideTooltipTimerRef.current = null;
    }
  };

  const scheduleHideTooltip = () => {
    clearHideTimer();
    if (typeof window === 'undefined') {
      setActiveTooltip(null);
      return;
    }
    hideTooltipTimerRef.current = window.setTimeout(() => {
      setActiveTooltip(null);
      hideTooltipTimerRef.current = null;
    }, 80);
  };

  const showTooltipForButton = (
    item: SidebarNavItem,
    target: HTMLButtonElement,
  ) => {
    if (!isCollapsed || !panelRef.current) {
      return;
    }
    clearHideTimer();
    const panelRect = panelRef.current.getBoundingClientRect();
    const buttonRect = target.getBoundingClientRect();
    const top = Math.round(
      buttonRect.top - panelRect.top + buttonRect.height / 2,
    );
    setActiveTooltip({
      key: item.key,
      label: item.label,
      badge: item.badge,
      top,
    });
  };

  const sidebarStyle: React.CSSProperties | undefined = iframeMode
    ? {
        transform: `translate3d(0, ${stickyOffset}px, 0)`,
      }
    : undefined;

  return (
    <div ref={columnRef} className="ads-sidebar-column">
      <div
        ref={sentinelRef}
        className="ads-sidebar-sentinel"
        aria-hidden="true"
      />
      {iframeMode && bandCount > 0 && (
        <div
          ref={probeTrackRef}
          className="ads-sidebar-probe-track"
          aria-hidden="true"
        >
          {Array.from({ length: bandCount }, (_, idx) => (
            <div
              key={idx}
              data-band-index={idx}
              className="ads-sidebar-probe-band"
              style={{
                top: `${idx * BAND_HEIGHT_PX}px`,
                height: `${BAND_HEIGHT_PX}px`,
              }}
            />
          ))}
        </div>
      )}
      <aside
        ref={sidebarRef}
        className={`ads-sidebar${isCollapsed ? ' ads-sidebar--collapsed' : ''}${
          isStuck ? ' ads-sidebar--stuck' : ''
        }${iframeMode ? ' ads-sidebar--iframe-sticky' : ''}`}
        style={sidebarStyle}
        aria-label="PRD workspace navigation"
        data-collapsed={isCollapsed ? 'true' : 'false'}
        data-stuck={isStuck ? 'true' : 'false'}
      >
        <div ref={panelRef} className="ads-sidebar__panel">
          <button
            type="button"
            className="ads-sidebar__toggle"
            aria-expanded={!isCollapsed}
            aria-controls={navId}
            aria-label={
              isCollapsed
                ? 'Expand workspace sidebar'
                : 'Collapse workspace sidebar'
            }
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={onToggleCollapse}
          >
            <AdsIcon
              name={isCollapsed ? 'chevron-right' : 'chevron-left'}
              size="small"
            />
          </button>

          <nav
            id={navId}
            className="ads-sidebar__nav"
            aria-label="Workspace sections"
          >
            {groups.map((group) => (
              <div key={group.heading} className="ads-sidebar__group">
                <div className="ads-sidebar__group-label">{group.heading}</div>
                <div className="ads-sidebar__group-items">
                  {group.items.map((item) => {
                    const isActive =
                      Boolean(item.section) && activeSection === item.section;
                    const dotTone = isCollapsed
                      ? getCollapsedBadgeDotTone(item.badge)
                      : null;
                    const accessibleName =
                      isCollapsed && item.badge
                        ? `${item.label} (${item.badge})`
                        : item.label;

                    return (
                      <button
                        key={item.key}
                        type="button"
                        disabled={item.disabled}
                        aria-current={isActive ? 'page' : undefined}
                        aria-label={isCollapsed ? accessibleName : undefined}
                        className={`ads-nav-item ${
                          isActive ? 'ads-nav-item--active' : ''
                        }`.trim()}
                        onClick={() => {
                          setActiveTooltip(null);
                          if (item.onClick) {
                            item.onClick();
                          } else if (item.section) {
                            onSelectSection(item.section);
                          }
                        }}
                        onMouseEnter={(event) =>
                          showTooltipForButton(item, event.currentTarget)
                        }
                        onMouseLeave={scheduleHideTooltip}
                        onFocus={(event) =>
                          showTooltipForButton(item, event.currentTarget)
                        }
                        onBlur={scheduleHideTooltip}
                      >
                        <span className="ads-nav-item__left">
                          <AdsIcon name={item.icon} size="medium" />
                          <span className="ads-nav-item__label">
                            {item.label}
                          </span>
                        </span>
                        {item.badge && (
                          <span className="ads-nav-item__badge">
                            {item.badge}
                          </span>
                        )}
                        {dotTone && (
                          <span
                            className={`ads-nav-item__dot ads-nav-item__dot--${dotTone}`}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {isCollapsed && activeTooltip && (
            <div
              role="tooltip"
              className="ads-sidebar__tooltip"
              style={{ top: `${activeTooltip.top}px` }}
              onMouseEnter={clearHideTimer}
              onMouseLeave={scheduleHideTooltip}
            >
              <span>{activeTooltip.label}</span>
              {activeTooltip.badge && (
                <span className="ads-sidebar__tooltip-badge">
                  {activeTooltip.badge}
                </span>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
