import React, { useState } from 'react';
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
  AdsLozenge,
  AdsPageHeader,
  AdsTabs,
  type AdsTabItem,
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

  const tabs: AdsTabItem<TeamLensId>[] = [
    {
      id: 'engineering',
      label: 'Engineering',
      badge: (
        <AdsLozenge
          appearance={getPublicationStatusPresentation(effectiveStatus).appearance}
        >
          {getPublicationStatusPresentation(effectiveStatus).label}
        </AdsLozenge>
      ),
    },
    ...(designPublication
      ? [
          {
            id: 'design' as TeamLensId,
            label: 'Design',
            badge: (
              <AdsLozenge
                appearance={
                  getPublicationStatusPresentation(
                    designPublication.effectiveStatus,
                  ).appearance
                }
              >
                {
                  getPublicationStatusPresentation(
                    designPublication.effectiveStatus,
                  ).label
                }
              </AdsLozenge>
            ),
          },
        ]
      : []),
    ...(qaPublication
      ? [
          {
            id: 'qa' as TeamLensId,
            label: 'QA',
            badge: (
              <AdsLozenge
                appearance={
                  getPublicationStatusPresentation(qaPublication.effectiveStatus)
                    .appearance
                }
              >
                {
                  getPublicationStatusPresentation(qaPublication.effectiveStatus)
                    .label
                }
              </AdsLozenge>
            ),
          },
        ]
      : []),
  ];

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
      className="ads-workspace-section"
      aria-labelledby="section-publications-heading"
    >
      <AdsPageHeader
        title="Publications"
        titleId="section-publications-heading"
        lozenges={
          <AdsLozenge appearance={statusMeta.appearance} icon={statusMeta.icon}>
            {statusMeta.label}
          </AdsLozenge>
        }
        subtitle={
          <span className="ads-inline-meta">
            <span>
              Manage Confluence child page publications generated from approved
              team specifications. Only approved, up-to-date Engineering,
              Design, and QA Specifications can be published or updated.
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
        bottomBar={
          hasMultiLens ? (
            <AdsTabs
              tabs={tabs}
              selectedId={activeLens}
              onSelect={setSelectedLens}
              ariaLabel="Published specification lenses"
            />
          ) : undefined
        }
      />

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
