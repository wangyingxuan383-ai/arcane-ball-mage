import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { SKILL_UPGRADES } from './core/catalog';
import { useGameStore } from './store/useGameStore';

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
    <App />
  </StrictMode>,
);
