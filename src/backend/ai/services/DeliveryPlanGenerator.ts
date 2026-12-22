import { randomUUID } from 'node:crypto';
import type {
  ConfluencePageData,
  DeliveryPlanDocument,
  DeliveryPlanError,
  DeliveryPlanErrorCode,
  DeliveryPlanRequirementCoverageEntry,
  DeliveryPlanSourceSpecMetadata,
  DeliverySourceSpecRef,
  DeliveryTeam,
  DeliveryWorkItem,
  EngineeringEvidenceClassification,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredJiraProjectAssociation,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
  TeamLensId,
} from '../../types/index';
import {
  validateDeliveryWorkItems,
} from '../../services/WorkItemValidationService';
import {
  buildDeliveryPlanUserPrompt,
  DELIVERY_PLAN_SYSTEM_INSTRUCTION,
  normalizeApprovedSourcesForDeliveryPlan,
  type NormalizedSpecWorkInput,
} from '../prompts/deliveryPlanPrompt';
import { AIProviderError, type AIProvider } from '../providers/AIProvider';
import {
  computePlanStatus,
  computePlanValidationSummary,
  DELIVERY_PLAN_JSON_SCHEMA,
  DELIVERY_PLAN_SCHEMA_VERSION,
  validateDeliveryPlanDocument,
  validateRawDeliveryPlanPayload,
  type RawDeliveryWorkItem,
} from '../schemas/deliveryPlanSchema';
import {
  defaultAIProviderFactory,
  type AIProviderFactory,
  type AIProviderRequestOptions,
} from './AIProviderFactory';
import { cleanStringArray, normalizeForMatch } from './lensGroundingUtils';
import { deriveExtractionId } from './RequirementsIntelligenceService';

export class DeliveryPlanGeneratorError extends Error {
  readonly code: DeliveryPlanErrorCode;
  readonly retryable: boolean;
  readonly httpStatus?: number;
  readonly unavailableLenses?: DeliveryPlanError['unavailableLenses'];

  constructor(error: DeliveryPlanError) {
    super(error.message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'DeliveryPlanGeneratorError';
    this.code = error.code;
    this.retryable = error.retryable;
    this.httpStatus = error.httpStatus;
    this.unavailableLenses = error.unavailableLenses;
  }

  toDeliveryPlanError(): DeliveryPlanError {
    return {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      ...(typeof this.httpStatus === 'number'
        ? { httpStatus: this.httpStatus }
        : {}),
      ...(this.unavailableLenses
        ? { unavailableLenses: this.unavailableLenses }
        : {}),
    };
  }
}

export interface EvaluatedLensSources {
  engineering: DeliveryPlanSourceSpecMetadata;
  design: DeliveryPlanSourceSpecMetadata;
  qa: DeliveryPlanSourceSpecMetadata;
  allApprovedAndCurrent: boolean;
  anyApprovedAndCurrent: boolean;
}

export function evaluateLensSourceReadiness(params: {
  pageVersion: number;
  extractionId: string | null;
  intelligenceAnalysisId: string | null;
  engineeringSpec: StoredEngineeringSpecification | null;
  designSpec: StoredDesignSpecification | null;
  qaSpec: StoredQaSpecification | null;
}): EvaluatedLensSources {
  const evaluateOne = (
    lens: TeamLensId,
    spec:
      | StoredEngineeringSpecification
      | StoredDesignSpecification
      | StoredQaSpecification
      | null,
  ): DeliveryPlanSourceSpecMetadata => {
    if (!spec) {
      return {
        lens,
        included: false,
        reviewStatus: 'missing',
        isStale: false,
        unavailableReason: `No ${lens} specification has been generated yet.`,
      };
    }

    const isStale =
      spec.pageVersion !== params.pageVersion ||
      (Boolean(params.extractionId) &&
        spec.extractionId !== params.extractionId) ||
      (Boolean(params.intelligenceAnalysisId) &&
        spec.intelligenceAnalysisId !== params.intelligenceAnalysisId);

    const specVersion =
      'specificationVersion' in spec &&
      typeof spec.specificationVersion === 'number'
        ? spec.specificationVersion
        : 1;

    if (isStale) {
      return {
        lens,
        included: false,
        specificationId: spec.specificationId,
        specificationVersion: specVersion,
        reviewStatus: spec.review.status,
        isStale: true,
        ...(spec.review.approvedAt ? { approvedAt: spec.review.approvedAt } : {}),
        lastUpdatedAt: spec.lastUpdatedAt,
        unavailableReason: `${lens} specification is stale (generated for PRD v${spec.pageVersion}; current PRD is v${params.pageVersion}). Regenerate and approve before planning.`,
      };
    }

    if (spec.review.status !== 'approved') {
      return {
        lens,
        included: false,
        specificationId: spec.specificationId,
        specificationVersion: specVersion,
        reviewStatus: spec.review.status,
        isStale: false,
        lastUpdatedAt: spec.lastUpdatedAt,
        unavailableReason: `${lens} specification is currently "${spec.review.status}" and must be explicitly approved first.`,
      };
    }

    return {
      lens,
      included: true,
      specificationId: spec.specificationId,
      specificationVersion: specVersion,
      reviewStatus: 'approved',
      isStale: false,
      ...(spec.review.approvedAt ? { approvedAt: spec.review.approvedAt } : {}),
      lastUpdatedAt: spec.lastUpdatedAt,
    };
  };

  const engineering = evaluateOne('engineering', params.engineeringSpec);
  const design = evaluateOne('design', params.designSpec);
  const qa = evaluateOne('qa', params.qaSpec);

  return {
    engineering,
    design,
    qa,
    allApprovedAndCurrent:
      engineering.included && design.included && qa.included,
    anyApprovedAndCurrent:
      engineering.included || design.included || qa.included,
  };
}

export interface GenerateDeliveryPlanInput {
  page: ConfluencePageData;
  association: StoredJiraProjectAssociation;
  savedExtraction: StoredPrdAnalysis;
  savedIntelligence: StoredRequirementsIntelligence;
  engineeringSpec: StoredEngineeringSpecification | null;
  designSpec: StoredDesignSpecification | null;
  qaSpec: StoredQaSpecification | null;
  selectedLenses?: TeamLensId[];
  allowPartialSpecs?: boolean;
  previousPlan?: DeliveryPlanDocument | null;
  aiOptions?: AIProviderRequestOptions;
}

export interface DeliveryPlanGenerator {
  generateDeliveryPlan(
    input: GenerateDeliveryPlanInput,
  ): Promise<DeliveryPlanDocument>;
}

export interface DeliveryPlanGeneratorOptions {
  aiProviderFactory?: AIProviderFactory;
  aiProvider?: AIProvider;
  timeoutMs?: number;
}

function buildSourceSpecRefs(params: {
  specItemIds: readonly string[];
  specItemsById: Map<string, NormalizedSpecWorkInput>;
  specMetaByLens: Partial<
    Record<TeamLensId, { specificationId: string; specificationVersion?: number }>
  >;
}): DeliverySourceSpecRef[] {
  const byLens = new Map<
    TeamLensId,
    { itemIds: Set<string>; sectionKeys: Set<string> }
  >();

  for (const rawId of params.specItemIds) {
    const item = params.specItemsById.get(rawId.trim());
    if (!item) continue;
    let bucket = byLens.get(item.lens);
    if (!bucket) {
      bucket = { itemIds: new Set(), sectionKeys: new Set() };
      byLens.set(item.lens, bucket);
    }
    bucket.itemIds.add(item.id);
    bucket.sectionKeys.add(item.sectionKey);
  }

  const refs: DeliverySourceSpecRef[] = [];
  for (const [lens, bucket] of Array.from(byLens.entries())) {
    const meta = params.specMetaByLens[lens];
    if (!meta) continue;
    refs.push({
      lens,
      specificationId: meta.specificationId,
      ...(typeof meta.specificationVersion === 'number'
        ? { specificationVersion: meta.specificationVersion }
        : {}),
      itemIds: Array.from(bucket.itemIds),
      sectionKeys: Array.from(bucket.sectionKeys),
    });
  }

  return refs;
}

function areSetsOverlappingSignificantly(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0) return false;
  const setA = new Set(a);
  const intersection = b.filter((id) => setA.has(id)).length;
  const union = new Set([...a, ...b]).size;
  return union > 0 && intersection / union >= 0.8;
}

function deduplicateRawWorkItems(
  rawItems: readonly RawDeliveryWorkItem[],
): {
  deduped: RawDeliveryWorkItem[];
  mergedTempIdMap: Map<string, string>;
  duplicatesMergedCount: number;
  notes: string[];
} {
  const deduped: RawDeliveryWorkItem[] = [];
  const mergedTempIdMap = new Map<string, string>();
  const notes: string[] = [];
  let duplicatesMergedCount = 0;

  for (const candidate of rawItems) {
    const normSummary = normalizeForMatch(candidate.summary);
    const existing = deduped.find((kept) => {
      if (kept.responsibleTeam !== candidate.responsibleTeam) return false;
      if (kept.workItemKind !== candidate.workItemKind) return false;
      const keptNorm = normalizeForMatch(kept.summary);
      if (keptNorm === normSummary) return true;
      return (
        kept.sourceSpecItemIds.length > 0 &&
        candidate.sourceSpecItemIds.length > 0 &&
        areSetsOverlappingSignificantly(
          kept.sourceSpecItemIds,
          candidate.sourceSpecItemIds,
        ) &&
        areSetsOverlappingSignificantly(
          kept.sourceRequirementIds,
          candidate.sourceRequirementIds,
        )
      );
    });

    if (existing) {
      duplicatesMergedCount += 1;
      mergedTempIdMap.set(candidate.tempId, existing.tempId);
      existing.sourceRequirementIds = Array.from(
        new Set([...existing.sourceRequirementIds, ...candidate.sourceRequirementIds]),
      );
      existing.sourceSpecItemIds = Array.from(
        new Set([...existing.sourceSpecItemIds, ...candidate.sourceSpecItemIds]),
      );
      existing.sourceFindingIds = Array.from(
        new Set([
          ...(existing.sourceFindingIds ?? []),
          ...(candidate.sourceFindingIds ?? []),
        ]),
      );
      existing.acceptanceCriteria = cleanStringArray([
        ...(existing.acceptanceCriteria ?? []),
        ...(candidate.acceptanceCriteria ?? []),
      ]);
      notes.push(
        `Merged overlapping ${candidate.responsibleTeam} ${candidate.workItemKind} "${candidate.summary}" into "${existing.summary}".`,
      );
      continue;
    }

    mergedTempIdMap.set(candidate.tempId, candidate.tempId);
    deduped.push({
      ...candidate,
      sourceRequirementIds: [...candidate.sourceRequirementIds],
      sourceSpecItemIds: [...candidate.sourceSpecItemIds],
      sourceFindingIds: [...(candidate.sourceFindingIds ?? [])],
      acceptanceCriteria: [...(candidate.acceptanceCriteria ?? [])],
      dependencyTempIds: [...(candidate.dependencyTempIds ?? [])],
    });
  }

  return {
    deduped,
    mergedTempIdMap,
    duplicatesMergedCount,
    notes,
  };
}

export function createDeliveryPlanGenerator(
  options: DeliveryPlanGeneratorOptions = {},
): DeliveryPlanGenerator {
  const factory = options.aiProviderFactory ?? defaultAIProviderFactory;

  return {
    async generateDeliveryPlan(
      input: GenerateDeliveryPlanInput,
    ): Promise<DeliveryPlanDocument> {
      const { page, association, savedExtraction, savedIntelligence } = input;

      if (!savedExtraction?.extraction) {
        throw new DeliveryPlanGeneratorError({
          code: 'EXTRACTION_REQUIRED',
          retryable: false,
          message:
            'Complete Phase 3 Requirements Extraction before generating a Jira delivery plan.',
        });
      }

      if (savedExtraction.pageVersion !== page.version.number) {
        throw new DeliveryPlanGeneratorError({
          code: 'STALE_EXTRACTION',
          retryable: true,
          message: `Phase 3 extraction ran on PRD v${savedExtraction.pageVersion}, while the current PRD is v${page.version.number}. Re-extract requirements first.`,
        });
      }

      const extractionId = deriveExtractionId(savedExtraction);
      if (!savedIntelligence?.analysisId) {
        throw new DeliveryPlanGeneratorError({
          code: 'INTELLIGENCE_REQUIRED',
          retryable: false,
          message:
            'Complete Phase 4 Requirements Intelligence before generating a Jira delivery plan.',
        });
      }

      if (
        savedIntelligence.source.extractionId !== extractionId ||
        savedIntelligence.source.pageVersion !== page.version.number
      ) {
        throw new DeliveryPlanGeneratorError({
          code: 'STALE_INTELLIGENCE',
          retryable: true,
          message:
            'Phase 4 Requirements Intelligence is stale relative to the current PRD or extraction. Refresh intelligence first.',
        });
      }

      const readiness = evaluateLensSourceReadiness({
        pageVersion: page.version.number,
        extractionId,
        intelligenceAnalysisId: savedIntelligence.analysisId,
        engineeringSpec: input.engineeringSpec,
        designSpec: input.designSpec,
        qaSpec: input.qaSpec,
      });

      const requestedLenses: TeamLensId[] = input.selectedLenses?.length
        ? Array.from(new Set(input.selectedLenses))
        : ['engineering', 'design', 'qa'];

      const unavailableRequested = requestedLenses
        .map((lens) => readiness[lens])
        .filter((meta) => !meta.included);

      if (!input.allowPartialSpecs && unavailableRequested.length > 0) {
        throw new DeliveryPlanGeneratorError({
          code: unavailableRequested.some((u) => u.isStale)
            ? 'SPEC_STALE_OR_UNAPPROVED'
            : 'APPROVED_SPECS_REQUIRED',
          retryable: false,
          message: `All three team specifications (Engineering, Design, QA) must be current and approved before generating a unified delivery plan. Unavailable: ${unavailableRequested.map((u) => `${u.lens} (${u.unavailableReason})`).join(' ')}`,
          unavailableLenses: unavailableRequested.map((u) => ({
            lens: u.lens,
            reason: u.unavailableReason ?? 'Not approved',
            reviewStatus: u.reviewStatus,
            isStale: u.isStale,
          })),
        });
      }

      const includedLenses = requestedLenses.filter(
        (lens) => readiness[lens].included,
      );

      if (includedLenses.length === 0) {
        throw new DeliveryPlanGeneratorError({
          code: 'APPROVED_SPECS_REQUIRED',
          retryable: false,
          message:
            'No current, approved team specifications are available. Approve at least one current Engineering, Design, or QA specification first.',
          unavailableLenses: (['engineering', 'design', 'qa'] as const).map(
            (lens) => ({
              lens,
              reason: readiness[lens].unavailableReason ?? 'Unavailable',
              reviewStatus: readiness[lens].reviewStatus,
              isStale: readiness[lens].isStale,
            }),
          ),
        });
      }

      const excludedLenses = (['engineering', 'design', 'qa'] as const).filter(
        (l) => !includedLenses.includes(l),
      );
      const subsetDisclosure =
        excludedLenses.length > 0
          ? `Partial-source delivery plan: generated using approved ${includedLenses.join(', ')} specification(s) only. Excluded (missing, unapproved, or stale): ${excludedLenses.map((l) => `${l} (${readiness[l].reviewStatus ?? 'missing'}${readiness[l].isStale ? ', stale' : ''})`).join('; ')}.`
          : undefined;

      const normalizedInput = normalizeApprovedSourcesForDeliveryPlan({
        pageId: page.id,
        pageTitle: page.title,
        pageVersion: page.version.number,
        extractionId,
        extraction: savedExtraction.extraction,
        intelligence: savedIntelligence,
        association,
        engineeringSpec: input.engineeringSpec,
        designSpec: input.designSpec,
        qaSpec: input.qaSpec,
        includedLenses,
      });

      let provider: AIProvider;
      try {
        provider =
          options.aiProvider ??
          factory.createProvider({
            ...input.aiOptions,
            feature: 'delivery_plan',
          });
      } catch (error) {
        if (error instanceof AIProviderError) {
          throw new DeliveryPlanGeneratorError({
            code: error.code,
            message: error.message,
            retryable: error.retryable,
            httpStatus: error.httpStatus,
          });
        }
        throw new DeliveryPlanGeneratorError({
          code: 'UNKNOWN_ERROR',
          retryable: false,
          message:
            error instanceof Error
              ? error.message
              : 'Invalid AI provider configuration.',
        });
      }
      let aiResponse;
      try {
        aiResponse = await provider.generateStructuredOutput({
          systemInstruction: DELIVERY_PLAN_SYSTEM_INSTRUCTION,
          userPrompt: buildDeliveryPlanUserPrompt(normalizedInput),
          responseJsonSchema: DELIVERY_PLAN_JSON_SCHEMA,
          ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
        });
      } catch (error) {
        if (error instanceof AIProviderError) {
          throw new DeliveryPlanGeneratorError({
            code: error.code,
            message: error.message,
            retryable: error.retryable,
            httpStatus: error.httpStatus,
          });
        }
        throw new DeliveryPlanGeneratorError({
          code: 'AI_UNAVAILABLE',
          retryable: true,
          message: 'Unexpected AI failure while generating the Jira delivery plan.',
        });
      }

      const rawValidation = validateRawDeliveryPlanPayload(aiResponse.parsedJson);
      if ('issues' in rawValidation) {
        throw new DeliveryPlanGeneratorError({
          code: 'SCHEMA_VALIDATION_FAILED',
          retryable: true,
          message: `Generated delivery plan failed schema validation: ${rawValidation.issues[0] ?? 'Invalid structure'}`,
        });
      }

      const validReqById = new Map(
        savedExtraction.extraction.requirements.map((r) => [r.id, r]),
      );
      const validFindingIds = new Set(
        savedIntelligence.findings.map((f) => f.id),
      );
      const specItemsById = new Map(
        normalizedInput.specItems.map((item) => [item.id, item]),
      );

      // Filter out items fabricated for excluded teams before deduplication
      const allowedTeamSet = new Set<DeliveryTeam>(includedLenses);
      const teamFilteredItems = rawValidation.data.workItems.filter((item) =>
        allowedTeamSet.has(item.responsibleTeam),
      );

      if (teamFilteredItems.length === 0) {
        throw new DeliveryPlanGeneratorError({
          code: 'SCHEMA_VALIDATION_FAILED',
          retryable: true,
          message:
            'AI response did not produce any work items belonging to the included approved team specifications.',
        });
      }

      const dedup = deduplicateRawWorkItems(teamFilteredItems);
      const tempToFinalId = new Map<string, string>();

      dedup.deduped.forEach((raw, idx) => {
        const finalId = `DWI-${String(idx + 1).padStart(3, '0')}`;
        tempToFinalId.set(raw.tempId, finalId);
      });

      for (const [oldTemp, keptTemp] of Array.from(dedup.mergedTempIdMap.entries())) {
        const mappedFinal = tempToFinalId.get(keptTemp);
        if (mappedFinal && !tempToFinalId.has(oldTemp)) {
          tempToFinalId.set(oldTemp, mappedFinal);
        }
      }

      let removedUnknownRequirementIdsCount = 0;
      const approvedClrIds = new Set(
        normalizedInput.approvedClarifications.map((c) => c.id),
      );

      const constructedItems: DeliveryWorkItem[] = dedup.deduped.map(
        (raw, idx) => {
          const workItemId = `DWI-${String(idx + 1).padStart(3, '0')}`;

          const validReqIds: string[] = [];
          for (const reqId of raw.sourceRequirementIds) {
            const trimmed = reqId.trim();
            if (!trimmed) continue;
            if (!validReqById.has(trimmed)) {
              removedUnknownRequirementIdsCount += 1;
              continue;
            }
            if (!validReqIds.includes(trimmed)) {
              validReqIds.push(trimmed);
            }
          }

          const validFindingIdsForItem = Array.from(
            new Set(
              (raw.sourceFindingIds ?? [])
                .map((id) => id.trim())
                .filter((id) => validFindingIds.has(id)),
            ),
          );

          const sourceSpecRefs = buildSourceSpecRefs({
            specItemIds: raw.sourceSpecItemIds,
            specItemsById,
            specMetaByLens: normalizedInput.specMetaByLens,
          });

          // Enforce classification grounding
          let classification: EngineeringEvidenceClassification =
            raw.evidenceClassification;
          const hasExplicitReq = validReqIds.some(
            (id) =>
              validReqById.get(id)?.evidenceClassification === 'explicit',
          );
          const hasApprovedClr = raw.sourceSpecItemIds.some((sid) =>
            (specItemsById.get(sid)?.clarificationIds ?? []).some((cid) =>
              approvedClrIds.has(cid),
            ),
          );
          if (
            classification === 'confirmed_requirement' &&
            !hasExplicitReq &&
            !hasApprovedClr
          ) {
            classification =
              validReqIds.length > 0 || sourceSpecRefs.length > 0
                ? 'derived_requirement'
                : 'recommended_approach';
          }

          // Respect project issue type mapping; if subtask unsupported, normalize to task
          let workItemKind = raw.workItemKind;
          if (
            workItemKind === 'subtask' &&
            !association.issueTypeMappings.subtask.supported &&
            association.issueTypeMappings.task.supported
          ) {
            workItemKind = 'task';
          }
          if (
            workItemKind === 'epic' &&
            !association.issueTypeMappings.epic.supported &&
            association.issueTypeMappings.task.supported
          ) {
            workItemKind = 'task';
          }

          const mappedType = association.issueTypeMappings[workItemKind];
          const rawParent = raw.parentTempId?.trim() || null;
          const parentWorkItemId =
            rawParent && tempToFinalId.get(rawParent) !== workItemId
              ? (tempToFinalId.get(rawParent) ?? null)
              : null;

          const dependencyWorkItemIds = Array.from(
            new Set(
              (raw.dependencyTempIds ?? [])
                .map((d) => tempToFinalId.get(d.trim()))
                .filter(
                  (mapped): mapped is string =>
                    Boolean(mapped) && mapped !== workItemId,
                ),
            ),
          );

          return {
            workItemId,
            summary: raw.summary.trim().slice(0, 255),
            description: raw.description.trim(),
            workItemKind,
            proposedIssueTypeId: mappedType.issueTypeId,
            proposedIssueTypeName:
              mappedType.issueTypeName ??
              workItemKind.charAt(0).toUpperCase() + workItemKind.slice(1),
            responsibleTeam: raw.responsibleTeam,
            priority: raw.priority,
            parentWorkItemId,
            dependencyWorkItemIds,
            acceptanceCriteria: cleanStringArray(raw.acceptanceCriteria),
            sourceRequirementIds: validReqIds,
            sourceFindingIds: validFindingIdsForItem,
            sourceSpecRefs,
            evidenceClassification: classification,
            aiRationale: raw.aiRationale.trim(),
            reviewStatus: 'draft',
            jiraCreationStatus: 'not_created',
            validationErrors: [],
          };
        },
      );

      // Fix invalid Epic->Epic or Subtask->Epic parents gracefully where needed before validation
      const byId = new Map(constructedItems.map((i) => [i.workItemId, i]));
      for (const item of constructedItems) {
        if (item.workItemKind === 'epic') {
          item.parentWorkItemId = null;
        } else if (item.workItemKind === 'subtask') {
          const parent = item.parentWorkItemId
            ? byId.get(item.parentWorkItemId)
            : null;
          if (!parent || parent.workItemKind === 'epic' || parent.workItemKind === 'subtask') {
            // Convert orphaned subtask to task under the epic if parent was epic, else clear invalid subtask kind
            if (parent?.workItemKind === 'epic') {
              item.workItemKind = 'task';
              const taskMapping = association.issueTypeMappings.task;
              item.proposedIssueTypeId = taskMapping.issueTypeId;
              item.proposedIssueTypeName = taskMapping.issueTypeName ?? 'Task';
            } else {
              const fallbackParent = constructedItems.find(
                (p) =>
                  (p.workItemKind === 'story' || p.workItemKind === 'task') &&
                  p.workItemId !== item.workItemId,
              );
              if (fallbackParent) {
                item.parentWorkItemId = fallbackParent.workItemId;
              } else {
                item.workItemKind = 'task';
                item.parentWorkItemId = null;
                const taskMapping = association.issueTypeMappings.task;
                item.proposedIssueTypeId = taskMapping.issueTypeId;
                item.proposedIssueTypeName = taskMapping.issueTypeName ?? 'Task';
              }
            }
          }
        }
      }

      const validation = validateDeliveryWorkItems(
        constructedItems,
        association.issueTypeMappings,
      );

      const requirementCoverage: DeliveryPlanRequirementCoverageEntry[] =
        savedExtraction.extraction.requirements.map((req) => {
          const linked = validation.workItems.filter((w) =>
            w.sourceRequirementIds.includes(req.id),
          );
          const teams = Array.from(
            new Set(linked.map((w) => w.responsibleTeam)),
          );
          return {
            requirementId: req.id,
            requirementTitle: req.title,
            workItemIds: linked.map((w) => w.workItemId),
            teams,
            ...(linked.length === 0
              ? {
                  coverageNote:
                    'No delivery work items linked in this plan; verify whether this requirement is already satisfied or needs a work item.',
                }
              : {}),
          };
        });

      const now = new Date().toISOString();
      const version = (input.previousPlan?.version ?? 0) + 1;
      const safePage = page.id.replace(/[^a-zA-Z0-9_-]/g, '_');
      const deliveryPlanId = `JDP-${safePage}-v${page.version.number}-${randomUUID().slice(0, 8)}`;

      const plan: DeliveryPlanDocument = {
        schemaVersion: DELIVERY_PLAN_SCHEMA_VERSION,
        deliveryPlanId,
        version,
        pageId: page.id,
        pageTitle: page.title,
        spaceId: page.space.id,
        pageVersion: page.version.number,
        extractionId,
        intelligenceAnalysisId: savedIntelligence.analysisId,
        projectAssociation: {
          projectId: association.projectId,
          projectKey: association.projectKey,
          projectName: association.projectName,
          siteUrl: association.siteUrl,
        },
        sourceSpecs: {
          engineering: {
            ...readiness.engineering,
            included: includedLenses.includes('engineering'),
          },
          design: {
            ...readiness.design,
            included: includedLenses.includes('design'),
          },
          qa: {
            ...readiness.qa,
            included: includedLenses.includes('qa'),
          },
        },
        includedLenses,
        ...(subsetDisclosure ? { subsetDisclosure } : {}),
        relevantFindingIds: Array.from(
          new Set(validation.workItems.flatMap((w) => w.sourceFindingIds)),
        ),
        approvedClarificationIds: normalizedInput.approvedClarifications.map(
          (c) => c.id,
        ),
        executiveSummary: rawValidation.data.executiveSummary,
        deduplicationNotes: [
          ...cleanStringArray(rawValidation.data.deduplicationNotes),
          ...dedup.notes,
        ],
        unresolvedQuestions: cleanStringArray(
          rawValidation.data.unresolvedQuestions,
        ),
        workItems: validation.workItems,
        requirementCoverage,
        provider: aiResponse.metadata.provider,
        model: aiResponse.metadata.model,
        isMock: aiResponse.metadata.isMock,
        ...(aiResponse.metadata.usage
          ? { usage: aiResponse.metadata.usage }
          : {}),
        generatedAt: now,
        lastUpdatedAt: now,
        ...(input.previousPlan?.deliveryPlanId
          ? { previousDeliveryPlanId: input.previousPlan.deliveryPlanId }
          : {}),
        planStatus: computePlanStatus(validation.workItems),
        validationSummary: computePlanValidationSummary(validation.workItems, {
          duplicatesMergedCount: dedup.duplicatesMergedCount,
          removedUnknownRequirementIdsCount,
        }),
      };

      const finalValidation = validateDeliveryPlanDocument(plan);
      if ('issues' in finalValidation) {
        throw new DeliveryPlanGeneratorError({
          code: 'SCHEMA_VALIDATION_FAILED',
          retryable: true,
          message: `Constructed delivery plan failed validation: ${finalValidation.issues[0] ?? 'Unknown schema error'}`,
        });
      }

      return finalValidation.data;
    },
  };
}

export const deliveryPlanGenerator = createDeliveryPlanGenerator();
