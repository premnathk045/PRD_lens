import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PrdExecutionGraph, TeamLensId } from '../../types';
import {
  hasActiveMapFilters,
  searchGraphItems,
  type ExecutionMapCoverageMode,
  type ExecutionMapFilters,
  type ExecutionMapObjectTypeFilter,
  type ExecutionMapSearchResult,
} from '../../utils/executionMapViewModel';
import { AdsButton, AdsIcon, AdsLozenge } from '../ads';

export interface ExecutionMapToolbarProps {
  graph: PrdExecutionGraph;
  filters: ExecutionMapFilters;
  allGroupsExpanded: boolean;
  anyGroupExpanded: boolean;
  hiddenPlannedJiraCount: number;
  totalMatchingItems: number;
  onChangeFilters: (next: ExecutionMapFilters) => void;
  onResetFilters: () => void;
  onSelectSearchResult: (result: ExecutionMapSearchResult) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
}

const OBJECT_TYPE_OPTIONS: ReadonlyArray<{
  value: ExecutionMapObjectTypeFilter;
  label: string;
}> = [
  { value: 'requirement', label: 'Requirements' },
  { value: 'finding', label: 'Findings' },
  { value: 'clarification', label: 'Clarifications' },
  { value: 'spec_item', label: 'Spec items' },
  { value: 'publication', label: 'Publications' },
  { value: 'jira_item', label: 'Jira items' },
];

const TEAM_OPTIONS: ReadonlyArray<{ value: TeamLensId; label: string }> = [
  { value: 'engineering', label: 'Engineering' },
  { value: 'design', label: 'Design' },
  { value: 'qa', label: 'QA' },
];

const STATUS_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '', label: 'All statuses' },
  { value: 'open', label: 'Open findings' },
  { value: 'resolved', label: 'Resolved / Done' },
  { value: 'draft', label: 'Draft' },
  { value: 'in_review', label: 'In review / In progress' },
  { value: 'approved', label: 'Approved' },
  { value: 'published', label: 'Published' },
  { value: 'update_available', label: 'Update available' },
  { value: 'stale', label: 'Stale' },
  { value: 'needs_review', label: 'Needs review' },
  { value: 'failed', label: 'Failed' },
];

const COVERAGE_OPTIONS: ReadonlyArray<{
  value: ExecutionMapCoverageMode;
  label: string;
}> = [
  { value: 'all', label: 'All coverage states' },
  { value: 'issues_only', label: 'Any gap, stale, or review needed' },
  { value: 'missing_spec', label: 'Requirements without specs' },
  { value: 'missing_qa', label: 'Requirements without QA coverage' },
  { value: 'unpublished', label: 'Approved specs not published' },
  { value: 'missing_jira', label: 'Missing Jira coverage' },
  { value: 'unmapped_jira', label: 'Jira issues without requirements' },
  { value: 'stale_or_impact', label: 'Stale or impacted by PRD changes' },
];

export const ExecutionMapToolbar: React.FC<ExecutionMapToolbarProps> = ({
  graph,
  filters,
  allGroupsExpanded,
  anyGroupExpanded,
  hiddenPlannedJiraCount,
  totalMatchingItems,
  onChangeFilters,
  onResetFilters,
  onSelectSearchResult,
  onExpandAll,
  onCollapseAll,
}) => {
  const searchInputId = useId();
  const statusSelectId = useId();
  const coverageSelectId = useId();
  const listboxId = useId();
  const filterPanelId = useId();

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const filterWrapRef = useRef<HTMLDivElement | null>(null);

  const searchResults = useMemo(
    () => searchGraphItems(graph, filters.query, 10),
    [graph, filters.query],
  );

  const filtersActive = hasActiveMapFilters(filters);
  const activeFilterCount =
    filters.teams.length +
    filters.objectTypes.length +
    filters.statuses.length +
    (filters.coverageMode !== 'all' ? 1 : 0) +
    (filters.includePlannedJiraItems ? 1 : 0);

  // Close floating filter popover on outside click or Escape.
  useEffect(() => {
    if (!isFiltersOpen) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (
        filterWrapRef.current &&
        !filterWrapRef.current.contains(event.target as Node | null)
      ) {
        setIsFiltersOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsFiltersOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFiltersOpen]);

  const toggleTeam = (team: TeamLensId) => {
    const exists = filters.teams.includes(team);
    onChangeFilters({
      ...filters,
      metricHighlight: null,
      teams: exists
        ? filters.teams.filter((t) => t !== team)
        : [...filters.teams, team],
    });
  };

  const toggleObjectType = (type: ExecutionMapObjectTypeFilter) => {
    const exists = filters.objectTypes.includes(type);
    onChangeFilters({
      ...filters,
      metricHighlight: null,
      objectTypes: exists
        ? filters.objectTypes.filter((t) => t !== type)
        : [...filters.objectTypes, type],
    });
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isSearchOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setIsSearchOpen(true);
      return;
    }
    if (e.key === 'Escape') {
      setIsSearchOpen(false);
      return;
    }
    if (e.key === 'ArrowDown' && searchResults.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % searchResults.length);
    } else if (e.key === 'ArrowUp' && searchResults.length > 0) {
      e.preventDefault();
      setActiveIndex(
        (prev) => (prev - 1 + searchResults.length) % searchResults.length,
      );
    } else if (e.key === 'Enter' && searchResults.length > 0 && isSearchOpen) {
      e.preventDefault();
      const target = searchResults[Math.min(activeIndex, searchResults.length - 1)];
      if (target) {
        onSelectSearchResult(target);
        setIsSearchOpen(false);
      }
    }
  };

  return (
    <div
      className="ads-emap-float-tl nodrag nopan"
      role="region"
      aria-label="Search, filter, and group controls"
    >
      <div className="ads-emap-pill-bar">
        <div
          className="ads-emap-search"
          ref={searchWrapRef}
          onBlur={(e) => {
            if (!searchWrapRef.current?.contains(e.relatedTarget as Node | null)) {
              setIsSearchOpen(false);
            }
          }}
        >
          <label htmlFor={searchInputId} className="ads-sr-only">
            Search requirements, findings, specifications, and Jira issues
          </label>
          <AdsIcon name="search" size="small" className="ads-emap-search__icon" />
          <input
            id={searchInputId}
            type="search"
            role="combobox"
            aria-expanded={isSearchOpen && filters.query.trim().length > 0}
            aria-controls={listboxId}
            aria-autocomplete="list"
            className="ads-emap-search__input"
            placeholder="Search requirements, specs, Jira…"
            value={filters.query}
            onFocus={() => setIsSearchOpen(true)}
            onChange={(e) => {
              onChangeFilters({
                ...filters,
                metricHighlight: null,
                query: e.target.value,
              });
              setActiveIndex(0);
              setIsSearchOpen(true);
            }}
            onKeyDown={handleSearchKeyDown}
          />
          {isSearchOpen && filters.query.trim().length > 0 && (
            <ul
              id={listboxId}
              role="listbox"
              aria-label="Search results"
              className="ads-emap-search__results"
            >
              {searchResults.length === 0 ? (
                <li className="ads-emap-search__empty">
                  No graph items match &ldquo;{filters.query.trim()}&rdquo;.
                </li>
              ) : (
                searchResults.map((item, idx) => (
                  <li key={item.nodeId} role="option" aria-selected={idx === activeIndex}>
                    <button
                      type="button"
                      className={`ads-emap-search__option${
                        idx === activeIndex ? ' ads-emap-search__option--active' : ''
                      }`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        onSelectSearchResult(item);
                        setIsSearchOpen(false);
                      }}
                    >
                      <span className="ads-emap-search__option-main">
                        {item.code && (
                          <code className="ads-emap-search__code">{item.code}</code>
                        )}
                        <span className="ads-emap-search__title">{item.title}</span>
                      </span>
                      <span className="ads-emap-search__option-meta">
                        <AdsLozenge appearance="default">{item.statusLabel}</AdsLozenge>
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>

        <span className="ads-emap-pill-divider" aria-hidden="true" />

        <div className="ads-emap-filter-popover-wrap" ref={filterWrapRef}>
          <button
            type="button"
            className={`ads-emap-pill-btn${
              isFiltersOpen || activeFilterCount > 0
                ? ' ads-emap-pill-btn--active'
                : ''
            }`}
            aria-expanded={isFiltersOpen}
            aria-controls={filterPanelId}
            onClick={() => setIsFiltersOpen((prev) => !prev)}
          >
            <AdsIcon name="filter" size="small" />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="ads-emap-pill-badge">{activeFilterCount}</span>
            )}
          </button>

          {isFiltersOpen && (
            <div
              id={filterPanelId}
              className="ads-emap-filter-popover"
              role="dialog"
              aria-label="Filter execution map"
            >
              <div className="ads-emap-filter-popover__head">
                <span className="ads-emap-filter-popover__title">Filters</span>
                {filtersActive && (
                  <span className="ads-emap-filter-count">
                    {totalMatchingItems} match{totalMatchingItems === 1 ? '' : 'es'}
                  </span>
                )}
              </div>

              <div className="ads-emap-filter-popover__group">
                <span className="ads-emap-filter-label">Team</span>
                <div className="ads-emap-chip-row" role="group" aria-label="Filter by team">
                  {TEAM_OPTIONS.map((opt) => {
                    const active = filters.teams.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        className={`ads-emap-chip${active ? ' ads-emap-chip--active' : ''}`}
                        onClick={() => toggleTeam(opt.value)}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ads-emap-filter-popover__group">
                <span className="ads-emap-filter-label">Object type</span>
                <div
                  className="ads-emap-chip-row"
                  role="group"
                  aria-label="Filter by object type"
                >
                  {OBJECT_TYPE_OPTIONS.map((opt) => {
                    const active = filters.objectTypes.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        className={`ads-emap-chip${active ? ' ads-emap-chip--active' : ''}`}
                        onClick={() => toggleObjectType(opt.value)}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ads-emap-filter-popover__grid">
                <div className="ads-emap-filter-popover__group">
                  <label htmlFor={statusSelectId} className="ads-emap-filter-label">
                    Status
                  </label>
                  <select
                    id={statusSelectId}
                    className="ads-emap-select"
                    value={filters.statuses[0] ?? ''}
                    onChange={(e) =>
                      onChangeFilters({
                        ...filters,
                        metricHighlight: null,
                        statuses: e.target.value ? [e.target.value] : [],
                      })
                    }
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value || 'all'} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="ads-emap-filter-popover__group">
                  <label htmlFor={coverageSelectId} className="ads-emap-filter-label">
                    Coverage
                  </label>
                  <select
                    id={coverageSelectId}
                    className="ads-emap-select"
                    value={filters.coverageMode}
                    onChange={(e) =>
                      onChangeFilters({
                        ...filters,
                        metricHighlight: null,
                        coverageMode: e.target.value as ExecutionMapCoverageMode,
                      })
                    }
                  >
                    {COVERAGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(graph.summary.jiraPlannedItemsNotCreated > 0 ||
                filters.includePlannedJiraItems) && (
                <label className="ads-emap-checkbox">
                  <input
                    type="checkbox"
                    checked={filters.includePlannedJiraItems}
                    onChange={(e) =>
                      onChangeFilters({
                        ...filters,
                        includePlannedJiraItems: e.target.checked,
                      })
                    }
                  />
                  <span>
                    Show planned Jira items
                    {!filters.includePlannedJiraItems && hiddenPlannedJiraCount > 0
                      ? ` (${hiddenPlannedJiraCount} hidden)`
                      : ''}
                  </span>
                </label>
              )}

              <div className="ads-emap-filter-popover__foot">
                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  disabled={!filtersActive && !filters.includePlannedJiraItems}
                  onClick={onResetFilters}
                >
                  Clear filters
                </AdsButton>
                <AdsButton
                  appearance="default"
                  spacing="compact"
                  onClick={() => setIsFiltersOpen(false)}
                >
                  Done
                </AdsButton>
              </div>
            </div>
          )}
        </div>

        <span className="ads-emap-pill-divider" aria-hidden="true" />

        <button
          type="button"
          className="ads-emap-pill-btn"
          onClick={allGroupsExpanded ? onCollapseAll : onExpandAll}
          disabled={!allGroupsExpanded && !anyGroupExpanded && graph.groups.every((g) => g.totalCount === 0)}
          title={allGroupsExpanded ? 'Collapse all stage groups' : 'Expand all stage groups'}
        >
          <AdsIcon name="layers" size="small" />
          <span>{allGroupsExpanded ? 'Collapse' : 'Expand'}</span>
        </button>

        {filtersActive && (
          <>
            <span className="ads-emap-pill-divider" aria-hidden="true" />
            <button
              type="button"
              className="ads-emap-pill-btn ads-emap-pill-btn--subtle"
              onClick={onResetFilters}
              title="Clear active search and filters"
            >
              <AdsIcon name="close" size="small" />
              <span>Clear</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
