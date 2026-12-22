import React, { useEffect, useMemo, useState } from 'react';
import type { ExtractionUiJobStatus } from '../hooks/useRequirementsExtraction';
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
  formatTimestamp,
  getEngSpecWorkflowPresentation,
  getExtractionStatusPresentation,
  getIntelligenceStatusPresentation,
  getPublicationStatusPresentation,
} from '../utils/statusPresentation';
import {
  AdsButton,
  AdsIcon,
  AdsLozenge,
  AdsSectionMessage,
  formatElapsedDuration,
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
  extractionJobStatus?: ExtractionUiJobStatus;
  extractionJobStartedAt?: string | null;
  onStartExtraction?: (options?: { forceReanalyse?: boolean }) => void;
  isAnalysingIntelligence?: boolean;
  intelligenceJobStatus?: ExtractionUiJobStatus;
  intelligenceJobStartedAt?: string | null;
  onStartIntelligence?: (options?: { forceReanalyse?: boolean }) => void;
  isGeneratingEngSpec?: boolean;
  engSpecJobStatus?: ExtractionUiJobStatus;
  engSpecJobStartedAt?: string | null;
  unresolvedHighSeverityCount?: number;
  onStartEngSpec?: (options?: { forceRegenerate?: boolean }) => void;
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

type TimelineNodeState = 'completed' | 'active' | 'warning' | 'error' | 'pending';

type WorkflowPhaseKey = 'understand' | 'specify' | 'deliver';

interface WorkflowStageItem {
  step: number;
  phase: WorkflowPhaseKey;
  title: string;
  shortActionLabel: string;
  status: {
    label: string;
    appearance: 'default' | 'success' | 'inprogress' | 'moved' | 'removed' | 'new';
    icon?: AdsIconName;
  };
  nodeState: TimelineNodeState;
  isLoading: boolean;
  isRecommended: boolean;
  summary: string;
  actionLabel: string;
  onOpen: () => void;
}

const WORKFLOW_PHASES: ReadonlyArray<{
  key: WorkflowPhaseKey;
  label: string;
  description: string;
}> = [
  {
    key: 'understand',
    label: 'Understand',
    description: 'Extract & analyze PRD',
  },
  {
    key: 'specify',
    label: 'Specify · Team Lenses',
    description: 'Parallel team specs',
  },
  {
    key: 'deliver',
    label: 'Deliver',
    description: 'Publish & plan work',
  },
];

function getNodeStateFromAppearance(
  appearance: 'default' | 'success' | 'inprogress' | 'moved' | 'removed' | 'new',
  isLoading: boolean,
): TimelineNodeState {
  if (isLoading) {
    return 'active';
  }
  switch (appearance) {
    case 'success':
      return 'completed';
    case 'inprogress':
    case 'new':
      return 'active';
    case 'moved':
      return 'warning';
    case 'removed':
      return 'error';
    case 'default':
      return 'pending';
  }
}

function getReadinessDotClass(state: TimelineNodeState): string {
  switch (state) {
    case 'completed':
      return 'ads-ov-dot--completed';
    case 'active':
      return 'ads-ov-dot--active';
    case 'warning':
      return 'ads-ov-dot--warning';
    case 'error':
      return 'ads-ov-dot--error';
    case 'pending':
      return 'ads-ov-dot--pending';
  }
}

const TimelineNodeGlyph: React.FC<{
  state: TimelineNodeState;
  step: number;
}> = ({ state, step }) => {
  if (state === 'completed') {
    return (
      <svg
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M2.5 6.2L4.9 8.6L9.5 3.6"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (state === 'warning') {
    return <AdsIcon name="warning" size="small" />;
  }
  if (state === 'error') {
    return <AdsIcon name="error" size="small" />;
  }
  if (state === 'active') {
    return <span className="ads-ov-node__pulse-dot" aria-hidden="true" />;
  }
  return <span aria-hidden="true">{step}</span>;
};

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
  extractionJobStatus = 'idle',
  extractionJobStartedAt = null,
  onStartExtraction,
  isAnalysingIntelligence = false,
  intelligenceJobStatus = 'idle',
  intelligenceJobStartedAt = null,
  onStartIntelligence,
  isGeneratingEngSpec = false,
  engSpecJobStatus = 'idle',
  engSpecJobStartedAt = null,
  unresolvedHighSeverityCount = 0,
  onStartEngSpec,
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
}) => {
    const [elapsedNowMs, setElapsedNowMs] = useState(() => Date.now());
    useEffect(() => {
      if (
        !isAnalysingExtraction &&
        !isAnalysingIntelligence &&
        !isGeneratingEngSpec
      ) {
        return;
      }
      setElapsedNowMs(Date.now());
      const timer = window.setInterval(() => setElapsedNowMs(Date.now()), 1000);
      return () => window.clearInterval(timer);
    }, [
      isAnalysingExtraction,
      extractionJobStartedAt,
      isAnalysingIntelligence,
      intelligenceJobStartedAt,
      isGeneratingEngSpec,
      engSpecJobStartedAt,
    ]);

    if (!page) {
      return null;
    }

    const extractionStartMs = extractionJobStartedAt
      ? Date.parse(extractionJobStartedAt)
      : NaN;
    const extractionElapsedLabel =
      isAnalysingExtraction && Number.isFinite(extractionStartMs)
        ? formatElapsedDuration(Math.max(0, elapsedNowMs - extractionStartMs))
        : null;

    const intelligenceStartMs = intelligenceJobStartedAt
      ? Date.parse(intelligenceJobStartedAt)
      : NaN;
    const intelligenceElapsedLabel =
      isAnalysingIntelligence && Number.isFinite(intelligenceStartMs)
        ? formatElapsedDuration(Math.max(0, elapsedNowMs - intelligenceStartMs))
        : null;

    const engSpecStartMs = engSpecJobStartedAt
      ? Date.parse(engSpecJobStartedAt)
      : NaN;
    const engSpecElapsedLabel =
      isGeneratingEngSpec && Number.isFinite(engSpecStartMs)
        ? formatElapsedDuration(Math.max(0, elapsedNowMs - engSpecStartMs))
        : null;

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
      stageStep: number | null;
    };

    if (page.body.isEmpty) {
      nextAction = {
        label: 'Inspect Current PRD',
        description:
          'This Confluence page currently has an empty body. Add requirements in Confluence and refresh.',
        target: 'current-prd',
        tone: 'warning',
        stageStep: null,
      };
    } else if (isAnalysingExtraction) {
      const queuePrefix =
        extractionJobStatus === 'pending' || extractionJobStatus === 'submitting'
          ? 'Requirements extraction is queued in Forge background processing'
          : 'Extracting structured requirements in the background';
      nextAction = {
        label: 'View Extraction Progress',
        description: extractionElapsedLabel
          ? `${queuePrefix} (${extractionElapsedLabel} elapsed).`
          : `${queuePrefix}.`,
        target: 'requirements',
        tone: 'information',
        stageStep: 1,
      };
    } else if (!analysis || isExtractionStale) {
      nextAction = {
        label: analysis ? 'Re-extract Requirements' : 'Extract Requirements',
        description: analysis
          ? `The Confluence PRD updated to v${page.version.number}. Re-run extraction to refresh structured requirements.`
          : 'Extract structured functional and non-functional requirements with source evidence from this PRD.',
        target: 'requirements',
        tone: analysis ? 'warning' : 'discovery',
        stageStep: 1,
      };
    } else if (isAnalysingIntelligence) {
      const queuePrefix =
        intelligenceJobStatus === 'pending' ||
        intelligenceJobStatus === 'submitting'
          ? 'Requirements Intelligence is queued in Forge background processing'
          : 'Requirements Intelligence is evaluating gaps, ambiguities, conflicts, and risks';
      nextAction = {
        label: 'View Intelligence Progress',
        description: intelligenceElapsedLabel
          ? `${queuePrefix} (${intelligenceElapsedLabel} elapsed).`
          : `${queuePrefix}.`,
        target: 'intelligence',
        tone: 'information',
        stageStep: 2,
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
        stageStep: 2,
      };
    } else if (isGeneratingEngSpec) {
      const queuePrefix =
        engSpecJobStatus === 'pending' || engSpecJobStatus === 'submitting'
          ? 'Engineering Specification generation is queued in Forge background processing'
          : 'Engineering Specification generation is running in the background';
      nextAction = {
        label: 'View Engineering Specification Progress',
        description: engSpecElapsedLabel
          ? `${queuePrefix} (${engSpecElapsedLabel} elapsed).`
          : `${queuePrefix}.`,
        target: 'team-lenses',
        teamLens: 'engineering',
        tone: 'information',
        stageStep: 3,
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
        stageStep: 3,
      };
    } else if (specification.review.status !== 'approved') {
      nextAction = {
        label: 'Review & Approve Specification',
        description:
          'Review generated items, record decisions on recommendations, and approve the specification before publishing.',
        target: 'team-lenses',
        teamLens: 'engineering',
        tone: 'information',
        stageStep: 3,
      };
    } else if (effectivePubState === 'failed') {
      nextAction = {
        label: 'Inspect Publication Error',
        description:
          'The previous Confluence publish attempt failed. Open Publications to inspect the error and retry.',
        target: 'publications',
        tone: 'error',
        stageStep: 6,
      };
    } else if (effectivePubState === 'update_available') {
      nextAction = {
        label: 'Update Published Confluence Page',
        description:
          'A newer approved Engineering Specification revision is ready to sync to the published child page.',
        target: 'publications',
        tone: 'warning',
        stageStep: 6,
      };
    } else if (effectivePubState === 'not_published') {
      nextAction = {
        label: 'Publish to Confluence',
        description:
          'Your Engineering Specification is approved and ready to publish as a Confluence child page.',
        target: 'publications',
        tone: 'information',
        stageStep: 6,
      };
    } else {
      nextAction = {
        label: 'View Published Specification',
        description:
          'Requirements, intelligence, Engineering Specification, and Confluence publication are up to date.',
        target: 'publications',
        tone: 'information',
        stageStep: null,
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

    const jiraStageStatus: {
      label: string;
      appearance: 'default' | 'success' | 'inprogress' | 'moved' | 'removed' | 'new';
      icon?: AdsIconName;
    } = jiraHasSourceChanges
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
            : { label: 'Not connected', appearance: 'default' };

    const isLoadingExtractionRow = isLoadingSaved && !analysis;
    const isLoadingIntelligenceRow = isLoadingIntelligence && !intelligence;
    const isLoadingEngRow = isLoadingEngSpec && !specification;
    const isLoadingDesignRow = isLoadingDesignSpec && !designSpec;
    const isLoadingQaRow = isLoadingQaSpec && !qaSpec;
    const isLoadingPubRow = isLoadingPublication && !publication;
    const isLoadingJiraRow =
      isLoadingJira && !jiraAssociation && !jiraDeliveryPlan;

    const workflowStages: WorkflowStageItem[] = [
      {
        step: 1,
        phase: 'understand',
        title: 'Requirements Extraction',
        shortActionLabel: analysis ? 'Open' : 'Start',
        status: extractionBadge,
        nodeState: getNodeStateFromAppearance(
          extractionBadge.appearance,
          isLoadingExtractionRow,
        ),
        isLoading: isLoadingExtractionRow,
        isRecommended: nextAction.stageStep === 1,
        summary: analysis
          ? `${analysis.extraction.requirements.length} requirements extracted from PRD v${analysis.pageVersion}`
          : 'Extract structured requirements and acceptance criteria from the PRD',
        actionLabel: 'Open Requirements',
        onOpen: () => onNavigateSection('requirements'),
      },
      {
        step: 2,
        phase: 'understand',
        title: 'Requirements Intelligence',
        shortActionLabel: intelligence ? 'Open' : 'Run',
        status: intelligenceBadge,
        nodeState: getNodeStateFromAppearance(
          intelligenceBadge.appearance,
          isLoadingIntelligenceRow,
        ),
        isLoading: isLoadingIntelligenceRow,
        isRecommended: nextAction.stageStep === 2,
        summary: intelligence
          ? `${intelligence.analysisSummary.totalFindings} findings (${openFindingsCount} open · ${intelligence.analysisSummary.criticalFindings + intelligence.analysisSummary.highFindings} critical/high)`
          : 'Detect missing requirements, ambiguities, conflicts, and risks',
        actionLabel: 'Open Intelligence',
        onOpen: () => onNavigateSection('intelligence'),
      },
      {
        step: 3,
        phase: 'specify',
        title: 'Engineering Specification',
        shortActionLabel: specification ? 'Open' : 'Generate',
        status: specBadge,
        nodeState: getNodeStateFromAppearance(
          specBadge.appearance,
          isLoadingEngRow,
        ),
        isLoading: isLoadingEngRow,
        isRecommended: nextAction.stageStep === 3,
        summary: specification
          ? `PRD v${specification.pageVersion} · ${specification.itemEdits.length} edits · ${specification.clarifications.length} clarifications`
          : 'Generate and review a traceable Engineering Specification',
        actionLabel: 'Open Engineering Lens',
        onOpen: () =>
          onNavigateSection('team-lenses', { teamLens: 'engineering' }),
      },
      {
        step: 4,
        phase: 'specify',
        title: 'Design Specification',
        shortActionLabel: designSpec ? 'Open' : 'Generate',
        status: designBadge,
        nodeState: getNodeStateFromAppearance(
          designBadge.appearance,
          isLoadingDesignRow,
        ),
        isLoading: isLoadingDesignRow,
        isRecommended: nextAction.stageStep === 4,
        summary: designSpec
          ? `PRD v${designSpec.pageVersion} · ${designSpec.editedSpecification.userJourneys.length} journeys · ${designSpec.editedSpecification.screenRequirements.length} screens`
          : 'Generate and review user journeys, UI screens, states, and accessibility guidance',
        actionLabel: 'Open Design Lens',
        onOpen: () =>
          onNavigateSection('team-lenses', { teamLens: 'design' }),
      },
      {
        step: 5,
        phase: 'specify',
        title: 'QA Specification',
        shortActionLabel: qaSpec ? 'Open' : 'Generate',
        status: qaBadge,
        nodeState: getNodeStateFromAppearance(
          qaBadge.appearance,
          isLoadingQaRow,
        ),
        isLoading: isLoadingQaRow,
        isRecommended: nextAction.stageStep === 5,
        summary: qaSpec
          ? `PRD v${qaSpec.pageVersion} · ${qaSpec.editedSpecification.acceptanceCriteria.length} AC · ${qaSpec.editedSpecification.functionalTestScenarios.length} scenarios`
          : 'Generate and review acceptance criteria, test scenarios, edge cases, and coverage gaps',
        actionLabel: 'Open QA Lens',
        onOpen: () => onNavigateSection('team-lenses', { teamLens: 'qa' }),
      },
      {
        step: 6,
        phase: 'deliver',
        title: 'Confluence Publishing',
        shortActionLabel: publication?.publishedPageId ? 'Open' : 'Publish',
        status: pubBadge,
        nodeState: getNodeStateFromAppearance(
          pubBadge.appearance,
          isLoadingPubRow,
        ),
        isLoading: isLoadingPubRow,
        isRecommended: nextAction.stageStep === 6,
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
        phase: 'deliver',
        title: 'Jira Delivery',
        shortActionLabel: 'Open Jira',
        status: jiraStageStatus,
        nodeState: getNodeStateFromAppearance(
          jiraStageStatus.appearance,
          isLoadingJiraRow,
        ),
        isLoading: isLoadingJiraRow,
        isRecommended: nextAction.stageStep === 7,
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

    const totalStages = workflowStages.length;
    const completedStagesCount = workflowStages.filter(
      (stage) => stage.nodeState === 'completed',
    ).length;
    const completionPct = Math.round(
      (completedStagesCount / totalStages) * 100,
    );

    const approvedSpecsCount = [specState, designState, qaState].filter(
      (s) => s === 'approved',
    ).length;
    const staleSpecsCount = [isSpecStale, isDesignStale, isQaStale].filter(
      Boolean,
    ).length;
    const generatedSpecsCount = [specification, designSpec, qaSpec].filter(
      Boolean,
    ).length;

    const criticalHighCount = intelligence
      ? intelligence.analysisSummary.criticalFindings +
        intelligence.analysisSummary.highFindings
      : 0;

    const requirementsCaption = !analysis
      ? 'Not extracted yet'
      : isExtractionStale
        ? `Stale · PRD v${analysis.pageVersion}`
        : `PRD v${analysis.pageVersion} · Up to date`;

    const intelligenceCaption = !intelligence
      ? 'Not analyzed yet'
      : isIntelligenceStale
        ? 'Refresh needed'
        : openFindingsCount === 0
          ? 'No open findings'
          : `${openFindingsCount} open${criticalHighCount > 0 ? ` · ${criticalHighCount} crit/high` : ''}`;

    const specsCaption =
      generatedSpecsCount === 0
        ? 'None generated'
        : staleSpecsCount > 0
          ? `${staleSpecsCount} stale · ${generatedSpecsCount}/3 drafted`
          : `${generatedSpecsCount}/3 generated`;

    const deliveryValue =
      publishedLensesCount > 0 ? `${publishedLensesCount}/3 pub.` : pubBadge.label;
    const deliveryCaption = jiraHasSourceChanges
      ? 'Jira impact review needed'
      : jiraDeliveryPlan && jiraDeliveryPlan.validationSummary.createdCount > 0
        ? `Jira ${jiraDeliveryPlan.projectAssociation.projectKey} · ${jiraDeliveryPlan.validationSummary.createdCount} issues`
        : jiraAssociation
          ? `Jira connected · ${jiraAssociation.projectKey}`
          : 'Jira not connected';

    const readinessRows: Array<{
      key: string;
      label: string;
      statusLabel: string;
      state: TimelineNodeState;
      onOpen: () => void;
    }> = [
      {
        key: 'eng',
        label: 'Engineering',
        statusLabel: specBadge.label,
        state: getNodeStateFromAppearance(specBadge.appearance, isLoadingEngRow),
        onOpen: () =>
          onNavigateSection('team-lenses', { teamLens: 'engineering' }),
      },
      {
        key: 'design',
        label: 'Design',
        statusLabel: designBadge.label,
        state: getNodeStateFromAppearance(
          designBadge.appearance,
          isLoadingDesignRow,
        ),
        onOpen: () => onNavigateSection('team-lenses', { teamLens: 'design' }),
      },
      {
        key: 'qa',
        label: 'QA',
        statusLabel: qaBadge.label,
        state: getNodeStateFromAppearance(qaBadge.appearance, isLoadingQaRow),
        onOpen: () => onNavigateSection('team-lenses', { teamLens: 'qa' }),
      },
      {
        key: 'pub',
        label: 'Confluence',
        statusLabel: pubBadge.label,
        state: getNodeStateFromAppearance(pubBadge.appearance, isLoadingPubRow),
        onOpen: () => onNavigateSection('publications'),
      },
      {
        key: 'jira',
        label: 'Jira',
        statusLabel: jiraStageStatus.label,
        state: getNodeStateFromAppearance(
          jiraStageStatus.appearance,
          isLoadingJiraRow,
        ),
        onOpen: () => onNavigateSection('jira'),
      },
    ];

    return (
      <section
        className="ads-workspace-section ads-ov-page"
        aria-labelledby="workspace-overview-heading"
      >
        {/* Minimal Overview Header */}
        <div className="ads-ov-header">
          <div className="ads-ov-header__text">
            <h2 id="workspace-overview-heading" className="ads-section-heading">
              PRD Overview
            </h2>
            <p className="ads-section-subhead__desc">
              End-to-end readiness from requirements extraction through Jira delivery.
            </p>
          </div>
          <span
            className={`ads-ov-completion-pill ${completedStagesCount === totalStages ? 'ads-ov-completion-pill--done' : ''}`}
          >
            {completedStagesCount} of {totalStages} complete
          </span>
        </div>

        {/* 1. Recommended Next Action */}
        <div className="ads-ov-next-action">
          <AdsSectionMessage
            appearance={nextAction.tone}
            title={`Recommended next action: ${nextAction.label}`}
            role="region"
            actions={
              <AdsButton
                appearance="primary"
                iconAfter="arrow-right"
                onClick={() => {
                  const shouldAutoStartExtraction =
                    nextAction.stageStep === 1 &&
                    !isAnalysingExtraction &&
                    !page.body.isEmpty &&
                    Boolean(onStartExtraction);
                  const shouldAutoStartIntelligence =
                    nextAction.stageStep === 2 &&
                    !isAnalysingIntelligence &&
                    !page.body.isEmpty &&
                    Boolean(analysis) &&
                    !isExtractionStale &&
                    Boolean(onStartIntelligence);
                  const shouldAutoStartEngSpec =
                    nextAction.stageStep === 3 &&
                    !isGeneratingEngSpec &&
                    !page.body.isEmpty &&
                    Boolean(analysis) &&
                    !isExtractionStale &&
                    Boolean(intelligence) &&
                    !isIntelligenceStale &&
                    unresolvedHighSeverityCount === 0 &&
                    Boolean(onStartEngSpec);
                  onNavigateSection(nextAction.target, {
                    ...(nextAction.teamLens
                      ? { teamLens: nextAction.teamLens }
                      : {}),
                  });
                  if (shouldAutoStartExtraction && onStartExtraction) {
                    onStartExtraction({ forceReanalyse: Boolean(analysis) });
                  }
                  if (shouldAutoStartIntelligence && onStartIntelligence) {
                    onStartIntelligence({
                      forceReanalyse: Boolean(intelligence),
                    });
                  }
                  if (shouldAutoStartEngSpec && onStartEngSpec) {
                    onStartEngSpec({ forceRegenerate: Boolean(specification) });
                  }
                }}
              >
                {nextAction.label}
              </AdsButton>
            }
          >
            <p>{nextAction.description}</p>
          </AdsSectionMessage>
        </div>

        {/* 2. Interactive Key Metrics Strip */}
        <div
          className="ads-ov-stats"
          aria-label="Key PRD workspace metrics"
        >
          <button
            type="button"
            className="ads-ov-stat"
            onClick={() => onNavigateSection('requirements')}
          >
            <span className="ads-ov-stat__top">
              <span className="ads-ov-stat__label">Requirements</span>
              <AdsIcon
                name="list"
                size="small"
                className="ads-ov-stat__icon"
              />
            </span>
            <span className="ads-ov-stat__value">
              {analysis ? analysis.extraction.requirements.length : '—'}
            </span>
            <span
              className={`ads-ov-stat__caption ${isExtractionStale ? 'ads-ov-stat__caption--warn' : ''}`}
            >
              {requirementsCaption}
            </span>
          </button>

          <button
            type="button"
            className="ads-ov-stat"
            onClick={() => onNavigateSection('intelligence')}
          >
            <span className="ads-ov-stat__top">
              <span className="ads-ov-stat__label">Intelligence</span>
              <AdsIcon
                name="discovery"
                size="small"
                className="ads-ov-stat__icon"
              />
            </span>
            <span className="ads-ov-stat__value">
              {intelligence ? intelligence.analysisSummary.totalFindings : '—'}
            </span>
            <span
              className={`ads-ov-stat__caption ${isIntelligenceStale || criticalHighCount > 0 ? 'ads-ov-stat__caption--warn' : ''}`}
            >
              {intelligenceCaption}
            </span>
          </button>

          <button
            type="button"
            className="ads-ov-stat"
            onClick={() => onNavigateSection('team-lenses')}
          >
            <span className="ads-ov-stat__top">
              <span className="ads-ov-stat__label">Team Specs</span>
              <AdsIcon
                name="layers"
                size="small"
                className="ads-ov-stat__icon"
              />
            </span>
            <span className="ads-ov-stat__value">
              {approvedSpecsCount}
              <span className="ads-ov-stat__denom">/3</span>
            </span>
            <span
              className={`ads-ov-stat__caption ${staleSpecsCount > 0 ? 'ads-ov-stat__caption--warn' : ''}`}
            >
              {specsCaption}
            </span>
          </button>

          <button
            type="button"
            className="ads-ov-stat"
            onClick={() =>
              onNavigateSection(
                jiraHasSourceChanges ? 'jira' : 'publications',
              )
            }
          >
            <span className="ads-ov-stat__top">
              <span className="ads-ov-stat__label">Delivery</span>
              <AdsIcon
                name="publish"
                size="small"
                className="ads-ov-stat__icon"
              />
            </span>
            <span className="ads-ov-stat__value ads-ov-stat__value--text">
              {deliveryValue}
            </span>
            <span
              className={`ads-ov-stat__caption ${jiraHasSourceChanges ? 'ads-ov-stat__caption--warn' : ''}`}
            >
              {deliveryCaption}
            </span>
          </button>
        </div>

        {/* 3. Main 2-Column Overview Grid */}
        <div className="ads-ov-grid">
          {/* Primary Column: Phase-grouped Vertical Workflow Timeline */}
          <section
            className="ads-ov-timeline-panel"
            aria-labelledby="overview-workflow-heading"
          >
            <div className="ads-ov-panel-head">
              <div className="ads-ov-panel-head__title-group">
                <h3
                  id="overview-workflow-heading"
                  className="ads-section-title"
                >
                  Workflow progress
                </h3>
                <span className="ads-text-subtle">
                  Each stage tracks the active Confluence PRD version
                </span>
              </div>
              <div className="ads-ov-progress-summary">
                <span className="ads-ov-progress-summary__pct">
                  {completionPct}%
                </span>
                <progress
                  className={`ads-ov-progress-bar ${completedStagesCount === totalStages ? 'ads-ov-progress-bar--complete' : ''}`}
                  value={completedStagesCount}
                  max={totalStages}
                  aria-label="Workflow completion"
                  aria-valuetext={`${completedStagesCount} of ${totalStages} workflow stages complete`}
                />
              </div>
            </div>

            <div className="ads-ov-phases">
              {WORKFLOW_PHASES.map((phase) => {
                const phaseStages = workflowStages.filter(
                  (stage) => stage.phase === phase.key,
                );
                const phaseDone = phaseStages.filter(
                  (stage) => stage.nodeState === 'completed',
                ).length;

                return (
                  <div key={phase.key} className="ads-ov-phase">
                    <div className="ads-ov-phase__head">
                      <span className="ads-ov-phase__label">{phase.label}</span>
                      <span className="ads-ov-phase__meta">
                        {phaseDone}/{phaseStages.length} done
                      </span>
                    </div>

                    <ol className="ads-ov-timeline">
                      {phaseStages.map((stage, idx) => {
                        const isLastInPhase = idx === phaseStages.length - 1;
                        const nextStage = phaseStages[idx + 1];
                        const connectorDone =
                          stage.nodeState === 'completed' &&
                          nextStage?.nodeState === 'completed';

                        return (
                          <li
                            key={stage.step}
                            className={`ads-ov-step ads-ov-step--${stage.nodeState} ${stage.isRecommended ? 'ads-ov-step--recommended' : ''}`}
                          >
                            <div
                              className="ads-ov-step__rail"
                              aria-hidden="true"
                            >
                              <span
                                className={`ads-ov-node ads-ov-node--${stage.nodeState} ${stage.isRecommended && stage.nodeState === 'pending' ? 'ads-ov-node--next' : ''}`}
                              >
                                <TimelineNodeGlyph
                                  state={stage.nodeState}
                                  step={stage.step}
                                />
                              </span>
                              {!isLastInPhase && (
                                <span
                                  className={`ads-ov-step__line ${connectorDone ? 'ads-ov-step__line--done' : ''}`}
                                />
                              )}
                            </div>

                            <div className="ads-ov-step__card">
                              <div className="ads-ov-step__content">
                                <div className="ads-ov-step__title-line">
                                  <span className="ads-ov-step__title">
                                    {stage.title}
                                  </span>
                                  <AdsLozenge
                                    appearance={
                                      stage.isLoading
                                        ? 'inprogress'
                                        : stage.status.appearance
                                    }
                                    icon={
                                      stage.isLoading
                                        ? 'clock'
                                        : stage.status.icon
                                    }
                                  >
                                    {stage.isLoading
                                      ? 'Checking...'
                                      : stage.status.label}
                                  </AdsLozenge>
                                  {stage.isRecommended && (
                                    <span className="ads-ov-next-tag">
                                      Up next
                                    </span>
                                  )}
                                </div>
                                <p className="ads-ov-step__summary">
                                  {stage.summary}
                                </p>
                              </div>

                              <div className="ads-ov-step__action">
                                <AdsButton
                                  appearance={
                                    stage.isRecommended ? 'default' : 'subtle'
                                  }
                                  spacing="compact"
                                  iconAfter="chevron-right"
                                  onClick={stage.onOpen}
                                  aria-label={stage.actionLabel}
                                >
                                  {stage.shortActionLabel}
                                </AdsButton>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Secondary Sticky Rail: Readiness Snapshot + Recent Activity */}
          <aside className="ads-ov-rail" aria-label="Workspace summary">
            <section
              className="ads-ov-card"
              aria-labelledby="overview-readiness-heading"
            >
              <div className="ads-ov-card__head">
                <h3
                  id="overview-readiness-heading"
                  className="ads-ov-card__title"
                >
                  Readiness snapshot
                </h3>
              </div>
              <ul className="ads-ov-readiness">
                {readinessRows.map((row) => (
                  <li key={row.key}>
                    <button
                      type="button"
                      className="ads-ov-readiness__row"
                      onClick={row.onOpen}
                    >
                      <span className="ads-ov-readiness__left">
                        <span
                          className={`ads-ov-dot ${getReadinessDotClass(row.state)}`}
                          aria-hidden="true"
                        />
                        <span className="ads-ov-readiness__label">
                          {row.label}
                        </span>
                      </span>
                      <span className="ads-ov-readiness__status">
                        {row.statusLabel}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            {/* Recent Activity (only shown when real persisted milestones exist) */}
            {recentActivity.length > 0 && (
              <section
                className="ads-ov-card"
                aria-labelledby="overview-activity-heading"
              >
                <div className="ads-ov-card__head">
                  <h3
                    id="overview-activity-heading"
                    className="ads-ov-card__title"
                  >
                    Recent activity
                  </h3>
                </div>

                <ul className="ads-ov-activity">
                  {recentActivity.map((entry, idx) => {
                    const isLast = idx === recentActivity.length - 1;
                    return (
                      <li key={entry.id} className="ads-ov-activity__item">
                        <div
                          className="ads-ov-activity__rail"
                          aria-hidden="true"
                        >
                          <span className="ads-ov-activity__icon">
                            <AdsIcon name={entry.icon} size="small" />
                          </span>
                          {!isLast && (
                            <span className="ads-ov-activity__line" />
                          )}
                        </div>
                        <div className="ads-ov-activity__body">
                          <span className="ads-ov-activity__label">
                            {entry.label}
                          </span>
                          <span className="ads-ov-activity__detail">
                            {entry.detail}
                          </span>
                          <time
                            className="ads-ov-activity__time"
                            dateTime={entry.timestamp}
                          >
                            {formatTimestamp(entry.timestamp)}
                          </time>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </aside>
        </div>
      </section>
    );
  };
