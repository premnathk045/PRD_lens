import React, { useMemo } from 'react';
import type {
  ConfluencePageData,
  ConfluencePublicationRecord,
  DeliveryPlanDocument,
  DesignSpecSectionKey,
  EngineeringSpecItemBase,
  EngineeringSpecSectionKey,
  ExecutionGraphGroup,
  ExecutionGraphGroupId,
  ExecutionGraphNode,
  ExecutionGraphNodeTone,
  JiraTraceabilitySnapshot,
  PrdExecutionGraph,
  QaSpecSectionKey,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredJiraChangeImpactSnapshot,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
  TeamLensId,
  WorkspaceSectionId,
} from '../../types';
import type { JiraSubTabId } from '../JiraDeliverySection';
import {
  parseGroupNodeId,
  type HighlightedNeighborhood,
} from '../../utils/executionMapViewModel';
import {
  formatTimestamp,
  getClassificationPresentation,
  getClarificationStatusPresentation,
  getFindingStatusPresentation,
  getSeverityPresentation,
} from '../../utils/statusPresentation';
import type { RequirementJiraCoverageState } from '../../types';

const JIRA_COVERAGE_META: Record<
  RequirementJiraCoverageState,
  { label: string; appearance: AdsLozengeAppearance }
> = {
  mapped: { label: 'Mapped to Jira', appearance: 'success' },
  partially_mapped: { label: 'Partially mapped', appearance: 'inprogress' },
  needs_review: { label: 'Needs review', appearance: 'moved' },
  not_mapped: { label: 'Not mapped', appearance: 'default' },
};
import { AdsButton, AdsDisclosure, AdsIcon, AdsLozenge, type AdsLozengeAppearance } from '../ads';

export interface WorkspaceDetailSources {
  page: ConfluencePageData | null;
  analysis: StoredPrdAnalysis | null;
  intelligence: StoredRequirementsIntelligence | null;
  engineeringSpec: StoredEngineeringSpecification | null;
  designSpec: StoredDesignSpecification | null;
  qaSpec: StoredQaSpecification | null;
  engPublication: ConfluencePublicationRecord | null;
  designPublication: ConfluencePublicationRecord | null;
  qaPublication: ConfluencePublicationRecord | null;
  deliveryPlan: DeliveryPlanDocument | null;
  traceability: JiraTraceabilitySnapshot | null;
  impactSnapshot: StoredJiraChangeImpactSnapshot | null;
}

export interface ExecutionMapDetailPanelProps {
  graph: PrdExecutionGraph;
  selectedNodeId: string | null;
  highlight: HighlightedNeighborhood;
  sources: WorkspaceDetailSources;
  onCollapse: () => void;
  onClearSelection: () => void;
  onSelectNode: (nodeId: string) => void;
  onToggleGroup: (groupId: ExecutionGraphGroupId) => void;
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

function toneToAppearance(tone: ExecutionGraphNodeTone): AdsLozengeAppearance {
  switch (tone) {
    case 'success':
      return 'success';
    case 'info':
      return 'inprogress';
    case 'warning':
      return 'moved';
    case 'danger':
      return 'removed';
    case 'discovery':
      return 'new';
    default:
      return 'default';
  }
}

function findSpecItemInRecord(
  sources: WorkspaceDetailSources,
  lens: TeamLensId,
  itemId: string,
  sectionKey?: string,
): EngineeringSpecItemBase | null {
  if (lens === 'engineering' && sources.engineeringSpec) {
    const doc = sources.engineeringSpec.editedSpecification;
    const keys = sectionKey
      ? [sectionKey as EngineeringSpecSectionKey]
      : (Object.keys(doc) as EngineeringSpecSectionKey[]);
    for (const k of keys) {
      const list = doc[k];
      if (Array.isArray(list)) {
        const match = (list as EngineeringSpecItemBase[]).find(
          (i) => i && typeof i === 'object' && 'id' in i && i.id === itemId,
        );
        if (match) {
          return match;
        }
      }
    }
  } else if (lens === 'design' && sources.designSpec) {
    const doc = sources.designSpec.editedSpecification;
    const keys = sectionKey
      ? [sectionKey as DesignSpecSectionKey]
      : (Object.keys(doc) as DesignSpecSectionKey[]);
    for (const k of keys) {
      const list = doc[k];
      if (Array.isArray(list)) {
        const match = (list as EngineeringSpecItemBase[]).find(
          (i) => i && typeof i === 'object' && 'id' in i && i.id === itemId,
        );
        if (match) {
          return match;
        }
      }
    }
  } else if (lens === 'qa' && sources.qaSpec) {
    const doc = sources.qaSpec.editedSpecification;
    const keys = sectionKey
      ? [sectionKey as QaSpecSectionKey]
      : (Object.keys(doc) as QaSpecSectionKey[]);
    for (const k of keys) {
      const list = doc[k];
      if (Array.isArray(list)) {
        const match = (list as EngineeringSpecItemBase[]).find(
          (i) => i && typeof i === 'object' && 'id' in i && i.id === itemId,
        );
        if (match) {
          return match;
        }
      }
    }
  }
  return null;
}

function getPublicationForLens(
  sources: WorkspaceDetailSources,
  lens: TeamLensId,
): ConfluencePublicationRecord | null {
  if (lens === 'engineering') {
    return sources.engPublication;
  }
  if (lens === 'design') {
    return sources.designPublication;
  }
  return sources.qaPublication;
}

const NodeChipList: React.FC<{
  title: string;
  items: ExecutionGraphNode[];
  emptyText?: string;
  onSelectNode: (id: string) => void;
}> = ({ title, items, emptyText, onSelectNode }) => {
  if (items.length === 0 && !emptyText) {
    return null;
  }
  return (
    <div className="ads-emap-detail__section">
      <div className="ads-emap-detail__section-title">
        <span>{title}</span>
        <span className="ads-emap-detail__count">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="ads-emap-detail__muted">{emptyText}</p>
      ) : (
        <ul className="ads-emap-detail__link-list">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="ads-emap-detail__link-item"
                onClick={() => onSelectNode(item.id)}
              >
                <span className="ads-emap-detail__link-main">
                  {item.code && (
                    <code className="ads-emap-detail__link-code">{item.code}</code>
                  )}
                  <span className="ads-emap-detail__link-title">{item.title}</span>
                </span>
                <AdsLozenge appearance={toneToAppearance(item.statusTone)}>
                  {item.statusLabel}
                </AdsLozenge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export const ExecutionMapDetailPanel: React.FC<ExecutionMapDetailPanelProps> = ({
  graph,
  selectedNodeId,
  highlight,
  sources,
  onCollapse,
  onClearSelection,
  onSelectNode,
  onToggleGroup,
  onNavigateSection,
  onOpenExternalUrl,
}) => {
  const nodeById = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes],
  );
  const groupById = useMemo(
    () => new Map(graph.groups.map((g) => [g.id, g])),
    [graph.groups],
  );

  const selectedGroup: ExecutionGraphGroup | null = useMemo(() => {
    if (!selectedNodeId) {
      return null;
    }
    const gid = parseGroupNodeId(selectedNodeId);
    return gid ? groupById.get(gid) ?? null : null;
  }, [selectedNodeId, groupById]);

  const selectedNode: ExecutionGraphNode | null = useMemo(() => {
    if (!selectedNodeId || selectedGroup) {
      return null;
    }
    return nodeById.get(selectedNodeId) ?? null;
  }, [selectedNodeId, selectedGroup, nodeById]);

  const connected = useMemo(() => {
    if (!selectedNode) {
      return {
        upstream: [] as ExecutionGraphNode[],
        downstream: [] as ExecutionGraphNode[],
        findings: [] as ExecutionGraphNode[],
        clarifications: [] as ExecutionGraphNode[],
        engSpecs: [] as ExecutionGraphNode[],
        designSpecs: [] as ExecutionGraphNode[],
        qaSpecs: [] as ExecutionGraphNode[],
        jiraItems: [] as ExecutionGraphNode[],
      };
    }

    const upstreamIds = new Set<string>();
    const downstreamIds = new Set<string>();
    for (const edge of graph.edges) {
      if (edge.target === selectedNode.id) {
        upstreamIds.add(edge.source);
      }
      if (edge.source === selectedNode.id) {
        downstreamIds.add(edge.target);
      }
    }

    const upstream = Array.from(upstreamIds)
      .map((id) => nodeById.get(id))
      .filter((n): n is ExecutionGraphNode => Boolean(n));
    const downstream = Array.from(downstreamIds)
      .map((id) => nodeById.get(id))
      .filter((n): n is ExecutionGraphNode => Boolean(n));

    const allLinked = [...upstream, ...downstream];
    return {
      upstream,
      downstream,
      findings: allLinked.filter((n) => n.nodeType === 'finding'),
      clarifications: allLinked.filter((n) => n.nodeType === 'clarification'),
      engSpecs: allLinked.filter(
        (n) => n.nodeType === 'spec_item' && n.lens === 'engineering',
      ),
      designSpecs: allLinked.filter(
        (n) => n.nodeType === 'spec_item' && n.lens === 'design',
      ),
      qaSpecs: allLinked.filter(
        (n) => n.nodeType === 'spec_item' && n.lens === 'qa',
      ),
      jiraItems: allLinked.filter((n) => n.nodeType === 'jira_item'),
    };
  }, [selectedNode, graph.edges, nodeById]);

  if (!selectedNode && !selectedGroup) {
    return (
      <aside className="ads-emap-detail ads-emap-detail--overlay nodrag nopan" aria-label="Inspect traceability">
        <div className="ads-emap-detail__header">
          <div>
            <span className="ads-emap-detail__eyebrow">Traceability</span>
            <h3 className="ads-emap-detail__title">Inspect Traceability</h3>
          </div>
          <AdsButton
            appearance="subtle"
            spacing="compact"
            iconBefore="close"
            onClick={onCollapse}
            aria-label="Collapse inspector panel"
            title="Collapse inspector"
          />
        </div>
        <div className="ads-emap-detail__empty">
          <p>
            Select any node or stage group on the canvas to highlight its upstream
            and downstream paths and inspect persisted details.
          </p>
          <AdsDisclosure title="Traceability scope & model notes" defaultOpen={false}>
            <ul className="ads-emap-detail__notes-list">
              {graph.unrepresentableRelationships.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </AdsDisclosure>
        </div>
      </aside>
    );
  }

  if (selectedGroup) {
    const members = selectedGroup.memberIds
      .map((id) => nodeById.get(id))
      .filter((n): n is ExecutionGraphNode => Boolean(n));
    const lensPub = selectedGroup.lens
      ? getPublicationForLens(sources, selectedGroup.lens)
      : null;

    return (
      <aside className="ads-emap-detail ads-emap-detail--overlay nodrag nopan" aria-label={`${selectedGroup.title} details`}>
        <div className="ads-emap-detail__header">
          <div>
            <span className="ads-emap-detail__eyebrow">Stage group</span>
            <h3 className="ads-emap-detail__title">{selectedGroup.title}</h3>
          </div>
          <div className="ads-emap-detail__header-btns">
            <AdsButton
              appearance="subtle"
              spacing="compact"
              onClick={onClearSelection}
              title="Clear selection"
            >
              Clear
            </AdsButton>
            <AdsButton
              appearance="subtle"
              spacing="compact"
              iconBefore="close"
              onClick={onCollapse}
              aria-label="Collapse inspector panel"
              title="Hide panel (keeps node selected)"
            />
          </div>
        </div>

        <div className="ads-emap-detail__body">
          <div className="ads-emap-detail__meta-row">
            <AdsLozenge
              appearance={
                selectedGroup.stageHealth === 'unavailable'
                  ? 'removed'
                  : selectedGroup.isStale
                    ? 'moved'
                    : selectedGroup.reviewStatus === 'approved'
                      ? 'success'
                      : 'default'
              }
            >
              {selectedGroup.stageHealth === 'unavailable'
                ? 'Unavailable'
                : selectedGroup.isStale
                  ? 'Stale'
                  : selectedGroup.reviewStatus
                    ? selectedGroup.reviewStatus.replace(/_/g, ' ')
                    : `${selectedGroup.totalCount} records`}
            </AdsLozenge>
            {selectedGroup.warningCount > 0 && (
              <AdsLozenge appearance="moved">
                {selectedGroup.warningCount} flagged
              </AdsLozenge>
            )}
          </div>

          <p className="ads-emap-detail__text">
            {selectedGroup.stageHealth === 'ready'
              ? selectedGroup.subtitle ??
                `Contains ${selectedGroup.totalCount} persisted record(s).`
              : selectedGroup.emptyReason ?? 'No records available in this stage.'}
          </p>

          <div className="ads-emap-detail__actions">
            {selectedGroup.totalCount > 0 && (
              <AdsButton
                appearance="primary"
                spacing="compact"
                onClick={() => onToggleGroup(selectedGroup.id)}
              >
                Toggle group expansion
              </AdsButton>
            )}
            {selectedGroup.lens && (
              <AdsButton
                appearance="default"
                spacing="compact"
                onClick={() =>
                  onNavigateSection('team-lenses', {
                    teamLens: selectedGroup.lens,
                  })
                }
              >
                Open {selectedGroup.lens} lens
              </AdsButton>
            )}
            {selectedGroup.id === 'jira' && (
              <AdsButton
                appearance="default"
                spacing="compact"
                onClick={() =>
                  onNavigateSection('jira', {
                    jiraSubTab: graph.sourceImpact.hasSourceChanges
                      ? 'change-impact'
                      : 'traceability',
                  })
                }
              >
                Open Jira workspace
              </AdsButton>
            )}
            {lensPub?.publishedPageUrl && (
              <AdsButton
                appearance="default"
                spacing="compact"
                iconAfter="external-link"
                onClick={() => onOpenExternalUrl(lensPub.publishedPageUrl!)}
              >
                Open published page
              </AdsButton>
            )}
          </div>

          <NodeChipList
            title="Records in this group"
            items={members.slice(0, 40)}
            emptyText={selectedGroup.emptyReason}
            onSelectNode={onSelectNode}
          />
          {members.length > 40 && (
            <p className="ads-emap-detail__muted">
              Showing first 40 of {members.length}. Expand this group or use Search to locate specific items.
            </p>
          )}
        </div>
      </aside>
    );
  }

  const node = selectedNode!;
  const rawReq =
    node.nodeType === 'requirement' && node.targetRefId
      ? sources.analysis?.extraction.requirements.find(
          (r) => r.id === node.targetRefId,
        ) ?? null
      : null;
  const rawFinding =
    node.nodeType === 'finding' && node.targetRefId
      ? sources.intelligence?.findings.find((f) => f.id === node.targetRefId) ?? null
      : null;
  const rawSpecItem =
    node.nodeType === 'spec_item' && node.lens && node.targetRefId
      ? findSpecItemInRecord(sources, node.lens, node.targetRefId, node.specSectionKey)
      : null;
  const rawClarification =
    node.nodeType === 'clarification' && node.lens && node.targetRefId
      ? (node.lens === 'engineering'
          ? sources.engineeringSpec
          : node.lens === 'design'
            ? sources.designSpec
            : sources.qaSpec
        )?.clarifications.find((c) => c.id === node.targetRefId) ?? null
      : null;
  const rawPublication =
    node.nodeType === 'publication' && node.lens
      ? getPublicationForLens(sources, node.lens)
      : null;
  const rawWorkItem =
    node.nodeType === 'jira_item' && sources.deliveryPlan && node.deliveryPlanId === sources.deliveryPlan.deliveryPlanId
      ? sources.deliveryPlan.workItems.find(
          (w) =>
            (node.jiraIssueKey && w.jiraIssueKey === node.jiraIssueKey) ||
            w.workItemId === node.targetRefId,
        ) ?? null
      : null;
  const rawProposal =
    node.nodeType === 'jira_item' && node.jiraIssueKey && sources.impactSnapshot
      ? sources.impactSnapshot.proposals.find(
          (p) => p.jiraIssueKey === node.jiraIssueKey,
        ) ?? null
      : null;

  const publishedPagesForReq =
    node.nodeType === 'requirement'
      ? (['engineering', 'design', 'qa'] as TeamLensId[])
          .map((lens) => {
            const hasLensItem =
              (lens === 'engineering' && connected.engSpecs.length > 0) ||
              (lens === 'design' && connected.designSpecs.length > 0) ||
              (lens === 'qa' && connected.qaSpecs.length > 0);
            const pub = getPublicationForLens(sources, lens);
            return hasLensItem && pub?.publishedPageId ? pub : null;
          })
          .filter((p): p is ConfluencePublicationRecord => Boolean(p))
      : [];

  return (
    <aside className="ads-emap-detail ads-emap-detail--overlay nodrag nopan" aria-label={`${node.title} details`}>
      <div className="ads-emap-detail__header">
        <div>
          <span className="ads-emap-detail__eyebrow">
            {node.code ? `${node.nodeType.replace(/_/g, ' ')} · ${node.code}` : node.nodeType.replace(/_/g, ' ')}
          </span>
          <h3 className="ads-emap-detail__title">{node.title}</h3>
        </div>
        <div className="ads-emap-detail__header-btns">
          <AdsButton
            appearance="subtle"
            spacing="compact"
            onClick={onClearSelection}
            title="Clear selection"
          >
            Clear
          </AdsButton>
          <AdsButton
            appearance="subtle"
            spacing="compact"
            iconBefore="close"
            onClick={onCollapse}
            aria-label="Collapse inspector panel"
            title="Hide panel (keeps node selected)"
          />
        </div>
      </div>

      <div className="ads-emap-detail__body">
        <div className="ads-emap-detail__meta-row">
          <AdsLozenge appearance={toneToAppearance(node.statusTone)}>
            {node.statusLabel}
          </AdsLozenge>
          {node.severity && (
            <AdsLozenge appearance={getSeverityPresentation(node.severity).appearance}>
              {getSeverityPresentation(node.severity).label} severity
            </AdsLozenge>
          )}
          {node.findingStatus && (
            <AdsLozenge
              appearance={getFindingStatusPresentation(node.findingStatus).appearance}
            >
              {getFindingStatusPresentation(node.findingStatus).label}
            </AdsLozenge>
          )}
          {node.clarificationStatus && (
            <AdsLozenge
              appearance={
                getClarificationStatusPresentation(node.clarificationStatus)
                  .appearance
              }
            >
              {getClarificationStatusPresentation(node.clarificationStatus).label}
            </AdsLozenge>
          )}
          {node.jiraCoverageState && (
            <AdsLozenge
              appearance={JIRA_COVERAGE_META[node.jiraCoverageState].appearance}
            >
              {JIRA_COVERAGE_META[node.jiraCoverageState].label}
            </AdsLozenge>
          )}
          {node.evidenceClassification && (
            <AdsLozenge
              appearance={
                getClassificationPresentation(node.evidenceClassification)
                  .appearance
              }
            >
              {getClassificationPresentation(node.evidenceClassification).label}
            </AdsLozenge>
          )}
        </div>

        <div className="ads-emap-detail__path-summary">
          <span>{highlight.upstreamPathIds.size} upstream</span>
          <span>·</span>
          <span>{highlight.downstreamPathIds.size} downstream</span>
          {node.updatedAt && (
            <>
              <span>·</span>
              <span>{formatTimestamp(node.updatedAt)}</span>
            </>
          )}
        </div>

        {node.coverageWarnings.length > 0 && (
          <div className="ads-emap-detail__warnings" role="status">
            {node.coverageWarnings.map((warning) => (
              <div key={warning} className="ads-emap-detail__warning-item">
                <AdsIcon name="warning" size="small" />
                <span>{warning}</span>
              </div>
            ))}
          </div>
        )}

        <div className="ads-emap-detail__actions">
          {node.nodeType === 'prd' && node.externalUrl && (
            <AdsButton
              appearance="primary"
              spacing="compact"
              iconAfter="external-link"
              onClick={() => onOpenExternalUrl(node.externalUrl!)}
            >
              Open Source PRD
            </AdsButton>
          )}
          {node.nodeType === 'prd' && (
            <AdsButton
              appearance="default"
              spacing="compact"
              onClick={() => onNavigateSection('current-prd')}
            >
              View in workspace
            </AdsButton>
          )}
          {node.nodeType === 'requirement' && (
            <>
              <AdsButton
                appearance="primary"
                spacing="compact"
                onClick={() =>
                  onNavigateSection('requirements', {
                    requirementId: node.targetRefId,
                  })
                }
              >
                Open Requirement
              </AdsButton>
              {sources.page?.webUrl && (
                <AdsButton
                  appearance="default"
                  spacing="compact"
                  iconAfter="external-link"
                  onClick={() => onOpenExternalUrl(sources.page!.webUrl!)}
                >
                  Open Source PRD
                </AdsButton>
              )}
            </>
          )}
          {node.nodeType === 'finding' && (
            <AdsButton
              appearance="primary"
              spacing="compact"
              onClick={() =>
                onNavigateSection('intelligence', {
                  findingId: node.targetRefId,
                })
              }
            >
              Open Intelligence Finding
            </AdsButton>
          )}
          {(node.nodeType === 'spec_item' || node.nodeType === 'clarification') &&
            node.lens && (
              <AdsButton
                appearance="primary"
                spacing="compact"
                onClick={() =>
                  onNavigateSection('team-lenses', {
                    teamLens: node.lens,
                  })
                }
              >
                Open {node.lens} Specification
              </AdsButton>
            )}
          {node.nodeType === 'publication' && (
            <>
              {node.externalUrl && (
                <AdsButton
                  appearance="primary"
                  spacing="compact"
                  iconAfter="external-link"
                  onClick={() => onOpenExternalUrl(node.externalUrl!)}
                >
                  Open Confluence Publication
                </AdsButton>
              )}
              <AdsButton
                appearance="default"
                spacing="compact"
                onClick={() => onNavigateSection('publications')}
              >
                Open Publications
              </AdsButton>
            </>
          )}
          {node.nodeType === 'jira_item' && (
            <>
              {node.externalUrl && (
                <AdsButton
                  appearance="primary"
                  spacing="compact"
                  iconAfter="external-link"
                  onClick={() => onOpenExternalUrl(node.externalUrl!)}
                >
                  Open Jira Issue
                </AdsButton>
              )}
              <AdsButton
                appearance="default"
                spacing="compact"
                onClick={() =>
                  onNavigateSection('jira', {
                    jiraSubTab: node.targetSubTab ?? 'traceability',
                  })
                }
              >
                Open in Jira tab
              </AdsButton>
            </>
          )}
        </div>

        {/* Full object-specific details */}
        {rawReq && (
          <>
            <div className="ads-emap-detail__section">
              <div className="ads-emap-detail__section-title">Description</div>
              <p className="ads-emap-detail__text">{rawReq.description}</p>
            </div>
            <div className="ads-emap-detail__section">
              <div className="ads-emap-detail__section-title">
                Original PRD source reference
              </div>
              {rawReq.sourceEvidence.section && (
                <div className="ads-emap-detail__kv">
                  <span>Section:</span>
                  <span>{rawReq.sourceEvidence.section}</span>
                </div>
              )}
              <blockquote className="ads-emap-detail__quote">
                {rawReq.sourceEvidence.quote}
              </blockquote>
            </div>
            <div className="ads-emap-detail__kv-grid">
              <div>
                <span className="ads-emap-detail__kv-label">Category</span>
                <span>{rawReq.type.replace(/_/g, ' ')}</span>
              </div>
              <div>
                <span className="ads-emap-detail__kv-label">Priority</span>
                <span>{rawReq.priority}</span>
              </div>
              <div>
                <span className="ads-emap-detail__kv-label">Confidence</span>
                <span>{rawReq.confidence}</span>
              </div>
              <div>
                <span className="ads-emap-detail__kv-label">Extraction</span>
                <span>{rawReq.evidenceClassification}</span>
              </div>
            </div>
          </>
        )}

        {rawFinding && (
          <>
            <div className="ads-emap-detail__section">
              <div className="ads-emap-detail__section-title">Finding</div>
              <p className="ads-emap-detail__text">{rawFinding.description}</p>
            </div>
            <div className="ads-emap-detail__section">
              <div className="ads-emap-detail__section-title">Why it matters</div>
              <p className="ads-emap-detail__text">{rawFinding.whyItMatters}</p>
            </div>
            <div className="ads-emap-detail__section">
              <div className="ads-emap-detail__section-title">Recommendation</div>
              <p className="ads-emap-detail__text">{rawFinding.recommendation}</p>
            </div>
            {rawFinding.clarificationQuestion && (
              <div className="ads-emap-detail__section">
                <div className="ads-emap-detail__section-title">
                  Clarification question
                </div>
                <p className="ads-emap-detail__text">
                  {rawFinding.clarificationQuestion}
                </p>
              </div>
            )}
            {rawFinding.resolutionNote && (
              <div className="ads-emap-detail__section">
                <div className="ads-emap-detail__section-title">Resolution note</div>
                <p className="ads-emap-detail__text">{rawFinding.resolutionNote}</p>
              </div>
            )}
          </>
        )}

        {rawClarification && (
          <>
            <div className="ads-emap-detail__section">
              <div className="ads-emap-detail__section-title">Question</div>
              <p className="ads-emap-detail__text">{rawClarification.question}</p>
            </div>
            <div className="ads-emap-detail__section">
              <div className="ads-emap-detail__section-title">Answer</div>
              <p className="ads-emap-detail__text">
                {rawClarification.answer || 'No answer recorded yet.'}
              </p>
            </div>
          </>
        )}

        {rawSpecItem && (
          <>
            <div className="ads-emap-detail__section">
              <div className="ads-emap-detail__section-title">Specification</div>
              <p className="ads-emap-detail__text">{rawSpecItem.description}</p>
            </div>
            {rawSpecItem.rationale && (
              <div className="ads-emap-detail__section">
                <div className="ads-emap-detail__section-title">Rationale</div>
                <p className="ads-emap-detail__text">{rawSpecItem.rationale}</p>
              </div>
            )}
            {rawSpecItem.sourceEvidence.length > 0 && (
              <AdsDisclosure
                title={`Source evidence (${rawSpecItem.sourceEvidence.length})`}
                defaultOpen={false}
              >
                {rawSpecItem.sourceEvidence.map((ev, i) => (
                  <blockquote key={i} className="ads-emap-detail__quote">
                    {ev.quote}
                  </blockquote>
                ))}
              </AdsDisclosure>
            )}
          </>
        )}

        {rawPublication && (
          <div className="ads-emap-detail__kv-grid">
            <div>
              <span className="ads-emap-detail__kv-label">Source PRD version</span>
              <span>v{rawPublication.sourcePageVersion}</span>
            </div>
            <div>
              <span className="ads-emap-detail__kv-label">Published version</span>
              <span>
                {rawPublication.publishedPageVersion
                  ? `v${rawPublication.publishedPageVersion}`
                  : '—'}
              </span>
            </div>
            <div>
              <span className="ads-emap-detail__kv-label">Spec publish rev</span>
              <span>#{rawPublication.specificationVersion}</span>
            </div>
            <div>
              <span className="ads-emap-detail__kv-label">Status</span>
              <span>{node.statusLabel}</span>
            </div>
          </div>
        )}

        {node.nodeType === 'jira_item' && (
          <>
            <div className="ads-emap-detail__kv-grid">
              <div>
                <span className="ads-emap-detail__kv-label">Issue type</span>
                <span>{node.jiraIssueTypeName ?? '—'}</span>
              </div>
              <div>
                <span className="ads-emap-detail__kv-label">Jira status</span>
                <span>{node.jiraStatus ?? node.statusLabel}</span>
              </div>
              <div>
                <span className="ads-emap-detail__kv-label">Assignee</span>
                <span>{node.jiraAssignee ?? 'Unassigned'}</span>
              </div>
              <div>
                <span className="ads-emap-detail__kv-label">Priority</span>
                <span>{node.jiraPriority ?? '—'}</span>
              </div>
            </div>
            {rawWorkItem && (
              <div className="ads-emap-detail__section">
                <div className="ads-emap-detail__section-title">Summary</div>
                <p className="ads-emap-detail__text">{rawWorkItem.description}</p>
              </div>
            )}
            {rawProposal && (
              <div className="ads-emap-detail__section">
                <div className="ads-emap-detail__section-title">
                  Change-impact proposal ({rawProposal.reviewStatus.replace(/_/g, ' ')})
                </div>
                <p className="ads-emap-detail__text">{rawProposal.whyAffected}</p>
              </div>
            )}
          </>
        )}

        {/* Fallback preview when full record isn't in loaded workspace state */}
        {!rawReq &&
          !rawFinding &&
          !rawClarification &&
          !rawSpecItem &&
          !rawPublication &&
          !rawWorkItem &&
          node.previewText && (
            <div className="ads-emap-detail__section">
              <div className="ads-emap-detail__section-title">Summary</div>
              <p className="ads-emap-detail__text">{node.previewText}</p>
            </div>
          )}

        {/* Relationship sections */}
        {node.nodeType === 'requirement' ? (
          <>
            <NodeChipList
              title="Intelligence findings"
              items={connected.findings}
              emptyText="No linked intelligence findings."
              onSelectNode={onSelectNode}
            />
            <NodeChipList
              title="Clarifications"
              items={connected.clarifications}
              emptyText="No clarifications linked directly."
              onSelectNode={onSelectNode}
            />
            <NodeChipList
              title="Engineering spec items"
              items={connected.engSpecs}
              emptyText={
                sources.engineeringSpec
                  ? 'No Engineering items linked.'
                  : 'Engineering specification not generated.'
              }
              onSelectNode={onSelectNode}
            />
            <NodeChipList
              title="Design spec items"
              items={connected.designSpecs}
              emptyText={
                sources.designSpec
                  ? 'No Design items linked.'
                  : 'Design specification not generated.'
              }
              onSelectNode={onSelectNode}
            />
            <NodeChipList
              title="QA spec items"
              items={connected.qaSpecs}
              emptyText={
                sources.qaSpec
                  ? 'No QA items linked.'
                  : 'QA specification not generated.'
              }
              onSelectNode={onSelectNode}
            />
            {publishedPagesForReq.length > 0 && (
              <div className="ads-emap-detail__section">
                <div className="ads-emap-detail__section-title">
                  <span>Published Confluence specs</span>
                  <span className="ads-emap-detail__count">
                    {publishedPagesForReq.length}
                  </span>
                </div>
                <p className="ads-emap-detail__muted">
                  Publications are linked at the team specification level:
                </p>
                <ul className="ads-emap-detail__link-list">
                  {publishedPagesForReq.map((pub) => (
                    <li key={pub.publicationId}>
                      <button
                        type="button"
                        className="ads-emap-detail__link-item"
                        onClick={() =>
                          pub.publishedPageUrl
                            ? onOpenExternalUrl(pub.publishedPageUrl)
                            : onSelectNode(`pub:${pub.lens}`)
                        }
                      >
                        <span className="ads-emap-detail__link-title">
                          {pub.publishedPageTitle}
                        </span>
                        <AdsIcon name="external-link" size="small" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <NodeChipList
              title="Jira work items"
              items={connected.jiraItems}
              emptyText={
                sources.deliveryPlan
                  ? 'No linked Jira work items.'
                  : 'No Jira delivery plan generated.'
              }
              onSelectNode={onSelectNode}
            />
          </>
        ) : (
          <>
            <NodeChipList
              title="Upstream connections"
              items={connected.upstream}
              onSelectNode={onSelectNode}
            />
            <NodeChipList
              title="Downstream connections"
              items={connected.downstream}
              onSelectNode={onSelectNode}
            />
          </>
        )}
      </div>
    </aside>
  );
};
