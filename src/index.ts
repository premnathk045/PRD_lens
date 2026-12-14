/**
 * Forge function entrypoints required by `manifest.yml`:
 * - `index.handler` (Custom UI resolver)
 * - `index.analysisConsumerHandler` (Async background AI extraction worker)
 */
export { analysisConsumerHandler, handler } from './backend/index';
