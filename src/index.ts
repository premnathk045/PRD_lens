/**
 * Forge function entrypoints required by `manifest.yml`:
 * - `index.handler` (Custom UI resolver)
 * - `index.analysisConsumerHandler` (Async background AI extraction worker)
 * - `index.rovo*` (Native Forge Rovo Agent action handlers)
 */
export {
  analysisConsumerHandler,
  handler,
  rovoAssessPrdChangeImpact,
  rovoAssessPrdReadiness,
  rovoGetPrdWorkspaceContext,
  rovoGetTraceabilityGaps,
  rovoPrepareJiraDeliveryPlan,
} from './backend/index';
