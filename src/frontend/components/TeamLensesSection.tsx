import React, { useCallback, useRef, useState } from 'react';
import type { CurrentPageStatus } from '../hooks/useCurrentPage';
import type {
  ConfluencePageData,
  ConfluencePublicationError,
  ConfluencePublicationRecord,
  ConfluencePublicationStatus,
  DecideDesignRecommendationRequest,
  DecideEngineeringRecommendationRequest,
  DecideQaRecommendationRequest,
  DesignSpecHistoryEntry,
  EditDesignSpecItemRequest,
  EditEngineeringSpecItemRequest,
  EditQaSpecItemRequest,
  EngineeringSpecError,
  EngineeringSpecHistoryEntry,
  PublishingEligibilityResult,
  QaSpecHistoryEntry,
  ResolveDesignOpenQuestionRequest,
  ResolveQaOpenQuestionRequest,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
  TeamLensId,
  UpdateEngineeringSpecReviewRequest,
  UpsertEngineeringClarificationRequest,
} from '../types';
import { getReviewStatusPresentation } from '../utils/statusPresentation';
import {
  AdsLozenge,
  AdsPageHeader,
  AdsTabs,
  type AdsTabItem,
} from './ads';
import { DesignLensSection } from './DesignLensSection';
import { EngineeringLensSection } from './EngineeringLensSection';
import { LensCrossReferencesPanel } from './LensCrossReferencesPanel';
import { QaLensSection } from './QaLensSection';

export type ActiveTeamLens = TeamLensId;

const noopAsync = async () => true;
const noop = () => {};

export interface TeamLensPublicationBundle {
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
}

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

  // Phase 7 — Optional Design Lens props (optional for backward compatibility)
  designSpec?: StoredDesignSpecification | null;
  designHistory?: DesignSpecHistoryEntry[];
  designCurrentExtractionId?: string | null;
  designCurrentIntelligenceAnalysisId?: string | null;
  isLoadingDesignSpec?: boolean;
  isGeneratingDesignSpec?: boolean;
  isSavingDesignMutation?: boolean;
  viewingHistoricalDesignSpec?: boolean;
  reusedCachedDesignSpec?: boolean;
  designError?: EngineeringSpecError | null;
  onGenerateDesignSpec?: (options?: { forceRegenerate?: boolean }) => void;
  onEditDesignItem?: (request: EditDesignSpecItemRequest) => Promise<boolean>;
  onDecideDesignRecommendation?: (
    request: DecideDesignRecommendationRequest,
  ) => Promise<boolean>;
  onResolveDesignOpenQuestion?: (
    request: ResolveDesignOpenQuestionRequest,
  ) => Promise<boolean>;
  onUpsertDesignClarification?: (
    request: UpsertEngineeringClarificationRequest,
  ) => Promise<boolean>;
  onUpdateDesignReviewStatus?: (
    request: UpdateEngineeringSpecReviewRequest,
  ) => Promise<boolean>;
  onViewDesignVersion?: (specificationId: string | null) => void;
  onDismissDesignError?: () => void;
  designPublication?: TeamLensPublicationBundle;

  // Phase 7 — Optional QA Lens props (optional for backward compatibility)
  qaSpec?: StoredQaSpecification | null;
  qaHistory?: QaSpecHistoryEntry[];
  qaCurrentExtractionId?: string | null;
  qaCurrentIntelligenceAnalysisId?: string | null;
  isLoadingQaSpec?: boolean;
  isGeneratingQaSpec?: boolean;
  isSavingQaMutation?: boolean;
  viewingHistoricalQaSpec?: boolean;
  reusedCachedQaSpec?: boolean;
  qaError?: EngineeringSpecError | null;
  onGenerateQaSpec?: (options?: { forceRegenerate?: boolean }) => void;
  onEditQaItem?: (request: EditQaSpecItemRequest) => Promise<boolean>;
  onDecideQaRecommendation?: (
    request: DecideQaRecommendationRequest,
  ) => Promise<boolean>;
  onResolveQaOpenQuestion?: (
    request: ResolveQaOpenQuestionRequest,
  ) => Promise<boolean>;
  onUpsertQaClarification?: (
    request: UpsertEngineeringClarificationRequest,
  ) => Promise<boolean>;
  onUpdateQaReviewStatus?: (
    request: UpdateEngineeringSpecReviewRequest,
  ) => Promise<boolean>;
  onViewQaVersion?: (specificationId: string | null) => void;
  onDismissQaError?: () => void;
  qaPublication?: TeamLensPublicationBundle;

  onOpenPublishedPage?: (url: string) => void;
  onUnsavedDraftChange?: (hasUnsavedDrafts: boolean) => void;
  activeLens?: ActiveTeamLens;
  onSelectLens?: (lens: ActiveTeamLens) => void;
  onOpenHelpCentre?: () => void;
  onNotify?: (params: {
    appearance: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
  }) => void;
}

const DEFAULT_PUBLICATION_BUNDLE: TeamLensPublicationBundle = {
  publication: null,
  publicationStatus: 'not_published',
  publicationEligibility: null,
  isLoadingPublication: false,
  isPublishing: false,
  publicationSuccessAction: null,
  publicationRecoveredFromConfluence: false,
  publicationError: null,
  onPublishNew: noopAsync,
  onUpdatePublished: noopAsync,
  onRefreshPublicationStatus: noop,
  onDismissPublicationError: noop,
};

function renderLensTabBadge(
  spec: { review: { status: 'draft' | 'in_review' | 'approved' } } | null | undefined,
  isGenerating?: boolean,
): React.ReactNode {
  if (isGenerating) {
    return <AdsLozenge appearance="inprogress">Generating</AdsLozenge>;
  }
  if (!spec) {
    return <AdsLozenge appearance="default">Available</AdsLozenge>;
  }
  const reviewMeta = getReviewStatusPresentation(spec.review.status);
  return <AdsLozenge appearance={reviewMeta.appearance}>{reviewMeta.label}</AdsLozenge>;
}

export const TeamLensesSection: React.FC<TeamLensesSectionProps> = ({
  activeLens,
  onSelectLens,
  designSpec = null,
  designHistory = [],
  designCurrentExtractionId = null,
  designCurrentIntelligenceAnalysisId = null,
  isLoadingDesignSpec = false,
  isGeneratingDesignSpec = false,
  isSavingDesignMutation = false,
  viewingHistoricalDesignSpec = false,
  reusedCachedDesignSpec = false,
  designError = null,
  onGenerateDesignSpec = noop,
  onEditDesignItem = noopAsync,
  onDecideDesignRecommendation = noopAsync,
  onResolveDesignOpenQuestion = noopAsync,
  onUpsertDesignClarification = noopAsync,
  onUpdateDesignReviewStatus = noopAsync,
  onViewDesignVersion = noop,
  onDismissDesignError = noop,
  designPublication = DEFAULT_PUBLICATION_BUNDLE,
  qaSpec = null,
  qaHistory = [],
  qaCurrentExtractionId = null,
  qaCurrentIntelligenceAnalysisId = null,
  isLoadingQaSpec = false,
  isGeneratingQaSpec = false,
  isSavingQaMutation = false,
  viewingHistoricalQaSpec = false,
  reusedCachedQaSpec = false,
  qaError = null,
  onGenerateQaSpec = noop,
  onEditQaItem = noopAsync,
  onDecideQaRecommendation = noopAsync,
  onResolveQaOpenQuestion = noopAsync,
  onUpsertQaClarification = noopAsync,
  onUpdateQaReviewStatus = noopAsync,
  onViewQaVersion = noop,
  onDismissQaError = noop,
  qaPublication = DEFAULT_PUBLICATION_BUNDLE,
  ...props
}) => {
  const [internalLens, setInternalLens] =
    useState<ActiveTeamLens>('engineering');
  const draftsByLensRef = useRef<Record<TeamLensId, boolean>>({
    engineering: false,
    design: false,
    qa: false,
  });
  const selectedLens = activeLens ?? internalLens;

  const handleSelectLens = (nextLens: ActiveTeamLens) => {
    setInternalLens(nextLens);
    onSelectLens?.(nextLens);
  };

  const handleLensDraftChange = useCallback(
    (lens: TeamLensId, hasDrafts: boolean) => {
      if (draftsByLensRef.current[lens] === hasDrafts) {
        return;
      }
      const next = { ...draftsByLensRef.current, [lens]: hasDrafts };
      draftsByLensRef.current = next;
      props.onUnsavedDraftChange?.(
        next.engineering || next.design || next.qa,
      );
    },
    [props],
  );

  const tabs: ReadonlyArray<AdsTabItem<ActiveTeamLens>> = [
    {
      id: 'engineering',
      label: 'Engineering Lens',
      badge: renderLensTabBadge(props.specification, props.isGenerating),
    },
    {
      id: 'design',
      label: 'Design Lens',
      badge: renderLensTabBadge(designSpec, isGeneratingDesignSpec),
    },
    {
      id: 'qa',
      label: 'QA Lens',
      badge: renderLensTabBadge(qaSpec, isGeneratingQaSpec),
    },
  ];

  const activeCount = [props.specification, designSpec, qaSpec].filter(
    Boolean,
  ).length;

  return (
    <section
      id="section-panel-team-lenses"
      className="ads-workspace-section"
      aria-labelledby="section-team-lenses-heading"
    >
      <AdsPageHeader
        title="Team Lenses"
        titleId="section-team-lenses-heading"
        lozenges={
          <AdsLozenge appearance={activeCount > 0 ? 'success' : 'inprogress'}>
            {activeCount}/3 Lenses Generated
          </AdsLozenge>
        }
        subtitle="Role-specific specifications built on verified requirements, intelligence findings, and cross-lens context across Engineering, Design, and QA."
        bottomBar={
          <AdsTabs
            tabs={tabs}
            selectedId={selectedLens}
            onSelect={handleSelectLens}
            ariaLabel="Team lenses"
          />
        }
      />

      {selectedLens === 'engineering' && (
        <div className="ads-stack-lg">
          <EngineeringLensSection
            {...props}
            onUnsavedDraftChange={(hasDrafts) =>
              handleLensDraftChange('engineering', hasDrafts)
            }
          />
          {(props.specification || designSpec || qaSpec) && (
            <LensCrossReferencesPanel
              currentLens="engineering"
              engineeringSpec={props.specification}
              designSpec={designSpec}
              qaSpec={qaSpec}
              onSwitchLens={handleSelectLens}
              onNavigateToRequirement={props.onNavigateToRequirement}
              onNavigateToFinding={props.onNavigateToFinding}
            />
          )}
        </div>
      )}

      {selectedLens === 'design' && (
        <DesignLensSection
          pageStatus={props.pageStatus}
          page={props.page}
          extractionAnalysis={props.extractionAnalysis}
          intelligenceAnalysis={props.intelligenceAnalysis}
          engineeringSpec={props.specification}
          qaSpec={qaSpec}
          specification={designSpec}
          history={designHistory}
          currentExtractionId={
            designCurrentExtractionId ?? props.currentExtractionId
          }
          currentIntelligenceAnalysisId={
            designCurrentIntelligenceAnalysisId ??
            props.currentIntelligenceAnalysisId
          }
          isLoadingSaved={isLoadingDesignSpec}
          isGenerating={isGeneratingDesignSpec}
          isSavingMutation={isSavingDesignMutation}
          isRefreshingPage={props.isRefreshingPage}
          viewingHistoricalVersion={viewingHistoricalDesignSpec}
          reusedCached={reusedCachedDesignSpec}
          error={designError}
          onGenerate={onGenerateDesignSpec}
          onRefreshSource={props.onRefreshSource}
          onEditItem={onEditDesignItem}
          onDecideRecommendation={onDecideDesignRecommendation}
          onResolveOpenQuestion={onResolveDesignOpenQuestion}
          onUpsertClarification={onUpsertDesignClarification}
          onUpdateReviewStatus={onUpdateDesignReviewStatus}
          onViewVersion={onViewDesignVersion}
          onNavigateToRequirement={props.onNavigateToRequirement}
          onNavigateToFinding={props.onNavigateToFinding}
          onSwitchLens={handleSelectLens}
          onDismissError={onDismissDesignError}
          publication={designPublication.publication}
          publicationStatus={designPublication.publicationStatus}
          publicationEligibility={designPublication.publicationEligibility}
          isLoadingPublication={designPublication.isLoadingPublication}
          isPublishing={designPublication.isPublishing}
          publicationSuccessAction={designPublication.publicationSuccessAction}
          publicationRecoveredFromConfluence={
            designPublication.publicationRecoveredFromConfluence
          }
          publicationError={designPublication.publicationError}
          onPublishNew={designPublication.onPublishNew}
          onUpdatePublished={designPublication.onUpdatePublished}
          onRefreshPublicationStatus={
            designPublication.onRefreshPublicationStatus
          }
          onDismissPublicationError={designPublication.onDismissPublicationError}
          onOpenPublishedPage={props.onOpenPublishedPage}
          onUnsavedDraftChange={(hasDrafts) =>
            handleLensDraftChange('design', hasDrafts)
          }
          onOpenHelpCentre={props.onOpenHelpCentre}
          hideTitleHeader={true}
          onNotify={props.onNotify}
        />
      )}

      {selectedLens === 'qa' && (
        <QaLensSection
          pageStatus={props.pageStatus}
          page={props.page}
          extractionAnalysis={props.extractionAnalysis}
          intelligenceAnalysis={props.intelligenceAnalysis}
          engineeringSpec={props.specification}
          designSpec={designSpec}
          specification={qaSpec}
          history={qaHistory}
          currentExtractionId={
            qaCurrentExtractionId ?? props.currentExtractionId
          }
          currentIntelligenceAnalysisId={
            qaCurrentIntelligenceAnalysisId ??
            props.currentIntelligenceAnalysisId
          }
          isLoadingSaved={isLoadingQaSpec}
          isGenerating={isGeneratingQaSpec}
          isSavingMutation={isSavingQaMutation}
          isRefreshingPage={props.isRefreshingPage}
          viewingHistoricalVersion={viewingHistoricalQaSpec}
          reusedCached={reusedCachedQaSpec}
          error={qaError}
          onGenerate={onGenerateQaSpec}
          onRefreshSource={props.onRefreshSource}
          onEditItem={onEditQaItem}
          onDecideRecommendation={onDecideQaRecommendation}
          onResolveOpenQuestion={onResolveQaOpenQuestion}
          onUpsertClarification={onUpsertQaClarification}
          onUpdateReviewStatus={onUpdateQaReviewStatus}
          onViewVersion={onViewQaVersion}
          onNavigateToRequirement={props.onNavigateToRequirement}
          onNavigateToFinding={props.onNavigateToFinding}
          onSwitchLens={handleSelectLens}
          onDismissError={onDismissQaError}
          publication={qaPublication.publication}
          publicationStatus={qaPublication.publicationStatus}
          publicationEligibility={qaPublication.publicationEligibility}
          isLoadingPublication={qaPublication.isLoadingPublication}
          isPublishing={qaPublication.isPublishing}
          publicationSuccessAction={qaPublication.publicationSuccessAction}
          publicationRecoveredFromConfluence={
            qaPublication.publicationRecoveredFromConfluence
          }
          publicationError={qaPublication.publicationError}
          onPublishNew={qaPublication.onPublishNew}
          onUpdatePublished={qaPublication.onUpdatePublished}
          onRefreshPublicationStatus={qaPublication.onRefreshPublicationStatus}
          onDismissPublicationError={qaPublication.onDismissPublicationError}
          onOpenPublishedPage={props.onOpenPublishedPage}
          onUnsavedDraftChange={(hasDrafts) =>
            handleLensDraftChange('qa', hasDrafts)
          }
          onOpenHelpCentre={props.onOpenHelpCentre}
          hideTitleHeader={true}
          onNotify={props.onNotify}
        />
      )}
    </section>
  );
};
