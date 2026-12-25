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
    // updateViaCache 'none': o navegador sempre busca o sw.js novo,
    // para a versão nova do site não ficar presa no aparelho.
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registro) => registro.update())
      .catch(() => {
        /* sem service worker o site continua funcionando normalmente */
      });
    // Quando um service worker novo assume, recarrega uma vez para a
    // pessoa ver a versão nova sem precisar fechar e abrir o app.
    const tinhaControlador = Boolean(navigator.serviceWorker.controller);
    let recarregou = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (recarregou || !tinhaControlador) return;
      recarregou = true;
      window.location.reload();
    });
  });
}
