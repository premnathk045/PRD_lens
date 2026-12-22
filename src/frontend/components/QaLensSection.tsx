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
  DecideQaRecommendationRequest,
  EditQaSpecItemRequest,
  EngineeringClarification,
  EngineeringSpecError,
  EngineeringSpecErrorCode,
  LensEvidenceClassification,
  PublishingEligibilityResult,
  QaAcceptanceCriterionItem,
  QaEdgeCaseItem,
  QaFunctionalTestScenarioItem,
  QaNonFunctionalTestItem,
  QaOpenQuestionItem,
  QaRegressionTestItem,
  QaSpecHistoryEntry,
  QaSpecSectionKey,
  QaValidationErrorHandlingItem,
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
import {
  canRetrySpecGenerationError,
  formatTimestamp,
  formatTokenUsage,
  getClarificationStatusPresentation,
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

export const QA_PROCESSING_STAGES: ReadonlyArray<AdsAiProcessingStage> = [
  {
    id: 'qa-context',
    label: 'Reviewing requirements, intelligence, and Engineering context...',
  },
  {
    id: 'qa-objectives',
    label: 'Defining testing objectives and quality scope...',
  },
  {
    id: 'qa-ac',
    label: 'Deriving structured Given-When-Then acceptance criteria...',
  },
  {
    id: 'qa-scenarios',
    label: 'Designing functional positive and negative test scenarios...',
  },
  {
    id: 'qa-edge-cases',
    label: 'Identifying edge cases and boundary test conditions...',
  },
  {
    id: 'qa-validation-nfr',
    label: 'Checking validation, error handling, and NFR coverage...',
  },
  {
    id: 'qa-regression',
    label: 'Assessing regression impact and open QA questions...',
  },
  {
    id: 'qa-traceability',
    label: 'Cross-checking requirement and test coverage traceability...',
  },
  {
    id: 'qa-prepare',
    label: 'Preparing your QA Specification...',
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

export interface QaLensSectionProps {
  pageStatus: CurrentPageStatus;
  page: ConfluencePageData | null;
  extractionAnalysis: StoredPrdAnalysis | null;
  intelligenceAnalysis: StoredRequirementsIntelligence | null;
  engineeringSpec: StoredEngineeringSpecification | null;
  designSpec: StoredDesignSpecification | null;
  specification: StoredQaSpecification | null;
  history: QaSpecHistoryEntry[];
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
  onEditItem: (request: EditQaSpecItemRequest) => Promise<boolean>;
  onDecideRecommendation: (
    request: DecideQaRecommendationRequest,
  ) => Promise<boolean>;
  onResolveOpenQuestion: (
    request: ResolveQaOpenQuestionRequest,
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

type QaViewerTab =
  | 'all'
  | 'overview'
  | 'acceptance'
  | 'scenarios'
  | 'edge_validation'
  | 'non_functional'
  | 'regression_questions'
  | 'coverage';

const QA_TAB_DEFS: ReadonlyArray<{ id: QaViewerTab; label: string }> = [
  { id: 'all', label: 'All Sections' },
  { id: 'overview', label: 'QA Overview' },
  { id: 'acceptance', label: 'Acceptance Criteria' },
  { id: 'scenarios', label: 'Test Scenarios' },
  { id: 'edge_validation', label: 'Edge & Validation' },
  { id: 'non_functional', label: 'Non-Functional' },
  { id: 'regression_questions', label: 'Regression & Q' },
  { id: 'coverage', label: 'Coverage & Gaps' },
];

const QA_ERROR_TITLES: Partial<Record<EngineeringSpecErrorCode, string>> = {
  EXTRACTION_REQUIRED: 'Phase 3 Extraction Required',
  STALE_EXTRACTION: 'Phase 3 Extraction Is Outdated',
  INTELLIGENCE_REQUIRED: 'Phase 4 Requirements Intelligence Required',
  STALE_INTELLIGENCE: 'Phase 4 Intelligence Is Outdated',
  AI_TIMEOUT: 'QA Specification Generation Timed Out',
  SCHEMA_VALIDATION_FAILED: 'QA Specification Schema Error',
};

const ALL_BLOCK_IDS = [
  'overview',
  'acceptanceCriteria',
  'functionalTestScenarios',
  'edgeCasesAndNegativeTests',
  'validationAndErrorHandling',
  'nonFunctionalTesting',
  'regressionTesting',
  'openQaQuestions',
  'clarifications',
  'coverage',
] as const;

type BlockId = (typeof ALL_BLOCK_IDS)[number];

const SECTION_META: Record<
  QaSpecSectionKey,
  { title: string; tab: QaViewerTab; emptyMessage: string }
> = {
  acceptanceCriteria: {
    title: 'B. Acceptance Criteria',
    tab: 'acceptance',
    emptyMessage: 'No acceptance criteria generated.',
  },
  functionalTestScenarios: {
    title: 'C. Functional Test Scenarios',
    tab: 'scenarios',
    emptyMessage: 'No functional test scenarios generated.',
  },
  edgeCasesAndNegativeTests: {
    title: 'D. Edge Cases & Negative Testing',
    tab: 'edge_validation',
    emptyMessage: 'No edge cases or negative scenarios identified.',
  },
  validationAndErrorHandling: {
    title: 'E. Validation & Error Handling',
    tab: 'edge_validation',
    emptyMessage: 'No validation or error handling checks generated.',
  },
  nonFunctionalTesting: {
    title: 'F. Non-Functional Testing Considerations',
    tab: 'non_functional',
    emptyMessage: 'No non-functional testing considerations flagged.',
  },
  regressionTesting: {
    title: 'G. Regression Testing',
    tab: 'regression_questions',
    emptyMessage: 'No regression testing impact identified.',
  },
  openQaQuestions: {
    title: 'I. Open QA Questions',
    tab: 'regression_questions',
    emptyMessage: 'No open QA questions remaining.',
  },
};

function isQaRecEligible(
  sectionKey: QaSpecSectionKey,
  item: {
    evidenceClassification: LensEvidenceClassification;
    isDerived?: boolean;
    specSourceStatus?: string;
  },
): boolean {
  if (item.evidenceClassification === 'recommended_approach') return true;
  if (sectionKey === 'acceptanceCriteria' && item.isDerived === true) return true;
  if (
    sectionKey === 'validationAndErrorHandling' &&
    item.specSourceStatus === 'recommended_validation'
  ) {
    return true;
  }
  return false;
}

export const QaLensSection: React.FC<QaLensSectionProps> = ({
  pageStatus,
  page,
  extractionAnalysis,
  intelligenceAnalysis,
  engineeringSpec,
  designSpec,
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
  const [viewerTab, setViewerTab] = useState<QaViewerTab>('all');
  const [classificationFilter, setClassificationFilter] = useState<
    'all' | LensEvidenceClassification
  >('all');
  const [showRawJson, setShowRawJson] = useState(false);
  const [rawJsonMode, setRawJsonMode] = useState<'edited' | 'original'>(
    'edited',
  );
  const { originalSpecification, isLoadingOriginal, originalError } =
    useLazyOriginalSpec({
      lens: 'qa',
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
    const map = new Map<string, StoredQaSpecification['itemEdits'][number]>();
    if (!specification) return map;
    for (const e of specification.itemEdits) {
      map.set(`${e.sectionKey}::${e.itemId}`, e);
    }
    return map;
  }, [specification]);

  const decisionsByKey = useMemo(() => {
    const map = new Map<
      string,
      StoredQaSpecification['recommendationDecisions'][number]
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
          ? 'QA clarification updated'
          : 'QA clarification added',
      });
    }
  };

  const tokenSummary = formatTokenUsage(specification?.usage);

  const renderSectionDetails = (
    sectionKey: QaSpecSectionKey,
    item:
      | QaAcceptanceCriterionItem
      | QaFunctionalTestScenarioItem
      | QaEdgeCaseItem
      | QaValidationErrorHandlingItem
      | QaNonFunctionalTestItem
      | QaRegressionTestItem
      | QaOpenQuestionItem,
  ): React.ReactNode => {
    switch (sectionKey) {
      case 'acceptanceCriteria': {
        const ac = item as QaAcceptanceCriterionItem;
        return (
          <div className="ads-stack-sm">
            {(ac.given || ac.when || ac.then) && (
              <div className="ads-detail-block">
                <div className="ads-detail-block__label">
                  Given / When / Then
                </div>
                <ul className="ads-bullet-list">
                  {ac.given && (
                    <li>
                      <strong>Given:</strong> {ac.given}
                    </li>
                  )}
                  {ac.when && (
                    <li>
                      <strong>When:</strong> {ac.when}
                    </li>
                  )}
                  {ac.then && (
                    <li>
                      <strong>Then:</strong> {ac.then}
                    </li>
                  )}
                </ul>
              </div>
            )}
            <div className="ads-inline-meta">
              <AdsLozenge appearance={ac.isDerived ? 'inprogress' : 'success'}>
                {ac.isDerived ? 'Derived Criterion' : 'Explicit in PRD'}
              </AdsLozenge>
              <span className="ads-text-subtle">
                Priority: {ac.priority} · Verification:{' '}
                {ac.verificationMethod.replace(/_/g, ' ')}
              </span>
            </div>
          </div>
        );
      }

      case 'functionalTestScenarios': {
        const ts = item as QaFunctionalTestScenarioItem;
        return (
          <div className="ads-stack-sm">
            <div className="ads-inline-meta">
              <AdsLozenge
                appearance={
                  ts.scenarioType === 'positive' ? 'success' : 'moved'
                }
              >
                {ts.scenarioType === 'positive' ? 'Positive' : 'Negative'}
              </AdsLozenge>
              <span className="ads-text-subtle">Priority: {ts.priority}</span>
              {ts.relatedAcceptanceCriteriaIds.length > 0 && (
                <span className="ads-text-subtle">
                  Validates: {ts.relatedAcceptanceCriteriaIds.join(', ')}
                </span>
              )}
            </div>
            <div className="ads-detail-columns">
              <div className="ads-detail-block">
                <div className="ads-detail-block__label">Preconditions</div>
                <ul className="ads-bullet-list">
                  {ts.preconditions.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
              <div className="ads-detail-block">
                <div className="ads-detail-block__label">Test Steps</div>
                <ol className="ads-ordered-steps">
                  {ts.testSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
              <div className="ads-detail-block">
                <div className="ads-detail-block__label">Expected Result</div>
                <p className="ads-detail-block__text">{ts.expectedResult}</p>
              </div>
            </div>
          </div>
        );
      }

      case 'edgeCasesAndNegativeTests': {
        const edge = item as QaEdgeCaseItem;
        return (
          <div className="ads-stack-sm">
            <div className="ads-inline-meta">
              <AdsLozenge appearance="moved">
                {edge.edgeCaseCategory.replace(/_/g, ' ')}
              </AdsLozenge>
              <span className="ads-text-subtle">Priority: {edge.priority}</span>
            </div>
            <div className="ads-detail-columns">
              <div className="ads-detail-block">
                <div className="ads-detail-block__label">Test Steps</div>
                <ol className="ads-ordered-steps">
                  {edge.testSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
              <div className="ads-detail-block">
                <div className="ads-detail-block__label">Expected Result</div>
                <p className="ads-detail-block__text">{edge.expectedResult}</p>
              </div>
            </div>
          </div>
        );
      }

      case 'validationAndErrorHandling': {
        const val = item as QaValidationErrorHandlingItem;
        return (
          <div className="ads-detail-columns">
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Target &amp; Source Basis
              </div>
              <p className="ads-detail-block__text">
                {val.validationTarget}{' '}
                <AdsLozenge
                  appearance={
                    val.specSourceStatus === 'explicit_in_prd'
                      ? 'success'
                      : 'new'
                  }
                >
                  {val.specSourceStatus === 'explicit_in_prd'
                    ? 'Explicit in PRD'
                    : 'Recommended Check'}
                </AdsLozenge>
              </p>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Expected Error &amp; Recovery
              </div>
              <p className="ads-detail-block__text">
                {val.expectedErrorBehaviour} · Recovery: {val.recoveryPath}
              </p>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Data Consistency</div>
              <p className="ads-detail-block__text">
                {val.dataConsistencyExpectation}
              </p>
            </div>
          </div>
        );
      }

      case 'nonFunctionalTesting': {
        const nfr = item as QaNonFunctionalTestItem;
        return (
          <div className="ads-detail-columns">
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Category &amp; Test Focus
              </div>
              <p className="ads-detail-block__text">
                <AdsLozenge appearance="inprogress">
                  {nfr.nfrCategory}
                </AdsLozenge>{' '}
                {nfr.testFocus}
              </p>
            </div>
            {nfr.missingThresholdQuestion && (
              <div className="ads-detail-block ads-detail-block--highlight">
                <div className="ads-detail-block__label">
                  Missing Threshold Clarification
                </div>
                <p className="ads-detail-block__text">
                  {nfr.missingThresholdQuestion}
                </p>
              </div>
            )}
          </div>
        );
      }

      case 'regressionTesting': {
        const reg = item as QaRegressionTestItem;
        return (
          <div className="ads-detail-columns">
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Affected Workflow</div>
              <p className="ads-detail-block__text">
                {reg.affectedFeatureOrWorkflow}
              </p>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Reason for Impact</div>
              <p className="ads-detail-block__text">{reg.reasonForImpact}</p>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Suggested Regression Scenario
              </div>
              <p className="ads-detail-block__text">
                {reg.suggestedRegressionScenario}
              </p>
            </div>
          </div>
        );
      }

      case 'openQaQuestions': {
        const q = item as QaOpenQuestionItem;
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
                <AdsLozenge appearance="default">
                  {q.gapCategory.replace(/_/g, ' ')}
                </AdsLozenge>
                {q.blocksTestDesign && (
                  <AdsLozenge appearance="removed">Blocks Test Design</AdsLozenge>
                )}
              </div>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Impact</div>
              <p className="ads-detail-block__text">{q.impact}</p>
            </div>
          </div>
        );
      }
    }
  };

  const qaMetrics = useMemo(() => {
    const counts: Record<LensEvidenceClassification, number> = {
      confirmed_requirement: 0,
      derived_requirement: 0,
      recommended_approach: 0,
      assumption: 0,
      unresolved_question: 0,
    };
    const perTab: Partial<Record<QaViewerTab, number>> = {};
    let total = 0;
    let totalQ = 0;
    let resolvedQ = 0;

    if (activeDoc) {
      const keys = Object.keys(SECTION_META) as QaSpecSectionKey[];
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
          if (k === 'openQaQuestions') {
            totalQ += 1;
            if (item.resolved) resolvedQ += 1;
          }
        }
      }
    }

    const railItems: LensSectionRailItem<QaViewerTab>[] = QA_TAB_DEFS.map(
      (def) => ({
        id: def.id,
        label: def.label,
        count:
          def.id === 'all'
            ? total
            : def.id === 'overview' || def.id === 'coverage'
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
          {!hideTitleHeader && <h3 className="ads-section-title">QA Lens</h3>}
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
              {isGenerating ? 'Generating...' : 'Generate QA Specification'}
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
            generating a QA Specification.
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
            Intelligence so gaps and missing acceptance criteria inform the QA
            Specification.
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
              Re-run Requirements Intelligence before generating the QA
              Specification.
            </AdsSectionMessage>
          )}
        </div>
      )}

      {isGenerating && (
        <AdsAiProcessingPanel
          title={
            isRetrying
              ? 'Retrying QA Specification generation'
              : specification
                ? 'Refreshing QA Specification'
                : 'Generating QA Specification'
          }
          subtitle="Creating traceable acceptance criteria, functional & negative test scenarios, validation rules, and requirement coverage gap analysis."
          backendStatus={jobStatus === 'idle' ? 'running' : jobStatus}
          stages={QA_PROCESSING_STAGES}
          startedAt={jobStartedAt}
          isRetrying={isRetrying}
          isPollDegraded={isPollDegraded}
          preservedNote={
            specification
              ? `Your previously saved QA Specification (v${specification.pageVersion}) and edits remain preserved below until this run completes.`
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
          title={QA_ERROR_TITLES[error.code] ?? 'QA Lens Error'}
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
              Your previously saved QA Specification (v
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
        <AdsSectionSkeleton label="Checking saved QA Specification..." rows={2} />
      )}

      {!isGenerating &&
        !isLoadingSaved &&
        !specification &&
        preconditionsMet && (
          <AdsEmptyState
            illustration="engineering-spec"
            heading="Ready to generate QA Specification"
            description="Generate structured acceptance criteria, test scenarios, edge cases, and coverage gap tracking grounded in your PRD intelligence."
            primaryAction={
              <AdsButton
                appearance="primary"
                iconBefore="sparkle"
                disabled={!canGenerate}
                onClick={() => onGenerate({ forceRegenerate: false })}
              >
                Generate QA Specification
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
                <strong>Previous QA Specification preserved</strong> · Showing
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
              title={`Viewing Archived QA Snapshot (${specification.specificationId})`}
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
              This QA Specification was generated for page{' '}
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
                {activeDoc.openQaQuestions.filter((q) => !q.resolved).length}{' '}
                open Q
              </span>
            </div>

            {!viewingHistoricalVersion && (
              <div className="ads-tl-review-bar__controls">
                <label htmlFor={reviewNotesInputId} className="ads-sr-only">
                  QA review notes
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
            title="Approve QA Specification"
            description="Confirm that acceptance criteria, test scenarios, coverage gaps, and open QA questions have been reviewed. Approved QA Specifications become eligible for Confluence publishing."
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
                    title: 'QA Specification approved',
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
            counts={qaMetrics.counts}
            totalCount={qaMetrics.total}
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
            <LensSectionRail<QaViewerTab>
              items={qaMetrics.railItems}
              selectedId={viewerTab}
              onSelect={setViewerTab}
              ariaLabel="QA specification sections"
              progress={
                qaMetrics.totalQ > 0
                  ? {
                      completed: qaMetrics.resolvedQ,
                      total: qaMetrics.totalQ,
                      label: 'questions resolved',
                    }
                  : null
              }
            />
            <div className="ads-disclosure-stack ads-tl-canvas">

          {/* Section A: QA Overview */}
          {(viewerTab === 'all' || viewerTab === 'overview') && (
            <AdsDisclosure
              title="A. QA Overview"
              forceOpen={expandedMap.overview}
              onToggle={(next) => toggleBlock('overview', next)}
            >
              <div className="ads-stack-md">
                <p>{activeDoc.executiveSummary}</p>
                <dl className="ads-kv-grid">
                  <div>
                    <dt>Feature Area</dt>
                    <dd>{activeDoc.qaOverview.featureArea}</dd>
                  </div>
                  <div>
                    <dt>Testing Objectives</dt>
                    <dd>
                      {activeDoc.qaOverview.testingObjectives.join('; ') || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Scope of Testing</dt>
                    <dd>
                      {activeDoc.qaOverview.scopeOfTesting.join('; ') || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Out of Scope</dt>
                    <dd>
                      {activeDoc.qaOverview.outOfScopeForTesting.join('; ') ||
                        '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Key Quality Risks</dt>
                    <dd>
                      {activeDoc.qaOverview.keyQualityRisks.join('; ') || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Relevant Dependencies</dt>
                    <dd>
                      {activeDoc.qaOverview.relevantDependencies.join('; ') ||
                        '—'}
                    </dd>
                  </div>
                </dl>
              </div>
            </AdsDisclosure>
          )}

          {/* Sections B-G, I */}
          {(Object.keys(SECTION_META) as QaSpecSectionKey[]).map(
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
                          isRecommendationEligible={isQaRecEligible(
                            sectionKey,
                            item as {
                              evidenceClassification: LensEvidenceClassification;
                              isDerived?: boolean;
                              specSourceStatus?: string;
                            },
                          )}
                          isOpenQuestion={sectionKey === 'openQaQuestions'}
                          isResolvedQuestion={
                            sectionKey === 'openQaQuestions'
                              ? (item as QaOpenQuestionItem).resolved
                              : false
                          }
                          resolutionNote={
                            sectionKey === 'openQaQuestions'
                              ? (item as QaOpenQuestionItem).resolutionNote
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
                              sectionKey: req.sectionKey as QaSpecSectionKey,
                            })
                          }
                          onDecideRecommendation={(req) =>
                            onDecideRecommendation({
                              ...req,
                              sectionKey: req.sectionKey as QaSpecSectionKey,
                            })
                          }
                          onResolveOpenQuestion={
                            sectionKey === 'openQaQuestions'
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
              title={`QA Clarifications (${specification.clarifications.length})`}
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
                      Add QA Clarification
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
                    No QA clarifications recorded yet.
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

          {/* Section H: Test Coverage & Gaps */}
          {(viewerTab === 'all' || viewerTab === 'coverage') && (
            <AdsDisclosure
              title={`H. Test Coverage & Gaps (${activeDoc.requirementCoverage.length} requirements)`}
              forceOpen={expandedMap.coverage}
              onToggle={(next) => toggleBlock('coverage', next)}
            >
              <div className="ads-stack-md">
                <dl className="ads-kv-grid">
                  <div>
                    <dt>Total Requirements</dt>
                    <dd>
                      {activeDoc.testCoverageSummary.totalRequirementsConsidered}
                    </dd>
                  </div>
                  <div>
                    <dt>With Acceptance Criteria</dt>
                    <dd>
                      {
                        activeDoc.testCoverageSummary
                          .requirementsWithAcceptanceCriteria
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>With Functional Scenarios</dt>
                    <dd>
                      {
                        activeDoc.testCoverageSummary
                          .requirementsWithFunctionalScenarios
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>With Edge Cases</dt>
                    <dd>
                      {activeDoc.testCoverageSummary.requirementsWithEdgeCases}
                    </dd>
                  </div>
                  <div>
                    <dt>Insufficient Information</dt>
                    <dd>
                      {
                        activeDoc.testCoverageSummary
                          .requirementsWithInsufficientInfo
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>Uncovered Requirements</dt>
                    <dd>
                      {activeDoc.testCoverageSummary.uncoveredRequirements}
                    </dd>
                  </div>
                </dl>

                <div className="ads-table-wrap">
                  <table className="ads-table">
                    <thead>
                      <tr>
                        <th>Requirement</th>
                        <th>AC</th>
                        <th>Scenarios</th>
                        <th>Edge Cases</th>
                        <th>Status</th>
                        <th>QA Items</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeDoc.requirementCoverage.map((row) => {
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
                            <td>{row.hasAcceptanceCriteria ? 'Yes' : 'No'}</td>
                            <td>{row.hasFunctionalScenarios ? 'Yes' : 'No'}</td>
                            <td>{row.hasEdgeCases ? 'Yes' : 'No'}</td>
                            <td>
                              <AdsLozenge appearance={cov.appearance}>
                                {cov.label}
                              </AdsLozenge>
                            </td>
                            <td>
                              {row.qaItemIds.length > 0
                                ? row.qaItemIds.join(', ')
                                : 'None'}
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
                lens="qa"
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
              currentLens="qa"
              engineeringSpec={engineeringSpec}
              designSpec={designSpec}
              qaSpec={specification}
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
