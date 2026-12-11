import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { SKILL_UPGRADES } from './core/catalog';
import { useGameStore } from './store/useGameStore';
import { AppErrorBoundary } from './ui/AppErrorBoundary';

// v7.1: surface async failures (renderer init, asset loads) instead of losing them silently
if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (ev) => {
    console.error('[unhandledrejection]', ev.reason);
  });
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  (
    window as unknown as {
      __ARCANE_DEBUG__: {
        store: typeof useGameStore;
        skills: typeof SKILL_UPGRADES;
      };
    }
  ).__ARCANE_DEBUG__ = {
    store: useGameStore,
    skills: SKILL_UPGRADES,
  };
}

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

createRoot(rootEl).render(
  <StrictMode>
    <AppErrorBoundary scope="app">
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
