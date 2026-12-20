import React from 'react';
import ReactDOM from 'react-dom/client';
import '@atlaskit/css-reset';
import '@xyflow/react/dist/style.css';
import { GlobalWorkspaceView } from '../../components/GlobalWorkspaceView';
import { initAtlassianTheme } from '../../utils/themeInit';
import '../../styles/app.css';

initAtlassianTheme();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <GlobalWorkspaceView />
  </React.StrictMode>,
);
