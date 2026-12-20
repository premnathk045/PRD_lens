import React from 'react';
import type { LensEvidenceClassification } from '../types';
import { AdsButton, AdsIcon } from './ads';

export interface LensReadinessItem {
  key: string;
  label: string;
  detail: string;
  state: 'ready' | 'warning' | 'missing' | 'optional';
}

/**
 * Quiet single-line upstream readiness strip shown above each Team Lens.
 * Replaces bulky permanent precondition boxes when upstream stages are green.
 */
export const LensReadinessStrip: React.FC<{
  items: ReadonlyArray<LensReadinessItem>;
}> = ({ items }) => {
  return (
    <div className="ads-tl-readiness" aria-label="Upstream readiness">
      {items.map((item, idx) => (
        <React.Fragment key={item.key}>
          {idx > 0 && (
            <span className="ads-tl-readiness__sep" aria-hidden="true">
              ·
            </span>
          )}
          <span
            className={`ads-tl-readiness__item ads-tl-readiness__item--${item.state}`}
          >
            <span className="ads-tl-readiness__dot" aria-hidden="true" />
            <span className="ads-tl-readiness__label">{item.label}</span>
            <span className="ads-tl-readiness__detail">{item.detail}</span>
          </span>
        </React.Fragment>
      ))}
    </div>
  );
};

export type ClassificationFilterValue = 'all' | LensEvidenceClassification;

const LEGEND_ITEMS: ReadonlyArray<{
  key: LensEvidenceClassification;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  {
    key: 'confirmed_requirement',
    label: 'Confirmed',
    shortLabel: 'Confirmed',
    hint: 'Directly supported by the source PRD',
  },
  {
    key: 'derived_requirement',
    label: 'Derived',
    shortLabel: 'Derived',
    hint: 'Implied by requirements or intelligence findings',
  },
  {
    key: 'recommended_approach',
    label: 'Recommended',
    shortLabel: 'Recommended',
    hint: 'AI suggestion requiring accept or dismiss decision',
  },
  {
    key: 'assumption',
    label: 'Assumption',
    shortLabel: 'Assumption',
    hint: 'Assumed detail not explicitly stated in the PRD',
  },
  {
    key: 'unresolved_question',
    label: 'Open question',
    shortLabel: 'Question',
    hint: 'Needs stakeholder clarification before delivery',
  },
];

/**
 * Interactive color-coded classification legend that both explains every card's
 * left accent stripe and acts as a one-click filter bar.
 */
export const LensClassificationLegend: React.FC<{
  selected: ClassificationFilterValue;
  onSelect: (value: ClassificationFilterValue) => void;
  counts: Record<LensEvidenceClassification, number>;
  totalCount: number;
  onExpandAll?: () => void;
  onCollapseAll?: () => void;
}> = ({
  selected,
  onSelect,
  counts,
  totalCount,
  onExpandAll,
  onCollapseAll,
}) => {
  return (
    <div className="ads-tl-legend-bar">
      <div
        className="ads-tl-legend"
        role="group"
        aria-label="Filter items by evidence classification"
      >
        <button
          type="button"
          aria-pressed={selected === 'all'}
          className={`ads-tl-legend__pill ${
            selected === 'all' ? 'ads-tl-legend__pill--active' : ''
          }`}
          onClick={() => onSelect('all')}
        >
          <span>All</span>
          <span className="ads-tl-legend__count">{totalCount}</span>
        </button>

        {LEGEND_ITEMS.map((entry) => {
          const count = counts[entry.key] ?? 0;
          const isSelected = selected === entry.key;
          return (
            <button
              key={entry.key}
              type="button"
              aria-pressed={isSelected}
              title={entry.hint}
              className={`ads-tl-legend__pill ${
                isSelected ? 'ads-tl-legend__pill--active' : ''
              } ${count === 0 ? 'ads-tl-legend__pill--zero' : ''}`}
              onClick={() => onSelect(isSelected ? 'all' : entry.key)}
            >
              <span
                className={`ads-tl-legend__dot ads-tl-legend__dot--${entry.key}`}
                aria-hidden="true"
              />
              <span>{entry.shortLabel}</span>
              <span className="ads-tl-legend__count">{count}</span>
            </button>
          );
        })}
      </div>

      {(onExpandAll || onCollapseAll) && (
        <div className="ads-tl-legend-bar__actions">
          {onExpandAll && (
            <AdsButton
              appearance="subtle"
              spacing="compact"
              onClick={onExpandAll}
            >
              Expand all
            </AdsButton>
          )}
          {onCollapseAll && (
            <AdsButton
              appearance="subtle"
              spacing="compact"
              onClick={onCollapseAll}
            >
              Collapse all
            </AdsButton>
          )}
        </div>
      )}
    </div>
  );
};

export interface LensSectionRailItem<T extends string> {
  id: T;
  label: string;
  count?: number;
}

export interface LensReviewProgress {
  completed: number;
  total: number;
  label: string;
}

/**
 * Sticky left vertical section outline rail replacing crowded horizontal tabs.
 * Shows live item counts per section and an optional review progress bar.
 */
export function LensSectionRail<T extends string>({
  items,
  selectedId,
  onSelect,
  ariaLabel,
  progress,
}: {
  items: ReadonlyArray<LensSectionRailItem<T>>;
  selectedId: T;
  onSelect: (id: T) => void;
  ariaLabel: string;
  progress?: LensReviewProgress | null;
}) {
  const pct =
    progress && progress.total > 0
      ? Math.round((progress.completed / progress.total) * 100)
      : 0;

  return (
    <aside className="ads-tl-rail" aria-label={ariaLabel}>
      <div className="ads-tl-rail__card">
        <div className="ads-tl-rail__heading">Sections</div>
        <nav className="ads-tl-rail__nav" aria-label={ariaLabel}>
          {items.map((item) => {
            const isActive = item.id === selectedId;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'true' : undefined}
                className={`ads-tl-rail__btn ${
                  isActive ? 'ads-tl-rail__btn--active' : ''
                }`}
                onClick={() => onSelect(item.id)}
              >
                <span className="ads-tl-rail__label">{item.label}</span>
                {typeof item.count === 'number' && (
                  <span className="ads-tl-rail__count">{item.count}</span>
                )}
              </button>
            );
          })}
        </nav>

        {progress && progress.total > 0 && (
          <div className="ads-tl-rail__progress">
            <div className="ads-tl-rail__progress-head">
              <span className="ads-tl-rail__progress-title">
                Review progress
              </span>
              <span className="ads-tl-rail__progress-pct">{pct}%</span>
            </div>
            <progress
              className={`ads-ov-progress-bar ads-tl-progress-bar ${
                progress.completed === progress.total
                  ? 'ads-ov-progress-bar--complete'
                  : ''
              }`}
              value={progress.completed}
              max={progress.total}
              aria-label="Specification review progress"
              aria-valuetext={`${progress.completed} of ${progress.total} ${progress.label}`}
            />
            <span className="ads-tl-rail__progress-caption">
              {progress.completed}/{progress.total} {progress.label}
            </span>
          </div>
        )}
      </div>
    </aside>
  );
}

/**
 * Quiet helper banner explaining why specification edits stay separate from AI baseline.
 */
export const LensSectionEmptyFilterNote: React.FC<{
  onReset: () => void;
}> = ({ onReset }) => (
  <div className="ads-tl-filter-empty">
    <AdsIcon name="filter" size="small" />
    <span>No items match the selected classification filter.</span>
    <AdsButton appearance="link" spacing="compact" onClick={onReset}>
      Show all
    </AdsButton>
  </div>
);
