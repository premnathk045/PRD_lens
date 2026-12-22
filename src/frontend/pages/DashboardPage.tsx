import React, { useCallback, useState } from 'react';
import { AdsTabs, type AdsTabItem } from '../components/ads';
import { CurrentPrdSection } from '../components/CurrentPrdSection';
import { Header } from '../components/Header';
import { RequirementsExtractionSection } from '../components/RequirementsExtractionSection';
import { RequirementsIntelligenceSection } from '../components/RequirementsIntelligenceSection';
import { SectionCard } from '../components/SectionCard';
import { StatusBanner } from '../components/StatusBanner';
import { TeamLensesSection } from '../components/TeamLensesSection';
import { useAppStatus } from '../hooks/useAppStatus';
import { useCurrentPage } from '../hooks/useCurrentPage';
import { useEngineeringPublication } from '../hooks/useEngineeringPublication';
import { useEngineeringSpecification } from '../hooks/useEngineeringSpecification';
import { useRequirementsExtraction } from '../hooks/useRequirementsExtraction';
import { useRequirementsIntelligence } from '../hooks/useRequirementsIntelligence';
import { openPublishedConfluencePage } from '../services/forgeBridgeService';

type WorkspaceNavTab =
  | 'all'
  | 'current-prd'
  | 'extraction'
  | 'intelligence'
  | 'team-lenses';

export const DashboardPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<WorkspaceNavTab>('all');
  const [focusedRequirementId, setFocusedRequirementId] = useState<
    string | null
  >(null);
  const [focusedFindingId, setFocusedFindingId] = useState<string | null>(null);

  const {
    connectionState,
    overview,
    errorMessage,
    isRefreshing: isCheckingHealth,
    refreshHealthCheck,
  } = useAppStatus();

  const {
    status: pageStatus,
    page,
    context: pageContext,
    error: pageError,
    isRefreshing: isRefreshingPage,
    refreshPage,
    syncPageData,
  } = useCurrentPage();

  const {
    analysis,
    isLoadingSaved,
    isAnalysing,
    isRetrying: isRetryingExtraction,
    isPollDegraded: isExtractionPollDegraded,
    jobStatus: extractionJobStatus,
    jobStartedAt: extractionJobStartedAt,
    error: extractionError,
    reusedCached,
    analyse,
    dismissError,
  } = useRequirementsExtraction({
    page,
    onPageSynced: syncPageData,
  });

  const {
    intelligence,
    latestIntelligence,
    history: intelligenceHistory,
    currentExtractionId,
    isLoadingSaved: isLoadingIntelligence,
    isAnalysing: isAnalysingIntelligence,
    isRetrying: isRetryingIntelligence,
    isPollDegraded: isIntelligencePollDegraded,
    jobStatus: intelligenceJobStatus,
    jobStartedAt: intelligenceJobStartedAt,
    updatingFindingId,
    viewingHistoricalVersion,
    error: intelligenceError,
    reusedCached: reusedCachedIntelligence,
    analyse: analyseIntelligence,
    updateFindingStatus,
    viewVersion: viewIntelligenceVersion,
    dismissError: dismissIntelligenceError,
  } = useRequirementsIntelligence({
    page,
    extractionAnalysis: analysis,
    onPageSynced: syncPageData,
  });

  const {
    specification: engineeringSpec,
    history: engineeringSpecHistory,
    currentExtractionId: engSpecCurrentExtractionId,
    currentIntelligenceAnalysisId,
    unresolvedHighSeverityCount,
    isLoadingSaved: isLoadingEngSpec,
    isGenerating: isGeneratingEngSpec,
    isRetrying: isRetryingEngSpec,
    isPollDegraded: isEngSpecPollDegraded,
    jobStatus: engSpecJobStatus,
    jobStartedAt: engSpecJobStartedAt,
    isSavingMutation: isSavingEngSpecMutation,
    viewingHistoricalVersion: viewingHistoricalEngSpec,
    error: engSpecError,
    reusedCached: reusedCachedEngSpec,
    generate: generateEngineeringSpec,
    editItem: editEngineeringSpecItem,
    decideRecommendation: decideEngineeringRecommendation,
    upsertClarification: upsertEngineeringClarification,
    updateReviewStatus: updateEngineeringSpecReview,
    viewVersion: viewEngineeringSpecVersion,
    dismissError: dismissEngSpecError,
  } = useEngineeringSpecification({
    page,
    extractionAnalysis: analysis,
    intelligenceAnalysis: latestIntelligence,
    onPageSynced: syncPageData,
  });

  const {
    publication: engPublication,
    effectiveStatus: engPublicationStatus,
    eligibility: engPublicationEligibility,
    isLoadingStatus: isLoadingEngPublication,
    isPublishing: isPublishingEngSpec,
    lastSuccessAction: engPublicationSuccessAction,
    recoveredFromConfluence: engPublicationRecovered,
    error: engPublicationError,
    refreshStatus: refreshEngPublicationStatus,
    publishNew: publishEngSpec,
    updatePublished: updatePublishedEngSpec,
    dismissError: dismissEngPublicationError,
  } = useEngineeringPublication({
    page,
    specification: engineeringSpec,
    onPageSynced: syncPageData,
  });

  const handleNavigateToRequirement = useCallback((requirementId: string) => {
    setActiveTab((prev) =>
      prev === 'intelligence' || prev === 'team-lenses' ? 'all' : prev,
    );
    setFocusedRequirementId(requirementId);
  }, []);

  const handleNavigateToFinding = useCallback((findingId: string) => {
    setActiveTab((prev) => (prev === 'team-lenses' ? 'all' : prev));
    setFocusedFindingId(findingId);
  }, []);

  const showCurrentPrd = activeTab === 'all' || activeTab === 'current-prd';
  const showExtraction = activeTab === 'all' || activeTab === 'extraction';
  const showIntelligence = activeTab === 'all' || activeTab === 'intelligence';
  const showTeamLenses = activeTab === 'all' || activeTab === 'team-lenses';

  const requirementCount = analysis?.extraction.requirements.length ?? null;
  const findingCount = intelligence?.analysisSummary.totalFindings ?? null;

  const tabs: ReadonlyArray<AdsTabItem<WorkspaceNavTab>> = [
    { id: 'all', label: 'All Sections' },
    {
      id: 'current-prd',
      label: 'Current PRD',
      badge: page ? `v${page.version.number}` : undefined,
    },
    {
      id: 'extraction',
      label: 'Requirements Extraction',
      badge: requirementCount !== null ? String(requirementCount) : undefined,
    },
    {
      id: 'intelligence',
      label: 'Requirements Intelligence',
      badge: findingCount !== null ? String(findingCount) : undefined,
    },
    {
      id: 'team-lenses',
      label: 'Team Lenses',
      badge: engineeringSpec
        ? engineeringSpec.review.status === 'approved'
          ? 'Approved'
          : `v${engineeringSpec.pageVersion}`
        : undefined,
    },
  ];

  return (
    <div className="ads-global-shell">
      <Header />

      <main className="ads-global-main">
        <StatusBanner
          connectionState={connectionState}
          health={overview?.health}
          context={pageContext ?? overview?.context}
          errorMessage={errorMessage}
          isRefreshing={isCheckingHealth}
          onRefresh={() => void refreshHealthCheck()}
        />

        <AdsTabs
          tabs={tabs}
          selectedId={activeTab}
          onSelect={setActiveTab}
          ariaLabel="Workspace sections"
        />

        {showCurrentPrd && (
          <CurrentPrdSection
            status={pageStatus}
            page={page}
            context={pageContext ?? overview?.context ?? null}
            error={pageError}
            isRefreshing={isRefreshingPage}
            onRefresh={() => void refreshPage()}
          />
        )}

        {showExtraction && (
          <RequirementsExtractionSection
            pageStatus={pageStatus}
            page={page}
            analysis={analysis}
            isLoadingSaved={isLoadingSaved}
            isAnalysing={isAnalysing}
            isRetrying={isRetryingExtraction}
            isPollDegraded={isExtractionPollDegraded}
            jobStatus={extractionJobStatus}
            jobStartedAt={extractionJobStartedAt}
            isRefreshingPage={isRefreshingPage}
            reusedCached={reusedCached}
            error={extractionError}
            focusedRequirementId={focusedRequirementId}
            onClearFocusedRequirement={() => setFocusedRequirementId(null)}
            onAnalyse={(options) => void analyse(options)}
            onRefreshSource={() => void refreshPage()}
            onDismissError={dismissError}
          />
        )}

        {showIntelligence && (
          <RequirementsIntelligenceSection
            pageStatus={pageStatus}
            page={page}
            extractionAnalysis={analysis}
            intelligence={intelligence}
            history={intelligenceHistory}
            currentExtractionId={currentExtractionId}
            isLoadingSaved={isLoadingIntelligence}
            isAnalysing={isAnalysingIntelligence}
            isRetrying={isRetryingIntelligence}
            isPollDegraded={isIntelligencePollDegraded}
            jobStatus={intelligenceJobStatus}
            jobStartedAt={intelligenceJobStartedAt}
            isRefreshingPage={isRefreshingPage}
            updatingFindingId={updatingFindingId}
            viewingHistoricalVersion={viewingHistoricalVersion}
            reusedCached={reusedCachedIntelligence}
            error={intelligenceError}
            focusedFindingId={focusedFindingId}
            onClearFocusedFinding={() => setFocusedFindingId(null)}
            onAnalyse={(options) => void analyseIntelligence(options)}
            onRefreshSource={() => void refreshPage()}
            onUpdateFindingStatus={updateFindingStatus}
            onNavigateToRequirement={handleNavigateToRequirement}
            onViewVersion={(analysisId) =>
              void viewIntelligenceVersion(analysisId)
            }
            onDismissError={dismissIntelligenceError}
          />
        )}

        {showTeamLenses && (
          <TeamLensesSection
            pageStatus={pageStatus}
            page={page}
            extractionAnalysis={analysis}
            intelligenceAnalysis={latestIntelligence}
            specification={engineeringSpec}
            history={engineeringSpecHistory}
            currentExtractionId={engSpecCurrentExtractionId ?? currentExtractionId}
            currentIntelligenceAnalysisId={currentIntelligenceAnalysisId}
            unresolvedHighSeverityCount={unresolvedHighSeverityCount}
            isLoadingSaved={isLoadingEngSpec}
            isGenerating={isGeneratingEngSpec}
            isRetrying={isRetryingEngSpec}
            isPollDegraded={isEngSpecPollDegraded}
            jobStatus={engSpecJobStatus}
            jobStartedAt={engSpecJobStartedAt}
            isSavingMutation={isSavingEngSpecMutation}
            isRefreshingPage={isRefreshingPage}
            viewingHistoricalVersion={viewingHistoricalEngSpec}
            reusedCached={reusedCachedEngSpec}
            error={engSpecError}
            onGenerate={(options) => void generateEngineeringSpec(options)}
            onRefreshSource={() => void refreshPage()}
            onEditItem={editEngineeringSpecItem}
            onDecideRecommendation={decideEngineeringRecommendation}
            onUpsertClarification={upsertEngineeringClarification}
            onUpdateReviewStatus={updateEngineeringSpecReview}
            onViewVersion={(specId) => void viewEngineeringSpecVersion(specId)}
            onNavigateToRequirement={handleNavigateToRequirement}
            onNavigateToFinding={handleNavigateToFinding}
            onDismissError={dismissEngSpecError}
            publication={engPublication}
            publicationStatus={engPublicationStatus}
            publicationEligibility={engPublicationEligibility}
            isLoadingPublication={isLoadingEngPublication}
            isPublishing={isPublishingEngSpec}
            publicationSuccessAction={engPublicationSuccessAction}
            publicationRecoveredFromConfluence={engPublicationRecovered}
            publicationError={engPublicationError}
            onPublishNew={publishEngSpec}
            onUpdatePublished={updatePublishedEngSpec}
            onRefreshPublicationStatus={() => void refreshEngPublicationStatus()}
            onDismissPublicationError={dismissEngPublicationError}
            onOpenPublishedPage={(url) => void openPublishedConfluencePage(url)}
          />
        )}

        {activeTab === 'all' && (
          <section aria-label="Workspace modules">
            <div className="ads-stage-grid">
              {(overview?.sections ?? []).map((section) => (
                <SectionCard key={section.id} section={section} />
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
