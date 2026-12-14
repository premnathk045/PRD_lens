import type {
  ConfluencePageData,
  DesignRecommendationDecision,
  StoredDesignSpecification,
  StoredPrdAnalysis,
} from '../types/index';
import {
  buildConfluenceLensTitle,
  formatIsoDateForAdf,
  humanizeAdfToken,
  isSafeAdfHttpUrl,
  renderSharedLensItemBlocks,
  sanitizeAdfText,
  SHARED_CLASSIFICATION_BADGE,
  SHARED_COVERAGE_BADGE,
  SharedAdfBuilder,
  validateAdfDocument,
  type AdfBlockNode,
  type AdfCellContentNode,
  type AdfDocument,
  type AdfInlineNode,
} from './adfShared';

const DESIGN_CHILD_TITLE_PREFIX = '[PRD Lenses] Design Specification — ';
const MAX_TRACEABILITY_TABLE_ROWS = 25;

export interface RenderDesignSpecificationInput {
  specification: StoredDesignSpecification;
  sourcePage: Pick<
    ConfluencePageData,
    'id' | 'title' | 'version' | 'webUrl' | 'space'
  >;
  specificationVersion: number;
  publishedAtIso: string;
  extraction?: StoredPrdAnalysis | null;
}

export interface RenderedDesignSpecificationContent {
  title: string;
  bodyRepresentation: 'atlas_doc_format';
  adfDocument: AdfDocument;
  serializedBody: string;
  traceabilityRenderMode: 'table' | 'sections';
}

export function buildPublishedDesignSpecTitle(sourcePageTitle: string): string {
  return buildConfluenceLensTitle(DESIGN_CHILD_TITLE_PREFIX, sourcePageTitle);
}

export function renderDesignSpecificationToAdf(
  input: RenderDesignSpecificationInput,
): RenderedDesignSpecificationContent {
  const {
    specification,
    sourcePage,
    specificationVersion,
    publishedAtIso,
    extraction,
  } = input;
  const doc = specification.editedSpecification;
  const b = new SharedAdfBuilder();
  const title = buildPublishedDesignSpecTitle(sourcePage.title);

  const decisionsByKey = new Map<string, DesignRecommendationDecision>();
  for (const d of specification.recommendationDecisions) {
    decisionsByKey.set(`${d.sectionKey}::${d.itemId}`, d);
  }

  const reqDescriptionMap = new Map<string, string>();
  if (extraction) {
    for (const r of extraction.extraction.requirements) {
      reqDescriptionMap.set(r.id, r.description);
    }
  }

  const content: AdfBlockNode[] = [];

  const titleHeading = b.heading(1, [
    b.text(`Design Specification: ${sourcePage.title}`),
  ]);
  if (titleHeading) content.push(titleHeading);

  // Provenance & Governance Panel
  const sourceLinkNode = isSafeAdfHttpUrl(sourcePage.webUrl)
    ? b.link(sourcePage.title, sourcePage.webUrl)
    : b.text(sourcePage.title);

  const metaPanel = b.panel('info', [
    b.paragraph([
      b.rawInline('Published by ', [{ type: 'strong' }]),
      b.text('PRD Lenses (Design Lens) · '),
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

  // Executive Summary & Design Overview
  const hOverview = b.heading(2, [b.text('Design Overview')]);
  if (hOverview) content.push(hOverview);
  const execP = b.textParagraph(doc.executiveSummary);
  if (execP) content.push(execP);

  const overviewList = b.bulletList([
    b.labeledParagraph('Design Objective', doc.designOverview.designObjective),
    b.labeledParagraph('User Problem', doc.designOverview.userProblem),
    doc.designOverview.primaryUxObjectives.length > 0
      ? b.labeledParagraph(
          'Primary UX Objectives',
          doc.designOverview.primaryUxObjectives.join('; '),
        )
      : null,
    doc.designOverview.keyDesignConsiderations.length > 0
      ? b.labeledParagraph(
          'Key Design Considerations',
          doc.designOverview.keyDesignConsiderations.join('; '),
        )
      : null,
    doc.designOverview.missingPersonaQuestion
      ? b.labeledParagraph(
          'Persona Clarification Needed',
          doc.designOverview.missingPersonaQuestion,
        )
      : null,
  ]);
  if (overviewList) content.push(overviewList);

  if (doc.designOverview.targetPersonas.length > 0) {
    const hPersonas = b.heading(3, [b.text('Target Personas & Roles')]);
    if (hPersonas) content.push(hPersonas);
    const personaList = b.bulletList(
      doc.designOverview.targetPersonas.map((p) => {
        const badge = SHARED_CLASSIFICATION_BADGE[p.evidenceClassification];
        return b.paragraph([
          b.strong(`${p.name} (${p.role})`),
          b.rawInline(' '),
          b.status(badge.label, badge.color),
          p.note ? b.rawInline(` — ${sanitizeAdfText(p.note)}`) : null,
        ]);
      }),
    );
    if (personaList) content.push(personaList);
  }

  // User Journeys
  if (doc.userJourneys.length > 0) {
    const h = b.heading(2, [b.text('User Journeys and Flows')]);
    if (h) content.push(h);
    for (const journey of doc.userJourneys) {
      content.push(
        ...renderSharedLensItemBlocks({
          b,
          item: journey,
          decision: decisionsByKey.get(`userJourneys::${journey.id}`),
          extraBullets: [
            b.labeledParagraph('Persona / Role', journey.personaOrRole),
            b.labeledParagraph('User Goal', journey.userGoal),
            b.labeledParagraph('Entry Point', journey.entryPoint),
            b.labeledParagraph('Expected Outcome', journey.expectedOutcome),
            journey.potentialFrictionPoints.length > 0
              ? b.labeledParagraph(
                  'Potential Friction Points',
                  journey.potentialFrictionPoints.join('; '),
                )
              : null,
          ],
        }),
      );
      if (journey.steps.length > 0) {
        const stepRows: AdfCellContentNode[][][] = journey.steps.map((s) => [
          [b.textParagraph(String(s.stepNumber))!],
          [b.textParagraph(s.actor)!],
          [b.textParagraph(s.action)!],
          [b.textParagraph(s.systemResponse)!],
          [b.textParagraph(s.uiFeedback ?? '—')!],
        ]);
        const stepsTable = b.table(
          ['Step', 'Actor', 'Action', 'System Response', 'UI Feedback'],
          stepRows,
        );
        if (stepsTable) content.push(stepsTable);
      }
    }
  }

  // Screen Requirements
  if (doc.screenRequirements.length > 0) {
    const h = b.heading(2, [b.text('Screen and UI Requirements')]);
    if (h) content.push(h);
    for (const screen of doc.screenRequirements) {
      content.push(
        ...renderSharedLensItemBlocks({
          b,
          item: screen,
          decision: decisionsByKey.get(`screenRequirements::${screen.id}`),
          extraBullets: [
            b.labeledParagraph('Screen Name', screen.screenName),
            b.labeledParagraph('Purpose', screen.purpose),
            screen.primaryUserActions.length > 0
              ? b.labeledParagraph(
                  'Primary User Actions',
                  screen.primaryUserActions.join('; '),
                )
              : null,
            screen.requiredUiElements.length > 0
              ? b.labeledParagraph(
                  'UI Elements',
                  screen.requiredUiElements
                    .map(
                      (el) =>
                        `${el.element} [${el.sourceStatus === 'explicit_in_prd' ? 'Explicit in PRD' : 'Suggested UI'}]`,
                    )
                    .join('; '),
                )
              : null,
            screen.importantInteractions.length > 0
              ? b.labeledParagraph(
                  'Important Interactions',
                  screen.importantInteractions.join('; '),
                )
              : null,
            screen.dependenciesOnOtherScreens.length > 0
              ? b.labeledParagraph(
                  'Screen Dependencies',
                  screen.dependenciesOnOtherScreens.join('; '),
                )
              : null,
          ],
        }),
      );
    }
  }

  // UI States
  if (doc.uiStatesAndInteractions.length > 0) {
    const h = b.heading(2, [b.text('UI States and Interactions')]);
    if (h) content.push(h);
    for (const st of doc.uiStatesAndInteractions) {
      content.push(
        ...renderSharedLensItemBlocks({
          b,
          item: st,
          decision: decisionsByKey.get(`uiStatesAndInteractions::${st.id}`),
          extraBullets: [
            b.labeledParagraph('State Type', humanizeAdfToken(st.stateType)),
            b.labeledParagraph('Screen / Feature', st.screenOrFeature),
            b.labeledParagraph('Trigger Condition', st.triggerCondition),
            b.labeledParagraph('Expected UI Behaviour', st.expectedUiBehaviour),
            b.labeledParagraph('User Feedback', st.userFeedback),
          ],
        }),
      );
    }
  }

  // UX & Accessibility
  if (doc.uxAndAccessibilityConsiderations.length > 0) {
    const h = b.heading(2, [b.text('UX and Accessibility Considerations')]);
    if (h) content.push(h);
    for (const ux of doc.uxAndAccessibilityConsiderations) {
      content.push(
        ...renderSharedLensItemBlocks({
          b,
          item: ux,
          decision: decisionsByKey.get(
            `uxAndAccessibilityConsiderations::${ux.id}`,
          ),
          extraBullets: [
            b.labeledParagraph('Category', humanizeAdfToken(ux.category)),
            b.labeledParagraph('Guidance', ux.guidance),
          ],
        }),
      );
    }
  }

  // Design Dependencies
  if (doc.designDependencies.length > 0) {
    const h = b.heading(2, [b.text('Design Dependencies')]);
    if (h) content.push(h);
    for (const dep of doc.designDependencies) {
      content.push(
        ...renderSharedLensItemBlocks({
          b,
          item: dep,
          decision: decisionsByKey.get(`designDependencies::${dep.id}`),
          extraBullets: [
            b.labeledParagraph(
              'Dependency Category',
              humanizeAdfToken(dep.dependencyCategory),
            ),
            b.labeledParagraph('Target', dep.target),
            b.labeledParagraph('Impact If Delayed', dep.impactIfDelayed),
          ],
        }),
      );
    }
  }

  // Open Design Questions
  if (doc.openDesignQuestions.length > 0) {
    const h = b.heading(2, [b.text('Open Design Questions')]);
    if (h) content.push(h);
    for (const q of doc.openDesignQuestions) {
      content.push(
        ...renderSharedLensItemBlocks({
          b,
          item: q,
          extraBullets: [
            b.labeledParagraph('Question', q.question),
            b.labeledParagraph('Reason It Matters', q.reasonItMatters),
            b.labeledParagraph(
              'Impact If Unresolved',
              q.potentialImpactIfUnresolved,
            ),
            q.suggestedOwner
              ? b.labeledParagraph('Suggested Owner', q.suggestedOwner)
              : null,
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

  // Requirement Traceability
  let traceabilityRenderMode: 'table' | 'sections' = 'sections';
  if (doc.requirementTraceability.length > 0) {
    const h = b.heading(2, [b.text('Requirement Traceability')]);
    if (h) content.push(h);

    const summary = doc.traceabilitySummary;
    const summaryP = b.paragraph([
      b.rawInline('Coverage Summary: ', [{ type: 'strong' }]),
      b.text(
        `${summary.totalRequirements} requirements · ${summary.fullyAddressed} fully addressed · ${summary.partiallyAddressed} partially addressed · ${summary.requiresClarification} requiring clarification · ${summary.notApplicable} not applicable`,
      ),
    ]);
    if (summaryP) content.push(summaryP);

    if (doc.requirementTraceability.length <= MAX_TRACEABILITY_TABLE_ROWS) {
      traceabilityRenderMode = 'table';
      const rows: AdfCellContentNode[][][] = doc.requirementTraceability.map(
        (row) => {
          const coverage = SHARED_COVERAGE_BADGE[row.coverageStatus];
          const statusNodes: Array<AdfInlineNode | null> = [
            b.status(coverage.label, coverage.color),
          ];
          if (row.coverageNotes) {
            statusNodes.push(b.rawInline(` — ${sanitizeAdfText(row.coverageNotes)}`));
          }
          return [
            [
              b.paragraph([
                b.code(row.originalRequirementId),
                b.rawInline(` — ${sanitizeAdfText(row.originalRequirementTitle)}`),
              ])!,
            ],
            [
              row.designItemIds.length > 0
                ? b.paragraph(
                    row.designItemIds.flatMap((id, idx) => [
                      idx > 0 ? b.rawInline(', ') : null,
                      b.code(id),
                    ]),
                  )!
                : b.textParagraph('Unmapped')!,
            ],
            [b.paragraph(statusNodes)!],
            [
              row.relatedEngineeringItemIds.length > 0
                ? b.paragraph(
                    row.relatedEngineeringItemIds.flatMap((id, idx) => [
                      idx > 0 ? b.rawInline(', ') : null,
                      b.code(id),
                    ]),
                  )!
                : b.textParagraph('None')!,
            ],
          ];
        },
      );
      const t = b.table(
        ['Requirement', 'Design Items', 'Coverage', 'Engineering Links'],
        rows,
      );
      if (t) content.push(t);
    } else {
      for (const row of doc.requirementTraceability) {
        const coverage = SHARED_COVERAGE_BADGE[row.coverageStatus];
        const reqDesc = reqDescriptionMap.get(row.originalRequirementId);
        const rh = b.heading(3, [
          b.code(row.originalRequirementId),
          b.rawInline(' '),
          b.text(row.originalRequirementTitle),
          b.rawInline(' '),
          b.status(coverage.label, coverage.color),
        ]);
        if (rh) content.push(rh);
        const list = b.bulletList([
          reqDesc ? b.labeledParagraph('Description', reqDesc) : null,
          b.labeledParagraph(
            'Design Items',
            row.designItemIds.join(', ') || 'Unmapped',
          ),
          row.relatedEngineeringItemIds.length > 0
            ? b.labeledParagraph(
                'Engineering Links',
                row.relatedEngineeringItemIds.join(', '),
              )
            : null,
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
      `Generated Design Confluence ADF failed schema validation: ${validation.issues.slice(0, 3).join('; ')}`,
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
