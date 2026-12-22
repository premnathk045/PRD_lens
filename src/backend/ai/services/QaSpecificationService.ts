import { randomUUID } from 'node:crypto';
import type {
  EngineeringClarification,
  EngineeringCoverageStatus,
  EngineeringSpecValidationSummary,
  ExtractionUsageMetadata,
  LensEvidenceClassification,
  QaAcceptanceCriterionItem,
  QaEdgeCaseItem,
  QaFunctionalTestScenarioItem,
  QaNonFunctionalTestItem,
  QaOpenQuestionItem,
  QaRegressionTestItem,
  QaRequirementCoverageEntry,
  QaSpecificationDocument,
  QaSpecSectionKey,
  QaValidationErrorHandlingItem,
  StoredEngineeringSpecification,
} from '../../types/index';
import {
  buildQaSpecificationUserPrompt,
  QA_SPECIFICATION_SYSTEM_INSTRUCTION,
} from '../prompts/qaSpecificationPrompt';
import type { AIProvider } from '../providers/AIProvider';
import {
  calculateQaTestCoverageSummary,
  QA_EDGE_CASE_CATEGORIES,
  QA_NON_FUNCTIONAL_CATEGORIES,
  QA_QUESTION_GAP_CATEGORIES,
  QA_SPEC_JSON_SCHEMA,
  QA_SPEC_SCHEMA_VERSION,
  QA_SPEC_SECTION_KEYS,
  QA_VERIFICATION_METHODS,
  validateQaSpecificationDocument,
  validateRawQaSpecPayload,
} from '../schemas/qaSpecificationSchema';
import type {
  QaSpecServiceInput,
  QaSpecServiceOutput,
  RawQaSpecItem,
  RawQaSpecPayload,
} from '../types/QaSpecification.types';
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

const SECTION_ID_PREFIX: Record<QaSpecSectionKey, string> = {
  acceptanceCriteria: 'QA-AC',
  functionalTestScenarios: 'QA-TS',
  edgeCasesAndNegativeTests: 'QA-EDGE',
  validationAndErrorHandling: 'QA-VAL',
  nonFunctionalTesting: 'QA-NFR',
  regressionTesting: 'QA-REG',
  openQaQuestions: 'QA-Q',
};

export interface QaSpecificationServiceOptions {
  provider?: AIProvider;
  providerFactory?: AIProviderFactory;
  maxSinglePassChars?: number;
  maxBatchChars?: number;
  maxTotalChars?: number;
  maxBatches?: number;
}

export interface QaSpecificationService {
  generateSpecification(
    input: QaSpecServiceInput,
  ): Promise<QaSpecServiceOutput>;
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

export function createQaSpecificationService(
  options: QaSpecificationServiceOptions = {},
): QaSpecificationService {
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
        feature: 'qa_spec',
      });
    } catch (error) {
      throw mapAIProviderError(error, 'QA Specification');
    }
  }

  async function invokeBatch(
    provider: AIProvider,
    input: QaSpecServiceInput,
    extractionId: string,
    intelligenceAnalysisId: string,
    requirementsSubset: QaSpecServiceInput['savedExtraction']['extraction']['requirements'],
    findingsSubset: QaSpecServiceInput['savedIntelligence']['findings'],
    clarifications: EngineeringClarification[],
    sourceContextText: string,
    batchInfo?: { batchIndex: number; totalBatches: number },
  ): Promise<{
    payload: RawQaSpecPayload;
    usage?: ExtractionUsageMetadata;
  }> {
    const userPrompt = buildQaSpecificationUserPrompt({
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
        systemInstruction: QA_SPECIFICATION_SYSTEM_INSTRUCTION,
        userPrompt,
        responseJsonSchema: QA_SPEC_JSON_SCHEMA,
      });
    } catch (error) {
      throw mapAIProviderError(error, 'QA Specification');
    }

    const validated = validateRawQaSpecPayload(response.parsedJson);
    if ('issues' in validated) {
      throw new LensServiceError({
        code: 'SCHEMA_VALIDATION_FAILED',
        retryable: true,
        message: `AI returned a QA Specification that failed schema validation (${validated.issues[0] ?? 'schema mismatch'}).`,
      });
    }

    return {
      payload: validated.data,
      usage: response.metadata.usage,
    };
  }

  return {
    async generateSpecification(
      input: QaSpecServiceInput,
    ): Promise<QaSpecServiceOutput> {
      const { savedExtraction, savedIntelligence, page } = input;
      const clarifications = input.clarifications ?? [];

      const { extractionId, intelligenceAnalysisId, totalSourceChars } =
        validateUpstreamPreconditions({
          lensLabel: 'QA Specification',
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

      const rawPayloads: RawQaSpecPayload[] = [];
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
            message: `PRD requires ${batches.length} QA Lens processing batches, exceeding the limit of ${maxBatches}.`,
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
        `QA Specification for ${savedExtraction.extraction.source.pageTitle}`;
      const featureArea =
        cleanOptionalString(firstPayload?.featureArea) ??
        savedExtraction.extraction.source.pageTitle;
      const testingObjectives = cleanStringArray(
        rawPayloads.flatMap((p) => p.testingObjectives),
      );
      const scopeOfTesting = cleanStringArray(
        rawPayloads.flatMap((p) => p.scopeOfTesting),
      );
      const outOfScopeForTesting = cleanStringArray([
        ...rawPayloads.flatMap((p) => p.outOfScopeForTesting),
        ...savedExtraction.extraction.outOfScope,
      ]);
      const keyQualityRisks = cleanStringArray(
        rawPayloads.flatMap((p) => p.keyQualityRisks),
      );
      const relevantDependencies = cleanStringArray(
        rawPayloads.flatMap((p) => p.relevantDependencies),
      );

      const buckets: { [K in QaSpecSectionKey]: QaSpecificationDocument[K] } = {
        acceptanceCriteria: [],
        functionalTestScenarios: [],
        edgeCasesAndNegativeTests: [],
        validationAndErrorHandling: [],
        nonFunctionalTesting: [],
        regressionTesting: [],
        openQaQuestions: [],
      };

      const sectionCounters: Record<QaSpecSectionKey, number> = {
        acceptanceCriteria: 0,
        functionalTestScenarios: 0,
        edgeCasesAndNegativeTests: 0,
        validationAndErrorHandling: 0,
        nonFunctionalTesting: 0,
        regressionTesting: 0,
        openQaQuestions: 0,
      };

      const seenItemKeys = new Set<string>();
      const insufficientInfoMap = new Map<string, string>();
      for (const payload of rawPayloads) {
        for (const hint of payload.insufficientInfoRequirements ?? []) {
          const reqId = hint.requirementId.trim();
          if (
            corpus.requirementsById.has(reqId) &&
            !insufficientInfoMap.has(reqId)
          ) {
            insufficientInfoMap.set(reqId, hint.reason.trim());
          }
        }
      }

      const nextItemId = (section: QaSpecSectionKey): string => {
        sectionCounters[section] += 1;
        return `${SECTION_ID_PREFIX[section]}-${String(sectionCounters[section]).padStart(3, '0')}`;
      };

      // Process acceptanceCriteria first so functionalTestScenarios can validate relatedAcceptanceCriteriaIds
      const allRawItems = rawPayloads.flatMap((p) => p.items);
      const orderedRawItems = [
        ...allRawItems.filter((i) => i.section === 'acceptanceCriteria'),
        ...allRawItems.filter((i) => i.section !== 'acceptanceCriteria'),
      ];
      const validAcIds = new Set<string>();

      const buildItem = (raw: RawQaSpecItem): void => {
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
          case 'acceptanceCriteria': {
            let classification = base.evidenceClassification;
            const isDerived =
              raw.isDerived === true ||
              classification !== 'confirmed_requirement';
            if (isDerived && classification === 'confirmed_requirement') {
              classification = 'derived_requirement';
              counters.classificationAdjustmentsCount += 1;
            }
            validAcIds.add(id);
            buckets.acceptanceCriteria.push({
              ...base,
              evidenceClassification: classification,
              ...(cleanOptionalString(raw.given)
                ? { given: cleanOptionalString(raw.given) }
                : {}),
              ...(cleanOptionalString(raw.when)
                ? { when: cleanOptionalString(raw.when) }
                : {}),
              ...(cleanOptionalString(raw.then)
                ? { then: cleanOptionalString(raw.then) }
                : {}),
              priority: raw.priority ?? 'medium',
              verificationMethod: coerceEnum(
                raw.verificationMethod,
                QA_VERIFICATION_METHODS,
                'manual_functional',
              ),
              isDerived,
            });
            break;
          }

          case 'functionalTestScenarios': {
            const preconditions = cleanStringArray(raw.preconditions);
            const testSteps = cleanStringArray(raw.testSteps);
            const relatedAcIds = (raw.relatedAcceptanceCriteriaIds ?? [])
              .map((acId) => acId.trim())
              .filter((acId) => validAcIds.has(acId));
            buckets.functionalTestScenarios.push({
              ...base,
              scenarioType:
                raw.scenarioType === 'negative' ? 'negative' : 'positive',
              preconditions:
                preconditions.length > 0
                  ? preconditions
                  : ['User has access to the feature workspace.'],
              testSteps:
                testSteps.length > 0 ? testSteps : [base.description],
              expectedResult:
                cleanOptionalString(raw.expectedResult) ?? base.description,
              priority: raw.priority ?? 'medium',
              relatedAcceptanceCriteriaIds: relatedAcIds,
            });
            break;
          }

          case 'edgeCasesAndNegativeTests': {
            const preconditions = cleanStringArray(raw.preconditions);
            const testSteps = cleanStringArray(raw.testSteps);
            buckets.edgeCasesAndNegativeTests.push({
              ...base,
              edgeCaseCategory: coerceEnum(
                raw.edgeCaseCategory,
                QA_EDGE_CASE_CATEGORIES,
                'other',
              ),
              preconditions:
                preconditions.length > 0
                  ? preconditions
                  : ['Feature workflow is active.'],
              testSteps:
                testSteps.length > 0 ? testSteps : [base.description],
              expectedResult:
                cleanOptionalString(raw.expectedResult) ??
                'System prevents invalid state and displays actionable feedback.',
              priority: raw.priority ?? 'medium',
            });
            break;
          }

          case 'validationAndErrorHandling': {
            let specSourceStatus: 'explicit_in_prd' | 'recommended_validation' =
              raw.specSourceStatus === 'explicit_in_prd'
                ? 'explicit_in_prd'
                : 'recommended_validation';
            if (
              specSourceStatus === 'explicit_in_prd' &&
              sanitized.sourceEvidence.length === 0 &&
              base.evidenceClassification !== 'confirmed_requirement'
            ) {
              specSourceStatus = 'recommended_validation';
            }
            buckets.validationAndErrorHandling.push({
              ...base,
              validationTarget:
                cleanOptionalString(raw.validationTarget) ?? base.title,
              expectedErrorBehaviour:
                cleanOptionalString(raw.expectedErrorBehaviour) ??
                base.description,
              recoveryPath:
                cleanOptionalString(raw.recoveryPath) ??
                'Allow user to correct input and retry safely.',
              dataConsistencyExpectation:
                cleanOptionalString(raw.dataConsistencyExpectation) ??
                'No partial or corrupted state is persisted on validation failure.',
              specSourceStatus,
            });
            break;
          }

          case 'nonFunctionalTesting': {
            buckets.nonFunctionalTesting.push({
              ...base,
              nfrCategory: coerceEnum(
                raw.nfrCategory,
                QA_NON_FUNCTIONAL_CATEGORIES,
                'reliability',
              ),
              testFocus:
                cleanOptionalString(raw.testFocus) ?? base.description,
              ...(cleanOptionalString(raw.missingThresholdQuestion)
                ? {
                    missingThresholdQuestion: cleanOptionalString(
                      raw.missingThresholdQuestion,
                    ),
                  }
                : {}),
              priority: raw.priority ?? 'medium',
            });
            break;
          }

          case 'regressionTesting': {
            buckets.regressionTesting.push({
              ...base,
              affectedFeatureOrWorkflow:
                cleanOptionalString(raw.affectedFeatureOrWorkflow) ??
                base.title,
              reasonForImpact:
                cleanOptionalString(raw.reasonForImpact) ?? base.description,
              suggestedRegressionScenario:
                cleanOptionalString(raw.suggestedRegressionScenario) ??
                base.description,
              priority: raw.priority ?? 'medium',
            });
            break;
          }

          case 'openQaQuestions': {
            buckets.openQaQuestions.push({
              ...base,
              evidenceClassification: 'unresolved_question',
              question: cleanOptionalString(raw.question) ?? base.description,
              gapCategory: coerceEnum(
                raw.gapCategory,
                QA_QUESTION_GAP_CATEGORIES,
                'undefined_behaviour',
              ),
              impact:
                cleanOptionalString(raw.impact) ??
                'Prevents unambiguous pass/fail test assertions.',
              priority: raw.questionPriority ?? 'medium',
              blocksTestDesign: raw.blocksTestDesign ?? true,
              resolved: false,
            });
            break;
          }
        }
      };

      for (const item of orderedRawItems) {
        buildItem(item);
      }

      // Synthesize omitted high/critical unresolved Phase 4 findings as Open QA Questions
      const referencedFindingIds = new Set<string>();
      for (const key of QA_SPEC_SECTION_KEYS) {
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
          buckets.openQaQuestions.push({
            id: nextItemId('openQaQuestions'),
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
            gapCategory:
              finding.category === 'incomplete_acceptance_criteria'
                ? 'undefined_behaviour'
                : 'other',
            impact: finding.impact,
            priority: finding.severity,
            blocksTestDesign: finding.severity === 'critical',
            resolved: false,
            validationNotes: [
              'Synthesized from unresolved high/critical Phase 4 finding so testability gaps remain visible.',
            ],
          });
        }
      }

      // Cross-lens QA testability check against Engineering Spec open questions / missing targets
      if (input.savedEngineeringSpec) {
        const engDoc = input.savedEngineeringSpec.editedSpecification;
        const referencedEngIds = new Set<string>();
        for (const q of buckets.openQaQuestions) {
          for (const eid of q.relatedEngineeringItemIds ?? []) {
            referencedEngIds.add(eid);
          }
        }
        for (const engQ of engDoc.openQuestions) {
          if (engQ.blocksImplementation && !referencedEngIds.has(engQ.id)) {
            buckets.openQaQuestions.push({
              id: nextItemId('openQaQuestions'),
              title: `Engineering blocker affects testability: ${engQ.title}`,
              description: engQ.description,
              evidenceClassification: 'unresolved_question',
              relatedRequirementIds: engQ.relatedRequirementIds.filter((id) =>
                corpus.requirementsById.has(id),
              ),
              relatedFindingIds: engQ.relatedFindingIds.filter((id) =>
                corpus.findingsById.has(id),
              ),
              relatedEngineeringItemIds: [engQ.id],
              sourceEvidence: [],
              question: engQ.question,
              gapCategory: 'undefined_behaviour',
              impact: `Engineering item ${engQ.id} blocks implementation and reliable QA assertions.`,
              priority: engQ.priority,
              blocksTestDesign: true,
              resolved: false,
              validationNotes: [
                `Cross-lens testability gap imported from Engineering Lens (${engQ.id}).`,
              ],
            });
          }
        }
      }

      // Deterministic QA Coverage & Gaps matrix
      const requirementCoverage: QaRequirementCoverageEntry[] = [];
      const unmappedRequirementIds: string[] = [];

      for (const req of requirements) {
        const acItems = buckets.acceptanceCriteria.filter((i) =>
          i.relatedRequirementIds.includes(req.id),
        );
        const tsItems = buckets.functionalTestScenarios.filter((i) =>
          i.relatedRequirementIds.includes(req.id),
        );
        const edgeItems = buckets.edgeCasesAndNegativeTests.filter((i) =>
          i.relatedRequirementIds.includes(req.id),
        );
        const otherItems = [
          ...buckets.validationAndErrorHandling,
          ...buckets.nonFunctionalTesting,
          ...buckets.regressionTesting,
        ].filter((i) => i.relatedRequirementIds.includes(req.id));
        const openQs = buckets.openQaQuestions.filter((i) =>
          i.relatedRequirementIds.includes(req.id),
        );

        const allMapped = [
          ...acItems,
          ...tsItems,
          ...edgeItems,
          ...otherItems,
          ...openQs,
        ];
        const substantiveCount =
          acItems.length + tsItems.length + edgeItems.length + otherItems.length;

        const relatedFindings = new Set<string>();
        const relatedEngIds = new Set<string>(reqToEngMap.get(req.id) ?? []);
        const classifications = new Set<LensEvidenceClassification>();
        for (const item of allMapped) {
          classifications.add(item.evidenceClassification);
          item.relatedFindingIds.forEach((f) => relatedFindings.add(f));
          (item.relatedEngineeringItemIds ?? []).forEach((e) =>
            relatedEngIds.add(e),
          );
        }

        const hasOpenFinding = savedIntelligence.findings.some(
          (f) =>
            (f.status === 'open' || f.status === 'accepted') &&
            f.relatedRequirementIds.includes(req.id),
        );

        const hasAcceptanceCriteria = acItems.length > 0;
        const hasFunctionalScenarios = tsItems.length > 0;
        const hasEdgeCases = edgeItems.length > 0;
        const hasInsufficientInfo =
          insufficientInfoMap.has(req.id) ||
          hasOpenFinding ||
          openQs.length > 0 ||
          (!hasAcceptanceCriteria && !hasFunctionalScenarios);

        let coverageStatus: EngineeringCoverageStatus;
        let coverageNotes: string | undefined = insufficientInfoMap.get(req.id);

        if (substantiveCount === 0 && openQs.length === 0) {
          coverageStatus = 'requires_clarification';
          coverageNotes =
            coverageNotes ??
            'No QA acceptance criteria or test scenarios mapped for this requirement.';
          unmappedRequirementIds.push(req.id);
        } else if (hasOpenFinding || openQs.length > 0 || !hasAcceptanceCriteria || !hasFunctionalScenarios) {
          coverageStatus = hasInsufficientInfo
            ? 'requires_clarification'
            : 'partially_addressed';
          if (!coverageNotes && (!hasAcceptanceCriteria || !hasFunctionalScenarios)) {
            coverageNotes =
              'Missing complete acceptance criteria or functional test scenarios.';
          }
        } else {
          coverageStatus = 'fully_addressed';
        }

        requirementCoverage.push({
          originalRequirementId: req.id,
          originalRequirementTitle: req.title,
          originalRequirementCategory: req.type,
          qaItemIds: allMapped.map((i) => i.id),
          relatedFindingIds: Array.from(relatedFindings),
          relatedEngineeringItemIds: Array.from(relatedEngIds),
          hasAcceptanceCriteria,
          hasFunctionalScenarios,
          hasEdgeCases,
          hasInsufficientInfo,
          coverageStatus,
          evidenceClassifications: Array.from(classifications),
          ...(coverageNotes ? { coverageNotes } : {}),
        });
      }

      const testCoverageSummary =
        calculateQaTestCoverageSummary(requirementCoverage);

      const generatedAt = new Date().toISOString();
      const specId = buildSpecificationId(
        'QA-SPEC',
        savedExtraction.pageId,
        savedExtraction.pageVersion,
        randomUUID().slice(0, 8),
      );
      const specVersion =
        (input.previousSpecification?.specificationVersion ?? 0) + 1;

      const document: QaSpecificationDocument = {
        schemaVersion: QA_SPEC_SCHEMA_VERSION,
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
          team: 'qa',
          provider: provider.id,
          model: provider.model,
          generatedAt,
          generationStatus: 'draft',
        },
        executiveSummary,
        qaOverview: {
          featureArea,
          testingObjectives,
          scopeOfTesting,
          outOfScopeForTesting,
          keyQualityRisks,
          relevantDependencies,
        },
        acceptanceCriteria:
          buckets.acceptanceCriteria as QaAcceptanceCriterionItem[],
        functionalTestScenarios:
          buckets.functionalTestScenarios as QaFunctionalTestScenarioItem[],
        edgeCasesAndNegativeTests:
          buckets.edgeCasesAndNegativeTests as QaEdgeCaseItem[],
        validationAndErrorHandling:
          buckets.validationAndErrorHandling as QaValidationErrorHandlingItem[],
        nonFunctionalTesting:
          buckets.nonFunctionalTesting as QaNonFunctionalTestItem[],
        regressionTesting: buckets.regressionTesting as QaRegressionTestItem[],
        openQaQuestions: buckets.openQaQuestions as QaOpenQuestionItem[],
        requirementCoverage,
        testCoverageSummary,
      };

      const finalCheck = validateQaSpecificationDocument(document);
      if ('issues' in finalCheck) {
        throw new LensServiceError({
          code: 'SCHEMA_VALIDATION_FAILED',
          retryable: true,
          message: `Generated QA Specification failed final validation (${finalCheck.issues[0] ?? 'schema mismatch'}).`,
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

export const qaSpecificationService = createQaSpecificationService();
