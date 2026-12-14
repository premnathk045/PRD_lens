import React from 'react';

export interface AdsSkeletonLineProps {
  width?: string;
  height?: string;
  className?: string;
}

export const AdsSkeletonLine: React.FC<AdsSkeletonLineProps> = ({
  width = '100%',
  height = '14px',
  className = '',
}) => (
  <span
    className={`ads-skeleton ${className}`.trim()}
    style={{ width, height }}
    aria-hidden="true"
  />
);

export const AdsWorkspaceSkeleton: React.FC<{
  title?: string;
  description?: string;
}> = ({ title = 'Loading Confluence PRD Workspace...', description }) => (
  <section
    className="ads-surface ads-skeleton-panel"
    role="status"
    aria-live="polite"
    aria-label={title}
  >
    <div className="ads-skeleton-panel__header">
      <AdsSkeletonLine width="38%" height="22px" />
      <AdsSkeletonLine width="96px" height="24px" />
    </div>
    {description && <p className="ads-text-subtle">{description}</p>}
    <div className="ads-skeleton-grid">
      <div className="ads-skeleton-card">
        <AdsSkeletonLine width="60%" height="14px" />
        <AdsSkeletonLine width="85%" height="18px" />
        <AdsSkeletonLine width="45%" height="12px" />
      </div>
      <div className="ads-skeleton-card">
        <AdsSkeletonLine width="55%" height="14px" />
        <AdsSkeletonLine width="80%" height="18px" />
        <AdsSkeletonLine width="50%" height="12px" />
      </div>
      <div className="ads-skeleton-card">
        <AdsSkeletonLine width="65%" height="14px" />
        <AdsSkeletonLine width="75%" height="18px" />
        <AdsSkeletonLine width="40%" height="12px" />
      </div>
    </div>
  </section>
);

export const AdsSectionSkeleton: React.FC<{
  label: string;
  description?: string;
  rows?: number;
}> = ({ label, description, rows = 3 }) => (
  <div
    className="ads-skeleton-section"
    role="status"
    aria-live="polite"
    aria-label={label}
  >
    <div className="ads-skeleton-section__meta">
      <span className="ads-skeleton-section__label">{label}</span>
      {description && <span className="ads-text-subtle">{description}</span>}
    </div>
    <div className="ads-skeleton-rows">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="ads-skeleton-card">
          <AdsSkeletonLine width="42%" height="16px" />
          <AdsSkeletonLine width="92%" height="13px" />
          <AdsSkeletonLine width="74%" height="13px" />
        </div>
      ))}
    </div>
  </div>
);

export const AdsLauncherSkeleton: React.FC = () => (
  <div
    className="ads-launcher-skeleton"
    role="status"
    aria-live="polite"
    aria-label="Loading PRD status"
  >
    <div className="ads-skeleton-card">
      <AdsSkeletonLine width="30%" height="12px" />
      <AdsSkeletonLine width="72%" height="20px" />
      <AdsSkeletonLine width="54%" height="13px" />
    </div>
    <div className="ads-skeleton-rows">
      <AdsSkeletonLine width="100%" height="44px" />
      <AdsSkeletonLine width="100%" height="44px" />
      <AdsSkeletonLine width="100%" height="44px" />
      <AdsSkeletonLine width="100%" height="44px" />
    </div>
  </div>
);
