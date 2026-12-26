import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/components.css'
import './index.css'
import App from './App.jsx'
import { LangProvider } from './LangContext.jsx';
import { AuthProvider } from './AuthContext.jsx';
import { BattlePassProvider } from './BattlePassContext.jsx';
import MaintenanceBanner from './MaintenanceBanner.jsx';
import UpdateBanner from './UpdateBanner.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import CookieBanner from './CookieBanner.jsx';
import { SERVER } from './config.js';
import { loadAnalytics } from './analytics.js';
loadAnalytics();

window.addEventListener('unhandledrejection', (e) => {
  e.preventDefault();
  console.error('[unhandledrejection suppressed]', e.reason);
});

if ('serviceWorker' in navigator && !import.meta.env.DEV) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    window.dispatchEvent(new CustomEvent('swUpdated'));
  });

  window.addEventListener('load', async () => {
    try {
      localStorage.removeItem('tradiko_token');
      await navigator.serviceWorker.register('/sw.js');
      const reg = await navigator.serviceWorker.ready;

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update();
      });

      // Clean up old-endpoint subs
      const existingSub = await reg.pushManager.getSubscription();
      if (existingSub && existingSub.endpoint.includes('tradara')) {
        await existingSub.unsubscribe();
      }

      // Only subscribe if permission already granted — do NOT ask here
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const existing = await reg.pushManager.getSubscription();
        if (!existing) {
          const sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: 'BEWPkbh1HeSsw08H0EsELp5TIPD2gcQ8Yfa1RsSW-9jER3uvoeVUTazcIqjlf4UNFKe7QeqQ8ZlVjGI72pinR0I',
          });
          const lang = localStorage.getItem('tradaria_lang') || 'en';
          const tok  = localStorage.getItem('tradaria_token');
          const tz   = Intl.DateTimeFormat().resolvedOptions().timeZone;
          await fetch(`${SERVER}/push/subscribe`, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
            body:    JSON.stringify({ ...sub.toJSON(), lang, timezone: tz }),
          });
        }
      }
    } catch (_) {}
  });
}

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <AuthProvider>
      <LangProvider>
        <BattlePassProvider>
          <UpdateBanner />
          <MaintenanceBanner />
          <App />
          <CookieBanner onNavigatePrivacy={() => window.dispatchEvent(new CustomEvent('navigate-privacy'))} />
        </BattlePassProvider>
      </LangProvider>
    </AuthProvider>
  </ErrorBoundary>
)