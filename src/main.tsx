import React from 'react';
import { createRoot } from 'react-dom/client';
import { Theme } from '@astryxdesign/core/theme';
import App from './App';
import { snackproTheme } from './snackpro';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Theme theme={snackproTheme} mode="light">
      <App />
    </Theme>
  </React.StrictMode>,
);
