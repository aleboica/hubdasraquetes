import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// PWA instalável: registra o service worker (só em produção, para não
// atrapalhar o desenvolvimento). Ele cacheia apenas assets estáticos;
// HTML e dados de torneios são sempre buscados da rede (ver public/sw.js).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* sem service worker o site continua funcionando normalmente */
    });
  });
}
