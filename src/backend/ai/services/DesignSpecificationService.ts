import { randomUUID } from 'node:crypto';
import type {
  DesignDependencyItem,
  DesignJourneyStep,
  DesignOpenQuestionItem,
  DesignPersonaReference,
  DesignRequirementTraceabilityEntry,
  DesignScreenRequirementItem,
  DesignScreenUiElement,
  DesignSpecificationDocument,
  DesignSpecSectionKey,
  DesignUiStateItem,
  DesignUxAccessibilityItem,
  EngineeringClarification,
  EngineeringCoverageStatus,
  EngineeringSpecValidationSummary,
  ExtractionUsageMetadata,
  LensEvidenceClassification,
  StoredEngineeringSpecification,
} from '../../types/index';
import {
  buildDesignSpecificationUserPrompt,
  DESIGN_SPECIFICATION_SYSTEM_INSTRUCTION,
} from '../prompts/designSpecificationPrompt';
import type { AIProvider } from '../providers/AIProvider';
import {
  calculateDesignTraceabilitySummary,
  DESIGN_DEPENDENCY_CATEGORIES,
  DESIGN_SPEC_JSON_SCHEMA,
  DESIGN_SPEC_SCHEMA_VERSION,
  DESIGN_SPEC_SECTION_KEYS,
  DESIGN_UI_STATE_TYPES,
  DESIGN_UX_CATEGORIES,
  validateDesignSpecificationDocument,
  validateRawDesignSpecPayload,
} from '../schemas/designSpecificationSchema';
import type {
  DesignSpecServiceInput,
  DesignSpecServiceOutput,
  RawDesignSpecItem,
  RawDesignSpecPayload,
} from '../types/DesignSpecification.types';
import {
  defaultAIProviderFactory,
  type AIProviderFactory,
  type AIProviderRequestOptions,
} from './AIProviderFactory';
import {
  buildLensGroundingCorpus,
  buildRequirementBatches,
  buildSpecificationId,
  cleanOptionalString,
  cleanStringArray,
  coerceEnum,
  DEFAULT_LENS_MAX_BATCHES,
  DEFAULT_LENS_MAX_BATCH_CHARS,
  DEFAULT_LENS_MAX_SINGLE_PASS_CHARS,
  DEFAULT_LENS_MAX_TOTAL_CHARS,
  isQuoteVerified,
  LensServiceError,
  mapAIProviderError,
  mergeUsageMetadata,
  normalizeForMatch,
  sanitizeItemEvidenceAndLinks,
  selectRelevantSourceSections,
  validateUpstreamPreconditions,
} from './lensGroundingUtils';
import { formatPageForExtraction } from './RequirementsExtractionService';

const SECTION_ID_PREFIX: Record<DesignSpecSectionKey, string> = {
  userJourneys: 'DES-JRN',
  screenRequirements: 'DES-SCR',
  uiStatesAndInteractions: 'DES-STATE',
  uxAndAccessibilityConsiderations: 'DES-A11Y',
  designDependencies: 'DES-DEP',
  openDesignQuestions: 'DES-Q',
};

export interface DesignSpecificationServiceOptions {
  provider?: AIProvider;
  providerFactory?: AIProviderFactory;
  maxSinglePassChars?: number;
  maxBatchChars?: number;
  maxTotalChars?: number;
  maxBatches?: number;
}

export interface DesignSpecificationService {
  generateSpecification(
    input: DesignSpecServiceInput,
  ): Promise<DesignSpecServiceOutput>;
}

function buildReqToEngItemMap(
  engineeringSpec?: StoredEngineeringSpecification | null,
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  if (!engineeringSpec) {
    return map;
  }
  for (const row of engineeringSpec.editedSpecification.requirementTraceability) {
    if (row.engineeringItemIds.length > 0) {
      map.set(row.originalRequirementId, [...row.engineeringItemIds]);
    }
  }
  return map;
}

function normalizePersona(
  persona: DesignPersonaReference,
  prdPersonas: readonly string[],
  approvedClarifications: readonly EngineeringClarification[],
): DesignPersonaReference {
  const prdNorm = prdPersonas.map(normalizeForMatch);
  const clrText = approvedClarifications
    .map((c) => `${c.title} ${c.answer}`)
    .map(normalizeForMatch);
  const nameNorm = normalizeForMatch(persona.name);
  const roleNorm = normalizeForMatch(persona.role);

  const inPrd =
    prdNorm.some(
      (p) => p.includes(nameNorm) || (roleNorm.length > 2 && p.includes(roleNorm)),
    ) ||
    clrText.some(
      (c) => c.includes(nameNorm) || (roleNorm.length > 2 && c.includes(roleNorm)),
    );

  let classification = persona.evidenceClassification;
  let note = cleanOptionalString(persona.note);
  if (classification === 'confirmed_requirement' && !inPrd) {
    classification = 'recommended_approach';
    note =
      note ??
      'Suggested persona — not explicitly named in the source PRD; confirm with Product.';
  }

  return {
    name: persona.name.trim(),
    role: persona.role.trim(),
    evidenceClassification: classification,
    ...(note ? { note } : {}),
  };
}

export function createDesignSpecificationService(
  options: DesignSpecificationServiceOptions = {},
): DesignSpecificationService {
  const factory = options.providerFactory ?? defaultAIProviderFactory;
  const maxSinglePassChars =
    options.maxSinglePassChars ?? DEFAULT_LENS_MAX_SINGLE_PASS_CHARS;
  const maxBatchChars = options.maxBatchChars ?? DEFAULT_LENS_MAX_BATCH_CHARS;
  const maxTotalChars = options.maxTotalChars ?? DEFAULT_LENS_MAX_TOTAL_CHARS;
  const maxBatches = options.maxBatches ?? DEFAULT_LENS_MAX_BATCHES;

  function resolveProvider(aiOptions?: AIProviderRequestOptions): AIProvider {
    if (options.provider) {
      return options.provider;
    }
    try {
      return factory.createProvider({
        ...aiOptions,
        feature: 'design_spec',
      });
    } catch (error) {
      throw mapAIProviderError(error, 'Design Specification');
    }
  }

  async function invokeBatch(
    provider: AIProvider,
    input: DesignSpecServiceInput,
    extractionId: string,
    intelligenceAnalysisId: string,
    requirementsSubset: DesignSpecServiceInput['savedExtraction']['extraction']['requirements'],
    findingsSubset: DesignSpecServiceInput['savedIntelligence']['findings'],
    clarifications: EngineeringClarification[],
    sourceContextText: string,
    batchInfo?: { batchIndex: number; totalBatches: number },
  ): Promise<{
    payload: RawDesignSpecPayload;
    usage?: ExtractionUsageMetadata;
  }> {
    const userPrompt = buildDesignSpecificationUserPrompt({
      extractionId,
      intelligenceAnalysisId,
      extraction: input.savedExtraction.extraction,
      requirementsSubset,
      intelligence: input.savedIntelligence,
      findingsSubset,
      engineeringSpec: input.savedEngineeringSpec,
      clarifications,
      sourceContextText,
      batchInfo,
    });

    let response;
    try {
      response = await provider.generateStructuredOutput({
        systemInstruction: DESIGN_SPECIFICATION_SYSTEM_INSTRUCTION,
        userPrompt,
        responseJsonSchema: DESIGN_SPEC_JSON_SCHEMA,
      });
    } catch (error) {
      throw mapAIProviderError(error, 'Design Specification');
    }

    const validated = validateRawDesignSpecPayload(response.parsedJson);
    if ('issues' in validated) {
      throw new LensServiceError({
        code: 'SCHEMA_VALIDATION_FAILED',
        retryable: true,
        message: `AI returned a Design Specification that failed schema validation (${validated.issues[0] ?? 'schema mismatch'}).`,
      });
    }

    return {
      payload: validated.data,
      usage: response.metadata.usage,
    };
  }

  return {
    async generateSpecification(
      input: DesignSpecServiceInput,
    ): Promise<DesignSpecServiceOutput> {
      const { savedExtraction, savedIntelligence, page } = input;
      const clarifications = input.clarifications ?? [];

      const { extractionId, intelligenceAnalysisId, totalSourceChars } =
        validateUpstreamPreconditions({
          lensLabel: 'Design Specification',
          savedExtraction,
          savedIntelligence,
          page,
          maxTotalChars,
        });

      const provider = resolveProvider(input.aiOptions);
      const requirements = savedExtraction.extraction.requirements;
      const findings = savedIntelligence.findings;

      const useSinglePass =
        totalSourceChars <= maxSinglePassChars || requirements.length <= 15;

      const rawPayloads: RawDesignSpecPayload[] = [];
      const usages: Array<ExtractionUsageMetadata | undefined> = [];
      let batchCount = 1;

      if (useSinglePass) {
        const sourceText = page
          ? formatPageForExtraction(page)
          : selectRelevantSourceSections(
              undefined,
              savedExtraction.extraction,
              requirements,
            );
        const res = await invokeBatch(
          provider,
          input,
          extractionId,
          intelligenceAnalysisId,
          requirements,
          findings,
          clarifications,
          sourceText,
        );
        rawPayloads.push(res.payload);
        usages.push(res.usage);
      } else {
        const batches = buildRequirementBatches(requirements, maxBatchChars);
        if (batches.length > maxBatches) {
          throw new LensServiceError({
            code: 'OVERSIZED_PRD',
            retryable: false,
            message: `PRD requires ${batches.length} Design Lens processing batches, exceeding the limit of ${maxBatches}.`,
          });
        }
        batchCount = batches.length;

        for (let i = 0; i < batches.length; i++) {
          const reqBatch = batches[i];
          const batchReqIds = new Set(reqBatch.map((r) => r.id));
          const relevantFindings = findings.filter(
            (f) =>
              f.relatedRequirementIds.some((id) => batchReqIds.has(id)) ||
              f.severity === 'critical' ||
              f.severity === 'high',
          );
          const sourceText = selectRelevantSourceSections(
            page,
            savedExtraction.extraction,
            reqBatch,
          );

          const res = await invokeBatch(
            provider,
            input,
            extractionId,
            intelligenceAnalysisId,
            reqBatch,
            relevantFindings,
            clarifications,
            sourceText,
            { batchIndex: i, totalBatches: batches.length },
          );
          rawPayloads.push(res.payload);
          usages.push(res.usage);
        }
      }

      const corpus = buildLensGroundingCorpus({
        extraction: savedExtraction.extraction,
        intelligence: savedIntelligence,
        clarifications,
        engineeringSpec: input.savedEngineeringSpec,
        page,
      });
      const reqToEngMap = buildReqToEngItemMap(input.savedEngineeringSpec);

      const counters = {
        removedUnknownRequirementIdsCount: 0,
        removedUnknownFindingIdsCount: 0,
        removedUnsupportedQuotesCount: 0,
        classificationAdjustmentsCount: 0,
      };

      const firstPayload = rawPayloads[0];
      const executiveSummary =
        rawPayloads.map((p) => p.executiveSummary.trim()).find(Boolean) ??
        `Design Specification for ${savedExtraction.extraction.source.pageTitle}`;
      const designObjective =
        firstPayload?.designObjective.trim() || executiveSummary;
      const userProblem =
        firstPayload?.userProblem.trim() ||
        savedExtraction.extraction.problemStatement ||
        'See PRD problem statement.';

      const approvedClarifications = clarifications.filter(
        (c) => c.approvalStatus === 'approved',
      );
      const personaSeen = new Set<string>();
      const targetPersonas: DesignPersonaReference[] = [];
      for (const payload of rawPayloads) {
        for (const p of payload.targetPersonas) {
          const norm = normalizeForMatch(`${p.name}:${p.role}`);
          if (personaSeen.has(norm)) continue;
          personaSeen.add(norm);
          targetPersonas.push(
            normalizePersona(
              p,
              savedExtraction.extraction.personas,
              approvedClarifications,
            ),
          );
        }
      }

      const primaryUxObjectives = cleanStringArray(
        rawPayloads.flatMap((p) => p.primaryUxObjectives),
      );
      const keyDesignConsiderations = cleanStringArray(
        rawPayloads.flatMap((p) => p.keyDesignConsiderations),
      );

      let missingPersonaQuestion = cleanOptionalString(
        rawPayloads.map((p) => p.missingPersonaQuestion).find(Boolean),
      );
      if (
        targetPersonas.length === 0 &&
        savedExtraction.extraction.personas.length === 0 &&
        !missingPersonaQuestion
      ) {
        missingPersonaQuestion =
          'Target user personas and roles are not defined in the PRD. Which user roles will interact with this feature?';
      }

      const buckets: { [K in DesignSpecSectionKey]: DesignSpecificationDocument[K] } =
        {
          userJourneys: [],
          screenRequirements: [],
          uiStatesAndInteractions: [],
          uxAndAccessibilityConsiderations: [],
          designDependencies: [],
          openDesignQuestions: [],
        };

      const sectionCounters: Record<DesignSpecSectionKey, number> = {
        userJourneys: 0,
        screenRequirements: 0,
        uiStatesAndInteractions: 0,
        uxAndAccessibilityConsiderations: 0,
        designDependencies: 0,
        openDesignQuestions: 0,
      };

      const seenItemKeys = new Set<string>();
      const notApplicableMap = new Map<string, string>();
      for (const payload of rawPayloads) {
        for (const hint of payload.notApplicableRequirements ?? []) {
          const reqId = hint.requirementId.trim();
          if (corpus.requirementsById.has(reqId) && !notApplicableMap.has(reqId)) {
            notApplicableMap.set(reqId, hint.reason.trim());
          }
        }
      }

      const nextItemId = (section: DesignSpecSectionKey): string => {
        sectionCounters[section] += 1;
        return `${SECTION_ID_PREFIX[section]}-${String(sectionCounters[section]).padStart(3, '0')}`;
      };

      const buildItem = (raw: RawDesignSpecItem): void => {
        const dedupKey = `${raw.section}::${normalizeForMatch(raw.title)}`;
        if (seenItemKeys.has(dedupKey)) {
          return;
        }
        seenItemKeys.add(dedupKey);

        const sanitized = sanitizeItemEvidenceAndLinks({
          rawRelatedReqIds: raw.relatedRequirementIds,
          rawRelatedFindingIds: raw.relatedFindingIds,
          rawRelatedEngItemIds: raw.relatedEngineeringItemIds,
          rawClarificationIds: raw.clarificationIds,
          rawSourceEvidence: raw.sourceEvidence,
          rawClassification: raw.evidenceClassification,
          corpus,
          counters,
        });

        // Cross-lens enrichment: link Engineering items sharing the same requirements
        const engLinkSet = new Set(sanitized.relatedEngineeringItemIds);
        for (const reqId of sanitized.relatedRequirementIds) {
          for (const engId of reqToEngMap.get(reqId) ?? []) {
            engLinkSet.add(engId);
          }
        }
        const relatedEngineeringItemIds = Array.from(engLinkSet);

        const id = nextItemId(raw.section);
        const base = {
          id,
          title: raw.title.trim(),
          description: raw.description.trim(),
          evidenceClassification: sanitized.evidenceClassification,
          relatedRequirementIds: sanitized.relatedRequirementIds,
          relatedFindingIds: sanitized.relatedFindingIds,
          ...(relatedEngineeringItemIds.length > 0
            ? { relatedEngineeringItemIds }
            : {}),
          sourceEvidence: sanitized.sourceEvidence,
          ...(cleanOptionalString(raw.rationale)
            ? { rationale: cleanOptionalString(raw.rationale) }
            : {}),
          ...(sanitized.clarificationIds.length > 0
            ? { clarificationIds: sanitized.clarificationIds }
            : {}),
          ...(sanitized.validationNotes.length > 0
            ? { validationNotes: sanitized.validationNotes }
            : {}),
        };

        switch (raw.section) {
          case 'userJourneys': {
            const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
            const steps: DesignJourneyStep[] =
              rawSteps.length > 0
                ? rawSteps.map((s, idx) => ({
                    stepNumber:
                      typeof s.stepNumber === 'number' && s.stepNumber > 0
                        ? s.stepNumber
                        : idx + 1,
                    actor: s.actor.trim() || 'User',
                    action: s.action.trim() || base.description,
                    systemResponse:
                      s.systemResponse.trim() || 'System processes request.',
                    ...(cleanOptionalString(s.uiFeedback)
                      ? { uiFeedback: cleanOptionalString(s.uiFeedback) }
                      : {}),
                  }))
                : [
                    {
                      stepNumber: 1,
                      actor: cleanOptionalString(raw.personaOrRole) ?? 'User',
                      action: base.description,
                      systemResponse:
                        cleanOptionalString(raw.expectedOutcome) ??
                        'Feature responds according to requirement.',
                    },
                  ];

            buckets.userJourneys.push({
              ...base,
              journeyName:
                cleanOptionalString(raw.journeyName) ?? base.title,
              personaOrRole:
                cleanOptionalString(raw.personaOrRole) ??
                (targetPersonas[0]?.role || 'Primary user (unspecified)'),
              userGoal: cleanOptionalString(raw.userGoal) ?? base.description,
              entryPoint:
                cleanOptionalString(raw.entryPoint) ?? 'Primary workspace entry',
              steps,
              expectedOutcome:
                cleanOptionalString(raw.expectedOutcome) ?? base.description,
              potentialFrictionPoints: cleanStringArray(
                raw.potentialFrictionPoints,
              ),
            });
            break;
          }

          case 'screenRequirements': {
            const rawElements = Array.isArray(raw.requiredUiElements)
              ? raw.requiredUiElements
              : [];
            const requiredUiElements: DesignScreenUiElement[] = rawElements.map(
              (el) => ({
                element: el.element.trim(),
                sourceStatus:
                  el.sourceStatus === 'explicit_in_prd' &&
                  isQuoteVerified(el.element, corpus)
                    ? 'explicit_in_prd'
                    : 'suggested_ui',
                ...(cleanOptionalString(el.note)
                  ? { note: cleanOptionalString(el.note) }
                  : {}),
              }),
            );

            buckets.screenRequirements.push({
              ...base,
              screenName: cleanOptionalString(raw.screenName) ?? base.title,
              purpose: cleanOptionalString(raw.purpose) ?? base.description,
              primaryUserActions: cleanStringArray(raw.primaryUserActions),
              requiredUiElements,
              importantInteractions: cleanStringArray(raw.importantInteractions),
              dependenciesOnOtherScreens: cleanStringArray(
                raw.dependenciesOnOtherScreens,
              ),
            });
            break;
          }

          case 'uiStatesAndInteractions': {
            buckets.uiStatesAndInteractions.push({
              ...base,
              stateType: coerceEnum(
                raw.stateType,
                DESIGN_UI_STATE_TYPES,
                'default',
              ),
              screenOrFeature:
                cleanOptionalString(raw.screenOrFeature) ?? base.title,
              triggerCondition:
                cleanOptionalString(raw.triggerCondition) ?? base.description,
              expectedUiBehaviour:
                cleanOptionalString(raw.expectedUiBehaviour) ?? base.description,
              userFeedback:
                cleanOptionalString(raw.userFeedback) ??
                'Display clear state feedback to the user.',
            });
            break;
          }

          case 'uxAndAccessibilityConsiderations': {
            // UX & accessibility considerations default to recommended_approach unless explicitly grounded
            let classification = base.evidenceClassification;
            if (
              classification === 'confirmed_requirement' &&
              sanitized.sourceEvidence.length === 0
            ) {
              classification = 'recommended_approach';
              counters.classificationAdjustmentsCount += 1;
            }
            buckets.uxAndAccessibilityConsiderations.push({
              ...base,
              evidenceClassification: classification,
              category: coerceEnum(
                raw.uxCategory,
                DESIGN_UX_CATEGORIES,
                'other',
              ),
              guidance: cleanOptionalString(raw.guidance) ?? base.description,
            });
            break;
          }

          case 'designDependencies': {
            buckets.designDependencies.push({
              ...base,
              dependencyCategory: coerceEnum(
                raw.dependencyCategory,
                DESIGN_DEPENDENCY_CATEGORIES,
                'engineering',
              ),
              target:
                cleanOptionalString(raw.dependencyTarget) ?? base.title,
              impactIfDelayed:
                cleanOptionalString(raw.impactIfDelayed) ?? base.description,
            });
            break;
          }

          case 'openDesignQuestions': {
            buckets.openDesignQuestions.push({
              ...base,
              evidenceClassification: 'unresolved_question',
              question: cleanOptionalString(raw.question) ?? base.description,
              reasonItMatters:
                cleanOptionalString(raw.reasonItMatters) ??
                'Design behaviour cannot be finalized without clarification.',
              potentialImpactIfUnresolved:
                cleanOptionalString(raw.potentialImpactIfUnresolved) ??
                'UX flows or UI states may require rework.',
              ...(cleanOptionalString(raw.suggestedOwner)
                ? { suggestedOwner: cleanOptionalString(raw.suggestedOwner) }
                : {}),
              priority: raw.priority ?? 'medium',
              resolved: false,
            });
            break;
          }
        }
      };

      for (const payload of rawPayloads) {
        for (const item of payload.items) {
          buildItem(item);
        }
      }

      // Synthesize omitted high/critical unresolved Phase 4 findings as Open Design Questions
      const referencedFindingIds = new Set<string>();
      for (const key of DESIGN_SPEC_SECTION_KEYS) {
        for (const item of buckets[key]) {
          for (const fid of item.relatedFindingIds) {
            referencedFindingIds.add(fid);
          }
        }
      }

      let synthesizedHighSeverityItemsCount = 0;
      for (const finding of savedIntelligence.findings) {
        const isUnresolvedHigh =
          (finding.severity === 'critical' || finding.severity === 'high') &&
          (finding.status === 'open' || finding.status === 'accepted');
        if (isUnresolvedHigh && !referencedFindingIds.has(finding.id)) {
          synthesizedHighSeverityItemsCount += 1;
          const reqLinks = finding.relatedRequirementIds.filter((id) =>
            corpus.requirementsById.has(id),
          );
          const engLinks = new Set<string>();
          for (const reqId of reqLinks) {
            for (const eid of reqToEngMap.get(reqId) ?? []) {
              engLinks.add(eid);
            }
          }
          const qItem: DesignOpenQuestionItem = {
            id: nextItemId('openDesignQuestions'),
            title: finding.title,
            description: finding.description,
            evidenceClassification: 'unresolved_question',
            relatedRequirementIds: reqLinks,
            relatedFindingIds: [finding.id],
            ...(engLinks.size > 0
              ? { relatedEngineeringItemIds: Array.from(engLinks) }
              : {}),
            sourceEvidence: finding.sourceEvidence
              .filter((ev) => isQuoteVerified(ev.quote, corpus))
              .slice(0, 3),
            question: finding.clarificationQuestion,
            reasonItMatters: finding.whyItMatters,
            potentialImpactIfUnresolved: finding.impact,
            suggestedOwner: 'Product Manager',
            priority: finding.severity,
            resolved: false,
            validationNotes: [
              'Synthesized from unresolved high/critical Phase 4 finding to preserve UX clarification visibility.',
            ],
          };
          buckets.openDesignQuestions.push(qItem);
        }
      }

      // Deterministic traceability matrix
      const requirementTraceability: DesignRequirementTraceabilityEntry[] = [];
      const unmappedRequirementIds: string[] = [];

      for (const req of requirements) {
        const mappedItems: Array<{
          id: string;
          classification: LensEvidenceClassification;
          findingIds: string[];
          engIds: string[];
          isQuestion: boolean;
        }> = [];

        for (const key of DESIGN_SPEC_SECTION_KEYS) {
          for (const item of buckets[key]) {
            if (item.relatedRequirementIds.includes(req.id)) {
              mappedItems.push({
                id: item.id,
                classification: item.evidenceClassification,
                findingIds: item.relatedFindingIds,
                engIds: item.relatedEngineeringItemIds ?? [],
                isQuestion: key === 'openDesignQuestions',
              });
            }
          }
        }

        const relatedFindings = new Set<string>();
        const relatedEngIds = new Set<string>(reqToEngMap.get(req.id) ?? []);
        const classifications = new Set<LensEvidenceClassification>();
        for (const m of mappedItems) {
          classifications.add(m.classification);
          m.findingIds.forEach((f) => relatedFindings.add(f));
          m.engIds.forEach((e) => relatedEngIds.add(e));
        }

        const hasOpenFinding = savedIntelligence.findings.some(
          (f) =>
            (f.status === 'open' || f.status === 'accepted') &&
            f.relatedRequirementIds.includes(req.id),
        );

        let coverageStatus: EngineeringCoverageStatus;
        let coverageNotes: string | undefined;

        if (mappedItems.length === 0 && notApplicableMap.has(req.id)) {
          coverageStatus = 'not_applicable';
          coverageNotes = notApplicableMap.get(req.id);
        } else if (mappedItems.length === 0) {
          coverageStatus = 'requires_clarification';
          coverageNotes =
            'No Design Lens items mapped yet for this requirement.';
          unmappedRequirementIds.push(req.id);
        } else if (
          hasOpenFinding ||
          mappedItems.every((m) => m.isQuestion) ||
          classifications.has('unresolved_question')
        ) {
          coverageStatus = 'requires_clarification';
          coverageNotes =
            'Design coverage depends on unresolved questions or open intelligence findings.';
        } else if (
          classifications.has('confirmed_requirement') ||
          classifications.has('derived_requirement')
        ) {
          coverageStatus = 'fully_addressed';
        } else {
          coverageStatus = 'partially_addressed';
        }

        requirementTraceability.push({
          originalRequirementId: req.id,
          originalRequirementTitle: req.title,
          originalRequirementCategory: req.type,
          designItemIds: mappedItems.map((m) => m.id),
          relatedFindingIds: Array.from(relatedFindings),
          relatedEngineeringItemIds: Array.from(relatedEngIds),
          evidenceClassifications: Array.from(classifications),
          coverageStatus,
          ...(coverageNotes ? { coverageNotes } : {}),
        });
      }

      const traceabilitySummary = calculateDesignTraceabilitySummary(
        requirementTraceability,
      );

      const generatedAt = new Date().toISOString();
      const specId = buildSpecificationId(
        'DES-SPEC',
        savedExtraction.pageId,
        savedExtraction.pageVersion,
        randomUUID().slice(0, 8),
      );
      const specVersion =
        (input.previousSpecification?.specificationVersion ?? 0) + 1;

      const document: DesignSpecificationDocument = {
        schemaVersion: DESIGN_SPEC_SCHEMA_VERSION,
        specificationId: specId,
        source: {
          pageId: savedExtraction.pageId,
          pageTitle: savedExtraction.pageTitle,
          pageVersion: savedExtraction.pageVersion,
          extractionId,
          intelligenceAnalysisId,
          ...(input.savedEngineeringSpec
            ? {
                engineeringSpecificationId:
                  input.savedEngineeringSpec.specificationId,
              }
            : {}),
        },
        metadata: {
          team: 'design',
          provider: provider.id,
          model: provider.model,
          generatedAt,
          generationStatus: 'draft',
        },
        executiveSummary,
        designOverview: {
          designObjective,
          userProblem,
          targetPersonas,
          primaryUxObjectives,
          keyDesignConsiderations,
          ...(missingPersonaQuestion ? { missingPersonaQuestion } : {}),
        },
        userJourneys: buckets.userJourneys as DesignSpecificationDocument['userJourneys'],
        screenRequirements: buckets.screenRequirements as DesignScreenRequirementItem[],
        uiStatesAndInteractions: buckets.uiStatesAndInteractions as DesignUiStateItem[],
        uxAndAccessibilityConsiderations:
          buckets.uxAndAccessibilityConsiderations as DesignUxAccessibilityItem[],
        designDependencies: buckets.designDependencies as DesignDependencyItem[],
        openDesignQuestions: buckets.openDesignQuestions as DesignOpenQuestionItem[],
        requirementTraceability,
        traceabilitySummary,
      };

      const finalCheck = validateDesignSpecificationDocument(document);
      if ('issues' in finalCheck) {
        throw new LensServiceError({
          code: 'SCHEMA_VALIDATION_FAILED',
          retryable: true,
          message: `Generated Design Specification failed final validation (${finalCheck.issues[0] ?? 'schema mismatch'}).`,
        });
      }

      const validationSummary: EngineeringSpecValidationSummary = {
        removedUnknownRequirementIdsCount:
          counters.removedUnknownRequirementIdsCount,
        removedUnknownFindingIdsCount: counters.removedUnknownFindingIdsCount,
        removedUnsupportedQuotesCount: counters.removedUnsupportedQuotesCount,
        classificationAdjustmentsCount: counters.classificationAdjustmentsCount,
        synthesizedHighSeverityItemsCount,
        missingTraceabilityCount: unmappedRequirementIds.length,
        unmappedRequirementIds,
      };

      return {
        specificationId: specId,
        specificationVersion: specVersion,
        extractionId,
        intelligenceAnalysisId,
        ...(input.savedEngineeringSpec
          ? {
              engineeringSpecificationId:
                input.savedEngineeringSpec.specificationId,
            }
          : {}),
        document: finalCheck.data,
        provider: provider.id,
        model: provider.model,
        isMock: provider.isMock,
        usage: mergeUsageMetadata(usages),
        batchCount,
        ...(input.previousSpecification?.specificationId
          ? {
              previousSpecificationId:
                input.previousSpecification.specificationId,
            }
          : {}),
        validationSummary,
      };
    },
  };
}

export const designSpecificationService = createDesignSpecificationService();
