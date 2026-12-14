import type {
  ConfluencePageData,
  QaRecommendationDecision,
  StoredPrdAnalysis,
  StoredQaSpecification,
} from '../types/index';
import {
  buildConfluenceLensTitle,
  formatIsoDateForAdf,
  humanizeAdfToken,
  isSafeAdfHttpUrl,
  renderSharedLensItemBlocks,
  sanitizeAdfText,
  SHARED_COVERAGE_BADGE,
  SharedAdfBuilder,
  validateAdfDocument,
  type AdfBlockNode,
  type AdfCellContentNode,
  type AdfDocument,
  type AdfInlineNode,
} from './adfShared';

const QA_CHILD_TITLE_PREFIX = '[PRD Lenses] QA Specification — ';
const MAX_TRACEABILITY_TABLE_ROWS = 25;

export interface RenderQaSpecificationInput {
  specification: StoredQaSpecification;
  sourcePage: Pick<
    ConfluencePageData,
    'id' | 'title' | 'version' | 'webUrl' | 'space'
  >;
  specificationVersion: number;
  publishedAtIso: string;
  extraction?: StoredPrdAnalysis | null;
}

export interface RenderedQaSpecificationContent {
  title: string;
  bodyRepresentation: 'atlas_doc_format';
  adfDocument: AdfDocument;
  serializedBody: string;
  traceabilityRenderMode: 'table' | 'sections';
}

export function buildPublishedQaSpecTitle(sourcePageTitle: string): string {
  return buildConfluenceLensTitle(QA_CHILD_TITLE_PREFIX, sourcePageTitle);
}

export function renderQaSpecificationToAdf(
  input: RenderQaSpecificationInput,
): RenderedQaSpecificationContent {
  const {
    specification,
    sourcePage,
    specificationVersion,
    publishedAtIso,
  } = input;
  const doc = specification.editedSpecification;
  const b = new SharedAdfBuilder();
  const title = buildPublishedQaSpecTitle(sourcePage.title);

  const decisionsByKey = new Map<string, QaRecommendationDecision>();
  for (const d of specification.recommendationDecisions) {
    decisionsByKey.set(`${d.sectionKey}::${d.itemId}`, d);
  }

  const content: AdfBlockNode[] = [];

  const titleHeading = b.heading(1, [
    b.text(`QA Specification: ${sourcePage.title}`),
  ]);
  if (titleHeading) content.push(titleHeading);

  const sourceLinkNode = isSafeAdfHttpUrl(sourcePage.webUrl)
    ? b.link(sourcePage.title, sourcePage.webUrl)
    : b.text(sourcePage.title);

  const metaPanel = b.panel('info', [
    b.paragraph([
      b.rawInline('Published by ', [{ type: 'strong' }]),
      b.text('PRD Lenses (QA Lens) · '),
      b.status('APPROVED', 'green'),
    ]),
    b.bulletList([
      b.paragraph([
        b.rawInline('Source PRD: ', [{ type: 'strong' }]),
        sourceLinkNode,
        b.rawInline(' · Page ID '),
        b.code(sourcePage.id),
        b.rawInline(` · PRD v${sourcePage.version.number}`),
      ]),
      b.paragraph([
        b.rawInline('Specification ID: ', [{ type: 'strong' }]),
        b.code(specification.specificationId),
        b.rawInline(
          ` · Spec Version v${specificationVersion} · Generated ${formatIsoDateForAdf(specification.generatedAt)} · Approved ${formatIsoDateForAdf(specification.review.approvedAt)} · Published ${formatIsoDateForAdf(publishedAtIso)}`,
        ),
      ]),
      specification.engineeringSpecificationId
        ? b.paragraph([
            b.rawInline('Linked Engineering Spec: ', [{ type: 'strong' }]),
            b.code(specification.engineeringSpecificationId),
          ])
        : null,
    ]),
  ]);
  if (metaPanel) content.push(metaPanel);

  // QA Overview
  const hOverview = b.heading(2, [b.text('QA Overview')]);
  if (hOverview) content.push(hOverview);
  const execP = b.textParagraph(doc.executiveSummary);
  if (execP) content.push(execP);

  const overviewList = b.bulletList([
    b.labeledParagraph('Feature Area', doc.qaOverview.featureArea),
    doc.qaOverview.testingObjectives.length > 0
      ? b.labeledParagraph(
          'Testing Objectives',
          doc.qaOverview.testingObjectives.join('; '),
        )
      : null,
    doc.qaOverview.scopeOfTesting.length > 0
      ? b.labeledParagraph(
          'Scope of Testing',
          doc.qaOverview.scopeOfTesting.join('; '),
        )
      : null,
    doc.qaOverview.outOfScopeForTesting.length > 0
      ? b.labeledParagraph(
          'Out of Scope',
          doc.qaOverview.outOfScopeForTesting.join('; '),
        )
      : null,
    doc.qaOverview.keyQualityRisks.length > 0
      ? b.labeledParagraph(
          'Key Quality Risks',
          doc.qaOverview.keyQualityRisks.join('; '),
        )
      : null,
    doc.qaOverview.relevantDependencies.length > 0
      ? b.labeledParagraph(
          'Relevant Dependencies',
          doc.qaOverview.relevantDependencies.join('; '),
        )
      : null,
  ]);
  if (overviewList) content.push(overviewList);

  // Acceptance Criteria
  if (doc.acceptanceCriteria.length > 0) {
    const h = b.heading(2, [b.text('Acceptance Criteria')]);
    if (h) content.push(h);
    for (const ac of doc.acceptanceCriteria) {
      content.push(
        ...renderSharedLensItemBlocks({
          b,
          item: ac,
          decision: decisionsByKey.get(`acceptanceCriteria::${ac.id}`),
          extraBullets: [
            ac.given ? b.labeledParagraph('Given', ac.given) : null,
            ac.when ? b.labeledParagraph('When', ac.when) : null,
            ac.then ? b.labeledParagraph('Then', ac.then) : null,
            b.labeledParagraph('Priority', humanizeAdfToken(ac.priority)),
            b.labeledParagraph(
              'Verification Method',
              humanizeAdfToken(ac.verificationMethod),
            ),
            b.labeledParagraph(
              'Criterion Origin',
              ac.isDerived ? 'Derived' : 'Explicitly Supported',
            ),
          ],
        }),
      );
    }
  }

  // Functional Test Scenarios
  if (doc.functionalTestScenarios.length > 0) {
    const h = b.heading(2, [b.text('Functional Test Scenarios')]);
    if (h) content.push(h);
    for (const ts of doc.functionalTestScenarios) {
      content.push(
        ...renderSharedLensItemBlocks({
          b,
          item: ts,
          decision: decisionsByKey.get(`functionalTestScenarios::${ts.id}`),
          extraBullets: [
            b.labeledParagraph(
              'Scenario Type',
              humanizeAdfToken(ts.scenarioType),
            ),
            b.labeledParagraph('Priority', humanizeAdfToken(ts.priority)),
            b.labeledParagraph('Preconditions', ts.preconditions.join('; ')),
            b.labeledParagraph('Test Steps', ts.testSteps.join(' -> ')),
            b.labeledParagraph('Expected Result', ts.expectedResult),
            ts.relatedAcceptanceCriteriaIds.length > 0
              ? b.labeledParagraph(
                  'Validates Acceptance Criteria',
                  ts.relatedAcceptanceCriteriaIds.join(', '),
                )
              : null,
          ],
        }),
      );
    }
  }

  // Edge Cases & Negative Testing
  if (doc.edgeCasesAndNegativeTests.length > 0) {
    const h = b.heading(2, [b.text('Edge Cases and Negative Testing')]);
    if (h) content.push(h);
    for (const edge of doc.edgeCasesAndNegativeTests) {
      content.push(
        ...renderSharedLensItemBlocks({
          b,
          item: edge,
          decision: decisionsByKey.get(
            `edgeCasesAndNegativeTests::${edge.id}`,
          ),
          extraBullets: [
            b.labeledParagraph(
              'Edge Case Category',
              humanizeAdfToken(edge.edgeCaseCategory),
            ),
            b.labeledParagraph('Priority', humanizeAdfToken(edge.priority)),
            b.labeledParagraph('Preconditions', edge.preconditions.join('; ')),
            b.labeledParagraph('Test Steps', edge.testSteps.join(' -> ')),
            b.labeledParagraph('Expected Result', edge.expectedResult),
          ],
        }),
      );
    }
  }

  // Validation & Error Handling
  if (doc.validationAndErrorHandling.length > 0) {
    const h = b.heading(2, [b.text('Validation and Error Handling')]);
    if (h) content.push(h);
    for (const val of doc.validationAndErrorHandling) {
      content.push(
        ...renderSharedLensItemBlocks({
          b,
          item: val,
          decision: decisionsByKey.get(
            `validationAndErrorHandling::${val.id}`,
          ),
          extraBullets: [
            b.labeledParagraph('Validation Target', val.validationTarget),
            b.labeledParagraph(
              'Source Basis',
              val.specSourceStatus === 'explicit_in_prd'
                ? 'Explicitly specified in PRD'
                : 'Recommended validation check',
            ),
            b.labeledParagraph(
              'Expected Error Behaviour',
              val.expectedErrorBehaviour,
            ),
            b.labeledParagraph('Recovery Path', val.recoveryPath),
            b.labeledParagraph(
              'Data Consistency Expectation',
              val.dataConsistencyExpectation,
            ),
          ],
        }),
      );
    }
  }

  // Non-Functional Testing
  if (doc.nonFunctionalTesting.length > 0) {
    const h = b.heading(2, [b.text('Non-Functional Testing Considerations')]);
    if (h) content.push(h);
    for (const nfr of doc.nonFunctionalTesting) {
      content.push(
        ...renderSharedLensItemBlocks({
          b,
          item: nfr,
          decision: decisionsByKey.get(`nonFunctionalTesting::${nfr.id}`),
          extraBullets: [
            b.labeledParagraph('NFR Category', humanizeAdfToken(nfr.nfrCategory)),
            b.labeledParagraph('Test Focus', nfr.testFocus),
            nfr.missingThresholdQuestion
              ? b.labeledParagraph(
                  'Missing Threshold Question',
                  nfr.missingThresholdQuestion,
                )
              : null,
            b.labeledParagraph('Priority', humanizeAdfToken(nfr.priority)),
          ],
        }),
      );
    }
  }

  // Regression Testing
  if (doc.regressionTesting.length > 0) {
    const h = b.heading(2, [b.text('Regression Testing')]);
    if (h) content.push(h);
    for (const reg of doc.regressionTesting) {
      content.push(
        ...renderSharedLensItemBlocks({
          b,
          item: reg,
          decision: decisionsByKey.get(`regressionTesting::${reg.id}`),
          extraBullets: [
            b.labeledParagraph(
              'Affected Feature / Workflow',
              reg.affectedFeatureOrWorkflow,
            ),
            b.labeledParagraph('Reason for Impact', reg.reasonForImpact),
            b.labeledParagraph(
              'Suggested Regression Scenario',
              reg.suggestedRegressionScenario,
            ),
          ],
        }),
      );
    }
  }

  // Open QA Questions
  if (doc.openQaQuestions.length > 0) {
    const h = b.heading(2, [b.text('Open QA Questions')]);
    if (h) content.push(h);
    for (const q of doc.openQaQuestions) {
      content.push(
        ...renderSharedLensItemBlocks({
          b,
          item: q,
          extraBullets: [
            b.labeledParagraph('Question', q.question),
            b.labeledParagraph('Gap Category', humanizeAdfToken(q.gapCategory)),
            b.labeledParagraph('Impact', q.impact),
            b.labeledParagraph(
              'Blocks Test Design',
              q.blocksTestDesign ? 'Yes' : 'No',
            ),
            b.labeledParagraph(
              'Status',
              q.resolved
                ? `Resolved${q.resolutionNote ? `: ${q.resolutionNote}` : ''}`
                : 'Unresolved',
            ),
          ],
        }),
      );
    }
  }

  // Test Coverage & Gaps
  let traceabilityRenderMode: 'table' | 'sections' = 'sections';
  if (doc.requirementCoverage.length > 0) {
    const h = b.heading(2, [b.text('Test Coverage and Gaps')]);
    if (h) content.push(h);

    const s = doc.testCoverageSummary;
    const summaryP = b.paragraph([
      b.rawInline('Coverage Summary: ', [{ type: 'strong' }]),
      b.text(
        `${s.totalRequirementsConsidered} requirements · ${s.requirementsWithAcceptanceCriteria} with acceptance criteria · ${s.requirementsWithFunctionalScenarios} with functional scenarios · ${s.requirementsWithEdgeCases} with edge cases · ${s.requirementsWithInsufficientInfo} with insufficient info · ${s.uncoveredRequirements} uncovered`,
      ),
    ]);
    if (summaryP) content.push(summaryP);

    if (doc.requirementCoverage.length <= MAX_TRACEABILITY_TABLE_ROWS) {
      traceabilityRenderMode = 'table';
      const rows: AdfCellContentNode[][][] = doc.requirementCoverage.map(
        (row) => {
          const coverage = SHARED_COVERAGE_BADGE[row.coverageStatus];
          const statusNodes: Array<AdfInlineNode | null> = [
            b.status(coverage.label, coverage.color),
          ];
          if (row.coverageNotes) {
            statusNodes.push(
              b.rawInline(` — ${sanitizeAdfText(row.coverageNotes)}`),
            );
          }
          return [
            [
              b.paragraph([
                b.code(row.originalRequirementId),
                b.rawInline(` — ${sanitizeAdfText(row.originalRequirementTitle)}`),
              ])!,
            ],
            [
              b.textParagraph(
                `AC: ${row.hasAcceptanceCriteria ? 'Yes' : 'No'} · Scenarios: ${row.hasFunctionalScenarios ? 'Yes' : 'No'} · Edge cases: ${row.hasEdgeCases ? 'Yes' : 'No'}`,
              )!,
            ],
            [
              row.qaItemIds.length > 0
                ? b.paragraph(
                    row.qaItemIds.flatMap((id, idx) => [
                      idx > 0 ? b.rawInline(', ') : null,
                      b.code(id),
                    ]),
                  )!
                : b.textParagraph('None')!,
            ],
            [b.paragraph(statusNodes)!],
          ];
        },
      );
      const t = b.table(
        ['Requirement', 'Coverage Dimensions', 'QA Items', 'Status'],
        rows,
      );
      if (t) content.push(t);
    } else {
      for (const row of doc.requirementCoverage) {
        const coverage = SHARED_COVERAGE_BADGE[row.coverageStatus];
        const rh = b.heading(3, [
          b.code(row.originalRequirementId),
          b.rawInline(' '),
          b.text(row.originalRequirementTitle),
          b.rawInline(' '),
          b.status(coverage.label, coverage.color),
        ]);
        if (rh) content.push(rh);
        const list = b.bulletList([
          b.labeledParagraph(
            'Coverage Dimensions',
            `AC: ${row.hasAcceptanceCriteria ? 'Yes' : 'No'} | Scenarios: ${row.hasFunctionalScenarios ? 'Yes' : 'No'} | Edge cases: ${row.hasEdgeCases ? 'Yes' : 'No'}`,
          ),
          b.labeledParagraph('QA Items', row.qaItemIds.join(', ') || 'None'),
          row.coverageNotes
            ? b.labeledParagraph('Notes', row.coverageNotes)
            : null,
        ]);
        if (list) content.push(list);
      }
    }
  }

  const adfDocument: AdfDocument = {
    version: 1,
    type: 'doc',
    content,
  };

  const validation = validateAdfDocument(adfDocument);
  if (!validation.valid) {
    throw new Error(
      `Generated QA Confluence ADF failed schema validation: ${validation.issues.slice(0, 3).join('; ')}`,
    );
  }

  return {
    title,
    bodyRepresentation: 'atlas_doc_format',
    adfDocument,
    serializedBody: JSON.stringify(adfDocument),
    traceabilityRenderMode,
  };
}
