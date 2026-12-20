import React from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import type { VisibleExecutionEdge } from '../../utils/executionMapViewModel';

export interface ExecutionMapEdgeData extends Record<string, unknown> {
  visibleEdge: VisibleExecutionEdge;
}

export type ExecutionMapFlowEdge = Edge<ExecutionMapEdgeData, 'execution'>;

export const ExecutionMapEdge: React.FC<EdgeProps<ExecutionMapFlowEdge>> = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
}) => {
  const ve = data?.visibleEdge;
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 12,
    offset: 20,
  });

  if (!ve) {
    return <BaseEdge id={id} path={edgePath} markerEnd={markerEnd} />;
  }

  const classNames = [
    'ads-emap-edge-path',
    ve.confidence === 'suggested' ? 'ads-emap-edge-path--suggested' : '',
    ve.confidence === 'dependency' ? 'ads-emap-edge-path--dependency' : '',
    ve.isWarning ? 'ads-emap-edge-path--warning' : '',
    ve.isHighlighted ? 'ads-emap-edge-path--highlighted' : '',
    ve.isDimmed ? 'ads-emap-edge-path--dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const showLabel =
    !ve.isDimmed && (ve.isAggregated || ve.isHighlighted || ve.isCrossLens);

  const labelText = ve.isAggregated
    ? String(ve.aggregatedCount)
    : ve.label ?? '';

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        className={classNames}
      />
      {showLabel && labelText && (
        <EdgeLabelRenderer>
          <div
            className={`ads-emap-edge-label${
              ve.isAggregated ? ' ads-emap-edge-label--count' : ''
            }${ve.isWarning ? ' ads-emap-edge-label--warning' : ''}${
              ve.isHighlighted ? ' ads-emap-edge-label--highlighted' : ''
            } nodrag nopan`}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
            title={
              ve.warningReason ??
              ve.relations.map((r) => r.replace(/_/g, ' ')).join(', ')
            }
          >
            {labelText}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
};
