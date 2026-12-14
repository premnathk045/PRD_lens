import React, { useRef } from 'react';

export interface AdsTabItem<T extends string> {
  id: T;
  label: string;
  badge?: React.ReactNode;
  disabled?: boolean;
}

export interface AdsTabsProps<T extends string> {
  tabs: ReadonlyArray<AdsTabItem<T>>;
  selectedId: T;
  onSelect: (id: T) => void;
  ariaLabel: string;
  compact?: boolean;
  className?: string;
}

export function AdsTabs<T extends string>({
  tabs,
  selectedId,
  onSelect,
  ariaLabel,
  compact = false,
  className = '',
}: AdsTabsProps<T>) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const enabledIndexes = tabs
      .map((t, i) => (!t.disabled ? i : -1))
      .filter((i) => i >= 0);
    if (enabledIndexes.length === 0) {
      return;
    }

    const currentPos = enabledIndexes.indexOf(index);
    let nextIndex: number | null = null;

    if (event.key === 'ArrowRight') {
      nextIndex = enabledIndexes[(currentPos + 1) % enabledIndexes.length];
    } else if (event.key === 'ArrowLeft') {
      nextIndex =
        enabledIndexes[
          (currentPos - 1 + enabledIndexes.length) % enabledIndexes.length
        ];
    } else if (event.key === 'Home') {
      nextIndex = enabledIndexes[0];
    } else if (event.key === 'End') {
      nextIndex = enabledIndexes[enabledIndexes.length - 1];
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = tabs[nextIndex];
      if (targetTab) {
        onSelect(targetTab.id);
        const el = tabRefs.current[nextIndex];
        el?.focus();
        el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
  };

  return (
    <div
      className={`ads-tabs ${compact ? 'ads-tabs--compact' : ''} ${className}`.trim()}
      role="tablist"
      aria-label={ariaLabel}
    >
      {tabs.map((tab, idx) => {
        const isSelected = tab.id === selectedId;
        return (
          <button
            key={tab.id}
            ref={(node) => {
              tabRefs.current[idx] = node;
            }}
            type="button"
            role="tab"
            aria-selected={isSelected}
            tabIndex={isSelected ? 0 : -1}
            disabled={tab.disabled}
            className={`ads-tabs__tab ${isSelected ? 'ads-tabs__tab--selected' : ''}`}
            onClick={(e) => {
              onSelect(tab.id);
              e.currentTarget.scrollIntoView({
                block: 'nearest',
                inline: 'nearest',
              });
            }}
            onKeyDown={(e) => handleKeyDown(e, idx)}
          >
            <span className="ads-tabs__label">{tab.label}</span>
            {tab.badge && <span className="ads-tabs__badge">{tab.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}
