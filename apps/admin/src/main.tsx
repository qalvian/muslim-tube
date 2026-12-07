import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/design/fonts.css';
import '@muslimtube/shared/tokens.css';
import '@muslimtube/shared/glass.css';
import '@/design/global.css';
import { App } from '@/app/App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (
  import.meta.env.PROD &&
  'serviceWorker' in navigator &&
  window.location.protocol !== 'capacitor:' &&
  window.location.hostname !== 'localhost'
) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}
