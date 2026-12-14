import React, { useState } from 'react';
import type { CurrentPageStatus } from '../hooks/useCurrentPage';
import type {
  ConfluencePageData,
  ConfluencePublicationError,
  ConfluencePublicationRecord,
  ConfluencePublicationStatus,
  DecideEngineeringRecommendationRequest,
  EditEngineeringSpecItemRequest,
  EngineeringSpecError,
  EngineeringSpecHistoryEntry,
  PublishingEligibilityResult,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
  UpdateEngineeringSpecReviewRequest,
  UpsertEngineeringClarificationRequest,
} from '../types';
import {
  AdsButton,
  AdsEmptyState,
  AdsLozenge,
  AdsPageHeader,
  AdsTabs,
  type AdsTabItem,
} from './ads';
import { EngineeringLensSection } from './EngineeringLensSection';

export type ActiveTeamLens = 'engineering' | 'design' | 'qa';

interface TeamLensesSectionProps {
  pageStatus: CurrentPageStatus;
  page: ConfluencePageData | null;
  extractionAnalysis: StoredPrdAnalysis | null;
  intelligenceAnalysis: StoredRequirementsIntelligence | null;
  specification: StoredEngineeringSpecification | null;
  history: EngineeringSpecHistoryEntry[];
  currentExtractionId: string | null;
  currentIntelligenceAnalysisId: string | null;
  unresolvedHighSeverityCount: number;
  isLoadingSaved: boolean;
  isGenerating: boolean;
  isSavingMutation: boolean;
  isRefreshingPage: boolean;
  viewingHistoricalVersion: boolean;
  reusedCached: boolean;
  error: EngineeringSpecError | null;
  onGenerate: (options?: {
    forceRegenerate?: boolean;
    acknowledgeUnresolvedRisks?: boolean;
  }) => void;
  onRefreshSource: () => void;
  onEditItem: (request: EditEngineeringSpecItemRequest) => Promise<boolean>;
  onDecideRecommendation: (
    request: DecideEngineeringRecommendationRequest,
  ) => Promise<boolean>;
  onUpsertClarification: (
    request: UpsertEngineeringClarificationRequest,
  ) => Promise<boolean>;
  onUpdateReviewStatus: (
    request: UpdateEngineeringSpecReviewRequest,
  ) => Promise<boolean>;
  onViewVersion: (specificationId: string | null) => void;
  onNavigateToRequirement: (requirementId: string) => void;
  onNavigateToFinding: (findingId: string) => void;
  onDismissError: () => void;
  publication: ConfluencePublicationRecord | null;
  publicationStatus: ConfluencePublicationStatus;
  publicationEligibility: PublishingEligibilityResult | null;
  isLoadingPublication: boolean;
  isPublishing: boolean;
  publicationSuccessAction: 'created' | 'updated' | 'recovered' | null;
  publicationRecoveredFromConfluence: boolean;
  publicationError: ConfluencePublicationError | null;
  onPublishNew: () => Promise<boolean>;
  onUpdatePublished: (options?: {
    expectedPublishedPageVersion?: number;
  }) => Promise<boolean>;
  onRefreshPublicationStatus: () => void;
  onDismissPublicationError: () => void;
  onOpenPublishedPage?: (url: string) => void;
  onUnsavedDraftChange?: (hasUnsavedDrafts: boolean) => void;
  viewMode?: 'hub' | 'engineering';
  activeLens?: ActiveTeamLens;
  onSelectLens?: (lens: ActiveTeamLens) => void;
  onOpenTeamLensesHub?: () => void;
  onOpenEngineeringLens?: () => void;
  onOpenHelpCentre?: () => void;
  onNotify?: (params: {
    appearance: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
  }) => void;
}

const TEAM_LENS_TABS: ReadonlyArray<AdsTabItem<ActiveTeamLens>> = [
  {
    id: 'engineering',
    label: 'Engineering Lens',
    badge: <AdsLozenge appearance="success">Active</AdsLozenge>,
  },
  {
    id: 'design',
    label: 'Design Lens',
    badge: <AdsLozenge appearance="default">Planned</AdsLozenge>,
  },
  {
    id: 'qa',
    label: 'QA Lens',
    badge: <AdsLozenge appearance="default">Planned</AdsLozenge>,
  },
];

export const TeamLensesSection: React.FC<TeamLensesSectionProps> = ({
  viewMode = 'hub',
  activeLens,
  onSelectLens,
  onOpenTeamLensesHub,
  onOpenEngineeringLens,
  ...props
}) => {
  const [internalLens, setInternalLens] =
    useState<ActiveTeamLens>('engineering');
  const selectedLens = activeLens ?? internalLens;

  const handleSelectLens = (nextLens: ActiveTeamLens) => {
    setInternalLens(nextLens);
    onSelectLens?.(nextLens);
  };

  if (viewMode === 'engineering') {
    return (
      <section
        id="section-panel-engineering-lens"
        className="ads-workspace-section"
        aria-labelledby="section-engineering-lens-heading"
      >
        <AdsPageHeader
          title="Engineering Lens"
          titleId="section-engineering-lens-heading"
          lozenges={<AdsLozenge appearance="success">Implemented</AdsLozenge>}
          subtitle="Structured, evidence-linked technical specification synthesized from your PRD, extracted requirements, and intelligence findings."
          actions={
            onOpenTeamLensesHub ? (
              <AdsButton
                appearance="subtle"
                spacing="compact"
                onClick={onOpenTeamLensesHub}
              >
                All Team Lenses
              </AdsButton>
            ) : undefined
          }
        />

        <EngineeringLensSection {...props} hideTitleHeader />
      </section>
    );
  }

  return (
    <section
      id="section-panel-team-lenses"
      className="ads-workspace-section"
      aria-labelledby="section-team-lenses-heading"
    >
      <AdsPageHeader
        title="Team Lenses"
        titleId="section-team-lenses-heading"
        lozenges={<AdsLozenge appearance="success">Engineering Active</AdsLozenge>}
        subtitle="Role-specific specifications built on verified requirements and intelligence findings. Engineering Lens is currently available; Design and QA lenses are planned."
        bottomBar={
          <AdsTabs
            tabs={TEAM_LENS_TABS}
            selectedId={selectedLens}
            onSelect={handleSelectLens}
            ariaLabel="Team lenses"
          />
        }
      />

      {/* Lens availability summary */}
      <div className="ads-lens-directory" aria-label="Team lens availability">
        <article
          className={`ads-lens-tile ${selectedLens === 'engineering' ? 'ads-lens-tile--active' : ''
            }`}
        >
          <div className="ads-lens-tile__head">
            <h3 className="ads-lens-tile__title">Engineering Lens</h3>
            <AdsLozenge appearance="success" icon="check-circle">
              Available
            </AdsLozenge>
          </div>
          <p className="ads-lens-tile__desc">
            Generates functional, architecture, API, data, security, risk, and
            traceability specifications with review and Confluence publishing.
          </p>
          <div className="ads-lens-tile__action">
            <AdsButton
              appearance={selectedLens === 'engineering' ? 'default' : 'primary'}
              spacing="compact"
              onClick={() => {
                handleSelectLens('engineering');
                onOpenEngineeringLens?.();
              }}
            >
              {selectedLens === 'engineering'
                ? 'Viewing Engineering Lens'
                : 'Open Engineering Lens'}
            </AdsButton>
          </div>
        </article>

        <article
          className={`ads-lens-tile ads-lens-tile--planned ${selectedLens === 'design' ? 'ads-lens-tile--active' : ''
            }`}
        >
          <div className="ads-lens-tile__head">
            <h3 className="ads-lens-tile__title">Design Lens</h3>
            <AdsLozenge appearance="default">Not yet available</AdsLozenge>
          </div>
          <p className="ads-lens-tile__desc">
            Planned capability for user journeys, interaction states, UX edge
            cases, and accessibility specifications.
          </p>
          <div className="ads-lens-tile__action">
            <AdsButton
              appearance="subtle"
              spacing="compact"
              onClick={() => handleSelectLens('design')}
            >
              View planned scope
            </AdsButton>
          </div>
        </article>

        <article
          className={`ads-lens-tile ads-lens-tile--planned ${selectedLens === 'qa' ? 'ads-lens-tile--active' : ''
            }`}
        >
          <div className="ads-lens-tile__head">
            <h3 className="ads-lens-tile__title">QA Lens</h3>
            <AdsLozenge appearance="default">Not yet available</AdsLozenge>
          </div>
          <p className="ads-lens-tile__desc">
            Planned capability for test strategies, negative/boundary test
            scenarios, and requirement verification matrices.
          </p>
          <div className="ads-lens-tile__action">
            <AdsButton
              appearance="subtle"
              spacing="compact"
              onClick={() => handleSelectLens('qa')}
            >
              View planned scope
            </AdsButton>
          </div>
        </article>
      </div>

      {selectedLens === 'engineering' && <EngineeringLensSection {...props} />}

      {selectedLens === 'design' && (
        <AdsEmptyState
          icon="sparkle"
          heading="Design Lens — Not yet implemented"
          description="Design Lens is a planned future capability. It will translate the Master PRD, extracted requirements, and intelligence findings into user journeys, interaction states, and accessibility specifications."
          primaryAction={
            <AdsButton
              appearance="default"
              onClick={() => handleSelectLens('engineering')}
            >
              Return to Engineering Lens
            </AdsButton>
          }
        />
      )}

      {selectedLens === 'qa' && (
        <AdsEmptyState
          icon="shield"
          heading="QA Lens — Not yet implemented"
          description="QA Lens is a planned future capability. It will generate traceable test strategies, boundary/negative scenarios, and verification matrices linked to requirements and intelligence findings."
          primaryAction={
            <AdsButton
              appearance="default"
              onClick={() => handleSelectLens('engineering')}
            >
              Return to Engineering Lens
            </AdsButton>
          }
        />
      )}
    </section>
  );
};
