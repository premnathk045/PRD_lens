import React, { useId, useState } from 'react';
import type {
  ConfluencePageContext,
  ConfluencePageData,
  ConfluencePublicationStatus,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
} from '../types';
import {
  formatSpaceName,
  formatTimestamp,
  getFreshnessPresentation,
  getReviewStatusPresentation,
} from '../utils/statusPresentation';
import { AdsIcon, AdsLozenge } from './ads';

export interface WorkspacePrdHeaderProps {
  page: ConfluencePageData;
  context?: ConfluencePageContext | null;
  analysis: StoredPrdAnalysis | null;
  intelligence: StoredRequirementsIntelligence | null;
  specification: StoredEngineeringSpecification | null;
  designSpec?: StoredDesignSpecification | null;
  qaSpec?: StoredQaSpecification | null;
  currentExtractionId: string | null;
  currentIntelligenceAnalysisId: string | null;
  publicationStatus: ConfluencePublicationStatus;
  onReturnToWorkspaces: () => void;
  onOpenOriginalPage?: (url: string) => void;
}

export const WorkspacePrdHeader: React.FC<WorkspacePrdHeaderProps> = ({
  page,
  context,
  analysis,
  intelligence,
  specification,
  designSpec = null,
  qaSpec = null,
  currentExtractionId,
  currentIntelligenceAnalysisId,
  publicationStatus,
  onReturnToWorkspaces,
  onOpenOriginalPage,
}) => {
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  const detailsPanelId = useId();

  const isExtractionStale = Boolean(
    analysis && analysis.pageVersion !== page.version.number,
  );
  const isIntelligenceStale = Boolean(
    intelligence &&
      (intelligence.source.pageVersion !== page.version.number ||
        (currentExtractionId &&
          intelligence.source.extractionId !== currentExtractionId)),
  );
  const isLensSpecStale = (
    spec:
      | {
          pageVersion: number;
          extractionId: string;
          intelligenceAnalysisId: string;
        }
      | null
      | undefined,
  ): boolean =>
    Boolean(
      spec &&
        (spec.pageVersion !== page.version.number ||
          (currentExtractionId && spec.extractionId !== currentExtractionId) ||
          (currentIntelligenceAnalysisId &&
            spec.intelligenceAnalysisId !== currentIntelligenceAnalysisId)),
    );
  const isSpecStale =
    isLensSpecStale(specification) ||
    isLensSpecStale(designSpec) ||
    isLensSpecStale(qaSpec);

  const anyStale = isExtractionStale || isIntelligenceStale || isSpecStale;
  const freshness = getFreshnessPresentation({
    isEmpty: page.body.isEmpty,
    hasAnalysis: Boolean(analysis),
    isStale: anyStale,
    hasUpdateAvailable: publicationStatus === 'update_available',
  });

  const reviewPresentation = specification
    ? getReviewStatusPresentation(specification.review.status)
    : null;

  const updatedAtLabel = formatTimestamp(
    page.version.createdAt ?? page.retrievedAt,
  );
  const spaceLabel = formatSpaceName(page.space);

  const handleOpenExternal = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (!page.webUrl) {
      return;
    }
    if (onOpenOriginalPage) {
      onOpenOriginalPage(page.webUrl);
      return;
    }
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(page.webUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <header className="ads-prd-header" aria-labelledby="workspace-prd-title">
      {/* 1. Breadcrumb / workspace context */}
      <nav className="ads-breadcrumbs" aria-label="Workspace breadcrumb">
        <ol className="ads-breadcrumbs__list">
          <li className="ads-breadcrumbs__item">
            <button
              type="button"
              className="ads-breadcrumbs__link"
              onClick={onReturnToWorkspaces}
            >
              <AdsIcon
                name="home"
                size="small"
                className="ads-breadcrumbs__icon"
              />
              <span>Workspaces</span>
            </button>
          </li>
          <li className="ads-breadcrumbs__item">
            <span className="ads-breadcrumbs__sep" aria-hidden="true">
              /
            </span>
            <span className="ads-breadcrumbs__current">{spaceLabel}</span>
          </li>
        </ol>
      </nav>

      {/* 2. Title + Freshness & Actions */}
      <div className="ads-prd-header__main">
        <div className="ads-prd-header__title-block">
          <h1 id="workspace-prd-title" className="ads-prd-header__title">
            {page.title}
          </h1>

          {/* 3. Supporting source metadata */}
          <div className="ads-prd-header__meta">
            <span>{spaceLabel}</span>
            <span aria-hidden="true">·</span>
            <span>
              Source <code>v{page.version.number}</code>
            </span>
            {updatedAtLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span>Updated {updatedAtLabel}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <button
              type="button"
              className="ads-prd-header__details-toggle"
              aria-expanded={showTechnicalDetails}
              aria-controls={detailsPanelId}
              onClick={() => setShowTechnicalDetails((prev) => !prev)}
            >
              <span>{showTechnicalDetails ? 'Hide details' : 'Details'}</span>
              <AdsIcon
                name={showTechnicalDetails ? 'chevron-down' : 'chevron-right'}
                size="small"
              />
            </button>
          </div>
        </div>

        {/* 4. Source freshness, review state, and relevant action */}
        <div className="ads-prd-header__actions">
          <div
            className="ads-prd-header__statuses"
            aria-label="PRD freshness and review status"
          >
            <AdsLozenge appearance={freshness.appearance} icon={freshness.icon}>
              {freshness.label}
            </AdsLozenge>
            {reviewPresentation && (
              <AdsLozenge
                appearance={reviewPresentation.appearance}
                icon={reviewPresentation.icon}
              >
                {`Spec: ${reviewPresentation.label}`}
              </AdsLozenge>
            )}
          </div>

          {page.webUrl && (
            <a
              href={page.webUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ads-btn ads-btn--default ads-btn--spacing-compact ads-link-btn"
              onClick={handleOpenExternal}
            >
              <span>Open in Confluence</span>
              <AdsIcon name="external-link" size="small" />
            </a>
          )}
        </div>
      </div>

      {/* Secondary technical details drawer */}
      {showTechnicalDetails && (
        <div id={detailsPanelId} className="ads-prd-header__tech-details">
          <dl className="ads-metadata-strip__list">
            <div className="ads-metadata-strip__item">
              <dt className="ads-metadata-strip__label">Page ID</dt>
              <dd className="ads-metadata-strip__value">
                <code>{page.id}</code>
              </dd>
            </div>
            <div className="ads-metadata-strip__item">
              <dt className="ads-metadata-strip__label">Space ID</dt>
              <dd className="ads-metadata-strip__value">
                <code>{page.space.id}</code>
              </dd>
            </div>
            {page.space.key && (
              <div className="ads-metadata-strip__item">
                <dt className="ads-metadata-strip__label">Space Key</dt>
                <dd className="ads-metadata-strip__value">
                  <code>{page.space.key}</code>
                </dd>
              </div>
            )}
            <div className="ads-metadata-strip__item">
              <dt className="ads-metadata-strip__label">Format</dt>
              <dd className="ads-metadata-strip__value">
                <code>{page.body.representation}</code>
              </dd>
            </div>
            {context?.location && (
              <div className="ads-metadata-strip__item">
                <dt className="ads-metadata-strip__label">Location</dt>
                <dd className="ads-metadata-strip__value">
                  <code>{context.location}</code>
                </dd>
              </div>
            )}
          </dl>
        </div>
      )}
    </header>
  );
};
