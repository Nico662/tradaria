import { createContext, useContext, useState, useEffect } from 'react';
import { SERVER } from './config.js';
import { getLevel, getXP } from './levels.js';
import LevelUpOverlay from './LevelUpOverlay.jsx';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [purchases, setPurchases] = useState([]);
  const [activeCosmetics, setActiveCosmetics] = useState(() => {
    try { return JSON.parse(localStorage.getItem('tradaria_cosmetics') || '{}'); } catch { return {}; }
  });
  const [levelUpData, setLevelUpData] = useState(null);

  function checkLevelUp(prevXP, newXP) {
    const prev = getLevel(prevXP);
    const next = getLevel(newXP);
    if (next.name !== prev.name) {
      setLevelUpData({ newLevel: next, prevLevel: prev });
      setTimeout(() => setLevelUpData(null), 3500);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthCode = params.get('code');
    if (oauthCode) {
      window.history.replaceState({}, '', '/');
      fetch(`${SERVER}/auth/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: oauthCode }),
      })
        .then(r => r.ok ? r.json() : Promise.reject())
        .then(({ token }) => {
          localStorage.setItem('tradaria_token', token);
          fetchUser(token);
          fetchPurchases(token);
        })
        .catch(() => setLoading(false));
      return;
    }
    if (typeof window !== 'undefined' && window.__isIOSApp === true) {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.getToken) {
        window.__savedToken = null;
        window.webkit.messageHandlers.getToken.postMessage('');
        const checkToken = setInterval(() => {
          if (window.__savedToken !== null) {
            clearInterval(checkToken);
            const saved = window.__savedToken;
            if (saved) {
              fetchUser(saved);
              fetchPurchases(saved);
            } else {
              setLoading(false);
            }
          }
        }, 50);
        setTimeout(() => {
          clearInterval(checkToken);
          setLoading(false);
        }, 3000);
      } else {
        // Fallback para builds antiguas: leer directamente del localStorage
        const saved = localStorage.getItem('tradaria_token');
        if (saved) {
          fetchUser(saved);
          fetchPurchases(saved);
        } else {
          setLoading(false);
        }
      }
    } else {
      const saved = localStorage.getItem('tradaria_token');
      if (saved) {
        fetchUser(saved);
        fetchPurchases(saved);
      } else {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (window.__appleAuthData) {
      const { tokenB64, givenName } = window.__appleAuthData;
      window.__appleAuthData = null;
      try {
        const base64 = tokenB64.replace(/-/g, '+').replace(/_/g, '/');
        const token = atob(base64);
        loginWithApple(token, { givenName: givenName || '', familyName: '' });
      } catch (e) {
        console.error('Error:', e);
      }
      return;
    }
    const interval = setInterval(() => {
      if (window.__appleAuthData) {
        const { tokenB64, givenName } = window.__appleAuthData;
        window.__appleAuthData = null;
        try {
          const base64 = tokenB64.replace(/-/g, '+').replace(/_/g, '/');
          const token = atob(base64);
          loginWithApple(token, { givenName: givenName || '', familyName: '' });
        } catch (e) {
          console.error('Error:', e);
        }
      }
    }, 300);
    return () => clearInterval(interval);
  }, []);

  async function fetchPurchases(token) {
    try {
      const res = await fetch(`${SERVER}/shop/purchases`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPurchases(data.purchases || []);
      }
    } catch (e) {}
  }

  async function refreshPurchases() {
    const token = localStorage.getItem('tradaria_token');
    if (token) await fetchPurchases(token);
  }

  function equipCosmetic(type, id) {
    const updated = { ...activeCosmetics, [type]: id };
    setActiveCosmetics(updated);
    localStorage.setItem('tradaria_cosmetics', JSON.stringify(updated));
    const token = localStorage.getItem('tradaria_token');
    if (token) {
      fetch(`${SERVER}/auth/cosmetics`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeCosmetics: updated }),
      }).catch(() => {});
    }
  }

  function unequipCosmetic(type) {
    const updated = { ...activeCosmetics };
    delete updated[type];
    setActiveCosmetics(updated);
    localStorage.setItem('tradaria_cosmetics', JSON.stringify(updated));
    const token = localStorage.getItem('tradaria_token');
    if (token) {
      fetch(`${SERVER}/auth/cosmetics`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeCosmetics: updated }),
      }).catch(() => {});
    }
  }

  function normalizeDateStr(d) {
    if (!d) return null;
    const parsed = new Date(d);
    if (!isNaN(parsed)) return parsed.toISOString().split('T')[0];
    return d;
  }

  async function fetchUser(token) {
    try {
      const res = await fetch(`${SERVER}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setUser(data);

        if (!data.academyId) {
          localStorage.removeItem('academy_name');
        }

        // Asociar suscripción push con el userId cuando el usuario se carga
        if (data.id && 'serviceWorker' in navigator) {
          navigator.serviceWorker.ready.then(reg =>
            reg.pushManager.getSubscription().then(sub => {
              if (sub) {
                const lang = localStorage.getItem('tradaria_lang') || 'en';
                fetch(`${SERVER}/push/subscribe`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ...sub.toJSON(), userId: data.id, lang }),
                }).catch(() => {});
              }
            })
          ).catch(() => {});
        }

        // Sincronizar cosméticos desde el servidor
        if (data.activeCosmetics && Object.keys(data.activeCosmetics).length > 0) {
          setActiveCosmetics(data.activeCosmetics);
          localStorage.setItem('tradaria_cosmetics', JSON.stringify(data.activeCosmetics));
        }

        // Sincronizar XP
        const localXP = parseInt(localStorage.getItem('tradaria_xp') || '0');
        if (data.xp > localXP) {
          localStorage.setItem('tradaria_xp', String(data.xp));
        }

        // Sincronizar badges
        const localBadges = JSON.parse(localStorage.getItem('tradaria_badges') || '[]');
        const merged = [...new Set([...data.badges, ...localBadges])];
        localStorage.setItem('tradaria_badges', JSON.stringify(merged));

        // Streak: server is the source of truth — always overwrite localStorage
        localStorage.setItem('tradaria_daily_streak', String(data.dailyStreak || 0));
        if (data.lastPlayed) {
          localStorage.setItem('tradaria_daily_last', data.lastPlayed);
          localStorage.setItem('tradaria_last_played', data.lastPlayed);
          if (data.lastPlayed === new Date().toISOString().split('T')[0]) {
            localStorage.setItem('tradaria_daily_played', data.lastPlayed);
          }
        }

        // Sync to server only when local badges exceed server badges
        const needsSync = merged.length > data.badges.length;
        if (needsSync) {
          await fetch(`${SERVER}/auth/sync`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              xp:     Math.max(data.xp, localXP),
              badges: merged,
            }),
          });
        }

        // Merge cross-device progress (2.2)
        try {
          const pRes = await fetch(`${SERVER}/user/progress`, { headers: { Authorization: `Bearer ${token}` } });
          if (pRes.ok) {
            const p = await pRes.json();
            const localHS = parseInt(localStorage.getItem('tradaria_survival_highscore') || '0');
            if ((p.survivalHighscore || 0) > localHS) {
              localStorage.setItem('tradaria_survival_highscore', String(p.survivalHighscore));
            }
            const localConcepts = JSON.parse(localStorage.getItem('tradaria_concepts_days') || '[]');
            const mergedConcepts = [...new Set([...(p.conceptsDays || []), ...localConcepts])];
            localStorage.setItem('tradaria_concepts_days', JSON.stringify(mergedConcepts));
            if (p.tradingTutorialSeen) localStorage.setItem('tradaria_trading_tutorial_seen', '1');
            const localHist = JSON.parse(localStorage.getItem('tradaria_historical_completed') || '[]');
            const mergedHist = [...new Set([...(p.historicalCompleted || []), ...localHist])];
            localStorage.setItem('tradaria_historical_completed', JSON.stringify(mergedHist));
          }
        } catch {}

      } else {
        localStorage.removeItem('tradaria_token');
      }
    } catch (e) {}
    setLoading(false);
  }

  async function syncProgress(xp, badges) {
    const token = localStorage.getItem('tradaria_token');
    if (!token) return;
    // xp=null means XP was already handled server-side; still sync badges
    const payload = xp !== null ? { xp, badges } : { badges };
    try {
      await fetch(`${SERVER}/auth/sync`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (e) {}
  }

  function login() {
    window.location.href = `${SERVER}/auth/google`;
  }

  function loginWithApple(identityToken, fullName) {
    return fetch(`${SERVER}/auth/apple`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identityToken, fullName }),
    })
      .then(r => r.json())
      .then(data => {
        if (!data.token) throw new Error('No token in response');
        localStorage.setItem('tradaria_token', data.token);
        fetchUser(data.token);
        fetchPurchases(data.token);
      })
      .catch(err => {
        console.error('loginWithApple ERROR:', err.message);
      });
  }

  function logout() {
    const token = localStorage.getItem('tradaria_token');
    if (token) {
      fetch(`${SERVER}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    localStorage.removeItem('tradaria_token');
    localStorage.removeItem('tradaria_cosmetics');
    // Clear user-specific cached data so the next login starts with a clean slate
    localStorage.removeItem('tradaria_xp');
    localStorage.removeItem('tradaria_badges');
    localStorage.removeItem('tradaria_daily_streak');
    localStorage.removeItem('tradaria_daily_last');
    localStorage.removeItem('tradaria_last_played');
    localStorage.removeItem('tradaria_daily_played');
    setUser(null);
    setPurchases([]);
    setActiveCosmetics({});
  }

  function updateUser(updates) {
    setUser(prev => prev ? { ...prev, ...updates } : prev);
  }

  function mergeUser(updates) {
    if (updates.badges) {
      const local = JSON.parse(localStorage.getItem('tradaria_badges') || '[]');
      const merged = [...new Set([...updates.badges, ...local])];
      localStorage.setItem('tradaria_badges', JSON.stringify(merged));
    }
    if (updates.purchases !== undefined) setPurchases(updates.purchases);
    if (updates.activeCosmetics && Object.keys(updates.activeCosmetics).length > 0) {
      setActiveCosmetics(updates.activeCosmetics);
      localStorage.setItem('tradaria_cosmetics', JSON.stringify(updates.activeCosmetics));
    }
    setUser(prev => prev ? { ...prev, ...updates } : prev);
  }

  async function refreshUser() {
    const token = localStorage.getItem('tradaria_token');
    if (token) await fetchUser(token);
  }

  const isPro = user?.isPro || false;

  return (
    <AuthContext.Provider value={{ user, loading, login, loginWithApple, logout, syncProgress, purchases, refreshPurchases, refreshUser, activeCosmetics, equipCosmetic, unequipCosmetic, updateUser, mergeUser, checkLevelUp, isPro }}>
      {children}
      {levelUpData && <LevelUpOverlay {...levelUpData} onClose={() => setLevelUpData(null)} />}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

export function isIOSApp() {
  if (typeof window === 'undefined') return false;
  if (window.__isIOSApp === true) return true;
  return document.cookie.split(';').some(c => c.trim() === 'app-platform=iOS App Store');
}