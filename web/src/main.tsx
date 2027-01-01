import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/fraunces/400.css';
import '@fontsource/fraunces/600.css';
import '@fontsource/karla/400.css';
import '@fontsource/karla/500.css';
import '@fontsource/karla/600.css';
import '@fontsource/karla/700.css';
import './styles.css';
import { initTheme, initSkin } from './theme';
import { initDynamicTheme } from './dynamicTheme';
import { AuthProvider } from './auth';
import { ToastProvider } from './toast';
import { ConfirmProvider } from './ui';
import { App } from './App';

initTheme();
initSkin();
initDynamicTheme();

// The service worker makes LittleHome installable and receives push notifications.
// It never caches API responses. Register only in production builds so Vite's dev server stays clean.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <ConfirmProvider>
            <App />
          </ConfirmProvider>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
