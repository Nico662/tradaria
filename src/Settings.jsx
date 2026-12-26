import { useState, useEffect } from 'react';
import { useAuth, isIOSApp } from './AuthContext';
import { useLang } from './LangContext.jsx';
import UsernameModal from './UsernameModal.jsx';
import { SERVER } from './config.js';
import { restorePurchases } from './iap.js';
import { Zap, HelpCircle, ExternalLink, Shield, ChevronRight } from 'lucide-react';
import { ScreenHeader } from './components/ui';

const SEP = '1px solid rgba(255,255,255,0.08)';

const STRINGS = {
  en: {
    title: 'Settings',
    preferences: 'PREFERENCES',
    language: 'Language',
    notifications: 'Notifications',
    notifEnabledLabel: 'Enabled', notifDisabledLabel: 'Disabled',
    notifBlockedLabel: 'Blocked on device',
    alertMeOf: 'ALERT ME OF',
    notifNewChallenge: 'New daily challenge', notifStreakRisk: 'Streak at risk',
    notifMarketOpen: 'Market open', notifMarketClose: 'Market close',
    notifFriendChallenge: 'Friend challenge', notifLeaguePosition: 'League position change',
    subscription: 'SUBSCRIPTION',
    planProActive: 'Pro plan active', planFree: 'Free plan',
    planPrice: '€3.99/mo',
    planActive: 'ACTIVE',
    getPro: 'Get Tradiko Pro', getProSub: 'Unlock all features',
    cancelSub: 'Cancel subscription',
    cancelDoneMsg: 'Subscription cancelled. You will keep Pro access until the end of the current period.',
    cancelConfirmMsg: 'Are you sure? You will lose Pro access at the end of the current period.',
    cancelling: 'Cancelling...', confirmCancel: 'Yes, cancel', goBack: 'Back',
    cancelError: 'Error cancelling. Contact support@tradiko.dev',
    connectionError: 'Connection error. Please try again.',
    helpPrivacySection: 'HELP & PRIVACY',
    howToPlay: 'How to play',
    cookiePrivacy: 'Cookies / Privacy',
    aboutSection: 'ABOUT TRADIKO',
    builtBy: 'Built by Nicolás Vidal', chartsBy: 'Charts by TradingView',
    edit: 'Edit',
    signOut: 'Sign out',
    deleteAccount: 'Delete account',
    deleteConfirmMsg: 'Are you sure? This will permanently delete your account and all your data.',
    cancel: 'Cancel', yesDelete: 'Yes, delete', deleting: 'Deleting...',
    restore: 'Restore purchases', restoring: 'Restoring...',
    restoreOk: '{n} purchases restored', restoreNone: 'No purchases to restore',
    restoreError: 'Restore failed',
    iosAddTitle: 'Enable notifications on iPhone',
    iosAddBody: 'Open this page in Safari, tap the Share button, and choose "Add to Home Screen". Then open the app from your Home Screen to receive notifications.',
  },
  es: {
    title: 'Ajustes',
    preferences: 'PREFERENCIAS',
    language: 'Idioma',
    notifications: 'Notificaciones',
    notifEnabledLabel: 'Activadas', notifDisabledLabel: 'Desactivadas',
    notifBlockedLabel: 'Bloqueadas en el dispositivo',
    alertMeOf: 'AVISARME DE',
    notifNewChallenge: 'Nuevo reto diario', notifStreakRisk: 'Racha en peligro',
    notifMarketOpen: 'Apertura del mercado', notifMarketClose: 'Cierre del mercado',
    notifFriendChallenge: 'Reto de un amigo', notifLeaguePosition: 'Cambio de puesto en liga',
    subscription: 'SUSCRIPCIÓN',
    planProActive: 'Plan Pro activo', planFree: 'Plan gratuito',
    planPrice: '€3,99/mes',
    planActive: 'ACTIVO',
    getPro: 'Hazte Pro', getProSub: 'Desbloquea todo',
    cancelSub: 'Cancelar suscripción',
    cancelDoneMsg: 'Suscripción cancelada. Seguirás teniendo acceso Pro hasta el fin del período.',
    cancelConfirmMsg: '¿Estás seguro? Perderás el acceso Pro al finalizar el período actual.',
    cancelling: 'Cancelando...', confirmCancel: 'Sí, cancelar', goBack: 'Volver',
    cancelError: 'Error al cancelar. Contacta con support@tradiko.dev',
    connectionError: 'Error de conexión. Inténtalo de nuevo.',
    helpPrivacySection: 'AYUDA Y PRIVACIDAD',
    howToPlay: 'Cómo se juega',
    cookiePrivacy: 'Cookies / Privacidad',
    aboutSection: 'SOBRE TRADIKO',
    builtBy: 'Construido por Nicolás Vidal', chartsBy: 'Gráficos por TradingView',
    edit: 'Editar',
    signOut: 'Cerrar sesión',
    deleteAccount: 'Eliminar cuenta',
    deleteConfirmMsg: '¿Seguro? Esta acción eliminará tu cuenta y todos tus datos permanentemente.',
    cancel: 'Cancelar', yesDelete: 'Sí, eliminar', deleting: 'Eliminando...',
    restore: 'Restaurar compras', restoring: 'Restaurando...',
    restoreOk: '{n} compras restauradas', restoreNone: 'No hay compras que restaurar',
    restoreError: 'Error al restaurar',
    iosAddTitle: 'Activa las notificaciones en iPhone',
    iosAddBody: 'Abre esta página en Safari, pulsa el botón de Compartir y elige "Añadir a la pantalla de inicio". Abre la app desde tu pantalla de inicio para recibir avisos.',
  },
  de: {
    title: 'Einstellungen',
    preferences: 'EINSTELLUNGEN',
    language: 'Sprache',
    notifications: 'Benachrichtigungen',
    notifEnabledLabel: 'Aktiviert', notifDisabledLabel: 'Deaktiviert',
    notifBlockedLabel: 'Auf Gerät gesperrt',
    alertMeOf: 'BENACHRICHTIGEN FÜR',
    notifNewChallenge: 'Neue tägliche Herausforderung', notifStreakRisk: 'Serie in Gefahr',
    notifMarketOpen: 'Marktöffnung', notifMarketClose: 'Marktschluss',
    notifFriendChallenge: 'Freundes-Herausforderung', notifLeaguePosition: 'Ligaposition geändert',
    subscription: 'ABONNEMENT',
    planProActive: 'Pro-Abo aktiv', planFree: 'Kostenloses Abo',
    planPrice: '€3,99/Monat',
    planActive: 'AKTIV',
    getPro: 'Pro holen', getProSub: 'Alles freischalten',
    cancelSub: 'Abonnement kündigen',
    cancelDoneMsg: 'Abonnement gekündigt. Du behältst den Pro-Zugang bis zum Ende des aktuellen Zeitraums.',
    cancelConfirmMsg: 'Bist du sicher? Du verlierst den Pro-Zugang am Ende des aktuellen Zeitraums.',
    cancelling: 'Wird gekündigt...', confirmCancel: 'Ja, kündigen', goBack: 'Zurück',
    cancelError: 'Fehler beim Kündigen. Kontaktiere support@tradiko.dev',
    connectionError: 'Verbindungsfehler. Bitte versuche es erneut.',
    helpPrivacySection: 'HILFE & DATENSCHUTZ',
    howToPlay: 'So wird gespielt',
    cookiePrivacy: 'Cookies / Datenschutz',
    aboutSection: 'ÜBER TRADIKO',
    builtBy: 'Erstellt von Nicolás Vidal', chartsBy: 'Charts von TradingView',
    edit: 'Bearbeiten',
    signOut: 'Abmelden',
    deleteAccount: 'Konto löschen',
    deleteConfirmMsg: 'Bist du sicher? Diese Aktion löscht dein Konto und alle deine Daten dauerhaft.',
    cancel: 'Abbrechen', yesDelete: 'Ja, löschen', deleting: 'Wird gelöscht...',
    restore: 'Käufe wiederherstellen', restoring: 'Wird wiederhergestellt...',
    restoreOk: '{n} Käufe wiederhergestellt', restoreNone: 'Keine Käufe zum Wiederherstellen',
    restoreError: 'Wiederherstellung fehlgeschlagen',
    iosAddTitle: 'Benachrichtigungen auf dem iPhone aktivieren',
    iosAddBody: 'Öffne diese Seite in Safari, tippe auf Teilen und wähle "Zum Home-Bildschirm". Öffne die App dann vom Home-Bildschirm, um Benachrichtigungen zu erhalten.',
  },
};

function Switch({ on, onChange, disabled }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={disabled ? undefined : onChange}
      disabled={disabled}
      style={{
        width: '52px', height: '32px', borderRadius: '16px',
        background: on ? 'var(--green)' : 'rgba(255,255,255,0.12)',
        border: 'none', cursor: disabled ? 'default' : 'pointer',
        position: 'relative', transition: 'background 0.2s',
        flexShrink: 0, padding: 0, opacity: disabled ? 0.4 : 1,
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      <div style={{
        width: '24px', height: '24px', borderRadius: '50%',
        background: '#fff', position: 'absolute', top: '4px',
        left: on ? '24px' : '4px', transition: 'left 0.2s',
        boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
      }} />
    </button>
  );
}

function SecLabel({ children }) {
  return (
    <div style={{
      padding: '20px 16px 6px',
      fontSize: '11px', fontWeight: 800,
      color: 'var(--text-hint)', letterSpacing: '0.12em',
      textTransform: 'uppercase', fontFamily: 'var(--font-body)',
    }}>
      {children}
    </div>
  );
}

function Group({ children }) {
  return <div style={{ borderTop: SEP }}>{children}</div>;
}

function Row({ icon, title, titleColor, subtitle, right, onClick, minH = 56 }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', gap: '12px',
        padding: '0 16px', minHeight: `${minH}px`,
        width: '100%', background: 'transparent',
        border: 'none', borderBottom: SEP,
        cursor: onClick ? 'pointer' : 'default', textAlign: 'left',
        WebkitTapHighlightColor: 'transparent',
        fontFamily: 'var(--font-body)',
      }}
    >
      {icon && (
        <div style={{ width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          {icon}
        </div>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        {title && (
          <div style={{ fontSize: '15px', fontWeight: 800, color: titleColor || 'var(--text-primary)', lineHeight: 1.25, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {title}
          </div>
        )}
        {subtitle && (
          <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)', marginTop: '1px' }}>
            {subtitle}
          </div>
        )}
      </div>
      {right !== undefined && <div style={{ flexShrink: 0 }}>{right}</div>}
    </Tag>
  );
}

export default function Settings({ onBack, onShowTutorial, onNavigate, onGoPricing }) {
  const { user, logout, updateUser, isPro, refreshPurchases, refreshUser } = useAuth();
  const { lang, setLang } = useLang();
  const s = STRINGS[lang] || STRINGS.en;

  const [notifEnabled, setNotifEnabled] = useState(() => {
    if (typeof window !== 'undefined' && window.__isIOSApp === true) return true;
    return typeof Notification !== 'undefined' && Notification.permission === 'granted';
  });

  const notifBlocked = !window.__isIOSApp &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'denied';

  const isIOSSafariNoApp = typeof navigator !== 'undefined' &&
    /iP(hone|od|ad)/.test(navigator.userAgent) &&
    /Safari/.test(navigator.userAgent) &&
    !/CriOS|FxiOS/.test(navigator.userAgent) &&
    !window.__isIOSApp &&
    !window.navigator.standalone;

  const DEFAULT_NOTIF_PREFS = {
    newChallenge: true, streakRisk: true, marketOpen: true,
    marketClose: true, friendChallenge: false, leaguePosition: false,
  };

  const [notifPrefs, setNotifPrefs] = useState(() => {
    try {
      const saved = localStorage.getItem('tradaria_notif_prefs');
      return saved ? { ...DEFAULT_NOTIF_PREFS, ...JSON.parse(saved) } : { ...DEFAULT_NOTIF_PREFS };
    } catch { return { ...DEFAULT_NOTIF_PREFS }; }
  });

  const [showUsernameModal, setShowUsernameModal] = useState(false);
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelDone, setCancelDone] = useState(false);
  const [leaveMessage, setLeaveMessage] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreMsg, setRestoreMsg] = useState(null);

  useEffect(() => {
    if (!notifEnabled || !user) return;
    const tok = localStorage.getItem('tradaria_token');
    if (!tok) return;
    fetch(`${SERVER}/push/prefs`, { headers: { Authorization: `Bearer ${tok}` } })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data && Object.keys(data).length > 0)
          setNotifPrefs(prev => ({ ...DEFAULT_NOTIF_PREFS, ...prev, ...data }));
      })
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleCancelSubscription() {
    try {
      setCancelLoading(true);
      const token = localStorage.getItem('tradaria_token');
      const res = await fetch(`${SERVER}/pro/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        setLeaveMessage(data.message || s.cancelDoneMsg);
        updateUser({ isPro: false });
        setCancelDone(true);
        setCancelConfirm(false);
      } else {
        setLeaveMessage(data.error || s.cancelError);
        setCancelConfirm(false);
        setCancelDone(true);
      }
    } catch {
      setLeaveMessage(s.connectionError);
      setCancelConfirm(false);
      setCancelDone(true);
    } finally {
      setCancelLoading(false);
    }
  }

  async function handleDeleteAccount() {
    if (!showDeleteConfirm) {
      setShowDeleteConfirm(true);
      return;
    }
    setDeleting(true);
    try {
      const token = localStorage.getItem('tradaria_token');
      const res = await fetch(`${SERVER}/auth/account`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        localStorage.clear();
        logout();
      }
    } catch (err) {
      console.error(err);
    }
    setDeleting(false);
  }

  async function handleRestore() {
    setRestoring(true);
    setRestoreMsg(null);
    try {
      const { productIDs, receiptData } = await restorePurchases();
      const token = localStorage.getItem('tradaria_token');
      let count = 0;
      for (const pid of productIDs) {
        const parts = pid.split('.');
        let itemId = null;
        if (parts[2] === 'pro') itemId = 'pro';
        else if (parts.length >= 4) itemId = `${parts[2]}_${parts[3]}`;
        if (!itemId) continue;
        try {
          await fetch(`${SERVER}/shop/iap-confirm`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ itemId, receiptData }),
          });
          count++;
        } catch {}
      }
      await refreshPurchases();
      await refreshUser();
      setRestoreMsg(count > 0 ? s.restoreOk.replace('{n}', count) : s.restoreNone);
    } catch {
      setRestoreMsg(s.restoreError);
    } finally {
      setRestoring(false);
    }
  }

  async function enableNotifications() {
    if (window.__isIOSApp) {
      if (window.webkit?.messageHandlers?.requestPushPermission) {
        window.webkit.messageHandlers.requestPushPermission.postMessage('');
      }
      return;
    }
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setNotifEnabled(true);
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: 'BEWPkbh1HeSsw08H0EsELp5TIPD2gcQ8Yfa1RsSW-9jER3uvoeVUTazcIqjlf4UNFKe7QeqQ8ZlVjGI72pinR0I',
      });
      const token = localStorage.getItem('tradaria_token');
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      await fetch(`${SERVER}/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...sub.toJSON(), lang, timezone: tz }),
      });
    }
  }

  async function disableNotifications() {
    if (window.__isIOSApp) {
      if (window.webkit?.messageHandlers?.openSettings) {
        window.webkit.messageHandlers.openSettings.postMessage('');
      }
      return;
    }
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      const endpoint = sub?.endpoint;
      if (sub) await sub.unsubscribe();
      const token = localStorage.getItem('tradaria_token');
      await fetch(`${SERVER}/push/unsubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ endpoint }),
      });
      setNotifEnabled(false);
    } catch {}
  }

  async function updatePref(key, value) {
    const newPrefs = { ...notifPrefs, [key]: value };
    setNotifPrefs(newPrefs);
    localStorage.setItem('tradaria_notif_prefs', JSON.stringify(newPrefs));
    const tok = localStorage.getItem('tradaria_token');
    if (!tok) return;
    fetch(`${SERVER}/push/prefs`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ prefs: newPrefs }),
    }).catch(() => {});
  }

  const notifCategories = [
    { key: 'newChallenge', label: s.notifNewChallenge },
    { key: 'streakRisk', label: s.notifStreakRisk },
    { key: 'marketOpen', label: s.notifMarketOpen },
    { key: 'marketClose', label: s.notifMarketClose },
    { key: 'friendChallenge', label: s.notifFriendChallenge },
    { key: 'leaguePosition', label: s.notifLeaguePosition },
  ];

  const avatarInitial = ((user?.username || user?.name || 'U')[0] || 'U').toUpperCase();
  const showIosHint = isIOSSafariNoApp && !notifEnabled && !notifBlocked;

  return (
    <div id="gtm-root" style={{ minHeight: '100dvh', background: 'var(--bg-base)', fontFamily: 'var(--font-body)' }}>
      <div style={{ paddingBottom: 60 }}>

        {showUsernameModal && (
          <UsernameModal
            onNavigate={onNavigate || onBack}
            onDone={(username) => {
              setShowUsernameModal(false);
              updateUser({ username });
            }}
          />
        )}

        <ScreenHeader title={s.title} onBack={onBack} />

        {/* ── Profile header ── */}
        {user && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '8px 16px 24px' }}>
            <div style={{
              width: '56px', height: '56px', borderRadius: '50%', flexShrink: 0,
              background: 'rgba(0,192,135,0.10)', border: '2px solid var(--green)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <span style={{ fontSize: '22px', fontWeight: 900, color: 'var(--green)', lineHeight: 1 }}>
                {avatarInitial}
              </span>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '20px', fontWeight: 900, color: 'var(--text-primary)', lineHeight: 1.1 }}>
                {user.username ? `@${user.username}` : '—'}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px' }}>
                {isPro ? (
                  <>
                    <Zap size={13} strokeWidth={2.5} style={{ color: 'var(--green)', flexShrink: 0 }} aria-hidden />
                    <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--green)' }}>{s.planProActive}</span>
                  </>
                ) : (
                  <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-muted)' }}>{s.planFree}</span>
                )}
              </div>
            </div>
            <button
              onClick={() => setShowUsernameModal(true)}
              style={{
                background: 'transparent', border: 'none', cursor: 'pointer',
                fontSize: '14px', fontWeight: 700, color: 'var(--text-muted)',
                fontFamily: 'var(--font-body)', padding: '8px', minHeight: '44px',
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              {s.edit}
            </button>
          </div>
        )}

        {/* ── PREFERENCES ── */}
        <SecLabel>{s.preferences}</SecLabel>

        {/* Language */}
        <Group>
          <Row
            title={s.language}
            right={
              <div style={{ display: 'flex', gap: '6px' }}>
                {['en', 'es', 'de'].map(l => (
                  <button
                    key={l}
                    onClick={(e) => { e.stopPropagation(); setLang(l); }}
                    style={{
                      padding: '7px 11px', borderRadius: '6px', minHeight: '36px',
                      background: lang === l ? 'rgba(0,192,135,0.10)' : 'transparent',
                      border: `1px solid ${lang === l ? 'var(--green)' : 'rgba(255,255,255,0.15)'}`,
                      color: lang === l ? 'var(--green)' : 'var(--text-muted)',
                      fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 800,
                      cursor: 'pointer', WebkitTapHighlightColor: 'transparent',
                    }}
                  >
                    {l.toUpperCase()}
                  </button>
                ))}
              </div>
            }
          />
        </Group>

        {/* Notifications */}
        <Group>
          <Row
            title={s.notifications}
            subtitle={
              notifBlocked ? s.notifBlockedLabel :
              notifEnabled ? s.notifEnabledLabel :
              s.notifDisabledLabel
            }
            right={
              <Switch
                on={notifEnabled}
                onChange={() => notifEnabled ? disableNotifications() : enableNotifications()}
                disabled={notifBlocked}
              />
            }
            minH={60}
          />
          {showIosHint && (
            <div style={{ padding: '10px 16px 14px', borderBottom: SEP }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>{s.iosAddTitle}</div>
              <div style={{ fontSize: '12px', color: 'var(--text-hint)', lineHeight: 1.6 }}>{s.iosAddBody}</div>
            </div>
          )}
        </Group>

        {/* Notification categories */}
        {notifEnabled && !notifBlocked && (
          <>
            <SecLabel>{s.alertMeOf}</SecLabel>
            <Group>
              {notifCategories.map(({ key, label }) => (
                <Row
                  key={key}
                  title={label}
                  titleColor="var(--text-secondary)"
                  right={
                    <Switch
                      on={notifPrefs[key] ?? DEFAULT_NOTIF_PREFS[key]}
                      onChange={() => updatePref(key, !(notifPrefs[key] ?? DEFAULT_NOTIF_PREFS[key]))}
                    />
                  }
                  minH={52}
                />
              ))}
            </Group>
          </>
        )}

        {/* ── SUBSCRIPTION (logged-in only) ── */}
        {user && (
          <>
            <SecLabel>{s.subscription}</SecLabel>
            <Group>
              {isPro ? (
                <>
                  <Row
                    icon={<Zap size={18} strokeWidth={2} style={{ color: 'var(--green)' }} aria-hidden />}
                    title="Tradiko Pro"
                    subtitle={s.planPrice}
                    right={
                      <span style={{
                        fontSize: '11px', fontWeight: 800, letterSpacing: '0.08em',
                        color: 'var(--green)', background: 'rgba(0,192,135,0.10)',
                        padding: '3px 8px', borderRadius: '4px',
                      }}>
                        {s.planActive}
                      </span>
                    }
                  />

                  {/* Web Stripe cancel flow */}
                  {!isIOSApp() && !cancelDone && !cancelConfirm && (
                    <Row
                      title={s.cancelSub}
                      titleColor="var(--text-muted)"
                      right={<ChevronRight size={16} style={{ color: 'var(--text-hint)' }} />}
                      onClick={() => setCancelConfirm(true)}
                      minH={52}
                    />
                  )}

                  {!isIOSApp() && cancelConfirm && !cancelDone && (
                    <div style={{ padding: '16px', borderBottom: SEP }}>
                      <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '14px', lineHeight: 1.5 }}>
                        {s.cancelConfirmMsg}
                      </p>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          onClick={handleCancelSubscription}
                          disabled={cancelLoading}
                          style={{
                            flex: 1, padding: '10px 0', background: 'transparent',
                            border: '1px solid rgba(224,85,133,0.4)', borderRadius: '8px',
                            color: 'var(--pink)', fontFamily: 'var(--font-body)',
                            fontSize: '13px', fontWeight: 800,
                            cursor: cancelLoading ? 'default' : 'pointer',
                            opacity: cancelLoading ? 0.5 : 1, minHeight: '44px',
                          }}
                        >
                          {cancelLoading ? s.cancelling : s.confirmCancel}
                        </button>
                        <button
                          onClick={() => setCancelConfirm(false)}
                          disabled={cancelLoading}
                          style={{
                            flex: 1, padding: '10px 0', background: 'transparent',
                            border: '1px solid rgba(255,255,255,0.12)', borderRadius: '8px',
                            color: 'var(--text-muted)', fontFamily: 'var(--font-body)',
                            fontSize: '13px', fontWeight: 800, cursor: 'pointer', minHeight: '44px',
                          }}
                        >
                          {s.goBack}
                        </button>
                      </div>
                    </div>
                  )}

                  {cancelDone && (
                    <div style={{ padding: '12px 16px', borderBottom: SEP, fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      {leaveMessage || s.cancelDoneMsg}
                    </div>
                  )}
                </>
              ) : (
                <Row
                  icon={<Zap size={18} strokeWidth={2} style={{ color: 'var(--green)' }} aria-hidden />}
                  title={s.getPro}
                  subtitle={s.getProSub}
                  right={<ChevronRight size={16} style={{ color: 'var(--text-hint)' }} />}
                  onClick={onGoPricing}
                />
              )}

              {/* iOS restore purchases */}
              {isIOSApp() && window.webkit?.messageHandlers?.iapRestore && (
                <>
                  {restoreMsg && (
                    <div style={{ padding: '10px 16px', borderBottom: SEP, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{restoreMsg}</span>
                      <button
                        onClick={() => setRestoreMsg(null)}
                        style={{ background: 'none', border: 'none', color: 'var(--text-hint)', cursor: 'pointer', fontSize: '16px', padding: '0 4px' }}
                      >
                        ×
                      </button>
                    </div>
                  )}
                  <Row
                    title={restoring ? s.restoring : s.restore}
                    titleColor="var(--text-muted)"
                    onClick={!restoring ? handleRestore : undefined}
                    minH={52}
                  />
                </>
              )}
            </Group>
          </>
        )}

        {/* ── HELP & PRIVACY ── */}
        <SecLabel>{s.helpPrivacySection}</SecLabel>
        <Group>
          <Row
            icon={<HelpCircle size={18} strokeWidth={2} style={{ color: 'var(--green)' }} aria-hidden />}
            title={s.howToPlay}
            right={<ChevronRight size={16} style={{ color: 'var(--text-hint)' }} />}
            onClick={onShowTutorial}
          />
          <Row
            icon={<Shield size={18} strokeWidth={2} style={{ color: 'var(--text-muted)' }} aria-hidden />}
            title={s.cookiePrivacy}
            right={<ChevronRight size={16} style={{ color: 'var(--text-hint)' }} />}
            onClick={() => {
              localStorage.removeItem('tradaria_consent');
              window.dispatchEvent(new CustomEvent('tradiko-consent-reset'));
              window.location.reload();
            }}
          />
        </Group>

        {/* ── ABOUT TRADIKO ── */}
        <SecLabel>{s.aboutSection}</SecLabel>
        <Group>
          <Row
            title={s.builtBy}
            right={<span style={{ fontSize: '13px', color: 'var(--text-hint)' }}>© {new Date().getFullYear()}</span>}
          />
          <Row
            title={s.chartsBy}
            right={<ExternalLink size={15} strokeWidth={2} style={{ color: 'var(--text-hint)' }} aria-hidden />}
            onClick={() => window.open('https://www.tradingview.com', '_blank', 'noopener,noreferrer')}
          />
          <Row
            title="tradiko.dev"
            right={<ExternalLink size={15} strokeWidth={2} style={{ color: 'var(--text-hint)' }} aria-hidden />}
            onClick={() => window.open('https://tradiko.dev', '_blank', 'noopener,noreferrer')}
          />
        </Group>

        {/* ── Sign out & Delete (logged-in only) ── */}
        {user && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: '32px', paddingBottom: '24px', gap: '12px' }}>
            <button
              onClick={logout}
              style={{
                background: 'transparent', border: 'none', cursor: 'pointer',
                fontSize: '16px', fontWeight: 800, color: 'var(--pink)',
                fontFamily: 'var(--font-body)', minHeight: '44px', padding: '8px 24px',
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              {s.signOut}
            </button>

            {!showDeleteConfirm ? (
              <button
                onClick={handleDeleteAccount}
                style={{
                  background: 'transparent', border: 'none', cursor: 'pointer',
                  fontSize: '13px', fontWeight: 700, color: 'rgba(255,68,68,0.55)',
                  fontFamily: 'var(--font-body)', minHeight: '44px', padding: '8px 24px',
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                {s.deleteAccount}
              </button>
            ) : (
              <div style={{ padding: '0 24px', width: '100%', maxWidth: '360px' }}>
                <p style={{
                  fontSize: '13px', color: 'rgba(255,68,68,0.9)', marginBottom: '14px',
                  textAlign: 'center', lineHeight: 1.5, fontFamily: 'var(--font-body)', fontWeight: 700,
                }}>
                  {s.deleteConfirmMsg}
                </p>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={() => setShowDeleteConfirm(false)}
                    style={{
                      flex: 1, background: 'transparent',
                      border: '1px solid rgba(255,255,255,0.12)', borderRadius: '8px',
                      padding: '12px', color: 'var(--text-muted)',
                      fontFamily: 'var(--font-body)', fontSize: '13px', fontWeight: 800,
                      cursor: 'pointer', minHeight: '44px',
                    }}
                  >
                    {s.cancel}
                  </button>
                  <button
                    onClick={handleDeleteAccount}
                    disabled={deleting}
                    style={{
                      flex: 1, background: '#ff4444', border: 'none',
                      borderRadius: '8px', padding: '12px', color: '#fff',
                      fontFamily: 'var(--font-body)', fontSize: '13px', fontWeight: 800,
                      cursor: deleting ? 'default' : 'pointer',
                      opacity: deleting ? 0.6 : 1, minHeight: '44px',
                    }}
                  >
                    {deleting ? s.deleting : s.yesDelete}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}
