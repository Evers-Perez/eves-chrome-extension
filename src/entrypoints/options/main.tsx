import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { followTheme } from '../../ui/theme.ts';
import { App } from './App.tsx';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

// Before the first render, so the page opens in the chosen theme.
followTheme();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
