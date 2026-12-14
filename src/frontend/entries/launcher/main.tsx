import React from 'react';
import ReactDOM from 'react-dom/client';
import '@atlaskit/css-reset';
import { LauncherView } from '../../components/LauncherView';
import { initAtlassianTheme } from '../../utils/themeInit';
import '../../styles/app.css';

initAtlassianTheme();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <LauncherView />
  </React.StrictMode>,
);
