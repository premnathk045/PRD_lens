import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import type {
  ExecutionGraphGroupId,
  PrdExecutionGraph,
  TeamLensId,
  WorkspaceSectionId,
} from '../../types';
import type { JiraSubTabId } from '../JiraDeliverySection';
import { usePrdExecutionGraph } from '../../hooks/usePrdExecutionGraph';
import { computeExecutionMapLayout } from '../../utils/executionMapLayout';
import {
  ALL_GROUP_IDS,
  DEFAULT_EXECUTION_MAP_FILTERS,
  DEFAULT_EXPANDED_GROUPS,
  getGroupNodeId,
  parseGroupNodeId,
  resolveVisibleGraph,
  type ExecutionMapFilters,
  type ExecutionMapSearchResult,
  type ExpandedGroupsMap,
} from '../../utils/executionMapViewModel';
import { formatTimestamp } from '../../utils/statusPresentation';
import {
  AdsButton,
  AdsEmptyState,
  AdsIcon,
  AdsSectionMessage,
  AdsSectionSkeleton,
} from '../ads';
import {
  ExecutionMapDetailPanel,
  type WorkspaceDetailSources,
} from './ExecutionMapDetailPanel';
import { ExecutionMapEdge, type ExecutionMapFlowEdge } from './ExecutionMapEdge';
import {
  GroupBackdropNode,
  GroupNode,
  ItemNode,
  PrdNode,
  StageHeaderNode,
  type GroupBackdropFlowNode,
  type GroupFlowNode,
  type ItemFlowNode,
  type PrdFlowNode,
  type StageHeaderFlowNode,
} from './ExecutionMapNodes';
import { ExecutionMapToolbar } from './ExecutionMapToolbar';

const NODE_TYPES = {
  stageHeader: StageHeaderNode,
  groupBackdrop: GroupBackdropNode,
  prdNode: PrdNode,
  groupNode: GroupNode,
  itemNode: ItemNode,
};

const EDGE_TYPES = {
  execution: ExecutionMapEdge,
};

type ExecutionMapAnyNode =
  | StageHeaderFlowNode
  | GroupBackdropFlowNode
  | PrdFlowNode
  | GroupFlowNode
  | ItemFlowNode;

export interface PrdExecutionMapSectionProps {
  pageId: string | null;
  isActive: boolean;
  refreshSignature: string;
  sources: WorkspaceDetailSources;
  onNavigateSection: (
    section: WorkspaceSectionId,
    options?: {
      teamLens?: TeamLensId;
      requirementId?: string;
      findingId?: string;
      jiraSubTab?: JiraSubTabId;
    },
  ) => void;
  onOpenExternalUrl: (url: string) => void;
}

interface InnerCanvasProps {
  graph: PrdExecutionGraph;
  sources: WorkspaceDetailSources;
  expandedGroups: ExpandedGroupsMap;
  filters: ExecutionMapFilters;
  selectedNodeId: string | null;
  isInspectorOpen: boolean;
  onChangeExpandedGroups: (next: ExpandedGroupsMap) => void;
  onChangeFilters: (next: ExecutionMapFilters) => void;
  onSelectNode: (nodeId: string | null, options?: { openInspector?: boolean }) => void;
  onSetInspectorOpen: (open: boolean) => void;
  onNavigateSection: PrdExecutionMapSectionProps['onNavigateSection'];
  onOpenExternalUrl: (url: string) => void;
}

const ExecutionMapCanvasInner: React.FC<InnerCanvasProps> = ({
  graph,
  sources,
  expandedGroups,
  filters,
  selectedNodeId,
  isInspectorOpen,
  onChangeExpandedGroups,
  onChangeFilters,
  onSelectNode,
  onSetInspectorOpen,
  onNavigateSection,
  onOpenExternalUrl,
}) => {
  const { fitView, zoomIn, zoomOut, setCenter } = useReactFlow();
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const initialFitDoneRef = useRef(false);
  const pendingFocusNodeIdRef = useRef<string | null>(null);
  const [isLegendOpen, setIsLegendOpen] = useState(false);

  const visibleGraph = useMemo(
    () => resolveVisibleGraph(graph, expandedGroups, filters, selectedNodeId),
    [graph, expandedGroups, filters, selectedNodeId],
  );

  const layout = useMemo(
    () => computeExecutionMapLayout(visibleGraph, graph),
    [visibleGraph, graph],
  );

  const selectedLabel = useMemo(() => {
    if (!selectedNodeId) {
      return null;
    }
    const gid = parseGroupNodeId(selectedNodeId);
    if (gid) {
      return graph.groups.find((g) => g.id === gid)?.title ?? null;
    }
    const n = graph.nodes.find((item) => item.id === selectedNodeId);
    return n?.code ?? n?.title ?? null;
  }, [selectedNodeId, graph.nodes, graph.groups]);

  const handleToggleGroup = useCallback(
    (groupId: ExecutionGraphGroupId) => {
      onChangeExpandedGroups({
        ...expandedGroups,
        [groupId]: !expandedGroups[groupId],
      });
    },
    [expandedGroups, onChangeExpandedGroups],
  );

  const flowNodes = useMemo<ExecutionMapAnyNode[]>(() => {
    const out: ExecutionMapAnyNode[] = [];

    for (const bd of layout.groupBackdrops) {
      out.push({
        id: `backdrop:${bd.groupId}`,
        type: 'groupBackdrop',
        position: { x: bd.x, y: bd.y },
        width: bd.width,
        height: bd.height,
        data: {
          groupId: bd.groupId,
          lens: bd.groupId.startsWith('spec-')
            ? bd.groupId.slice('spec-'.length)
            : undefined,
        },
        selectable: false,
        draggable: false,
        focusable: false,
        zIndex: 0,
      });
    }

    for (const header of layout.stageHeaderPositions) {
      out.push({
        id: `stage-header:${header.stage}`,
        type: 'stageHeader',
        position: { x: header.x, y: header.y },
        width: header.width,
        height: header.height,
        data: { label: header.label, subtitle: header.subtitle },
        selectable: false,
        draggable: false,
        focusable: false,
        zIndex: 1,
      });
    }

    for (const vNode of visibleGraph.nodes) {
      const pos = layout.positions[vNode.id];
      if (!pos) {
        continue;
      }
      if (vNode.nodeKind === 'group') {
        out.push({
          id: vNode.id,
          type: 'groupNode',
          position: { x: pos.x, y: pos.y },
          width: pos.width,
          height: pos.height,
          data: {
            group: vNode.group,
            isExpanded: vNode.isExpanded,
            visibleMemberCount: vNode.visibleMemberCount,
            matchedMemberCount: vNode.matchedMemberCount,
            linkedHiddenCount: vNode.linkedHiddenCount,
            isSelected: vNode.isSelected,
            isHighlighted: vNode.isHighlighted,
            isDimmed: vNode.isDimmed,
            onToggleExpand: handleToggleGroup,
          },
          draggable: false,
          zIndex: vNode.isSelected ? 8 : vNode.isHighlighted ? 5 : 2,
        });
      } else if (vNode.node.nodeType === 'prd') {
        out.push({
          id: vNode.id,
          type: 'prdNode',
          position: { x: pos.x, y: pos.y },
          width: pos.width,
          height: pos.height,
          data: {
            node: vNode.node,
            isSelected: vNode.isSelected,
            isHighlighted: vNode.isHighlighted,
            isDimmed: vNode.isDimmed,
            onOpenExternalUrl,
          },
          draggable: false,
          zIndex: vNode.isSelected ? 8 : 3,
        });
      } else {
        out.push({
          id: vNode.id,
          type: 'itemNode',
          position: { x: pos.x, y: pos.y },
          width: pos.width,
          height: pos.height,
          data: {
            node: vNode.node,
            isSelected: vNode.isSelected,
            isHighlighted: vNode.isHighlighted,
            isDirectNeighbor: vNode.isDirectNeighbor,
            isDimmed: vNode.isDimmed,
            onOpenExternalUrl,
          },
          draggable: false,
          zIndex: vNode.isSelected ? 8 : vNode.isHighlighted ? 5 : 2,
        });
      }
    }

    return out;
  }, [layout, visibleGraph.nodes, handleToggleGroup, onOpenExternalUrl]);

  const flowEdges = useMemo<ExecutionMapFlowEdge[]>(() => {
    return visibleGraph.edges.map((ve) => ({
      id: ve.id,
      source: ve.source,
      target: ve.target,
      type: 'execution',
      data: { visibleEdge: ve },
      zIndex: ve.isHighlighted ? 6 : 1,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 14,
        height: 14,
        color: ve.isHighlighted
          ? 'var(--ds-border-selected, #0c66e4)'
          : ve.isWarning
            ? 'var(--ds-border-warning, #e56910)'
            : 'var(--ds-border-bold, #758195)',
      },
    }));
  }, [visibleGraph.edges]);

  // Fit once on initial mount only; never reset viewport on expand/collapse or refresh.
  useEffect(() => {
    if (initialFitDoneRef.current) {
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.1, maxZoom: 1, duration: 0 });
      initialFitDoneRef.current = true;
    });
    return () => {
      window.cancelAnimationFrame(raf);
    };
  }, [fitView]);

  // Focus jumped-to search node after group expansion completes.
  useEffect(() => {
    const targetId = pendingFocusNodeIdRef.current;
    if (!targetId) {
      return;
    }
    const pos = layout.positions[targetId];
    if (!pos) {
      return;
    }
    pendingFocusNodeIdRef.current = null;
    void setCenter(pos.x + pos.width / 2, pos.y + pos.height / 2, {
      zoom: 0.95,
      duration: 240,
    });
  }, [layout.positions, setCenter]);

  // Safe ResizeObserver for sidebar auto-collapse / manual toggle without resetting pan/zoom.
  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      return;
    }
    const ro = new ResizeObserver(() => {
      el.dispatchEvent(new CustomEvent('ads-emap-resized'));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const allGroupsExpanded = useMemo(
    () =>
      graph.groups
        .filter((g) => g.totalCount > 0)
        .every((g) => Boolean(expandedGroups[g.id])),
    [graph.groups, expandedGroups],
  );
  const anyGroupExpanded = useMemo(
    () => ALL_GROUP_IDS.some((id) => Boolean(expandedGroups[id])),
    [expandedGroups],
  );

  const handleSelectSearchResult = useCallback(
    (result: ExecutionMapSearchResult) => {
      if (result.groupId && !expandedGroups[result.groupId]) {
        onChangeExpandedGroups({
          ...expandedGroups,
          [result.groupId]: true,
        });
      }
      pendingFocusNodeIdRef.current = result.nodeId;
      onSelectNode(result.nodeId, { openInspector: true });
    },
    [expandedGroups, onChangeExpandedGroups, onSelectNode],
  );

  const handleFocusDetailNode = useCallback(
    (nodeId: string) => {
      const target = graph.nodes.find((n) => n.id === nodeId);
      if (target?.groupId && !expandedGroups[target.groupId]) {
        onChangeExpandedGroups({
          ...expandedGroups,
          [target.groupId]: true,
        });
      }
      pendingFocusNodeIdRef.current = nodeId;
      onSelectNode(nodeId, { openInspector: true });
    },
    [graph.nodes, expandedGroups, onChangeExpandedGroups, onSelectNode],
  );

  const handleExpandAll = useCallback(() => {
    const next: ExpandedGroupsMap = {};
    for (const g of graph.groups) {
      if (g.totalCount > 0) {
        next[g.id] = true;
      }
    }
    onChangeExpandedGroups(next);
  }, [graph.groups, onChangeExpandedGroups]);

  const handleCollapseAll = useCallback(() => {
    onChangeExpandedGroups(DEFAULT_EXPANDED_GROUPS);
  }, [onChangeExpandedGroups]);

  const handleResetView = useCallback(() => {
    onChangeFilters(DEFAULT_EXECUTION_MAP_FILTERS);
    onChangeExpandedGroups(DEFAULT_EXPANDED_GROUPS);
    onSelectNode(null, { openInspector: false });
    window.requestAnimationFrame(() => {
      void fitView({ padding: 0.1, maxZoom: 1, duration: 200 });
    });
  }, [onChangeFilters, onChangeExpandedGroups, onSelectNode, fitView]);

  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, node: Node) => {
      if (node.type === 'stageHeader' || node.type === 'groupBackdrop') {
        return;
      }
      onSelectNode(node.id, { openInspector: true });
    },
    [onSelectNode],
  );

  const handleNodeDoubleClick = useCallback(
    (_event: React.MouseEvent, node: Node) => {
      if (node.type === 'groupNode') {
        const gid = node.id.startsWith('group:')
          ? (node.id.slice('group:'.length) as ExecutionGraphGroupId)
          : null;
        if (gid && (graph.groups.find((g) => g.id === gid)?.totalCount ?? 0) > 0) {
          handleToggleGroup(gid);
        }
      }
    },
    [graph.groups, handleToggleGroup],
  );

  const noFilterMatches =
    visibleGraph.hasActiveFilters && visibleGraph.totalMatchingItems === 0;

  return (
    <div
      ref={canvasWrapRef}
      className="ads-emap-canvas"
      role="region"
      aria-label="PRD Execution Map interactive graph"
    >
      <ReactFlow
        nodes={flowNodes as Node[]}
        edges={flowEdges as Edge[]}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={true}
        onlyRenderVisibleElements={true}
        minZoom={0.2}
        maxZoom={1.75}
        onNodeClick={handleNodeClick}
        onNodeDoubleClick={handleNodeDoubleClick}
        onPaneClick={() => onSelectNode(null, { openInspector: false })}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1.25}
          color="var(--ds-border, #c1c7d0)"
        />
        <MiniMap
          pannable
          zoomable
          nodeStrokeWidth={2}
          className="ads-emap-minimap"
          style={{ width: 168, height: 108 }}
          nodeColor={(n) => {
            if (n.type === 'stageHeader' || n.type === 'groupBackdrop') {
              return 'transparent';
            }
            if (n.id === selectedNodeId) {
              return 'var(--ds-background-brand-bold, #0c66e4)';
            }
            if (n.type === 'prdNode') {
              return 'var(--ds-background-selected-bold, #0c66e4)';
            }
            if (n.type === 'groupNode') {
              return 'var(--ds-border-bold, #758195)';
            }
            return 'var(--ds-background-neutral-bold, #626f86)';
          }}
        />
      </ReactFlow>

      {/* Top-left floating search, filters, and expand/collapse pill */}
      <ExecutionMapToolbar
        graph={graph}
        filters={filters}
        allGroupsExpanded={allGroupsExpanded}
        anyGroupExpanded={anyGroupExpanded}
        hiddenPlannedJiraCount={visibleGraph.hiddenPlannedJiraCount}
        totalMatchingItems={visibleGraph.totalMatchingItems}
        onChangeFilters={onChangeFilters}
        onResetFilters={() => onChangeFilters(DEFAULT_EXECUTION_MAP_FILTERS)}
        onSelectSearchResult={handleSelectSearchResult}
        onExpandAll={handleExpandAll}
        onCollapseAll={handleCollapseAll}
      />

      {/* Top-right floating Inspect Traceability trigger / overlay panel */}
      <div className="ads-emap-float-tr nodrag nopan">
        {isInspectorOpen ? (
          <ExecutionMapDetailPanel
            graph={graph}
            selectedNodeId={selectedNodeId}
            highlight={visibleGraph.highlight}
            sources={sources}
            onCollapse={() => onSetInspectorOpen(false)}
            onClearSelection={() => onSelectNode(null, { openInspector: false })}
            onSelectNode={handleFocusDetailNode}
            onToggleGroup={handleToggleGroup}
            onNavigateSection={onNavigateSection}
            onOpenExternalUrl={onOpenExternalUrl}
          />
        ) : (
          <button
            type="button"
            className={`ads-emap-inspector-chip${
              selectedNodeId ? ' ads-emap-inspector-chip--selected' : ''
            }`}
            onClick={() => onSetInspectorOpen(true)}
            aria-expanded={false}
          >
            <AdsIcon name="info" size="small" />
            <span>
              {selectedLabel
                ? `Inspect · ${selectedLabel}`
                : 'Inspect traceability'}
            </span>
          </button>
        )}
      </div>

      {/* Centered subtle pill when active filters match zero items */}
      {noFilterMatches && (
        <div className="ads-emap-float-banner nodrag nopan" role="status">
          <span>No items match your active filters.</span>
          <AdsButton
            appearance="subtle"
            spacing="compact"
            onClick={() => onChangeFilters(DEFAULT_EXECUTION_MAP_FILTERS)}
          >
            Restore graph
          </AdsButton>
        </div>
      )}

      {/* Bottom-left floating zoom, fit, reset, and legend dock */}
      <div
        className="ads-emap-float-bl nodrag nopan"
        role="group"
        aria-label="Canvas navigation controls"
      >
        <div className="ads-emap-pill-bar ads-emap-pill-bar--compact">
          <button
            type="button"
            className="ads-emap-icon-btn"
            onClick={() => void zoomOut({ duration: 160 })}
            aria-label="Zoom out"
            title="Zoom out"
          >
            <AdsIcon name="minus" size="small" />
          </button>
          <button
            type="button"
            className="ads-emap-pill-btn"
            onClick={() => void fitView({ padding: 0.1, maxZoom: 1, duration: 200 })}
            title="Fit graph to screen"
          >
            <AdsIcon name="fit-screen" size="small" />
            <span>Fit</span>
          </button>
          <button
            type="button"
            className="ads-emap-icon-btn"
            onClick={() => void zoomIn({ duration: 160 })}
            aria-label="Zoom in"
            title="Zoom in"
          >
            <AdsIcon name="plus" size="small" />
          </button>
          <span className="ads-emap-pill-divider" aria-hidden="true" />
          <button
            type="button"
            className="ads-emap-pill-btn"
            onClick={handleResetView}
            title="Reset view, filters, and collapsed overview"
          >
            Reset
          </button>
          <span className="ads-emap-pill-divider" aria-hidden="true" />
          <button
            type="button"
            className={`ads-emap-pill-btn${
              isLegendOpen ? ' ads-emap-pill-btn--active' : ''
            }`}
            aria-expanded={isLegendOpen}
            onClick={() => setIsLegendOpen((prev) => !prev)}
            title="Toggle edge legend"
          >
            Legend
          </button>
        </div>

        {isLegendOpen && (
          <div className="ads-emap-legend-popover" role="region" aria-label="Edge and status legend">
            <span className="ads-emap-legend__item">
              <span className="ads-emap-legend__line ads-emap-legend__line--solid" />
              Persisted link
            </span>
            <span className="ads-emap-legend__item">
              <span className="ads-emap-legend__line ads-emap-legend__line--dashed" />
              Suggested / planned / dependency
            </span>
            <span className="ads-emap-legend__item">
              <span className="ads-emap-legend__line ads-emap-legend__line--warning" />
              Stale / review / gap
            </span>
            <span className="ads-emap-legend__item">
              <AdsIcon name="warning" size="small" />
              Coverage or freshness flag
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export const PrdExecutionMapSection: React.FC<PrdExecutionMapSectionProps> = ({
  pageId,
  isActive,
  refreshSignature,
  sources,
  onNavigateSection,
  onOpenExternalUrl,
}) => {
  const {
    graph,
    isLoading,
    isRefreshing,
    error,
    lastRefreshedAt,
    refreshGraph,
    dismissError,
  } = usePrdExecutionGraph({ pageId, isActive, refreshSignature });

  const [expandedGroups, setExpandedGroups] =
    useState<ExpandedGroupsMap>(DEFAULT_EXPANDED_GROUPS);
  const [filters, setFilters] = useState<ExecutionMapFilters>(
    DEFAULT_EXECUTION_MAP_FILTERS,
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);

  // Preserve selection across refreshes only when the selected node/group still exists.
  useEffect(() => {
    if (!graph || !selectedNodeId) {
      return;
    }
    const existsAsNode = graph.nodes.some((n) => n.id === selectedNodeId);
    const existsAsGroup = graph.groups.some(
      (g) => getGroupNodeId(g.id) === selectedNodeId,
    );
    if (!existsAsNode && !existsAsGroup) {
      setSelectedNodeId(null);
      setIsInspectorOpen(false);
    }
  }, [graph, selectedNodeId]);

  const handleSelectNode = useCallback(
    (nodeId: string | null, options?: { openInspector?: boolean }) => {
      setSelectedNodeId(nodeId);
      if (nodeId && options?.openInspector !== false) {
        setIsInspectorOpen(true);
      } else if (!nodeId && options?.openInspector === false) {
        setIsInspectorOpen(false);
      }
    },
    [],
  );

  return (
    <section className="ads-emap-page" aria-labelledby="emap-page-title">
      <header className="ads-emap-topbar">
        <div className="ads-emap-topbar__left">
          <h1 id="emap-page-title" className="ads-emap-topbar__title">
            PRD Execution Map
          </h1>
          {sources.page && (
            <div className="ads-emap-topbar__meta">
              <span className="ads-emap-topbar__sep" aria-hidden="true">·</span>
              <span className="ads-emap-topbar__prd" title={sources.page.title}>
                {sources.page.title}
              </span>
              <span className="ads-emap-topbar__ver">v{sources.page.version.number}</span>
            </div>
          )}
        </div>

        <div className="ads-emap-topbar__right">
          {lastRefreshedAt && (
            <span className="ads-emap-refreshed-at">
              Updated {formatTimestamp(lastRefreshedAt)}
            </span>
          )}
          {sources.page?.webUrl && (
            <AdsButton
              appearance="subtle"
              spacing="compact"
              iconAfter="external-link"
              onClick={() => onOpenExternalUrl(sources.page!.webUrl!)}
            >
              Open PRD
            </AdsButton>
          )}
          <AdsButton
            appearance="default"
            spacing="compact"
            iconBefore="refresh"
            isLoading={isRefreshing || isLoading}
            onClick={() => void refreshGraph()}
            disabled={!pageId}
          >
            Refresh
          </AdsButton>
        </div>
      </header>

      {error && (
        <AdsSectionMessage
          appearance="error"
          title={
            graph
              ? 'Could not refresh PRD Execution Map'
              : 'Unable to load PRD Execution Map'
          }
          onDismiss={graph ? dismissError : undefined}
          actions={
            <AdsButton
              appearance="default"
              spacing="compact"
              onClick={() => void refreshGraph()}
            >
              Retry
            </AdsButton>
          }
        >
          {error.message}
          {graph ? ' Showing the last successfully loaded graph.' : ''}
        </AdsSectionMessage>
      )}

      {isLoading && !graph && (
        <AdsSectionSkeleton
          rows={5}
          label="Assembling PRD Execution Map from persisted workspace records..."
        />
      )}

      {!isLoading && !graph && !error && (
        <section className="ads-surface">
          <AdsEmptyState
            icon="network"
            heading="Select a Confluence PRD"
            description="Open a Confluence PRD workspace to visualize its requirements, intelligence findings, specifications, publications, and Jira execution."
          />
        </section>
      )}

      {graph && !graph.hasAnalysis && !graph.isPartial && (
        <section className="ads-surface">
          <AdsEmptyState
            icon="network"
            heading="PRD analysis required before building the Execution Map"
            description="Extract structured requirements from this Confluence PRD first so the map can trace requirements through intelligence findings, team specifications, publications, and Jira execution."
            primaryAction={
              <AdsButton
                appearance="primary"
                onClick={() => onNavigateSection('requirements')}
              >
                Go to Requirements Analysis
              </AdsButton>
            }
          />
        </section>
      )}

      {graph && (graph.hasAnalysis || graph.isPartial) && (
        <>
          {(graph.isPartial ||
            graph.sourceImpact.hasSourceChanges ||
            (!graph.hasAnyTeamSpec && graph.stageHealth.specifications !== 'unavailable') ||
            (!graph.hasJiraProject &&
              graph.hasAnyTeamSpec &&
              graph.stageHealth.jira !== 'unavailable')) && (
            <div className="ads-emap-alerts">
              {graph.isPartial && (
                <AdsSectionMessage
                  appearance="warning"
                  title="Partial map data loaded"
                  actions={
                    <AdsButton
                      appearance="default"
                      spacing="compact"
                      onClick={() => void refreshGraph()}
                    >
                      Retry
                    </AdsButton>
                  }
                >
                  Some stages are marked <strong>Unavailable</strong>:{' '}
                  {graph.unavailableStages.map((s) => s.key).join(', ')}.
                </AdsSectionMessage>
              )}

              {graph.sourceImpact.hasSourceChanges && (
                <AdsSectionMessage
                  appearance="warning"
                  title="Source PRD or specifications changed"
                  actions={
                    <AdsButton
                      appearance="default"
                      spacing="compact"
                      onClick={() =>
                        onNavigateSection('jira', { jiraSubTab: 'change-impact' })
                      }
                    >
                      Review impact
                    </AdsButton>
                  }
                >
                  {graph.sourceImpact.sourceChanges[0]?.description ??
                    'Downstream items require manual review.'}{' '}
                  {graph.sourceImpact.affectedRequirementIds.length > 0 &&
                    `${graph.sourceImpact.affectedRequirementIds.length} requirement(s) flagged.`}
                </AdsSectionMessage>
              )}

              {!graph.hasAnyTeamSpec && graph.stageHealth.specifications !== 'unavailable' && (
                <AdsSectionMessage
                  appearance="information"
                  title="Team specifications not generated yet"
                  actions={
                    <AdsButton
                      appearance="default"
                      spacing="compact"
                      onClick={() => onNavigateSection('team-lenses')}
                    >
                      Open Team Lenses
                    </AdsButton>
                  }
                >
                  Showing available requirements and findings. Generate specs to populate Stage 4+.
                </AdsSectionMessage>
              )}

              {!graph.hasJiraProject &&
                graph.hasAnyTeamSpec &&
                graph.stageHealth.jira !== 'unavailable' && (
                  <AdsSectionMessage
                    appearance="information"
                    title="Jira integration not configured"
                    actions={
                      <AdsButton
                        appearance="default"
                        spacing="compact"
                        onClick={() => onNavigateSection('jira')}
                      >
                        Configure Jira
                      </AdsButton>
                    }
                  >
                    Connect a Jira project to trace execution items in Stage 6.
                  </AdsSectionMessage>
                )}
            </div>
          )}

          <ReactFlowProvider>
            <ExecutionMapCanvasInner
              graph={graph}
              sources={sources}
              expandedGroups={expandedGroups}
              filters={filters}
              selectedNodeId={selectedNodeId}
              isInspectorOpen={isInspectorOpen}
              onChangeExpandedGroups={setExpandedGroups}
              onChangeFilters={setFilters}
              onSelectNode={handleSelectNode}
              onSetInspectorOpen={setIsInspectorOpen}
              onNavigateSection={onNavigateSection}
              onOpenExternalUrl={onOpenExternalUrl}
            />
          </ReactFlowProvider>
        </>
      )}
    </section>
  );
};
