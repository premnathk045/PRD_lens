import React, { useRef, useState } from 'react';
import type {
  ConfluencePageData,
  ConfluencePublicationError,
  ConfluencePublicationRecord,
  ConfluencePublicationStatus,
  PublishingEligibilityResult,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredQaSpecification,
  TeamLensId,
} from '../types';
import { getPublicationStatusPresentation } from '../utils/statusPresentation';
import {
  AdsButton,
  AdsHelpHint,
  AdsIcon,
  AdsLozenge,
  AdsPageHeader,
  type AdsIconName,
} from './ads';
import {
  EngineeringPublishingPanel,
  type PublishableSpecSummary,
} from './EngineeringPublishingPanel';

export interface LensPublicationTabConfig {
  specification: PublishableSpecSummary | null;
  viewingHistoricalVersion: boolean;
  publication: ConfluencePublicationRecord | null;
  effectiveStatus: ConfluencePublicationStatus;
  eligibility: PublishingEligibilityResult | null;
  isLoadingStatus: boolean;
  isPublishing: boolean;
  lastSuccessAction: 'created' | 'updated' | 'recovered' | null;
  recoveredFromConfluence: boolean;
  error: ConfluencePublicationError | null;
  onPublishNew: () => Promise<boolean>;
  onUpdatePublished: (options?: {
    expectedPublishedPageVersion?: number;
  }) => Promise<boolean>;
  onRefreshStatus: () => void;
  onDismissError: () => void;
}

export interface PublicationsSectionProps {
  page: ConfluencePageData | null;
  specification: StoredEngineeringSpecification | null;
  viewingHistoricalVersion: boolean;
  publication: ConfluencePublicationRecord | null;
  effectiveStatus: ConfluencePublicationStatus;
  eligibility: PublishingEligibilityResult | null;
  isLoadingStatus: boolean;
  isPublishing: boolean;
  lastSuccessAction: 'created' | 'updated' | 'recovered' | null;
  recoveredFromConfluence: boolean;
  error: ConfluencePublicationError | null;
  onPublishNew: () => Promise<boolean>;
  onUpdatePublished: (options?: {
    expectedPublishedPageVersion?: number;
  }) => Promise<boolean>;
  onRefreshStatus: () => void;
  onDismissError: () => void;
  onOpenEngineeringLens: () => void;
  designPublication?: LensPublicationTabConfig & {
    specification: StoredDesignSpecification | null;
  };
  qaPublication?: LensPublicationTabConfig & {
    specification: StoredQaSpecification | null;
  };
  onOpenDesignLens?: () => void;
  onOpenQaLens?: () => void;
  onOpenPublishedPage?: (url: string) => void;
  onOpenHelpCentre?: () => void;
}

const LENS_BUTTON_LABELS: Record<TeamLensId, string> = {
  engineering: 'Open Engineering Lens',
  design: 'Open Design Lens',
  qa: 'Open QA Lens',
};

export const PublicationsSection: React.FC<PublicationsSectionProps> = ({
  page,
  specification,
  viewingHistoricalVersion,
  publication,
  effectiveStatus,
  eligibility,
  isLoadingStatus,
  isPublishing,
  lastSuccessAction,
  recoveredFromConfluence,
  error,
  onPublishNew,
  onUpdatePublished,
  onRefreshStatus,
  onDismissError,
  onOpenEngineeringLens,
  designPublication,
  qaPublication,
  onOpenDesignLens,
  onOpenQaLens,
  onOpenPublishedPage,
  onOpenHelpCentre,
}) => {
  const [selectedLens, setSelectedLens] = useState<TeamLensId>('engineering');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hasMultiLens = Boolean(designPublication || qaPublication);

  const engConfig: LensPublicationTabConfig = {
    specification,
    viewingHistoricalVersion,
    publication,
    effectiveStatus,
    eligibility,
    isLoadingStatus,
    isPublishing,
    lastSuccessAction,
    recoveredFromConfluence,
    error,
    onPublishNew,
    onUpdatePublished,
    onRefreshStatus,
    onDismissError,
  };

  const activeLens: TeamLensId =
    selectedLens === 'design' && designPublication
      ? 'design'
      : selectedLens === 'qa' && qaPublication
        ? 'qa'
        : 'engineering';

  const activeConfig: LensPublicationTabConfig =
    activeLens === 'design' && designPublication
      ? designPublication
      : activeLens === 'qa' && qaPublication
        ? qaPublication
        : engConfig;

  const statusMeta = getPublicationStatusPresentation(
    activeConfig.effectiveStatus,
  );

  const lensEntries: Array<{
    id: TeamLensId;
    label: string;
    description: string;
    icon: AdsIconName;
    config: LensPublicationTabConfig;
  }> = [
    {
      id: 'engineering',
      label: 'Engineering Lens',
      description: 'Architecture, APIs, data & security child page',
      icon: 'code',
      config: engConfig,
    },
    ...(designPublication
      ? [
          {
            id: 'design' as TeamLensId,
            label: 'Design Lens',
            description: 'Journeys, screens, states & accessibility page',
            icon: 'sparkle' as AdsIconName,
            config: designPublication,
          },
        ]
      : []),
    ...(qaPublication
      ? [
          {
            id: 'qa' as TeamLensId,
            label: 'QA Lens',
            description: 'Acceptance criteria, scenarios & coverage page',
            icon: 'shield' as AdsIconName,
            config: qaPublication,
          },
        ]
      : []),
  ];

  const publishedCount = lensEntries.filter(
    (entry) =>
      entry.config.effectiveStatus === 'published' ||
      entry.config.effectiveStatus === 'update_available',
  ).length;

  const handleSwitcherKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % lensEntries.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + lensEntries.length) % lensEntries.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = lensEntries.length - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      setSelectedLens(lensEntries[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const handleOpenActiveLens = () => {
    if (activeLens === 'design' && onOpenDesignLens) {
      onOpenDesignLens();
      return;
    }
    if (activeLens === 'qa' && onOpenQaLens) {
      onOpenQaLens();
      return;
    }
    onOpenEngineeringLens();
  };

  return (
    <section
      className="ads-workspace-section ads-pub-section"
      aria-labelledby="section-publications-heading"
    >
      <AdsPageHeader
        title="Publications"
        titleId="section-publications-heading"
        lozenges={
          <>
            <AdsLozenge appearance={statusMeta.appearance} icon={statusMeta.icon}>
              {statusMeta.label}
            </AdsLozenge>
            {hasMultiLens && (
              <AdsLozenge
                appearance={publishedCount > 0 ? 'success' : 'default'}
              >
                {publishedCount}/{lensEntries.length} Published
              </AdsLozenge>
            )}
          </>
        }
        subtitle={
          <span className="ads-inline-meta">
            <span>
              Publish approved, up-to-date team specifications as Confluence
              child pages.
            </span>
            <AdsHelpHint
              topic="stale-specifications"
              label="Stale rules"
              onOpenHelpCentre={onOpenHelpCentre}
            />
          </span>
        }
        actions={
          <AdsButton
            appearance="default"
            spacing="compact"
            onClick={handleOpenActiveLens}
          >
            {LENS_BUTTON_LABELS[activeLens]}
          </AdsButton>
        }
      />

      {/* Clean 3-Card Publication Switcher (matches Team Lenses) */}
      {hasMultiLens && (
        <div
          className="ads-tl-switcher"
          role="tablist"
          aria-label="Published specification lenses"
        >
          {lensEntries.map((entry, idx) => {
            const isSelected = activeLens === entry.id;
            const entryStatus = getPublicationStatusPresentation(
              entry.config.effectiveStatus,
            );
            const pub = entry.config.publication;
            const spec = entry.config.specification;
            const metaLine = pub?.publishedPageId
              ? `Spec v${pub.specificationVersion} · Confluence v${pub.publishedPageVersion}`
              : entry.config.eligibility?.eligible
                ? 'Ready to publish'
                : spec
                  ? spec.review.status === 'approved'
                    ? `Approved · PRD v${spec.pageVersion}`
                    : `Needs approval (${spec.review.status.replace(/_/g, ' ')})`
                  : 'Generate spec first';

            return (
              <button
                key={entry.id}
                ref={(node) => {
                  tabRefs.current[idx] = node;
                }}
                type="button"
                role="tab"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                className={`ads-tl-card ${
                  isSelected ? 'ads-tl-card--selected' : ''
                }`}
                onClick={() => setSelectedLens(entry.id)}
                onKeyDown={(e) => handleSwitcherKeyDown(e, idx)}
              >
                <div className="ads-tl-card__top">
                  <span className="ads-tl-card__identity">
                    <span className="ads-tl-card__icon" aria-hidden="true">
                      <AdsIcon name={entry.icon} size="small" />
                    </span>
                    <span className="ads-tl-card__title">{entry.label}</span>
                  </span>
                  <AdsLozenge
                    appearance={entryStatus.appearance}
                    icon={entryStatus.icon}
                  >
                    {entryStatus.label}
                  </AdsLozenge>
                </div>
                <p className="ads-tl-card__desc">{entry.description}</p>
                <div className="ads-tl-card__meta">{metaLine}</div>
              </button>
            );
          })}
        </div>
      )}

      <EngineeringPublishingPanel
        lens={activeLens}
        page={page}
        specification={activeConfig.specification}
        viewingHistoricalVersion={activeConfig.viewingHistoricalVersion}
        publication={activeConfig.publication}
        effectiveStatus={activeConfig.effectiveStatus}
        eligibility={activeConfig.eligibility}
        isLoadingStatus={activeConfig.isLoadingStatus}
        isPublishing={activeConfig.isPublishing}
        lastSuccessAction={activeConfig.lastSuccessAction}
        recoveredFromConfluence={activeConfig.recoveredFromConfluence}
        error={activeConfig.error}
        onPublishNew={activeConfig.onPublishNew}
        onUpdatePublished={activeConfig.onUpdatePublished}
        onRefreshStatus={activeConfig.onRefreshStatus}
        onDismissError={activeConfig.onDismissError}
        onOpenPublishedPage={onOpenPublishedPage}
      />
    </section>
  );
};
