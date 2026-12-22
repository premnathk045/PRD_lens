import { evaluateLensSourceReadiness } from '../ai/services/DeliveryPlanGenerator';
import { getUnresolvedHighSeverityFindings } from '../ai/services/EngineeringSpecificationService';
import { deriveExtractionId } from '../ai/services/RequirementsIntelligenceService';
import { jiraProjectRepository } from '../repositories/JiraProjectRepository';
import {
  detectSourceChangesAgainstPlan,
  isJiraIssueActiveOrTerminal,
} from '../services/ChangeImpactService';
import { type ConfluenceService } from '../services/confluenceService';
import { deliveryPlanService } from '../services/DeliveryPlanService';
import { jiraService, type JiraService } from '../services/jiraService';
import { assemblePrdExecutionGraph } from '../services/PrdExecutionGraphService';
import { computeTraceabilitySnapshot } from '../services/TraceabilityService';
import type {
  ConfluencePageData,
  ConfluencePublicationRecord,
  ConfluencePublicationStatus,
  DeliveryPlanDocument,
  EngineeringClarification,
  EngineeringReviewStatus,
  FindingSeverity,
  PrdExecutionGraph,
  RequirementJiraCoverageState,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredQaSpecification,
  TeamLensId,
} from '../types/index';
import {
  authorizeRovoPrdAccess,
  buildRovoError,
  buildRovoPrdRef,
} from './rovoAuth';
import {
  deriveJobStatusLabel,
  loadRovoPrdSnapshot,
  type RovoDataLoaderRepositories,
  type RovoPrdSnapshot,
} from './rovoDataLoader';
import {
  formatUnavailableStages,
  ROVO_ACTION_KEYS,
  ROVO_MAX_EXAMPLE_ITEMS,
  ROVO_MAX_TEXT_PREVIEW,
  rovoBaseInputSchema,
  rovoChangeImpactInputSchema,
  type RovoActionErrorResult,
  type RovoActionHandlerContext,
  type RovoActionInvocationPayload,
  type RovoAssessReadinessSuccess,
  type RovoChangeImpactSuccess,
  type RovoGapList,
  type RovoLensContextSummary,
  type RovoPrepareDeliveryPlanSuccess,
  type RovoReadinessClassification,
  type RovoReadinessItem,
  type RovoTraceabilityGapsSuccess,
  type RovoWorkspaceContextSuccess,
} from './rovoTypes';

const ALL_LENSES: readonly TeamLensId[] = ['engineering', 'design', 'qa'];

export interface RovoActionDependencies {
  confluence?: ConfluenceService;
  jira?: JiraService;
  repos?: RovoDataLoaderRepositories;
  planService?: Pick<typeof deliveryPlanService, 'generatePlan'>;
  projectRepo?: Pick<typeof jiraProjectRepository, 'getByPageId'>;
}

function truncateText(value: string | undefined, max = ROVO_MAX_TEXT_PREVIEW): string {
  if (!value) {
    return '';
  }
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length <= max) {
    return normalized;
  }
  return `${normalized.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

function toGapList<T>(items: T[], limit = ROVO_MAX_EXAMPLE_ITEMS): RovoGapList<T> {
  return {
    totalCount: items.length,
    truncated: items.length > limit,
    items: items.slice(0, limit),
  };
}

function getSpecForLens(
  snapshot: RovoPrdSnapshot,
  lens: TeamLensId,
): StoredEngineeringSpecification | StoredDesignSpecification | StoredQaSpecification | null {
  switch (lens) {
    case 'engineering':
      return snapshot.savedEngSpec;
    case 'design':
      return snapshot.savedDesignSpec;
    case 'qa':
      return snapshot.savedQaSpec;
  }
}

function getPubForLens(
  snapshot: RovoPrdSnapshot,
  lens: TeamLensId,
): ConfluencePublicationRecord | null {
  switch (lens) {
    case 'engineering':
      return snapshot.engPublication;
    case 'design':
      return snapshot.designPublication;
    case 'qa':
      return snapshot.qaPublication;
  }
}

function computeEffectivePublicationStatus(
  pub: ConfluencePublicationRecord | null,
  spec: {
    specificationId: string;
    lastUpdatedAt: string;
    review: { status: EngineeringReviewStatus };
  } | null,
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

function getSpecVersion(
  spec: StoredEngineeringSpecification | StoredDesignSpecification | StoredQaSpecification,
): number | undefined {
  return 'specificationVersion' in spec && typeof spec.specificationVersion === 'number'
    ? spec.specificationVersion
    : undefined;
}

function computePlanStaleness(
  page: ConfluencePageData,
  plan: DeliveryPlanDocument | null,
  extractionId: string | null,
  intelligenceAnalysisId: string | null,
): boolean {
  if (!plan) {
    return false;
  }
  return (
    plan.pageVersion !== page.version.number ||
    (Boolean(extractionId) && plan.extractionId !== extractionId) ||
    (Boolean(intelligenceAnalysisId) &&
      plan.intelligenceAnalysisId !== intelligenceAnalysisId)
  );
}

function assembleGraphFromSnapshot(
  page: ConfluencePageData,
  snapshot: RovoPrdSnapshot,
): PrdExecutionGraph {
  return assemblePrdExecutionGraph({
    page,
    savedExtraction: snapshot.savedExtraction,
    savedIntelligence: snapshot.savedIntelligence,
    savedEngSpec: snapshot.savedEngSpec,
    savedDesignSpec: snapshot.savedDesignSpec,
    savedQaSpec: snapshot.savedQaSpec,
    engPublication: snapshot.engPublication,
    designPublication: snapshot.designPublication,
    qaPublication: snapshot.qaPublication,
    jiraAssociation: snapshot.jiraAssociation,
    deliveryPlan: snapshot.deliveryPlan,
    jiraMappings: snapshot.jiraMappings,
    impactSnapshot: snapshot.impactSnapshot,
    unavailableStages: snapshot.unavailableStages,
  });
}

function computeLensStaleness(
  page: ConfluencePageData,
  spec: StoredEngineeringSpecification | StoredDesignSpecification | StoredQaSpecification | null,
  extractionId: string | null,
  intelligenceAnalysisId: string | null,
): boolean {
  if (!spec) {
    return false;
  }
  return (
    !extractionId ||
    !intelligenceAnalysisId ||
    spec.pageVersion !== page.version.number ||
    spec.extractionId !== extractionId ||
    spec.intelligenceAnalysisId !== intelligenceAnalysisId
  );
}

function logRovoEvent(action: string, outcome: string, meta?: Record<string, unknown>): void {
  // Never log document contents, prompts, or secrets.
  console.info(
    JSON.stringify({
      component: 'rovo-action',
      action,
      outcome,
      ...(meta ?? {}),
    }),
  );
}

/**
 * Action A — Get PRD Workspace Context (read-only, 12 KVS reads).
 */
export async function handleGetPrdWorkspaceContext(
  payload: RovoActionInvocationPayload | undefined,
  context: ROVOContextCompat | undefined,
  deps: RovoActionDependencies = {},
): Promise<RovoWorkspaceContextSuccess | RovoActionErrorResult> {
  const parsed = rovoBaseInputSchema.safeParse(payload ?? {});
  if (!parsed.success) {
    return buildRovoError(
      ROVO_ACTION_KEYS.getWorkspaceContext,
      'INVALID_INPUT',
      'Invalid input. Expected an optional Confluence pageId string.',
      false,
    );
  }

  const auth = await authorizeRovoPrdAccess({
    action: ROVO_ACTION_KEYS.getWorkspaceContext,
    rawPageId: parsed.data.pageId,
    payload,
    context,
    confluence: deps.confluence,
  });
  if ('result' in auth) {
    logRovoEvent(ROVO_ACTION_KEYS.getWorkspaceContext, auth.result.error.code);
    return auth.result;
  }

  const { page } = auth;
  const snapshot = await loadRovoPrdSnapshot(page.id, {
    includeJobs: false,
    repos: deps.repos,
  });

  const extractionId = snapshot.savedExtraction
    ? deriveExtractionId(snapshot.savedExtraction)
    : null;
  const intelligenceAnalysisId = snapshot.savedIntelligence?.analysisId ?? null;

  const isExtractionStale = Boolean(
    snapshot.savedExtraction &&
      snapshot.savedExtraction.pageVersion !== page.version.number,
  );
  const isIntelligenceStale = Boolean(
    snapshot.savedIntelligence &&
      (!extractionId ||
        snapshot.savedIntelligence.source.pageVersion !== page.version.number ||
        snapshot.savedIntelligence.source.extractionId !== extractionId),
  );

  const staleStages: string[] = [];
  if (isExtractionStale) staleStages.push('extraction');
  if (isIntelligenceStale) staleStages.push('intelligence');

  const teamSpecs = {} as Record<TeamLensId, RovoLensContextSummary>;
  for (const lens of ALL_LENSES) {
    const spec = getSpecForLens(snapshot, lens);
    const pub = getPubForLens(snapshot, lens);
    const specUnavailable = snapshot.unavailableKeys.has(`spec:${lens}`);
    const pubUnavailable = snapshot.unavailableKeys.has(`pub:${lens}`);
    const isStale = computeLensStaleness(
      page,
      spec,
      extractionId,
      intelligenceAnalysisId,
    );
    if (isStale) staleStages.push(`${lens}_spec`);

    const publicationStatus: ConfluencePublicationStatus | 'unavailable' =
      pubUnavailable
        ? 'unavailable'
        : computeEffectivePublicationStatus(pub, spec, isStale);
    if (publicationStatus === 'update_available') {
      staleStages.push(`${lens}_publication`);
    }

    const specVersion = spec ? getSpecVersion(spec) : undefined;
    teamSpecs[lens] = {
      lens,
      exists: Boolean(spec),
      unavailable: specUnavailable,
      ...(spec ? { reviewStatus: spec.review.status } : {}),
      ...(spec ? { specificationId: spec.specificationId } : {}),
      ...(typeof specVersion === 'number' ? { specificationVersion: specVersion } : {}),
      ...(spec ? { pageVersion: spec.pageVersion } : {}),
      isStale,
      publicationStatus,
      ...(pub?.publishedPageId ? { publishedPageId: pub.publishedPageId } : {}),
      ...(pub?.publishedPageUrl ? { publishedPageUrl: pub.publishedPageUrl } : {}),
      ...(typeof pub?.publishedPageVersion === 'number'
        ? { publishedPageVersion: pub.publishedPageVersion }
        : {}),
      ...(spec?.lastUpdatedAt ? { lastUpdatedAt: spec.lastUpdatedAt } : {}),
    };
  }

  const isPlanStale = computePlanStaleness(
    page,
    snapshot.deliveryPlan,
    extractionId,
    intelligenceAnalysisId,
  );
  if (isPlanStale) staleStages.push('jira_delivery_plan');

  const graph = assembleGraphFromSnapshot(page, snapshot);
  const openFindings = snapshot.savedIntelligence
    ? snapshot.savedIntelligence.findings.filter((f) => f.status === 'open')
    : [];
  const criticalOpenFindings = openFindings.filter(
    (f) => f.severity === 'critical',
  ).length;
  const highOpenFindings = openFindings.filter((f) => f.severity === 'high').length;

  const createdIssueCount = snapshot.jiraMappings.filter(
    (m) => m.mappingStatus === 'created' && Boolean(m.jiraIssueKey),
  ).length;

  const hasSourceChanges = Boolean(
    snapshot.deliveryPlan &&
      detectSourceChangesAgainstPlan({
        page,
        plan: snapshot.deliveryPlan,
        extraction: snapshot.savedExtraction,
        intelligence: snapshot.savedIntelligence,
        engineeringSpec: snapshot.savedEngSpec,
        designSpec: snapshot.savedDesignSpec,
        qaSpec: snapshot.savedQaSpec,
      }).sourceChanges.length > 0,
  );

  logRovoEvent(ROVO_ACTION_KEYS.getWorkspaceContext, 'ok', {
    isPartial: graph.isPartial,
    staleCount: staleStages.length,
  });

  return {
    ok: true,
    action: ROVO_ACTION_KEYS.getWorkspaceContext,
    prd: buildRovoPrdRef(page),
    isPartial: snapshot.unavailableStages.length > 0,
    unavailableStages: formatUnavailableStages(snapshot.unavailableStages),
    freshness: {
      hasStaleArtifacts: staleStages.length > 0,
      staleStages,
    },
    extraction: {
      exists: Boolean(snapshot.savedExtraction),
      unavailable: snapshot.unavailableKeys.has('extraction'),
      ...(snapshot.savedExtraction
        ? {
            sourcePageVersion: snapshot.savedExtraction.pageVersion,
            extractionId: extractionId ?? undefined,
            analyzedAt: snapshot.savedExtraction.analyzedAt,
          }
        : {}),
      requirementCount:
        snapshot.savedExtraction?.extraction.requirements.length ?? 0,
      isStale: isExtractionStale,
    },
    intelligence: {
      exists: Boolean(snapshot.savedIntelligence),
      unavailable: snapshot.unavailableKeys.has('intelligence'),
      ...(snapshot.savedIntelligence
        ? {
            sourcePageVersion: snapshot.savedIntelligence.source.pageVersion,
            analysisId: snapshot.savedIntelligence.analysisId,
            generatedAt: snapshot.savedIntelligence.generatedAt,
          }
        : {}),
      totalFindings: snapshot.savedIntelligence?.findings.length ?? 0,
      openFindings: openFindings.length,
      criticalOpenFindings,
      highOpenFindings,
      isStale: isIntelligenceStale,
    },
    teamSpecs,
    jira: {
      connected: Boolean(snapshot.jiraAssociation),
      unavailable:
        snapshot.unavailableKeys.has('jira:project') ||
        snapshot.unavailableKeys.has('jira:plan'),
      ...(snapshot.jiraAssociation
        ? {
            projectKey: snapshot.jiraAssociation.projectKey,
            projectName: snapshot.jiraAssociation.projectName,
          }
        : {}),
      hasDeliveryPlan: Boolean(snapshot.deliveryPlan),
      ...(snapshot.deliveryPlan
        ? {
            deliveryPlanId: snapshot.deliveryPlan.deliveryPlanId,
            planStatus: snapshot.deliveryPlan.planStatus,
            planPageVersion: snapshot.deliveryPlan.pageVersion,
          }
        : {}),
      isPlanStale,
      totalWorkItems: snapshot.deliveryPlan?.validationSummary.totalItems ?? 0,
      approvedWorkItems:
        snapshot.deliveryPlan?.validationSummary.approvedCount ?? 0,
      createdIssueCount,
      hasSourceChanges,
    },
    traceabilitySummary: {
      totalRequirements: graph.summary.totalRequirements,
      mapped: graph.summary.requirementsMappedToJira,
      partially_mapped: graph.summary.requirementsPartiallyMappedToJira,
      not_mapped: graph.summary.requirementsNotMappedToJira,
      needs_review: graph.summary.requirementsNeedsReviewJira,
      requirementsMissingSpecCoverage:
        graph.summary.requirementsMissingSpecCoverage,
      requirementsMissingQaCoverage:
        graph.summary.requirementsMissingQaCoverage,
      unpublishedSpecsCount: graph.summary.unpublishedSpecsCount,
      approvedSpecsWithoutJiraCount:
        graph.summary.approvedSpecsWithoutJiraCount,
      unmappedJiraIssuesCount: graph.summary.unmappedJiraIssuesCount,
      staleSpecsCount: graph.summary.staleSpecsCount,
    },
    dataNote:
      'Summary built from persisted PRD Lenses records (compact view; full spec bodies omitted). Jira fields reflect persisted associations and synced mappings rather than a live Jira issue query.',
  };
}

/**
 * Action B — Assess PRD Readiness (read-only, 18 KVS reads incl. 6 lightweight job keys).
 * Returns categorical readiness only — never invents a numerical score.
 */
export async function handleAssessPrdReadiness(
  payload: RovoActionInvocationPayload | undefined,
  context: ROVOContextCompat | undefined,
  deps: RovoActionDependencies = {},
): Promise<RovoAssessReadinessSuccess | RovoActionErrorResult> {
  const parsed = rovoBaseInputSchema.safeParse(payload ?? {});
  if (!parsed.success) {
    return buildRovoError(
      ROVO_ACTION_KEYS.assessReadiness,
      'INVALID_INPUT',
      'Invalid input. Expected an optional Confluence pageId string.',
      false,
    );
  }

  const auth = await authorizeRovoPrdAccess({
    action: ROVO_ACTION_KEYS.assessReadiness,
    rawPageId: parsed.data.pageId,
    payload,
    context,
    confluence: deps.confluence,
  });
  if ('result' in auth) {
    logRovoEvent(ROVO_ACTION_KEYS.assessReadiness, auth.result.error.code);
    return auth.result;
  }

  const { page } = auth;
  const snapshot = await loadRovoPrdSnapshot(page.id, {
    includeJobs: true,
    repos: deps.repos,
  });

  const extractionId = snapshot.savedExtraction
    ? deriveExtractionId(snapshot.savedExtraction)
    : null;
  const intelligenceAnalysisId = snapshot.savedIntelligence?.analysisId ?? null;

  const isExtractionStale = Boolean(
    snapshot.savedExtraction &&
      snapshot.savedExtraction.pageVersion !== page.version.number,
  );
  const isIntelligenceStale = Boolean(
    snapshot.savedIntelligence &&
      (!extractionId ||
        snapshot.savedIntelligence.source.pageVersion !== page.version.number ||
        snapshot.savedIntelligence.source.extractionId !== extractionId),
  );

  const lensReadiness = evaluateLensSourceReadiness({
    pageVersion: page.version.number,
    extractionId,
    intelligenceAnalysisId,
    engineeringSpec: snapshot.savedEngSpec,
    designSpec: snapshot.savedDesignSpec,
    qaSpec: snapshot.savedQaSpec,
  });

  const findings = snapshot.savedIntelligence?.findings ?? [];
  const openFindings = findings.filter((f) => f.status === 'open');
  const openBySeverity: Record<FindingSeverity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };
  for (const f of openFindings) {
    openBySeverity[f.severity] += 1;
  }

  const openConflicts = openFindings.filter((f) => f.category === 'conflict');
  const openAmbiguities = openFindings.filter((f) => f.category === 'ambiguity');
  const openMissingRequirements = openFindings.filter(
    (f) => f.category === 'missing_requirement',
  );
  const openQuestions = openFindings.filter(
    (f) => f.category === 'unanswered_question',
  );
  const openRisks = openFindings.filter((f) => f.category === 'risk');
  const highSeverityUnresolved = snapshot.savedIntelligence
    ? getUnresolvedHighSeverityFindings(snapshot.savedIntelligence)
    : [];

  const allClarifications: EngineeringClarification[] = [
    ...(snapshot.savedEngSpec?.clarifications ?? []),
    ...(snapshot.savedDesignSpec?.clarifications ?? []),
    ...(snapshot.savedQaSpec?.clarifications ?? []),
  ];
  const clarificationsSummary = {
    total: allClarifications.length,
    approved: allClarifications.filter((c) => c.approvalStatus === 'approved')
      .length,
    pendingApproval: allClarifications.filter(
      (c) => c.approvalStatus === 'pending_approval',
    ).length,
    rejected: allClarifications.filter((c) => c.approvalStatus === 'rejected')
      .length,
  };

  const requirements = snapshot.savedExtraction?.extraction.requirements ?? [];
  const inferredRequirementCount = requirements.filter(
    (r) => r.evidenceClassification === 'inferred',
  ).length;

  const isPlanStale = computePlanStaleness(
    page,
    snapshot.deliveryPlan,
    extractionId,
    intelligenceAnalysisId,
  );
  const graph = assembleGraphFromSnapshot(page, snapshot);

  const extractionJobStatus = deriveJobStatusLabel(snapshot.jobs?.extraction);
  const intelligenceJobStatus = deriveJobStatusLabel(snapshot.jobs?.intelligence);

  const teamSpecsFacts = {} as RovoAssessReadinessSuccess['persistedFacts']['teamSpecs'];
  const teamReadiness = {} as RovoAssessReadinessSuccess['assessment']['teamReadiness'];
  const blockers: RovoReadinessItem[] = [];
  const risks: RovoReadinessItem[] = [];
  const missingInformation: RovoReadinessItem[] = [];
  const recommendedNextActions: string[] = [];

  if (snapshot.unavailableStages.length > 0) {
    for (const s of snapshot.unavailableStages) {
      missingInformation.push({
        category: 'data_availability',
        severity: 'high',
        summary: `Stage "${s.key}" could not be retrieved from storage; readiness for this stage is unknown.`,
        sourceRef: s.key,
        targetSection:
          s.stage === 'requirements'
            ? 'requirements'
            : s.stage === 'intelligence'
              ? 'intelligence'
              : s.stage === 'specifications'
                ? 'team-lenses'
                : s.stage === 'publications'
                  ? 'publications'
                  : 'jira-delivery',
      });
    }
  }

  if (page.body.isEmpty) {
    blockers.push({
      category: 'extraction',
      severity: 'blocker',
      summary: 'Source Confluence PRD page body is empty.',
      sourceRef: page.id,
      sourceVersion: page.version.number,
      targetSection: 'requirements',
    });
    recommendedNextActions.push(
      'Add product requirements content to the Confluence PRD page and refresh.',
    );
  }

  if (!snapshot.savedExtraction && !snapshot.unavailableKeys.has('extraction')) {
    blockers.push({
      category: 'extraction',
      severity: 'blocker',
      summary:
        extractionJobStatus === 'running'
          ? 'Requirements extraction is currently running in the background.'
          : extractionJobStatus === 'failed'
            ? 'The latest requirements extraction job failed; no saved extraction exists.'
            : 'Requirements extraction has not been run yet.',
      sourceRef: page.id,
      sourceVersion: page.version.number,
      targetSection: 'requirements',
    });
    recommendedNextActions.push(
      extractionJobStatus === 'running'
        ? 'Wait for requirements extraction to finish in PRD Lenses → Requirements.'
        : 'Run requirements extraction in PRD Lenses → Requirements.',
    );
  } else if (isExtractionStale && snapshot.savedExtraction) {
    blockers.push({
      category: 'extraction',
      severity: 'blocker',
      summary: `Requirements extraction is stale (captured from v${snapshot.savedExtraction.pageVersion}; current PRD is v${page.version.number}).`,
      sourceRef: extractionId ?? undefined,
      sourceVersion: snapshot.savedExtraction.pageVersion,
      targetSection: 'requirements',
    });
    recommendedNextActions.push(
      `Re-extract requirements for PRD v${page.version.number} in PRD Lenses → Requirements.`,
    );
  }

  if (
    !snapshot.savedIntelligence &&
    !snapshot.unavailableKeys.has('intelligence')
  ) {
    blockers.push({
      category: 'intelligence',
      severity: 'blocker',
      summary:
        intelligenceJobStatus === 'running'
          ? 'Requirements Intelligence analysis is currently running.'
          : intelligenceJobStatus === 'failed'
            ? 'The latest Requirements Intelligence job failed; no saved analysis exists.'
            : 'Requirements Intelligence has not been run yet.',
      targetSection: 'intelligence',
    });
    recommendedNextActions.push(
      'Run Requirements Intelligence in PRD Lenses → Intelligence.',
    );
  } else if (isIntelligenceStale && snapshot.savedIntelligence) {
    blockers.push({
      category: 'intelligence',
      severity: 'blocker',
      summary: `Requirements Intelligence is stale (source v${snapshot.savedIntelligence.source.pageVersion}; current PRD is v${page.version.number}).`,
      sourceRef: snapshot.savedIntelligence.analysisId,
      sourceVersion: snapshot.savedIntelligence.source.pageVersion,
      targetSection: 'intelligence',
    });
    recommendedNextActions.push(
      'Refresh Requirements Intelligence in PRD Lenses → Intelligence.',
    );
  }

  if (highSeverityUnresolved.length > 0) {
    for (const f of highSeverityUnresolved.slice(0, 8)) {
      const target =
        f.severity === 'critical' || f.category === 'conflict'
          ? blockers
          : risks;
      target.push({
        category: f.category === 'conflict' ? 'conflict' : 'intelligence',
        severity: f.severity === 'critical' ? 'blocker' : 'high',
        summary: `[${f.id}] (${f.severity} ${f.category}) ${truncateText(f.title, 140)}`,
        sourceRef: f.id,
        sourceVersion: snapshot.savedIntelligence?.source.pageVersion,
        targetSection: 'intelligence',
      });
    }
    recommendedNextActions.push(
      `Resolve or triage ${highSeverityUnresolved.length} unresolved critical/high-severity finding(s) in PRD Lenses → Intelligence.`,
    );
  }

  if (openMissingRequirements.length > 0 || openAmbiguities.length > 0) {
    missingInformation.push({
      category: 'intelligence',
      severity: 'high',
      summary: `${openMissingRequirements.length} open missing-requirement and ${openAmbiguities.length} open ambiguity finding(s) remain unresolved.`,
      sourceRef: intelligenceAnalysisId ?? undefined,
      targetSection: 'intelligence',
    });
  }

  if (openQuestions.length > 0) {
    missingInformation.push({
      category: 'clarification',
      severity: 'medium',
      summary: `${openQuestions.length} unanswered question finding(s) remain open in Requirements Intelligence.`,
      sourceRef: intelligenceAnalysisId ?? undefined,
      targetSection: 'intelligence',
    });
  }

  if (clarificationsSummary.pendingApproval > 0) {
    risks.push({
      category: 'clarification',
      severity: 'medium',
      summary: `${clarificationsSummary.pendingApproval} clarification(s) across team specifications are pending approval.`,
      targetSection: 'team-lenses',
    });
    recommendedNextActions.push(
      'Review and approve pending clarifications in PRD Lenses → Team Lenses.',
    );
  }

  if (inferredRequirementCount > 0) {
    risks.push({
      category: 'extraction',
      severity: 'medium',
      summary: `${inferredRequirementCount} of ${requirements.length} extracted requirement(s) are classified as inferred rather than explicit PRD statements.`,
      sourceRef: extractionId ?? undefined,
      targetSection: 'requirements',
    });
  }

  for (const lens of ALL_LENSES) {
    const spec = getSpecForLens(snapshot, lens);
    const pub = getPubForLens(snapshot, lens);
    const evaluated = lensReadiness[lens];
    const specUnavailable = snapshot.unavailableKeys.has(`spec:${lens}`);
    const pubUnavailable = snapshot.unavailableKeys.has(`pub:${lens}`);
    const jobStatus = deriveJobStatusLabel(snapshot.jobs?.[lens]);
    const isStale = evaluated.isStale;
    const publicationStatus: ConfluencePublicationStatus | 'unavailable' =
      pubUnavailable
        ? 'unavailable'
        : computeEffectivePublicationStatus(pub, spec, isStale);

    teamSpecsFacts[lens] = {
      reviewStatus: specUnavailable
        ? 'unavailable'
        : (evaluated.reviewStatus ?? 'missing'),
      isStale,
      includedForDeliveryPlan: evaluated.included,
      ...(evaluated.unavailableReason
        ? { unavailableReason: evaluated.unavailableReason }
        : {}),
      ...(spec ? { specificationId: spec.specificationId } : {}),
      ...(spec && typeof getSpecVersion(spec) === 'number'
        ? { specificationVersion: getSpecVersion(spec) }
        : {}),
      ...(spec ? { pageVersion: spec.pageVersion } : {}),
      jobStatus,
      publicationStatus,
      ...(pub?.publishedPageUrl ? { publishedPageUrl: pub.publishedPageUrl } : {}),
    };

    const reasons: string[] = [];
    let teamClass: RovoReadinessClassification = 'ready';

    if (specUnavailable) {
      teamClass = 'insufficient_data';
      reasons.push(`Persisted ${lens} specification could not be loaded.`);
    } else if (!spec) {
      teamClass = 'blocked';
      reasons.push(
        jobStatus === 'running'
          ? `${lens} specification generation is currently running.`
          : jobStatus === 'failed'
            ? `${lens} specification generation failed.`
            : `${lens} specification has not been generated yet.`,
      );
      blockers.push({
        category: 'team_spec',
        severity: 'blocker',
        summary: `${lens.toUpperCase()} specification is missing.`,
        targetSection: 'team-lenses',
      });
    } else if (isStale) {
      teamClass = 'blocked';
      reasons.push(
        `${lens} specification (v${spec.pageVersion}) is stale relative to PRD v${page.version.number} or upstream analysis.`,
      );
      blockers.push({
        category: 'team_spec',
        severity: 'blocker',
        summary: `${lens.toUpperCase()} specification (${spec.specificationId}) is stale.`,
        sourceRef: spec.specificationId,
        sourceVersion: spec.pageVersion,
        targetSection: 'team-lenses',
      });
    } else if (spec.review.status !== 'approved') {
      teamClass = 'conditionally_ready';
      reasons.push(
        `${lens} specification review status is "${spec.review.status}" (approval required before publishing and delivery planning).`,
      );
      risks.push({
        category: 'team_spec',
        severity: 'high',
        summary: `${lens.toUpperCase()} specification (${spec.specificationId}) is "${spec.review.status}" and not yet approved.`,
        sourceRef: spec.specificationId,
        sourceVersion: spec.pageVersion,
        targetSection: 'team-lenses',
      });
    } else {
      reasons.push(`${lens} specification is current and approved.`);
      if (publicationStatus === 'not_published') {
        teamClass = 'conditionally_ready';
        reasons.push(`Approved ${lens} specification has not been published to Confluence yet.`);
        risks.push({
          category: 'publication',
          severity: 'medium',
          summary: `Approved ${lens.toUpperCase()} specification is not yet published as a Confluence child page.`,
          sourceRef: spec.specificationId,
          targetSection: 'publications',
        });
      } else if (publicationStatus === 'update_available') {
        teamClass = 'conditionally_ready';
        reasons.push(`Published ${lens} child page has a newer approved specification update available.`);
      } else if (publicationStatus === 'failed') {
        teamClass = 'conditionally_ready';
        reasons.push(`Last Confluence publication attempt for ${lens} failed.`);
      }
    }

    // Surface dependency/conflict signals from graph summary without duplicating full spec body.
    if (
      lens === 'qa' &&
      spec &&
      !snapshot.unavailableKeys.has('spec:qa') &&
      graph.summary.requirementsMissingQaCoverage > 0
    ) {
      risks.push({
        category: 'dependency',
        severity: 'high',
        summary: `${graph.summary.requirementsMissingQaCoverage} requirement(s) have no linked QA specification items.`,
        sourceRef: spec.specificationId,
        targetSection: 'execution-map',
      });
      if (teamClass === 'ready') {
        teamClass = 'conditionally_ready';
      }
      reasons.push(
        `${graph.summary.requirementsMissingQaCoverage} requirement(s) lack linked QA spec items.`,
      );
    }

    teamReadiness[lens] = {
      classification: teamClass,
      reasons,
    };
  }

  if (
    !snapshot.jiraAssociation &&
    !snapshot.unavailableKeys.has('jira:project')
  ) {
    risks.push({
      category: 'jira',
      severity: 'medium',
      summary: 'No Jira project is connected to this PRD yet.',
      targetSection: 'jira-delivery',
    });
  } else if (isPlanStale && snapshot.deliveryPlan) {
    risks.push({
      category: 'jira',
      severity: 'high',
      summary: `Existing Jira delivery plan (${snapshot.deliveryPlan.deliveryPlanId}) is stale (v${snapshot.deliveryPlan.pageVersion} vs PRD v${page.version.number}).`,
      sourceRef: snapshot.deliveryPlan.deliveryPlanId,
      sourceVersion: snapshot.deliveryPlan.pageVersion,
      targetSection: 'jira-delivery',
    });
  }

  if (
    blockers.some((b) => b.category === 'team_spec') &&
    !recommendedNextActions.some((a) => a.includes('Team Lenses'))
  ) {
    recommendedNextActions.push(
      'Generate or refresh missing/stale team specifications in PRD Lenses → Team Lenses.',
    );
  }
  if (
    ALL_LENSES.some(
      (l) =>
        teamSpecsFacts[l].reviewStatus === 'draft' ||
        teamSpecsFacts[l].reviewStatus === 'in_review',
    )
  ) {
    recommendedNextActions.push(
      'Complete review and approval for unapproved team specifications in PRD Lenses → Team Lenses.',
    );
  }
  if (graph.summary.unpublishedSpecsCount > 0) {
    recommendedNextActions.push(
      `Publish ${graph.summary.unpublishedSpecsCount} unpublished specification(s) in PRD Lenses → Publications.`,
    );
  }
  if (!snapshot.jiraAssociation && !snapshot.unavailableKeys.has('jira:project')) {
    recommendedNextActions.push(
      'Connect a primary Jira project in PRD Lenses → Jira Delivery.',
    );
  } else if (
    snapshot.jiraAssociation &&
    lensReadiness.allApprovedAndCurrent &&
    (!snapshot.deliveryPlan || isPlanStale)
  ) {
    recommendedNextActions.push(
      'Prepare a draft Jira delivery plan from the approved specifications.',
    );
  }

  const hasCriticalDataUnavailable =
    snapshot.unavailableKeys.has('extraction') ||
    snapshot.unavailableKeys.has('intelligence') ||
    ALL_LENSES.some((l) => snapshot.unavailableKeys.has(`spec:${l}`));

  let classification: RovoReadinessClassification;
  if (
    hasCriticalDataUnavailable &&
    !blockers.some((b) => b.category !== 'team_spec')
  ) {
    classification = 'insufficient_data';
  } else if (blockers.length > 0) {
    classification = 'blocked';
  } else if (
    risks.length > 0 ||
    missingInformation.length > 0 ||
    !lensReadiness.allApprovedAndCurrent
  ) {
    classification = 'conditionally_ready';
  } else {
    classification = 'ready';
  }

  const createdIssueCount = snapshot.jiraMappings.filter(
    (m) => m.mappingStatus === 'created' && Boolean(m.jiraIssueKey),
  ).length;

  logRovoEvent(ROVO_ACTION_KEYS.assessReadiness, 'ok', {
    classification,
    blockerCount: blockers.length,
    isPartial: snapshot.unavailableStages.length > 0,
  });

  return {
    ok: true,
    action: ROVO_ACTION_KEYS.assessReadiness,
    prd: buildRovoPrdRef(page),
    isPartial: snapshot.unavailableStages.length > 0,
    unavailableStages: formatUnavailableStages(snapshot.unavailableStages),
    persistedFacts: {
      extraction: {
        exists: Boolean(snapshot.savedExtraction),
        unavailable: snapshot.unavailableKeys.has('extraction'),
        isStale: isExtractionStale,
        ...(snapshot.savedExtraction
          ? { sourcePageVersion: snapshot.savedExtraction.pageVersion }
          : {}),
        requirementCount: requirements.length,
        inferredRequirementCount,
        jobStatus: extractionJobStatus,
      },
      intelligence: {
        exists: Boolean(snapshot.savedIntelligence),
        unavailable: snapshot.unavailableKeys.has('intelligence'),
        isStale: isIntelligenceStale,
        ...(snapshot.savedIntelligence
          ? { sourcePageVersion: snapshot.savedIntelligence.source.pageVersion }
          : {}),
        totalFindings: findings.length,
        openFindings: openFindings.length,
        openBySeverity,
        openConflicts: openConflicts.length,
        openAmbiguities: openAmbiguities.length,
        openMissingRequirements: openMissingRequirements.length,
        openQuestions: openQuestions.length,
        openRisks: openRisks.length,
        jobStatus: intelligenceJobStatus,
      },
      clarifications: clarificationsSummary,
      teamSpecs: teamSpecsFacts,
      jira: {
        projectConnected: Boolean(snapshot.jiraAssociation),
        ...(snapshot.jiraAssociation
          ? { projectKey: snapshot.jiraAssociation.projectKey }
          : {}),
        hasDeliveryPlan: Boolean(snapshot.deliveryPlan),
        ...(snapshot.deliveryPlan
          ? {
              deliveryPlanId: snapshot.deliveryPlan.deliveryPlanId,
              planStatus: snapshot.deliveryPlan.planStatus,
            }
          : {}),
        isPlanStale,
        createdIssueCount,
      },
      traceabilityCounts: {
        mapped: graph.summary.requirementsMappedToJira,
        partially_mapped: graph.summary.requirementsPartiallyMappedToJira,
        not_mapped: graph.summary.requirementsNotMappedToJira,
        needs_review: graph.summary.requirementsNeedsReviewJira,
        requirementsMissingSpecCoverage:
          graph.summary.requirementsMissingSpecCoverage,
        requirementsMissingQaCoverage:
          graph.summary.requirementsMissingQaCoverage,
      },
    },
    assessment: {
      note: 'Categorical readiness derived deterministically from persisted PRD Lenses records (no numerical score is defined by the product). Clearly distinguish persistedFacts from this assessment.',
      classification,
      blockers,
      risks,
      missingInformation,
      teamReadiness,
      recommendedNextActions: Array.from(new Set(recommendedNextActions)),
    },
  };
}

/**
 * Action C — Get Traceability Gaps (read-only, 12 KVS reads).
 * Preserves exact Jira coverage states: not_mapped, partially_mapped, mapped, needs_review.
 */
export async function handleGetTraceabilityGaps(
  payload: RovoActionInvocationPayload | undefined,
  context: ROVOContextCompat | undefined,
  deps: RovoActionDependencies = {},
): Promise<RovoTraceabilityGapsSuccess | RovoActionErrorResult> {
  const parsed = rovoBaseInputSchema.safeParse(payload ?? {});
  if (!parsed.success) {
    return buildRovoError(
      ROVO_ACTION_KEYS.getTraceabilityGaps,
      'INVALID_INPUT',
      'Invalid input. Expected an optional Confluence pageId string.',
      false,
    );
  }

  const auth = await authorizeRovoPrdAccess({
    action: ROVO_ACTION_KEYS.getTraceabilityGaps,
    rawPageId: parsed.data.pageId,
    payload,
    context,
    confluence: deps.confluence,
  });
  if ('result' in auth) {
    logRovoEvent(ROVO_ACTION_KEYS.getTraceabilityGaps, auth.result.error.code);
    return auth.result;
  }

  const { page } = auth;
  const snapshot = await loadRovoPrdSnapshot(page.id, {
    includeJobs: false,
    repos: deps.repos,
  });

  const extractionId = snapshot.savedExtraction
    ? deriveExtractionId(snapshot.savedExtraction)
    : null;
  const intelligenceAnalysisId = snapshot.savedIntelligence?.analysisId ?? null;
  const graph = assembleGraphFromSnapshot(page, snapshot);

  const traceability = computeTraceabilitySnapshot({
    page,
    plan: snapshot.deliveryPlan,
    mappings: snapshot.jiraMappings,
    requirements: snapshot.savedExtraction?.extraction.requirements ?? [],
    findings: snapshot.savedIntelligence?.findings ?? [],
    currentExtractionId: extractionId,
    currentIntelligenceAnalysisId: intelligenceAnalysisId,
  });

  const coverageStateCounts: Record<RequirementJiraCoverageState, number> = {
    mapped: traceability.summary.mappedCount,
    partially_mapped: traceability.summary.partiallyMappedCount,
    not_mapped: traceability.summary.notMappedCount,
    needs_review: traceability.summary.needsReviewCount,
  };

  const anySpecUnavailable =
    snapshot.unavailableKeys.has('spec:engineering') ||
    snapshot.unavailableKeys.has('spec:design') ||
    snapshot.unavailableKeys.has('spec:qa');
  const qaUnavailable = snapshot.unavailableKeys.has('spec:qa');
  const anySpecGenerated = Boolean(
    snapshot.savedEngSpec || snapshot.savedDesignSpec || snapshot.savedQaSpec,
  );

  const missingSpecItems = anySpecUnavailable || !anySpecGenerated
    ? []
    : graph.nodes
        .filter(
          (n) =>
            n.nodeType === 'requirement' &&
            (n.counts.specs ?? 0) === 0,
        )
        .map((n) => ({
          requirementId: n.code ?? n.id.replace(/^req:/, ''),
          title: truncateText(n.title, 120),
          priority: n.requirementPriority ?? 'unspecified',
          coverageState: n.jiraCoverageState ?? 'not_mapped',
          warnings: n.coverageWarnings.slice(0, 4),
        }));

  const missingQaItems = qaUnavailable || !snapshot.savedQaSpec
    ? []
    : graph.nodes
        .filter(
          (n) =>
            n.nodeType === 'requirement' &&
            (n.counts.qaSpecs ?? 0) === 0,
        )
        .map((n) => ({
          requirementId: n.code ?? n.id.replace(/^req:/, ''),
          title: truncateText(n.title, 120),
          priority: n.requirementPriority ?? 'unspecified',
          coverageState: n.jiraCoverageState ?? 'not_mapped',
          warnings: n.coverageWarnings.slice(0, 4),
        }));

  const approvedUnpublishedSpecs: RovoTraceabilityGapsSuccess['approvedUnpublishedSpecs']['items'] =
    [];
  for (const lens of ALL_LENSES) {
    if (
      snapshot.unavailableKeys.has(`spec:${lens}`) ||
      snapshot.unavailableKeys.has(`pub:${lens}`)
    ) {
      continue;
    }
    const spec = getSpecForLens(snapshot, lens);
    const pub = getPubForLens(snapshot, lens);
    if (!spec || spec.review.status !== 'approved') {
      continue;
    }
    const isStale = computeLensStaleness(
      page,
      spec,
      extractionId,
      intelligenceAnalysisId,
    );
    const pubStatus = computeEffectivePublicationStatus(pub, spec, isStale);
    if (pubStatus !== 'published') {
      approvedUnpublishedSpecs.push({
        lens,
        specificationId: spec.specificationId,
        reviewStatus: spec.review.status,
        publicationStatus: pubStatus,
        isStale,
      });
    }
  }

  const jiraPlanUnavailable = snapshot.unavailableKeys.has('jira:plan');
  const specNodesWithJiraEdge = new Set<string>();
  for (const edge of graph.edges) {
    if (edge.relation === 'implemented_by' && edge.source.startsWith('spec:')) {
      specNodesWithJiraEdge.add(edge.source);
    }
  }
  const specItemsWithoutJira = jiraPlanUnavailable
    ? []
    : graph.nodes
        .filter(
          (n) => n.stage === 'specifications' && !specNodesWithJiraEdge.has(n.id),
        )
        .map((n) => ({
          nodeId: n.id,
          lens: n.lens ?? 'engineering',
          ...(n.code ? { code: n.code } : {}),
          title: truncateText(n.title, 120),
          ...(n.specSectionKey ? { sectionKey: n.specSectionKey } : {}),
          isStale: n.isStale,
        }));

  const jiraIssuesWithoutRequirements = snapshot.unavailableKeys.has('jira:mappings')
    ? []
    : graph.nodes
        .filter(
          (n) =>
            n.nodeType === 'jira_item' &&
            Boolean(n.jiraIssueKey) &&
            !n.isPlannedOnly &&
            (n.counts.upstream ?? 0) === 0,
        )
        .map((n) => ({
          jiraIssueKey: n.jiraIssueKey!,
          summary: truncateText(n.title, 120),
          ...(n.jiraStatus ? { jiraStatus: n.jiraStatus } : {}),
          ...(n.externalUrl ? { externalUrl: n.externalUrl } : {}),
          ...(n.deliveryPlanId ? { deliveryPlanId: n.deliveryPlanId } : {}),
        }));

  const staleDownstreamArtifacts = graph.nodes
    .filter((n) => n.isStale && n.stage !== 'source-prd')
    .map((n) => ({
      stage: n.stage,
      nodeId: n.id,
      title: truncateText(n.title, 120),
      ...(n.lens ? { lens: n.lens } : {}),
      statusLabel: n.statusLabel,
      warnings: n.coverageWarnings.slice(0, 4),
    }));

  const relationshipsRequiringReview = graph.nodes
    .filter((n) => n.needsReview || n.jiraCoverageState === 'needs_review')
    .map((n) => ({
      id: n.id,
      nodeType: n.nodeType,
      title: truncateText(n.title, 120),
      statusLabel: n.statusLabel,
      ...(n.jiraCoverageState ? { coverageState: n.jiraCoverageState } : {}),
      warnings: n.coverageWarnings.slice(0, 4),
    }));

  const interpretationNotes: string[] = [
    'Gap counts distinguish unavailableStages (failed storage reads) from confirmed lack of coverage.',
  ];
  if (!snapshot.savedExtraction && !snapshot.unavailableKeys.has('extraction')) {
    interpretationNotes.push(
      'No requirements extraction exists yet, so requirement-level coverage counts are zero because extraction has not run.',
    );
  }
  if (!snapshot.savedQaSpec && !qaUnavailable) {
    interpretationNotes.push(
      'No QA specification exists yet; missingQaCoverage list is empty to distinguish missing spec generation from unlinked requirements inside an existing QA spec.',
    );
  }
  if (!snapshot.deliveryPlan && !jiraPlanUnavailable) {
    interpretationNotes.push(
      'No Jira delivery plan exists yet; all extracted requirements remain not_mapped until a delivery plan is generated and Jira issues are created.',
    );
  }

  logRovoEvent(ROVO_ACTION_KEYS.getTraceabilityGaps, 'ok', {
    isPartial: graph.isPartial,
    notMapped: coverageStateCounts.not_mapped,
    needsReview: coverageStateCounts.needs_review,
  });

  return {
    ok: true,
    action: ROVO_ACTION_KEYS.getTraceabilityGaps,
    prd: buildRovoPrdRef(page),
    isPartial: snapshot.unavailableStages.length > 0,
    unavailableStages: formatUnavailableStages(snapshot.unavailableStages),
    dataInterpretationNote: interpretationNotes.join(' '),
    coverageStateCounts,
    missingSpecCoverage: toGapList(missingSpecItems),
    missingQaCoverage: toGapList(missingQaItems),
    approvedUnpublishedSpecs: toGapList(approvedUnpublishedSpecs),
    specItemsWithoutJira: toGapList(specItemsWithoutJira),
    jiraIssuesWithoutRequirements: toGapList(jiraIssuesWithoutRequirements),
    staleDownstreamArtifacts: toGapList(staleDownstreamArtifacts),
    relationshipsRequiringReview: toGapList(relationshipsRequiringReview),
    unrepresentableRelationships: graph.unrepresentableRelationships,
  };
}

/**
 * Action D — Assess PRD Change Impact (strictly read-only, 12 KVS reads).
 * Reuses detectSourceChangesAgainstPlan + persisted StoredJiraChangeImpactSnapshot.
 */
export async function handleAssessPrdChangeImpact(
  payload: RovoActionInvocationPayload | undefined,
  context: ROVOContextCompat | undefined,
  deps: RovoActionDependencies = {},
): Promise<RovoChangeImpactSuccess | RovoActionErrorResult> {
  const parsed = rovoChangeImpactInputSchema.safeParse(payload ?? {});
  if (!parsed.success) {
    return buildRovoError(
      ROVO_ACTION_KEYS.assessChangeImpact,
      'INVALID_INPUT',
      'Invalid input. Expected optional pageId (string) and optional sourceVersion (positive integer).',
      false,
    );
  }

  const auth = await authorizeRovoPrdAccess({
    action: ROVO_ACTION_KEYS.assessChangeImpact,
    rawPageId: parsed.data.pageId,
    payload,
    context,
    confluence: deps.confluence,
  });
  if ('result' in auth) {
    logRovoEvent(ROVO_ACTION_KEYS.assessChangeImpact, auth.result.error.code);
    return auth.result;
  }

  const { page } = auth;
  const requestedSourceVersion = parsed.data.sourceVersion;
  const snapshot = await loadRovoPrdSnapshot(page.id, {
    includeJobs: false,
    repos: deps.repos,
  });

  const extractionId = snapshot.savedExtraction
    ? deriveExtractionId(snapshot.savedExtraction)
    : null;
  const intelligenceAnalysisId = snapshot.savedIntelligence?.analysisId ?? null;
  const limitations: string[] = [
    'PRD Lenses persists the current extraction snapshot and latest delivery-plan baseline rather than full historical Confluence page diffs.',
  ];

  if (
    typeof requestedSourceVersion === 'number' &&
    requestedSourceVersion !== page.version.number &&
    requestedSourceVersion !== snapshot.deliveryPlan?.pageVersion &&
    requestedSourceVersion !== snapshot.savedExtraction?.pageVersion
  ) {
    limitations.push(
      `Requested sourceVersion v${requestedSourceVersion} does not match the current PRD (v${page.version.number}), saved extraction (v${snapshot.savedExtraction?.pageVersion ?? 'none'}), or delivery plan baseline (v${snapshot.deliveryPlan?.pageVersion ?? 'none'}). Exact text diff for v${requestedSourceVersion} is not available.`,
    );
  }

  const detected = snapshot.deliveryPlan
    ? detectSourceChangesAgainstPlan({
        page,
        plan: snapshot.deliveryPlan,
        extraction: snapshot.savedExtraction,
        intelligence: snapshot.savedIntelligence,
        engineeringSpec: snapshot.savedEngSpec,
        designSpec: snapshot.savedDesignSpec,
        qaSpec: snapshot.savedQaSpec,
      })
    : { sourceChanges: [], affectedRequirementIds: [] };

  const confirmedSourceChanges = [...detected.sourceChanges];
  if (!snapshot.deliveryPlan && !snapshot.unavailableKeys.has('jira:plan')) {
    limitations.push(
      'No Jira delivery plan baseline exists yet. Comparing extraction/spec versions directly against the current Confluence PRD version instead.',
    );
    if (
      snapshot.savedExtraction &&
      snapshot.savedExtraction.pageVersion !== page.version.number
    ) {
      confirmedSourceChanges.push({
        sourceType: 'prd',
        description: `Confluence PRD updated from extraction baseline v${snapshot.savedExtraction.pageVersion} to v${page.version.number}.`,
        previousRef: `v${snapshot.savedExtraction.pageVersion}`,
        currentRef: `v${page.version.number}`,
      });
    }
  }

  const currentReqs = snapshot.savedExtraction?.extraction.requirements ?? [];
  const currentReqById = new Map(currentReqs.map((r) => [r.id, r]));
  const planReqById = new Map(
    (snapshot.deliveryPlan?.requirementCoverage ?? []).map((rc) => [
      rc.requirementId,
      rc,
    ]),
  );

  const createdMappings = snapshot.jiraMappings.filter(
    (m) => m.mappingStatus === 'created' && Boolean(m.jiraIssueKey),
  );
  const graph = assembleGraphFromSnapshot(page, snapshot);

  const reqNodeByCode = new Map(
    graph.nodes
      .filter((n) => n.nodeType === 'requirement' && n.code)
      .map((n) => [n.code!, n]),
  );

  const affectedReqIds = new Set(detected.affectedRequirementIds);
  if (
    !snapshot.deliveryPlan &&
    confirmedSourceChanges.length > 0 &&
    currentReqs.length > 0
  ) {
    // When PRD changed relative to extraction without a delivery plan, flag extracted requirements as potentially impacted.
    for (const r of currentReqs) {
      affectedReqIds.add(r.id);
    }
  }

  const affectedRequirements: RovoChangeImpactSuccess['potentialDownstreamImpact']['affectedRequirements']['items'] =
    Array.from(affectedReqIds).map((reqId) => {
      const curr = currentReqById.get(reqId);
      const prev = planReqById.get(reqId);
      const node = reqNodeByCode.get(reqId);
      const status:
        | 'added_or_modified_title'
        | 'removed'
        | 'potentially_impacted' = !curr
        ? 'removed'
        : !prev || prev.requirementTitle !== curr.title
          ? 'added_or_modified_title'
          : 'potentially_impacted';
      return {
        requirementId: reqId,
        title: truncateText(curr?.title ?? prev?.requirementTitle ?? reqId, 120),
        status,
        linkedSpecsCount: node?.counts.specs ?? 0,
        linkedJiraCount: node?.counts.jiraItems ?? 0,
      };
    });

  const potentiallyAffectedSpecs: RovoChangeImpactSuccess['potentialDownstreamImpact']['potentiallyAffectedSpecs'] =
    [];
  for (const lens of ALL_LENSES) {
    const spec = getSpecForLens(snapshot, lens);
    if (!spec) {
      continue;
    }
    const isStale = computeLensStaleness(
      page,
      spec,
      extractionId,
      intelligenceAnalysisId,
    );
    const planSpecChanged = confirmedSourceChanges.some(
      (c) => c.sourceType === lens,
    );
    if (isStale || planSpecChanged || confirmedSourceChanges.length > 0) {
      potentiallyAffectedSpecs.push({
        lens,
        specificationId: spec.specificationId,
        pageVersion: spec.pageVersion,
        reviewStatus: spec.review.status,
        isStale,
        impactReason: isStale
          ? `Specification was generated from PRD v${spec.pageVersion} (current PRD is v${page.version.number}) or outdated upstream analysis.`
          : planSpecChanged
            ? 'Specification changed after the current Jira delivery plan was generated.'
            : 'Potentially affected by upstream PRD/baseline changes; manual review recommended.',
      });
    }
  }

  const candidateMappings =
    affectedReqIds.size > 0
      ? createdMappings.filter((m) =>
          m.sourceRequirementIds.some((reqId) => affectedReqIds.has(reqId)),
        )
      : confirmedSourceChanges.length > 0
        ? createdMappings
        : [];

  const potentiallyAffectedJiraIssues = candidateMappings.map((m) => {
    const activeCheck = isJiraIssueActiveOrTerminal(
      m.jiraStatus,
      m.jiraStatusCategory,
    );
    return {
      jiraIssueKey: m.jiraIssueKey,
      summary: truncateText(m.summary, 120),
      ...(m.jiraStatus ? { jiraStatus: m.jiraStatus } : {}),
      ...(m.jiraStatusCategory ? { jiraStatusCategory: m.jiraStatusCategory } : {}),
      ...(activeCheck.flagged && activeCheck.warning
        ? { activeOrTerminalWarning: activeCheck.warning }
        : {}),
      sourceRequirementIds: m.sourceRequirementIds.slice(0, 10),
      ...(m.jiraIssueUrl ? { externalUrl: m.jiraIssueUrl } : {}),
    };
  });

  const recordedProposals = (snapshot.impactSnapshot?.proposals ?? []).map((p) => ({
    proposalId: p.proposalId,
    jiraIssueKey: p.jiraIssueKey,
    proposedSummary: truncateText(p.proposedSummary, 140),
    reviewStatus: p.reviewStatus,
    whatChanged: truncateText(p.whatChanged, 160),
    whyAffected: truncateText(p.whyAffected, 160),
    linkedRequirementIds: p.linkedRequirementIds.slice(0, 10),
  }));

  const traceabilityPaths: RovoChangeImpactSuccess['potentialDownstreamImpact']['traceabilityPaths']['items'] =
    [];
  for (const reqId of Array.from(affectedReqIds).slice(0, ROVO_MAX_EXAMPLE_ITEMS)) {
    const node = reqNodeByCode.get(reqId);
    const specLenses: TeamLensId[] = [];
    if ((node?.counts.engineeringSpecs ?? 0) > 0) specLenses.push('engineering');
    if ((node?.counts.designSpecs ?? 0) > 0) specLenses.push('design');
    if ((node?.counts.qaSpecs ?? 0) > 0) specLenses.push('qa');
    const jiraIssueKeys = createdMappings
      .filter((m) => m.sourceRequirementIds.includes(reqId))
      .map((m) => m.jiraIssueKey)
      .slice(0, 10);
    traceabilityPaths.push({
      requirementId: reqId,
      specLenses,
      jiraIssueKeys,
    });
  }

  const recommendedReviewActions: string[] = [];
  if (confirmedSourceChanges.length === 0) {
    recommendedReviewActions.push(
      'No confirmed version or ID changes were detected against the persisted baseline. If you just edited the PRD, confirm Confluence saved a new version.',
    );
  } else {
    if (
      snapshot.savedExtraction &&
      snapshot.savedExtraction.pageVersion !== page.version.number
    ) {
      recommendedReviewActions.push(
        `Re-extract requirements for PRD v${page.version.number} in PRD Lenses → Requirements, then refresh Requirements Intelligence.`,
      );
    }
    if (potentiallyAffectedSpecs.some((s) => s.isStale)) {
      recommendedReviewActions.push(
        'Review and regenerate stale team specifications in PRD Lenses → Team Lenses, then re-approve and update published Confluence child pages.',
      );
    }
    if (potentiallyAffectedJiraIssues.length > 0) {
      recommendedReviewActions.push(
        'Run the manual change-impact analysis and review proposals in PRD Lenses → Jira Delivery → Change Impact before updating any Jira issue.',
      );
    }
    recommendedReviewActions.push(
      'No automatic updates were made to specifications, Confluence pages, or Jira issues.',
    );
  }

  logRovoEvent(ROVO_ACTION_KEYS.assessChangeImpact, 'ok', {
    confirmedChanges: confirmedSourceChanges.length,
    impactedReqs: affectedRequirements.length,
    impactedJira: potentiallyAffectedJiraIssues.length,
  });

  return {
    ok: true,
    action: ROVO_ACTION_KEYS.assessChangeImpact,
    readOnly: true,
    prd: buildRovoPrdRef(page),
    ...(typeof requestedSourceVersion === 'number'
      ? { requestedSourceVersion }
      : {}),
    baselineInfo: {
      ...(snapshot.savedExtraction
        ? { extractionPageVersion: snapshot.savedExtraction.pageVersion }
        : {}),
      ...(snapshot.savedIntelligence
        ? { intelligencePageVersion: snapshot.savedIntelligence.source.pageVersion }
        : {}),
      ...(snapshot.deliveryPlan
        ? {
            deliveryPlanId: snapshot.deliveryPlan.deliveryPlanId,
            deliveryPlanPageVersion: snapshot.deliveryPlan.pageVersion,
          }
        : {}),
      ...(snapshot.impactSnapshot
        ? {
            lastImpactSnapshotAt: snapshot.impactSnapshot.analyzedAt,
            lastImpactBaselineVersion: snapshot.impactSnapshot.baselinePageVersion,
          }
        : {}),
      historicalDiffAvailable: false,
      limitations,
    },
    isPartial: snapshot.unavailableStages.length > 0,
    unavailableStages: formatUnavailableStages(snapshot.unavailableStages),
    confirmedSourceChanges,
    potentialDownstreamImpact: {
      affectedRequirements: toGapList(affectedRequirements),
      potentiallyAffectedSpecs,
      potentiallyAffectedJiraIssues: toGapList(potentiallyAffectedJiraIssues),
      recordedProposals: toGapList(recordedProposals),
      traceabilityPaths: toGapList(traceabilityPaths),
    },
    recommendedReviewActions,
  };
}

/**
 * Action E — Prepare Jira Delivery Plan (queues or reuses a DRAFT delivery plan).
 * Strictly enforces:
 *  - Live Confluence access (`api.asUser()`)
 *  - Live Jira project access (`jiraService.getProject` via `api.asUser()`)
 *  - All 3 approved, current team specs (`allowPartialSpecs: false`)
 *  - NEVER creates Jira issues automatically.
 */
export async function handlePrepareJiraDeliveryPlan(
  payload: RovoActionInvocationPayload | undefined,
  context: ROVOContextCompat | undefined,
  deps: RovoActionDependencies = {},
): Promise<RovoPrepareDeliveryPlanSuccess | RovoActionErrorResult> {
  const parsed = rovoBaseInputSchema.safeParse(payload ?? {});
  if (!parsed.success) {
    return buildRovoError(
      ROVO_ACTION_KEYS.prepareDeliveryPlan,
      'INVALID_INPUT',
      'Invalid input. Expected an optional Confluence pageId string.',
      false,
    );
  }

  const auth = await authorizeRovoPrdAccess({
    action: ROVO_ACTION_KEYS.prepareDeliveryPlan,
    rawPageId: parsed.data.pageId,
    payload,
    context,
    confluence: deps.confluence,
  });
  if ('result' in auth) {
    logRovoEvent(ROVO_ACTION_KEYS.prepareDeliveryPlan, auth.result.error.code);
    return auth.result;
  }

  const { page, resolverContext } = auth;
  const projectRepo = deps.projectRepo ?? jiraProjectRepository;
  const jira = deps.jira ?? jiraService;
  const planService = deps.planService ?? deliveryPlanService;

  let association = null;
  try {
    association = await projectRepo.getByPageId(page.id);
  } catch {
    return buildRovoError(
      ROVO_ACTION_KEYS.prepareDeliveryPlan,
      'STORAGE_ERROR',
      'Unable to read the configured Jira project association for this PRD.',
      true,
    );
  }

  if (!association) {
    logRovoEvent(ROVO_ACTION_KEYS.prepareDeliveryPlan, 'blocked_no_project');
    return {
      ok: true,
      action: ROVO_ACTION_KEYS.prepareDeliveryPlan,
      status: 'blocked',
      reviewRequired: true,
      jiraIssuesCreated: false,
      prd: buildRovoPrdRef(page),
      limitations: [
        'No primary Jira project is connected to this PRD yet.',
      ],
      blockers: [
        {
          code: 'JIRA_PROJECT_REQUIRED',
          reason:
            'Connect a primary Jira project to this PRD in PRD Lenses before generating a delivery plan.',
        },
      ],
      nextSteps: [
        'Open PRD Lenses → Jira Delivery and connect the target Jira project.',
        'Confirm Engineering, Design, and QA specifications are current and approved, then retry.',
      ],
    };
  }

  // Verify live Jira project access as the invoking user before queuing Gemini plan generation.
  const projectCheck = await jira.getProject(
    association.projectKey,
    association.siteUrl,
  );
  if ('error' in projectCheck) {
    const isAuthError =
      projectCheck.error.code === 'PERMISSION_DENIED' ||
      projectCheck.error.code === 'MISSING_JIRA_SCOPES' ||
      projectCheck.error.httpStatus === 401 ||
      projectCheck.error.httpStatus === 403;
    logRovoEvent(
      ROVO_ACTION_KEYS.prepareDeliveryPlan,
      isAuthError ? 'jira_permission_denied' : 'jira_access_unavailable',
    );
    return buildRovoError(
      ROVO_ACTION_KEYS.prepareDeliveryPlan,
      isAuthError ? 'PERMISSION_DENIED' : 'JIRA_ACCESS_UNAVAILABLE',
      isAuthError
        ? 'You do not have permission to access the connected Jira project, or Jira app permissions need administrator approval.'
        : 'Unable to verify access to the connected Jira project right now. Confluence-only PRD Lenses workflows remain available.',
      projectCheck.error.retryable,
      {
        limitations: [
          'Cross-product Jira access requires the invoking user to have access to the connected Jira project and valid app permissions.',
        ],
        recommendedNextSteps: [
          'Confirm you can access the connected Jira project directly in Jira.',
          'Check app permissions in Atlassian Admin if cross-product Jira calls are blocked.',
        ],
      },
    );
  }

  const pageContext =
    deps.confluence?.extractContext(resolverContext.extension, {
      siteUrl: resolverContext.siteUrl,
      moduleKey: resolverContext.moduleKey,
    }) ?? {
      contentId: page.id,
      contentType: 'page',
      spaceId: page.space.id,
      ...(page.space.key ? { spaceKey: page.space.key } : {}),
      ...(resolverContext.siteUrl ? { siteUrl: resolverContext.siteUrl } : {}),
      ...(resolverContext.moduleKey ? { moduleKey: resolverContext.moduleKey } : {}),
    };

  const genResult = await planService.generatePlan(
    page,
    pageContext,
    {
      selectedLenses: ['engineering', 'design', 'qa'],
      allowPartialSpecs: false,
      expectedPageVersion: page.version.number,
    },
    { accountId: resolverContext.accountId },
  );

  if ('error' in genResult) {
    const blockers: RovoPrepareDeliveryPlanSuccess['blockers'] =
      genResult.error.unavailableLenses && genResult.error.unavailableLenses.length > 0
        ? genResult.error.unavailableLenses.map((u) => ({
            code: genResult.error.code,
            lens: u.lens,
            reason: u.reason,
            reviewStatus: u.reviewStatus,
            isStale: u.isStale,
          }))
        : [
            {
              code: genResult.error.code,
              reason: genResult.error.message,
            },
          ];

    logRovoEvent(ROVO_ACTION_KEYS.prepareDeliveryPlan, 'blocked', {
      code: genResult.error.code,
    });

    return {
      ok: true,
      action: ROVO_ACTION_KEYS.prepareDeliveryPlan,
      status: 'blocked',
      reviewRequired: true,
      jiraIssuesCreated: false,
      prd: buildRovoPrdRef(page),
      project: {
        projectKey: association.projectKey,
        projectName: association.projectName,
      },
      limitations: [
        'A delivery plan was not generated because one or more prerequisites (extraction, intelligence, or all three approved current team specifications) are not met.',
        'Jira issue creation always requires explicit review and approval inside PRD Lenses.',
      ],
      blockers,
      nextSteps: [
        'Resolve the listed blockers in PRD Lenses → Requirements, Intelligence, or Team Lenses.',
        'Ensure Engineering, Design, and QA specifications are current and approved before retrying.',
      ],
    };
  }

  if (genResult.status === 'pending') {
    logRovoEvent(ROVO_ACTION_KEYS.prepareDeliveryPlan, 'queued', {
      jobRunId: genResult.job.jobRunId,
    });
    return {
      ok: true,
      action: ROVO_ACTION_KEYS.prepareDeliveryPlan,
      status: 'queued',
      reviewRequired: true,
      jiraIssuesCreated: false,
      prd: buildRovoPrdRef(page),
      project: {
        projectKey: association.projectKey,
        projectName: association.projectName,
      },
      jobRunId: genResult.job.jobRunId,
      limitations: [
        'Draft delivery plan generation is running asynchronously via the existing Gemini worker. It is not complete yet.',
        'No Jira issues have been created. Human review and approval in PRD Lenses are required before creating any Jira issue.',
      ],
      blockers: [],
      nextSteps: [
        'Open PRD Lenses → Jira Delivery → Delivery Plan to track generation progress.',
        'Review proposed work items, hierarchy, dependencies, and source references.',
        'Explicitly approve items in PRD Lenses before triggering Jira issue creation.',
      ],
    };
  }

  const plan = genResult.plan;
  const sampleDependencies = plan.workItems
    .filter((w) => w.dependencyWorkItemIds.length > 0 && w.reviewStatus !== 'excluded')
    .slice(0, 10)
    .map((w) => ({
      workItemId: w.workItemId,
      summary: truncateText(w.summary, 120),
      dependencyWorkItemIds: w.dependencyWorkItemIds.slice(0, 8),
      sourceRequirementIds: w.sourceRequirementIds.slice(0, 8),
    }));

  const limitations: string[] = [
    'This is a draft delivery plan saved for human review. No Jira issues were created automatically.',
    'Do not treat proposed work items as final commitments; assignees, deadlines, and story points are intentionally left unassigned.',
  ];
  if (plan.subsetDisclosure) {
    limitations.push(plan.subsetDisclosure);
  }
  if (plan.unresolvedQuestions.length > 0) {
    limitations.push(
      `${plan.unresolvedQuestions.length} unresolved question(s) are recorded in the delivery plan.`,
    );
  }

  logRovoEvent(ROVO_ACTION_KEYS.prepareDeliveryPlan, 'existing_ready', {
    reusedCached: Boolean(genResult.reusedCached),
    totalItems: plan.validationSummary.totalItems,
  });

  return {
    ok: true,
    action: ROVO_ACTION_KEYS.prepareDeliveryPlan,
    status: 'existing_ready',
    reviewRequired: true,
    jiraIssuesCreated: false,
    prd: buildRovoPrdRef(page),
    project: {
      projectKey: plan.projectAssociation.projectKey,
      projectName: plan.projectAssociation.projectName,
    },
    deliveryPlanId: plan.deliveryPlanId,
    planStatus: plan.planStatus,
    reusedCached: Boolean(genResult.reusedCached),
    summary: {
      totalItems: plan.validationSummary.totalItems,
      draftCount: plan.validationSummary.draftCount,
      approvedCount: plan.validationSummary.approvedCount,
      excludedCount: plan.validationSummary.excludedCount,
      withDependenciesCount: plan.workItems.filter(
        (w) => w.dependencyWorkItemIds.length > 0 && w.reviewStatus !== 'excluded',
      ).length,
      unresolvedQuestionsCount: plan.unresolvedQuestions.length,
      includedLenses: plan.includedLenses,
    },
    sampleDependencies,
    limitations,
    blockers: [],
    nextSteps: [
      `Open PRD Lenses → Jira Delivery → Delivery Plan to review plan ${plan.deliveryPlanId}.`,
      'Edit or exclude items as needed, verify dependencies and source requirements, and explicitly approve items.',
      'Trigger Jira issue creation only from the approved review workflow inside PRD Lenses.',
    ],
  };
}

type ROVOContextCompat = RovoActionHandlerContext;

/**
 * Forge runtime entrypoints referenced from `manifest.yml` `modules.function`.
 * Each wraps the injectable handler with a safe outer catch so internal errors never leak.
 */
export async function rovoGetPrdWorkspaceContext(
  payload?: RovoActionInvocationPayload,
  context?: RovoActionHandlerContext,
): Promise<RovoWorkspaceContextSuccess | RovoActionErrorResult> {
  try {
    return await handleGetPrdWorkspaceContext(payload, context);
  } catch {
    logRovoEvent(ROVO_ACTION_KEYS.getWorkspaceContext, 'unhandled_error');
    return buildRovoError(
      ROVO_ACTION_KEYS.getWorkspaceContext,
      'INTERNAL_ERROR',
      'Unable to retrieve PRD workspace context right now.',
      true,
    );
  }
}

export async function rovoAssessPrdReadiness(
  payload?: RovoActionInvocationPayload,
  context?: RovoActionHandlerContext,
): Promise<RovoAssessReadinessSuccess | RovoActionErrorResult> {
  try {
    return await handleAssessPrdReadiness(payload, context);
  } catch {
    logRovoEvent(ROVO_ACTION_KEYS.assessReadiness, 'unhandled_error');
    return buildRovoError(
      ROVO_ACTION_KEYS.assessReadiness,
      'INTERNAL_ERROR',
      'Unable to assess PRD readiness right now.',
      true,
    );
  }
}

export async function rovoGetTraceabilityGaps(
  payload?: RovoActionInvocationPayload,
  context?: RovoActionHandlerContext,
): Promise<RovoTraceabilityGapsSuccess | RovoActionErrorResult> {
  try {
    return await handleGetTraceabilityGaps(payload, context);
  } catch {
    logRovoEvent(ROVO_ACTION_KEYS.getTraceabilityGaps, 'unhandled_error');
    return buildRovoError(
      ROVO_ACTION_KEYS.getTraceabilityGaps,
      'INTERNAL_ERROR',
      'Unable to retrieve traceability gaps right now.',
      true,
    );
  }
}

export async function rovoAssessPrdChangeImpact(
  payload?: RovoActionInvocationPayload,
  context?: RovoActionHandlerContext,
): Promise<RovoChangeImpactSuccess | RovoActionErrorResult> {
  try {
    return await handleAssessPrdChangeImpact(payload, context);
  } catch {
    logRovoEvent(ROVO_ACTION_KEYS.assessChangeImpact, 'unhandled_error');
    return buildRovoError(
      ROVO_ACTION_KEYS.assessChangeImpact,
      'INTERNAL_ERROR',
      'Unable to assess PRD change impact right now.',
      true,
    );
  }
}

export async function rovoPrepareJiraDeliveryPlan(
  payload?: RovoActionInvocationPayload,
  context?: RovoActionHandlerContext,
): Promise<RovoPrepareDeliveryPlanSuccess | RovoActionErrorResult> {
  try {
    return await handlePrepareJiraDeliveryPlan(payload, context);
  } catch {
    logRovoEvent(ROVO_ACTION_KEYS.prepareDeliveryPlan, 'unhandled_error');
    return buildRovoError(
      ROVO_ACTION_KEYS.prepareDeliveryPlan,
      'INTERNAL_ERROR',
      'Unable to prepare a Jira delivery plan right now.',
      true,
    );
  }
}
