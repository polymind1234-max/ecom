import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './firebase.ts';
import './index.css';
import { checkForNewAppBuild } from './utils/appVersion.ts';

// Immediately verify app build version for open tabs, installed PWAs, and returning users
void checkForNewAppBuild();

window.setInterval(() => {
  if (document.visibilityState === 'visible') {
    void checkForNewAppBuild();
  }
}, 45 * 1000);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    void checkForNewAppBuild();
  }
});
window.addEventListener('focus', () => {
  void checkForNewAppBuild();
});
window.addEventListener('online', () => {
  void checkForNewAppBuild();
});

if ('serviceWorker' in navigator) {
  let hadController = Boolean(navigator.serviceWorker.controller);

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      void updateSW(true);
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;

      const checkForUpdate = () => {
        registration.update().catch(() => {});
        void checkForNewAppBuild();
      };

      checkForUpdate();
      window.setInterval(checkForUpdate, 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          checkForUpdate();
        }
      });
      window.addEventListener('focus', checkForUpdate);
      window.addEventListener('online', checkForUpdate);
    },
  });

  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && (event.data as { type?: string }).type === 'ECOM_SW_ACTIVATED') {
      void checkForNewAppBuild();
    }
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    try {
      const now = Date.now();
      const last = Number(window.sessionStorage.getItem('ecom_sw_reload_ts') || '0');
      if (now - last > 8000) {
        window.sessionStorage.setItem('ecom_sw_reload_ts', String(now));
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
