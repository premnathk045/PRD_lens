import type {
  EngineeringCoverageStatus,
  EngineeringEvidenceClassification,
  EngineeringSpecItemBase,
  FindingSeverity,
  RecommendationDecisionStatus,
} from '../types/index';
import {
  validateAdfDocument,
  type AdfBlockNode,
  type AdfCellContentNode,
  type AdfDocument,
  type AdfHeadingNode,
  type AdfInlineNode,
  type AdfListItemNode,
  type AdfPanelChildNode,
  type AdfPanelNode,
  type AdfPanelType,
  type AdfParagraphNode,
  type AdfRuleNode,
  type AdfStatusColor,
  type AdfStatusNode,
  type AdfTableHeaderNode,
  type AdfTableNode,
  type AdfTableRowNode,
  type AdfTextMark,
  type AdfTextNode,
  type AdfBulletListNode,
  type AdfBlockquoteNode,
} from './EngineeringSpecificationConfluenceRenderer';

export {
  validateAdfDocument,
  type AdfBlockNode,
  type AdfCellContentNode,
  type AdfDocument,
  type AdfInlineNode,
  type AdfPanelNode,
  type AdfParagraphNode,
  type AdfStatusColor,
  type AdfStatusNode,
};

export const MAX_CONFLUENCE_TITLE_LENGTH = 255;

export const SHARED_CLASSIFICATION_BADGE: Record<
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

export const SHARED_COVERAGE_BADGE: Record<
  EngineeringCoverageStatus,
  { label: string; color: AdfStatusColor }
> = {
  fully_addressed: { label: 'FULLY ADDRESSED', color: 'green' },
  partially_addressed: { label: 'PARTIALLY ADDRESSED', color: 'yellow' },
  requires_clarification: { label: 'REQUIRES CLARIFICATION', color: 'red' },
  not_applicable: { label: 'NOT APPLICABLE', color: 'neutral' },
};

export const SHARED_SEVERITY_COLOR: Record<FindingSeverity, AdfStatusColor> = {
  critical: 'red',
  high: 'red',
  medium: 'yellow',
  low: 'neutral',
};

export function sanitizeAdfText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

export function isSafeAdfHttpUrl(
  candidate: string | undefined,
): candidate is string {
  if (!candidate) return false;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function humanizeAdfToken(token: string): string {
  return token
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function formatIsoDateForAdf(isoString?: string): string {
  if (!isoString) return 'Not recorded';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return sanitizeAdfText(isoString);
  }
  return parsed.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
}

export function buildConfluenceLensTitle(
  prefix: string,
  sourcePageTitle: string,
): string {
  const cleanSource = sanitizeAdfText(sourcePageTitle) || 'Untitled PRD';
  const full = `${prefix}${cleanSource}`;
  if (full.length <= MAX_CONFLUENCE_TITLE_LENGTH) {
    return full;
  }
  const available = MAX_CONFLUENCE_TITLE_LENGTH - prefix.length - 1;
  return `${prefix}${cleanSource.slice(0, Math.max(1, available)).trimEnd()}…`;
}

export class SharedAdfBuilder {
  private statusCounter = 0;

  text(value: string, marks?: AdfTextMark[]): AdfTextNode | null {
    const clean = sanitizeAdfText(value);
    if (!clean) return null;
    return marks && marks.length > 0
      ? { type: 'text', text: clean, marks }
      : { type: 'text', text: clean };
  }

  rawInline(value: string, marks?: AdfTextMark[]): AdfTextNode | null {
    const clean = value
      .replace(/\r\n/g, '\n')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    if (clean.length === 0) return null;
    return marks && marks.length > 0
      ? { type: 'text', text: clean, marks }
      : { type: 'text', text: clean };
  }

  strong(value: string): AdfTextNode | null {
    return this.text(value, [{ type: 'strong' }]);
  }

  code(value: string): AdfTextNode | null {
    return this.text(value, [{ type: 'code' }]);
  }

  link(label: string, href: string): AdfTextNode | null {
    const cleanLabel = sanitizeAdfText(label);
    if (!cleanLabel || !isSafeAdfHttpUrl(href)) {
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
    return {
      type: 'status',
      attrs: {
        text: sanitizeAdfText(text) || 'STATUS',
        color,
        localId: `prd-lenses-status-${this.statusCounter}`,
      },
    };
  }

  paragraph(
    nodes: Array<AdfInlineNode | null | undefined>,
  ): AdfParagraphNode | null {
    const filtered = nodes.filter((n): n is AdfInlineNode => Boolean(n));
    return filtered.length > 0 ? { type: 'paragraph', content: filtered } : null;
  }

  textParagraph(value: string): AdfParagraphNode | null {
    return this.paragraph([this.text(value)]);
  }

  labeledParagraph(label: string, value: string): AdfParagraphNode | null {
    const cleanVal = sanitizeAdfText(value);
    if (!cleanVal) return null;
    return this.paragraph([
      this.rawInline(`${sanitizeAdfText(label)}: `, [{ type: 'strong' }]),
      this.text(cleanVal),
    ]);
  }

  heading(
    level: 1 | 2 | 3 | 4 | 5 | 6,
    nodes: Array<AdfInlineNode | null | undefined>,
  ): AdfHeadingNode | null {
    const filtered = nodes.filter((n): n is AdfInlineNode => Boolean(n));
    return filtered.length > 0
      ? { type: 'heading', attrs: { level }, content: filtered }
      : null;
  }

  bulletList(
    items: Array<AdfParagraphNode | null | undefined>,
  ): AdfBulletListNode | null {
    const listItems: AdfListItemNode[] = items
      .filter((p): p is AdfParagraphNode => Boolean(p))
      .map((p) => ({ type: 'listItem', content: [p] }));
    return listItems.length > 0
      ? { type: 'bulletList', content: listItems }
      : null;
  }

  blockquote(
    paragraphs: Array<AdfParagraphNode | null | undefined>,
  ): AdfBlockquoteNode | null {
    const valid = paragraphs.filter((p): p is AdfParagraphNode => Boolean(p));
    return valid.length > 0 ? { type: 'blockquote', content: valid } : null;
  }

  panel(
    panelType: AdfPanelType,
    content: Array<AdfPanelChildNode | null | undefined>,
  ): AdfPanelNode | null {
    const valid = content.filter((n): n is AdfPanelChildNode => Boolean(n));
    return valid.length > 0
      ? { type: 'panel', attrs: { panelType }, content: valid }
      : null;
  }

  rule(): AdfRuleNode {
    return { type: 'rule' };
  }

  table(
    headers: string[],
    rows: Array<Array<AdfCellContentNode[]>>,
  ): AdfTableNode | null {
    if (headers.length === 0 || rows.length === 0) return null;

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
              : [{ type: 'paragraph', content: [{ type: 'text', text: '—' }] }],
        };
      }),
    }));

    return {
      type: 'table',
      attrs: { isNumberColumnEnabled: false, layout: 'default' },
      content: [{ type: 'tableRow', content: headerCells }, ...bodyRows],
    };
  }
}

export function renderSharedLensItemBlocks(params: {
  b: SharedAdfBuilder;
  item: EngineeringSpecItemBase & { relatedEngineeringItemIds?: string[] };
  decision?: { status: RecommendationDecisionStatus; note?: string };
  extraBullets?: Array<AdfParagraphNode | null>;
}): AdfBlockNode[] {
  const { b, item, decision, extraBullets = [] } = params;
  const badge = SHARED_CLASSIFICATION_BADGE[item.evidenceClassification];
  const blocks: AdfBlockNode[] = [];

  const h = b.heading(3, [
    b.code(item.id),
    b.rawInline(' '),
    b.text(item.title),
    b.rawInline(' '),
    b.status(badge.label, badge.color),
  ]);
  if (h) blocks.push(h);

  const descLines = sanitizeAdfText(item.description)
    .split(/\n{2,}/)
    .map((line) => line.trim())
    .filter(Boolean);
  for (const line of descLines) {
    const p = b.textParagraph(line);
    if (p) blocks.push(p);
  }

  const bullets: Array<AdfParagraphNode | null> = [
    b.labeledParagraph('Evidence Classification', badge.readable),
    ...extraBullets,
    item.rationale ? b.labeledParagraph('Rationale', item.rationale) : null,
    decision
      ? b.paragraph([
          b.rawInline('Recommendation Decision: ', [{ type: 'strong' }]),
          b.status(
            decision.status.toUpperCase(),
            decision.status === 'accepted'
              ? 'green'
              : decision.status === 'rejected'
                ? 'red'
                : 'neutral',
          ),
          decision.note ? b.rawInline(` — ${sanitizeAdfText(decision.note)}`) : null,
        ])
      : null,
    item.relatedRequirementIds.length > 0
      ? b.paragraph([
          b.rawInline('Related Requirements: ', [{ type: 'strong' }]),
          ...item.relatedRequirementIds.flatMap((id, idx) => [
            idx > 0 ? b.rawInline(', ') : null,
            b.code(id),
          ]),
        ])
      : null,
    item.relatedFindingIds.length > 0
      ? b.paragraph([
          b.rawInline('Related Intelligence Findings: ', [{ type: 'strong' }]),
          ...item.relatedFindingIds.flatMap((id, idx) => [
            idx > 0 ? b.rawInline(', ') : null,
            b.code(id),
          ]),
        ])
      : null,
    item.relatedEngineeringItemIds && item.relatedEngineeringItemIds.length > 0
      ? b.paragraph([
          b.rawInline('Related Engineering Items: ', [{ type: 'strong' }]),
          ...item.relatedEngineeringItemIds.flatMap((id, idx) => [
            idx > 0 ? b.rawInline(', ') : null,
            b.code(id),
          ]),
        ])
      : null,
  ];

  const list = b.bulletList(bullets);
  if (list) blocks.push(list);

  for (const ev of item.sourceEvidence) {
    const quote = b.blockquote([
      b.paragraph([
        b.text(`"${ev.quote}"`),
        ev.section ? b.rawInline(` — ${sanitizeAdfText(ev.section)}`) : null,
      ]),
    ]);
    if (quote) blocks.push(quote);
  }

  return blocks;
}
