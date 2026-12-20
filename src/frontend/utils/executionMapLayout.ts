import type {
  ExecutionGraphGroupId,
  ExecutionGraphStageId,
  PrdExecutionGraph,
} from '../../shared/types';
import type {
  VisibleExecutionEdge,
  VisibleExecutionGraph,
  VisibleGroupNode,
  VisibleItemNode,
} from './executionMapViewModel';

export const STAGE_ORDER: readonly ExecutionGraphStageId[] = [
  'source-prd',
  'requirements',
  'intelligence',
  'specifications',
  'publications',
  'jira',
] as const;

export interface StageColumnConfig {
  stage: ExecutionGraphStageId;
  index: number;
  label: string;
  subtitle: string;
  x: number;
  width: number;
}

export const STAGE_COLUMNS: readonly StageColumnConfig[] = [
  {
    stage: 'source-prd',
    index: 0,
    label: '1. Source PRD',
    subtitle: 'Confluence page',
    x: 0,
    width: 276,
  },
  {
    stage: 'requirements',
    index: 1,
    label: '2. Requirements',
    subtitle: 'Extracted records',
    x: 356,
    width: 280,
  },
  {
    stage: 'intelligence',
    index: 2,
    label: '3. Intelligence',
    subtitle: 'Findings & clarifications',
    x: 716,
    width: 280,
  },
  {
    stage: 'specifications',
    index: 3,
    label: '4. Team specifications',
    subtitle: 'Engineering · Design · QA',
    x: 1076,
    width: 284,
  },
  {
    stage: 'publications',
    index: 4,
    label: '5. Publications',
    subtitle: 'Confluence child pages',
    x: 1440,
    width: 280,
  },
  {
    stage: 'jira',
    index: 5,
    label: '6. Jira execution',
    subtitle: 'Work items & hierarchy',
    x: 1800,
    width: 344,
  },
] as const;

export const LAYOUT_SIZES = {
  headerY: 0,
  headerHeight: 54,
  contentStartY: 80,
  prd: { width: 276, height: 148 },
  groupCollapsed: { width: 276, height: 134 },
  groupExpandedHeader: { width: 276, height: 58 },
  item: { width: 276, height: 102 },
  jiraItem: { width: 276, height: 102 },
  itemGapY: 16,
  groupGapY: 32,
  jiraIndentStepX: 28,
  jiraMaxIndentSteps: 2,
} as const;

const GROUP_ORDER_IN_STAGE: Record<ExecutionGraphStageId, ExecutionGraphGroupId[]> = {
  'source-prd': [],
  requirements: ['requirements'],
  intelligence: ['intelligence'],
  specifications: ['spec-engineering', 'spec-design', 'spec-qa'],
  publications: ['publications'],
  jira: ['jira'],
};

export interface NodePosition {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExecutionMapLayoutResult {
  positions: Record<string, NodePosition>;
  stageHeaderPositions: Array<{
    stage: ExecutionGraphStageId;
    label: string;
    subtitle: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
  groupBackdrops: Array<{
    groupId: ExecutionGraphGroupId;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
  bounds: {
    width: number;
    height: number;
  };
}

function getColumnForStage(stage: ExecutionGraphStageId): StageColumnConfig {
  return STAGE_COLUMNS.find((c) => c.stage === stage) ?? STAGE_COLUMNS[0]!;
}

function orderItemsDeterministically(
  items: VisibleItemNode[],
  edges: VisibleExecutionEdge[],
  knownY: Map<string, number>,
): VisibleItemNode[] {
  if (items.length <= 1) {
    return items;
  }

  const itemIds = new Set(items.map((i) => i.id));
  const neighborYs = new Map<string, number[]>();
  for (const id of itemIds) {
    neighborYs.set(id, []);
  }

  for (const edge of edges) {
    if (itemIds.has(edge.target) && knownY.has(edge.source)) {
      neighborYs.get(edge.target)!.push(knownY.get(edge.source)!);
    }
    if (itemIds.has(edge.source) && knownY.has(edge.target)) {
      neighborYs.get(edge.source)!.push(knownY.get(edge.target)!);
    }
  }

  return [...items].sort((a, b) => {
    const ysA = neighborYs.get(a.id) ?? [];
    const ysB = neighborYs.get(b.id) ?? [];
    const baryA = ysA.length > 0 ? ysA.reduce((s, v) => s + v, 0) / ysA.length : Number.POSITIVE_INFINITY;
    const baryB = ysB.length > 0 ? ysB.reduce((s, v) => s + v, 0) / ysB.length : Number.POSITIVE_INFINITY;
    if (baryA !== baryB) {
      return baryA - baryB;
    }
    const keyA = a.node.code ?? a.node.id;
    const keyB = b.node.code ?? b.node.id;
    return keyA.localeCompare(keyB);
  });
}

function orderJiraItemsWithHierarchy(
  items: VisibleItemNode[],
  rawGraph: PrdExecutionGraph,
): Array<{ item: VisibleItemNode; depth: number }> {
  const itemById = new Map(items.map((i) => [i.id, i]));
  const childrenByParent = new Map<string, string[]>();
  const hasParent = new Set<string>();

  for (const edge of rawGraph.edges) {
    if (
      edge.relation === 'parent_of' &&
      itemById.has(edge.source) &&
      itemById.has(edge.target)
    ) {
      hasParent.add(edge.target);
      if (!childrenByParent.has(edge.source)) {
        childrenByParent.set(edge.source, []);
      }
      childrenByParent.get(edge.source)!.push(edge.target);
    }
  }

  const sortIds = (ids: string[]) =>
    [...ids].sort((a, b) => {
      const na = itemById.get(a)!.node;
      const nb = itemById.get(b)!.node;
      return (na.code ?? na.id).localeCompare(nb.code ?? nb.id);
    });

  const roots = sortIds(
    items.filter((i) => !hasParent.has(i.id)).map((i) => i.id),
  );
  const visited = new Set<string>();
  const ordered: Array<{ item: VisibleItemNode; depth: number }> = [];

  const visit = (id: string, depth: number) => {
    if (visited.has(id)) {
      return;
    }
    visited.add(id);
    const entry = itemById.get(id);
    if (!entry) {
      return;
    }
    ordered.push({
      item: entry,
      depth: Math.min(depth, LAYOUT_SIZES.jiraMaxIndentSteps),
    });
    const children = sortIds(childrenByParent.get(id) ?? []);
    for (const childId of children) {
      visit(childId, depth + 1);
    }
  };

  for (const rootId of roots) {
    visit(rootId, 0);
  }
  for (const item of items) {
    if (!visited.has(item.id)) {
      visit(item.id, 0);
    }
  }

  return ordered;
}

export function computeExecutionMapLayout(
  visibleGraph: VisibleExecutionGraph,
  rawGraph: PrdExecutionGraph,
): ExecutionMapLayoutResult {
  const positions: Record<string, NodePosition> = {};
  const knownY = new Map<string, number>();
  const groupBackdrops: ExecutionMapLayoutResult['groupBackdrops'] = [];

  const groupNodeById = new Map<ExecutionGraphGroupId, VisibleGroupNode>();
  const itemsByGroup = new Map<ExecutionGraphGroupId, VisibleItemNode[]>();
  let prdNode: VisibleItemNode | null = null;

  for (const vNode of visibleGraph.nodes) {
    if (vNode.nodeKind === 'group') {
      groupNodeById.set(vNode.group.id, vNode);
    } else if (vNode.node.nodeType === 'prd') {
      prdNode = vNode;
    } else if (vNode.groupId) {
      if (!itemsByGroup.has(vNode.groupId)) {
        itemsByGroup.set(vNode.groupId, []);
      }
      itemsByGroup.get(vNode.groupId)!.push(vNode);
    }
  }

  let maxBottomY = LAYOUT_SIZES.contentStartY + 240;

  // Layout stages 2..6 first to know vertical spans, then vertically center Stage 1 PRD node
  const stageBottomY = new Map<ExecutionGraphStageId, number>();

  for (const stage of STAGE_ORDER) {
    if (stage === 'source-prd') {
      continue;
    }
    const column = getColumnForStage(stage);
    const groupIds = GROUP_ORDER_IN_STAGE[stage];
    let cursorY = LAYOUT_SIZES.contentStartY;

    for (const groupId of groupIds) {
      const groupNode = groupNodeById.get(groupId);
      if (!groupNode) {
        continue;
      }

      if (!groupNode.isExpanded) {
        const size = LAYOUT_SIZES.groupCollapsed;
        positions[groupNode.id] = {
          x: column.x,
          y: cursorY,
          width: size.width,
          height: size.height,
        };
        knownY.set(groupNode.id, cursorY + size.height / 2);
        cursorY += size.height + LAYOUT_SIZES.groupGapY;
      } else {
        const headerSize = LAYOUT_SIZES.groupExpandedHeader;
        const groupTopY = cursorY;
        const rawMembers = itemsByGroup.get(groupId) ?? [];

        positions[groupNode.id] = {
          x: column.x,
          y: cursorY,
          width: headerSize.width,
          height: headerSize.height,
        };
        knownY.set(groupNode.id, cursorY + headerSize.height / 2);
        cursorY += headerSize.height + LAYOUT_SIZES.itemGapY;

        let maxRightX = column.x + headerSize.width;

        if (groupId === 'jira') {
          const orderedJira = orderJiraItemsWithHierarchy(rawMembers, rawGraph);
          for (const { item, depth } of orderedJira) {
            const x = column.x + depth * LAYOUT_SIZES.jiraIndentStepX;
            const size = LAYOUT_SIZES.jiraItem;
            positions[item.id] = {
              x,
              y: cursorY,
              width: size.width,
              height: size.height,
            };
            knownY.set(item.id, cursorY + size.height / 2);
            maxRightX = Math.max(maxRightX, x + size.width);
            cursorY += size.height + LAYOUT_SIZES.itemGapY;
          }
        } else {
          const ordered = orderItemsDeterministically(
            rawMembers,
            visibleGraph.edges,
            knownY,
          );
          for (const item of ordered) {
            const size = LAYOUT_SIZES.item;
            positions[item.id] = {
              x: column.x,
              y: cursorY,
              width: size.width,
              height: size.height,
            };
            knownY.set(item.id, cursorY + size.height / 2);
            cursorY += size.height + LAYOUT_SIZES.itemGapY;
          }
        }

        const backdropHeight = Math.max(
          headerSize.height,
          cursorY - groupTopY - (rawMembers.length > 0 ? LAYOUT_SIZES.itemGapY : 0),
        );
        groupBackdrops.push({
          groupId,
          x: column.x - 12,
          y: groupTopY - 12,
          width: maxRightX - column.x + 24,
          height: backdropHeight + 24,
        });

        cursorY += LAYOUT_SIZES.groupGapY - (rawMembers.length > 0 ? LAYOUT_SIZES.itemGapY : 0);
      }
    }

    const bottom = cursorY > LAYOUT_SIZES.contentStartY ? cursorY - LAYOUT_SIZES.groupGapY : LAYOUT_SIZES.contentStartY;
    stageBottomY.set(stage, bottom);
    maxBottomY = Math.max(maxBottomY, bottom);
  }

  // Center Source PRD node vertically alongside the overview mid-height (capped cleanly near top when tall)
  if (prdNode) {
    const col = getColumnForStage('source-prd');
    const size = LAYOUT_SIZES.prd;
    const reqBottom = stageBottomY.get('requirements') ?? LAYOUT_SIZES.contentStartY + size.height;
    const desiredCenterY = Math.min(
      Math.max(LAYOUT_SIZES.contentStartY + size.height / 2, (LAYOUT_SIZES.contentStartY + reqBottom) / 2),
      LAYOUT_SIZES.contentStartY + 260,
    );
    const y = Math.round(desiredCenterY - size.height / 2);
    positions[prdNode.id] = {
      x: col.x,
      y,
      width: size.width,
      height: size.height,
    };
  }

  const stageHeaderPositions = STAGE_COLUMNS.map((col) => ({
    stage: col.stage,
    label: col.label,
    subtitle: col.subtitle,
    x: col.x,
    y: LAYOUT_SIZES.headerY,
    width: col.width,
    height: LAYOUT_SIZES.headerHeight,
  }));

  const lastCol = STAGE_COLUMNS[STAGE_COLUMNS.length - 1]!;
  return {
    positions,
    stageHeaderPositions,
    groupBackdrops,
    bounds: {
      width: lastCol.x + lastCol.width + 48,
      height: maxBottomY + 48,
    },
  };
}

export function getVisibleNodeBoundingBox(
  nodeIds: string[],
  layout: ExecutionMapLayoutResult,
): { x: number; y: number; width: number; height: number } | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const id of nodeIds) {
    const pos = layout.positions[id];
    if (!pos) {
      continue;
    }
    minX = Math.min(minX, pos.x);
    minY = Math.min(minY, pos.y);
    maxX = Math.max(maxX, pos.x + pos.width);
    maxY = Math.max(maxY, pos.y + pos.height);
  }

  if (!Number.isFinite(minX)) {
    return null;
  }
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}
