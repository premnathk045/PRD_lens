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
  DecideEngineeringRecommendationRequest,
  EditEngineeringSpecItemRequest,
  EngineeringClarification,
  EngineeringEvidenceClassification,
  EngineeringSpecError,
  EngineeringSpecErrorCode,
  EngineeringSpecHistoryEntry,
  EngineeringSpecItemBase,
  EngineeringSpecSectionKey,
  PublishingEligibilityResult,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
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

export const ENGINEERING_PROCESSING_STAGES: ReadonlyArray<AdsAiProcessingStage> =
  [
    {
      id: 'eng-context',
      label: 'Reviewing extracted requirements and intelligence findings...',
    },
    {
      id: 'eng-objectives',
      label: 'Synthesizing engineering objectives and core behavior...',
    },
    {
      id: 'eng-requirements',
      label: 'Mapping functional and non-functional requirements...',
    },
    {
      id: 'eng-architecture',
      label: 'Evaluating system components and architecture boundaries...',
    },
    {
      id: 'eng-api-data',
      label: 'Defining API, data, and integration requirements...',
    },
    {
      id: 'eng-nfr-security',
      label: 'Assessing security, performance, and error handling rules...',
    },
    {
      id: 'eng-risks',
      label: 'Surfacing technical risks, assumptions, and open questions...',
    },
    {
      id: 'eng-traceability',
      label: 'Cross-checking requirement and finding traceability...',
    },
    {
      id: 'eng-prepare',
      label: 'Preparing your Engineering Specification...',
    },
  ];
import { EngineeringPublishingPanel } from './EngineeringPublishingPanel';
import { EngineeringSpecItemCard } from './EngineeringSpecItemCard';
import {
  LensClassificationLegend,
  LensReadinessStrip,
  LensSectionRail,
  type LensSectionRailItem,
} from './TeamLensWorkspaceChrome';

interface EngineeringLensSectionProps {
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
  onOpenHelpCentre?: () => void;
  hideTitleHeader?: boolean;
  onNotify?: (params: {
    appearance: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
  }) => void;
}

type SpecViewerTab =
  | 'all'
  | 'overview'
  | 'requirements'
  | 'architecture'
  | 'apis'
  | 'data'
  | 'security'
  | 'integrations'
  | 'risks_questions'
  | 'acceptance_criteria'
  | 'traceability';

const VIEWER_TAB_DEFS: ReadonlyArray<{ id: SpecViewerTab; label: string }> = [
  { id: 'all', label: 'All Sections' },
  { id: 'overview', label: 'Overview' },
  { id: 'requirements', label: 'Requirements' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'apis', label: 'APIs' },
  { id: 'data', label: 'Data' },
  { id: 'security', label: 'Security & Perf' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'risks_questions', label: 'Risks & Questions' },
  { id: 'acceptance_criteria', label: 'Acceptance Criteria' },
  { id: 'traceability', label: 'Traceability' },
];

const ERROR_TITLES: Record<EngineeringSpecErrorCode, string> = {
  MISSING_PAGE_CONTEXT: 'Page Context Unavailable',
  UNSUPPORTED_CONTENT_TYPE: 'Unsupported Content Type',
  CONFLUENCE_FETCH_FAILED: 'Unable to Refresh Source PRD',
  EMPTY_PRD: 'Empty PRD Content',
  MISSING_API_KEY: 'Gemini API Key Not Configured',
  INVALID_API_KEY: 'Invalid Gemini API Key',
  INVALID_MODEL: 'Invalid Gemini Model Configuration',
  RATE_LIMIT_EXCEEDED: 'Gemini Rate Limit Exceeded',
  AI_TIMEOUT: 'Engineering Specification Generation Timed Out',
  AI_UNAVAILABLE: 'AI Service Unavailable',
  MALFORMED_AI_RESPONSE: 'Malformed AI Output',
  SCHEMA_VALIDATION_FAILED: 'Schema Validation Failed',
  EMPTY_AI_RESPONSE: 'Empty AI Response',
  OVERSIZED_PRD: 'Context Exceeds Processing Limit',
  STORAGE_ERROR: 'Forge Storage Error',
  VERSION_CONFLICT: 'Source PRD Version Changed',
  EXTRACTION_REQUIRED: 'Phase 3 Extraction Required',
  STALE_EXTRACTION: 'Phase 3 Extraction Is Outdated',
  INTELLIGENCE_REQUIRED: 'Phase 4 Requirements Intelligence Required',
  STALE_INTELLIGENCE: 'Phase 4 Intelligence Is Outdated',
  HIGH_SEVERITY_ACKNOWLEDGEMENT_REQUIRED:
    'Unresolved High-Severity Findings Acknowledgement Required',
  SPECIFICATION_NOT_FOUND: 'Engineering Specification Not Found',
  ITEM_NOT_FOUND: 'Specification Item Not Found',
  INVALID_INPUT: 'Invalid Request',
  UNKNOWN_ERROR: 'Engineering Specification Generation Failed',
};

const ALL_EXPANDABLE_BLOCK_IDS = [
  'overview',
  'engineeringObjectives',
  'functionalRequirements',
  'nonFunctionalRequirements',
  'systemComponents',
  'architectureConsiderations',
  'apiRequirements',
  'dataRequirements',
  'businessLogic',
  'securityRequirements',
  'performanceRequirements',
  'errorHandling',
  'integrationRequirements',
  'technicalConstraints',
  'dependencies',
  'engineeringAssumptions',
  'engineeringRisks',
  'openQuestions',
  'engineeringAcceptanceCriteria',
  'implementationConsiderations',
  'clarifications',
  'traceability',
] as const;

type ExpandableBlockId = (typeof ALL_EXPANDABLE_BLOCK_IDS)[number];

const SECTION_CONFIG: Record<
  EngineeringSpecSectionKey,
  {
    title: string;
    tab: SpecViewerTab;
    emptyMessage: string;
  }
> = {
  engineeringObjectives: {
    title: 'Engineering Objectives',
    tab: 'overview',
    emptyMessage: 'No engineering objectives derived.',
  },
  functionalRequirements: {
    title: 'Functional Requirements (Engineering View)',
    tab: 'requirements',
    emptyMessage: 'No functional engineering requirements mapped.',
  },
  nonFunctionalRequirements: {
    title: 'Non-Functional Requirements',
    tab: 'requirements',
    emptyMessage:
      'No explicit non-functional requirements extracted from the PRD.',
  },
  businessLogic: {
    title: 'Business Logic & Rules',
    tab: 'requirements',
    emptyMessage: 'No explicit business rules extracted from the PRD.',
  },
  technicalConstraints: {
    title: 'Technical Constraints',
    tab: 'requirements',
    emptyMessage: 'No explicit technical constraints identified in the PRD.',
  },
  systemComponents: {
    title: 'System Components',
    tab: 'architecture',
    emptyMessage: 'No system components proposed or identified.',
  },
  architectureConsiderations: {
    title: 'Architecture Considerations',
    tab: 'architecture',
    emptyMessage: 'No architecture considerations captured.',
  },
  dependencies: {
    title: 'Technical Dependencies',
    tab: 'architecture',
    emptyMessage: 'No technical dependencies identified.',
  },
  implementationConsiderations: {
    title: 'Implementation Considerations',
    tab: 'architecture',
    emptyMessage: 'No implementation considerations noted.',
  },
  apiRequirements: {
    title: 'API Requirements',
    tab: 'apis',
    emptyMessage: 'No API operations identified for this feature.',
  },
  dataRequirements: {
    title: 'Data Requirements',
    tab: 'data',
    emptyMessage: 'No data entities or data requirements identified.',
  },
  securityRequirements: {
    title: 'Security Requirements',
    tab: 'security',
    emptyMessage: 'No explicit security requirements specified.',
  },
  performanceRequirements: {
    title: 'Performance Requirements',
    tab: 'security',
    emptyMessage: 'No performance requirements or targets specified.',
  },
  errorHandling: {
    title: 'Error Handling',
    tab: 'security',
    emptyMessage: 'No error handling scenarios defined.',
  },
  integrationRequirements: {
    title: 'Integration Requirements',
    tab: 'integrations',
    emptyMessage: 'No external integrations identified in the PRD.',
  },
  engineeringRisks: {
    title: 'Engineering Risks',
    tab: 'risks_questions',
    emptyMessage: 'No engineering risks raised.',
  },
  openQuestions: {
    title: 'Open Engineering Questions',
    tab: 'risks_questions',
    emptyMessage: 'No open engineering questions remaining.',
  },
  engineeringAssumptions: {
    title: 'Engineering Assumptions',
    tab: 'risks_questions',
    emptyMessage: 'No technical assumptions recorded.',
  },
  engineeringAcceptanceCriteria: {
    title: 'Engineering Acceptance Criteria',
    tab: 'acceptance_criteria',
    emptyMessage: 'No engineering acceptance criteria specified.',
  },
};

const SECTION_ORDER_BY_TAB: EngineeringSpecSectionKey[] = [
  'engineeringObjectives',
  'functionalRequirements',
  'nonFunctionalRequirements',
  'businessLogic',
  'technicalConstraints',
  'systemComponents',
  'architectureConsiderations',
  'dependencies',
  'implementationConsiderations',
  'apiRequirements',
  'dataRequirements',
  'securityRequirements',
  'performanceRequirements',
  'errorHandling',
  'integrationRequirements',
  'engineeringRisks',
  'openQuestions',
  'engineeringAssumptions',
  'engineeringAcceptanceCriteria',
];

function buildInitialExpandedMap(): Record<ExpandableBlockId, boolean> {
  const map = {} as Record<ExpandableBlockId, boolean>;
  for (const id of ALL_EXPANDABLE_BLOCK_IDS) {
    map[id] = true;
  }
  return map;
}

export const EngineeringLensSection: React.FC<EngineeringLensSectionProps> = ({
  pageStatus,
  page,
  extractionAnalysis,
  intelligenceAnalysis,
  specification,
  history,
  currentExtractionId,
  currentIntelligenceAnalysisId,
  unresolvedHighSeverityCount,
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
  onUpsertClarification,
  onUpdateReviewStatus,
  onViewVersion,
  onNavigateToRequirement,
  onNavigateToFinding,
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
  const [viewerTab, setViewerTab] = useState<SpecViewerTab>('all');
  const [classificationFilter, setClassificationFilter] = useState<
    'all' | EngineeringEvidenceClassification
  >('all');
  const [acknowledgeRisks, setAcknowledgeRisks] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);
  const [rawJsonMode, setRawJsonMode] = useState<'edited' | 'original'>(
    'edited',
  );
  const { originalSpecification, isLoadingOriginal, originalError } =
    useLazyOriginalSpec({
      lens: 'engineering',
      pageId: page?.id,
      specificationId: specification?.specificationId,
      inlineOriginal: specification?.originalSpecification,
      isRequested: showRawJson && rawJsonMode === 'original',
    });
  const [expandedMap, setExpandedMap] = useState<
    Record<ExpandableBlockId, boolean>
  >(buildInitialExpandedMap);
  const [isApproveDialogOpen, setIsApproveDialogOpen] = useState(false);

  // Executive summary edit state
  const [editingExecSummary, setEditingExecSummary] = useState(false);
  const [execSummaryDraft, setExecSummaryDraft] = useState('');

  // Review notes state
  const [reviewNotesDraft, setReviewNotesDraft] = useState('');

  // Clarification form state
  const [showClarificationForm, setShowClarificationForm] = useState(false);
  const [editingClarificationId, setEditingClarificationId] = useState<
    string | undefined
  >(undefined);
  const [clrTitle, setClrTitle] = useState('');
  const [clrQuestion, setClrQuestion] = useState('');
  const [clrAnswer, setClrAnswer] = useState('');
  const [clrApproval, setClrApproval] =
    useState<ClarificationApprovalStatus>('pending_approval');
  const [clrReqIdsInput, setClrReqIdsInput] = useState('');
  const [clrFindingIdsInput, setClrFindingIdsInput] = useState('');
  const [editingItemIds, setEditingItemIds] = useState<string[]>([]);

  const reviewNotesInputId = useId();
  const execSummaryInputId = useId();
  const clrTitleId = useId();
  const clrQuestionId = useId();
  const clrAnswerId = useId();
  const clrApprovalId = useId();
  const clrReqId = useId();
  const clrFindId = useId();

  const handleItemEditingChange = useCallback(
    (itemId: string, isItemEditing: boolean) => {
      setEditingItemIds((prev) => {
        const exists = prev.includes(itemId);
        if (isItemEditing && !exists) {
          return [...prev, itemId];
        }
        if (!isItemEditing && exists) {
          return prev.filter((id) => id !== itemId);
        }
        return prev;
      });
    },
    [],
  );

  const hasUnsavedDrafts =
    editingExecSummary || showClarificationForm || editingItemIds.length > 0;

  useEffect(() => {
    onUnsavedDraftChange?.(hasUnsavedDrafts);
  }, [hasUnsavedDrafts, onUnsavedDraftChange]);

  useEffect(() => {
    return () => {
      onUnsavedDraftChange?.(false);
    };
  }, [onUnsavedDraftChange]);

  const hasExtraction = Boolean(extractionAnalysis);
  const isExtractionStale = Boolean(
    page &&
    extractionAnalysis &&
    page.version.number !== extractionAnalysis.pageVersion,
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

  const requiresRiskAck = unresolvedHighSeverityCount > 0;
  const canGenerate =
    !isGenerating &&
    !isRefreshingPage &&
    preconditionsMet &&
    (!requiresRiskAck || acknowledgeRisks);

  const activeDoc = specification?.editedSpecification ?? null;

  const editsByKey = useMemo(() => {
    const map = new Map<
      string,
      StoredEngineeringSpecification['itemEdits'][number]
    >();
    if (!specification) {
      return map;
    }
    for (const edit of specification.itemEdits) {
      map.set(`${edit.sectionKey}::${edit.itemId}`, edit);
    }
    return map;
  }, [specification]);

  const decisionsByKey = useMemo(() => {
    const map = new Map<
      string,
      StoredEngineeringSpecification['recommendationDecisions'][number]
    >();
    if (!specification) {
      return map;
    }
    for (const d of specification.recommendationDecisions) {
      map.set(`${d.sectionKey}::${d.itemId}`, d);
    }
    return map;
  }, [specification]);

  const unresolvedIntelligenceCount = useMemo(() => {
    if (!intelligenceAnalysis) {
      return 0;
    }
    return intelligenceAnalysis.findings.filter(
      (f) => f.status === 'open' || f.status === 'accepted',
    ).length;
  }, [intelligenceAnalysis]);

  const setAllExpanded = (expanded: boolean) => {
    const next = {} as Record<ExpandableBlockId, boolean>;
    for (const id of ALL_EXPANDABLE_BLOCK_IDS) {
      next[id] = expanded;
    }
    setExpandedMap(next);
  };

  const toggleBlock = (id: ExpandableBlockId, nextOpen: boolean) => {
    setExpandedMap((prev) => ({
      ...prev,
      [id]: nextOpen,
    }));
  };

  const handleOpenClarificationForm = (existing?: EngineeringClarification) => {
    if (existing) {
      setEditingClarificationId(existing.id);
      setClrTitle(existing.title);
      setClrQuestion(existing.question);
      setClrAnswer(existing.answer);
      setClrApproval(existing.approvalStatus);
      setClrReqIdsInput(existing.relatedRequirementIds.join(', '));
      setClrFindingIdsInput(existing.relatedFindingIds.join(', '));
    } else {
      setEditingClarificationId(undefined);
      setClrTitle('');
      setClrQuestion('');
      setClrAnswer('');
      setClrApproval('pending_approval');
      setClrReqIdsInput('');
      setClrFindingIdsInput('');
    }
    setShowClarificationForm(true);
  };

  const handleSubmitClarification = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!specification) {
      return;
    }
    const reqIds = clrReqIdsInput
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const findIds = clrFindingIdsInput
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const ok = await onUpsertClarification({
      specificationId: specification.specificationId,
      ...(editingClarificationId
        ? { clarificationId: editingClarificationId }
        : {}),
      title: clrTitle,
      question: clrQuestion,
      answer: clrAnswer,
      approvalStatus: clrApproval,
      relatedRequirementIds: reqIds,
      relatedFindingIds: findIds,
    });
    if (ok) {
      setShowClarificationForm(false);
      onNotify?.({
        appearance: 'success',
        title: editingClarificationId
          ? 'Engineering clarification updated'
          : 'Engineering clarification added',
      });
    }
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
    statusAppearance = 'default';
  } else if (isExtractionStale) {
    statusLabel = 'Extraction stale';
    statusAppearance = 'moved';
  } else if (!hasIntelligence) {
    statusLabel = 'Intelligence required';
    statusAppearance = 'default';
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

  const execSummaryEdit = specification
    ? editsByKey.get('executiveSummary::EXECUTIVE_SUMMARY')
    : undefined;

  const tokenSummary = formatTokenUsage(specification?.usage);

  const {
    classificationCounts,
    totalSpecItems,
    railItems,
    totalRecommendations,
    decidedRecommendations,
  } = useMemo(() => {
    const counts: Record<EngineeringEvidenceClassification, number> = {
      confirmed_requirement: 0,
      derived_requirement: 0,
      recommended_approach: 0,
      assumption: 0,
      unresolved_question: 0,
    };
    const perTab: Partial<Record<SpecViewerTab, number>> = {};
    let total = 0;
    let recTotal = 0;
    let recDecided = 0;

    if (activeDoc && specification) {
      for (const sectionKey of SECTION_ORDER_BY_TAB) {
        const items = activeDoc[sectionKey] as EngineeringSpecItemBase[];
        const tabKey = SECTION_CONFIG[sectionKey].tab;
        perTab[tabKey] = (perTab[tabKey] ?? 0) + items.length;
        total += items.length;
        for (const item of items) {
          counts[item.evidenceClassification] =
            (counts[item.evidenceClassification] ?? 0) + 1;
          if (item.evidenceClassification === 'recommended_approach') {
            recTotal += 1;
            const dec = decisionsByKey.get(`${sectionKey}::${item.id}`);
            if (dec && dec.status !== 'pending') {
              recDecided += 1;
            }
          }
        }
      }
    }

    const builtRail: LensSectionRailItem<SpecViewerTab>[] = VIEWER_TAB_DEFS.map(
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

    return {
      classificationCounts: counts,
      totalSpecItems: total,
      railItems: builtRail,
      totalRecommendations: recTotal,
      decidedRecommendations: recDecided,
    };
  }, [activeDoc, decisionsByKey, specification]);

  return (
    <div
      className="ads-eng-lens"
      aria-busy={isGenerating || isLoadingSaved || isSavingMutation}
    >
      <div className="ads-eng-lens__header">
        <div className="ads-eng-lens__title-row">
          {!hideTitleHeader && (
            <h3 className="ads-section-title">Engineering Lens</h3>
          )}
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
          {isSpecStale && (
            <AdsHelpHint
              topic="stale-specifications"
              label="Stale spec"
              onOpenHelpCentre={onOpenHelpCentre}
            />
          )}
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
            disabled={isGenerating || isRefreshingPage || pageStatus === 'loading'}
          >
            {isRefreshingPage ? 'Refreshing...' : 'Refresh Source PRD'}
          </AdsButton>

          {specification ? (
            <AdsButton
              appearance="primary"
              spacing="compact"
              iconBefore="sparkle"
              isLoading={isGenerating}
              onClick={() =>
                onGenerate({
                  forceRegenerate: true,
                  acknowledgeUnresolvedRisks: acknowledgeRisks,
                })
              }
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
              onClick={() =>
                onGenerate({
                  forceRegenerate: false,
                  acknowledgeUnresolvedRisks: acknowledgeRisks,
                })
              }
              disabled={!canGenerate}
            >
              {isGenerating
                ? 'Generating...'
                : 'Generate Engineering Specification'}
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
                : `${unresolvedIntelligenceCount} open (${unresolvedHighSeverityCount} high/crit)`,
            state: !hasIntelligence
              ? 'missing'
              : isIntelligenceStale
                ? 'warning'
                : 'ready',
          },
        ]}
      />

      {/* Conditional Precondition Warnings (only shown when blocked/stale/risk-ack needed) */}
      {(!hasExtraction ||
        isExtractionStale ||
        !hasIntelligence ||
        isIntelligenceStale ||
        (preconditionsMet && requiresRiskAck)) && (
        <div className="ads-tl-alerts">

        {!hasExtraction && (
          <AdsSectionMessage
            appearance="warning"
            title="Complete Requirements Extraction First"
          >
            Run <strong>Analyse PRD</strong> in the Requirements Extraction
            section to generate the structured Phase 3 baseline before creating
            an Engineering Specification.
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
            Run <strong>Analyse Requirements</strong> in the Requirements
            Intelligence section so gaps, conflicts, and risks inform the
            Engineering Specification.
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
              The saved Phase 4 analysis does not match the current Phase 3
              extraction and PRD version. Click <strong>Re-analyse</strong> in
              Requirements Intelligence before generating.
            </AdsSectionMessage>
          )}

        {preconditionsMet && requiresRiskAck && (
          <AdsSectionMessage
            appearance="warning"
            title={`${unresolvedHighSeverityCount} Critical/High-Severity Finding${unresolvedHighSeverityCount === 1 ? '' : 's'
              } Remain Unresolved`}
            role="region"
          >
            <p>
              You may still generate or regenerate a draft Engineering
              Specification, provided you explicitly acknowledge that these
              unresolved issues will remain open engineering questions and risks.
            </p>
            <label className="ads-checkbox-row">
              <input
                type="checkbox"
                checked={acknowledgeRisks}
                onChange={(e) => setAcknowledgeRisks(e.target.checked)}
              />
              <span>
                I acknowledge that unresolved critical/high-severity findings
                will remain open engineering questions and risks in this
                specification.
              </span>
            </label>
          </AdsSectionMessage>
        )}
        </div>
      )}

      {isGenerating && (
        <AdsAiProcessingPanel
          title={
            isRetrying
              ? 'Retrying Engineering Specification generation'
              : specification
                ? 'Refreshing Engineering Specification'
                : 'Generating Engineering Specification'
          }
          subtitle="Synthesizing confirmed requirements, intelligence findings, and approved clarifications into traceable engineering sections."
          backendStatus={jobStatus === 'idle' ? 'running' : jobStatus}
          stages={ENGINEERING_PROCESSING_STAGES}
          startedAt={jobStartedAt}
          isRetrying={isRetrying}
          isPollDegraded={isPollDegraded}
          preservedNote={
            specification
              ? `Your previously saved Engineering Specification (v${specification.pageVersion}) and edits remain preserved below until this run completes.`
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
          title={ERROR_TITLES[error.code]}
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
                      acknowledgeUnresolvedRisks: acknowledgeRisks,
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
              Your previously saved Engineering Specification (v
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
          label="Checking saved Engineering Specification..."
          description="Looking up previously saved specifications, user edits, and decisions in Forge storage."
          rows={2}
        />
      )}

      {!isGenerating && !isLoadingSaved && !specification && preconditionsMet && (
        <AdsEmptyState
          illustration="engineering-spec"
          heading="Ready to generate Engineering Specification"
          description="Generate a traceable technical specification grounded in your extracted requirements and intelligence findings."
          primaryAction={
            <AdsButton
              appearance="primary"
              iconBefore="sparkle"
              disabled={!canGenerate}
              onClick={() =>
                onGenerate({
                  forceRegenerate: false,
                  acknowledgeUnresolvedRisks: acknowledgeRisks,
                })
              }
            >
              Generate Engineering Specification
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
                <strong>Previous Engineering Specification preserved</strong> ·
                Showing saved specification from Confluence{' '}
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
              title={`Viewing Archived Specification Snapshot (${specification.specificationId})`}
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
              Historical snapshots preserve both the AI-generated baseline and
              all user edits made to that version.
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
                  onClick={() =>
                    onGenerate({
                      forceRegenerate: true,
                      acknowledgeUnresolvedRisks: acknowledgeRisks,
                    })
                  }
                >
                  Regenerate Specification
                </AdsButton>
              }
            >
              This Engineering Specification was generated for page{' '}
              <code>v{specification.pageVersion}</code> (extraction{' '}
              <code>{specification.extractionId}</code>, intelligence{' '}
              <code>{specification.intelligenceAnalysisId}</code>). Your saved
              specification and edits remain intact—click{' '}
              <strong>Regenerate Specification</strong> once upstream steps are
              updated to produce a new versioned draft.
            </AdsSectionMessage>
          )}

          {/* Compact Human Review & Approval Bar */}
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
                {specification.clarifications.length} clarifications
              </span>
            </div>

            {!viewingHistoricalVersion && (
              <div className="ads-tl-review-bar__controls">
                <label htmlFor={reviewNotesInputId} className="ads-sr-only">
                  Optional review note
                </label>
                <input
                  id={reviewNotesInputId}
                  type="text"
                  className="ads-input ads-tl-review-bar__input"
                  maxLength={500}
                  placeholder="Optional review note..."
                  value={reviewNotesDraft}
                  onChange={(e) => setReviewNotesDraft(e.target.value)}
                />
                <AdsButton
                  appearance="default"
                  spacing="compact"
                  disabled={
                    isSavingMutation ||
                    specification.review.status === 'in_review'
                  }
                  onClick={() =>
                    void onUpdateReviewStatus({
                      specificationId: specification.specificationId,
                      status: 'in_review',
                      ...(reviewNotesDraft.trim()
                        ? { reviewNotes: reviewNotesDraft.trim() }
                        : {}),
                    }).then((ok) => {
                      if (ok) {
                        onNotify?.({
                          appearance: 'info',
                          title: 'Specification marked In Review',
                        });
                      }
                    })
                  }
                >
                  Mark In Review
                </AdsButton>
                <AdsButton
                  appearance="primary"
                  spacing="compact"
                  disabled={
                    isSavingMutation ||
                    specification.review.status === 'approved'
                  }
                  onClick={() => setIsApproveDialogOpen(true)}
                >
                  {specification.review.status === 'approved'
                    ? 'Approved ✓'
                    : 'Approve'}
                </AdsButton>
                {specification.review.status !== 'draft' && (
                  <AdsButton
                    appearance="subtle"
                    spacing="compact"
                    disabled={isSavingMutation}
                    onClick={() =>
                      void onUpdateReviewStatus({
                        specificationId: specification.specificationId,
                        status: 'draft',
                      }).then((ok) => {
                        if (ok) {
                          onNotify?.({
                            appearance: 'info',
                            title: 'Specification returned to Draft',
                          });
                        }
                      })
                    }
                  >
                    Draft
                  </AdsButton>
                )}
              </div>
            )}
          </div>

          {showRawJson && (
            <div className="ads-raw-panel">
              <div className="ads-raw-panel__head">
                <strong>
                  Raw Validated Engineering Specification JSON (
                  {rawJsonMode === 'edited'
                    ? 'Current Working Draft'
                    : 'Original AI Baseline'}
                  )
                </strong>
                <div className="ads-button-row">
                  <AdsButton
                    appearance={rawJsonMode === 'edited' ? 'default' : 'subtle'}
                    spacing="compact"
                    isSelected={rawJsonMode === 'edited'}
                    onClick={() => setRawJsonMode('edited')}
                  >
                    Working Draft
                  </AdsButton>
                  <AdsButton
                    appearance={
                      rawJsonMode === 'original' ? 'default' : 'subtle'
                    }
                    spacing="compact"
                    isSelected={rawJsonMode === 'original'}
                    onClick={() => setRawJsonMode('original')}
                  >
                    Original AI Baseline
                  </AdsButton>
                </div>
              </div>
              <pre className="ads-code-block">
                <code>
                  {rawJsonMode === 'edited'
                    ? JSON.stringify(specification.editedSpecification, null, 2)
                    : isLoadingOriginal
                      ? 'Loading Original AI Baseline…'
                      : originalError
                        ? originalError
                        : JSON.stringify(originalSpecification ?? null, null, 2)}
                </code>
              </pre>
            </div>
          )}

          {/* Interactive Evidence Legend & Classification Filter */}
          <LensClassificationLegend
            selected={classificationFilter}
            onSelect={setClassificationFilter}
            counts={classificationCounts}
            totalCount={totalSpecItems}
            onExpandAll={() => setAllExpanded(true)}
            onCollapseAll={() => setAllExpanded(false)}
          />

          {/* 2-Column Spec Workspace: Sticky Section Outline Rail + Content */}
          <div className="ads-tl-workspace">
            <LensSectionRail<SpecViewerTab>
              items={railItems}
              selectedId={viewerTab}
              onSelect={setViewerTab}
              ariaLabel="Engineering Specification sections"
              progress={
                totalRecommendations > 0
                  ? {
                      completed: decidedRecommendations,
                      total: totalRecommendations,
                      label: 'recs decided',
                    }
                  : null
              }
            />

          <div className="ads-disclosure-stack ads-tl-canvas">
            {/* Overview Block */}
            {(viewerTab === 'all' || viewerTab === 'overview') && (
              <details
                className="ads-disclosure"
                open={expandedMap.overview}
                onToggle={(e) =>
                  toggleBlock('overview', e.currentTarget.open)
                }
              >
                <summary className="ads-disclosure__summary">
                  <span className="ads-disclosure__title-wrap">
                    <span className="ads-disclosure__title">
                      Engineering Overview &amp; Executive Summary
                    </span>
                  </span>
                  <span className="ads-disclosure__badge">
                    {execSummaryEdit ? 'Edited' : 'Overview'}
                  </span>
                </summary>
                <div className="ads-disclosure__body">
                  {editingExecSummary && !viewingHistoricalVersion ? (
                    <form
                      className="ads-edit-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void onEditItem({
                          specificationId: specification.specificationId,
                          sectionKey: 'executiveSummary',
                          itemId: 'EXECUTIVE_SUMMARY',
                          title: 'Executive Summary',
                          description: execSummaryDraft,
                        }).then((ok) => {
                          if (ok) {
                            setEditingExecSummary(false);
                            onNotify?.({
                              appearance: 'success',
                              title: 'Executive summary updated',
                            });
                          }
                        });
                      }}
                    >
                      <div className="ads-field">
                        <label
                          htmlFor={execSummaryInputId}
                          className="ads-field__label"
                        >
                          Executive Summary
                        </label>
                        <textarea
                          id={execSummaryInputId}
                          className="ads-textarea"
                          required
                          rows={4}
                          maxLength={4000}
                          value={execSummaryDraft}
                          onChange={(e) => setExecSummaryDraft(e.target.value)}
                        />
                      </div>
                      <div className="ads-button-row">
                        <AdsButton
                          type="submit"
                          appearance="primary"
                          spacing="compact"
                          isLoading={isSavingMutation}
                        >
                          Save Summary
                        </AdsButton>
                        {execSummaryEdit && (
                          <AdsButton
                            appearance="default"
                            spacing="compact"
                            disabled={isSavingMutation}
                            onClick={() =>
                              void onEditItem({
                                specificationId: specification.specificationId,
                                sectionKey: 'executiveSummary',
                                itemId: 'EXECUTIVE_SUMMARY',
                                title: 'Executive Summary',
                                description:
                                  execSummaryEdit.originalDescription,
                                resetToOriginal: true,
                              }).then((ok) => {
                                if (ok) {
                                  setEditingExecSummary(false);
                                  onNotify?.({
                                    appearance: 'info',
                                    title:
                                      'Executive summary reset to AI baseline',
                                  });
                                }
                              })
                            }
                          >
                            Reset to Original AI
                          </AdsButton>
                        )}
                        <AdsButton
                          appearance="subtle"
                          spacing="compact"
                          onClick={() => setEditingExecSummary(false)}
                        >
                          Cancel
                        </AdsButton>
                      </div>
                    </form>
                  ) : (
                    <div className="ads-stack-sm">
                      <p className="ads-prose">{activeDoc.executiveSummary}</p>
                      {!viewingHistoricalVersion && (
                        <div>
                          <AdsButton
                            appearance="link"
                            spacing="compact"
                            iconBefore="edit"
                            onClick={() => {
                              setExecSummaryDraft(activeDoc.executiveSummary);
                              setEditingExecSummary(true);
                            }}
                          >
                            Edit Executive Summary
                          </AdsButton>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="ads-detail-columns">
                    <div className="ads-detail-block">
                      <div className="ads-detail-block__label">
                        Product Behaviour to Implement
                      </div>
                      {activeDoc.engineeringOverview.productBehaviourToImplement
                        .length > 0 ? (
                        <ul className="ads-bullet-list">
                          {activeDoc.engineeringOverview.productBehaviourToImplement.map(
                            (b, i) => (
                              <li key={`${i}-${b.slice(0, 18)}`}>{b}</li>
                            ),
                          )}
                        </ul>
                      ) : (
                        <p className="ads-muted-empty">None listed.</p>
                      )}
                    </div>

                    <div className="ads-detail-block">
                      <div className="ads-detail-block__label">
                        Major Engineering Considerations
                      </div>
                      {activeDoc.engineeringOverview
                        .majorEngineeringConsiderations.length > 0 ? (
                        <ul className="ads-bullet-list">
                          {activeDoc.engineeringOverview.majorEngineeringConsiderations.map(
                            (c, i) => (
                              <li key={`${i}-${c.slice(0, 18)}`}>{c}</li>
                            ),
                          )}
                        </ul>
                      ) : (
                        <p className="ads-muted-empty">None listed.</p>
                      )}
                    </div>

                    <div className="ads-detail-block ads-detail-block--highlight">
                      <div className="ads-detail-block__label">
                        Known Technical Unknowns
                      </div>
                      {activeDoc.engineeringOverview.knownTechnicalUnknowns
                        .length > 0 ? (
                        <ul className="ads-bullet-list">
                          {activeDoc.engineeringOverview.knownTechnicalUnknowns.map(
                            (u, i) => (
                              <li key={`${i}-${u.slice(0, 18)}`}>{u}</li>
                            ),
                          )}
                        </ul>
                      ) : (
                        <p className="ads-muted-empty">
                          No technical unknowns listed.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </details>
            )}

            {/* Dynamic 19 Specification Sections */}
            {SECTION_ORDER_BY_TAB.map((sectionKey) => {
              const cfg = SECTION_CONFIG[sectionKey];
              if (viewerTab !== 'all' && viewerTab !== cfg.tab) {
                return null;
              }
              const rawItems = activeDoc[
                sectionKey
              ] as EngineeringSpecItemBase[];
              const visibleItems =
                classificationFilter === 'all'
                  ? rawItems
                  : rawItems.filter(
                    (item) =>
                      item.evidenceClassification === classificationFilter,
                  );

              return (
                <details
                  key={sectionKey}
                  className="ads-disclosure"
                  open={expandedMap[sectionKey]}
                  onToggle={(e) =>
                    toggleBlock(sectionKey, e.currentTarget.open)
                  }
                >
                  <summary className="ads-disclosure__summary">
                    <span className="ads-disclosure__title-wrap">
                      <span className="ads-disclosure__title">{cfg.title}</span>
                    </span>
                    <span className="ads-disclosure__badge">
                      {visibleItems.length}
                      {classificationFilter !== 'all' &&
                        rawItems.length !== visibleItems.length
                        ? ` / ${rawItems.length}`
                        : ''}
                    </span>
                  </summary>
                  <div className="ads-disclosure__body">
                    {visibleItems.length === 0 ? (
                      <p className="ads-muted-empty">
                        {rawItems.length === 0
                          ? cfg.emptyMessage
                          : 'No items in this section match the selected evidence classification filter.'}
                      </p>
                    ) : (
                      <div className="ads-item-list">
                        {visibleItems.map((item) => (
                          <EngineeringSpecItemCard
                            key={item.id}
                            sectionKey={sectionKey}
                            item={item}
                            specificationId={specification.specificationId}
                            editRecord={editsByKey.get(
                              `${sectionKey}::${item.id}`,
                            )}
                            decisionRecord={decisionsByKey.get(
                              `${sectionKey}::${item.id}`,
                            )}
                            isReadOnly={viewingHistoricalVersion}
                            isSavingMutation={isSavingMutation}
                            onNavigateToRequirement={onNavigateToRequirement}
                            onNavigateToFinding={onNavigateToFinding}
                            onEditItem={onEditItem}
                            onDecideRecommendation={onDecideRecommendation}
                            onEditingStateChange={handleItemEditingChange}
                            onNotify={onNotify}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </details>
              );
            })}

            {/* Engineering Clarifications Section */}
            {(viewerTab === 'all' ||
              viewerTab === 'acceptance_criteria' ||
              viewerTab === 'risks_questions') && (
                <details
                  className="ads-disclosure"
                  open={expandedMap.clarifications}
                  onToggle={(e) =>
                    toggleBlock('clarifications', e.currentTarget.open)
                  }
                >
                  <summary className="ads-disclosure__summary">
                    <span className="ads-disclosure__title-wrap">
                      <span className="ads-disclosure__title">
                        User-Supplied Engineering Clarifications
                      </span>
                    </span>
                    <span className="ads-disclosure__badge">
                      {specification.clarifications.length}
                    </span>
                  </summary>
                  <div className="ads-disclosure__body">
                    <div className="ads-clarifications-head">
                      <p className="ads-prose">
                        Record explicit engineering clarifications and mark them{' '}
                        <strong>Approved</strong> to carry them forward as
                        confirmed inputs on regeneration.
                      </p>
                      {!viewingHistoricalVersion && (
                        <AdsButton
                          appearance="default"
                          spacing="compact"
                          iconBefore="edit"
                          onClick={() => handleOpenClarificationForm()}
                        >
                          Add Engineering Clarification
                        </AdsButton>
                      )}
                    </div>

                    {showClarificationForm && !viewingHistoricalVersion && (
                      <form
                        className="ads-edit-form"
                        onSubmit={(e) => void handleSubmitClarification(e)}
                      >
                        <div className="ads-field">
                          <label
                            htmlFor={clrTitleId}
                            className="ads-field__label"
                          >
                            Clarification Title
                          </label>
                          <input
                            id={clrTitleId}
                            type="text"
                            className="ads-input"
                            required
                            maxLength={240}
                            placeholder="e.g., Supported ticket notification channels"
                            value={clrTitle}
                            onChange={(e) => setClrTitle(e.target.value)}
                          />
                        </div>
                        <div className="ads-field">
                          <label
                            htmlFor={clrQuestionId}
                            className="ads-field__label"
                          >
                            Engineering Question
                          </label>
                          <textarea
                            id={clrQuestionId}
                            className="ads-textarea"
                            required
                            rows={2}
                            maxLength={1000}
                            placeholder="Which notification channels must MVP support?"
                            value={clrQuestion}
                            onChange={(e) => setClrQuestion(e.target.value)}
                          />
                        </div>
                        <div className="ads-field">
                          <label
                            htmlFor={clrAnswerId}
                            className="ads-field__label"
                          >
                            Agreed Clarification / Decision
                          </label>
                          <textarea
                            id={clrAnswerId}
                            className="ads-textarea"
                            required
                            rows={2}
                            maxLength={3000}
                            placeholder="Support in-app notifications and email alerts for ticket status updates."
                            value={clrAnswer}
                            onChange={(e) => setClrAnswer(e.target.value)}
                          />
                        </div>
                        <div className="ads-clarification-form-row">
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
                              <option value="pending_approval">
                                Pending Approval
                              </option>
                              <option value="approved">
                                Approved Clarification
                              </option>
                              <option value="rejected">Rejected</option>
                            </select>
                          </div>
                          <div className="ads-field">
                            <label
                              htmlFor={clrReqId}
                              className="ads-field__label"
                            >
                              Related Requirement IDs (comma-separated)
                            </label>
                            <input
                              id={clrReqId}
                              type="text"
                              className="ads-input"
                              placeholder="REQ-F-001, REQ-NF-001"
                              value={clrReqIdsInput}
                              onChange={(e) => setClrReqIdsInput(e.target.value)}
                            />
                          </div>
                          <div className="ads-field">
                            <label
                              htmlFor={clrFindId}
                              className="ads-field__label"
                            >
                              Related Finding IDs (comma-separated)
                            </label>
                            <input
                              id={clrFindId}
                              type="text"
                              className="ads-input"
                              placeholder="FIND-001"
                              value={clrFindingIdsInput}
                              onChange={(e) =>
                                setClrFindingIdsInput(e.target.value)
                              }
                            />
                          </div>
                        </div>
                        <div className="ads-button-row">
                          <AdsButton
                            type="submit"
                            appearance="primary"
                            spacing="compact"
                            isLoading={isSavingMutation}
                          >
                            {isSavingMutation
                              ? 'Saving...'
                              : editingClarificationId
                                ? 'Update Clarification'
                                : 'Save Clarification'}
                          </AdsButton>
                          <AdsButton
                            appearance="subtle"
                            spacing="compact"
                            onClick={() => setShowClarificationForm(false)}
                          >
                            Cancel
                          </AdsButton>
                        </div>
                      </form>
                    )}

                    {specification.clarifications.length === 0 ? (
                      <p className="ads-muted-empty">
                        No engineering clarifications recorded yet.
                      </p>
                    ) : (
                      <div className="ads-item-list">
                        {specification.clarifications.map((clr) => {
                          const clrMeta = getClarificationStatusPresentation(
                            clr.approvalStatus,
                          );
                          return (
                            <article key={clr.id} className="ads-spec-card">
                              <div className="ads-item-row__header">
                                <div className="ads-item-row__title-group">
                                  <code className="ads-id-tag">{clr.id}</code>
                                  <h4 className="ads-item-row__title">
                                    {clr.title}
                                  </h4>
                                </div>
                                <AdsLozenge
                                  appearance={clrMeta.appearance}
                                  icon={clrMeta.icon}
                                >
                                  {clrMeta.label}
                                </AdsLozenge>
                              </div>
                              <p className="ads-item-row__description">
                                <strong>Question:</strong> {clr.question}
                              </p>
                              <p className="ads-item-row__description">
                                <strong>Clarification:</strong> {clr.answer}
                              </p>
                              <div className="ads-spec-card__traceability">
                                <div className="ads-spec-card__links">
                                  {clr.relatedRequirementIds.map((reqId) => (
                                    <button
                                      key={reqId}
                                      type="button"
                                      className="ads-ref-chip"
                                      onClick={() =>
                                        onNavigateToRequirement(reqId)
                                      }
                                    >
                                      {reqId} ↗
                                    </button>
                                  ))}
                                  {clr.relatedFindingIds.map((findId) => (
                                    <button
                                      key={findId}
                                      type="button"
                                      className="ads-ref-chip ads-ref-chip--finding"
                                      onClick={() => onNavigateToFinding(findId)}
                                    >
                                      {findId} ↗
                                    </button>
                                  ))}
                                </div>
                                {!viewingHistoricalVersion && (
                                  <AdsButton
                                    appearance="link"
                                    spacing="compact"
                                    iconBefore="edit"
                                    onClick={() =>
                                      handleOpenClarificationForm(clr)
                                    }
                                  >
                                    Edit Clarification
                                  </AdsButton>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </details>
              )}

            {/* Requirement Traceability Matrix */}
            {(viewerTab === 'all' || viewerTab === 'traceability') && (
              <details
                className="ads-disclosure"
                open={expandedMap.traceability}
                onToggle={(e) =>
                  toggleBlock('traceability', e.currentTarget.open)
                }
              >
                <summary className="ads-disclosure__summary">
                  <span className="ads-disclosure__title-wrap">
                    <span className="ads-disclosure__title">
                      Requirement Traceability &amp; Coverage
                    </span>
                  </span>
                  <span className="ads-disclosure__badge">
                    {activeDoc.traceabilitySummary.totalRequirements}
                  </span>
                </summary>
                <div className="ads-disclosure__body">
                  <div className="ads-kpi-strip">
                    <div className="ads-kpi">
                      <span className="ads-kpi__value">
                        {activeDoc.traceabilitySummary.totalRequirements}
                      </span>
                      <span className="ads-kpi__label">Total Reqs</span>
                    </div>
                    <div className="ads-kpi ads-kpi--success">
                      <span className="ads-kpi__value">
                        {activeDoc.traceabilitySummary.fullyAddressed}
                      </span>
                      <span className="ads-kpi__label">Fully Addressed</span>
                    </div>
                    <div className="ads-kpi ads-kpi--warning">
                      <span className="ads-kpi__value">
                        {activeDoc.traceabilitySummary.partiallyAddressed}
                      </span>
                      <span className="ads-kpi__label">
                        Partially Addressed
                      </span>
                    </div>
                    <div className="ads-kpi ads-kpi--danger">
                      <span className="ads-kpi__value">
                        {activeDoc.traceabilitySummary.requiresClarification}
                      </span>
                      <span className="ads-kpi__label">
                        Needs Clarification
                      </span>
                    </div>
                    <div className="ads-kpi">
                      <span className="ads-kpi__value">
                        {activeDoc.traceabilitySummary.notApplicable}
                      </span>
                      <span className="ads-kpi__label">N/A</span>
                    </div>
                  </div>

                  {activeDoc.requirementTraceability.length === 0 ? (
                    <p className="ads-muted-empty">
                      No Phase 3 requirements available to map.
                    </p>
                  ) : (
                    <div
                      className="ads-table-wrap"
                      role="region"
                      tabIndex={0}
                      aria-label="Requirement traceability matrix"
                    >
                      <table className="ads-table">
                        <thead>
                          <tr>
                            <th>Phase 3 Requirement</th>
                            <th>Engineering Spec Items</th>
                            <th>Related Findings</th>
                            <th>Classifications</th>
                            <th>Coverage</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeDoc.requirementTraceability.map((row) => {
                            const coverageMeta = getCoverageStatusPresentation(
                              row.coverageStatus,
                            );
                            return (
                              <tr key={row.originalRequirementId}>
                                <td>
                                  <button
                                    type="button"
                                    className="ads-ref-chip"
                                    onClick={() =>
                                      onNavigateToRequirement(
                                        row.originalRequirementId,
                                      )
                                    }
                                  >
                                    {row.originalRequirementId} ↗
                                  </button>
                                  <div className="ads-trace-title">
                                    {row.originalRequirementTitle}
                                  </div>
                                </td>
                                <td>
                                  {row.engineeringItemIds.length > 0 ? (
                                    <div className="ads-trace-chips">
                                      {row.engineeringItemIds.map((itemId) => (
                                        <code
                                          key={itemId}
                                          className="ads-id-tag"
                                        >
                                          {itemId}
                                        </code>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="ads-muted-empty">
                                      Unmapped
                                    </span>
                                  )}
                                </td>
                                <td>
                                  {row.relatedFindingIds.length > 0 ? (
                                    <div className="ads-trace-chips">
                                      {row.relatedFindingIds.map((findId) => (
                                        <button
                                          key={findId}
                                          type="button"
                                          className="ads-ref-chip ads-ref-chip--finding"
                                          onClick={() =>
                                            onNavigateToFinding(findId)
                                          }
                                        >
                                          {findId} ↗
                                        </button>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="ads-muted-empty">None</span>
                                  )}
                                </td>
                                <td>
                                  <div className="ads-trace-chips">
                                    {row.evidenceClassifications.map((cls) => {
                                      const clsMeta =
                                        getClassificationPresentation(cls);
                                      return (
                                        <AdsLozenge
                                          key={cls}
                                          appearance={clsMeta.appearance}
                                        >
                                          {clsMeta.label}
                                        </AdsLozenge>
                                      );
                                    })}
                                  </div>
                                </td>
                                <td>
                                  <AdsLozenge
                                    appearance={coverageMeta.appearance}
                                    icon={coverageMeta.icon}
                                  >
                                    {coverageMeta.label}
                                  </AdsLozenge>
                                  {row.coverageNotes && (
                                    <div className="ads-trace-note">
                                      {row.coverageNotes}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </details>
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
                      : eligibilityLabel(
                          publicationEligibility?.eligible ?? false,
                        )
              }
              defaultOpen={false}
            >
              <EngineeringPublishingPanel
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

            {/* Version History */}
            {history.length > 0 && (
              <AdsDisclosure
                title={`Engineering Specification History (${history.length} saved ${history.length === 1 ? 'version' : 'versions'})`}
              >
                <div className="ads-history-list">
                  {history.map((entry) => {
                    const isCurrentViewed =
                      entry.specificationId === specification.specificationId;
                    const histMeta = getReviewStatusPresentation(
                      entry.reviewStatus,
                    );
                    return (
                      <div
                        key={entry.specificationId}
                        className="ads-history-row"
                      >
                        <div className="ads-history-row__meta">
                          <code>{entry.specificationId}</code>
                          <AdsLozenge appearance="default">
                            v{entry.pageVersion}
                          </AdsLozenge>
                          <AdsLozenge
                            appearance={histMeta.appearance}
                            icon={histMeta.icon}
                          >
                            {histMeta.label}
                          </AdsLozenge>
                          <span>{formatTimestamp(entry.lastUpdatedAt)}</span>
                          <span className="ads-text-subtle">
                            {entry.editCount} edits ·{' '}
                            {entry.acceptedRecommendationsCount} accepted ·{' '}
                            {entry.rejectedRecommendationsCount} rejected ·{' '}
                            {entry.clarificationsCount} clarifications
                          </span>
                        </div>
                        <AdsButton
                          appearance={isCurrentViewed ? 'subtle' : 'link'}
                          spacing="compact"
                          disabled={isCurrentViewed}
                          onClick={() => onViewVersion(entry.specificationId)}
                        >
                          {isCurrentViewed ? 'Viewing' : 'View Snapshot'}
                        </AdsButton>
                      </div>
                    );
                  })}
                </div>
              </AdsDisclosure>
            )}

            <AdsMetadataStrip
              collapsible={true}
              summaryLabel={`Specification Metadata (${specification.specificationId})`}
              defaultExpanded={false}
              items={[
                {
                  label: 'Spec ID',
                  value: specification.specificationId,
                  isCode: true,
                },
                { label: 'Provider', value: specification.provider, isCode: true },
                { label: 'Model', value: specification.model, isCode: true },
                {
                  label: 'Source Version',
                  value: `v${specification.pageVersion}`,
                  isCode: true,
                },
                {
                  label: 'Extraction',
                  value: specification.extractionId,
                  isCode: true,
                },
                {
                  label: 'Intelligence',
                  value: specification.intelligenceAnalysisId,
                  isCode: true,
                },
                {
                  label: 'Schema',
                  value: `v${specification.schemaVersion}`,
                  isCode: true,
                },
                ...(formatTimestamp(specification.generatedAt)
                  ? [
                      {
                        label: 'Generated',
                        value: formatTimestamp(specification.generatedAt),
                      },
                    ]
                  : []),
                ...(formatTimestamp(specification.lastUpdatedAt)
                  ? [
                      {
                        label: 'Last Updated',
                        value: formatTimestamp(specification.lastUpdatedAt),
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

      {/* Confirmation dialog for approving specification */}
      {specification && (
        <AdsConfirmDialog
          isOpen={isApproveDialogOpen}
          title="Approve Engineering Specification"
          description="Approving marks this Engineering Specification ready to publish as a Confluence child page."
          confirmLabel="Approve Specification"
          confirmAppearance="primary"
          isBusy={isSavingMutation}
          onConfirm={() => {
            void onUpdateReviewStatus({
              specificationId: specification.specificationId,
              status: 'approved',
              ...(reviewNotesDraft.trim()
                ? { reviewNotes: reviewNotesDraft.trim() }
                : {}),
            }).then((ok) => {
              setIsApproveDialogOpen(false);
              if (ok) {
                onNotify?.({
                  appearance: 'success',
                  title: 'Engineering Specification approved',
                  description: 'You can now publish this specification to Confluence.',
                });
              }
            });
          }}
          onCancel={() => setIsApproveDialogOpen(false)}
        >
          <dl className="ads-dialog-kv">
            <div>
              <dt>Specification ID</dt>
              <dd>
                <code>{specification.specificationId}</code>
              </dd>
            </div>
            <div>
              <dt>Source PRD Version</dt>
              <dd>
                <code>v{specification.pageVersion}</code>
              </dd>
            </div>
            <div>
              <dt>Human Edits &amp; Clarifications</dt>
              <dd>
                {specification.itemEdits.length} edited item
                {specification.itemEdits.length === 1 ? '' : 's'} ·{' '}
                {specification.recommendationDecisions.length} recommendation
                decision
                {specification.recommendationDecisions.length === 1
                  ? ''
                  : 's'}{' '}
                · {specification.clarifications.length} clarification
                {specification.clarifications.length === 1 ? '' : 's'}
              </dd>
            </div>
            {reviewNotesDraft.trim() && (
              <div>
                <dt>Review Note</dt>
                <dd>{reviewNotesDraft.trim()}</dd>
              </div>
            )}
          </dl>
          {unresolvedHighSeverityCount > 0 && (
            <AdsSectionMessage appearance="warning" role="note">
              {unresolvedHighSeverityCount} high/critical intelligence finding
              {unresolvedHighSeverityCount === 1 ? ' remains' : 's remain'}{' '}
              unresolved and will be included as open questions/risks in the
              approved specification.
            </AdsSectionMessage>
          )}
        </AdsConfirmDialog>
      )}
    </div>
  );
};

function eligibilityLabel(eligible: boolean): string {
  return eligible ? 'Eligible' : 'Not Eligible';
}
