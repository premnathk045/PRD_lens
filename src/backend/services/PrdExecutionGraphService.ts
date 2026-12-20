import type {
  ClarificationApprovalStatus,
  ConfluencePageData,
  ConfluencePublicationRecord,
  ConfluencePublicationStatus,
  DeliveryPlanDocument,
  DeliveryWorkItem,
  DesignSpecSectionKey,
  EngineeringEvidenceClassification,
  EngineeringReviewStatus,
  EngineeringSpecItemBase,
  EngineeringSpecSectionKey,
  ExecutionGraphEdge,
  ExecutionGraphEdgeConfidence,
  ExecutionGraphEdgeRelation,
  ExecutionGraphGroup,
  ExecutionGraphGroupId,
  ExecutionGraphNode,
  ExecutionGraphNodeStatus,
  ExecutionGraphNodeTone,
  ExecutionGraphSourceChangeSummary,
  ExecutionGraphStageHealth,
  ExecutionGraphStageId,
  ExecutionGraphSummaryMetrics,
  ExecutionGraphUnavailableStage,
  PrdExecutionGraph,
  QaSpecSectionKey,
  RecommendationDecisionStatus,
  RequirementJiraCoverageEntry,
  RequirementJiraCoverageState,
  JiraChangeImpactProposal,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredJiraChangeImpactSnapshot,
  StoredJiraIssueMappingRecord,
  StoredJiraProjectAssociation,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
  TeamLensId,
  WorkflowFreshnessStatus,
} from '../types/index';
import { deriveExtractionId } from '../ai/services/RequirementsIntelligenceService';
import {
  analysisRepository,
  type AnalysisRepository,
} from '../repositories/analysisRepository';
import {
  confluencePublicationRepository,
  type ConfluencePublicationRepository,
} from '../repositories/ConfluencePublicationRepository';
import {
  deliveryPlanRepository,
  type DeliveryPlanRepository,
} from '../repositories/DeliveryPlanRepository';
import {
  designSpecificationRepository,
  type DesignSpecificationRepository,
} from '../repositories/DesignSpecificationRepository';
import {
  engineeringSpecificationRepository,
  type EngineeringSpecificationRepository,
} from '../repositories/EngineeringSpecificationRepository';
import {
  jiraIssueMappingRepository,
  type JiraIssueMappingRepository,
} from '../repositories/JiraIssueMappingRepository';
import {
  jiraProjectRepository,
  type JiraProjectRepository,
} from '../repositories/JiraProjectRepository';
import {
  jiraSyncRepository,
  type JiraSyncRepository,
} from '../repositories/JiraSyncRepository';
import {
  qaSpecificationRepository,
  type QaSpecificationRepository,
} from '../repositories/QaSpecificationRepository';
import {
  requirementsIntelligenceRepository,
  type RequirementsIntelligenceRepository,
} from '../repositories/RequirementsIntelligenceRepository';
import {
  detectSourceChangesAgainstPlan,
  isJiraIssueActiveOrTerminal,
} from './ChangeImpactService';
import { computeTraceabilitySnapshot } from './TraceabilityService';

const ENGINEERING_SECTION_KEYS: readonly EngineeringSpecSectionKey[] = [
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
];

const DESIGN_SECTION_KEYS: readonly DesignSpecSectionKey[] = [
  'userJourneys',
  'screenRequirements',
  'uiStatesAndInteractions',
  'uxAndAccessibilityConsiderations',
  'designDependencies',
  'openDesignQuestions',
];

const QA_SECTION_KEYS: readonly QaSpecSectionKey[] = [
  'acceptanceCriteria',
  'functionalTestScenarios',
  'edgeCasesAndNegativeTests',
  'validationAndErrorHandling',
  'nonFunctionalTesting',
  'regressionTesting',
  'openQaQuestions',
];

const UNREPRESENTABLE_RELATIONSHIPS: readonly string[] = [
  'Direct Design item to QA item links are not persisted; cross-lens links exist only from Design/QA items to Engineering items (or indirectly via shared requirements).',
  'Confluence publications link at the team specification level, not to individual requirements, specification items, or Jira issues.',
  'Clarifications link to requirements, findings, and spec items, not directly to individual Jira delivery work items.',
  'Jira issue link records (such as Blocks or Relates IDs) are not persisted after issue creation; parent-child and dependency edges are available only for the latest delivery plan.',
  'Change-impact proposals persist linked requirement IDs rather than per-finding or per-spec-item trigger references.',
  'Source PRD references store section titles and quotes rather than stable Confluence heading anchor IDs.',
];

const MAX_PREVIEW_LENGTH = 180;

const LENS_LABEL: Record<TeamLensId, string> = {
  engineering: 'Engineering',
  design: 'Design',
  qa: 'QA',
};

const LENS_GROUP_ID: Record<TeamLensId, ExecutionGraphGroupId> = {
  engineering: 'spec-engineering',
  design: 'spec-design',
  qa: 'spec-qa',
};

const REVIEW_STATUS_LABEL: Record<EngineeringReviewStatus, string> = {
  draft: 'Draft',
  in_review: 'In review',
  approved: 'Approved',
};

const REVIEW_STATUS_TONE: Record<EngineeringReviewStatus, ExecutionGraphNodeTone> = {
  draft: 'neutral',
  in_review: 'info',
  approved: 'success',
};

const PUB_STATUS_LABEL: Record<ConfluencePublicationStatus, string> = {
  not_published: 'Not published',
  publishing: 'Publishing',
  published: 'Published',
  update_available: 'Update available',
  failed: 'Failed',
};

const PUB_STATUS_TONE: Record<ConfluencePublicationStatus, ExecutionGraphNodeTone> = {
  not_published: 'neutral',
  publishing: 'info',
  published: 'success',
  update_available: 'warning',
  failed: 'danger',
};

const FINDING_STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  accepted: 'Accepted',
  dismissed: 'Dismissed',
  resolved: 'Resolved',
};

const FINDING_STATUS_TONE: Record<string, ExecutionGraphNodeTone> = {
  open: 'warning',
  accepted: 'info',
  dismissed: 'neutral',
  resolved: 'success',
};

const CLARIFICATION_STATUS_LABEL: Record<ClarificationApprovalStatus, string> = {
  pending_approval: 'Pending approval',
  approved: 'Approved',
  rejected: 'Rejected',
};

const CLARIFICATION_STATUS_TONE: Record<
  ClarificationApprovalStatus,
  ExecutionGraphNodeTone
> = {
  pending_approval: 'warning',
  approved: 'success',
  rejected: 'neutral',
};

const COVERAGE_LABEL: Record<RequirementJiraCoverageState, string> = {
  not_mapped: 'Not mapped',
  partially_mapped: 'Partially mapped',
  mapped: 'Mapped to Jira',
  needs_review: 'Needs review',
};

const SUGGESTED_CLASSIFICATIONS = new Set<EngineeringEvidenceClassification>([
  'recommended_approach',
  'assumption',
  'unresolved_question',
]);

function truncatePreview(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return undefined;
  }
  if (normalized.length <= MAX_PREVIEW_LENGTH) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_PREVIEW_LENGTH - 1).trimEnd()}…`;
}

function getEdgeConfidenceForClassification(
  classification: EngineeringEvidenceClassification | undefined,
  isPlannedOnly = false,
): ExecutionGraphEdgeConfidence {
  if (isPlannedOnly) {
    return 'suggested';
  }
  if (classification && SUGGESTED_CLASSIFICATIONS.has(classification)) {
    return 'suggested';
  }
  return 'confirmed';
}

function formatErrorMessage(reason: unknown): string {
  if (reason instanceof Error && reason.message.trim().length > 0) {
    return reason.message.trim();
  }
  return 'Unable to read persisted records for this stage.';
}

function incrementCount(map: Record<string, number>, key: string): void {
  map[key] = (map[key] ?? 0) + 1;
}

function extractWorkItemNumericPrefix(workItem: DeliveryWorkItem): string {
  return workItem.jiraIssueKey ?? workItem.workItemId;
}

function computePublicationEffectiveStatus(
  pub: ConfluencePublicationRecord | null,
  spec:
    | {
        specificationId: string;
        lastUpdatedAt: string;
        review: { status: EngineeringReviewStatus };
      }
    | null,
  isSpecStale: boolean,
): ConfluencePublicationStatus {
  if (!pub) {
    return 'not_published';
  }
  if (pub.publicationStatus === 'publishing') {
    return 'publishing';
  }
  if (pub.publishedPageId) {
    const hasApprovedFreshSpec =
      Boolean(spec) && spec!.review.status === 'approved' && !isSpecStale;
    const isSpecNewer =
      hasApprovedFreshSpec &&
      (spec!.specificationId !== pub.specificationId ||
        spec!.lastUpdatedAt !== pub.approvedSpecificationUpdatedAt);
    return isSpecNewer ? 'update_available' : 'published';
  }
  if (pub.publicationStatus === 'failed') {
    return 'failed';
  }
  return 'not_published';
}

function normalizeJiraStatusCategory(
  raw: string | undefined,
): 'new' | 'indeterminate' | 'done' | 'unknown' | undefined {
  if (!raw) {
    return undefined;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'new' || normalized === 'todo' || normalized === 'to do') {
    return 'new';
  }
  if (normalized === 'indeterminate' || normalized === 'in progress') {
    return 'indeterminate';
  }
  if (normalized === 'done') {
    return 'done';
  }
  return 'unknown';
}

function jiraStatusCategoryToTone(
  category: 'new' | 'indeterminate' | 'done' | 'unknown' | undefined,
): ExecutionGraphNodeTone {
  switch (category) {
    case 'done':
      return 'success';
    case 'indeterminate':
      return 'info';
    case 'new':
      return 'neutral';
    default:
      return 'neutral';
  }
}

function mapJiraStatusToNodeStatus(
  category: 'new' | 'indeterminate' | 'done' | 'unknown' | undefined,
  creationStatus: string | undefined,
  isPlannedOnly: boolean,
  needsReview: boolean,
): { status: ExecutionGraphNodeStatus; label: string; tone: ExecutionGraphNodeTone } {
  if (creationStatus === 'failed') {
    return { status: 'failed', label: 'Creation failed', tone: 'danger' };
  }
  if (isPlannedOnly) {
    return { status: 'not_created', label: 'Planned', tone: 'neutral' };
  }
  if (needsReview) {
    return { status: 'needs_review', label: 'Needs review', tone: 'warning' };
  }
  if (category === 'done') {
    return { status: 'resolved', label: 'Done', tone: 'success' };
  }
  if (category === 'indeterminate') {
    return { status: 'in_review', label: 'In progress', tone: 'info' };
  }
  return { status: 'current', label: 'Created', tone: jiraStatusCategoryToTone(category) };
}

function isSpecStaleAgainstSources(
  spec: {
    pageVersion: number;
    extractionId: string;
    intelligenceAnalysisId: string;
  } | null,
  pageVersion: number,
  currentExtractionId: string | null,
  currentIntelligenceAnalysisId: string | null,
): boolean {
  if (!spec) {
    return false;
  }
  if (spec.pageVersion !== pageVersion) {
    return true;
  }
  if (currentExtractionId && spec.extractionId !== currentExtractionId) {
    return true;
  }
  if (
    currentIntelligenceAnalysisId &&
    spec.intelligenceAnalysisId !== currentIntelligenceAnalysisId
  ) {
    return true;
  }
  return false;
}

interface SpecItemWithExtras extends EngineeringSpecItemBase {
  originalRequirementId?: string;
  relatedEngineeringItemIds?: string[];
  relatedAcceptanceCriteriaIds?: string[];
  resolved?: boolean;
}

interface NormalizedSpecEntry {
  lens: TeamLensId;
  spec:
    | StoredEngineeringSpecification
    | StoredDesignSpecification
    | StoredQaSpecification
    | null;
  sectionItems: Array<{ sectionKey: string; item: SpecItemWithExtras }>;
  isStale: boolean;
  stageHealth: ExecutionGraphStageHealth;
  pub: ConfluencePublicationRecord | null;
  effectivePubStatus: ConfluencePublicationStatus;
  pubStageHealth: ExecutionGraphStageHealth;
  specVersion?: number;
  engineeringSpecMismatch: boolean;
}

function collectEngineeringItems(
  spec: StoredEngineeringSpecification | null,
): Array<{ sectionKey: string; item: SpecItemWithExtras }> {
  if (!spec) {
    return [];
  }
  const results: Array<{ sectionKey: string; item: SpecItemWithExtras }> = [];
  for (const sectionKey of ENGINEERING_SECTION_KEYS) {
    const items = spec.editedSpecification[sectionKey];
    if (Array.isArray(items)) {
      for (const item of items) {
        results.push({ sectionKey, item: item as SpecItemWithExtras });
      }
    }
  }
  return results;
}

function collectDesignItems(
  spec: StoredDesignSpecification | null,
): Array<{ sectionKey: string; item: SpecItemWithExtras }> {
  if (!spec) {
    return [];
  }
  const results: Array<{ sectionKey: string; item: SpecItemWithExtras }> = [];
  for (const sectionKey of DESIGN_SECTION_KEYS) {
    const items = spec.editedSpecification[sectionKey];
    if (Array.isArray(items)) {
      for (const item of items) {
        results.push({ sectionKey, item: item as SpecItemWithExtras });
      }
    }
  }
  return results;
}

function collectQaItems(
  spec: StoredQaSpecification | null,
): Array<{ sectionKey: string; item: SpecItemWithExtras }> {
  if (!spec) {
    return [];
  }
  const results: Array<{ sectionKey: string; item: SpecItemWithExtras }> = [];
  for (const sectionKey of QA_SECTION_KEYS) {
    const items = spec.editedSpecification[sectionKey];
    if (Array.isArray(items)) {
      for (const item of items) {
        results.push({ sectionKey, item: item as SpecItemWithExtras });
      }
    }
  }
  return results;
}

export interface AssemblePrdExecutionGraphInput {
  page: ConfluencePageData;
  savedExtraction: StoredPrdAnalysis | null;
  savedIntelligence: StoredRequirementsIntelligence | null;
  savedEngSpec: StoredEngineeringSpecification | null;
  savedDesignSpec: StoredDesignSpecification | null;
  savedQaSpec: StoredQaSpecification | null;
  engPublication: ConfluencePublicationRecord | null;
  designPublication: ConfluencePublicationRecord | null;
  qaPublication: ConfluencePublicationRecord | null;
  jiraAssociation: StoredJiraProjectAssociation | null;
  deliveryPlan: DeliveryPlanDocument | null;
  jiraMappings: StoredJiraIssueMappingRecord[];
  impactSnapshot: StoredJiraChangeImpactSnapshot | null;
  unavailableStages?: ExecutionGraphUnavailableStage[];
  refreshedAt?: string;
}

export function assemblePrdExecutionGraph(
  input: AssemblePrdExecutionGraphInput,
): PrdExecutionGraph {
  const {
    page,
    savedExtraction,
    savedIntelligence,
    savedEngSpec,
    savedDesignSpec,
    savedQaSpec,
    engPublication,
    designPublication,
    qaPublication,
    jiraAssociation,
    deliveryPlan,
    jiraMappings,
    impactSnapshot,
  } = input;

  const refreshedAt = input.refreshedAt ?? new Date().toISOString();
  const unavailableStages = input.unavailableStages ?? [];
  const unavailableKeys = new Set(unavailableStages.map((s) => s.key));

  const currentExtractionId = savedExtraction
    ? deriveExtractionId(savedExtraction)
    : null;
  const currentIntelligenceAnalysisId = savedIntelligence?.analysisId ?? null;
  const currentEngSpecId = savedEngSpec?.specificationId ?? null;

  const requirements = savedExtraction?.extraction.requirements ?? [];
  const findings = savedIntelligence?.findings ?? [];

  const extractionHealth: ExecutionGraphStageHealth = unavailableKeys.has(
    'extraction',
  )
    ? 'unavailable'
    : savedExtraction
      ? 'ready'
      : 'empty';

  const intelligenceHealth: ExecutionGraphStageHealth = unavailableKeys.has(
    'intelligence',
  )
    ? 'unavailable'
    : savedIntelligence
      ? 'ready'
      : 'empty';

  const engHealth: ExecutionGraphStageHealth = unavailableKeys.has('spec:engineering')
    ? 'unavailable'
    : savedEngSpec
      ? 'ready'
      : 'empty';

  const designHealth: ExecutionGraphStageHealth = unavailableKeys.has('spec:design')
    ? 'unavailable'
    : savedDesignSpec
      ? 'ready'
      : 'empty';

  const qaHealth: ExecutionGraphStageHealth = unavailableKeys.has('spec:qa')
    ? 'unavailable'
    : savedQaSpec
      ? 'ready'
      : 'empty';

  const pubEngHealth: ExecutionGraphStageHealth = unavailableKeys.has(
    'pub:engineering',
  )
    ? 'unavailable'
    : engPublication?.publishedPageId || engPublication?.publicationStatus === 'failed'
      ? 'ready'
      : 'empty';
  const pubDesignHealth: ExecutionGraphStageHealth = unavailableKeys.has(
    'pub:design',
  )
    ? 'unavailable'
    : designPublication?.publishedPageId ||
        designPublication?.publicationStatus === 'failed'
      ? 'ready'
      : 'empty';
  const pubQaHealth: ExecutionGraphStageHealth = unavailableKeys.has('pub:qa')
    ? 'unavailable'
    : qaPublication?.publishedPageId || qaPublication?.publicationStatus === 'failed'
      ? 'ready'
      : 'empty';

  const jiraPlanUnavailable = unavailableKeys.has('jira:plan');
  const jiraMappingsUnavailable = unavailableKeys.has('jira:mappings');
  const jiraProjectUnavailable = unavailableKeys.has('jira:project');
  const jiraImpactUnavailable = unavailableKeys.has('jira:impact');

  const anySpecUnavailable =
    engHealth === 'unavailable' ||
    designHealth === 'unavailable' ||
    qaHealth === 'unavailable';
  const anyPubUnavailable =
    pubEngHealth === 'unavailable' ||
    pubDesignHealth === 'unavailable' ||
    pubQaHealth === 'unavailable';
  const jiraStageUnavailable =
    jiraPlanUnavailable || jiraMappingsUnavailable || jiraProjectUnavailable;

  const isExtractionStale = Boolean(
    savedExtraction && savedExtraction.pageVersion !== page.version.number,
  );
  const extractionFreshness: WorkflowFreshnessStatus = page.body.isEmpty
    ? 'empty_source'
    : !savedExtraction
      ? 'not_started'
      : isExtractionStale
        ? 'stale'
        : 'up_to_date';

  const isIntelligenceStale = Boolean(
    savedIntelligence &&
      (savedIntelligence.source.pageVersion !== page.version.number ||
        (currentExtractionId &&
          savedIntelligence.source.extractionId !== currentExtractionId)),
  );

  const engIsStale = isSpecStaleAgainstSources(
    savedEngSpec,
    page.version.number,
    currentExtractionId,
    currentIntelligenceAnalysisId,
  );
  const designIsStale = isSpecStaleAgainstSources(
    savedDesignSpec,
    page.version.number,
    currentExtractionId,
    currentIntelligenceAnalysisId,
  );
  const qaIsStale = isSpecStaleAgainstSources(
    savedQaSpec,
    page.version.number,
    currentExtractionId,
    currentIntelligenceAnalysisId,
  );

  const lensEntries: NormalizedSpecEntry[] = [
    {
      lens: 'engineering',
      spec: savedEngSpec,
      sectionItems: collectEngineeringItems(savedEngSpec),
      isStale: engIsStale,
      stageHealth: engHealth,
      pub: engPublication,
      effectivePubStatus: computePublicationEffectiveStatus(
        engPublication,
        savedEngSpec,
        engIsStale,
      ),
      pubStageHealth: pubEngHealth,
      specVersion: savedEngSpec ? 1 : undefined,
      engineeringSpecMismatch: false,
    },
    {
      lens: 'design',
      spec: savedDesignSpec,
      sectionItems: collectDesignItems(savedDesignSpec),
      isStale: designIsStale,
      stageHealth: designHealth,
      pub: designPublication,
      effectivePubStatus: computePublicationEffectiveStatus(
        designPublication,
        savedDesignSpec,
        designIsStale,
      ),
      pubStageHealth: pubDesignHealth,
      specVersion: savedDesignSpec?.specificationVersion,
      engineeringSpecMismatch: Boolean(
        savedDesignSpec?.engineeringSpecificationId &&
          currentEngSpecId &&
          savedDesignSpec.engineeringSpecificationId !== currentEngSpecId,
      ),
    },
    {
      lens: 'qa',
      spec: savedQaSpec,
      sectionItems: collectQaItems(savedQaSpec),
      isStale: qaIsStale,
      stageHealth: qaHealth,
      pub: qaPublication,
      effectivePubStatus: computePublicationEffectiveStatus(
        qaPublication,
        savedQaSpec,
        qaIsStale,
      ),
      pubStageHealth: pubQaHealth,
      specVersion: savedQaSpec?.specificationVersion,
      engineeringSpecMismatch: Boolean(
        savedQaSpec?.engineeringSpecificationId &&
          currentEngSpecId &&
          savedQaSpec.engineeringSpecificationId !== currentEngSpecId,
      ),
    },
  ];

  // Reuse TraceabilityService for exact requirement-to-Jira coverage states
  const traceabilitySnapshot = computeTraceabilitySnapshot({
    page,
    plan: deliveryPlan,
    mappings: jiraMappings,
    requirements,
    findings,
    currentExtractionId,
    currentIntelligenceAnalysisId,
  });

  const reqJiraCoverageById = new Map<string, RequirementJiraCoverageEntry>();
  for (const covEntry of traceabilitySnapshot.requirementCoverage) {
    reqJiraCoverageById.set(covEntry.requirementId, covEntry);
  }

  // Reuse ChangeImpactService for source drift detection
  const liveChangeDetection =
    deliveryPlan
      ? detectSourceChangesAgainstPlan({
          page,
          plan: deliveryPlan,
          extraction: savedExtraction,
          intelligence: savedIntelligence,
          engineeringSpec: savedEngSpec,
          designSpec: savedDesignSpec,
          qaSpec: savedQaSpec,
        })
      : { sourceChanges: [], affectedRequirementIds: [] };

  const snapshotMatchesCurrentPlan = Boolean(
    impactSnapshot &&
      deliveryPlan &&
      impactSnapshot.deliveryPlanId === deliveryPlan.deliveryPlanId,
  );
  const pendingProposals = snapshotMatchesCurrentPlan
    ? (impactSnapshot?.proposals.filter(
        (p) => p.reviewStatus === 'pending_review' || p.reviewStatus === 'conflict',
      ) ?? [])
    : [];
  const proposalByJiraKey = new Map<string, JiraChangeImpactProposal>();
  if (snapshotMatchesCurrentPlan && impactSnapshot) {
    for (const proposal of impactSnapshot.proposals) {
      proposalByJiraKey.set(proposal.jiraIssueKey, proposal);
    }
  }

  const affectedRequirementIdSet = new Set<string>([
    ...liveChangeDetection.affectedRequirementIds,
    ...(snapshotMatchesCurrentPlan
      ? impactSnapshot?.affectedRequirementIds ?? []
      : []),
  ]);

  const hasSourceChanges =
    liveChangeDetection.sourceChanges.length > 0 ||
    (snapshotMatchesCurrentPlan && Boolean(impactSnapshot?.hasSourceChanges));

  const sourceImpact: ExecutionGraphSourceChangeSummary = {
    hasSourceChanges,
    ...(deliveryPlan ? { baselinePageVersion: deliveryPlan.pageVersion } : {}),
    currentPageVersion: page.version.number,
    sourceChanges: liveChangeDetection.sourceChanges,
    affectedRequirementIds: Array.from(affectedRequirementIdSet),
    pendingProposalsCount: pendingProposals.length,
    ...(snapshotMatchesCurrentPlan && impactSnapshot?.analyzedAt
      ? { analyzedAt: impactSnapshot.analyzedAt }
      : {}),
  };

  const nodes: ExecutionGraphNode[] = [];
  const nodeById = new Map<string, ExecutionGraphNode>();
  const edges: ExecutionGraphEdge[] = [];
  const edgeKeys = new Set<string>();

  const registerNode = (node: ExecutionGraphNode) => {
    nodes.push(node);
    nodeById.set(node.id, node);
  };

  const addEdge = (params: {
    source: string;
    target: string;
    relation: ExecutionGraphEdgeRelation;
    confidence: ExecutionGraphEdgeConfidence;
    isWarning?: boolean;
    warningReason?: string;
    lens?: TeamLensId;
    isCrossLens?: boolean;
    label?: string;
  }) => {
    if (params.source === params.target) {
      return;
    }
    const sourceNode = nodeById.get(params.source);
    const targetNode = nodeById.get(params.target);
    if (!sourceNode || !targetNode) {
      return;
    }
    const key = `${params.source}=>${params.target}:${params.relation}`;
    if (edgeKeys.has(key)) {
      return;
    }
    edgeKeys.add(key);
    edges.push({
      id: `edge:${key}`,
      source: params.source,
      target: params.target,
      relation: params.relation,
      confidence: params.confidence,
      isWarning: Boolean(params.isWarning),
      ...(params.warningReason ? { warningReason: params.warningReason } : {}),
      ...(sourceNode.groupId ? { sourceGroupId: sourceNode.groupId } : {}),
      ...(targetNode.groupId ? { targetGroupId: targetNode.groupId } : {}),
      ...(params.lens ? { lens: params.lens } : {}),
      ...(params.isCrossLens ? { isCrossLens: true } : {}),
      ...(params.label ? { label: params.label } : {}),
    });
  };

  // Stage 1: Source PRD node
  const prdNodeId = `prd:${page.id}`;
  const prdStaleWarning =
    isExtractionStale || isIntelligenceStale || engIsStale || designIsStale || qaIsStale;
  const prdStatus: ExecutionGraphNodeStatus =
    extractionFreshness === 'not_started'
      ? 'pending'
      : extractionFreshness === 'empty_source'
        ? 'missing_coverage'
        : prdStaleWarning
          ? 'stale'
          : 'current';
  const prdStatusLabel =
    extractionFreshness === 'not_started'
      ? 'Not analyzed'
      : extractionFreshness === 'empty_source'
        ? 'Empty PRD'
        : prdStaleWarning
          ? 'Updates pending review'
          : 'Current';
  const prdStatusTone: ExecutionGraphNodeTone =
    extractionFreshness === 'not_started'
      ? 'neutral'
      : extractionFreshness === 'empty_source' || prdStaleWarning
        ? 'warning'
        : 'success';

  registerNode({
    id: prdNodeId,
    nodeType: 'prd',
    stage: 'source-prd',
    code: `v${page.version.number}`,
    title: page.title,
    subtitle: page.space.name ?? page.space.key ?? `Space ${page.space.id}`,
    status: prdStatus,
    statusLabel: prdStatusLabel,
    statusTone: prdStatusTone,
    freshness: extractionFreshness,
    isStale: prdStaleWarning,
    needsReview: prdStaleWarning,
    hasMissingCoverage: extractionFreshness === 'empty_source',
    coverageWarnings: prdStaleWarning
      ? ['Downstream artifacts reference an older PRD version or analysis.']
      : [],
    sourcePrdVersion: page.version.number,
    updatedAt: page.version.createdAt ?? page.retrievedAt,
    ...(page.webUrl ? { externalUrl: page.webUrl } : {}),
    targetSection: 'current-prd',
    counts: {
      downstream: requirements.length,
      findings: findings.length,
    },
  });

  // Stage 2: Requirements nodes
  const reqNodeIds: string[] = [];
  for (const req of requirements) {
    const nodeId = `req:${req.id}`;
    reqNodeIds.push(nodeId);
    const jiraCov = reqJiraCoverageById.get(req.id);
    const isAffectedBySourceChange = affectedRequirementIdSet.has(req.id);
    const reqCoverageState = jiraCov?.coverageState;
    const isNeedsReview = isExtractionStale || isAffectedBySourceChange || reqCoverageState === 'needs_review';

    registerNode({
      id: nodeId,
      nodeType: 'requirement',
      stage: 'requirements',
      groupId: 'requirements',
      code: req.id,
      title: req.title,
      subtitle: req.type.replace(/_/g, ' '),
      status: isExtractionStale
        ? 'stale'
        : isAffectedBySourceChange
          ? 'needs_review'
          : reqCoverageState === 'mapped'
            ? 'current'
            : reqCoverageState === 'needs_review'
              ? 'needs_review'
              : 'current',
      statusLabel: isExtractionStale
        ? 'Stale extraction'
        : isAffectedBySourceChange
          ? 'Changed / review'
          : reqCoverageState
            ? COVERAGE_LABEL[reqCoverageState]
            : 'Extracted',
      statusTone: isExtractionStale || isAffectedBySourceChange || reqCoverageState === 'needs_review'
        ? 'warning'
        : reqCoverageState === 'mapped'
          ? 'success'
          : reqCoverageState === 'partially_mapped'
            ? 'info'
            : 'neutral',
      freshness: extractionFreshness,
      isStale: isExtractionStale,
      needsReview: isNeedsReview,
      hasMissingCoverage: false,
      coverageWarnings: [],
      evidenceClassification:
        req.evidenceClassification === 'explicit'
          ? 'confirmed_requirement'
          : 'derived_requirement',
      extractionEvidence: req.evidenceClassification,
      requirementCategory: req.type,
      requirementPriority: req.priority,
      ...(deliveryPlan ? { jiraCoverageState: reqCoverageState } : {}),
      sourcePrdVersion: savedExtraction?.pageVersion,
      updatedAt: savedExtraction?.analyzedAt,
      targetSection: 'requirements',
      targetRefId: req.id,
      counts: {},
      previewText: truncatePreview(req.description),
    });

    addEdge({
      source: prdNodeId,
      target: nodeId,
      relation: 'extracted_from',
      confidence: 'confirmed',
      isWarning: isExtractionStale,
      ...(isExtractionStale
        ? { warningReason: 'Extraction references an older PRD version.' }
        : {}),
    });
  }

  // Stage 3: Intelligence findings & team clarifications
  const intelligenceNodeIds: string[] = [];
  for (const finding of findings) {
    const nodeId = `finding:${finding.id}`;
    intelligenceNodeIds.push(nodeId);
    const findingStatus = finding.status;
    const isOpen = findingStatus === 'open';
    const isHighOrCriticalOpen =
      isOpen && (finding.severity === 'critical' || finding.severity === 'high');

    registerNode({
      id: nodeId,
      nodeType: 'finding',
      stage: 'intelligence',
      groupId: 'intelligence',
      code: finding.id,
      title: finding.title,
      subtitle: finding.category.replace(/_/g, ' '),
      status: isIntelligenceStale
        ? 'stale'
        : findingStatus === 'open'
          ? 'open'
          : findingStatus === 'accepted'
            ? 'accepted'
            : findingStatus === 'dismissed'
              ? 'dismissed'
              : 'resolved',
      statusLabel: isIntelligenceStale
        ? 'Stale'
        : FINDING_STATUS_LABEL[findingStatus] ?? findingStatus,
      statusTone: isIntelligenceStale
        ? 'warning'
        : isHighOrCriticalOpen
          ? 'danger'
          : FINDING_STATUS_TONE[findingStatus] ?? 'neutral',
      freshness: isIntelligenceStale ? 'stale' : 'up_to_date',
      isStale: isIntelligenceStale,
      needsReview: isIntelligenceStale || isHighOrCriticalOpen,
      hasMissingCoverage: false,
      coverageWarnings:
        finding.evidenceVerification === 'unverified'
          ? ['Evidence verification is unverified.']
          : [],
      severity: finding.severity,
      findingCategory: finding.category,
      findingStatus,
      findingConfidence: finding.confidence,
      evidenceVerification: finding.evidenceVerification,
      sourcePrdVersion: savedIntelligence?.source.pageVersion,
      updatedAt: finding.statusUpdatedAt ?? savedIntelligence?.generatedAt,
      targetSection: 'intelligence',
      targetRefId: finding.id,
      counts: {},
      previewText: truncatePreview(finding.description),
    });

    const relatedReqIds = new Set<string>(finding.relatedRequirementIds);
    for (const ev of finding.sourceEvidence) {
      if (ev.requirementId) {
        relatedReqIds.add(ev.requirementId);
      }
    }
    for (const reqId of Array.from(relatedReqIds)) {
      addEdge({
        source: `req:${reqId}`,
        target: nodeId,
        relation: 'identified_by',
        confidence: 'confirmed',
        isWarning: isIntelligenceStale || isHighOrCriticalOpen,
        ...(isIntelligenceStale
          ? { warningReason: 'Intelligence finding references an older extraction.' }
          : isHighOrCriticalOpen
            ? { warningReason: `Open ${finding.severity} finding.` }
            : {}),
      });
    }
  }

  for (const entry of lensEntries) {
    if (!entry.spec) {
      continue;
    }
    for (const clr of entry.spec.clarifications) {
      const nodeId = `clr:${entry.lens}:${clr.id}`;
      intelligenceNodeIds.push(nodeId);
      const isPending = clr.approvalStatus === 'pending_approval';
      registerNode({
        id: nodeId,
        nodeType: 'clarification',
        stage: 'intelligence',
        groupId: 'intelligence',
        code: clr.id,
        title: clr.title,
        subtitle: `${LENS_LABEL[entry.lens]} clarification`,
        lens: entry.lens,
        status: entry.isStale
          ? 'stale'
          : isPending
            ? 'pending'
            : clr.approvalStatus === 'approved'
              ? 'approved'
              : 'dismissed',
        statusLabel: entry.isStale
          ? 'Stale'
          : CLARIFICATION_STATUS_LABEL[clr.approvalStatus],
        statusTone: entry.isStale
          ? 'warning'
          : CLARIFICATION_STATUS_TONE[clr.approvalStatus],
        freshness: entry.isStale ? 'stale' : 'up_to_date',
        isStale: entry.isStale,
        needsReview: entry.isStale || isPending,
        hasMissingCoverage: false,
        coverageWarnings: [],
        clarificationStatus: clr.approvalStatus,
        sourcePrdVersion: entry.spec.pageVersion,
        updatedAt: clr.updatedAt,
        targetSection: 'team-lenses',
        targetRefId: clr.id,
        counts: {},
        previewText: truncatePreview(clr.answer || clr.question),
      });

      for (const reqId of clr.relatedRequirementIds) {
        addEdge({
          source: `req:${reqId}`,
          target: nodeId,
          relation: 'clarified_by',
          confidence: clr.approvalStatus === 'approved' ? 'confirmed' : 'suggested',
          lens: entry.lens,
          isWarning: isPending || entry.isStale,
        });
      }
      for (const findingId of clr.relatedFindingIds) {
        addEdge({
          source: `finding:${findingId}`,
          target: nodeId,
          relation: 'clarified_by',
          confidence: clr.approvalStatus === 'approved' ? 'confirmed' : 'suggested',
          lens: entry.lens,
          isWarning: isPending || entry.isStale,
        });
      }
    }
  }

  // Stage 4: Team Specification items (Engineering, Design, QA)
  const specMemberIds: Record<TeamLensId, string[]> = {
    engineering: [],
    design: [],
    qa: [],
  };
  const specItemNodeIdLookup = new Map<string, string>(); // `${lens}:${itemId}` -> nodeId

  for (const entry of lensEntries) {
    if (!entry.spec) {
      continue;
    }
    const editedIds = new Set<string>();
    for (const edit of entry.spec.itemEdits) {
      editedIds.add(edit.itemId);
    }
    const decisionById = new Map<string, RecommendationDecisionStatus>();
    for (const dec of entry.spec.recommendationDecisions) {
      decisionById.set(dec.itemId, dec.status);
    }
    const groupId = LENS_GROUP_ID[entry.lens];
    const reviewStatus = entry.spec.review.status;

    for (const { sectionKey, item } of entry.sectionItems) {
      const nodeId = `spec:${entry.lens}:${item.id}`;
      specMemberIds[entry.lens].push(nodeId);
      specItemNodeIdLookup.set(`${entry.lens}:${item.id}`, nodeId);
      const decision = decisionById.get(item.id);
      const isEdited = editedIds.has(item.id);
      const warnings: string[] = [];
      if (entry.isStale) {
        warnings.push('Specification is stale relative to the current PRD or analysis.');
      }
      if (entry.engineeringSpecMismatch) {
        warnings.push('References an older Engineering Specification version.');
      }
      if (item.evidenceClassification === 'unresolved_question' && !item.resolved) {
        warnings.push('Unresolved question remains open.');
      }
      if (
        item.evidenceClassification === 'recommended_approach' &&
        decision === 'pending'
      ) {
        warnings.push('Recommendation decision is pending.');
      }

      const nodeStatus: ExecutionGraphNodeStatus = entry.isStale
        ? 'stale'
        : reviewStatus === 'approved'
          ? 'approved'
          : reviewStatus === 'in_review'
            ? 'in_review'
            : 'draft';

      registerNode({
        id: nodeId,
        nodeType: 'spec_item',
        stage: 'specifications',
        groupId,
        code: item.id,
        title: item.title,
        subtitle: `${LENS_LABEL[entry.lens]} · ${sectionKey.replace(/([A-Z])/g, ' $1').trim()}`,
        lens: entry.lens,
        status: nodeStatus,
        statusLabel: entry.isStale ? 'Stale' : REVIEW_STATUS_LABEL[reviewStatus],
        statusTone: entry.isStale ? 'warning' : REVIEW_STATUS_TONE[reviewStatus],
        freshness: entry.isStale ? 'stale' : 'up_to_date',
        isStale: entry.isStale,
        needsReview:
          entry.isStale ||
          (item.evidenceClassification === 'unresolved_question' && !item.resolved) ||
          decision === 'pending',
        hasMissingCoverage: false,
        coverageWarnings: warnings,
        evidenceClassification: item.evidenceClassification,
        specSectionKey: sectionKey,
        isEdited,
        ...(decision ? { recommendationDecision: decision } : {}),
        reviewStatus,
        ...(entry.specVersion !== undefined
          ? { sourceSpecVersion: entry.specVersion }
          : {}),
        sourcePrdVersion: entry.spec.pageVersion,
        updatedAt: entry.spec.lastUpdatedAt,
        targetSection: 'team-lenses',
        targetRefId: item.id,
        counts: {},
        previewText: truncatePreview(item.description),
      });
    }
  }

  // Wire Stage 4 edges after all spec item nodes exist so cross-lens and AC links resolve cleanly
  for (const entry of lensEntries) {
    if (!entry.spec) {
      continue;
    }
    for (const { item } of entry.sectionItems) {
      const targetId = `spec:${entry.lens}:${item.id}`;
      const confidence = getEdgeConfidenceForClassification(
        item.evidenceClassification,
      );

      const reqIds = new Set<string>(item.relatedRequirementIds);
      if (item.originalRequirementId) {
        reqIds.add(item.originalRequirementId);
      }
      for (const ev of item.sourceEvidence) {
        if (ev.requirementId) {
          reqIds.add(ev.requirementId);
        }
      }
      for (const reqId of Array.from(reqIds)) {
        addEdge({
          source: `req:${reqId}`,
          target: targetId,
          relation: 'specified_by',
          confidence,
          lens: entry.lens,
          isWarning: entry.isStale,
          ...(entry.isStale
            ? { warningReason: `${LENS_LABEL[entry.lens]} specification is stale.` }
            : {}),
        });
      }

      for (const findingId of item.relatedFindingIds) {
        addEdge({
          source: `finding:${findingId}`,
          target: targetId,
          relation: 'specified_by',
          confidence,
          lens: entry.lens,
          isWarning: entry.isStale,
        });
      }

      if (item.clarificationIds) {
        for (const clrId of item.clarificationIds) {
          addEdge({
            source: `clr:${entry.lens}:${clrId}`,
            target: targetId,
            relation: 'clarified_by',
            confidence: 'confirmed',
            lens: entry.lens,
          });
        }
      }

      // Cross-lens links: Design/QA -> Engineering (the only persisted cross-lens link direction)
      if (
        (entry.lens === 'design' || entry.lens === 'qa') &&
        item.relatedEngineeringItemIds
      ) {
        for (const engItemId of item.relatedEngineeringItemIds) {
          const engNodeId = specItemNodeIdLookup.get(`engineering:${engItemId}`);
          if (engNodeId) {
            addEdge({
              source: engNodeId,
              target: targetId,
              relation: 'related_eng_item',
              confidence: 'suggested',
              lens: entry.lens,
              isCrossLens: true,
              isWarning: entry.engineeringSpecMismatch,
              ...(entry.engineeringSpecMismatch
                ? {
                    warningReason:
                      'Linked Engineering specification may have been regenerated since this item was created.',
                  }
                : {}),
            });
          }
        }
      }

      // QA functional test scenario -> QA acceptance criterion
      if (entry.lens === 'qa' && item.relatedAcceptanceCriteriaIds) {
        for (const acId of item.relatedAcceptanceCriteriaIds) {
          const acNodeId = specItemNodeIdLookup.get(`qa:${acId}`);
          if (acNodeId) {
            addEdge({
              source: acNodeId,
              target: targetId,
              relation: 'validates_ac',
              confidence: 'confirmed',
              lens: 'qa',
            });
          }
        }
      }
    }
  }

  // Stage 5: Confluence Publications (spec-level published child pages)
  const publicationMemberIds: string[] = [];
  for (const entry of lensEntries) {
    const pub = entry.pub;
    if (!pub || (!pub.publishedPageId && pub.publicationStatus !== 'failed')) {
      continue;
    }
    const pubNodeId = `pub:${entry.lens}`;
    publicationMemberIds.push(pubNodeId);
    const status = entry.effectivePubStatus;
    const isWarning = status === 'update_available' || entry.isStale;
    const isFailed = status === 'failed';
    const warnings: string[] = [];
    if (status === 'update_available') {
      warnings.push('A newer approved specification is available to publish.');
    }
    if (isFailed) {
      warnings.push(
        pub.lastError?.message ?? 'Last Confluence publish attempt failed.',
      );
    }
    if (entry.isStale && pub.publishedPageId) {
      warnings.push('Published page is based on an older PRD version or analysis.');
    }

    registerNode({
      id: pubNodeId,
      nodeType: 'publication',
      stage: 'publications',
      groupId: 'publications',
      code: `${LENS_LABEL[entry.lens]} v${pub.publishedPageVersion ?? pub.specificationVersion}`,
      title: pub.publishedPageTitle,
      subtitle: `${LENS_LABEL[entry.lens]} Confluence child page`,
      lens: entry.lens,
      status:
        status === 'published'
          ? 'published'
          : status === 'update_available'
            ? 'update_available'
            : status === 'publishing'
              ? 'publishing'
              : status === 'failed'
                ? 'failed'
                : 'not_published',
      statusLabel: PUB_STATUS_LABEL[status],
      statusTone: PUB_STATUS_TONE[status],
      isStale: entry.isStale,
      needsReview: isWarning,
      hasMissingCoverage: isFailed,
      coverageWarnings: warnings,
      publicationStatus: status,
      ...(pub.publishedPageId ? { publishedPageId: pub.publishedPageId } : {}),
      ...(pub.publishedPageVersion !== undefined
        ? { publishedPageVersion: pub.publishedPageVersion }
        : {}),
      sourcePrdVersion: pub.sourcePageVersion,
      sourceSpecVersion: pub.specificationVersion,
      updatedAt: pub.lastUpdatedAt,
      ...(pub.publishedPageUrl ? { externalUrl: pub.publishedPageUrl } : {}),
      targetSection: 'publications',
      targetRefId: entry.lens,
      counts: {
        upstream: specMemberIds[entry.lens].length,
      },
    });

    // Link representative spec items (or all if small) to publication? Wait: publication is
    // strictly a spec-level artifact; link via persisted `published_as` from every spec item
    // OR from the spec's first anchor? Linking from every item would make huge edge noise on
    // collapse! Actually when collapsed, group aggregation collapses them into 1 clean edge
    // `spec-engineering -> publications`. When expanded, connecting spec items directly falsely
    // implies item-level anchors exist — so we connect the *first* representative? NO, never
    // imply item #1 owns the page! Instead keep `sourceGroupId: spec-<lens>` on a dedicated
    // spec-level edge ONLY when collapsed? Even cleaner: store publication edge referencing
    // a real persisted `spec` anchor? Better: add `published_as` edge from every spec item? No,
    // `ConfluencePublicationRecord` stores `specificationId`, not `itemIds`.
    // In Stage 4 -> 5, we explicitly attach a spec-level `published_as` edge whose `source` is
    // the spec group ID (`group:spec-<lens>`) — handled in `executionMapViewModel.ts`!
  }

  // Stage 6: Jira Execution (latest Delivery Plan items + persisted Jira issue mappings)
  const jiraMemberIds: string[] = [];
  const workItemIdToNodeId = new Map<string, string>();
  const latestPlanId = deliveryPlan?.deliveryPlanId ?? null;
  const mappingByPlanAndWorkItem = new Map<string, StoredJiraIssueMappingRecord>();
  for (const m of jiraMappings) {
    mappingByPlanAndWorkItem.set(`${m.deliveryPlanId}:${m.workItemId}`, m);
  }

  let jiraWorkItemsCreated = 0;
  let jiraPlannedItemsNotCreated = 0;
  let unmappedJiraIssuesCount = 0;

  const activeWorkItems = (deliveryPlan?.workItems ?? []).filter(
    (w) => w.reviewStatus !== 'excluded',
  );
  const activeWorkItemKeys = new Set<string>();

  for (const w of activeWorkItems) {
    const mappingKey = `${deliveryPlan!.deliveryPlanId}:${w.workItemId}`;
    activeWorkItemKeys.add(mappingKey);
    const mapping = mappingByPlanAndWorkItem.get(mappingKey);
    const jiraKey = w.jiraIssueKey ?? mapping?.jiraIssueKey;
    const jiraUrl = w.jiraIssueUrl ?? mapping?.jiraIssueUrl;
    const isCreated =
      (w.jiraCreationStatus === 'created' || mapping?.mappingStatus === 'created') &&
      Boolean(jiraKey);
    const isPlannedOnly = !isCreated;
    const creationStatus = isCreated ? 'created' : w.jiraCreationStatus;

    if (isCreated) {
      jiraWorkItemsCreated += 1;
    } else {
      jiraPlannedItemsNotCreated += 1;
    }

    const reqIds =
      w.sourceRequirementIds.length > 0
        ? w.sourceRequirementIds
        : mapping?.sourceRequirementIds ?? [];
    if (isCreated && reqIds.length === 0) {
      unmappedJiraIssuesCount += 1;
    }

    const proposal = jiraKey ? proposalByJiraKey.get(jiraKey) : undefined;
    const statusCategory = normalizeJiraStatusCategory(mapping?.jiraStatusCategory);
    const activeCheck = isCreated
      ? isJiraIssueActiveOrTerminal(mapping?.jiraStatus, mapping?.jiraStatusCategory)
      : { flagged: false };
    const isActiveOrTerminal = activeCheck.flagged;
    const needsReview =
      Boolean(proposal && (proposal.reviewStatus === 'pending_review' || proposal.reviewStatus === 'conflict')) ||
      (isCreated && hasSourceChanges && reqIds.some((r) => affectedRequirementIdSet.has(r))) ||
      (isCreated && reqIds.length === 0);

    const statusMeta = mapJiraStatusToNodeStatus(
      statusCategory,
      creationStatus,
      isPlannedOnly,
      needsReview,
    );

    const warnings: string[] = [];
    if (isCreated && reqIds.length === 0) {
      warnings.push('No mapped source requirements recorded for this Jira issue.');
    }
    if (proposal?.reviewStatus === 'pending_review') {
      warnings.push('Change-impact proposal awaits manual review.');
    } else if (proposal?.reviewStatus === 'conflict') {
      warnings.push('Change-impact update hit a conflict with Jira.');
    } else if (isCreated && hasSourceChanges && reqIds.some((r) => affectedRequirementIdSet.has(r))) {
      warnings.push('Upstream PRD or specification changed after plan generation.');
    }
    if (w.jiraLastError) {
      warnings.push(w.jiraLastError);
    }

    const nodeId = `jira:${deliveryPlan!.deliveryPlanId}:${w.workItemId}`;
    jiraMemberIds.push(nodeId);
    workItemIdToNodeId.set(w.workItemId, nodeId);

    registerNode({
      id: nodeId,
      nodeType: 'jira_item',
      stage: 'jira',
      groupId: 'jira',
      code: extractWorkItemNumericPrefix(w),
      title: w.summary,
      subtitle: `${w.proposedIssueTypeName} · ${LENS_LABEL[w.responsibleTeam]}`,
      lens: w.responsibleTeam,
      status: statusMeta.status,
      statusLabel:
        isCreated && mapping?.jiraStatus && !needsReview
          ? mapping.jiraStatus
          : statusMeta.label,
      statusTone: statusMeta.tone,
      isStale: Boolean(isCreated && traceabilitySnapshot.isPlanStale),
      needsReview,
      hasMissingCoverage: isCreated && reqIds.length === 0,
      coverageWarnings: warnings,
      evidenceClassification: w.evidenceClassification,
      jiraIssueKey: jiraKey,
      jiraWorkItemKind: w.workItemKind,
      jiraIssueTypeName: w.proposedIssueTypeName,
      jiraCreationStatus: creationStatus,
      ...(mapping?.jiraStatus ? { jiraStatus: mapping.jiraStatus } : {}),
      ...(statusCategory ? { jiraStatusCategory: statusCategory } : {}),
      ...(mapping?.jiraAssignee ? { jiraAssignee: mapping.jiraAssignee } : {}),
      jiraPriority: mapping?.jiraPriority ?? w.priority,
      isActiveOrTerminalJira: isActiveOrTerminal,
      isPlannedOnly,
      isHistoricalPlanMapping: false,
      deliveryPlanId: deliveryPlan!.deliveryPlanId,
      sourcePrdVersion: deliveryPlan!.pageVersion,
      updatedAt: mapping?.lastRetrievedAt ?? w.lastEditedAt ?? w.jiraCreatedAt ?? deliveryPlan!.lastUpdatedAt,
      ...(jiraUrl ? { externalUrl: jiraUrl } : {}),
      targetSection: 'jira',
      targetRefId: jiraKey ?? w.workItemId,
      targetSubTab:
        proposal && (proposal.reviewStatus === 'pending_review' || proposal.reviewStatus === 'conflict')
          ? 'change-impact'
          : isCreated
            ? 'traceability'
            : 'delivery-plan',
      counts: {},
      previewText: truncatePreview(w.description),
    });
  }

  // Also include persisted created Jira mappings from older/superseded delivery plans
  for (const m of jiraMappings) {
    const key = `${m.deliveryPlanId}:${m.workItemId}`;
    if (activeWorkItemKeys.has(key)) {
      continue;
    }
    if (m.mappingStatus !== 'created' || !m.jiraIssueKey) {
      continue;
    }
    jiraWorkItemsCreated += 1;
    if (m.sourceRequirementIds.length === 0) {
      unmappedJiraIssuesCount += 1;
    }
    const histStatusCategory = normalizeJiraStatusCategory(m.jiraStatusCategory);
    const histActiveCheck = isJiraIssueActiveOrTerminal(
      m.jiraStatus,
      m.jiraStatusCategory,
    );
    const statusMeta = mapJiraStatusToNodeStatus(
      histStatusCategory,
      'created',
      false,
      m.sourceRequirementIds.length === 0,
    );
    const nodeId = `jira:${m.deliveryPlanId}:${m.workItemId}`;
    jiraMemberIds.push(nodeId);
    registerNode({
      id: nodeId,
      nodeType: 'jira_item',
      stage: 'jira',
      groupId: 'jira',
      code: m.jiraIssueKey,
      title: m.summary,
      subtitle: `${m.issueTypeName} · Prior plan`,
      lens: m.responsibleTeam,
      status: statusMeta.status,
      statusLabel: m.jiraStatus ?? statusMeta.label,
      statusTone: statusMeta.tone,
      isStale: true,
      needsReview: true,
      hasMissingCoverage: m.sourceRequirementIds.length === 0,
      coverageWarnings: [
        'Created from a previous delivery plan; parent-child hierarchy and finding links are not stored on historical mapping records.',
      ],
      jiraIssueKey: m.jiraIssueKey,
      jiraIssueTypeName: m.issueTypeName,
      jiraCreationStatus: 'created',
      ...(m.jiraStatus ? { jiraStatus: m.jiraStatus } : {}),
      ...(histStatusCategory ? { jiraStatusCategory: histStatusCategory } : {}),
      ...(m.jiraAssignee ? { jiraAssignee: m.jiraAssignee } : {}),
      jiraPriority: m.jiraPriority ?? m.priority,
      isActiveOrTerminalJira: histActiveCheck.flagged,
      isPlannedOnly: false,
      isHistoricalPlanMapping: true,
      deliveryPlanId: m.deliveryPlanId,
      updatedAt: m.lastRetrievedAt ?? m.createdAt,
      externalUrl: m.jiraIssueUrl,
      targetSection: 'jira',
      targetRefId: m.jiraIssueKey,
      targetSubTab: 'traceability',
      counts: {},
    });
  }

  // Wire Stage 6 edges (persisted req/finding/spec-item links + parent_of + depends_on)
  for (const w of activeWorkItems) {
    const targetNodeId = workItemIdToNodeId.get(w.workItemId);
    if (!targetNodeId) {
      continue;
    }
    const targetNode = nodeById.get(targetNodeId);
    const isPlannedOnly = Boolean(targetNode?.isPlannedOnly);
    const isWarning = Boolean(targetNode?.needsReview || traceabilitySnapshot.isPlanStale);
    const edgeConfidence = getEdgeConfidenceForClassification(
      w.evidenceClassification,
      isPlannedOnly,
    );

    for (const reqId of w.sourceRequirementIds) {
      addEdge({
        source: `req:${reqId}`,
        target: targetNodeId,
        relation: 'implemented_by',
        confidence: edgeConfidence,
        lens: w.responsibleTeam,
        isWarning,
        ...(isWarning
          ? {
              warningReason: traceabilitySnapshot.isPlanStale
                ? 'Delivery plan predates the latest PRD or analysis.'
                : 'Linked Jira item requires review.',
            }
          : {}),
      });
    }

    for (const findingId of w.sourceFindingIds) {
      addEdge({
        source: `finding:${findingId}`,
        target: targetNodeId,
        relation: 'implemented_by',
        confidence: isPlannedOnly ? 'suggested' : 'confirmed',
        lens: w.responsibleTeam,
        isWarning,
      });
    }

    for (const ref of w.sourceSpecRefs) {
      const currentSpec = lensEntries.find((e) => e.lens === ref.lens)?.spec ?? null;
      const specChanged = Boolean(
        currentSpec && currentSpec.specificationId !== ref.specificationId,
      );
      for (const itemId of ref.itemIds) {
        const specNodeId = specItemNodeIdLookup.get(`${ref.lens}:${itemId}`);
        if (specNodeId) {
          addEdge({
            source: specNodeId,
            target: targetNodeId,
            relation: 'implemented_by',
            confidence: edgeConfidence,
            lens: ref.lens,
            isWarning: isWarning || specChanged,
            ...(specChanged
              ? { warningReason: 'Source specification was regenerated after this work item was planned.' }
              : {}),
          });
        }
      }
    }

    if (w.parentWorkItemId) {
      const parentNodeId = workItemIdToNodeId.get(w.parentWorkItemId);
      if (parentNodeId) {
        addEdge({
          source: parentNodeId,
          target: targetNodeId,
          relation: 'parent_of',
          confidence: 'confirmed',
        });
      }
    }

    for (const depId of w.dependencyWorkItemIds) {
      const depNodeId = workItemIdToNodeId.get(depId);
      if (depNodeId) {
        addEdge({
          source: depNodeId,
          target: targetNodeId,
          relation: 'depends_on',
          confidence: 'dependency',
          label: 'Blocks / depends',
        });
      }
    }
  }

  for (const m of jiraMappings) {
    if (latestPlanId && m.deliveryPlanId === latestPlanId) {
      continue;
    }
    if (m.mappingStatus !== 'created' || !m.jiraIssueKey) {
      continue;
    }
    const targetNodeId = `jira:${m.deliveryPlanId}:${m.workItemId}`;
    for (const reqId of m.sourceRequirementIds) {
      addEdge({
        source: `req:${reqId}`,
        target: targetNodeId,
        relation: 'implemented_by',
        confidence: 'confirmed',
        lens: m.responsibleTeam,
        isWarning: true,
        warningReason: 'Mapped from a previous delivery plan.',
      });
    }
    for (const ref of m.sourceSpecRefs) {
      for (const itemId of ref.itemIds) {
        const specNodeId = specItemNodeIdLookup.get(`${ref.lens}:${itemId}`);
        if (specNodeId) {
          addEdge({
            source: specNodeId,
            target: targetNodeId,
            relation: 'implemented_by',
            confidence: 'confirmed',
            lens: ref.lens,
            isWarning: true,
          });
        }
      }
    }
  }

  // Build adjacency summaries & coverage gap flags on nodes (never inventing missing work if stage read failed!)
  const incomingByNode = new Map<string, ExecutionGraphEdge[]>();
  const outgoingByNode = new Map<string, ExecutionGraphEdge[]>();
  for (const edge of edges) {
    if (!incomingByNode.has(edge.target)) {
      incomingByNode.set(edge.target, []);
    }
    incomingByNode.get(edge.target)!.push(edge);
    if (!outgoingByNode.has(edge.source)) {
      outgoingByNode.set(edge.source, []);
    }
    outgoingByNode.get(edge.source)!.push(edge);
  }

  let requirementsMissingSpecCoverage = 0;
  let requirementsMissingQaCoverage = 0;
  const anyTeamSpecGenerated = lensEntries.some((e) => e.spec !== null);

  for (const node of nodes) {
    const incoming = incomingByNode.get(node.id) ?? [];
    const outgoing = outgoingByNode.get(node.id) ?? [];
    node.counts.upstream = incoming.length;
    node.counts.downstream = outgoing.length;

    if (node.nodeType === 'requirement') {
      const findingTargets = outgoing.filter(
        (e) => nodeById.get(e.target)?.nodeType === 'finding',
      );
      const clrTargets = outgoing.filter(
        (e) => nodeById.get(e.target)?.nodeType === 'clarification',
      );
      const engTargets = outgoing.filter(
        (e) =>
          nodeById.get(e.target)?.nodeType === 'spec_item' &&
          nodeById.get(e.target)?.lens === 'engineering',
      );
      const designTargets = outgoing.filter(
        (e) =>
          nodeById.get(e.target)?.nodeType === 'spec_item' &&
          nodeById.get(e.target)?.lens === 'design',
      );
      const qaTargets = outgoing.filter(
        (e) =>
          nodeById.get(e.target)?.nodeType === 'spec_item' &&
          nodeById.get(e.target)?.lens === 'qa',
      );
      const jiraTargets = outgoing.filter(
        (e) => nodeById.get(e.target)?.nodeType === 'jira_item',
      );

      const totalSpecLinks = engTargets.length + designTargets.length + qaTargets.length;
      node.counts.findings = findingTargets.length;
      node.counts.clarifications = clrTargets.length;
      node.counts.engineeringSpecs = engTargets.length;
      node.counts.designSpecs = designTargets.length;
      node.counts.qaSpecs = qaTargets.length;
      node.counts.specs = totalSpecLinks;
      node.counts.jiraItems = jiraTargets.length;

      const warnings: string[] = [];
      if (anyTeamSpecGenerated && !anySpecUnavailable && totalSpecLinks === 0) {
        requirementsMissingSpecCoverage += 1;
        warnings.push('No linked Engineering, Design, or QA specification items.');
        node.hasMissingCoverage = true;
      }
      if (savedQaSpec && qaHealth === 'ready' && qaTargets.length === 0) {
        requirementsMissingQaCoverage += 1;
        warnings.push('No linked QA specification items.');
        node.hasMissingCoverage = true;
      }
      if (deliveryPlan && !jiraPlanUnavailable && node.jiraCoverageState === 'not_mapped') {
        warnings.push('Not mapped to any active Jira delivery work item.');
        node.hasMissingCoverage = true;
      }
      if (warnings.length > 0) {
        node.coverageWarnings = warnings;
      }
    } else if (node.nodeType === 'finding') {
      node.counts.specs = outgoing.filter(
        (e) => nodeById.get(e.target)?.nodeType === 'spec_item',
      ).length;
      node.counts.clarifications = outgoing.filter(
        (e) => nodeById.get(e.target)?.nodeType === 'clarification',
      ).length;
      node.counts.jiraItems = outgoing.filter(
        (e) => nodeById.get(e.target)?.nodeType === 'jira_item',
      ).length;
    } else if (node.nodeType === 'spec_item') {
      node.counts.jiraItems = outgoing.filter(
        (e) => nodeById.get(e.target)?.nodeType === 'jira_item',
      ).length;
    }
  }

  // Group definitions (overview cards for progressive disclosure)
  const buildStatusCounts = (ids: string[]) => {
    const counts: Record<string, number> = {};
    for (const id of ids) {
      const n = nodeById.get(id);
      if (n) {
        incrementCount(counts, n.status);
      }
    }
    return counts;
  };
  const countWarnings = (ids: string[]) =>
    ids.reduce((acc, id) => {
      const n = nodeById.get(id);
      if (n && (n.isStale || n.needsReview || n.hasMissingCoverage)) {
        return acc + 1;
      }
      return acc;
    }, 0);

  const approvedSpecsWithoutJiraCount = lensEntries.filter((entry) => {
    if (!entry.spec || entry.spec.review.status !== 'approved' || jiraPlanUnavailable) {
      return false;
    }
    if (!deliveryPlan) {
      return true;
    }
    const specId = entry.spec.specificationId;
    const hasLinkedWorkItem = activeWorkItems.some((w) =>
      w.sourceSpecRefs.some(
        (ref) => ref.lens === entry.lens && ref.specificationId === specId,
      ),
    );
    return !hasLinkedWorkItem;
  }).length;

  const unpublishedSpecsCount = lensEntries.filter(
    (entry) =>
      entry.spec !== null &&
      entry.pubStageHealth !== 'unavailable' &&
      !entry.pub?.publishedPageId,
  ).length;

  const groups: ExecutionGraphGroup[] = [
    {
      id: 'requirements',
      stage: 'requirements',
      title: 'Requirements',
      subtitle: savedExtraction
        ? `Extracted from PRD v${savedExtraction.pageVersion}`
        : undefined,
      totalCount: reqNodeIds.length,
      memberIds: reqNodeIds,
      statusCounts: buildStatusCounts(reqNodeIds),
      warningCount: countWarnings(reqNodeIds),
      stageHealth: extractionHealth,
      ...(extractionHealth === 'empty'
        ? { emptyReason: 'Run PRD analysis to extract requirements.' }
        : extractionHealth === 'unavailable'
          ? { emptyReason: 'Requirement records could not be read.' }
          : {}),
      isStale: isExtractionStale,
    },
    {
      id: 'intelligence',
      stage: 'intelligence',
      title: 'Intelligence & Clarifications',
      subtitle: savedIntelligence
        ? `${findings.length} finding(s) · ${intelligenceNodeIds.length - findings.length} clarification(s)`
        : undefined,
      totalCount: intelligenceNodeIds.length,
      memberIds: intelligenceNodeIds,
      statusCounts: buildStatusCounts(intelligenceNodeIds),
      warningCount: countWarnings(intelligenceNodeIds),
      stageHealth:
        intelligenceHealth === 'unavailable'
          ? 'unavailable'
          : intelligenceNodeIds.length > 0 || savedIntelligence
            ? 'ready'
            : 'empty',
      ...(intelligenceHealth === 'empty' && intelligenceNodeIds.length === 0
        ? { emptyReason: 'Run Requirements Intelligence to surface findings.' }
        : intelligenceHealth === 'unavailable'
          ? { emptyReason: 'Intelligence records could not be read.' }
          : {}),
      isStale: isIntelligenceStale,
    },
    ...lensEntries.map<ExecutionGraphGroup>((entry) => ({
      id: LENS_GROUP_ID[entry.lens],
      stage: 'specifications',
      title: `${LENS_LABEL[entry.lens]} Lens`,
      subtitle: entry.spec
        ? `${REVIEW_STATUS_LABEL[entry.spec.review.status]}${entry.specVersion ? ` · v${entry.specVersion}` : ''}${entry.effectivePubStatus === 'published' ? ' · Published' : entry.effectivePubStatus === 'update_available' ? ' · Update available' : ''}`
        : undefined,
      lens: entry.lens,
      totalCount: specMemberIds[entry.lens].length,
      memberIds: specMemberIds[entry.lens],
      statusCounts: buildStatusCounts(specMemberIds[entry.lens]),
      warningCount:
        countWarnings(specMemberIds[entry.lens]) +
        (entry.spec &&
        entry.spec.review.status === 'approved' &&
        !entry.pub?.publishedPageId &&
        entry.pubStageHealth !== 'unavailable'
          ? 1
          : 0),
      stageHealth: entry.stageHealth,
      ...(entry.stageHealth === 'empty'
        ? { emptyReason: `${LENS_LABEL[entry.lens]} specification not yet generated.` }
        : entry.stageHealth === 'unavailable'
          ? { emptyReason: `${LENS_LABEL[entry.lens]} specification could not be read.` }
          : {}),
      ...(entry.spec ? { reviewStatus: entry.spec.review.status } : {}),
      ...(entry.spec ? { publicationStatus: entry.effectivePubStatus } : {}),
      isStale: entry.isStale,
    })),
    {
      id: 'publications',
      stage: 'publications',
      title: 'Confluence Publications',
      subtitle: `${lensEntries.filter((e) => Boolean(e.pub?.publishedPageId)).length} of 3 published`,
      totalCount: publicationMemberIds.length,
      memberIds: publicationMemberIds,
      statusCounts: buildStatusCounts(publicationMemberIds),
      warningCount: countWarnings(publicationMemberIds),
      stageHealth: anyPubUnavailable
        ? 'unavailable'
        : publicationMemberIds.length > 0
          ? 'ready'
          : 'empty',
      ...(publicationMemberIds.length === 0 && !anyPubUnavailable
        ? { emptyReason: 'No team specifications have been published yet.' }
        : anyPubUnavailable
          ? { emptyReason: 'One or more publication records could not be read.' }
          : {}),
    },
    {
      id: 'jira',
      stage: 'jira',
      title: 'Jira Execution',
      subtitle: jiraAssociation
        ? `${jiraAssociation.projectKey} · ${jiraWorkItemsCreated} created${jiraPlannedItemsNotCreated > 0 ? ` · ${jiraPlannedItemsNotCreated} planned` : ''}`
        : jiraWorkItemsCreated > 0
          ? `${jiraWorkItemsCreated} created`
          : undefined,
      totalCount: jiraMemberIds.length,
      memberIds: jiraMemberIds,
      statusCounts: buildStatusCounts(jiraMemberIds),
      warningCount: countWarnings(jiraMemberIds),
      stageHealth: jiraStageUnavailable
        ? 'unavailable'
        : jiraMemberIds.length > 0
          ? 'ready'
          : 'empty',
      ...(jiraStageUnavailable
        ? { emptyReason: 'One or more Jira records could not be read.' }
        : !jiraAssociation && jiraMemberIds.length === 0
          ? { emptyReason: 'Jira delivery integration is not configured for this PRD.' }
          : jiraMemberIds.length === 0
            ? { emptyReason: 'Generate a delivery plan and create Jira issues to populate execution.' }
            : {}),
      isStale: traceabilitySnapshot.isPlanStale,
    },
  ];

  // Add spec-level publication edges referencing spec-group -> pub:<lens> (strictly matching persisted granularity!)
  for (const entry of lensEntries) {
    if (
      entry.pub &&
      (entry.pub.publishedPageId || entry.pub.publicationStatus === 'failed') &&
      entry.spec
    ) {
      const pubNodeId = `pub:${entry.lens}`;
      const isWarning =
        entry.effectivePubStatus === 'update_available' ||
        entry.effectivePubStatus === 'failed' ||
        entry.isStale;
      const specGroupId = LENS_GROUP_ID[entry.lens];
      const key = `group:${specGroupId}=>${pubNodeId}:published_as`;
      if (!edgeKeys.has(key)) {
        edgeKeys.add(key);
        edges.push({
          id: `edge:${key}`,
          source: `group:${specGroupId}`,
          target: pubNodeId,
          relation: 'published_as',
          confidence: 'confirmed',
          isWarning,
          ...(isWarning
            ? {
                warningReason:
                  entry.effectivePubStatus === 'failed'
                    ? 'Publication failed.'
                    : entry.effectivePubStatus === 'update_available'
                      ? 'Newer approved spec ready to publish.'
                      : 'Source specification is stale.',
              }
            : {}),
          sourceGroupId: specGroupId,
          targetGroupId: 'publications',
          lens: entry.lens,
        });
      }
    }
  }

  const stageHealth: Record<ExecutionGraphStageId, ExecutionGraphStageHealth> = {
    'source-prd': 'ready',
    requirements: extractionHealth,
    intelligence: intelligenceHealth,
    specifications: anySpecUnavailable
      ? 'unavailable'
      : anyTeamSpecGenerated
        ? 'ready'
        : 'empty',
    publications: anyPubUnavailable
      ? 'unavailable'
      : publicationMemberIds.length > 0
        ? 'ready'
        : 'empty',
    jira: jiraStageUnavailable || jiraImpactUnavailable
      ? 'unavailable'
      : jiraMemberIds.length > 0 || jiraAssociation
        ? 'ready'
        : 'empty',
  };

  const summary: ExecutionGraphSummaryMetrics = {
    totalRequirements: requirements.length,
    openFindings: findings.filter((f) => f.status === 'open').length,
    totalFindings: findings.length,
    approvedTeamSpecs: lensEntries.filter(
      (e) => e.spec?.review.status === 'approved',
    ).length,
    totalTeamSpecsGenerated: lensEntries.filter((e) => e.spec !== null).length,
    publishedPages: lensEntries.filter((e) => Boolean(e.pub?.publishedPageId)).length,
    totalSpecLenses: 3,
    jiraWorkItemsCreated,
    jiraPlannedItemsNotCreated,
    requirementsMappedToJira: traceabilitySnapshot.summary.mappedCount,
    requirementsPartiallyMappedToJira:
      traceabilitySnapshot.summary.partiallyMappedCount,
    requirementsNotMappedToJira: traceabilitySnapshot.summary.notMappedCount,
    requirementsNeedsReviewJira: traceabilitySnapshot.summary.needsReviewCount,
    requirementsMissingSpecCoverage,
    requirementsMissingQaCoverage,
    staleSpecsCount: lensEntries.filter((e) => e.spec !== null && e.isStale).length,
    unpublishedSpecsCount,
    approvedSpecsWithoutJiraCount,
    unmappedJiraIssuesCount,
    hasSourceChanges,
  };

  return {
    schemaVersion: '1.0',
    pageId: page.id,
    pageTitle: page.title,
    pageVersion: page.version.number,
    pageStatus: page.status,
    space: {
      id: page.space.id,
      ...(page.space.key ? { key: page.space.key } : {}),
      ...(page.space.name ? { name: page.space.name } : {}),
    },
    ...(page.webUrl ? { sourceWebUrl: page.webUrl } : {}),
    ...(page.version.createdAt ? { sourceUpdatedAt: page.version.createdAt } : {}),
    sourceRetrievedAt: page.retrievedAt,
    extractionId: currentExtractionId,
    intelligenceAnalysisId: currentIntelligenceAnalysisId,
    hasAnalysis: savedExtraction !== null,
    hasIntelligence: savedIntelligence !== null,
    hasAnyTeamSpec: anyTeamSpecGenerated,
    hasJiraProject: jiraAssociation !== null,
    hasDeliveryPlan: deliveryPlan !== null,
    isPartial: unavailableStages.length > 0,
    refreshedAt,
    unavailableStages,
    stageHealth,
    summary,
    sourceImpact,
    groups,
    nodes,
    edges,
    unrepresentableRelationships: [...UNREPRESENTABLE_RELATIONSHIPS],
  };
}

export interface PrdExecutionGraphServiceDependencies {
  extractionRepository?: Pick<AnalysisRepository, 'getByPageId'>;
  intelligenceRepository?: Pick<
    RequirementsIntelligenceRepository,
    'getLatestByPageId'
  >;
  engineeringSpecificationRepository?: Pick<
    EngineeringSpecificationRepository,
    'getLatestByPageId'
  >;
  designSpecificationRepository?: Pick<
    DesignSpecificationRepository,
    'getLatestByPageId'
  >;
  qaSpecificationRepository?: Pick<
    QaSpecificationRepository,
    'getLatestByPageId'
  >;
  publicationRepository?: Pick<ConfluencePublicationRepository, 'getByPageId'>;
  jiraProjectRepository?: Pick<JiraProjectRepository, 'getByPageId'>;
  deliveryPlanRepository?: Pick<DeliveryPlanRepository, 'getLatestByPageId'>;
  jiraIssueMappingRepository?: Pick<JiraIssueMappingRepository, 'listByPageId'>;
  jiraSyncRepository?: Pick<JiraSyncRepository, 'getImpactSnapshot'>;
}

export function createPrdExecutionGraphService(
  deps: PrdExecutionGraphServiceDependencies = {},
) {
  const extractionRepo = deps.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const engSpecRepo =
    deps.engineeringSpecificationRepository ?? engineeringSpecificationRepository;
  const designSpecRepo =
    deps.designSpecificationRepository ?? designSpecificationRepository;
  const qaSpecRepo =
    deps.qaSpecificationRepository ?? qaSpecificationRepository;
  const pubRepo = deps.publicationRepository ?? confluencePublicationRepository;
  const projectRepo = deps.jiraProjectRepository ?? jiraProjectRepository;
  const planRepo = deps.deliveryPlanRepository ?? deliveryPlanRepository;
  const mappingRepo =
    deps.jiraIssueMappingRepository ?? jiraIssueMappingRepository;
  const syncRepo = deps.jiraSyncRepository ?? jiraSyncRepository;

  async function getGraph(page: ConfluencePageData): Promise<PrdExecutionGraph> {
    // Exactly 12 parallel KVS reads: zero :orig:, zero history, zero job, zero pub:lock, zero sync-history,
    // and zero Confluence REST child-page discovery searches.
    const [
      extractionRes,
      intelligenceRes,
      engSpecRes,
      designSpecRes,
      qaSpecRes,
      engPubRes,
      designPubRes,
      qaPubRes,
      jiraProjectRes,
      deliveryPlanRes,
      jiraMappingsRes,
      impactSnapshotRes,
    ] = await Promise.allSettled([
      extractionRepo.getByPageId(page.id),
      intelligenceRepo.getLatestByPageId(page.id),
      engSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }),
      designSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }),
      qaSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }),
      pubRepo.getByPageId(page.id, 'engineering'),
      pubRepo.getByPageId(page.id, 'design'),
      pubRepo.getByPageId(page.id, 'qa'),
      projectRepo.getByPageId(page.id),
      planRepo.getLatestByPageId(page.id),
      mappingRepo.listByPageId(page.id),
      syncRepo.getImpactSnapshot(page.id),
    ]);

    const unavailableStages: ExecutionGraphUnavailableStage[] = [];

    const unwrap = <T>(
      result: PromiseSettledResult<T>,
      fallback: T,
      stage: ExecutionGraphStageId,
      key: string,
    ): T => {
      if (result.status === 'fulfilled') {
        return result.value;
      }
      unavailableStages.push({
        stage,
        key,
        message: formatErrorMessage(result.reason),
        retryable: true,
      });
      return fallback;
    };

    return assemblePrdExecutionGraph({
      page,
      savedExtraction: unwrap(extractionRes, null, 'requirements', 'extraction'),
      savedIntelligence: unwrap(
        intelligenceRes,
        null,
        'intelligence',
        'intelligence',
      ),
      savedEngSpec: unwrap(
        engSpecRes,
        null,
        'specifications',
        'spec:engineering',
      ),
      savedDesignSpec: unwrap(
        designSpecRes,
        null,
        'specifications',
        'spec:design',
      ),
      savedQaSpec: unwrap(qaSpecRes, null, 'specifications', 'spec:qa'),
      engPublication: unwrap(
        engPubRes,
        null,
        'publications',
        'pub:engineering',
      ),
      designPublication: unwrap(
        designPubRes,
        null,
        'publications',
        'pub:design',
      ),
      qaPublication: unwrap(qaPubRes, null, 'publications', 'pub:qa'),
      jiraAssociation: unwrap(jiraProjectRes, null, 'jira', 'jira:project'),
      deliveryPlan: unwrap(deliveryPlanRes, null, 'jira', 'jira:plan'),
      jiraMappings: unwrap(jiraMappingsRes, [], 'jira', 'jira:mappings'),
      impactSnapshot: unwrap(impactSnapshotRes, null, 'jira', 'jira:impact'),
      unavailableStages,
    });
  }

  return {
    getGraph,
    assemble: assemblePrdExecutionGraph,
  };
}

export const prdExecutionGraphService = createPrdExecutionGraphService();
