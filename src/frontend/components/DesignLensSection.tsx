import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { CurrentPageStatus } from '../hooks/useCurrentPage';
import type { GenerateSpecTriggerOptions } from '../hooks/useEngineeringSpecification';
import { useLazyOriginalSpec } from '../hooks/useLazyOriginalSpec';
import type { ExtractionUiJobStatus } from '../hooks/useRequirementsExtraction';
import type {
  ClarificationApprovalStatus,
  ConfluencePageData,
  ConfluencePublicationError,
  ConfluencePublicationRecord,
  ConfluencePublicationStatus,
  DecideDesignRecommendationRequest,
  DesignDependencyItem,
  DesignOpenQuestionItem,
  DesignScreenRequirementItem,
  DesignSpecHistoryEntry,
  DesignSpecSectionKey,
  DesignUiStateItem,
  DesignUserJourneyItem,
  DesignUxAccessibilityItem,
  EditDesignSpecItemRequest,
  EngineeringClarification,
  EngineeringSpecError,
  EngineeringSpecErrorCode,
  LensEvidenceClassification,
  PublishingEligibilityResult,
  ResolveDesignOpenQuestionRequest,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
  TeamLensId,
  UpdateEngineeringSpecReviewRequest,
  UpsertEngineeringClarificationRequest,
} from '../types';
import {
  canRetrySpecGenerationError,
  formatTimestamp,
  formatTokenUsage,
  getClarificationStatusPresentation,
  getClassificationPresentation,
  getCoverageStatusPresentation,
  getReviewStatusPresentation,
  getSeverityPresentation,
  getSpecGenerationErrorGuidance,
} from '../utils/statusPresentation';
import {
  AdsAiProcessingPanel,
  AdsButton,
  AdsConfirmDialog,
  AdsDisclosure,
  AdsEmptyState,
  AdsHelpHint,
  AdsLozenge,
  AdsMetadataStrip,
  AdsSectionMessage,
  AdsSectionSkeleton,
  type AdsAiProcessingStage,
  type AdsLozengeAppearance,
} from './ads';

export const DESIGN_PROCESSING_STAGES: ReadonlyArray<AdsAiProcessingStage> = [
  {
    id: 'design-context',
    label: 'Reviewing requirements, intelligence, and Engineering context...',
  },
  {
    id: 'design-personas',
    label: 'Identifying user personas and UX objectives...',
  },
  {
    id: 'design-journeys',
    label: 'Mapping end-to-end user journeys and friction points...',
  },
  {
    id: 'design-screens',
    label: 'Defining screen and UI component requirements...',
  },
  {
    id: 'design-states',
    label: 'Evaluating UI states and interaction feedback...',
  },
  {
    id: 'design-a11y',
    label: 'Checking accessibility and responsive design guidance...',
  },
  {
    id: 'design-deps',
    label: 'Surfacing cross-team dependencies and design questions...',
  },
  {
    id: 'design-traceability',
    label: 'Cross-checking requirement and finding traceability...',
  },
  {
    id: 'design-prepare',
    label: 'Preparing your Design Specification...',
  },
];
import { EngineeringPublishingPanel } from './EngineeringPublishingPanel';
import { LensCrossReferencesPanel } from './LensCrossReferencesPanel';
import { TeamLensItemCard } from './TeamLensItemCard';
import {
  LensClassificationLegend,
  LensReadinessStrip,
  LensSectionRail,
  type LensSectionRailItem,
} from './TeamLensWorkspaceChrome';

export interface DesignLensSectionProps {
  pageStatus: CurrentPageStatus;
  page: ConfluencePageData | null;
  extractionAnalysis: StoredPrdAnalysis | null;
  intelligenceAnalysis: StoredRequirementsIntelligence | null;
  engineeringSpec: StoredEngineeringSpecification | null;
  qaSpec: StoredQaSpecification | null;
  specification: StoredDesignSpecification | null;
  history: DesignSpecHistoryEntry[];
  currentExtractionId: string | null;
  currentIntelligenceAnalysisId: string | null;
  isLoadingSaved: boolean;
  isGenerating: boolean;
  isRetrying?: boolean;
  isPollDegraded?: boolean;
  jobStatus?: ExtractionUiJobStatus;
  jobStartedAt?: string | null;
  isSavingMutation: boolean;
  isRefreshingPage: boolean;
  viewingHistoricalVersion: boolean;
  reusedCached: boolean;
  error: EngineeringSpecError | null;
  onGenerate: (options?: GenerateSpecTriggerOptions) => void;
  onRefreshSource: () => void;
  onEditItem: (request: EditDesignSpecItemRequest) => Promise<boolean>;
  onDecideRecommendation: (
    request: DecideDesignRecommendationRequest,
  ) => Promise<boolean>;
  onResolveOpenQuestion: (
    request: ResolveDesignOpenQuestionRequest,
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
  onSwitchLens?: (lens: TeamLensId) => void;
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
  onOpenHelpCentre?: () => void;
  hideTitleHeader?: boolean;
  onNotify?: (params: {
    appearance: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
  }) => void;
}

type DesignViewerTab =
  | 'all'
  | 'overview'
  | 'journeys'
  | 'screens'
  | 'states'
  | 'ux_a11y'
  | 'dependencies_questions'
  | 'traceability';

const DESIGN_TAB_DEFS: ReadonlyArray<{ id: DesignViewerTab; label: string }> = [
  { id: 'all', label: 'All Sections' },
  { id: 'overview', label: 'Overview' },
  { id: 'journeys', label: 'User Journeys' },
  { id: 'screens', label: 'Screens & UI' },
  { id: 'states', label: 'UI States' },
  { id: 'ux_a11y', label: 'UX & A11y' },
  { id: 'dependencies_questions', label: 'Deps & Questions' },
  { id: 'traceability', label: 'Traceability' },
];

const DESIGN_ERROR_TITLES: Partial<Record<EngineeringSpecErrorCode, string>> = {
  EXTRACTION_REQUIRED: 'Phase 3 Extraction Required',
  STALE_EXTRACTION: 'Phase 3 Extraction Is Outdated',
  INTELLIGENCE_REQUIRED: 'Phase 4 Requirements Intelligence Required',
  STALE_INTELLIGENCE: 'Phase 4 Intelligence Is Outdated',
  AI_TIMEOUT: 'Design Specification Generation Timed Out',
  SCHEMA_VALIDATION_FAILED: 'Design Specification Schema Error',
};

const ALL_BLOCK_IDS = [
  'overview',
  'userJourneys',
  'screenRequirements',
  'uiStatesAndInteractions',
  'uxAndAccessibilityConsiderations',
  'designDependencies',
  'openDesignQuestions',
  'clarifications',
  'traceability',
] as const;

type BlockId = (typeof ALL_BLOCK_IDS)[number];

const SECTION_META: Record<
  DesignSpecSectionKey,
  { title: string; tab: DesignViewerTab; emptyMessage: string }
> = {
  userJourneys: {
    title: 'User Journeys & Flows',
    tab: 'journeys',
    emptyMessage: 'No user journeys identified for this PRD.',
  },
  screenRequirements: {
    title: 'Screen & UI Requirements',
    tab: 'screens',
    emptyMessage: 'No screens or UI components specified.',
  },
  uiStatesAndInteractions: {
    title: 'UI States & Interactions',
    tab: 'states',
    emptyMessage: 'No specific UI states derived from these requirements.',
  },
  uxAndAccessibilityConsiderations: {
    title: 'UX & Accessibility Considerations',
    tab: 'ux_a11y',
    emptyMessage: 'No UX or accessibility recommendations noted.',
  },
  designDependencies: {
    title: 'Design Dependencies',
    tab: 'dependencies_questions',
    emptyMessage: 'No cross-team or technical design dependencies identified.',
  },
  openDesignQuestions: {
    title: 'Open Design Questions',
    tab: 'dependencies_questions',
    emptyMessage: 'No open design questions remaining.',
  },
};

function isDesignRecEligible(
  sectionKey: DesignSpecSectionKey,
  item: { evidenceClassification: LensEvidenceClassification; requiredUiElements?: Array<{ sourceStatus: string }> },
): boolean {
  if (item.evidenceClassification === 'recommended_approach') return true;
  if (
    sectionKey === 'uxAndAccessibilityConsiderations' &&
    item.evidenceClassification !== 'confirmed_requirement'
  ) {
    return true;
  }
  if (
    sectionKey === 'screenRequirements' &&
    item.requiredUiElements?.some((e) => e.sourceStatus === 'suggested_ui')
  ) {
    return true;
  }
  return false;
}

export const DesignLensSection: React.FC<DesignLensSectionProps> = ({
  pageStatus,
  page,
  extractionAnalysis,
  intelligenceAnalysis,
  engineeringSpec,
  qaSpec,
  specification,
  history,
  currentExtractionId,
  currentIntelligenceAnalysisId,
  isLoadingSaved,
  isGenerating,
  isRetrying = false,
  isPollDegraded = false,
  jobStatus = 'idle',
  jobStartedAt = null,
  isSavingMutation,
  isRefreshingPage,
  viewingHistoricalVersion,
  reusedCached,
  error,
  onGenerate,
  onRefreshSource,
  onEditItem,
  onDecideRecommendation,
  onResolveOpenQuestion,
  onUpsertClarification,
  onUpdateReviewStatus,
  onViewVersion,
  onNavigateToRequirement,
  onNavigateToFinding,
  onSwitchLens,
  onDismissError,
  publication,
  publicationStatus,
  publicationEligibility,
  isLoadingPublication,
  isPublishing,
  publicationSuccessAction,
  publicationRecoveredFromConfluence,
  publicationError,
  onPublishNew,
  onUpdatePublished,
  onRefreshPublicationStatus,
  onDismissPublicationError,
  onOpenPublishedPage,
  onUnsavedDraftChange,
  onOpenHelpCentre,
  hideTitleHeader = false,
  onNotify,
}) => {
  const [viewerTab, setViewerTab] = useState<DesignViewerTab>('all');
  const [classificationFilter, setClassificationFilter] = useState<
    'all' | LensEvidenceClassification
  >('all');
  const [showRawJson, setShowRawJson] = useState(false);
  const [rawJsonMode, setRawJsonMode] = useState<'edited' | 'original'>(
    'edited',
  );
  const { originalSpecification, isLoadingOriginal, originalError } =
    useLazyOriginalSpec({
      lens: 'design',
      pageId: page?.id,
      specificationId: specification?.specificationId,
      inlineOriginal: specification?.originalSpecification,
      isRequested: showRawJson && rawJsonMode === 'original',
    });
  const [expandedMap, setExpandedMap] = useState<Record<BlockId, boolean>>(
    () =>
      Object.fromEntries(ALL_BLOCK_IDS.map((id) => [id, true])) as Record<
        BlockId,
        boolean
      >,
  );
  const [isApproveDialogOpen, setIsApproveDialogOpen] = useState(false);
  const [reviewNotesDraft, setReviewNotesDraft] = useState('');

  const [showClarificationForm, setShowClarificationForm] = useState(false);
  const [editingClarificationId, setEditingClarificationId] = useState<
    string | undefined
  >(undefined);
  const [clrTitle, setClrTitle] = useState('');
  const [clrQuestion, setClrQuestion] = useState('');
  const [clrAnswer, setClrAnswer] = useState('');
  const [clrApproval, setClrApproval] =
    useState<ClarificationApprovalStatus>('pending_approval');
  const [editingItemIds, setEditingItemIds] = useState<string[]>([]);

  const reviewNotesInputId = useId();
  const clrTitleId = useId();
  const clrQuestionId = useId();
  const clrAnswerId = useId();
  const clrApprovalId = useId();

  const handleItemEditingChange = useCallback(
    (itemId: string, isEditing: boolean) => {
      setEditingItemIds((prev) => {
        const exists = prev.includes(itemId);
        if (isEditing && !exists) return [...prev, itemId];
        if (!isEditing && exists) return prev.filter((id) => id !== itemId);
        return prev;
      });
    },
    [],
  );

  const hasUnsavedDrafts = showClarificationForm || editingItemIds.length > 0;
  useEffect(() => {
    onUnsavedDraftChange?.(hasUnsavedDrafts);
  }, [hasUnsavedDrafts, onUnsavedDraftChange]);
  useEffect(() => () => onUnsavedDraftChange?.(false), [onUnsavedDraftChange]);

  const hasExtraction = Boolean(extractionAnalysis);
  const isExtractionStale = Boolean(
    page && extractionAnalysis && page.version.number !== extractionAnalysis.pageVersion,
  );
  const hasIntelligence = Boolean(intelligenceAnalysis);
  const isIntelligenceStale = Boolean(
    intelligenceAnalysis &&
      ((page && intelligenceAnalysis.source.pageVersion !== page.version.number) ||
        (currentExtractionId &&
          intelligenceAnalysis.source.extractionId !== currentExtractionId)),
  );
  const isSpecStale = Boolean(
    specification &&
      !viewingHistoricalVersion &&
      ((page && specification.pageVersion !== page.version.number) ||
        (currentExtractionId &&
          specification.extractionId !== currentExtractionId) ||
        (currentIntelligenceAnalysisId &&
          specification.intelligenceAnalysisId !==
            currentIntelligenceAnalysisId)),
  );

  const preconditionsMet =
    pageStatus === 'success' &&
    Boolean(page && !page.body.isEmpty) &&
    hasExtraction &&
    !isExtractionStale &&
    hasIntelligence &&
    !isIntelligenceStale;

  const canGenerate = !isGenerating && !isRefreshingPage && preconditionsMet;
  const activeDoc = specification?.editedSpecification ?? null;

  const editsByKey = useMemo(() => {
    const map = new Map<string, StoredDesignSpecification['itemEdits'][number]>();
    if (!specification) return map;
    for (const e of specification.itemEdits) {
      map.set(`${e.sectionKey}::${e.itemId}`, e);
    }
    return map;
  }, [specification]);

  const decisionsByKey = useMemo(() => {
    const map = new Map<
      string,
      StoredDesignSpecification['recommendationDecisions'][number]
    >();
    if (!specification) return map;
    for (const d of specification.recommendationDecisions) {
      map.set(`${d.sectionKey}::${d.itemId}`, d);
    }
    return map;
  }, [specification]);

  const setAllExpanded = (expanded: boolean) => {
    setExpandedMap(
      Object.fromEntries(ALL_BLOCK_IDS.map((id) => [id, expanded])) as Record<
        BlockId,
        boolean
      >,
    );
  };

  const toggleBlock = (id: BlockId, nextOpen: boolean) => {
    setExpandedMap((prev) => ({ ...prev, [id]: nextOpen }));
  };

  let statusLabel = 'Not started';
  let statusAppearance: AdsLozengeAppearance = 'default';
  if (isGenerating) {
    statusLabel = 'In progress';
    statusAppearance = 'inprogress';
  } else if (isLoadingSaved) {
    statusLabel = 'Loading';
    statusAppearance = 'inprogress';
  } else if (!hasExtraction) {
    statusLabel = 'Extraction required';
  } else if (isExtractionStale) {
    statusLabel = 'Extraction stale';
    statusAppearance = 'moved';
  } else if (!hasIntelligence) {
    statusLabel = 'Intelligence required';
  } else if (isIntelligenceStale) {
    statusLabel = 'Intelligence stale';
    statusAppearance = 'moved';
  } else if (specification && isSpecStale) {
    statusLabel = `Stale · v${specification.pageVersion}`;
    statusAppearance = 'moved';
  } else if (specification) {
    const reviewMeta = getReviewStatusPresentation(specification.review.status);
    statusLabel = `${reviewMeta.label} · v${specification.pageVersion}`;
    statusAppearance = reviewMeta.appearance;
  }

  const handleOpenClarificationForm = (existing?: EngineeringClarification) => {
    if (existing) {
      setEditingClarificationId(existing.id);
      setClrTitle(existing.title);
      setClrQuestion(existing.question);
      setClrAnswer(existing.answer);
      setClrApproval(existing.approvalStatus);
    } else {
      setEditingClarificationId(undefined);
      setClrTitle('');
      setClrQuestion('');
      setClrAnswer('');
      setClrApproval('pending_approval');
    }
    setShowClarificationForm(true);
  };

  const handleSubmitClarification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!specification) return;
    const ok = await onUpsertClarification({
      specificationId: specification.specificationId,
      ...(editingClarificationId
        ? { clarificationId: editingClarificationId }
        : {}),
      title: clrTitle,
      question: clrQuestion,
      answer: clrAnswer,
      approvalStatus: clrApproval,
      relatedRequirementIds: [],
      relatedFindingIds: [],
    });
    if (ok) {
      setShowClarificationForm(false);
      onNotify?.({
        appearance: 'success',
        title: editingClarificationId
          ? 'Design clarification updated'
          : 'Design clarification added',
      });
    }
  };

  const tokenSummary = formatTokenUsage(specification?.usage);

  const renderSectionDetails = (
    sectionKey: DesignSpecSectionKey,
    item:
      | DesignUserJourneyItem
      | DesignScreenRequirementItem
      | DesignUiStateItem
      | DesignUxAccessibilityItem
      | DesignDependencyItem
      | DesignOpenQuestionItem,
  ): React.ReactNode => {
    switch (sectionKey) {
      case 'userJourneys': {
        const j = item as DesignUserJourneyItem;
        return (
          <div className="ads-stack-sm">
            <div className="ads-detail-columns">
              <div className="ads-detail-block">
                <div className="ads-detail-block__label">Persona &amp; Goal</div>
                <p className="ads-detail-block__text">
                  <strong>{j.personaOrRole}:</strong> {j.userGoal}
                </p>
              </div>
              <div className="ads-detail-block">
                <div className="ads-detail-block__label">
                  Entry Point &amp; Outcome
                </div>
                <p className="ads-detail-block__text">
                  Entry: {j.entryPoint} → Outcome: {j.expectedOutcome}
                </p>
              </div>
            </div>
            {j.steps.length > 0 && (
              <div className="ads-detail-block">
                <div className="ads-detail-block__label">
                  Interaction Flow ({j.steps.length} step
                  {j.steps.length === 1 ? '' : 's'})
                </div>
                <ol className="ads-ordered-steps">
                  {j.steps.map((s) => (
                    <li key={s.stepNumber}>
                      <strong>{s.actor}:</strong> {s.action} →{' '}
                      <em>{s.systemResponse}</em>
                      {s.uiFeedback ? ` (UI: ${s.uiFeedback})` : ''}
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {j.potentialFrictionPoints.length > 0 && (
              <div className="ads-detail-block ads-detail-block--highlight">
                <div className="ads-detail-block__label">
                  Potential Friction Points
                </div>
                <ul className="ads-bullet-list">
                  {j.potentialFrictionPoints.map((fp, i) => (
                    <li key={i}>{fp}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        );
      }

      case 'screenRequirements': {
        const s = item as DesignScreenRequirementItem;
        return (
          <div className="ads-detail-columns">
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Screen &amp; Purpose</div>
              <p className="ads-detail-block__text">
                <strong>{s.screenName}</strong> — {s.purpose}
              </p>
              {s.primaryUserActions.length > 0 && (
                <p className="ads-text-subtle">
                  Actions: {s.primaryUserActions.join(', ')}
                </p>
              )}
            </div>
            {s.requiredUiElements.length > 0 && (
              <div className="ads-detail-block">
                <div className="ads-detail-block__label">UI Elements</div>
                <ul className="ads-bullet-list">
                  {s.requiredUiElements.map((el, i) => (
                    <li key={i}>
                      {el.element}{' '}
                      <AdsLozenge
                        appearance={
                          el.sourceStatus === 'explicit_in_prd'
                            ? 'success'
                            : 'new'
                        }
                      >
                        {el.sourceStatus === 'explicit_in_prd'
                          ? 'Explicit in PRD'
                          : 'Suggested UI'}
                      </AdsLozenge>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {s.importantInteractions.length > 0 && (
              <div className="ads-detail-block">
                <div className="ads-detail-block__label">
                  Important Interactions
                </div>
                <p className="ads-detail-block__text">
                  {s.importantInteractions.join('; ')}
                </p>
              </div>
            )}
            {s.dependenciesOnOtherScreens.length > 0 && (
              <div className="ads-detail-block">
                <div className="ads-detail-block__label">
                  Screen Dependencies
                </div>
                <p className="ads-detail-block__text">
                  {s.dependenciesOnOtherScreens.join(', ')}
                </p>
              </div>
            )}
          </div>
        );
      }

      case 'uiStatesAndInteractions': {
        const st = item as DesignUiStateItem;
        return (
          <div className="ads-detail-columns">
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                State Type &amp; Surface
              </div>
              <p className="ads-detail-block__text">
                <AdsLozenge appearance="inprogress">
                  {st.stateType.replace(/_/g, ' ')}
                </AdsLozenge>{' '}
                on <strong>{st.screenOrFeature}</strong>
              </p>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Trigger Condition</div>
              <p className="ads-detail-block__text">{st.triggerCondition}</p>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Expected UI Behaviour &amp; Feedback
              </div>
              <p className="ads-detail-block__text">
                {st.expectedUiBehaviour} — <em>{st.userFeedback}</em>
              </p>
            </div>
          </div>
        );
      }

      case 'uxAndAccessibilityConsiderations': {
        const ux = item as DesignUxAccessibilityItem;
        return (
          <div className="ads-detail-columns">
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Category</div>
              <p className="ads-detail-block__text">
                {ux.category.replace(/_/g, ' ')}
              </p>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Guidance</div>
              <p className="ads-detail-block__text">{ux.guidance}</p>
            </div>
          </div>
        );
      }

      case 'designDependencies': {
        const dep = item as DesignDependencyItem;
        return (
          <div className="ads-detail-columns">
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Category &amp; Target</div>
              <p className="ads-detail-block__text">
                {dep.dependencyCategory.replace(/_/g, ' ')} →{' '}
                <strong>{dep.target}</strong>
              </p>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Impact If Delayed</div>
              <p className="ads-detail-block__text">{dep.impactIfDelayed}</p>
            </div>
          </div>
        );
      }

      case 'openDesignQuestions': {
        const q = item as DesignOpenQuestionItem;
        const sev = getSeverityPresentation(q.priority);
        return (
          <div className="ads-detail-columns">
            <div className="ads-detail-block ads-detail-block--highlight">
              <div className="ads-detail-block__label">Question</div>
              <p className="ads-detail-block__text">{q.question}</p>
              <div className="ads-inline-meta">
                <AdsLozenge appearance={sev.appearance} icon={sev.icon}>
                  {sev.label}
                </AdsLozenge>
                {q.suggestedOwner && (
                  <span className="ads-text-subtle">
                    Suggested owner: {q.suggestedOwner}
                  </span>
                )}
              </div>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Why It Matters &amp; Impact
              </div>
              <p className="ads-detail-block__text">
                {q.reasonItMatters} Impact: {q.potentialImpactIfUnresolved}
              </p>
            </div>
          </div>
        );
      }
    }
  };

  const designMetrics = useMemo(() => {
    const counts: Record<LensEvidenceClassification, number> = {
      confirmed_requirement: 0,
      derived_requirement: 0,
      recommended_approach: 0,
      assumption: 0,
      unresolved_question: 0,
    };
    const perTab: Partial<Record<DesignViewerTab, number>> = {};
    let total = 0;
    let totalQ = 0;
    let resolvedQ = 0;

    if (activeDoc) {
      const keys = Object.keys(SECTION_META) as DesignSpecSectionKey[];
      for (const k of keys) {
        const list = activeDoc[k] as Array<{
          evidenceClassification: LensEvidenceClassification;
          resolved?: boolean;
        }>;
        const tabKey = SECTION_META[k].tab;
        perTab[tabKey] = (perTab[tabKey] ?? 0) + list.length;
        total += list.length;
        for (const item of list) {
          counts[item.evidenceClassification] =
            (counts[item.evidenceClassification] ?? 0) + 1;
          if (k === 'openDesignQuestions') {
            totalQ += 1;
            if (item.resolved) resolvedQ += 1;
          }
        }
      }
    }

    const railItems: LensSectionRailItem<DesignViewerTab>[] = DESIGN_TAB_DEFS.map(
      (def) => ({
        id: def.id,
        label: def.label,
        count:
          def.id === 'all'
            ? total
            : def.id === 'overview' || def.id === 'traceability'
              ? undefined
              : perTab[def.id] ?? 0,
      }),
    );

    return { counts, total, railItems, totalQ, resolvedQ };
  }, [activeDoc]);

  return (
    <div
      className="ads-eng-lens"
      aria-busy={isGenerating || isLoadingSaved || isSavingMutation}
    >
      <div className="ads-eng-lens__header">
        <div className="ads-eng-lens__title-row">
          {!hideTitleHeader && <h3 className="ads-section-title">Design Lens</h3>}
          <AdsLozenge appearance={statusAppearance}>{statusLabel}</AdsLozenge>
          {specification?.isMock && (
            <AdsLozenge appearance="moved">Mock AI Output</AdsLozenge>
          )}
          {viewingHistoricalVersion && (
            <AdsLozenge appearance="inprogress">Historical Snapshot</AdsLozenge>
          )}
          <AdsHelpHint
            topic="classifications"
            label="Classifications"
            onOpenHelpCentre={onOpenHelpCentre}
          />
        </div>

        <div className="ads-button-row">
          {specification && (
            <AdsButton
              appearance="subtle"
              spacing="compact"
              iconBefore="code"
              onClick={() => setShowRawJson((prev) => !prev)}
              disabled={isGenerating}
            >
              {showRawJson ? 'Hide JSON' : 'Raw JSON'}
            </AdsButton>
          )}

          <AdsButton
            appearance="default"
            spacing="compact"
            iconBefore="refresh"
            onClick={onRefreshSource}
            isLoading={isRefreshingPage}
            disabled={
              isGenerating || isRefreshingPage || pageStatus === 'loading'
            }
          >
            {isRefreshingPage ? 'Refreshing...' : 'Refresh Source PRD'}
          </AdsButton>

          {specification ? (
            <AdsButton
              appearance="primary"
              spacing="compact"
              iconBefore="sparkle"
              isLoading={isGenerating}
              onClick={() => onGenerate({ forceRegenerate: true })}
              disabled={!canGenerate}
            >
              {isGenerating ? 'Generating...' : 'Regenerate'}
            </AdsButton>
          ) : (
            <AdsButton
              appearance="primary"
              spacing="compact"
              iconBefore="sparkle"
              isLoading={isGenerating}
              onClick={() => onGenerate({ forceRegenerate: false })}
              disabled={!canGenerate}
            >
              {isGenerating
                ? 'Generating...'
                : 'Generate Design Specification'}
            </AdsButton>
          )}
        </div>
      </div>

      {/* Quiet Single-line Upstream Readiness Strip */}
      <LensReadinessStrip
        items={[
          {
            key: 'prd',
            label: 'PRD',
            detail: page ? `v${page.version.number}` : 'Unavailable',
            state: page ? 'ready' : 'missing',
          },
          {
            key: 'extraction',
            label: 'Extraction',
            detail: !hasExtraction
              ? 'Missing'
              : isExtractionStale
                ? `Outdated (v${extractionAnalysis?.pageVersion})`
                : `${extractionAnalysis?.extraction.requirements.length ?? 0} reqs`,
            state: !hasExtraction
              ? 'missing'
              : isExtractionStale
                ? 'warning'
                : 'ready',
          },
          {
            key: 'intelligence',
            label: 'Intelligence',
            detail: !hasIntelligence
              ? 'Missing'
              : isIntelligenceStale
                ? 'Outdated'
                : `${intelligenceAnalysis?.analysisSummary.totalFindings ?? 0} findings`,
            state: !hasIntelligence
              ? 'missing'
              : isIntelligenceStale
                ? 'warning'
                : 'ready',
          },
          {
            key: 'eng',
            label: 'Engineering',
            detail: engineeringSpec ? 'Linked' : 'Optional',
            state: engineeringSpec ? 'ready' : 'optional',
          },
        ]}
      />

      {(!hasExtraction ||
        isExtractionStale ||
        !hasIntelligence ||
        isIntelligenceStale) && (
        <div className="ads-tl-alerts">

        {!hasExtraction && (
          <AdsSectionMessage
            appearance="warning"
            title="Complete Requirements Extraction First"
          >
            Run <strong>Analyse PRD</strong> in Requirements Extraction before
            generating a Design Specification.
          </AdsSectionMessage>
        )}

        {hasExtraction && isExtractionStale && page && extractionAnalysis && (
          <AdsSectionMessage
            appearance="warning"
            title="Phase 3 Extraction Is Outdated"
          >
            Your extraction is from page{' '}
            <strong>v{extractionAnalysis.pageVersion}</strong>, while the live
            Confluence PRD is <strong>v{page.version.number}</strong>. Refresh
            Requirements Extraction and Requirements Intelligence first.
          </AdsSectionMessage>
        )}

        {hasExtraction && !isExtractionStale && !hasIntelligence && (
          <AdsSectionMessage
            appearance="warning"
            title="Complete Requirements Intelligence First"
          >
            Run <strong>Analyse Requirements</strong> in Requirements
            Intelligence so gaps and ambiguities inform the Design Specification.
          </AdsSectionMessage>
        )}

        {hasExtraction &&
          !isExtractionStale &&
          hasIntelligence &&
          isIntelligenceStale && (
            <AdsSectionMessage
              appearance="warning"
              title="Requirements Intelligence Is Outdated"
            >
              Re-run Requirements Intelligence before generating the Design
              Specification.
            </AdsSectionMessage>
          )}
        </div>
      )}

      {isGenerating && (
        <AdsAiProcessingPanel
          title={
            isRetrying
              ? 'Retrying Design Specification generation'
              : specification
                ? 'Refreshing Design Specification'
                : 'Generating Design Specification'
          }
          subtitle="Deriving user journeys, screen requirements, UI states, accessibility guidance, and design questions grounded in verified PRD evidence."
          backendStatus={jobStatus === 'idle' ? 'running' : jobStatus}
          stages={DESIGN_PROCESSING_STAGES}
          startedAt={jobStartedAt}
          isRetrying={isRetrying}
          isPollDegraded={isPollDegraded}
          preservedNote={
            specification
              ? `Your previously saved Design Specification (v${specification.pageVersion}) and edits remain preserved below until this run completes.`
              : undefined
          }
          contextMeta={
            (page || extractionAnalysis) && (
              <>
                <span>
                  <strong>Target PRD:</strong>{' '}
                  {page?.title ?? extractionAnalysis?.pageTitle}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong>Requirements:</strong>{' '}
                  {extractionAnalysis?.extraction.requirements.length ?? 0}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong>Version:</strong>{' '}
                  <code>
                    v{page?.version.number ?? extractionAnalysis?.pageVersion}
                  </code>
                </span>
              </>
            )
          }
        />
      )}

      {error && (
        <AdsSectionMessage
          appearance="error"
          title={DESIGN_ERROR_TITLES[error.code] ?? 'Design Lens Error'}
          onDismiss={onDismissError}
          actions={
            <>
              {canRetrySpecGenerationError(error) && (
                <AdsButton
                  appearance="primary"
                  spacing="compact"
                  iconBefore="refresh"
                  isLoading={isGenerating}
                  disabled={!canGenerate}
                  onClick={() =>
                    onGenerate({
                      forceRegenerate: Boolean(specification),
                      isRetry: true,
                    })
                  }
                >
                  {isGenerating ? 'Retrying...' : 'Retry Generation'}
                </AdsButton>
              )}
              {(error.code === 'CONFLUENCE_FETCH_FAILED' ||
                error.code === 'VERSION_CONFLICT' ||
                error.code === 'EMPTY_PRD') && (
                <AdsButton
                  appearance="default"
                  spacing="compact"
                  iconBefore="refresh"
                  isLoading={isRefreshingPage}
                  disabled={isGenerating || isRefreshingPage}
                  onClick={onRefreshSource}
                >
                  Refresh Source PRD
                </AdsButton>
              )}
            </>
          }
        >
          <p>{error.message}</p>
          {getSpecGenerationErrorGuidance(error.code) && (
            <p className="ads-text-subtle">
              {getSpecGenerationErrorGuidance(error.code)}
            </p>
          )}
          {specification && (
            <p className="ads-text-subtle">
              Your previously saved Design Specification (v
              {specification.pageVersion}) remains preserved.
            </p>
          )}
          {typeof error.httpStatus === 'number' && (
            <p>
              <AdsLozenge appearance="removed">HTTP {error.httpStatus}</AdsLozenge>
            </p>
          )}
        </AdsSectionMessage>
      )}

      {!isGenerating && isLoadingSaved && !specification && (
        <AdsSectionSkeleton
          label="Checking saved Design Specification..."
          rows={2}
        />
      )}

      {!isGenerating &&
        !isLoadingSaved &&
        !specification &&
        preconditionsMet && (
          <AdsEmptyState
            illustration="engineering-spec"
            heading="Ready to generate Design Specification"
            description="Generate a structured, traceable UX/UI Design Specification from your extracted requirements and intelligence findings."
            primaryAction={
              <AdsButton
                appearance="primary"
                iconBefore="sparkle"
                disabled={!canGenerate}
                onClick={() => onGenerate({ forceRegenerate: false })}
              >
                Generate Design Specification
              </AdsButton>
            }
          />
        )}

      {specification && activeDoc && (
        <div
          className={`ads-stack-lg ${isGenerating ? 'ads-req-preserved-wrap' : ''}`.trim()}
        >
          {isGenerating && (
            <div className="ads-req-preserved-header">
              <span>
                <strong>Previous Design Specification preserved</strong> · Showing
                saved specification from Confluence{' '}
                <code>v{specification.pageVersion}</code> while the new run
                completes.
              </span>
              <AdsLozenge appearance="default">Saved snapshot</AdsLozenge>
            </div>
          )}
          <div
            className={
              isGenerating
                ? 'ads-stack-lg ads-req-preserved-body'
                : 'ads-stack-lg'
            }
          >
          {viewingHistoricalVersion && (
            <AdsSectionMessage
              appearance="information"
              title={`Viewing Archived Design Snapshot (${specification.specificationId})`}
              actions={
                <AdsButton
                  appearance="default"
                  spacing="compact"
                  onClick={() => onViewVersion(null)}
                >
                  Return to Latest Specification
                </AdsButton>
              }
            >
              Historical snapshots preserve both the AI baseline and edits made
              to that version.
            </AdsSectionMessage>
          )}

          {isSpecStale && (
            <AdsSectionMessage
              appearance="warning"
              title="Source PRD or Upstream Analysis Changed"
              actions={
                <AdsButton
                  appearance="primary"
                  spacing="compact"
                  disabled={!canGenerate}
                  onClick={() => onGenerate({ forceRegenerate: true })}
                >
                  Regenerate Specification
                </AdsButton>
              }
            >
              This Design Specification was generated for page{' '}
              <code>v{specification.pageVersion}</code>. Your saved work remains
              intact—click <strong>Regenerate Specification</strong> to update.
            </AdsSectionMessage>
          )}

          {/* Compact Review & Approval Bar */}
          <div className="ads-tl-review-bar">
            <div className="ads-tl-review-bar__left">
              <strong className="ads-tl-review-bar__label">Review</strong>
              <AdsLozenge
                appearance={
                  getReviewStatusPresentation(specification.review.status)
                    .appearance
                }
                icon={
                  getReviewStatusPresentation(specification.review.status).icon
                }
              >
                {
                  getReviewStatusPresentation(specification.review.status)
                    .label
                }
              </AdsLozenge>
              <span className="ads-tl-review-bar__stats">
                {specification.itemEdits.length} edits ·{' '}
                {specification.recommendationDecisions.length} decisions ·{' '}
                {
                  activeDoc.openDesignQuestions.filter((q) => !q.resolved)
                    .length
                }{' '}
                open Q
              </span>
            </div>

            {!viewingHistoricalVersion && (
              <div className="ads-tl-review-bar__controls">
                <label htmlFor={reviewNotesInputId} className="ads-sr-only">
                  Design review notes
                </label>
                <input
                  id={reviewNotesInputId}
                  className="ads-input ads-tl-review-bar__input"
                  placeholder="Optional review note..."
                  value={reviewNotesDraft}
                  onChange={(e) => setReviewNotesDraft(e.target.value)}
                  maxLength={2000}
                />
                {specification.review.status !== 'in_review' && (
                  <AdsButton
                    appearance="default"
                    spacing="compact"
                    disabled={isSavingMutation}
                    onClick={() =>
                      void onUpdateReviewStatus({
                        specificationId: specification.specificationId,
                        status: 'in_review',
                        reviewNotes: reviewNotesDraft || undefined,
                      })
                    }
                  >
                    Mark In Review
                  </AdsButton>
                )}
                {specification.review.status !== 'approved' ? (
                  <AdsButton
                    appearance="primary"
                    spacing="compact"
                    disabled={isSavingMutation}
                    onClick={() => setIsApproveDialogOpen(true)}
                  >
                    Approve
                  </AdsButton>
                ) : (
                  <AdsButton
                    appearance="subtle"
                    spacing="compact"
                    disabled={isSavingMutation}
                    onClick={() =>
                      void onUpdateReviewStatus({
                        specificationId: specification.specificationId,
                        status: 'in_review',
                        reviewNotes: reviewNotesDraft || undefined,
                      })
                    }
                  >
                    Reopen
                  </AdsButton>
                )}
              </div>
            )}
          </div>

          <AdsConfirmDialog
            isOpen={isApproveDialogOpen}
            title="Approve Design Specification"
            description="Confirm that UX flows, screen requirements, and open design questions have been reviewed. Approved Design Specifications become eligible for Confluence publishing."
            confirmLabel="Confirm Approval"
            confirmAppearance="primary"
            isBusy={isSavingMutation}
            onConfirm={() => {
              setIsApproveDialogOpen(false);
              void onUpdateReviewStatus({
                specificationId: specification.specificationId,
                status: 'approved',
                reviewNotes: reviewNotesDraft || undefined,
              }).then((ok) => {
                if (ok) {
                  onNotify?.({
                    appearance: 'success',
                    title: 'Design Specification approved',
                  });
                }
              });
            }}
            onCancel={() => setIsApproveDialogOpen(false)}
          />

          {/* Interactive Evidence Legend & Filter Strip */}
          <LensClassificationLegend
            selected={classificationFilter}
            onSelect={setClassificationFilter}
            counts={designMetrics.counts}
            totalCount={designMetrics.total}
            onExpandAll={() => setAllExpanded(true)}
            onCollapseAll={() => setAllExpanded(false)}
          />

          {showRawJson && (
            <div className="ads-raw-json-panel">
              <div className="ads-button-row">
                <AdsButton
                  appearance={rawJsonMode === 'edited' ? 'primary' : 'default'}
                  spacing="compact"
                  onClick={() => setRawJsonMode('edited')}
                >
                  Working Draft JSON
                </AdsButton>
                <AdsButton
                  appearance={rawJsonMode === 'original' ? 'primary' : 'default'}
                  spacing="compact"
                  onClick={() => setRawJsonMode('original')}
                >
                  Original AI JSON
                </AdsButton>
              </div>
              <pre className="ads-code-block">
                {rawJsonMode === 'edited'
                  ? JSON.stringify(specification.editedSpecification, null, 2)
                  : isLoadingOriginal
                    ? 'Loading Original AI Baseline…'
                    : originalError
                      ? originalError
                      : JSON.stringify(originalSpecification ?? null, null, 2)}
              </pre>
            </div>
          )}

          {/* 2-Column Spec Workspace */}
          <div className="ads-tl-workspace">
            <LensSectionRail<DesignViewerTab>
              items={designMetrics.railItems}
              selectedId={viewerTab}
              onSelect={setViewerTab}
              ariaLabel="Design specification sections"
              progress={
                designMetrics.totalQ > 0
                  ? {
                      completed: designMetrics.resolvedQ,
                      total: designMetrics.totalQ,
                      label: 'questions resolved',
                    }
                  : null
              }
            />
            <div className="ads-disclosure-stack ads-tl-canvas">

          {/* Section A: Design Overview */}
          {(viewerTab === 'all' || viewerTab === 'overview') && (
            <AdsDisclosure
              title="A. Design Overview"
              forceOpen={expandedMap.overview}
              onToggle={(next) => toggleBlock('overview', next)}
            >
              <div className="ads-stack-md">
                <p>{activeDoc.executiveSummary}</p>
                <dl className="ads-kv-grid">
                  <div>
                    <dt>Design Objective</dt>
                    <dd>{activeDoc.designOverview.designObjective}</dd>
                  </div>
                  <div>
                    <dt>User Problem</dt>
                    <dd>{activeDoc.designOverview.userProblem}</dd>
                  </div>
                </dl>

                {activeDoc.designOverview.missingPersonaQuestion && (
                  <AdsSectionMessage
                    appearance="warning"
                    title="Target Personas Need Clarification"
                  >
                    {activeDoc.designOverview.missingPersonaQuestion}
                  </AdsSectionMessage>
                )}

                {activeDoc.designOverview.targetPersonas.length > 0 && (
                  <div className="ads-detail-block">
                    <div className="ads-detail-block__label">
                      Target Personas / User Roles
                    </div>
                    <ul className="ads-bullet-list">
                      {activeDoc.designOverview.targetPersonas.map((p, i) => {
                        const meta = getClassificationPresentation(
                          p.evidenceClassification,
                        );
                        return (
                          <li key={i}>
                            <strong>{p.name}</strong> ({p.role}){' '}
                            <AdsLozenge appearance={meta.appearance}>
                              {meta.label}
                            </AdsLozenge>
                            {p.note && (
                              <span className="ads-text-subtle">
                                {' '}
                                — {p.note}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {activeDoc.designOverview.primaryUxObjectives.length > 0 && (
                  <div className="ads-detail-block">
                    <div className="ads-detail-block__label">
                      Primary UX Objectives
                    </div>
                    <ul className="ads-bullet-list">
                      {activeDoc.designOverview.primaryUxObjectives.map(
                        (obj, i) => (
                          <li key={i}>{obj}</li>
                        ),
                      )}
                    </ul>
                  </div>
                )}

                {activeDoc.designOverview.keyDesignConsiderations.length > 0 && (
                  <div className="ads-detail-block">
                    <div className="ads-detail-block__label">
                      Key Design Considerations
                    </div>
                    <ul className="ads-bullet-list">
                      {activeDoc.designOverview.keyDesignConsiderations.map(
                        (c, i) => (
                          <li key={i}>{c}</li>
                        ),
                      )}
                    </ul>
                  </div>
                )}
              </div>
            </AdsDisclosure>
          )}

          {/* Sections B–G */}
          {(Object.keys(SECTION_META) as DesignSpecSectionKey[]).map(
            (sectionKey) => {
              const meta = SECTION_META[sectionKey];
              if (viewerTab !== 'all' && viewerTab !== meta.tab) return null;
              const items = activeDoc[sectionKey];
              const filtered =
                classificationFilter === 'all'
                  ? items
                  : items.filter(
                      (i) => i.evidenceClassification === classificationFilter,
                    );
              return (
                <AdsDisclosure
                  key={sectionKey}
                  title={`${meta.title} (${filtered.length})`}
                  forceOpen={expandedMap[sectionKey]}
                  onToggle={(next) => toggleBlock(sectionKey, next)}
                >
                  {filtered.length === 0 ? (
                    <p className="ads-text-subtle">{meta.emptyMessage}</p>
                  ) : (
                    <div className="ads-stack-md">
                      {filtered.map((item) => (
                        <TeamLensItemCard
                          key={item.id}
                          sectionKey={sectionKey}
                          item={item}
                          specificationId={specification.specificationId}
                          isRecommendationEligible={isDesignRecEligible(
                            sectionKey,
                            item as {
                              evidenceClassification: LensEvidenceClassification;
                              requiredUiElements?: Array<{ sourceStatus: string }>;
                            },
                          )}
                          isOpenQuestion={sectionKey === 'openDesignQuestions'}
                          isResolvedQuestion={
                            sectionKey === 'openDesignQuestions'
                              ? (item as DesignOpenQuestionItem).resolved
                              : false
                          }
                          resolutionNote={
                            sectionKey === 'openDesignQuestions'
                              ? (item as DesignOpenQuestionItem).resolutionNote
                              : undefined
                          }
                          editRecord={editsByKey.get(`${sectionKey}::${item.id}`)}
                          decisionRecord={decisionsByKey.get(
                            `${sectionKey}::${item.id}`,
                          )}
                          isReadOnly={viewingHistoricalVersion}
                          isSavingMutation={isSavingMutation}
                          detailsRenderer={() =>
                            renderSectionDetails(sectionKey, item)
                          }
                          onNavigateToRequirement={onNavigateToRequirement}
                          onNavigateToFinding={onNavigateToFinding}
                          onSwitchToEngineering={
                            onSwitchLens
                              ? () => onSwitchLens('engineering')
                              : undefined
                          }
                          onEditItem={(req) =>
                            onEditItem({
                              ...req,
                              sectionKey: req.sectionKey as DesignSpecSectionKey,
                            })
                          }
                          onDecideRecommendation={(req) =>
                            onDecideRecommendation({
                              ...req,
                              sectionKey: req.sectionKey as DesignSpecSectionKey,
                            })
                          }
                          onResolveOpenQuestion={
                            sectionKey === 'openDesignQuestions'
                              ? onResolveOpenQuestion
                              : undefined
                          }
                          onEditingStateChange={handleItemEditingChange}
                          onNotify={onNotify}
                        />
                      ))}
                    </div>
                  )}
                </AdsDisclosure>
              );
            },
          )}

          {/* Stakeholder Clarifications */}
          {viewerTab === 'all' && (
            <AdsDisclosure
              title={`Design Clarifications (${specification.clarifications.length})`}
              forceOpen={expandedMap.clarifications}
              onToggle={(next) => toggleBlock('clarifications', next)}
            >
              <div className="ads-stack-md">
                {!viewingHistoricalVersion && (
                  <div>
                    <AdsButton
                      appearance="default"
                      spacing="compact"
                      onClick={() => handleOpenClarificationForm()}
                    >
                      Add Design Clarification
                    </AdsButton>
                  </div>
                )}
                {showClarificationForm && (
                  <form
                    onSubmit={(e) => void handleSubmitClarification(e)}
                    className="ads-edit-form"
                  >
                    <div className="ads-field">
                      <label htmlFor={clrTitleId} className="ads-field__label">
                        Title
                      </label>
                      <input
                        id={clrTitleId}
                        className="ads-input"
                        value={clrTitle}
                        onChange={(e) => setClrTitle(e.target.value)}
                        required
                      />
                    </div>
                    <div className="ads-field">
                      <label
                        htmlFor={clrQuestionId}
                        className="ads-field__label"
                      >
                        Question
                      </label>
                      <input
                        id={clrQuestionId}
                        className="ads-input"
                        value={clrQuestion}
                        onChange={(e) => setClrQuestion(e.target.value)}
                        required
                      />
                    </div>
                    <div className="ads-field">
                      <label htmlFor={clrAnswerId} className="ads-field__label">
                        Answer / Decision
                      </label>
                      <textarea
                        id={clrAnswerId}
                        className="ads-textarea"
                        rows={2}
                        value={clrAnswer}
                        onChange={(e) => setClrAnswer(e.target.value)}
                        required
                      />
                    </div>
                    <div className="ads-field">
                      <label
                        htmlFor={clrApprovalId}
                        className="ads-field__label"
                      >
                        Approval Status
                      </label>
                      <select
                        id={clrApprovalId}
                        className="ads-select"
                        value={clrApproval}
                        onChange={(e) =>
                          setClrApproval(
                            e.target.value as ClarificationApprovalStatus,
                          )
                        }
                      >
                        <option value="pending_approval">Pending Approval</option>
                        <option value="approved">Approved</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </div>
                    <div className="ads-button-row">
                      <AdsButton
                        type="submit"
                        appearance="primary"
                        spacing="compact"
                        isLoading={isSavingMutation}
                      >
                        Save Clarification
                      </AdsButton>
                      <AdsButton
                        appearance="default"
                        spacing="compact"
                        onClick={() => setShowClarificationForm(false)}
                      >
                        Cancel
                      </AdsButton>
                    </div>
                  </form>
                )}
                {specification.clarifications.length === 0 ? (
                  <p className="ads-text-subtle">
                    No design clarifications recorded yet.
                  </p>
                ) : (
                  specification.clarifications.map((clr) => {
                    const clrMeta = getClarificationStatusPresentation(
                      clr.approvalStatus,
                    );
                    return (
                      <div key={clr.id} className="ads-spec-card">
                        <div className="ads-spec-card__header">
                          <strong>
                            <code>{clr.id}</code> {clr.title}
                          </strong>
                          <AdsLozenge appearance={clrMeta.appearance}>
                            {clrMeta.label}
                          </AdsLozenge>
                        </div>
                        <p className="ads-text-subtle">Q: {clr.question}</p>
                        <p>A: {clr.answer}</p>
                        {!viewingHistoricalVersion && (
                          <AdsButton
                            appearance="subtle"
                            spacing="compact"
                            onClick={() => handleOpenClarificationForm(clr)}
                          >
                            Edit Clarification
                          </AdsButton>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </AdsDisclosure>
          )}

          {/* Requirement Traceability */}
          {(viewerTab === 'all' || viewerTab === 'traceability') && (
            <AdsDisclosure
              title={`Requirement Traceability (${activeDoc.requirementTraceability.length})`}
              forceOpen={expandedMap.traceability}
              onToggle={(next) => toggleBlock('traceability', next)}
            >
              <div className="ads-stack-md">
                <p className="ads-text-subtle">
                  {activeDoc.traceabilitySummary.totalRequirements} total ·{' '}
                  {activeDoc.traceabilitySummary.fullyAddressed} fully
                  addressed ·{' '}
                  {activeDoc.traceabilitySummary.partiallyAddressed} partially
                  addressed ·{' '}
                  {activeDoc.traceabilitySummary.requiresClarification}{' '}
                  requiring clarification ·{' '}
                  {activeDoc.traceabilitySummary.unmappedRequirements} unmapped
                </p>
                <div className="ads-table-wrap">
                  <table className="ads-table">
                    <thead>
                      <tr>
                        <th>Requirement</th>
                        <th>Design Items</th>
                        <th>Coverage</th>
                        <th>Engineering Links</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeDoc.requirementTraceability.map((row) => {
                        const cov = getCoverageStatusPresentation(
                          row.coverageStatus,
                        );
                        return (
                          <tr key={row.originalRequirementId}>
                            <td>
                              <button
                                type="button"
                                className="ads-link-chip"
                                onClick={() =>
                                  onNavigateToRequirement(
                                    row.originalRequirementId,
                                  )
                                }
                              >
                                {row.originalRequirementId}
                              </button>{' '}
                              {row.originalRequirementTitle}
                            </td>
                            <td>
                              {row.designItemIds.length > 0
                                ? row.designItemIds.join(', ')
                                : 'Unmapped'}
                            </td>
                            <td>
                              <AdsLozenge appearance={cov.appearance}>
                                {cov.label}
                              </AdsLozenge>
                            </td>
                            <td>
                              {row.relatedEngineeringItemIds.length > 0
                                ? row.relatedEngineeringItemIds.join(', ')
                                : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </AdsDisclosure>
          )}

            </div>
          </div>

          {/* Quiet Footer Governance & Metadata Accordions */}
          <div className="ads-tl-footer">
            <AdsDisclosure
              title="Confluence Publishing"
              badge={
                publicationStatus === 'published'
                  ? 'Published'
                  : publicationStatus === 'update_available'
                    ? 'Update Available'
                    : publicationStatus === 'failed'
                      ? 'Failed'
                      : publicationEligibility?.eligible
                        ? 'Eligible'
                        : 'Not Eligible'
              }
              defaultOpen={false}
            >
              <EngineeringPublishingPanel
                lens="design"
                page={page}
                specification={specification}
                viewingHistoricalVersion={viewingHistoricalVersion}
                publication={publication}
                effectiveStatus={publicationStatus}
                eligibility={publicationEligibility}
                isLoadingStatus={isLoadingPublication}
                isPublishing={isPublishing}
                lastSuccessAction={publicationSuccessAction}
                recoveredFromConfluence={publicationRecoveredFromConfluence}
                error={publicationError}
                onPublishNew={onPublishNew}
                onUpdatePublished={onUpdatePublished}
                onRefreshStatus={onRefreshPublicationStatus}
                onDismissError={onDismissPublicationError}
                onOpenPublishedPage={onOpenPublishedPage}
              />
            </AdsDisclosure>

            {/* Cross-Lens Intelligence */}
            <LensCrossReferencesPanel
              currentLens="design"
              engineeringSpec={engineeringSpec}
              designSpec={specification}
              qaSpec={qaSpec}
              onSwitchLens={onSwitchLens}
              onNavigateToRequirement={onNavigateToRequirement}
              onNavigateToFinding={onNavigateToFinding}
            />

            {/* Version History */}
            {history.length > 0 && (
              <AdsDisclosure
                title={`Version History (${history.length})`}
                defaultOpen={false}
              >
                <div className="ads-history-list">
                  {history.map((entry) => {
                    const isCurrent =
                      entry.specificationId === specification.specificationId;
                    return (
                      <div key={entry.specificationId} className="ads-history-row">
                        <div className="ads-history-row__meta">
                          <code>{entry.specificationId}</code>
                          <span>Spec v{entry.specificationVersion}</span>
                          <span>PRD v{entry.pageVersion}</span>
                          <AdsLozenge
                            appearance={
                              getReviewStatusPresentation(entry.reviewStatus)
                                .appearance
                            }
                          >
                            {
                              getReviewStatusPresentation(entry.reviewStatus)
                                .label
                            }
                          </AdsLozenge>
                          <span className="ads-text-subtle">
                            {formatTimestamp(entry.lastUpdatedAt) ?? '—'}
                          </span>
                        </div>
                        {!isCurrent && (
                          <AdsButton
                            appearance="subtle"
                            spacing="compact"
                            onClick={() => onViewVersion(entry.specificationId)}
                          >
                            Inspect
                          </AdsButton>
                        )}
                      </div>
                    );
                  })}
                </div>
              </AdsDisclosure>
            )}

            <AdsMetadataStrip
              collapsible={true}
              summaryLabel={`Specification Metadata (${specification.specificationId} · v${specification.specificationVersion})`}
              defaultExpanded={false}
              items={[
                {
                  label: 'Spec ID',
                  value: specification.specificationId,
                  isCode: true,
                },
                {
                  label: 'Spec Version',
                  value: `v${specification.specificationVersion}`,
                  isCode: true,
                },
                { label: 'Provider', value: specification.provider, isCode: true },
                { label: 'Model', value: specification.model, isCode: true },
                {
                  label: 'Source PRD',
                  value: `v${specification.pageVersion}`,
                  isCode: true,
                },
                ...(specification.engineeringSpecificationId
                  ? [
                      {
                        label: 'Linked Eng Spec',
                        value: specification.engineeringSpecificationId,
                        isCode: true,
                      },
                    ]
                  : []),
                ...(formatTimestamp(specification.generatedAt)
                  ? [
                      {
                        label: 'Generated',
                        value: formatTimestamp(specification.generatedAt),
                      },
                    ]
                  : []),
                ...(reusedCached && !viewingHistoricalVersion
                  ? [{ label: 'Source', value: 'Saved Forge storage' }]
                  : []),
                ...(tokenSummary
                  ? [{ label: 'Tokens', value: tokenSummary }]
                  : []),
              ]}
            />
          </div>
          </div>
        </div>
      )}
    </div>
  );
};
