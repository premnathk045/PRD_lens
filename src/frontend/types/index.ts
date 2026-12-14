export * from '../../shared/types';

export type BridgeConnectionState =
  | 'loading'
  | 'connected'
  | 'standalone'
  | 'error';

export interface WorkspaceLoadResult {
  connectionState: BridgeConnectionState;
  overview: import('../../shared/types').WorkspaceOverview;
  errorMessage?: string;
}
