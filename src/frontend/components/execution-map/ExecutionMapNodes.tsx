import React from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type {
  ExecutionGraphGroup,
  ExecutionGraphGroupId,
  ExecutionGraphNode,
  ExecutionGraphNodeTone,
  ExecutionGraphNodeType,
} from '../../types';
import {
  getClassificationPresentation,
  getSeverityPresentation,
} from '../../utils/statusPresentation';
import { AdsButton, AdsIcon, AdsLozenge, type AdsIconName, type AdsLozengeAppearance } from '../ads';

export interface StageHeaderNodeData extends Record<string, unknown> {
  label: string;
  subtitle: string;
}
export type StageHeaderFlowNode = Node<StageHeaderNodeData, 'stageHeader'>;

export interface GroupBackdropNodeData extends Record<string, unknown> {
  groupId: ExecutionGraphGroupId;
  lens?: string;
}
export type GroupBackdropFlowNode = Node<GroupBackdropNodeData, 'groupBackdrop'>;

export interface PrdNodeData extends Record<string, unknown> {
  node: ExecutionGraphNode;
  isSelected: boolean;
  isHighlighted: boolean;
  isDimmed: boolean;
  onOpenExternalUrl?: (url: string) => void;
}
export type PrdFlowNode = Node<PrdNodeData, 'prdNode'>;

export interface GroupNodeData extends Record<string, unknown> {
  group: ExecutionGraphGroup;
  isExpanded: boolean;
  visibleMemberCount: number;
  matchedMemberCount: number;
  linkedHiddenCount: number;
  isSelected: boolean;
  isHighlighted: boolean;
  isDimmed: boolean;
  onToggleExpand: (groupId: ExecutionGraphGroupId) => void;
}
export type GroupFlowNode = Node<GroupNodeData, 'groupNode'>;

export interface ItemNodeData extends Record<string, unknown> {
  node: ExecutionGraphNode;
  isSelected: boolean;
  isHighlighted: boolean;
  isDirectNeighbor: boolean;
  isDimmed: boolean;
  onOpenExternalUrl?: (url: string) => void;
}
export type ItemFlowNode = Node<ItemNodeData, 'itemNode'>;

function toneToLozengeAppearance(tone: ExecutionGraphNodeTone): AdsLozengeAppearance {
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

function getNodeTypeIcon(nodeType: ExecutionGraphNodeType): AdsIconName {
  switch (nodeType) {
    case 'prd':
      return 'page';
    case 'requirement':
      return 'list';
    case 'finding':
      return 'discovery';
    case 'clarification':
      return 'sparkle';
    case 'spec_item':
      return 'layers';
    case 'publication':
      return 'publish';
    case 'jira_item':
      return 'check-circle';
    default:
      return 'overview';
  }
}

function getGroupIcon(group: ExecutionGraphGroup): AdsIconName {
  switch (group.id) {
    case 'requirements':
      return 'list';
    case 'intelligence':
      return 'discovery';
    case 'spec-engineering':
      return 'code';
    case 'spec-design':
      return 'sparkle';
    case 'spec-qa':
      return 'shield';
    case 'publications':
      return 'publish';
    case 'jira':
      return 'layers';
  }
}

function getGroupStatusAppearance(group: ExecutionGraphGroup): AdsLozengeAppearance {
  if (group.stageHealth === 'unavailable') {
    return 'removed';
  }
  if (group.isStale) {
    return 'moved';
  }
  if (group.reviewStatus === 'approved' || group.publicationStatus === 'published') {
    return 'success';
  }
  if (group.reviewStatus === 'in_review' || group.publicationStatus === 'publishing') {
    return 'inprogress';
  }
  if (group.publicationStatus === 'update_available') {
    return 'moved';
  }
  if (group.publicationStatus === 'failed') {
    return 'removed';
  }
  return 'default';
}

function getGroupStatusLabel(group: ExecutionGraphGroup): string {
  if (group.stageHealth === 'unavailable') {
    return 'Unavailable';
  }
  if (group.stageHealth === 'empty') {
    return 'Not started';
  }
  if (group.isStale) {
    return 'Stale';
  }
  if (group.reviewStatus === 'approved') {
    return 'Approved';
  }
  if (group.reviewStatus === 'in_review') {
    return 'In review';
  }
  if (group.reviewStatus === 'draft') {
    return 'Draft';
  }
  if (group.publicationStatus === 'published') {
    return 'Published';
  }
  if (group.publicationStatus === 'update_available') {
    return 'Update ready';
  }
  return `${group.totalCount} items`;
}

export const StageHeaderNode: React.FC<NodeProps<StageHeaderFlowNode>> = ({ data }) => (
  <div className="ads-emap-stage-header" aria-hidden="true">
    <span className="ads-emap-stage-header__label">{data.label}</span>
    <span className="ads-emap-stage-header__subtitle">{data.subtitle}</span>
  </div>
);

export const GroupBackdropNode: React.FC<NodeProps<GroupBackdropFlowNode>> = ({
  data,
}) => (
  <div
    className={`ads-emap-group-backdrop${
      data.lens ? ` ads-emap-group-backdrop--${data.lens}` : ''
    }`}
    aria-hidden="true"
  />
);

export const PrdNode: React.FC<NodeProps<PrdFlowNode>> = ({ data }) => {
  const { node, isSelected, isHighlighted, isDimmed, onOpenExternalUrl } = data;
  const classes = [
    'ads-emap-card',
    'ads-emap-card--prd',
    isSelected ? 'ads-emap-card--selected' : '',
    !isSelected && isHighlighted ? 'ads-emap-card--highlighted' : '',
    isDimmed ? 'ads-emap-card--dimmed' : '',
    node.isStale ? 'ads-emap-card--warning' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes}>
      <div className="ads-emap-card__top">
        <span className="ads-emap-card__type">
          <AdsIcon name="page" size="small" />
          <span>Source PRD</span>
        </span>
        <span className="ads-emap-card__code">{node.code}</span>
      </div>
      <div className="ads-emap-card__title" title={node.title}>
        {node.title}
      </div>
      {node.subtitle && (
        <div className="ads-emap-card__subtitle" title={node.subtitle}>
          {node.subtitle}
        </div>
      )}
      <div className="ads-emap-card__footer">
        <AdsLozenge appearance={toneToLozengeAppearance(node.statusTone)}>
          {node.statusLabel}
        </AdsLozenge>
        <span className="ads-emap-card__meta-count">
          {node.counts.downstream ?? 0} req
        </span>
      </div>
      {node.externalUrl && onOpenExternalUrl && (
        <div className="ads-emap-card__actions">
          <button
            type="button"
            className="ads-emap-card__link-btn nodrag nopan"
            onClick={(e) => {
              e.stopPropagation();
              onOpenExternalUrl(node.externalUrl!);
            }}
          >
            <span>Open PRD</span>
            <AdsIcon name="external-link" size="small" />
          </button>
        </div>
      )}
      <Handle type="source" position={Position.Right} className="ads-emap-handle" />
    </div>
  );
};

export const GroupNode: React.FC<NodeProps<GroupFlowNode>> = ({ data }) => {
  const {
    group,
    isExpanded,
    visibleMemberCount,
    matchedMemberCount,
    linkedHiddenCount,
    isSelected,
    isHighlighted,
    isDimmed,
    onToggleExpand,
  } = data;

  const canExpand = visibleMemberCount > 0;
  const classes = [
    'ads-emap-card',
    isExpanded ? 'ads-emap-card--group-header' : 'ads-emap-card--group',
    group.lens ? `ads-emap-card--lens-${group.lens}` : '',
    group.stageHealth === 'unavailable' ? 'ads-emap-card--unavailable' : '',
    group.stageHealth === 'empty' ? 'ads-emap-card--empty' : '',
    group.warningCount > 0 && group.stageHealth === 'ready'
      ? 'ads-emap-card--has-warning'
      : '',
    isSelected ? 'ads-emap-card--selected' : '',
    !isSelected && isHighlighted ? 'ads-emap-card--highlighted' : '',
    isDimmed ? 'ads-emap-card--dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes}>
      <Handle type="target" position={Position.Left} className="ads-emap-handle" />
      {isExpanded ? (
        <div className="ads-emap-group-header-row">
          <div className="ads-emap-group-header-info">
            <span className="ads-emap-card__type">
              <AdsIcon name={getGroupIcon(group)} size="small" />
              <span>{group.title}</span>
            </span>
            <span className="ads-emap-card__meta-count">
              {visibleMemberCount} shown
              {group.warningCount > 0 ? ` · ${group.warningCount} flag` : ''}
            </span>
          </div>
          <AdsButton
            appearance="subtle"
            spacing="compact"
            className="nodrag nopan"
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand(group.id);
            }}
            aria-label={`Collapse ${group.title}`}
          >
            Collapse
          </AdsButton>
        </div>
      ) : (
        <>
          <div className="ads-emap-card__top">
            <span className="ads-emap-card__type">
              <AdsIcon name={getGroupIcon(group)} size="small" />
              <span>{group.title}</span>
            </span>
            <span className="ads-emap-card__count-pill">{visibleMemberCount}</span>
          </div>
          <div className="ads-emap-card__subtitle">
            {group.stageHealth === 'ready'
              ? group.subtitle ?? `${visibleMemberCount} persisted record(s)`
              : group.emptyReason ?? 'No records available yet.'}
          </div>
          <div className="ads-emap-card__footer">
            <AdsLozenge appearance={getGroupStatusAppearance(group)}>
              {getGroupStatusLabel(group)}
            </AdsLozenge>
            {group.warningCount > 0 && group.stageHealth === 'ready' && (
              <span className="ads-emap-card__warn-pill" title="Items requiring review or missing coverage">
                <AdsIcon name="warning" size="small" />
                <span>{group.warningCount}</span>
              </span>
            )}
          </div>
          {(linkedHiddenCount > 0 || (matchedMemberCount > 0 && matchedMemberCount < visibleMemberCount)) && (
            <div className="ads-emap-card__badges-row">
              {linkedHiddenCount > 0 && (
                <AdsLozenge appearance="inprogress">
                  {linkedHiddenCount} linked
                </AdsLozenge>
              )}
              {matchedMemberCount > 0 && matchedMemberCount < visibleMemberCount && (
                <AdsLozenge appearance="default">
                  {matchedMemberCount} match
                </AdsLozenge>
              )}
            </div>
          )}
          {canExpand && (
            <div className="ads-emap-card__actions">
              <button
                type="button"
                className="ads-emap-card__link-btn nodrag nopan"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpand(group.id);
                }}
              >
                <span>Expand ({visibleMemberCount})</span>
                <AdsIcon name="chevron-right" size="small" />
              </button>
            </div>
          )}
        </>
      )}
      <Handle type="source" position={Position.Right} className="ads-emap-handle" />
    </div>
  );
};

export const ItemNode: React.FC<NodeProps<ItemFlowNode>> = ({ data }) => {
  const { node, isSelected, isHighlighted, isDirectNeighbor, isDimmed, onOpenExternalUrl } =
    data;

  const classes = [
    'ads-emap-card',
    `ads-emap-card--type-${node.nodeType}`,
    node.lens ? `ads-emap-card--lens-${node.lens}` : '',
    node.isPlannedOnly ? 'ads-emap-card--planned' : '',
    node.isStale || node.needsReview || node.hasMissingCoverage
      ? 'ads-emap-card--has-warning'
      : '',
    isSelected ? 'ads-emap-card--selected' : '',
    !isSelected && isDirectNeighbor ? 'ads-emap-card--direct' : '',
    !isSelected && !isDirectNeighbor && isHighlighted
      ? 'ads-emap-card--highlighted'
      : '',
    isDimmed ? 'ads-emap-card--dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const severityBadge = node.severity
    ? getSeverityPresentation(node.severity)
    : null;
  const classificationBadge =
    node.evidenceClassification &&
    (node.nodeType === 'requirement' || node.nodeType === 'spec_item')
      ? getClassificationPresentation(node.evidenceClassification)
      : null;

  const relationSummary =
    node.nodeType === 'requirement'
      ? `${node.counts.findings ?? 0}F · ${node.counts.specs ?? 0}S · ${node.counts.jiraItems ?? 0}J`
      : node.counts.downstream !== undefined
        ? `${node.counts.upstream ?? 0}↗ ${node.counts.downstream}↘`
        : '';

  return (
    <div className={classes}>
      <Handle type="target" position={Position.Left} className="ads-emap-handle" />
      <div className="ads-emap-card__top">
        <span className="ads-emap-card__type">
          <AdsIcon name={getNodeTypeIcon(node.nodeType)} size="small" />
          <span className="ads-emap-card__code">{node.code ?? node.nodeType}</span>
        </span>
        {(node.isStale || node.hasMissingCoverage || node.needsReview) && (
          <span
            className="ads-emap-card__warn-icon"
            title={
              node.coverageWarnings[0] ??
              (node.isStale ? 'Stale relative to source PRD' : 'Needs review')
            }
          >
            <AdsIcon name="warning" size="small" />
          </span>
        )}
      </div>
      <div className="ads-emap-card__title" title={node.title}>
        {node.title}
      </div>
      <div className="ads-emap-card__footer">
        <div className="ads-emap-card__lozenges">
          <AdsLozenge appearance={toneToLozengeAppearance(node.statusTone)} maxWidth={128}>
            {node.statusLabel}
          </AdsLozenge>
          {severityBadge && (
            <AdsLozenge appearance={severityBadge.appearance}>
              {severityBadge.label}
            </AdsLozenge>
          )}
        </div>
        {relationSummary && (
          <span className="ads-emap-card__meta-count" title="Connected relationships">
            {relationSummary}
          </span>
        )}
      </div>
      {(classificationBadge || (node.externalUrl && onOpenExternalUrl)) && (
        <div className="ads-emap-card__bottom-meta">
          {classificationBadge ? (
            <span className="ads-emap-card__subtle-tag" title={classificationBadge.label}>
              {classificationBadge.label}
            </span>
          ) : (
            <span />
          )}
          {node.externalUrl && onOpenExternalUrl && (
            <button
              type="button"
              className="ads-emap-card__inline-link nodrag nopan"
              onClick={(e) => {
                e.stopPropagation();
                onOpenExternalUrl(node.externalUrl!);
              }}
              aria-label={`Open ${node.title}`}
            >
              <AdsIcon name="external-link" size="small" />
            </button>
          )}
        </div>
      )}
      <Handle type="source" position={Position.Right} className="ads-emap-handle" />
    </div>
  );
};
