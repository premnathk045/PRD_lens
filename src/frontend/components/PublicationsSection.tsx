import React from 'react';
import type {
  ConfluencePageData,
  ConfluencePublicationError,
  ConfluencePublicationRecord,
  ConfluencePublicationStatus,
  PublishingEligibilityResult,
  StoredEngineeringSpecification,
} from '../types';
import { getPublicationStatusPresentation } from '../utils/statusPresentation';
import { AdsButton, AdsHelpHint, AdsLozenge, AdsPageHeader } from './ads';
import { EngineeringPublishingPanel } from './EngineeringPublishingPanel';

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
  onOpenPublishedPage?: (url: string) => void;
  onOpenHelpCentre?: () => void;
}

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
  onOpenPublishedPage,
  onOpenHelpCentre,
}) => {
  const statusMeta = getPublicationStatusPresentation(effectiveStatus);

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
              team specifications. Only approved, up-to-date Engineering
              Specifications can be published or updated.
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
            onClick={onOpenEngineeringLens}
          >
            Open Engineering Lens
          </AdsButton>
        }
      />

      <EngineeringPublishingPanel
        page={page}
        specification={specification}
        viewingHistoricalVersion={viewingHistoricalVersion}
        publication={publication}
        effectiveStatus={effectiveStatus}
        eligibility={eligibility}
        isLoadingStatus={isLoadingStatus}
        isPublishing={isPublishing}
        lastSuccessAction={lastSuccessAction}
        recoveredFromConfluence={recoveredFromConfluence}
        error={error}
        onPublishNew={onPublishNew}
        onUpdatePublished={onUpdatePublished}
        onRefreshStatus={onRefreshStatus}
        onDismissError={onDismissError}
        onOpenPublishedPage={onOpenPublishedPage}
      />
    </section>
  );
};
