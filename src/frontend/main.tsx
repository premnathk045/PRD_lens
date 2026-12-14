import React from 'react';
import ReactDOM from 'react-dom/client';
import '@atlaskit/css-reset';
import App from './App';
import { initAtlassianTheme } from './utils/themeInit';
import './styles/app.css';

initAtlassianTheme();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
