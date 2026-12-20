import type {
  ExecutionGraphEdge,
  ExecutionGraphEdgeConfidence,
  ExecutionGraphEdgeRelation,
  ExecutionGraphGroup,
  ExecutionGraphGroupId,
  ExecutionGraphNode,
  ExecutionGraphNodeType,
  ExecutionGraphStageId,
  PrdExecutionGraph,
  TeamLensId,
} from '../../shared/types';

export type ExecutionMapCoverageMode =
  | 'all'
  | 'issues_only'
  | 'missing_spec'
  | 'missing_qa'
  | 'unpublished'
  | 'missing_jira'
  | 'unmapped_jira'
  | 'stale_or_impact';

export type ExecutionMapObjectTypeFilter =
  | 'requirement'
  | 'finding'
  | 'clarification'
  | 'spec_item'
  | 'publication'
  | 'jira_item';

export type ExecutionMapMetricKey =
  | 'requirements'
  | 'open_findings'
  | 'approved_specs'
  | 'published_pages'
  | 'jira_issues'
  | 'mapped_requirements';

export interface ExecutionMapFilters {
  query: string;
  teams: TeamLensId[];
  objectTypes: ExecutionMapObjectTypeFilter[];
  statuses: string[];
  coverageMode: ExecutionMapCoverageMode;
  includePlannedJiraItems: boolean;
  metricHighlight: ExecutionMapMetricKey | null;
}

export const DEFAULT_EXECUTION_MAP_FILTERS: ExecutionMapFilters = {
  query: '',
  teams: [],
  objectTypes: [],
  statuses: [],
  coverageMode: 'all',
  includePlannedJiraItems: false,
  metricHighlight: null,
};

export const ALL_GROUP_IDS: readonly ExecutionGraphGroupId[] = [
  'requirements',
  'intelligence',
  'spec-engineering',
  'spec-design',
  'spec-qa',
  'publications',
  'jira',
] as const;

export type ExpandedGroupsMap = Partial<Record<ExecutionGraphGroupId, boolean>>;

export const DEFAULT_EXPANDED_GROUPS: ExpandedGroupsMap = {};

export interface VisibleGroupNode {
  id: string; // `group:<groupId>`
  nodeKind: 'group';
  group: ExecutionGraphGroup;
  stage: ExecutionGraphStageId;
  isExpanded: boolean;
  visibleMemberCount: number;
  hiddenMemberCount: number;
  matchedMemberCount: number;
  linkedHiddenCount: number;
  isDimmed: boolean;
  isHighlighted: boolean;
  isSelected: boolean;
}

export interface VisibleItemNode {
  id: string;
  nodeKind: 'item';
  node: ExecutionGraphNode;
  stage: ExecutionGraphStageId;
  groupId?: ExecutionGraphGroupId;
  isMatchesFilter: boolean;
  isDimmed: boolean;
  isHighlighted: boolean;
  isSelected: boolean;
  isDirectNeighbor: boolean;
}

export type VisibleExecutionNode = VisibleGroupNode | VisibleItemNode;

export interface VisibleExecutionEdge {
  id: string;
  source: string;
  target: string;
  relation: ExecutionGraphEdgeRelation;
  relations: ExecutionGraphEdgeRelation[];
  confidence: ExecutionGraphEdgeConfidence;
  isWarning: boolean;
  warningReason?: string;
  isCrossLens: boolean;
  isAggregated: boolean;
  aggregatedCount: number;
  sourceEdgeIds: string[];
  label?: string;
  isHighlighted: boolean;
  isDimmed: boolean;
}

export interface HighlightedNeighborhood {
  selectedId: string | null;
  directNeighborIds: Set<string>;
  upstreamPathIds: Set<string>;
  downstreamPathIds: Set<string>;
  highlightedRawNodeIds: Set<string>;
  highlightedRawEdgeIds: Set<string>;
  hiddenLinkedCountByGroup: Partial<Record<ExecutionGraphGroupId, number>>;
}

export interface VisibleExecutionGraph {
  nodes: VisibleExecutionNode[];
  edges: VisibleExecutionEdge[];
  matchedItemIds: Set<string>;
  hiddenPlannedJiraCount: number;
  totalMatchingItems: number;
  hasActiveFilters: boolean;
  highlight: HighlightedNeighborhood;
}

export interface ExecutionMapSearchResult {
  nodeId: string;
  groupId?: ExecutionGraphGroupId;
  stage: ExecutionGraphStageId;
  nodeType: ExecutionGraphNodeType;
  code?: string;
  title: string;
  subtitle?: string;
  statusLabel: string;
  lens?: TeamLensId;
}

const RELATION_LABEL: Record<ExecutionGraphEdgeRelation, string> = {
  extracted_from: 'Extracted from',
  identified_by: 'Identified by',
  clarified_by: 'Clarified by',
  specified_by: 'Specified by',
  related_eng_item: 'Related Eng item',
  validates_ac: 'Validates AC',
  published_as: 'Published as',
  implemented_by: 'Implemented by',
  parent_of: 'Parent of',
  depends_on: 'Depends on',
};

export function getEdgeRelationLabel(relation: ExecutionGraphEdgeRelation): string {
  return RELATION_LABEL[relation];
}

export function getGroupNodeId(groupId: ExecutionGraphGroupId): string {
  return `group:${groupId}`;
}

export function parseGroupNodeId(nodeId: string): ExecutionGraphGroupId | null {
  if (!nodeId.startsWith('group:')) {
    return null;
  }
  const candidate = nodeId.slice('group:'.length) as ExecutionGraphGroupId;
  return ALL_GROUP_IDS.includes(candidate) ? candidate : null;
}

export function hasActiveMapFilters(filters: ExecutionMapFilters): boolean {
  return (
    filters.query.trim().length > 0 ||
    filters.teams.length > 0 ||
    filters.objectTypes.length > 0 ||
    filters.statuses.length > 0 ||
    filters.coverageMode !== 'all' ||
    filters.metricHighlight !== null
  );
}

export function getMetricPreset(
  metric: ExecutionMapMetricKey,
): Partial<ExecutionMapFilters> {
  switch (metric) {
    case 'requirements':
      return {
        objectTypes: ['requirement'],
        teams: [],
        statuses: [],
        coverageMode: 'all',
        metricHighlight: 'requirements',
      };
    case 'open_findings':
      return {
        objectTypes: ['finding'],
        teams: [],
        statuses: ['open'],
        coverageMode: 'all',
        metricHighlight: 'open_findings',
      };
    case 'approved_specs':
      return {
        objectTypes: ['spec_item'],
        teams: [],
        statuses: ['approved'],
        coverageMode: 'all',
        metricHighlight: 'approved_specs',
      };
    case 'published_pages':
      return {
        objectTypes: ['publication'],
        teams: [],
        statuses: [],
        coverageMode: 'all',
        metricHighlight: 'published_pages',
      };
    case 'jira_issues':
      return {
        objectTypes: ['jira_item'],
        teams: [],
        statuses: [],
        coverageMode: 'all',
        includePlannedJiraItems: false,
        metricHighlight: 'jira_issues',
      };
    case 'mapped_requirements':
      return {
        objectTypes: ['requirement'],
        teams: [],
        statuses: [],
        coverageMode: 'all',
        metricHighlight: 'mapped_requirements',
      };
  }
}

export function getMetricAutoExpandGroups(
  metric: ExecutionMapMetricKey,
): ExpandedGroupsMap {
  switch (metric) {
    case 'requirements':
    case 'mapped_requirements':
      return { requirements: true };
    case 'open_findings':
      return { intelligence: true };
    case 'approved_specs':
      return {
        'spec-engineering': true,
        'spec-design': true,
        'spec-qa': true,
      };
    case 'published_pages':
      return { publications: true };
    case 'jira_issues':
      return { jira: true };
  }
}

function matchesSearchText(node: ExecutionGraphNode, normalizedQuery: string): boolean {
  if (!normalizedQuery) {
    return true;
  }
  const haystack = [
    node.code,
    node.title,
    node.subtitle,
    node.jiraIssueKey,
    node.specSectionKey,
    node.findingCategory?.replace(/_/g, ' '),
    node.requirementCategory?.replace(/_/g, ' '),
  ]
    .filter((part): part is string => Boolean(part))
    .join(' ')
    .toLowerCase();
  return haystack.includes(normalizedQuery);
}

function matchesCoverageMode(
  node: ExecutionGraphNode,
  mode: ExecutionMapCoverageMode,
): boolean {
  if (mode === 'all') {
    return true;
  }
  if (mode === 'issues_only') {
    return node.isStale || node.needsReview || node.hasMissingCoverage;
  }
  if (mode === 'missing_spec') {
    return (
      node.nodeType === 'requirement' &&
      (node.counts.specs ?? 0) === 0 &&
      node.hasMissingCoverage
    );
  }
  if (mode === 'missing_qa') {
    return (
      node.nodeType === 'requirement' &&
      (node.counts.qaSpecs ?? 0) === 0 &&
      node.coverageWarnings.some((w) => w.toLowerCase().includes('qa'))
    );
  }
  if (mode === 'unpublished') {
    return (
      node.nodeType === 'spec_item' &&
      node.reviewStatus === 'approved' &&
      node.publicationStatus !== 'published'
    );
  }
  if (mode === 'missing_jira') {
    return (
      (node.nodeType === 'requirement' &&
        (node.jiraCoverageState === 'not_mapped' ||
          node.jiraCoverageState === 'partially_mapped')) ||
      (node.nodeType === 'spec_item' &&
        node.reviewStatus === 'approved' &&
        (node.counts.jiraItems ?? 0) === 0)
    );
  }
  if (mode === 'unmapped_jira') {
    return (
      node.nodeType === 'jira_item' &&
      !node.isPlannedOnly &&
      node.hasMissingCoverage
    );
  }
  if (mode === 'stale_or_impact') {
    return node.isStale || node.needsReview;
  }
  return true;
}

export function nodeMatchesFilters(
  node: ExecutionGraphNode,
  filters: ExecutionMapFilters,
): boolean {
  if (node.nodeType === 'prd') {
    return true;
  }

  if (
    node.nodeType === 'jira_item' &&
    node.isPlannedOnly &&
    !filters.includePlannedJiraItems
  ) {
    return false;
  }

  if (filters.metricHighlight === 'mapped_requirements') {
    if (node.nodeType !== 'requirement') {
      return false;
    }
    return node.jiraCoverageState === 'mapped';
  }

  if (filters.objectTypes.length > 0) {
    if (
      !filters.objectTypes.includes(node.nodeType as ExecutionMapObjectTypeFilter)
    ) {
      return false;
    }
  }

  if (filters.teams.length > 0) {
    if (!node.lens || !filters.teams.includes(node.lens)) {
      return false;
    }
  }

  if (filters.statuses.length > 0) {
    const matchesStatus =
      filters.statuses.includes(node.status) ||
      (node.reviewStatus ? filters.statuses.includes(node.reviewStatus) : false) ||
      (node.findingStatus ? filters.statuses.includes(node.findingStatus) : false) ||
      (node.publicationStatus
        ? filters.statuses.includes(node.publicationStatus)
        : false) ||
      (node.clarificationStatus
        ? filters.statuses.includes(node.clarificationStatus)
        : false) ||
      (node.jiraCoverageState
        ? filters.statuses.includes(node.jiraCoverageState)
        : false);
    if (!matchesStatus) {
      return false;
    }
  }

  if (!matchesCoverageMode(node, filters.coverageMode)) {
    return false;
  }

  const normalizedQuery = filters.query.trim().toLowerCase();
  if (normalizedQuery && !matchesSearchText(node, normalizedQuery)) {
    return false;
  }

  return true;
}

export function computeHighlightedNeighborhood(
  graph: PrdExecutionGraph,
  selectedNodeId: string | null,
  expandedGroups: ExpandedGroupsMap,
): HighlightedNeighborhood {
  const empty: HighlightedNeighborhood = {
    selectedId: null,
    directNeighborIds: new Set(),
    upstreamPathIds: new Set(),
    downstreamPathIds: new Set(),
    highlightedRawNodeIds: new Set(),
    highlightedRawEdgeIds: new Set(),
    hiddenLinkedCountByGroup: {},
  };

  if (!selectedNodeId) {
    return empty;
  }

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const groupById = new Map(graph.groups.map((g) => [g.id, g]));

  // Seed starting raw IDs (if a group card is selected, seed all its members + group id)
  const seedRawIds = new Set<string>();
  const selectedGroupId = parseGroupNodeId(selectedNodeId);
  if (selectedGroupId) {
    const group = groupById.get(selectedGroupId);
    if (!group) {
      return empty;
    }
    seedRawIds.add(selectedNodeId);
    for (const memberId of group.memberIds) {
      seedRawIds.add(memberId);
    }
  } else if (nodeById.has(selectedNodeId)) {
    seedRawIds.add(selectedNodeId);
  } else {
    return empty;
  }

  const incoming = new Map<string, ExecutionGraphEdge[]>();
  const outgoing = new Map<string, ExecutionGraphEdge[]>();
  for (const edge of graph.edges) {
    if (!incoming.has(edge.target)) {
      incoming.set(edge.target, []);
    }
    incoming.get(edge.target)!.push(edge);
    if (!outgoing.has(edge.source)) {
      outgoing.set(edge.source, []);
    }
    outgoing.get(edge.source)!.push(edge);
  }

  const directNeighborIds = new Set<string>();
  const upstreamPathIds = new Set<string>();
  const downstreamPathIds = new Set<string>();
  const highlightedRawEdgeIds = new Set<string>();

  for (const seed of seedRawIds) {
    for (const e of incoming.get(seed) ?? []) {
      if (!seedRawIds.has(e.source)) {
        directNeighborIds.add(e.source);
      }
      highlightedRawEdgeIds.add(e.id);
    }
    for (const e of outgoing.get(seed) ?? []) {
      if (!seedRawIds.has(e.target)) {
        directNeighborIds.add(e.target);
      }
      highlightedRawEdgeIds.add(e.id);
    }
  }

  // Upstream BFS
  const upQueue = Array.from(seedRawIds);
  const upVisited = new Set<string>(seedRawIds);
  while (upQueue.length > 0) {
    const current = upQueue.shift()!;
    for (const edge of incoming.get(current) ?? []) {
      highlightedRawEdgeIds.add(edge.id);
      if (!upVisited.has(edge.source)) {
        upVisited.add(edge.source);
        upstreamPathIds.add(edge.source);
        upQueue.push(edge.source);
      }
    }
  }

  // Downstream BFS
  const downQueue = Array.from(seedRawIds);
  const downVisited = new Set<string>(seedRawIds);
  while (downQueue.length > 0) {
    const current = downQueue.shift()!;
    for (const edge of outgoing.get(current) ?? []) {
      highlightedRawEdgeIds.add(edge.id);
      if (!downVisited.has(edge.target)) {
        downVisited.add(edge.target);
        downstreamPathIds.add(edge.target);
        downQueue.push(edge.target);
      }
    }
  }

  const highlightedRawNodeIds = new Set<string>([
    ...seedRawIds,
    ...upstreamPathIds,
    ...downstreamPathIds,
  ]);

  const hiddenLinkedCountByGroup: Partial<Record<ExecutionGraphGroupId, number>> = {};
  for (const rawId of highlightedRawNodeIds) {
    if (seedRawIds.has(rawId)) {
      continue;
    }
    const n = nodeById.get(rawId);
    if (n?.groupId && !expandedGroups[n.groupId]) {
      hiddenLinkedCountByGroup[n.groupId] =
        (hiddenLinkedCountByGroup[n.groupId] ?? 0) + 1;
    }
  }

  return {
    selectedId: selectedNodeId,
    directNeighborIds,
    upstreamPathIds,
    downstreamPathIds,
    highlightedRawNodeIds,
    highlightedRawEdgeIds,
    hiddenLinkedCountByGroup,
  };
}

export function resolveVisibleGraph(
  graph: PrdExecutionGraph,
  expandedGroups: ExpandedGroupsMap,
  filters: ExecutionMapFilters,
  selectedNodeId: string | null,
): VisibleExecutionGraph {
  const filtersActive = hasActiveMapFilters(filters);
  const highlight = computeHighlightedNeighborhood(
    graph,
    selectedNodeId,
    expandedGroups,
  );
  const hasSelection = highlight.selectedId !== null;

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const matchedItemIds = new Set<string>();
  let hiddenPlannedJiraCount = 0;

  for (const node of graph.nodes) {
    if (
      node.nodeType === 'jira_item' &&
      node.isPlannedOnly &&
      !filters.includePlannedJiraItems
    ) {
      hiddenPlannedJiraCount += 1;
      continue;
    }
    if (node.nodeType !== 'prd' && nodeMatchesFilters(node, filters)) {
      matchedItemIds.add(node.id);
    }
  }

  const visibleNodes: VisibleExecutionNode[] = [];
  const visibleNodeIdSet = new Set<string>();

  // Source PRD node (always visible)
  const prdNode = graph.nodes.find((n) => n.nodeType === 'prd');
  if (prdNode) {
    const isSelected = highlight.selectedId === prdNode.id;
    const isHighlighted = highlight.highlightedRawNodeIds.has(prdNode.id);
    const isDirectNeighbor = highlight.directNeighborIds.has(prdNode.id);
    visibleNodes.push({
      id: prdNode.id,
      nodeKind: 'item',
      node: prdNode,
      stage: prdNode.stage,
      isMatchesFilter: true,
      isSelected,
      isHighlighted,
      isDirectNeighbor,
      isDimmed: hasSelection && !isHighlighted,
    });
    visibleNodeIdSet.add(prdNode.id);
  }

  // Group nodes + expanded member nodes
  for (const group of graph.groups) {
    const groupNodeId = getGroupNodeId(group.id);
    const isExpanded = Boolean(expandedGroups[group.id]);

    const candidateMembers = group.memberIds
      .map((id) => nodeById.get(id))
      .filter((n): n is ExecutionGraphNode => Boolean(n))
      .filter(
        (n) =>
          !(
            n.nodeType === 'jira_item' &&
            n.isPlannedOnly &&
            !filters.includePlannedJiraItems
          ),
      );

    const matchedMembers = candidateMembers.filter((n) => matchedItemIds.has(n.id));
    const displayedMembers = isExpanded ? candidateMembers : [];
    const hiddenMemberCount = isExpanded ? 0 : candidateMembers.length;

    const linkedHiddenCount = isExpanded
      ? 0
      : highlight.hiddenLinkedCountByGroup[group.id] ?? 0;

    const isGroupSelected = highlight.selectedId === groupNodeId;
    const isGroupHighlighted =
      isGroupSelected ||
      linkedHiddenCount > 0 ||
      highlight.highlightedRawNodeIds.has(groupNodeId) ||
      (isExpanded &&
        displayedMembers.some((m) => highlight.highlightedRawNodeIds.has(m.id)));

    const groupDimmedByFilter =
      filtersActive && matchedMembers.length === 0 && candidateMembers.length > 0;
    const groupDimmedBySelection = hasSelection && !isGroupHighlighted;

    visibleNodes.push({
      id: groupNodeId,
      nodeKind: 'group',
      group,
      stage: group.stage,
      isExpanded,
      visibleMemberCount: candidateMembers.length,
      hiddenMemberCount,
      matchedMemberCount: matchedMembers.length,
      linkedHiddenCount,
      isSelected: isGroupSelected,
      isHighlighted: isGroupHighlighted,
      isDimmed: groupDimmedBySelection || (!hasSelection && groupDimmedByFilter),
    });
    visibleNodeIdSet.add(groupNodeId);

    for (const member of displayedMembers) {
      const isMatch = !filtersActive || matchedItemIds.has(member.id);
      const isSelected = highlight.selectedId === member.id;
      const isHighlighted = highlight.highlightedRawNodeIds.has(member.id);
      const isDirectNeighbor = highlight.directNeighborIds.has(member.id);
      const dimmedByFilter = filtersActive && !isMatch;
      const dimmedBySelection = hasSelection && !isHighlighted;

      visibleNodes.push({
        id: member.id,
        nodeKind: 'item',
        node: member,
        stage: member.stage,
        groupId: group.id,
        isMatchesFilter: isMatch,
        isSelected,
        isHighlighted,
        isDirectNeighbor,
        isDimmed: dimmedBySelection || (!hasSelection && dimmedByFilter),
      });
      visibleNodeIdSet.add(member.id);
    }
  }

  // Project raw edges onto currently visible endpoints & aggregate collapsed group edges
  const mapEndpointToVisible = (rawId: string): string | null => {
    if (visibleNodeIdSet.has(rawId)) {
      return rawId;
    }
    const rawNode = nodeById.get(rawId);
    if (!rawNode) {
      return null;
    }
    if (
      rawNode.nodeType === 'jira_item' &&
      rawNode.isPlannedOnly &&
      !filters.includePlannedJiraItems
    ) {
      return null;
    }
    if (rawNode.groupId) {
      const gid = getGroupNodeId(rawNode.groupId);
      return visibleNodeIdSet.has(gid) ? gid : null;
    }
    return null;
  };

  interface AggregatedEdgeBucket {
    source: string;
    target: string;
    relations: Set<ExecutionGraphEdgeRelation>;
    sourceEdgeIds: string[];
    hasConfirmed: boolean;
    hasSuggested: boolean;
    hasDependency: boolean;
    isWarning: boolean;
    warningReason?: string;
    isCrossLens: boolean;
    isHighlighted: boolean;
  }

  const buckets = new Map<string, AggregatedEdgeBucket>();

  for (const edge of graph.edges) {
    const visibleSource = mapEndpointToVisible(edge.source);
    const visibleTarget = mapEndpointToVisible(edge.target);
    if (!visibleSource || !visibleTarget || visibleSource === visibleTarget) {
      continue;
    }

    const bucketKey = `${visibleSource}=>${visibleTarget}`;
    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        source: visibleSource,
        target: visibleTarget,
        relations: new Set(),
        sourceEdgeIds: [],
        hasConfirmed: false,
        hasSuggested: false,
        hasDependency: false,
        isWarning: false,
        isCrossLens: false,
        isHighlighted: false,
      };
      buckets.set(bucketKey, bucket);
    }

    bucket.relations.add(edge.relation);
    bucket.sourceEdgeIds.push(edge.id);
    if (edge.confidence === 'confirmed') {
      bucket.hasConfirmed = true;
    } else if (edge.confidence === 'suggested') {
      bucket.hasSuggested = true;
    } else {
      bucket.hasDependency = true;
    }
    if (edge.isWarning) {
      bucket.isWarning = true;
      if (!bucket.warningReason && edge.warningReason) {
        bucket.warningReason = edge.warningReason;
      }
    }
    if (edge.isCrossLens) {
      bucket.isCrossLens = true;
    }
    if (highlight.highlightedRawEdgeIds.has(edge.id)) {
      bucket.isHighlighted = true;
    }
  }

  const visibleEdges: VisibleExecutionEdge[] = [];
  for (const [bucketKey, bucket] of buckets.entries()) {
    const relations = Array.from(bucket.relations);
    const primaryRelation = relations[0]!;
    const confidence: ExecutionGraphEdgeConfidence = bucket.hasConfirmed
      ? 'confirmed'
      : bucket.hasDependency && !bucket.hasSuggested
        ? 'dependency'
        : 'suggested';
    const isAggregated = bucket.sourceEdgeIds.length > 1;
    const dimmedBySelection = hasSelection && !bucket.isHighlighted;
    const dimmedByFilter =
      !hasSelection &&
      filtersActive &&
      !bucket.isHighlighted &&
      (visibleNodes.find((n) => n.id === bucket.source)?.isDimmed ||
        visibleNodes.find((n) => n.id === bucket.target)?.isDimmed);

    visibleEdges.push({
      id: `vedge:${bucketKey}`,
      source: bucket.source,
      target: bucket.target,
      relation: primaryRelation,
      relations,
      confidence,
      isWarning: bucket.isWarning,
      ...(bucket.warningReason ? { warningReason: bucket.warningReason } : {}),
      isCrossLens: bucket.isCrossLens,
      isAggregated,
      aggregatedCount: bucket.sourceEdgeIds.length,
      sourceEdgeIds: bucket.sourceEdgeIds,
      label: isAggregated
        ? String(bucket.sourceEdgeIds.length)
        : getEdgeRelationLabel(primaryRelation),
      isHighlighted: bucket.isHighlighted,
      isDimmed: Boolean(dimmedBySelection || dimmedByFilter),
    });
  }

  return {
    nodes: visibleNodes,
    edges: visibleEdges,
    matchedItemIds,
    hiddenPlannedJiraCount,
    totalMatchingItems: matchedItemIds.size,
    hasActiveFilters: filtersActive,
    highlight,
  };
}

export function searchGraphItems(
  graph: PrdExecutionGraph,
  query: string,
  limit = 12,
): ExecutionMapSearchResult[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return [];
  }

  const ranked: Array<{ score: number; item: ExecutionMapSearchResult }> = [];
  for (const node of graph.nodes) {
    const code = (node.code ?? '').toLowerCase();
    const jiraKey = (node.jiraIssueKey ?? '').toLowerCase();
    const title = node.title.toLowerCase();
    const subtitle = (node.subtitle ?? '').toLowerCase();

    let score = 0;
    if (code === normalized || jiraKey === normalized || node.id.toLowerCase() === normalized) {
      score = 100;
    } else if (code.startsWith(normalized) || jiraKey.startsWith(normalized)) {
      score = 80;
    } else if (title.startsWith(normalized)) {
      score = 60;
    } else if (code.includes(normalized) || jiraKey.includes(normalized)) {
      score = 45;
    } else if (title.includes(normalized)) {
      score = 30;
    } else if (subtitle.includes(normalized)) {
      score = 15;
    }

    if (score > 0) {
      ranked.push({
        score,
        item: {
          nodeId: node.id,
          ...(node.groupId ? { groupId: node.groupId } : {}),
          stage: node.stage,
          nodeType: node.nodeType,
          ...(node.code ? { code: node.code } : {}),
          title: node.title,
          ...(node.subtitle ? { subtitle: node.subtitle } : {}),
          statusLabel: node.statusLabel,
          ...(node.lens ? { lens: node.lens } : {}),
        },
      });
    }
  }

  ranked.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return (a.item.code ?? a.item.title).localeCompare(b.item.code ?? b.item.title);
  });

  return ranked.slice(0, limit).map((r) => r.item);
}
