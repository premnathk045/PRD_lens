import type {
  ConfluenceBodyFormat,
  ConfluenceContentBlock,
  ConfluencePageBody,
  ConfluenceTaskItem,
} from '../types/index';

interface TextNode {
  kind: 'text';
  text: string;
}

interface ElementNode {
  kind: 'element';
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
}

type XmlNode = TextNode | ElementNode;

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const CONTAINER_TAGS = new Set([
  'html',
  'body',
  'div',
  'section',
  'article',
  'main',
  'header',
  'footer',
  'aside',
  'ac:layout',
  'ac:layout-section',
  'ac:layout-cell',
  'ac:rich-text-body',
]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bull: '•',
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(
    /&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g,
    (match, entity: string) => {
      if (entity.startsWith('#x') || entity.startsWith('#X')) {
        const codePoint = Number.parseInt(entity.slice(2), 16);
        if (
          Number.isFinite(codePoint) &&
          codePoint >= 0 &&
          codePoint <= 0x10ffff
        ) {
          return String.fromCodePoint(codePoint);
        }
        return match;
      }
      if (entity.startsWith('#')) {
        const codePoint = Number.parseInt(entity.slice(1), 10);
        if (
          Number.isFinite(codePoint) &&
          codePoint >= 0 &&
          codePoint <= 0x10ffff
        ) {
          return String.fromCodePoint(codePoint);
        }
        return match;
      }
      return NAMED_ENTITIES[entity] ?? match;
    },
  );
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex =
    /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(rawAttrs)) !== null) {
    const key = match[1].toLowerCase();
    const rawVal = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = decodeHtmlEntities(rawVal);
  }
  return attrs;
}

function parseXmlTree(markup: string): XmlNode[] {
  const root: ElementNode = {
    kind: 'element',
    tag: 'root',
    attrs: {},
    children: [],
  };
  const stack: ElementNode[] = [root];
  const tokenRegex =
    /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\/([a-zA-Z0-9_:-]+)\s*>|<([a-zA-Z0-9_:-]+)((?:\s+[^<>]*?)?)\s*(\/?)>/g;

  let cursor = 0;
  let match: RegExpExecArray | null;

  const currentParent = () => stack[stack.length - 1];

  while ((match = tokenRegex.exec(markup)) !== null) {
    if (match.index > cursor) {
      const textSegment = decodeHtmlEntities(markup.slice(cursor, match.index));
      if (textSegment.length > 0) {
        currentParent().children.push({ kind: 'text', text: textSegment });
      }
    }
    cursor = match.index + match[0].length;

    if (match[1] !== undefined) {
      // CDATA section
      currentParent().children.push({ kind: 'text', text: match[1] });
      continue;
    }

    if (match[2] !== undefined) {
      // Closing tag
      const closeTag = match[2].toLowerCase();
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tag === closeTag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    if (match[3] !== undefined) {
      // Opening or self-closing tag
      const tag = match[3].toLowerCase();
      const rawAttrs = match[4] ?? '';
      const selfClosing = match[5] === '/' || VOID_TAGS.has(tag);

      const element: ElementNode = {
        kind: 'element',
        tag,
        attrs: parseAttributes(rawAttrs),
        children: [],
      };
      currentParent().children.push(element);

      if (!selfClosing) {
        stack.push(element);
      }
    }
  }

  if (cursor < markup.length) {
    const trailing = decodeHtmlEntities(markup.slice(cursor));
    if (trailing.length > 0) {
      currentParent().children.push({ kind: 'text', text: trailing });
    }
  }

  return root.children;
}

function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractInlineText(nodes: XmlNode[], preserveNewlines = false): string {
  const parts: string[] = [];

  for (const node of nodes) {
    if (node.kind === 'text') {
      parts.push(node.text);
      continue;
    }

    const { tag, attrs, children } = node;
    if (tag === 'br') {
      parts.push(preserveNewlines ? '\n' : ' ');
      continue;
    }
    if (tag === 'time' && attrs.datetime) {
      parts.push(attrs.datetime);
      continue;
    }
    if (tag === 'ri:page' && attrs['ri:content-title']) {
      parts.push(attrs['ri:content-title']);
      continue;
    }
    if (tag === 'ri:user') {
      parts.push('@user');
      continue;
    }
    if (tag === 'ac:structured-macro') {
      const macroName = attrs['ac:name'] ?? 'macro';
      if (macroName === 'status') {
        const title = getMacroParameter(node, 'title');
        if (title) {
          parts.push(`[${title}]`);
        }
      }
      continue;
    }
    if (tag === 'ac:parameter') {
      continue;
    }

    const childText = extractInlineText(children, preserveNewlines);
    if (tag === 'p' && parts.length > 0 && childText.trim().length > 0) {
      parts.push(preserveNewlines ? '\n' : ' ');
    }
    parts.push(childText);
  }

  const joined = parts.join('');
  return preserveNewlines ? joined.replace(/\r\n/g, '\n') : normalizeWhitespace(joined);
}

function findDirectChild(
  element: ElementNode,
  tagName: string,
): ElementNode | undefined {
  return element.children.find(
    (child): child is ElementNode =>
      child.kind === 'element' && child.tag === tagName,
  );
}

function findAllDescendants(
  nodes: XmlNode[],
  tagName: string,
): ElementNode[] {
  const matches: ElementNode[] = [];
  for (const node of nodes) {
    if (node.kind !== 'element') {
      continue;
    }
    if (node.tag === tagName) {
      matches.push(node);
    }
    matches.push(...findAllDescendants(node.children, tagName));
  }
  return matches;
}

function getMacroParameter(
  macroElement: ElementNode,
  paramName: string,
): string | undefined {
  for (const child of macroElement.children) {
    if (
      child.kind === 'element' &&
      child.tag === 'ac:parameter' &&
      child.attrs['ac:name'] === paramName
    ) {
      const value = extractInlineText(child.children);
      if (value.length > 0) {
        return value;
      }
    }
  }
  return undefined;
}

function parseMacroElement(macroElement: ElementNode): ConfluenceContentBlock | null {
  const name = macroElement.attrs['ac:name'] || 'macro';
  const title = getMacroParameter(macroElement, 'title');

  if (name === 'code') {
    const language = getMacroParameter(macroElement, 'language');
    const plainBody = findDirectChild(macroElement, 'ac:plain-text-body');
    const richBody = findDirectChild(macroElement, 'ac:rich-text-body');
    const codeText = plainBody
      ? extractInlineText(plainBody.children, true).trim()
      : richBody
        ? extractInlineText(richBody.children, true).trim()
        : '';

    return {
      type: 'code',
      ...(language ? { language } : {}),
      text: codeText,
    };
  }

  if (name === 'status') {
    const colour = getMacroParameter(macroElement, 'colour');
    return {
      type: 'macro',
      name,
      ...(title ? { title } : {}),
      ...(colour ? { text: `Colour: ${colour}` } : {}),
    };
  }

  const richBody = findDirectChild(macroElement, 'ac:rich-text-body');
  const plainBody = findDirectChild(macroElement, 'ac:plain-text-body');
  const bodyText = richBody
    ? extractInlineText(richBody.children)
    : plainBody
      ? extractInlineText(plainBody.children, true).trim()
      : '';

  return {
    type: 'macro',
    name,
    ...(title ? { title } : {}),
    ...(bodyText ? { text: bodyText } : {}),
  };
}

function parseListElement(listElement: ElementNode): ConfluenceContentBlock | null {
  const ordered = listElement.tag === 'ol';
  const items: string[] = [];

  for (const child of listElement.children) {
    if (child.kind === 'element' && child.tag === 'li') {
      const itemText = extractInlineText(child.children);
      if (itemText.length > 0) {
        items.push(itemText);
      }
    }
  }

  if (items.length === 0) {
    return null;
  }

  return {
    type: 'list',
    ordered,
    items,
  };
}

function parseTaskListElement(taskListElement: ElementNode): ConfluenceContentBlock | null {
  const items: ConfluenceTaskItem[] = [];

  for (const child of taskListElement.children) {
    if (child.kind !== 'element' || child.tag !== 'ac:task') {
      continue;
    }
    const statusEl = findDirectChild(child, 'ac:task-status');
    const bodyEl = findDirectChild(child, 'ac:task-body');
    const statusText = statusEl ? extractInlineText(statusEl.children).toLowerCase() : '';
    const bodyText = bodyEl ? extractInlineText(bodyEl.children) : '';

    if (bodyText.length > 0) {
      items.push({
        done: statusText === 'complete',
        text: bodyText,
      });
    }
  }

  if (items.length === 0) {
    return null;
  }

  return {
    type: 'taskList',
    items,
  };
}

function parseTableElement(tableElement: ElementNode): ConfluenceContentBlock | null {
  const rowElements = findAllDescendants(tableElement.children, 'tr');
  if (rowElements.length === 0) {
    return null;
  }

  let headers: string[] = [];
  const rows: string[][] = [];

  for (let i = 0; i < rowElements.length; i++) {
    const tr = rowElements[i];
    const cells = tr.children.filter(
      (child): child is ElementNode =>
        child.kind === 'element' && (child.tag === 'th' || child.tag === 'td'),
    );
    if (cells.length === 0) {
      continue;
    }

    const cellTexts = cells.map((cell) => extractInlineText(cell.children));
    const allHeaderCells = cells.every((cell) => cell.tag === 'th');

    if (i === 0 && allHeaderCells) {
      headers = cellTexts;
    } else {
      rows.push(cellTexts);
    }
  }

  if (headers.length === 0 && rows.length === 0) {
    return null;
  }

  return {
    type: 'table',
    headers,
    rows,
  };
}

function collectBlocksFromXmlNodes(
  nodes: XmlNode[],
  blocks: ConfluenceContentBlock[],
): void {
  for (const node of nodes) {
    if (node.kind === 'text') {
      const text = normalizeWhitespace(node.text);
      if (text.length > 0) {
        blocks.push({ type: 'paragraph', text });
      }
      continue;
    }

    const { tag, children } = node;

    if (CONTAINER_TAGS.has(tag)) {
      collectBlocksFromXmlNodes(children, blocks);
      continue;
    }

    if (/^h[1-6]$/.test(tag)) {
      const level = Number.parseInt(tag.slice(1), 10) as 1 | 2 | 3 | 4 | 5 | 6;
      const text = extractInlineText(children);
      if (text.length > 0) {
        blocks.push({ type: 'heading', level, text });
      }
      continue;
    }

    if (tag === 'p') {
      // Extract nested block macros if a paragraph wraps them, plus text.
      const nestedMacros = findAllDescendants(children, 'ac:structured-macro').filter(
        (m) => m.attrs['ac:name'] !== 'status',
      );
      const text = extractInlineText(children);
      if (text.length > 0) {
        blocks.push({ type: 'paragraph', text });
      }
      for (const macro of nestedMacros) {
        const parsedMacro = parseMacroElement(macro);
        if (parsedMacro) {
          blocks.push(parsedMacro);
        }
      }
      continue;
    }

    if (tag === 'ul' || tag === 'ol') {
      const listBlock = parseListElement(node);
      if (listBlock) {
        blocks.push(listBlock);
      }
      continue;
    }

    if (tag === 'ac:task-list') {
      const taskListBlock = parseTaskListElement(node);
      if (taskListBlock) {
        blocks.push(taskListBlock);
      }
      continue;
    }

    if (tag === 'blockquote') {
      const text = extractInlineText(children);
      if (text.length > 0) {
        blocks.push({ type: 'blockquote', text });
      }
      continue;
    }

    if (tag === 'pre') {
      const text = extractInlineText(children, true).trim();
      if (text.length > 0) {
        blocks.push({ type: 'code', text });
      }
      continue;
    }

    if (tag === 'table') {
      const tableBlock = parseTableElement(node);
      if (tableBlock) {
        blocks.push(tableBlock);
      }
      continue;
    }

    if (tag === 'hr') {
      blocks.push({ type: 'divider' });
      continue;
    }

    if (tag === 'ac:structured-macro') {
      const macroBlock = parseMacroElement(node);
      if (macroBlock) {
        blocks.push(macroBlock);
      }
      continue;
    }

    // Fallback for any other element containing text
    const fallbackText = extractInlineText(children);
    if (fallbackText.length > 0) {
      blocks.push({ type: 'paragraph', text: fallbackText });
    }
  }
}

interface AdfNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
}

function extractAdfInlineText(nodes?: AdfNode[]): string {
  if (!Array.isArray(nodes)) {
    return '';
  }

  const parts: string[] = [];
  for (const node of nodes) {
    if (!node || typeof node !== 'object') {
      continue;
    }
    switch (node.type) {
      case 'text':
        if (typeof node.text === 'string') {
          parts.push(node.text);
        }
        break;
      case 'hardBreak':
        parts.push(' ');
        break;
      case 'mention':
        parts.push(
          typeof node.attrs?.text === 'string' ? node.attrs.text : '@user',
        );
        break;
      case 'emoji':
        parts.push(
          typeof node.attrs?.text === 'string'
            ? node.attrs.text
            : typeof node.attrs?.shortName === 'string'
              ? node.attrs.shortName
              : '',
        );
        break;
      case 'status':
        if (typeof node.attrs?.text === 'string') {
          parts.push(`[${node.attrs.text}]`);
        }
        break;
      case 'date':
        if (typeof node.attrs?.timestamp === 'string') {
          parts.push(node.attrs.timestamp);
        }
        break;
      case 'inlineCard':
        if (typeof node.attrs?.url === 'string') {
          parts.push(node.attrs.url);
        }
        break;
      default:
        if (Array.isArray(node.content)) {
          parts.push(extractAdfInlineText(node.content));
        }
        break;
    }
  }

  return normalizeWhitespace(parts.join(''));
}

function collectBlocksFromAdfNodes(
  nodes: AdfNode[],
  blocks: ConfluenceContentBlock[],
): void {
  for (const node of nodes) {
    if (!node || typeof node !== 'object') {
      continue;
    }

    switch (node.type) {
      case 'heading': {
        const rawLevel =
          typeof node.attrs?.level === 'number' ? node.attrs.level : 2;
        const level = Math.min(6, Math.max(1, rawLevel)) as
          | 1
          | 2
          | 3
          | 4
          | 5
          | 6;
        const text = extractAdfInlineText(node.content);
        if (text.length > 0) {
          blocks.push({ type: 'heading', level, text });
        }
        break;
      }
      case 'paragraph': {
        const text = extractAdfInlineText(node.content);
        if (text.length > 0) {
          blocks.push({ type: 'paragraph', text });
        }
        break;
      }
      case 'bulletList':
      case 'orderedList': {
        const ordered = node.type === 'orderedList';
        const items: string[] = [];
        for (const item of node.content ?? []) {
          const itemText = extractAdfInlineText(item.content);
          if (itemText.length > 0) {
            items.push(itemText);
          }
        }
        if (items.length > 0) {
          blocks.push({ type: 'list', ordered, items });
        }
        break;
      }
      case 'taskList': {
        const items: ConfluenceTaskItem[] = [];
        for (const item of node.content ?? []) {
          const text = extractAdfInlineText(item.content);
          if (text.length > 0) {
            items.push({
              done: item.attrs?.state === 'DONE',
              text,
            });
          }
        }
        if (items.length > 0) {
          blocks.push({ type: 'taskList', items });
        }
        break;
      }
      case 'blockquote': {
        const text = (node.content ?? [])
          .map((child) => extractAdfInlineText(child.content))
          .filter(Boolean)
          .join('\n');
        if (text.length > 0) {
          blocks.push({ type: 'blockquote', text });
        }
        break;
      }
      case 'codeBlock': {
        const language =
          typeof node.attrs?.language === 'string'
            ? node.attrs.language
            : undefined;
        const text = (node.content ?? [])
          .map((child) => (typeof child.text === 'string' ? child.text : ''))
          .join('');
        blocks.push({
          type: 'code',
          ...(language ? { language } : {}),
          text,
        });
        break;
      }
      case 'table': {
        let headers: string[] = [];
        const rows: string[][] = [];
        const rowNodes = (node.content ?? []).filter(
          (child) => child.type === 'tableRow',
        );
        for (let i = 0; i < rowNodes.length; i++) {
          const cells = rowNodes[i].content ?? [];
          const cellTexts = cells.map((cell) =>
            (cell.content ?? [])
              .map((inner) => extractAdfInlineText(inner.content))
              .filter(Boolean)
              .join(' '),
          );
          const allHeaders =
            cells.length > 0 &&
            cells.every((cell) => cell.type === 'tableHeader');
          if (i === 0 && allHeaders) {
            headers = cellTexts;
          } else {
            rows.push(cellTexts);
          }
        }
        if (headers.length > 0 || rows.length > 0) {
          blocks.push({ type: 'table', headers, rows });
        }
        break;
      }
      case 'panel': {
        const panelType =
          typeof node.attrs?.panelType === 'string'
            ? node.attrs.panelType
            : 'panel';
        const text = (node.content ?? [])
          .map((child) => extractAdfInlineText(child.content))
          .filter(Boolean)
          .join(' ');
        blocks.push({
          type: 'macro',
          name: panelType,
          ...(text ? { text } : {}),
        });
        break;
      }
      case 'rule':
        blocks.push({ type: 'divider' });
        break;
      default:
        if (Array.isArray(node.content)) {
          collectBlocksFromAdfNodes(node.content, blocks);
        }
        break;
    }
  }
}

export function blocksToPlainText(blocks: ConfluenceContentBlock[]): string {
  const lines: string[] = [];

  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
      case 'paragraph':
      case 'blockquote':
        lines.push(block.text);
        break;
      case 'list':
        block.items.forEach((item, index) => {
          lines.push(block.ordered ? `${index + 1}. ${item}` : `• ${item}`);
        });
        break;
      case 'taskList':
        block.items.forEach((item) => {
          lines.push(`${item.done ? '[x]' : '[ ]'} ${item.text}`);
        });
        break;
      case 'code':
        if (block.text) {
          lines.push(block.text);
        }
        break;
      case 'table':
        if (block.headers.length > 0) {
          lines.push(block.headers.join(' | '));
        }
        for (const row of block.rows) {
          lines.push(row.join(' | '));
        }
        break;
      case 'macro': {
        const label = block.title
          ? `[${block.name}: ${block.title}]`
          : `[${block.name}]`;
        lines.push(block.text ? `${label} ${block.text}` : label);
        break;
      }
      case 'divider':
        lines.push('---');
        break;
    }
  }

  return lines.join('\n').trim();
}

export function parseConfluenceBody(
  representation: ConfluenceBodyFormat,
  rawValue: string,
): ConfluencePageBody {
  const trimmed = rawValue.trim();

  if (trimmed.length === 0) {
    return {
      representation,
      rawValue,
      isEmpty: true,
      blocks: [],
      plainText: '',
    };
  }

  const blocks: ConfluenceContentBlock[] = [];

  if (representation === 'atlas_doc_format') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('Malformed Atlassian Document Format JSON body.');
    }

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray((parsed as AdfNode).content)
    ) {
      throw new Error('Unexpected Atlassian Document Format structure.');
    }

    collectBlocksFromAdfNodes((parsed as AdfNode).content ?? [], blocks);
  } else if (representation === 'storage' || representation === 'view') {
    const nodes = parseXmlTree(rawValue);
    collectBlocksFromXmlNodes(nodes, blocks);
  } else {
    blocks.push({ type: 'paragraph', text: trimmed });
  }

  const plainText = blocksToPlainText(blocks);
  const isEmpty = blocks.length === 0 && plainText.length === 0;

  return {
    representation,
    rawValue,
    isEmpty,
    blocks,
    plainText,
  };
}
