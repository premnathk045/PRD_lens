import React from 'react';
import { GlobalWorkspaceView } from './components/GlobalWorkspaceView';
import { LauncherView } from './components/LauncherView';

export const App: React.FC = () => {
  const params =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search)
      : null;

  if (params?.get('entry') === 'launcher') {
    return <LauncherView />;
  }

  return <GlobalWorkspaceView />;
};

export default App;
