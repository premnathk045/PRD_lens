import type {
  ConfluencePageData,
  EngineeringAcceptanceCriterionItem,
  EngineeringApiRequirementItem,
  EngineeringArchitectureConsiderationItem,
  EngineeringBusinessLogicItem,
  EngineeringCoverageStatus,
  EngineeringDataRequirementItem,
  EngineeringDependencyItem,
  EngineeringErrorHandlingItem,
  EngineeringEvidenceClassification,
  EngineeringFunctionalRequirementItem,
  EngineeringImplementationConsiderationItem,
  EngineeringIntegrationRequirementItem,
  EngineeringNonFunctionalRequirementItem,
  EngineeringOpenQuestionItem,
  EngineeringPerformanceRequirementItem,
  EngineeringRecommendationDecision,
  EngineeringRiskItem,
  EngineeringSecurityRequirementItem,
  EngineeringSpecItemBase,
  EngineeringSpecSectionKey,
  EngineeringSystemComponentItem,
  EngineeringTechnicalConstraintItem,
  FindingSeverity,
  StoredEngineeringSpecification,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../types/index';

export type AdfStatusColor =
  | 'neutral'
  | 'purple'
  | 'blue'
  | 'red'
  | 'yellow'
  | 'green';

export type AdfPanelType = 'info' | 'note' | 'warning' | 'success' | 'error';

export type AdfTextMark =
  | { type: 'strong' }
  | { type: 'em' }
  | { type: 'code' }
  | { type: 'link'; attrs: { href: string; title?: string } };

export interface AdfTextNode {
  type: 'text';
  text: string;
  marks?: AdfTextMark[];
}

export interface AdfStatusNode {
  type: 'status';
  attrs: {
    text: string;
    color: AdfStatusColor;
    localId: string;
  };
}

export interface AdfHardBreakNode {
  type: 'hardBreak';
}

export type AdfInlineNode = AdfTextNode | AdfStatusNode | AdfHardBreakNode;

export interface AdfParagraphNode {
  type: 'paragraph';
  content: AdfInlineNode[];
}

export interface AdfHeadingNode {
  type: 'heading';
  attrs: { level: 1 | 2 | 3 | 4 | 5 | 6 };
  content: AdfInlineNode[];
}

export interface AdfListItemNode {
  type: 'listItem';
  content: AdfParagraphNode[];
}

export interface AdfBulletListNode {
  type: 'bulletList';
  content: AdfListItemNode[];
}

export interface AdfOrderedListNode {
  type: 'orderedList';
  content: AdfListItemNode[];
}

export interface AdfBlockquoteNode {
  type: 'blockquote';
  content: AdfParagraphNode[];
}

export interface AdfRuleNode {
  type: 'rule';
}

export type AdfPanelChildNode =
  | AdfParagraphNode
  | AdfHeadingNode
  | AdfBulletListNode
  | AdfOrderedListNode;

export interface AdfPanelNode {
  type: 'panel';
  attrs: { panelType: AdfPanelType };
  content: AdfPanelChildNode[];
}

export type AdfCellContentNode =
  | AdfParagraphNode
  | AdfBulletListNode
  | AdfOrderedListNode;

export interface AdfTableHeaderNode {
  type: 'tableHeader';
  content: AdfCellContentNode[];
}

export interface AdfTableCellNode {
  type: 'tableCell';
  content: AdfCellContentNode[];
}

export interface AdfTableRowNode {
  type: 'tableRow';
  content: Array<AdfTableHeaderNode | AdfTableCellNode>;
}

export interface AdfTableNode {
  type: 'table';
  attrs: {
    isNumberColumnEnabled: false;
    layout: 'default';
  };
  content: AdfTableRowNode[];
}

export type AdfBlockNode =
  | AdfHeadingNode
  | AdfParagraphNode
  | AdfBulletListNode
  | AdfOrderedListNode
  | AdfBlockquoteNode
  | AdfRuleNode
  | AdfPanelNode
  | AdfTableNode;

export interface AdfDocument {
  version: 1;
  type: 'doc';
  content: AdfBlockNode[];
}

export interface RenderEngineeringSpecificationInput {
  specification: StoredEngineeringSpecification;
  sourcePage: Pick<
    ConfluencePageData,
    'id' | 'title' | 'version' | 'webUrl' | 'space'
  >;
  specificationVersion: number;
  publishedAtIso: string;
  extraction?: StoredPrdAnalysis | null;
  intelligence?: StoredRequirementsIntelligence | null;
}

export interface RenderedEngineeringSpecificationContent {
  title: string;
  bodyRepresentation: 'atlas_doc_format';
  adfDocument: AdfDocument;
  serializedBody: string;
  traceabilityRenderMode: 'table' | 'sections';
}

const MAX_CONFLUENCE_TITLE_LENGTH = 255;
const MAX_TRACEABILITY_TABLE_ROWS = 25;
const MAX_TRACEABILITY_DESC_LENGTH = 350;
const CHILD_TITLE_PREFIX = '[PRD Lenses] Engineering Specification — ';

const SECTION_LABELS: Record<EngineeringSpecSectionKey, string> = {
  engineeringObjectives: 'Executive Summary & Objectives',
  functionalRequirements: 'Functional Requirements',
  nonFunctionalRequirements: 'Non-Functional Requirements',
  systemComponents: 'System Components',
  architectureConsiderations: 'Architecture Considerations',
  apiRequirements: 'API Requirements',
  dataRequirements: 'Data Requirements',
  businessLogic: 'Business Logic',
  securityRequirements: 'Security Requirements',
  performanceRequirements: 'Performance Requirements',
  errorHandling: 'Error Handling',
  integrationRequirements: 'Integration Requirements',
  technicalConstraints: 'Technical Constraints',
  dependencies: 'Dependencies',
  engineeringAssumptions: 'Engineering Assumptions',
  engineeringRisks: 'Engineering Risks',
  openQuestions: 'Open Questions',
  engineeringAcceptanceCriteria: 'Engineering Acceptance Criteria',
  implementationConsiderations: 'Implementation Considerations',
};

const CLASSIFICATION_BADGE: Record<
  EngineeringEvidenceClassification,
  { label: string; color: AdfStatusColor; readable: string }
> = {
  confirmed_requirement: {
    label: 'CONFIRMED REQUIREMENT',
    color: 'green',
    readable: 'Confirmed Requirement',
  },
  derived_requirement: {
    label: 'DERIVED REQUIREMENT',
    color: 'blue',
    readable: 'Derived Requirement',
  },
  recommended_approach: {
    label: 'RECOMMENDED APPROACH',
    color: 'purple',
    readable: 'Recommended Approach',
  },
  assumption: {
    label: 'ASSUMPTION',
    color: 'yellow',
    readable: 'Assumption',
  },
  unresolved_question: {
    label: 'UNRESOLVED QUESTION',
    color: 'red',
    readable: 'Unresolved Question',
  },
};

const COVERAGE_BADGE: Record<
  EngineeringCoverageStatus,
  { label: string; color: AdfStatusColor }
> = {
  fully_addressed: { label: 'FULLY ADDRESSED', color: 'green' },
  partially_addressed: { label: 'PARTIALLY ADDRESSED', color: 'yellow' },
  requires_clarification: { label: 'REQUIRES CLARIFICATION', color: 'red' },
  not_applicable: { label: 'NOT APPLICABLE', color: 'neutral' },
};

const SEVERITY_COLOR: Record<FindingSeverity, AdfStatusColor> = {
  critical: 'red',
  high: 'red',
  medium: 'yellow',
  low: 'neutral',
};

const ALLOWED_STATUS_COLORS = new Set<AdfStatusColor>([
  'neutral',
  'purple',
  'blue',
  'red',
  'yellow',
  'green',
]);

const ALLOWED_PANEL_TYPES = new Set<AdfPanelType>([
  'info',
  'note',
  'warning',
  'success',
  'error',
]);

function sanitizeText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

function isSafeHttpUrl(candidate: string | undefined): candidate is string {
  if (!candidate) {
    return false;
  }
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function humanizeToken(token: string): string {
  return token
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatIsoDateForDisplay(isoString?: string): string {
  if (!isoString) {
    return 'Not recorded';
  }
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return sanitizeText(isoString);
  }
  return parsed.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
}

export function buildPublishedEngineeringSpecTitle(sourcePageTitle: string): string {
  const cleanSourceTitle = sanitizeText(sourcePageTitle) || 'Untitled PRD';
  const full = `${CHILD_TITLE_PREFIX}${cleanSourceTitle}`;
  if (full.length <= MAX_CONFLUENCE_TITLE_LENGTH) {
    return full;
  }
  const available = MAX_CONFLUENCE_TITLE_LENGTH - CHILD_TITLE_PREFIX.length - 1;
  return `${CHILD_TITLE_PREFIX}${cleanSourceTitle.slice(0, Math.max(1, available)).trimEnd()}…`;
}

class AdfBuilder {
  private statusCounter = 0;

  text(value: string, marks?: AdfTextMark[]): AdfTextNode | null {
    const clean = sanitizeText(value);
    if (!clean) {
      return null;
    }
    if (marks && marks.length > 0) {
      return { type: 'text', text: clean, marks };
    }
    return { type: 'text', text: clean };
  }

  rawInline(value: string, marks?: AdfTextMark[]): AdfTextNode | null {
    // Preserves intentional leading/trailing spaces between inline tokens without producing empty strings.
    const clean = value
      .replace(/\r\n/g, '\n')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    if (clean.length === 0) {
      return null;
    }
    if (marks && marks.length > 0) {
      return { type: 'text', text: clean, marks };
    }
    return { type: 'text', text: clean };
  }

  strong(value: string): AdfTextNode | null {
    return this.text(value, [{ type: 'strong' }]);
  }

  code(value: string): AdfTextNode | null {
    return this.text(value, [{ type: 'code' }]);
  }

  link(label: string, href: string): AdfTextNode | null {
    const cleanLabel = sanitizeText(label);
    if (!cleanLabel || !isSafeHttpUrl(href)) {
      return this.text(cleanLabel);
    }
    return {
      type: 'text',
      text: cleanLabel,
      marks: [{ type: 'link', attrs: { href } }],
    };
  }

  status(text: string, color: AdfStatusColor): AdfStatusNode {
    this.statusCounter += 1;
    const cleanText = sanitizeText(text) || 'STATUS';
    return {
      type: 'status',
      attrs: {
        text: cleanText,
        color,
        localId: `prd-lenses-status-${this.statusCounter}`,
      },
    };
  }

  paragraph(nodes: Array<AdfInlineNode | null | undefined>): AdfParagraphNode | null {
    const filtered = nodes.filter((n): n is AdfInlineNode => Boolean(n));
    if (filtered.length === 0) {
      return null;
    }
    return {
      type: 'paragraph',
      content: filtered,
    };
  }

  textParagraph(value: string): AdfParagraphNode | null {
    return this.paragraph([this.text(value)]);
  }

  labeledParagraph(label: string, value: string): AdfParagraphNode | null {
    const cleanVal = sanitizeText(value);
    if (!cleanVal) {
      return null;
    }
    return this.paragraph([
      this.rawInline(`${sanitizeText(label)}: `, [{ type: 'strong' }]),
      this.text(cleanVal),
    ]);
  }

  heading(
    level: 1 | 2 | 3 | 4 | 5 | 6,
    nodes: Array<AdfInlineNode | null | undefined>,
  ): AdfHeadingNode | null {
    const filtered = nodes.filter((n): n is AdfInlineNode => Boolean(n));
    if (filtered.length === 0) {
      return null;
    }
    return {
      type: 'heading',
      attrs: { level },
      content: filtered,
    };
  }

  bulletList(
    items: Array<AdfParagraphNode | null | undefined>,
  ): AdfBulletListNode | null {
    const listItems: AdfListItemNode[] = items
      .filter((p): p is AdfParagraphNode => Boolean(p))
      .map((p) => ({
        type: 'listItem',
        content: [p],
      }));
    if (listItems.length === 0) {
      return null;
    }
    return {
      type: 'bulletList',
      content: listItems,
    };
  }

  blockquote(paragraphs: Array<AdfParagraphNode | null | undefined>): AdfBlockquoteNode | null {
    const valid = paragraphs.filter((p): p is AdfParagraphNode => Boolean(p));
    if (valid.length === 0) {
      return null;
    }
    return {
      type: 'blockquote',
      content: valid,
    };
  }

  panel(
    panelType: AdfPanelType,
    content: Array<AdfPanelChildNode | null | undefined>,
  ): AdfPanelNode | null {
    const valid = content.filter((n): n is AdfPanelChildNode => Boolean(n));
    if (valid.length === 0) {
      return null;
    }
    return {
      type: 'panel',
      attrs: { panelType },
      content: valid,
    };
  }

  table(
    headers: string[],
    rows: Array<Array<AdfCellContentNode[]>>,
  ): AdfTableNode | null {
    if (headers.length === 0 || rows.length === 0) {
      return null;
    }

    const headerCells: AdfTableHeaderNode[] = headers.map((header) => ({
      type: 'tableHeader',
      content: [
        this.paragraph([this.strong(header)]) ?? {
          type: 'paragraph',
          content: [{ type: 'text', text: '-' }],
        },
      ],
    }));

    const bodyRows: AdfTableRowNode[] = rows.map((row) => ({
      type: 'tableRow',
      content: headers.map((_, colIdx) => {
        const cellNodes = (row[colIdx] ?? []).filter(Boolean);
        return {
          type: 'tableCell',
          content:
            cellNodes.length > 0
              ? cellNodes
              : [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: '—' }],
                  },
                ],
        };
      }),
    }));

    return {
      type: 'table',
      attrs: {
        isNumberColumnEnabled: false,
        layout: 'default',
      },
      content: [{ type: 'tableRow', content: headerCells }, ...bodyRows],
    };
  }
}

export function validateAdfDocument(doc: unknown): {
  valid: boolean;
  issues: string[];
} {
  const issues: string[] = [];

  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) {
    return { valid: false, issues: ['ADF root must be an object.'] };
  }

  const root = doc as Record<string, unknown>;
  if (root.version !== 1 || root.type !== 'doc') {
    issues.push('ADF root must declare version: 1 and type: "doc".');
  }

  if (!Array.isArray(root.content) || root.content.length === 0) {
    issues.push('ADF document content must be a non-empty array.');
    return { valid: false, issues };
  }

  function inspectNode(node: unknown, path: string, depth: number): void {
    if (depth > 10) {
      issues.push(`${path}: excessive nesting depth (${depth}).`);
      return;
    }
    if (typeof node !== 'object' || node === null || Array.isArray(node)) {
      issues.push(`${path}: node must be an object.`);
      return;
    }

    const n = node as Record<string, unknown>;
    if (typeof n.type !== 'string' || !n.type) {
      issues.push(`${path}: missing node type.`);
      return;
    }

    switch (n.type) {
      case 'text': {
        if (typeof n.text !== 'string' || n.text.length === 0) {
          issues.push(`${path}: text node must have a non-empty string.`);
        }
        if (Array.isArray(n.marks)) {
          const markTypes = new Set<string>();
          for (let i = 0; i < n.marks.length; i++) {
            const mark = n.marks[i] as Record<string, unknown>;
            if (!mark || typeof mark.type !== 'string') {
              issues.push(`${path}.marks[${i}]: invalid mark.`);
              continue;
            }
            markTypes.add(mark.type);
            if (mark.type === 'link') {
              const href = (mark.attrs as Record<string, unknown> | undefined)?.href;
              if (typeof href !== 'string' || !isSafeHttpUrl(href)) {
                issues.push(`${path}.marks[${i}]: link mark has invalid href.`);
              }
            }
          }
          if (markTypes.has('code') && markTypes.size > 1) {
            issues.push(`${path}: code mark must not be combined with other marks.`);
          }
        }
        break;
      }
      case 'status': {
        const attrs = n.attrs as Record<string, unknown> | undefined;
        if (
          !attrs ||
          typeof attrs.text !== 'string' ||
          attrs.text.trim().length === 0 ||
          typeof attrs.color !== 'string' ||
          !ALLOWED_STATUS_COLORS.has(attrs.color as AdfStatusColor) ||
          typeof attrs.localId !== 'string' ||
          attrs.localId.trim().length === 0
        ) {
          issues.push(`${path}: invalid status node attributes.`);
        }
        break;
      }
      case 'hardBreak':
      case 'rule':
        break;
      case 'paragraph':
      case 'heading': {
        if (n.type === 'heading') {
          const level = (n.attrs as Record<string, unknown> | undefined)?.level;
          if (typeof level !== 'number' || level < 1 || level > 6) {
            issues.push(`${path}: invalid heading level.`);
          }
        }
        if (!Array.isArray(n.content) || n.content.length === 0) {
          issues.push(`${path}: ${n.type} content must be non-empty.`);
        } else {
          n.content.forEach((child, idx) =>
            inspectNode(child, `${path}.content[${idx}]`, depth + 1),
          );
        }
        break;
      }
      case 'panel': {
        const panelType = (n.attrs as Record<string, unknown> | undefined)
          ?.panelType;
        if (
          typeof panelType !== 'string' ||
          !ALLOWED_PANEL_TYPES.has(panelType as AdfPanelType)
        ) {
          issues.push(`${path}: invalid panelType.`);
        }
        if (!Array.isArray(n.content) || n.content.length === 0) {
          issues.push(`${path}: panel must have non-empty content.`);
        } else {
          n.content.forEach((child, idx) => {
            const childType = (child as Record<string, unknown> | null)?.type;
            if (
              childType !== 'paragraph' &&
              childType !== 'heading' &&
              childType !== 'bulletList' &&
              childType !== 'orderedList'
            ) {
              issues.push(
                `${path}.content[${idx}]: invalid panel child type "${String(childType)}".`,
              );
            }
            inspectNode(child, `${path}.content[${idx}]`, depth + 1);
          });
        }
        break;
      }
      case 'bulletList':
      case 'orderedList':
      case 'listItem':
      case 'blockquote':
      case 'table':
      case 'tableRow':
      case 'tableHeader':
      case 'tableCell': {
        if (!Array.isArray(n.content) || n.content.length === 0) {
          issues.push(`${path}: ${n.type} content must be non-empty.`);
        } else {
          n.content.forEach((child, idx) =>
            inspectNode(child, `${path}.content[${idx}]`, depth + 1),
          );
        }
        break;
      }
      default:
        issues.push(`${path}: unsupported ADF node type "${n.type}".`);
    }
  }

  root.content.forEach((node, idx) => inspectNode(node, `doc.content[${idx}]`, 1));

  return {
    valid: issues.length === 0,
    issues,
  };
}

function buildSectionLookup(
  doc: StoredEngineeringSpecification['editedSpecification'],
): Map<string, string> {
  const map = new Map<string, string>();
  const sectionKeys = Object.keys(SECTION_LABELS) as EngineeringSpecSectionKey[];
  for (const key of sectionKeys) {
    const items = doc[key] as EngineeringSpecItemBase[];
    for (const item of items) {
      map.set(item.id, SECTION_LABELS[key]);
    }
  }
  return map;
}

function buildDecisionLookup(
  decisions: readonly EngineeringRecommendationDecision[],
): Map<string, EngineeringRecommendationDecision> {
  const map = new Map<string, EngineeringRecommendationDecision>();
  for (const d of decisions) {
    map.set(`${d.sectionKey}::${d.itemId}`, d);
  }
  return map;
}

function renderBaseItemBlocks(params: {
  b: AdfBuilder;
  sectionKey: EngineeringSpecSectionKey;
  item: EngineeringSpecItemBase;
  decision?: EngineeringRecommendationDecision;
  extraBullets?: Array<AdfParagraphNode | null>;
}): AdfBlockNode[] {
  const { b, item, decision, extraBullets = [] } = params;
  const badge = CLASSIFICATION_BADGE[item.evidenceClassification];
  const blocks: AdfBlockNode[] = [];

  const headingNode = b.heading(3, [
    b.code(item.id),
    b.rawInline(' '),
    b.text(item.title),
    b.rawInline(' '),
    b.status(badge.label, badge.color),
  ]);
  if (headingNode) {
    blocks.push(headingNode);
  }

  if (item.evidenceClassification === 'recommended_approach') {
    const notice = b.paragraph([
      b.rawInline('Governance Classification: ', [{ type: 'strong' }]),
      b.text(
        'AI-recommended engineering approach (not a confirmed PRD requirement).',
      ),
    ]);
    if (notice) {
      blocks.push(notice);
    }
  } else if (item.evidenceClassification === 'assumption') {
    const notice = b.paragraph([
      b.rawInline('Validation Required: ', [{ type: 'strong' }]),
      b.text(
        'Engineering assumption requiring stakeholder confirmation before implementation.',
      ),
    ]);
    if (notice) {
      blocks.push(notice);
    }
  }

  const descLines = sanitizeText(item.description)
    .split(/\n{2,}/)
    .map((line) => line.trim())
    .filter(Boolean);
  for (const line of descLines) {
    const p = b.textParagraph(line);
    if (p) {
      blocks.push(p);
    }
  }

  const detailBullets: Array<AdfParagraphNode | null> = [
    b.labeledParagraph('Evidence Classification', badge.readable),
    ...extraBullets,
    item.rationale ? b.labeledParagraph('Rationale', item.rationale) : null,
  ];

  if (decision && decision.status !== 'pending') {
    detailBullets.push(
      b.paragraph([
        b.rawInline('Recommendation Decision: ', [{ type: 'strong' }]),
        b.status(
          decision.status === 'accepted' ? 'ACCEPTED' : 'REJECTED',
          decision.status === 'accepted' ? 'green' : 'red',
        ),
        decision.note ? b.rawInline(` — ${sanitizeText(decision.note)}`) : null,
      ]),
    );
  }

  if (item.relatedRequirementIds.length > 0) {
    const reqNodes: Array<AdfTextNode | null> = [
      b.rawInline('Related Requirements: ', [{ type: 'strong' }]),
    ];
    item.relatedRequirementIds.forEach((reqId, idx) => {
      if (idx > 0) {
        reqNodes.push(b.rawInline(', '));
      }
      reqNodes.push(b.code(reqId));
    });
    detailBullets.push(b.paragraph(reqNodes));
  }

  if (item.relatedFindingIds.length > 0) {
    const findNodes: Array<AdfTextNode | null> = [
      b.rawInline('Related Intelligence Findings: ', [{ type: 'strong' }]),
    ];
    item.relatedFindingIds.forEach((findId, idx) => {
      if (idx > 0) {
        findNodes.push(b.rawInline(', '));
      }
      findNodes.push(b.code(findId));
    });
    detailBullets.push(b.paragraph(findNodes));
  }

  if (item.clarificationIds && item.clarificationIds.length > 0) {
    const clrNodes: Array<AdfTextNode | null> = [
      b.rawInline('Related Clarifications: ', [{ type: 'strong' }]),
    ];
    item.clarificationIds.forEach((clrId, idx) => {
      if (idx > 0) {
        clrNodes.push(b.rawInline(', '));
      }
      clrNodes.push(b.code(clrId));
    });
    detailBullets.push(b.paragraph(clrNodes));
  }

  const listNode = b.bulletList(detailBullets);
  if (listNode) {
    blocks.push(listNode);
  }

  if (item.sourceEvidence.length > 0) {
    const evidenceParagraphs = item.sourceEvidence
      .map((ev) => {
        const quote = sanitizeText(ev.quote);
        if (!quote) {
          return null;
        }
        const attributionParts = [
          ev.requirementId ? `Ref: ${sanitizeText(ev.requirementId)}` : null,
          ev.section ? `Section: ${sanitizeText(ev.section)}` : null,
        ].filter(Boolean);
        return b.paragraph([
          b.rawInline('Source Evidence: ', [{ type: 'strong' }]),
          b.text(`"${quote}"`, [{ type: 'em' }]),
          attributionParts.length > 0
            ? b.rawInline(` (${attributionParts.join(' · ')})`)
            : null,
        ]);
      })
      .filter((p): p is AdfParagraphNode => Boolean(p));

    const quoteBlock = b.blockquote(evidenceParagraphs);
    if (quoteBlock) {
      blocks.push(quoteBlock);
    }
  }

  return blocks;
}

export function renderEngineeringSpecificationToAdf(
  input: RenderEngineeringSpecificationInput,
): RenderedEngineeringSpecificationContent {
  const {
    specification,
    sourcePage,
    specificationVersion,
    publishedAtIso,
    extraction,
    intelligence,
  } = input;

  const doc = specification.editedSpecification;
  const b = new AdfBuilder();
  const decisionsByKey = buildDecisionLookup(specification.recommendationDecisions);
  const itemSectionLookup = buildSectionLookup(doc);
  const title = buildPublishedEngineeringSpecTitle(sourcePage.title);

  const reqDescriptionMap = new Map<string, string>();
  if (extraction) {
    for (const req of extraction.extraction.requirements) {
      reqDescriptionMap.set(req.id, req.description);
    }
  }

  const findingTitleMap = new Map<string, string>();
  if (intelligence) {
    for (const finding of intelligence.findings) {
      findingTitleMap.set(
        finding.id,
        `${finding.id} (${finding.severity.toUpperCase()}): ${finding.title}`,
      );
    }
  }

  const content: AdfBlockNode[] = [];

  // --------------------------------------------------------------------------
  // 1. Page Header & Governance Metadata
  // --------------------------------------------------------------------------
  const prdTitleText = sanitizeText(sourcePage.title) || 'Master PRD';
  const hasPrdLink = isSafeHttpUrl(sourcePage.webUrl);

  const headerPanel = b.panel('info', [
    b.paragraph([
      b.rawInline('Generated by '),
      b.strong('PRD Lenses'),
      b.rawInline(' — Engineering Specification published from '),
      hasPrdLink
        ? b.link(prdTitleText, sourcePage.webUrl!)
        : b.strong(prdTitleText),
      b.rawInline(' '),
      b.status('APPROVED', 'green'),
    ]),
    b.paragraph([
      b.rawInline('Source PRD ID: ', [{ type: 'strong' }]),
      b.code(sourcePage.id),
      b.rawInline(' · '),
      b.rawInline('Specification ID: ', [{ type: 'strong' }]),
      b.code(specification.specificationId),
    ]),
  ]);
  if (headerPanel) {
    content.push(headerPanel);
  }

  const headerTable = b.table(
    ['Document Property', 'Value'],
    [
      [
        [b.textParagraph('Original PRD')!],
        [
          b.paragraph([
            hasPrdLink
              ? b.link(prdTitleText, sourcePage.webUrl!)
              : b.text(prdTitleText),
            b.rawInline(` (Page ID: ${sourcePage.id})`),
          ])!,
        ],
      ],
      [
        [b.textParagraph('Specification Type')!],
        [b.textParagraph('Engineering Specification')!],
      ],
      [
        [b.textParagraph('Generated By')!],
        [b.textParagraph('PRD Lenses')!],
      ],
      [
        [b.textParagraph('Publication Date')!],
        [b.textParagraph(formatIsoDateForDisplay(publishedAtIso))!],
      ],
      [
        [b.textParagraph('Published Specification Version')!],
        [
          b.paragraph([
            b.text(`v${specificationVersion} (`),
            b.code(specification.specificationId),
            b.rawInline(')'),
          ])!,
        ],
      ],
      [
        [b.textParagraph('Source PRD Version')!],
        [b.textParagraph(`v${sourcePage.version.number}`)!],
      ],
      [
        [b.textParagraph('Approval Status')!],
        [
          b.paragraph([
            b.status('APPROVED', 'green'),
            specification.review.approvedAt
              ? b.rawInline(
                  ` (${formatIsoDateForDisplay(specification.review.approvedAt)})`,
                )
              : null,
            specification.review.reviewNotes
              ? b.rawInline(
                  ` — Note: ${sanitizeText(specification.review.reviewNotes)}`,
                )
              : null,
          ])!,
        ],
      ],
    ],
  );
  if (headerTable) {
    content.push(headerTable);
  }

  const classificationGuidePanel = b.panel('note', [
    b.paragraph([
      b.strong('Evidence & Classification Legend'),
    ]),
    b.bulletList([
      b.paragraph([
        b.status('CONFIRMED REQUIREMENT', 'green'),
        b.rawInline(
          ' — Directly grounded in the source PRD or explicitly approved clarification.',
        ),
      ]),
      b.paragraph([
        b.status('DERIVED REQUIREMENT', 'blue'),
        b.rawInline(
          ' — Engineering implication derived from confirmed PRD requirements.',
        ),
      ]),
      b.paragraph([
        b.status('RECOMMENDED APPROACH', 'purple'),
        b.rawInline(
          ' — AI-recommended engineering design option (not a confirmed business or technical mandate unless explicitly adopted).',
        ),
      ]),
      b.paragraph([
        b.status('ASSUMPTION', 'yellow'),
        b.rawInline(
          ' — Technical assumption requiring validation with stakeholders.',
        ),
      ]),
      b.paragraph([
        b.status('UNRESOLVED QUESTION', 'red'),
        b.rawInline(
          ' — Open gap or ambiguity requiring clarification before or during delivery.',
        ),
      ]),
    ]),
  ]);
  if (classificationGuidePanel) {
    content.push(classificationGuidePanel);
  }

  content.push({ type: 'rule' });

  // --------------------------------------------------------------------------
  // 2. Executive Summary & Engineering Objectives
  // --------------------------------------------------------------------------
  const execHeading = b.heading(2, [b.text('Executive Summary')]);
  if (execHeading) {
    content.push(execHeading);
  }

  const execParagraph = b.textParagraph(doc.executiveSummary);
  if (execParagraph) {
    content.push(execParagraph);
  }

  const overviewFeature = sanitizeText(doc.engineeringOverview.featureOverview);
  if (
    overviewFeature &&
    overviewFeature !== sanitizeText(doc.executiveSummary)
  ) {
    const p = b.labeledParagraph('Feature Overview', overviewFeature);
    if (p) {
      content.push(p);
    }
  }

  if (doc.engineeringOverview.productBehaviourToImplement.length > 0) {
    const subH = b.heading(3, [b.text('Product Behaviour to Implement')]);
    const list = b.bulletList(
      doc.engineeringOverview.productBehaviourToImplement.map((item) =>
        b.textParagraph(item),
      ),
    );
    if (subH && list) {
      content.push(subH, list);
    }
  }

  if (doc.engineeringOverview.majorEngineeringConsiderations.length > 0) {
    const subH = b.heading(3, [b.text('Major Engineering Considerations')]);
    const list = b.bulletList(
      doc.engineeringOverview.majorEngineeringConsiderations.map((item) =>
        b.textParagraph(item),
      ),
    );
    if (subH && list) {
      content.push(subH, list);
    }
  }

  if (doc.engineeringOverview.knownTechnicalUnknowns.length > 0) {
    const subH = b.heading(3, [b.text('Known Technical Unknowns')]);
    const list = b.bulletList(
      doc.engineeringOverview.knownTechnicalUnknowns.map((item) =>
        b.textParagraph(item),
      ),
    );
    if (subH && list) {
      content.push(subH, list);
    }
  }

  if (doc.engineeringObjectives.length > 0) {
    const objSubH = b.heading(3, [b.text('Engineering Objectives')]);
    if (objSubH) {
      content.push(objSubH);
    }
    for (const item of doc.engineeringObjectives) {
      content.push(
        ...renderBaseItemBlocks({
          b,
          sectionKey: 'engineeringObjectives',
          item,
          decision: decisionsByKey.get(`engineeringObjectives::${item.id}`),
        }),
      );
    }
  }

  // --------------------------------------------------------------------------
  // 3. Functional Requirements
  // --------------------------------------------------------------------------
  if (doc.functionalRequirements.length > 0) {
    const h = b.heading(2, [b.text('Functional Requirements')]);
    if (h) {
      content.push(h);
    }
    for (const fr of doc.functionalRequirements as EngineeringFunctionalRequirementItem[]) {
      content.push(
        ...renderBaseItemBlocks({
          b,
          sectionKey: 'functionalRequirements',
          item: fr,
          decision: decisionsByKey.get(`functionalRequirements::${fr.id}`),
          extraBullets: [
            fr.originalRequirementId
              ? b.paragraph([
                  b.rawInline('Originating Requirement: ', [{ type: 'strong' }]),
                  b.code(fr.originalRequirementId),
                ])
              : null,
            b.labeledParagraph('Expected System Behaviour', fr.expectedBehaviour),
            fr.implementationNotes
              ? b.labeledParagraph('Implementation Notes', fr.implementationNotes)
              : null,
          ],
        }),
      );
    }
  }

  // --------------------------------------------------------------------------
  // 4. Non-Functional Requirements
  // --------------------------------------------------------------------------
  if (doc.nonFunctionalRequirements.length > 0) {
    const h = b.heading(2, [b.text('Non-Functional Requirements')]);
    if (h) {
      content.push(h);
    }
    for (const nfr of doc.nonFunctionalRequirements as EngineeringNonFunctionalRequirementItem[]) {
      content.push(
        ...renderBaseItemBlocks({
          b,
          sectionKey: 'nonFunctionalRequirements',
          item: nfr,
          decision: decisionsByKey.get(`nonFunctionalRequirements::${nfr.id}`),
          extraBullets: [
            b.labeledParagraph('Category', humanizeToken(nfr.category)),
            nfr.targetMetric
              ? b.labeledParagraph('Confirmed Target', nfr.targetMetric)
              : null,
            nfr.missingTargetQuestion
              ? b.labeledParagraph(
                  'Missing Target Clarification',
                  nfr.missingTargetQuestion,
                )
              : null,
          ],
        }),
      );
    }
  }

  // --------------------------------------------------------------------------
  // 5. System Components & Architecture Considerations (+ Technical Constraints)
  // --------------------------------------------------------------------------
  if (
    doc.systemComponents.length > 0 ||
    doc.architectureConsiderations.length > 0 ||
    doc.technicalConstraints.length > 0
  ) {
    const h = b.heading(2, [
      b.text('System Components and Architecture Considerations'),
    ]);
    if (h) {
      content.push(h);
    }

    if (doc.systemComponents.length > 0) {
      const sub = b.heading(3, [b.text('System Components')]);
      if (sub) {
        content.push(sub);
      }
      for (const comp of doc.systemComponents as EngineeringSystemComponentItem[]) {
        content.push(
          ...renderBaseItemBlocks({
            b,
            sectionKey: 'systemComponents',
            item: comp,
            decision: decisionsByKey.get(`systemComponents::${comp.id}`),
            extraBullets: [
              b.labeledParagraph(
                'Component Status',
                comp.componentStatus === 'proposed'
                  ? 'Proposed Component (AI Recommendation — Not Yet Confirmed)'
                  : 'Existing / Confirmed Component',
              ),
              b.labeledParagraph('Responsibility', comp.responsibility),
            ],
          }),
        );
      }
    }

    if (doc.architectureConsiderations.length > 0) {
      const sub = b.heading(3, [b.text('Architecture Considerations')]);
      if (sub) {
        content.push(sub);
      }
      for (const arch of doc.architectureConsiderations as EngineeringArchitectureConsiderationItem[]) {
        content.push(
          ...renderBaseItemBlocks({
            b,
            sectionKey: 'architectureConsiderations',
            item: arch,
            decision: decisionsByKey.get(`architectureConsiderations::${arch.id}`),
            extraBullets: [
              b.labeledParagraph('Architecture Area', humanizeToken(arch.area)),
              arch.confirmedConstraint
                ? b.labeledParagraph(
                    'Confirmed Technical Constraint (PRD-Backed)',
                    arch.confirmedConstraint,
                  )
                : null,
              arch.recommendedApproach
                ? b.labeledParagraph(
                    'AI-Recommended Approach (Advisory)',
                    arch.recommendedApproach,
                  )
                : null,
            ],
          }),
        );
      }
    }

    if (doc.technicalConstraints.length > 0) {
      const sub = b.heading(3, [b.text('Technical Constraints')]);
      if (sub) {
        content.push(sub);
      }
      for (const tc of doc.technicalConstraints as EngineeringTechnicalConstraintItem[]) {
        content.push(
          ...renderBaseItemBlocks({
            b,
            sectionKey: 'technicalConstraints',
            item: tc,
            decision: decisionsByKey.get(`technicalConstraints::${tc.id}`),
            extraBullets: [
              b.labeledParagraph(
                'Constraint Category',
                humanizeToken(tc.constraintCategory),
              ),
            ],
          }),
        );
      }
    }
  }

  // --------------------------------------------------------------------------
  // 6. API and Data Requirements (+ Integrations)
  // --------------------------------------------------------------------------
  if (
    doc.apiRequirements.length > 0 ||
    doc.dataRequirements.length > 0 ||
    doc.integrationRequirements.length > 0
  ) {
    const h = b.heading(2, [b.text('API and Data Requirements')]);
    if (h) {
      content.push(h);
    }

    if (doc.apiRequirements.length > 0) {
      const sub = b.heading(3, [b.text('API Requirements')]);
      if (sub) {
        content.push(sub);
      }
      for (const api of doc.apiRequirements as EngineeringApiRequirementItem[]) {
        content.push(
          ...renderBaseItemBlocks({
            b,
            sectionKey: 'apiRequirements',
            item: api,
            decision: decisionsByKey.get(`apiRequirements::${api.id}`),
            extraBullets: [
              b.labeledParagraph(
                'Contract Status',
                api.contractStatus === 'confirmed_in_prd'
                  ? 'Confirmed in PRD'
                  : 'Requires API Design (Recommendation)',
              ),
              b.labeledParagraph('Operation', api.operation),
              b.labeledParagraph('Resource / Entity', api.resourceOrEntity),
              b.labeledParagraph('Purpose', api.purpose),
              api.inputConsiderations
                ? b.labeledParagraph(
                    'Input Considerations',
                    api.inputConsiderations,
                  )
                : null,
              api.outputConsiderations
                ? b.labeledParagraph(
                    'Output Considerations',
                    api.outputConsiderations,
                  )
                : null,
              api.authRequirements
                ? b.labeledParagraph('Auth & Authorisation', api.authRequirements)
                : null,
              api.errorScenarios.length > 0
                ? b.labeledParagraph(
                    'Error Scenarios',
                    api.errorScenarios.join('; '),
                  )
                : null,
            ],
          }),
        );
      }
    }

    if (doc.dataRequirements.length > 0) {
      const sub = b.heading(3, [b.text('Data Requirements')]);
      if (sub) {
        content.push(sub);
      }
      for (const data of doc.dataRequirements as EngineeringDataRequirementItem[]) {
        content.push(
          ...renderBaseItemBlocks({
            b,
            sectionKey: 'dataRequirements',
            item: data,
            decision: decisionsByKey.get(`dataRequirements::${data.id}`),
            extraBullets: [
              b.labeledParagraph('Entity Name', data.entityName),
              b.labeledParagraph(
                'Modelling Status',
                data.modellingStatus === 'source_supported'
                  ? 'Source-Supported Data Requirement'
                  : 'Proposed Data Modelling (Advisory)',
              ),
              data.dataOwnership
                ? b.labeledParagraph('Data Ownership', data.dataOwnership)
                : null,
              data.importantAttributes.length > 0
                ? b.labeledParagraph(
                    'Important Attributes',
                    data.importantAttributes.join(', '),
                  )
                : null,
              data.relationships.length > 0
                ? b.labeledParagraph(
                    'Relationships',
                    data.relationships.join('; '),
                  )
                : null,
              data.validationRequirements.length > 0
                ? b.labeledParagraph(
                    'Validation Requirements',
                    data.validationRequirements.join('; '),
                  )
                : null,
              data.lifecycleConsiderations
                ? b.labeledParagraph(
                    'Lifecycle Considerations',
                    data.lifecycleConsiderations,
                  )
                : null,
              data.retentionAndDeletion
                ? b.labeledParagraph(
                    'Retention & Deletion',
                    data.retentionAndDeletion,
                  )
                : null,
              data.sensitiveDataConsiderations
                ? b.labeledParagraph(
                    'Sensitive Data Considerations',
                    data.sensitiveDataConsiderations,
                  )
                : null,
            ],
          }),
        );
      }
    }

    if (doc.integrationRequirements.length > 0) {
      const sub = b.heading(3, [b.text('Integration Requirements')]);
      if (sub) {
        content.push(sub);
      }
      for (const intg of doc.integrationRequirements as EngineeringIntegrationRequirementItem[]) {
        content.push(
          ...renderBaseItemBlocks({
            b,
            sectionKey: 'integrationRequirements',
            item: intg,
            decision: decisionsByKey.get(`integrationRequirements::${intg.id}`),
            extraBullets: [
              b.labeledParagraph('External System', intg.systemName),
              b.labeledParagraph(
                'Communication Direction',
                humanizeToken(intg.communicationDirection),
              ),
              b.labeledParagraph('Purpose', intg.purpose),
              intg.informationExchanged
                ? b.labeledParagraph(
                    'Information Exchanged',
                    intg.informationExchanged,
                  )
                : null,
              intg.knownConstraints.length > 0
                ? b.labeledParagraph(
                    'Known Constraints',
                    intg.knownConstraints.join('; '),
                  )
                : null,
              intg.unresolvedQuestions.length > 0
                ? b.labeledParagraph(
                    'Unresolved Integration Questions',
                    intg.unresolvedQuestions.join('; '),
                  )
                : null,
            ],
          }),
        );
      }
    }
  }

  // --------------------------------------------------------------------------
  // 7. Business Logic
  // --------------------------------------------------------------------------
  if (doc.businessLogic.length > 0) {
    const h = b.heading(2, [b.text('Business Logic')]);
    if (h) {
      content.push(h);
    }
    for (const bl of doc.businessLogic as EngineeringBusinessLogicItem[]) {
      content.push(
        ...renderBaseItemBlocks({
          b,
          sectionKey: 'businessLogic',
          item: bl,
          decision: decisionsByKey.get(`businessLogic::${bl.id}`),
          extraBullets: [
            bl.triggerOrCondition
              ? b.labeledParagraph('Trigger / Condition', bl.triggerOrCondition)
              : null,
            b.labeledParagraph('Expected Outcome', bl.expectedOutcome),
          ],
        }),
      );
    }
  }

  // --------------------------------------------------------------------------
  // 8. Security and Performance
  // --------------------------------------------------------------------------
  if (
    doc.securityRequirements.length > 0 ||
    doc.performanceRequirements.length > 0
  ) {
    const h = b.heading(2, [b.text('Security and Performance')]);
    if (h) {
      content.push(h);
    }

    if (doc.securityRequirements.length > 0) {
      const sub = b.heading(3, [b.text('Security Requirements')]);
      if (sub) {
        content.push(sub);
      }
      for (const sec of doc.securityRequirements as EngineeringSecurityRequirementItem[]) {
        content.push(
          ...renderBaseItemBlocks({
            b,
            sectionKey: 'securityRequirements',
            item: sec,
            decision: decisionsByKey.get(`securityRequirements::${sec.id}`),
            extraBullets: [
              b.labeledParagraph('Security Domain', humanizeToken(sec.domain)),
              sec.unresolvedDecision
                ? b.labeledParagraph(
                    'Unresolved Security Decision',
                    sec.unresolvedDecision,
                  )
                : null,
            ],
          }),
        );
      }
    }

    if (doc.performanceRequirements.length > 0) {
      const sub = b.heading(3, [b.text('Performance Requirements')]);
      if (sub) {
        content.push(sub);
      }
      for (const perf of doc.performanceRequirements as EngineeringPerformanceRequirementItem[]) {
        content.push(
          ...renderBaseItemBlocks({
            b,
            sectionKey: 'performanceRequirements',
            item: perf,
            decision: decisionsByKey.get(`performanceRequirements::${perf.id}`),
            extraBullets: [
              b.labeledParagraph('Metric Type', humanizeToken(perf.metricType)),
              perf.confirmedTarget
                ? b.labeledParagraph('Confirmed Target', perf.confirmedTarget)
                : null,
              perf.missingTargetNote
                ? b.labeledParagraph('Missing Target Note', perf.missingTargetNote)
                : null,
            ],
          }),
        );
      }
    }
  }

  // --------------------------------------------------------------------------
  // 9. Error Handling
  // --------------------------------------------------------------------------
  if (doc.errorHandling.length > 0) {
    const h = b.heading(2, [b.text('Error Handling')]);
    if (h) {
      content.push(h);
    }
    for (const err of doc.errorHandling as EngineeringErrorHandlingItem[]) {
      content.push(
        ...renderBaseItemBlocks({
          b,
          sectionKey: 'errorHandling',
          item: err,
          decision: decisionsByKey.get(`errorHandling::${err.id}`),
          extraBullets: [
            b.labeledParagraph('Scenario Type', humanizeToken(err.scenarioType)),
            b.labeledParagraph('Expected Behaviour', err.expectedBehaviour),
            err.recoveryStrategy
              ? b.labeledParagraph('Recovery / Retry Strategy', err.recoveryStrategy)
              : null,
          ],
        }),
      );
    }
  }

  // --------------------------------------------------------------------------
  // 10. Dependencies
  // --------------------------------------------------------------------------
  if (doc.dependencies.length > 0) {
    const h = b.heading(2, [b.text('Dependencies')]);
    if (h) {
      content.push(h);
    }
    for (const dep of doc.dependencies as EngineeringDependencyItem[]) {
      content.push(
        ...renderBaseItemBlocks({
          b,
          sectionKey: 'dependencies',
          item: dep,
          decision: decisionsByKey.get(`dependencies::${dep.id}`),
          extraBullets: [
            b.labeledParagraph(
              'Dependency Type',
              humanizeToken(dep.dependencyType),
            ),
            b.labeledParagraph('Dependency Target', dep.target),
          ],
        }),
      );
    }
  }

  // --------------------------------------------------------------------------
  // 11. Engineering Assumptions
  // --------------------------------------------------------------------------
  if (doc.engineeringAssumptions.length > 0) {
    const h = b.heading(2, [b.text('Engineering Assumptions')]);
    if (h) {
      content.push(h);
    }
    const assumptionPanel = b.panel('warning', [
      b.paragraph([
        b.text(
          'The assumptions below were identified during analysis and have not been confirmed as binding product requirements. Validate them with Product and stakeholders before implementation.',
        ),
      ]),
    ]);
    if (assumptionPanel) {
      content.push(assumptionPanel);
    }
    for (const asm of doc.engineeringAssumptions) {
      content.push(
        ...renderBaseItemBlocks({
          b,
          sectionKey: 'engineeringAssumptions',
          item: asm,
          decision: decisionsByKey.get(`engineeringAssumptions::${asm.id}`),
        }),
      );
    }
  }

  // --------------------------------------------------------------------------
  // 12. Engineering Risks
  // --------------------------------------------------------------------------
  if (doc.engineeringRisks.length > 0) {
    const h = b.heading(2, [b.text('Engineering Risks')]);
    if (h) {
      content.push(h);
    }
    for (const risk of doc.engineeringRisks as EngineeringRiskItem[]) {
      content.push(
        ...renderBaseItemBlocks({
          b,
          sectionKey: 'engineeringRisks',
          item: risk,
          decision: decisionsByKey.get(`engineeringRisks::${risk.id}`),
          extraBullets: [
            b.paragraph([
              b.rawInline('Risk Severity: ', [{ type: 'strong' }]),
              b.status(
                risk.severity.toUpperCase(),
                SEVERITY_COLOR[risk.severity],
              ),
            ]),
            b.labeledParagraph('Technical Consequence', risk.technicalConsequence),
            b.labeledParagraph('Suggested Mitigation', risk.suggestedMitigation),
          ],
        }),
      );
    }
  }

  // --------------------------------------------------------------------------
  // 13. Open Questions (+ Engineering Clarifications)
  // --------------------------------------------------------------------------
  if (
    doc.openQuestions.length > 0 ||
    specification.clarifications.length > 0
  ) {
    const h = b.heading(2, [b.text('Open Questions')]);
    if (h) {
      content.push(h);
    }

    for (const q of doc.openQuestions as EngineeringOpenQuestionItem[]) {
      content.push(
        ...renderBaseItemBlocks({
          b,
          sectionKey: 'openQuestions',
          item: q,
          decision: decisionsByKey.get(`openQuestions::${q.id}`),
          extraBullets: [
            b.labeledParagraph('Question', q.question),
            b.labeledParagraph('Why It Matters', q.whyItMatters),
            b.paragraph([
              b.rawInline('Priority & Delivery Impact: ', [{ type: 'strong' }]),
              b.status(q.priority.toUpperCase(), SEVERITY_COLOR[q.priority]),
              b.rawInline(
                q.blocksImplementation
                  ? ' — Blocks implementation until clarified'
                  : ' — Non-blocking (clarify during delivery)',
              ),
            ]),
          ],
        }),
      );
    }

    if (specification.clarifications.length > 0) {
      const clrHeading = b.heading(3, [
        b.text('Recorded Engineering Clarifications'),
      ]);
      if (clrHeading) {
        content.push(clrHeading);
      }
      for (const clr of specification.clarifications) {
        const clrColor: AdfStatusColor =
          clr.approvalStatus === 'approved'
            ? 'green'
            : clr.approvalStatus === 'rejected'
              ? 'red'
              : 'yellow';
        const clrLabel =
          clr.approvalStatus === 'approved'
            ? 'APPROVED CLARIFICATION'
            : clr.approvalStatus === 'rejected'
              ? 'REJECTED'
              : 'PENDING APPROVAL';
        const sub = b.heading(4, [
          b.code(clr.id),
          b.rawInline(' '),
          b.text(clr.title),
          b.rawInline(' '),
          b.status(clrLabel, clrColor),
        ]);
        const list = b.bulletList([
          b.labeledParagraph('Question', clr.question),
          b.labeledParagraph('Agreed Clarification', clr.answer),
          clr.relatedRequirementIds.length > 0
            ? b.labeledParagraph(
                'Related Requirements',
                clr.relatedRequirementIds.join(', '),
              )
            : null,
          clr.relatedFindingIds.length > 0
            ? b.labeledParagraph(
                'Related Findings',
                clr.relatedFindingIds.join(', '),
              )
            : null,
        ]);
        if (sub && list) {
          content.push(sub, list);
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 14. Engineering Acceptance Criteria
  // --------------------------------------------------------------------------
  if (doc.engineeringAcceptanceCriteria.length > 0) {
    const h = b.heading(2, [b.text('Engineering Acceptance Criteria')]);
    if (h) {
      content.push(h);
    }
    for (const ac of doc.engineeringAcceptanceCriteria as EngineeringAcceptanceCriterionItem[]) {
      content.push(
        ...renderBaseItemBlocks({
          b,
          sectionKey: 'engineeringAcceptanceCriteria',
          item: ac,
          decision: decisionsByKey.get(`engineeringAcceptanceCriteria::${ac.id}`),
          extraBullets: [
            b.labeledParagraph(
              'Criterion Approval Status',
              ac.approvalStatus === 'grounded_in_source'
                ? 'Grounded in PRD / Approved Clarification'
                : 'AI-Proposed Candidate (Requires Approval)',
            ),
            ac.gapIdentified
              ? b.labeledParagraph('Gap Identified', ac.gapIdentified)
              : null,
          ],
        }),
      );
    }
  }

  // --------------------------------------------------------------------------
  // 15. Implementation Considerations
  // --------------------------------------------------------------------------
  if (doc.implementationConsiderations.length > 0) {
    const h = b.heading(2, [b.text('Implementation Considerations')]);
    if (h) {
      content.push(h);
    }
    for (const imp of doc.implementationConsiderations as EngineeringImplementationConsiderationItem[]) {
      content.push(
        ...renderBaseItemBlocks({
          b,
          sectionKey: 'implementationConsiderations',
          item: imp,
          decision: decisionsByKey.get(`implementationConsiderations::${imp.id}`),
          extraBullets: [
            b.labeledParagraph(
              'Consideration Type',
              humanizeToken(imp.considerationType),
            ),
          ],
        }),
      );
    }
  }

  // --------------------------------------------------------------------------
  // 16. Requirement Traceability
  // --------------------------------------------------------------------------
  let traceabilityRenderMode: 'table' | 'sections' = 'sections';
  if (doc.requirementTraceability.length > 0) {
    const h = b.heading(2, [b.text('Requirement Traceability')]);
    if (h) {
      content.push(h);
    }

    const summary = doc.traceabilitySummary;
    const summaryParagraph = b.paragraph([
      b.rawInline('Coverage Summary: ', [{ type: 'strong' }]),
      b.text(
        `${summary.totalRequirements} requirements · ${summary.fullyAddressed} fully addressed · ${summary.partiallyAddressed} partially addressed · ${summary.requiresClarification} requiring clarification · ${summary.notApplicable} not applicable · ${summary.unmappedRequirements} unmapped`,
      ),
    ]);
    if (summaryParagraph) {
      content.push(summaryParagraph);
    }

    const maxDescLen = doc.requirementTraceability.reduce((max, row) => {
      const desc = reqDescriptionMap.get(row.originalRequirementId) ?? '';
      return Math.max(max, desc.length);
    }, 0);

    const useTable =
      doc.requirementTraceability.length <= MAX_TRACEABILITY_TABLE_ROWS &&
      maxDescLen <= MAX_TRACEABILITY_DESC_LENGTH;

    if (useTable) {
      traceabilityRenderMode = 'table';
      const tableRows: AdfCellContentNode[][][] =
        doc.requirementTraceability.map((row) => {
          const reqDesc = reqDescriptionMap.get(row.originalRequirementId);
          const coverage = COVERAGE_BADGE[row.coverageStatus];

          const reqCell: AdfCellContentNode[] = [
            b.paragraph([
              b.code(row.originalRequirementId),
              b.rawInline(` — ${sanitizeText(row.originalRequirementTitle)}`),
            ])!,
          ];

          const descCell: AdfCellContentNode[] = [
            b.textParagraph(
              reqDesc ?? row.originalRequirementTitle,
            )!,
          ];

          const specItemParts: AdfCellContentNode[] =
            row.engineeringItemIds.length > 0
              ? [
                  b.paragraph(
                    row.engineeringItemIds.flatMap((itemId, idx) => {
                      const secLabel = itemSectionLookup.get(itemId);
                      return [
                        idx > 0 ? b.rawInline('; ') : null,
                        b.code(itemId),
                        secLabel ? b.rawInline(` (${secLabel})`) : null,
                      ].filter(Boolean);
                    }),
                  )!,
                ]
              : [b.textParagraph('Unmapped')!];

          const statusNodes: Array<AdfInlineNode | null> = [
            b.status(coverage.label, coverage.color),
          ];
          for (const cls of row.evidenceClassifications) {
            const clsBadge = CLASSIFICATION_BADGE[cls];
            statusNodes.push(b.rawInline(' '));
            statusNodes.push(b.status(clsBadge.label, clsBadge.color));
          }
          if (row.coverageNotes) {
            statusNodes.push(b.rawInline(` — ${sanitizeText(row.coverageNotes)}`));
          }
          const statusCell: AdfCellContentNode[] = [b.paragraph(statusNodes)!];

          const findingsCell: AdfCellContentNode[] =
            row.relatedFindingIds.length > 0
              ? [
                  b.paragraph(
                    row.relatedFindingIds.flatMap((findId, idx) => [
                      idx > 0 ? b.rawInline(', ') : null,
                      b.code(findId),
                    ]),
                  )!,
                ]
              : [b.textParagraph('None')!];

          return [reqCell, descCell, specItemParts, statusCell, findingsCell];
        });

      const traceTable = b.table(
        [
          'Requirement',
          'Description',
          'Specification Section & Item(s)',
          'Traceability Status',
          'Related Findings',
        ],
        tableRows,
      );
      if (traceTable) {
        content.push(traceTable);
      }
    } else {
      traceabilityRenderMode = 'sections';
      for (const row of doc.requirementTraceability) {
        const coverage = COVERAGE_BADGE[row.coverageStatus];
        const reqDesc = reqDescriptionMap.get(row.originalRequirementId);
        const rowHeading = b.heading(3, [
          b.code(row.originalRequirementId),
          b.rawInline(' '),
          b.text(row.originalRequirementTitle),
          b.rawInline(' '),
          b.status(coverage.label, coverage.color),
        ]);
        if (rowHeading) {
          content.push(rowHeading);
        }

        const rowBullets: Array<AdfParagraphNode | null> = [
          reqDesc ? b.labeledParagraph('Requirement Description', reqDesc) : null,
          b.labeledParagraph(
            'Originating Category',
            humanizeToken(row.originalRequirementCategory),
          ),
          row.engineeringItemIds.length > 0
            ? b.paragraph([
                b.rawInline('Specification Section & Items: ', [
                  { type: 'strong' },
                ]),
                ...row.engineeringItemIds.flatMap((itemId, idx) => {
                  const secLabel = itemSectionLookup.get(itemId);
                  return [
                    idx > 0 ? b.rawInline(', ') : null,
                    b.code(itemId),
                    secLabel ? b.rawInline(` (${secLabel})`) : null,
                  ];
                }),
              ])
            : b.labeledParagraph('Specification Section & Items', 'Unmapped'),
          row.evidenceClassifications.length > 0
            ? b.paragraph([
                b.rawInline('Evidence Classifications: ', [{ type: 'strong' }]),
                ...row.evidenceClassifications.flatMap((cls, idx) => {
                  const clsBadge = CLASSIFICATION_BADGE[cls];
                  return [
                    idx > 0 ? b.rawInline(' ') : null,
                    b.status(clsBadge.label, clsBadge.color),
                  ];
                }),
              ])
            : null,
          row.relatedFindingIds.length > 0
            ? b.paragraph([
                b.rawInline('Related Intelligence Findings: ', [
                  { type: 'strong' },
                ]),
                ...row.relatedFindingIds.flatMap((findId, idx) => [
                  idx > 0 ? b.rawInline(', ') : null,
                  b.text(findingTitleMap.get(findId) ?? findId),
                ]),
              ])
            : null,
          row.coverageNotes
            ? b.labeledParagraph('Coverage Notes', row.coverageNotes)
            : null,
        ];

        const rowList = b.bulletList(rowBullets);
        if (rowList) {
          content.push(rowList);
        }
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
      `Generated Confluence ADF failed schema validation: ${validation.issues.slice(0, 3).join('; ')}`,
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

export interface EngineeringSpecificationConfluenceRenderer {
  render(
    input: RenderEngineeringSpecificationInput,
  ): RenderedEngineeringSpecificationContent;
}

export function createEngineeringSpecificationConfluenceRenderer(): EngineeringSpecificationConfluenceRenderer {
  return {
    render(input) {
      return renderEngineeringSpecificationToAdf(input);
    },
  };
}

export const engineeringSpecificationConfluenceRenderer =
  createEngineeringSpecificationConfluenceRenderer();
