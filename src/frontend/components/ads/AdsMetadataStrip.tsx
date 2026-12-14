import React, { useState } from 'react';
import { AdsIcon } from './AdsIcon';

export interface AdsMetadataItem {
  label: string;
  value: React.ReactNode;
  isCode?: boolean;
}

export interface AdsMetadataStripProps {
  items: AdsMetadataItem[];
  collapsible?: boolean;
  summaryLabel?: string;
  defaultExpanded?: boolean;
  actions?: React.ReactNode;
  className?: string;
}

export const AdsMetadataStrip: React.FC<AdsMetadataStripProps> = ({
  items,
  collapsible = false,
  summaryLabel = 'Details',
  defaultExpanded = !collapsible,
  actions,
  className = '',
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (items.length === 0 && !actions) {
    return null;
  }

  return (
    <div className={`ads-metadata-strip ${className}`.trim()}>
      {collapsible && (
        <div className="ads-metadata-strip__bar">
          <button
            type="button"
            className="ads-metadata-strip__toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
          >
            <AdsIcon
              name={expanded ? 'chevron-down' : 'chevron-right'}
              size="small"
            />
            <span>{summaryLabel}</span>
          </button>
          {actions && (
            <div className="ads-metadata-strip__actions">{actions}</div>
          )}
        </div>
      )}

      {(!collapsible || expanded) && (
        <div className="ads-metadata-strip__content">
          <dl className="ads-metadata-strip__list">
            {items.map((item) => (
              <div key={item.label} className="ads-metadata-strip__item">
                <dt className="ads-metadata-strip__label">{item.label}</dt>
                <dd className="ads-metadata-strip__value">
                  {item.isCode ? <code>{item.value}</code> : item.value}
                </dd>
              </div>
            ))}
          </dl>
          {!collapsible && actions && (
            <div className="ads-metadata-strip__actions">{actions}</div>
          )}
        </div>
      )}
    </div>
  );
};

export const AdsDisclosure: React.FC<{
  title: string;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  forceOpen?: boolean;
  onToggle?: (isOpen: boolean) => void;
  children: React.ReactNode;
  className?: string;
}> = ({
  title,
  badge,
  defaultOpen = false,
  forceOpen = false,
  onToggle,
  children,
  className = '',
}) => {
  return (
    <details
      className={`ads-disclosure ${className}`.trim()}
      open={forceOpen ? true : defaultOpen}
      onToggle={
        onToggle
          ? (event) => onToggle(event.currentTarget.open)
          : undefined
      }
    >
      <summary className="ads-disclosure__summary">
        <span className="ads-disclosure__title-wrap">
          <AdsIcon name="chevron-right" size="small" className="ads-disclosure__chevron" />
          <span className="ads-disclosure__title">{title}</span>
        </span>
        {badge !== undefined && badge !== null && (
          <span className="ads-disclosure__badge">{badge}</span>
        )}
      </summary>
      <div className="ads-disclosure__body">{children}</div>
    </details>
  );
};
