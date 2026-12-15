import React, { useMemo } from 'react';
import type {
  ConfluencePageData,
  ConfluencePublicationRecord,
  ConfluencePublicationStatus,
  DeliveryPlanDocument,
  PublishingEligibilityResult,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredJiraProjectAssociation,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
  WorkspaceSectionId,
} from '../types';
import {
  formatSpaceName,
  formatTimestamp,
  getEngSpecWorkflowPresentation,
  getExtractionStatusPresentation,
  getIntelligenceStatusPresentation,
  getPublicationStatusPresentation,
  getReviewStatusPresentation,
} from '../utils/statusPresentation';
import {
  AdsButton,
  AdsIcon,
  AdsLozenge,
  AdsSectionMessage,
  type AdsIconName,
} from './ads';

export interface WorkspaceOverviewSectionProps {
  page: ConfluencePageData | null;
  analysis: StoredPrdAnalysis | null;
  intelligence: StoredRequirementsIntelligence | null;
  specification: StoredEngineeringSpecification | null;
  currentExtractionId: string | null;
  currentIntelligenceAnalysisId: string | null;
  publication: ConfluencePublicationRecord | null;
  publicationStatus: ConfluencePublicationStatus;
  publicationEligibility: PublishingEligibilityResult | null;
  isLoadingSaved: boolean;
  isLoadingIntelligence: boolean;
  isLoadingEngSpec: boolean;
  isLoadingPublication: boolean;
  isAnalysingExtraction?: boolean;
  isAnalysingIntelligence?: boolean;
  isGeneratingEngSpec?: boolean;
  isPublishing?: boolean;
  designSpec?: StoredDesignSpecification | null;
  qaSpec?: StoredQaSpecification | null;
  isLoadingDesignSpec?: boolean;
  isLoadingQaSpec?: boolean;
  isGeneratingDesignSpec?: boolean;
  isGeneratingQaSpec?: boolean;
  designPublicationStatus?: ConfluencePublicationStatus;
  qaPublicationStatus?: ConfluencePublicationStatus;
  jiraAssociation?: StoredJiraProjectAssociation | null;
  jiraDeliveryPlan?: DeliveryPlanDocument | null;
  jiraHasSourceChanges?: boolean;
  isLoadingJira?: boolean;
  onNavigateSection: (
    section: WorkspaceSectionId,
    options?: { teamLens?: 'engineering' | 'design' | 'qa' | 'team-hub' },
  ) => void;
  onOpenOriginalPage?: (url: string) => void;
}

interface ActivityEntry {
  id: string;
  timestamp: string;
  label: string;
  detail: string;
  icon: AdsIconName;
}

export const WorkspaceOverviewSection: React.FC<
  WorkspaceOverviewSectionProps
> = ({
  page,
  analysis,
  intelligence,
  specification,
  currentExtractionId,
  currentIntelligenceAnalysisId,
  publication,
  publicationStatus,
  publicationEligibility,
  isLoadingSaved,
  isLoadingIntelligence,
  isLoadingEngSpec,
  isLoadingPublication,
  isAnalysingExtraction = false,
  isAnalysingIntelligence = false,
  isGeneratingEngSpec = false,
  isPublishing = false,
  designSpec = null,
  qaSpec = null,
  isLoadingDesignSpec = false,
  isLoadingQaSpec = false,
  isGeneratingDesignSpec = false,
  isGeneratingQaSpec = false,
  designPublicationStatus,
  qaPublicationStatus,
  jiraAssociation = null,
  jiraDeliveryPlan = null,
  jiraHasSourceChanges = false,
  isLoadingJira = false,
  onNavigateSection,
  onOpenOriginalPage,
}) => {
    if (!page) {
      return null;
    }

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
            (currentExtractionId &&
              spec.extractionId !== currentExtractionId) ||
            (currentIntelligenceAnalysisId &&
              spec.intelligenceAnalysisId !==
                currentIntelligenceAnalysisId)),
      );

    const isSpecStale = isLensSpecStale(specification);
    const isDesignStale = isLensSpecStale(designSpec);
    const isQaStale = isLensSpecStale(qaSpec);

    const openFindingsCount = intelligence
      ? intelligence.findings.filter((f) => f.status === 'open').length
      : 0;

    const extractionState = isAnalysingExtraction
      ? 'running'
      : !analysis
        ? 'not_started'
        : isExtractionStale
          ? 'stale'
          : 'completed';
    const intelligenceState = isAnalysingIntelligence
      ? 'running'
      : !intelligence
        ? 'not_started'
        : isIntelligenceStale
          ? 'stale'
          : 'completed';
    const specState = isGeneratingEngSpec
      ? 'running'
      : !specification
        ? 'not_started'
        : isSpecStale
          ? 'stale'
          : specification.review.status;
    const designState = isGeneratingDesignSpec
      ? 'running'
      : !designSpec
        ? 'not_started'
        : isDesignStale
          ? 'stale'
          : designSpec.review.status;
    const qaState = isGeneratingQaSpec
      ? 'running'
      : !qaSpec
        ? 'not_started'
        : isQaStale
          ? 'stale'
          : qaSpec.review.status;
    const effectivePubState: ConfluencePublicationStatus = isPublishing
      ? 'publishing'
      : publicationStatus;

    const extractionBadge = getExtractionStatusPresentation(extractionState);
    const intelligenceBadge = getIntelligenceStatusPresentation(intelligenceState);
    const specBadge = getEngSpecWorkflowPresentation(specState);
    const designBadge = getEngSpecWorkflowPresentation(designState);
    const qaBadge = getEngSpecWorkflowPresentation(qaState);
    const pubBadge = getPublicationStatusPresentation(effectivePubState);

    let nextAction: {
      label: string;
      description: string;
      target: WorkspaceSectionId;
      teamLens?: 'engineering' | 'design' | 'qa' | 'team-hub';
      tone: 'discovery' | 'information' | 'warning' | 'error';
    };

    if (page.body.isEmpty) {
      nextAction = {
        label: 'Inspect Current PRD',
        description:
          'This Confluence page currently has an empty body. Add requirements in Confluence and refresh.',
        target: 'current-prd',
        tone: 'warning',
      };
    } else if (isAnalysingExtraction) {
      nextAction = {
        label: 'View Extraction Progress',
        description:
          'Requirements extraction is currently running in the background.',
        target: 'requirements',
        tone: 'information',
      };
    } else if (!analysis || isExtractionStale) {
      nextAction = {
        label: analysis ? 'Re-extract Requirements' : 'Extract Requirements',
        description: analysis
          ? `The Confluence PRD updated to v${page.version.number}. Re-run extraction to refresh structured requirements.`
          : 'Extract structured functional and non-functional requirements with source evidence from this PRD.',
        target: 'requirements',
        tone: analysis ? 'warning' : 'discovery',
      };
    } else if (isAnalysingIntelligence) {
      nextAction = {
        label: 'View Intelligence Progress',
        description:
          'Requirements Intelligence is evaluating gaps, ambiguities, conflicts, and risks.',
        target: 'intelligence',
        tone: 'information',
      };
    } else if (!intelligence || isIntelligenceStale) {
      nextAction = {
        label: intelligence
          ? 'Refresh Requirements Intelligence'
          : 'Run Requirements Intelligence',
        description: intelligence
          ? 'Requirements extraction changed. Refresh intelligence findings to keep downstream work synchronized.'
          : 'Surface missing requirements, ambiguities, conflicts, and risks before drafting engineering specs.',
        target: 'intelligence',
        tone: intelligence ? 'warning' : 'discovery',
      };
    } else if (isGeneratingEngSpec) {
      nextAction = {
        label: 'View Engineering Specification Progress',
        description:
          'Engineering Specification generation is currently running in the background.',
        target: 'team-lenses',
        teamLens: 'engineering',
        tone: 'information',
      };
    } else if (!specification || isSpecStale) {
      nextAction = {
        label: specification
          ? 'Regenerate Engineering Specification'
          : 'Generate Engineering Specification',
        description: specification
          ? 'Upstream requirements or intelligence changed. Regenerate the Engineering Specification to include the latest updates.'
          : 'Synthesize extracted requirements and intelligence findings into a traceable Engineering Specification.',
        target: 'team-lenses',
        teamLens: 'engineering',
        tone: specification ? 'warning' : 'discovery',
      };
    } else if (specification.review.status !== 'approved') {
      nextAction = {
        label: 'Review & Approve Specification',
        description:
          'Review generated items, record decisions on recommendations, and approve the specification before publishing.',
        target: 'team-lenses',
        teamLens: 'engineering',
        tone: 'information',
      };
    } else if (effectivePubState === 'failed') {
      nextAction = {
        label: 'Inspect Publication Error',
        description:
          'The previous Confluence publish attempt failed. Open Publications to inspect the error and retry.',
        target: 'publications',
        tone: 'error',
      };
    } else if (effectivePubState === 'update_available') {
      nextAction = {
        label: 'Update Published Confluence Page',
        description:
          'A newer approved Engineering Specification revision is ready to sync to the published child page.',
        target: 'publications',
        tone: 'warning',
      };
    } else if (effectivePubState === 'not_published') {
      nextAction = {
        label: 'Publish to Confluence',
        description:
          'Your Engineering Specification is approved and ready to publish as a Confluence child page.',
        target: 'publications',
        tone: 'information',
      };
    } else {
      nextAction = {
        label: 'View Published Specification',
        description:
          'Requirements, intelligence, Engineering Specification, and Confluence publication are up to date.',
        target: 'publications',
        tone: 'information',
      };
    }

    const recentActivity = useMemo<ActivityEntry[]>(() => {
      const events: ActivityEntry[] = [];

      if (analysis?.analyzedAt) {
        events.push({
          id: `ext-${analysis.analyzedAt}`,
          timestamp: analysis.analyzedAt,
          label: 'Requirements extracted',
          detail: `${analysis.extraction.requirements.length} requirements from PRD v${analysis.pageVersion}`,
          icon: 'list',
        });
      }

      if (intelligence?.generatedAt) {
        events.push({
          id: `intel-${intelligence.analysisId}`,
          timestamp: intelligence.generatedAt,
          label: 'Intelligence analysis completed',
          detail: `${intelligence.analysisSummary.totalFindings} findings identified for PRD v${intelligence.source.pageVersion}`,
          icon: 'discovery',
        });
      }

      if (specification?.generatedAt) {
        events.push({
          id: `spec-gen-${specification.specificationId}`,
          timestamp: specification.generatedAt,
          label: 'Engineering Specification generated',
          detail: `PRD v${specification.pageVersion}`,
          icon: 'layers',
        });
      }

      if (
        specification?.review.approvedAt &&
        specification.review.status === 'approved'
      ) {
        events.push({
          id: `spec-app-${specification.review.approvedAt}`,
          timestamp: specification.review.approvedAt,
          label: 'Engineering Specification approved',
          detail: 'Ready for Confluence publishing',
          icon: 'check-circle',
        });
      }

      if (designSpec?.generatedAt) {
        events.push({
          id: `design-gen-${designSpec.specificationId}`,
          timestamp: designSpec.generatedAt,
          label: 'Design Specification generated',
          detail: `PRD v${designSpec.pageVersion}`,
          icon: 'sparkle',
        });
      }

      if (
        designSpec?.review.approvedAt &&
        designSpec.review.status === 'approved'
      ) {
        events.push({
          id: `design-app-${designSpec.review.approvedAt}`,
          timestamp: designSpec.review.approvedAt,
          label: 'Design Specification approved',
          detail: 'Ready for Confluence publishing',
          icon: 'check-circle',
        });
      }

      if (qaSpec?.generatedAt) {
        events.push({
          id: `qa-gen-${qaSpec.specificationId}`,
          timestamp: qaSpec.generatedAt,
          label: 'QA Specification generated',
          detail: `PRD v${qaSpec.pageVersion}`,
          icon: 'shield',
        });
      }

      if (qaSpec?.review.approvedAt && qaSpec.review.status === 'approved') {
        events.push({
          id: `qa-app-${qaSpec.review.approvedAt}`,
          timestamp: qaSpec.review.approvedAt,
          label: 'QA Specification approved',
          detail: 'Ready for Confluence publishing',
          icon: 'check-circle',
        });
      }

      if (publication?.publicationHistory) {
        for (const pubEvent of publication.publicationHistory) {
          events.push({
            id: `pub-${pubEvent.publishedAt}-${pubEvent.specificationVersion}`,
            timestamp: pubEvent.publishedAt,
            label:
              pubEvent.action === 'updated'
                ? 'Published page updated in Confluence'
                : 'Specification published to Confluence',
            detail: `Spec v${pubEvent.specificationVersion} · Confluence v${pubEvent.publishedPageVersion}`,
            icon: 'publish',
          });
        }
      }

      events.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
      return events.slice(0, 6);
    }, [
      analysis,
      designSpec,
      intelligence,
      publication?.publicationHistory,
      qaSpec,
      specification,
    ]);

    const publishedLensesCount = [
      effectivePubState,
      designPublicationStatus,
      qaPublicationStatus,
    ].filter((s) => s === 'published' || s === 'update_available').length;

    const workflowStages: Array<{
      step: number;
      title: string;
      status: {
        label: string;
        appearance: 'default' | 'success' | 'inprogress' | 'moved' | 'removed' | 'new';
        icon?: AdsIconName;
      };
      isLoading: boolean;
      summary: string;
      actionLabel: string;
      onOpen: () => void;
    }> = [
        {
          step: 1,
          title: 'Requirements Extraction',
          status: extractionBadge,
          isLoading: isLoadingSaved && !analysis,
          summary: analysis
            ? `${analysis.extraction.requirements.length} requirements extracted from PRD v${analysis.pageVersion}`
            : 'Extract structured requirements and acceptance criteria from the PRD',
          actionLabel: 'Open Requirements',
          onOpen: () => onNavigateSection('requirements'),
        },
        {
          step: 2,
          title: 'Requirements Intelligence',
          status: intelligenceBadge,
          isLoading: isLoadingIntelligence && !intelligence,
          summary: intelligence
            ? `${intelligence.analysisSummary.totalFindings} findings (${openFindingsCount} open · ${intelligence.analysisSummary.criticalFindings + intelligence.analysisSummary.highFindings} critical/high)`
            : 'Detect missing requirements, ambiguities, conflicts, and risks',
          actionLabel: 'Open Intelligence',
          onOpen: () => onNavigateSection('intelligence'),
        },
        {
          step: 3,
          title: 'Engineering Specification',
          status: specBadge,
          isLoading: isLoadingEngSpec && !specification,
          summary: specification
            ? `PRD v${specification.pageVersion} · ${specification.itemEdits.length} edits · ${specification.clarifications.length} clarifications`
            : 'Generate and review a traceable Engineering Specification',
          actionLabel: 'Open Engineering Lens',
          onOpen: () =>
            onNavigateSection('team-lenses', { teamLens: 'engineering' }),
        },
        {
          step: 4,
          title: 'Design Specification',
          status: designBadge,
          isLoading: isLoadingDesignSpec && !designSpec,
          summary: designSpec
            ? `PRD v${designSpec.pageVersion} · ${designSpec.editedSpecification.userJourneys.length} journeys · ${designSpec.editedSpecification.screenRequirements.length} screens`
            : 'Generate and review user journeys, UI screens, states, and accessibility guidance',
          actionLabel: 'Open Design Lens',
          onOpen: () =>
            onNavigateSection('team-lenses', { teamLens: 'design' }),
        },
        {
          step: 5,
          title: 'QA Specification',
          status: qaBadge,
          isLoading: isLoadingQaSpec && !qaSpec,
          summary: qaSpec
            ? `PRD v${qaSpec.pageVersion} · ${qaSpec.editedSpecification.acceptanceCriteria.length} AC · ${qaSpec.editedSpecification.functionalTestScenarios.length} scenarios`
            : 'Generate and review acceptance criteria, test scenarios, edge cases, and coverage gaps',
          actionLabel: 'Open QA Lens',
          onOpen: () => onNavigateSection('team-lenses', { teamLens: 'qa' }),
        },
        {
          step: 6,
          title: 'Confluence Publishing',
          status: pubBadge,
          isLoading: isLoadingPublication && !publication,
          summary: publication?.publishedPageId
            ? `${publication.publishedPageTitle} (Confluence v${publication.publishedPageVersion ?? 1})${publishedLensesCount > 1 ? ` · ${publishedLensesCount} lenses published` : ''}`
            : publicationEligibility?.eligible
              ? 'Approved and ready to publish as a Confluence child page'
              : 'Requires an up-to-date, approved Engineering, Design, or QA Specification',
          actionLabel: 'Open Publications',
          onOpen: () => onNavigateSection('publications'),
        },
        {
          step: 7,
          title: 'Jira Delivery',
          status: jiraHasSourceChanges
            ? { label: 'Impact review', appearance: 'moved', icon: 'warning' }
            : jiraDeliveryPlan &&
                jiraDeliveryPlan.validationSummary.createdCount > 0
              ? {
                  label: `${jiraDeliveryPlan.validationSummary.createdCount} created`,
                  appearance: 'success',
                  icon: 'check-circle',
                }
              : jiraDeliveryPlan
                ? {
                    label: `${jiraDeliveryPlan.validationSummary.approvedCount}/${jiraDeliveryPlan.validationSummary.totalItems} approved`,
                    appearance: 'inprogress',
                    icon: 'info',
                  }
                : jiraAssociation
                  ? {
                      label: jiraAssociation.projectKey,
                      appearance: 'inprogress',
                      icon: 'check-circle',
                    }
                  : { label: 'Not connected', appearance: 'default' },
          isLoading: isLoadingJira && !jiraAssociation && !jiraDeliveryPlan,
          summary: jiraHasSourceChanges
            ? `${jiraAssociation?.projectKey ?? 'Jira'} · Source PRD or team specification changes detected — review affected issues`
            : jiraDeliveryPlan
              ? `${jiraAssociation?.projectKey ?? jiraDeliveryPlan.projectAssociation.projectKey} · ${jiraDeliveryPlan.validationSummary.createdCount} created · ${jiraDeliveryPlan.validationSummary.approvedCount}/${jiraDeliveryPlan.validationSummary.totalItems} work items approved`
              : jiraAssociation
                ? `Connected to ${jiraAssociation.projectKey} (${jiraAssociation.projectName}) — generate delivery plan`
                : 'Connect a primary Jira project and convert approved specs into traceable Epics, Stories, and Tasks',
          actionLabel: 'Open Jira',
          onOpen: () => onNavigateSection('jira'),
        },
      ];

    const specReviewLabel = specification
      ? getReviewStatusPresentation(specification.review.status).label
      : 'Not generated';

    return (
      <section
        className="ads-workspace-section"
        aria-labelledby="workspace-overview-heading"
      >
        <div className="ads-section-subhead">
          <div>
            <h2 id="workspace-overview-heading" className="ads-section-heading">
              PRD Overview
            </h2>
            <p className="ads-section-subhead__desc">
              Track workflow progress for <strong>{page.title}</strong> (
              {formatSpaceName(page.space)} · <code>v{page.version.number}</code>)
              and jump to the next step.
            </p>
          </div>
          {page.webUrl && onOpenOriginalPage && (
            <AdsButton
              appearance="subtle"
              spacing="compact"
              iconAfter="external-link"
              onClick={() => onOpenOriginalPage(page.webUrl!)}
            >
              View source in Confluence
            </AdsButton>
          )}
        </div>

        {/* 1. Recommended Next Action */}
        <AdsSectionMessage
          appearance={nextAction.tone}
          title={`Recommended next action: ${nextAction.label}`}
          role="region"
          actions={
            <AdsButton
              appearance="primary"
              iconAfter="arrow-right"
              onClick={() =>
                onNavigateSection(nextAction.target, {
                  ...(nextAction.teamLens
                    ? { teamLens: nextAction.teamLens }
                    : {}),
                })
              }
            >
              {nextAction.label}
            </AdsButton>
          }
        >
          <p>{nextAction.description}</p>
        </AdsSectionMessage>

        {/* 2. Key Information Summary */}
        <div
          className="ads-overview-facts"
          aria-label="Key PRD workspace metrics"
        >
          <div className="ads-overview-fact">
            <span className="ads-overview-fact__label">
              Extracted requirements
            </span>
            <span className="ads-overview-fact__value">
              {analysis ? analysis.extraction.requirements.length : '—'}
            </span>
          </div>

          <div className="ads-overview-fact">
            <span className="ads-overview-fact__label">
              Intelligence findings
            </span>
            <span className="ads-overview-fact__value">
              {intelligence
                ? `${intelligence.analysisSummary.totalFindings} (${openFindingsCount} open)`
                : '—'}
            </span>
          </div>

          <div className="ads-overview-fact">
            <span className="ads-overview-fact__label">Specification status</span>
            <span className="ads-overview-fact__value">{specReviewLabel}</span>
          </div>

          <div className="ads-overview-fact">
            <span className="ads-overview-fact__label">Publication status</span>
            <span className="ads-overview-fact__value">{pubBadge.label}</span>
          </div>
        </div>

        {/* 3. Workflow Progress */}
        <section
          className="ads-overview-block"
          aria-labelledby="overview-workflow-heading"
        >
          <div className="ads-overview-block__head">
            <h3 id="overview-workflow-heading" className="ads-section-title">
              Workflow progress
            </h3>
            <span className="ads-text-subtle">
              Each stage tracks the active Confluence PRD version
            </span>
          </div>

          <ol className="ads-workflow-list">
            {workflowStages.map((stage) => (
              <li key={stage.step} className="ads-workflow-row">
                <div className="ads-workflow-row__left">
                  <span className="ads-workflow-row__num" aria-hidden="true">
                    {stage.step}
                  </span>
                  <div className="ads-workflow-row__info">
                    <div className="ads-workflow-row__title-line">
                      <span className="ads-workflow-row__title">
                        {stage.title}
                      </span>
                      <AdsLozenge
                        appearance={
                          stage.isLoading ? 'inprogress' : stage.status.appearance
                        }
                        icon={stage.isLoading ? 'clock' : stage.status.icon}
                      >
                        {stage.isLoading ? 'Checking...' : stage.status.label}
                      </AdsLozenge>
                    </div>
                    <p className="ads-workflow-row__summary">{stage.summary}</p>
                  </div>
                </div>

                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  iconAfter="chevron-right"
                  onClick={stage.onOpen}
                >
                  {stage.actionLabel}
                </AdsButton>
              </li>
            ))}
          </ol>
        </section>

        {/* 4. Recent Activity (only shown when real persisted milestones exist) */}
        {recentActivity.length > 0 && (
          <section
            className="ads-overview-block"
            aria-labelledby="overview-activity-heading"
          >
            <div className="ads-overview-block__head">
              <h3 id="overview-activity-heading" className="ads-section-title">
                Recent activity
              </h3>
            </div>

            <ul className="ads-activity-list">
              {recentActivity.map((entry) => (
                <li key={entry.id} className="ads-activity-row">
                  <span className="ads-activity-row__icon" aria-hidden="true">
                    <AdsIcon name={entry.icon} size="small" />
                  </span>
                  <div className="ads-activity-row__body">
                    <span className="ads-activity-row__label">{entry.label}</span>
                    <span className="ads-activity-row__detail">
                      {entry.detail}
                    </span>
                  </div>
                  <time
                    className="ads-activity-row__time"
                    dateTime={entry.timestamp}
                  >
                    {formatTimestamp(entry.timestamp)}
                  </time>
                </li>
              ))}
            </ul>
          </section>
        )}
      </section>
    );
  };
