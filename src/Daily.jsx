import { useState, useEffect, useRef } from 'react';
import { copyToClipboard } from './utils/share.js';
import { trackEvent } from './analytics.js';
import Chart from './Chart.jsx';
import { SERVER } from './config.js';
import { unlockBadge, BADGES } from './badges.js';
import BadgeNotification from './BadgeNotification.jsx';
import { addXP, getXP } from './levels.js';
import { useLang } from './LangContext.jsx';
import { useAuth } from './AuthContext';
import { useBattlePass } from './BattlePassContext.jsx';
import EffectOverlay from './EffectOverlay.jsx';
import { incrementMission, recordModePlayed, incrementWeeklyMission, recordWeeklyModePlayed } from './missions.js';
import MissionNotification from './MissionNotification.jsx';
import { Calendar, Clipboard, Flame } from 'lucide-react';
import { ScreenHeader, TextTabs } from './components/ui';

function ShareButton({ onShare, shareStatus }) {
  const { t } = useLang();
  const isError  = shareStatus === 'error';
  const isCopied = shareStatus === 'copied';
  return (
    <button onClick={onShare}
      style={{ marginTop: '12px', width: '100%', padding: '12px', background: isError ? 'rgba(224,85,85,0.08)' : 'var(--green-dim)', border: `1px solid ${isError ? 'var(--color-down)' : 'var(--border-green)'}`, borderRadius: '6px', color: isError ? 'var(--color-down)' : 'var(--green)', fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', cursor: 'pointer' }}>
      {isCopied ? t.common.shareCopied : isError ? t.common.shareError : <><Clipboard size={14} strokeWidth={2} aria-hidden style={{ verticalAlign: 'middle' }} /> {t.common.shareBtn}</>}
    </button>
  );
}

export default function Daily({ onBack }) {
  const { t, lang, setLang } = useLang();
  const { activeCosmetics, user, login, checkLevelUp, syncProgress } = useAuth();
  const { refreshBattlePass } = useBattlePass();
  const [activeEffect, setActiveEffect] = useState(false);
  function triggerEffect() { setActiveEffect(true); clearTimeout(effectTimerRef.current); effectTimerRef.current = setTimeout(() => setActiveEffect(false), 1500); }
  const [phase, setPhase]           = useState('loading');
  const [dailyAsset, setDailyAsset] = useState(null);
  const [result, setResult]         = useState(null);
  const [revealing, setRevealing]   = useState(false);
  const [timeLeft, setTimeLeft]     = useState('');
  const [newBadge, setNewBadge]     = useState(null);
  const [floatingXP, setFloatingXP] = useState(null);
  const [shareStatus, setShareStatus] = useState('idle');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [missionToast, setMissionToast] = useState([]);
  const pushMission = data => setMissionToast(q => [...q, data]);
  const chartRef      = useRef(null);
  const fetchedRef    = useRef(false);
  const effectTimerRef = useRef(null);

  function tryUnlockDailyBadge(id) {
    const unlocked = unlockBadge(id);
    if (unlocked) {
      const badge = BADGES.find(b => b.id === id);
      if (badge) setNewBadge(badge);
    }
  }

  useEffect(() => {
    const timer = setInterval(() => {
      const now      = new Date();
      const midnight = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
      const diff     = midnight - now;
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      setTimeLeft(`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`);
    }, 1000);
    return () => { clearInterval(timer); clearTimeout(effectTimerRef.current); };
  }, []);

  useEffect(() => {
    const today = new Date().toISOString().split('T')[0];

    const played = localStorage.getItem('tradaria_daily_played');
    if (played === today) {
      const saved = JSON.parse(localStorage.getItem('tradaria_daily_result') || 'null');
      if (saved) {
        saved.win = saved.win === true || saved.win === 'true';
        setResult(saved);
        setPhase('already');
        return;
      }
    }

    if (user?.dailyResult?.date === today) {
      const res = { ...user.dailyResult };
      res.win = res.win === true;
      localStorage.setItem('tradaria_daily_played', today);
      localStorage.setItem('tradaria_daily_result', JSON.stringify(res));
      setResult(res);
      setPhase('already');
      return;
    }

    if (fetchedRef.current) return;
    fetchedRef.current = true;

    const tok = localStorage.getItem('tradaria_token');
    fetch(`${SERVER}/daily`, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} })
      .then(r => r.json())
      .then(data => {
        setDailyAsset({
          name:          data.asset,
          tf:            data.interval,
          vol:           0.02,
          cat:           'crypto',
          binance:       null,
          yahoo:         null,
          alphavantage:  null,
          base:          () => data.visible[0]?.close || 100,
          _dailyVisible: data.visible,
          _dailyFuture:  [],
        });
        setPhase('choose');
      })
      .catch(() => setPhase('error'));
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

 const makeChoice = async (choice) => {
  if (phase !== 'choose') return;
  setPhase('reveal');
  setRevealing(true);

  const tok = localStorage.getItem('tradaria_token');
  let serverData;
  try {
    const r = await fetch(`${SERVER}/daily/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
      body: JSON.stringify({ choice }),
    });
    serverData = await r.json();
  } catch {
    setPhase('error');
    return;
  }

  if (serverData.alreadyPlayed) {
    setPhase('already');
    return;
  }

  const { future, direction, pctMove, win, xpEarned, dailyStreak: serverStreak, bpProgress } = serverData;

  chartRef.current?.revealFuture(future, () => setRevealing(false));

  const today = new Date().toISOString().split('T')[0];
  const res   = { choice, direction, pctMove, win, asset: dailyAsset.name, interval: dailyAsset.tf };
  setResult(res);
  localStorage.setItem('tradaria_daily_played', today);
  localStorage.setItem('tradaria_daily_result', JSON.stringify(res));
  localStorage.setItem(`tradaria_daily_result_${today}`, JSON.stringify(res));

  const mr    = incrementMission('play_daily');
  if (mr.completed)    pushMission({ xpEarned: mr.xpEarned,    title: mr.mission.title });
  const wdr   = incrementWeeklyMission('weekly_streak_7');
  if (wdr.completed)   pushMission({ xpEarned: wdr.xpEarned,   title: wdr.mission.title });
  const modeR = recordModePlayed('daily');
  if (modeR.completed) pushMission({ xpEarned: modeR.xpEarned, title: modeR.mission.title });
  recordWeeklyModePlayed('daily');

  trackEvent('daily_played', { choice, win, direction });
  if (win) triggerEffect();

  if (xpEarned > 0) {
    const prevXP = getXP();
    const newXP  = addXP(xpEarned);
    checkLevelUp(prevXP, newXP);
    setFloatingXP(xpEarned);
    setTimeout(() => setFloatingXP(null), 2000);
  }

  // Streak: use server value for auth'd users, calculate locally for anonymous
  if (serverStreak !== undefined) {
    localStorage.setItem('tradaria_daily_streak', String(serverStreak));
    localStorage.setItem('tradaria_daily_last', today);
  } else {
    const lastDaily = localStorage.getItem('tradaria_daily_last');
    const _now      = new Date();
    const yesterday = new Date(_now.getFullYear(), _now.getMonth(), _now.getDate() - 1)
      .toISOString().split('T')[0];
    const current   = parseInt(localStorage.getItem('tradaria_daily_streak') || '0');
    const newStreak = lastDaily === yesterday ? current + 1 : 1;
    localStorage.setItem('tradaria_daily_streak', String(newStreak));
    localStorage.setItem('tradaria_daily_last', today);
  }

  const streak = parseInt(localStorage.getItem('tradaria_daily_streak') || '0');
  if (streak >= 3)  tryUnlockDailyBadge('daily_streak_3');
  if (streak >= 7)  tryUnlockDailyBadge('daily_streak_7');
  if (streak >= 30) tryUnlockDailyBadge('daily_streak_30');

  const weekKey  = `tradaria_daily_week_${new Date().toISOString().slice(0, 7)}`;
  const weekDays = JSON.parse(localStorage.getItem(weekKey) || '[]');
  const todayDay = new Date().getDay();
  if (!weekDays.includes(todayDay)) {
    weekDays.push(todayDay);
    localStorage.setItem(weekKey, JSON.stringify(weekDays));
  }
  if (weekDays.length >= 7) tryUnlockDailyBadge('perfect_week');

  const hour = new Date().getHours();
  if (hour < 9) tryUnlockDailyBadge('early_bird');
  if (hour === 3) { tryUnlockDailyBadge('ghost'); tryUnlockDailyBadge('secret_night'); }

  if (bpProgress) refreshBattlePass({ force: true });

  // Sync badges to server (XP is now handled server-side via /daily/submit)
  if (tok) {
    const badges = JSON.parse(localStorage.getItem('tradaria_badges') || '[]');
    syncProgress(null, badges);
  }
 };

  const shareResult = async () => {
    if (!result) return;
    const streak     = parseInt(localStorage.getItem('tradaria_daily_streak') || '1');
    // Build last-5-days tile string from stored results (no spoilers)
    const tiles = (() => {
      const today = new Date();
      return Array.from({ length: 5 }, (_, i) => {
        const d = new Date(today);
        d.setDate(d.getDate() - (4 - i));
        const key = `tradaria_daily_result_${d.toISOString().split('T')[0]}`;
        const stored = JSON.parse(localStorage.getItem(key) || 'null');
        return stored ? (stored.win ? '🟩' : '🟥') : '⬜';
      }).join('');
    })();
    const dayOfYear = (() => {
      const now  = new Date();
      const start = new Date(now.getFullYear(), 0, 0);
      return Math.floor((now - start) / 86400000);
    })();
    const text = `Tradiko #${dayOfYear} ${result.win ? '✅' : '❌'} · 🔥 ${streak} · ${tiles} · tradiko.dev/daily`;
    const ok = await copyToClipboard(text);
    if (ok) trackEvent('share', { mode: 'daily' });
    setShareStatus(ok ? 'copied' : 'error');
    setTimeout(() => setShareStatus('idle'), 2000);
    const tok = localStorage.getItem('tradaria_token');
    if (tok) fetch(`${SERVER}/stats/share`, { method: 'POST', headers: { Authorization: `Bearer ${tok}` } }).catch(() => {});
    const prevXP = getXP(); checkLevelUp(prevXP, addXP(5));
    const shares = parseInt(localStorage.getItem('tradaria_share_count') || '0') + 1;
    localStorage.setItem('tradaria_share_count', String(shares));
    if (shares >= 3) tryUnlockDailyBadge('screenshot_ready');
  };

  const resultColor = result?.win ? 'var(--green)' : 'var(--color-down)';

  return (
    <div id="gtm-root" style={{ position: 'relative' }}>
      <div className="scanlines" />
      <div style={{ padding: '20px 28px 32px', position: 'relative', zIndex: 2 }}>

        {/* Header */}
        <ScreenHeader
          title={t.daily.title}
          subtitle={new Date().toISOString().split('T')[0]}
          onBack={onBack}
          action={
            <TextTabs
              tabs={[{ value: 'en', label: 'EN' }, { value: 'es', label: 'ES' }, { value: 'de', label: 'DE' }]}
              active={lang}
              onChange={l => setLang(l)}
            />
          }
        />

        <div style={{ fontSize: '12px', color: 'var(--text-muted)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: '24px', textAlign: 'center' }}>
          {t.daily.next} {timeLeft}
        </div>

        {phase === 'loading' && (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px', marginTop: '60px' }}>{t.daily.loading}</div>
        )}
        {phase === 'error' && (
          <div style={{ textAlign: 'center', color: 'var(--color-down)', fontSize: '12px', marginTop: '60px' }}>{t.daily.error}</div>
        )}

        {(phase === 'choose' || phase === 'reveal') && dailyAsset && (
          <>
            <div className="asset-bar" style={{ marginBottom: '8px' }}>
              <div className="asset-name">{dailyAsset.name}</div>
              <div className="timeframe-badge" style={{ marginLeft: 'auto' }}>{dailyAsset.tf}</div>
            </div>
            <div className="chart-area">
              <div className="chart-wrapper">
                <Chart ref={chartRef} asset={dailyAsset} />
              </div>
            </div>

            {phase === 'choose' && (
              <>
                {(() => {
                  const streak = parseInt(localStorage.getItem('tradaria_daily_streak') || '0');
                  return streak > 0 ? (
                    <div style={{ textAlign: 'center', margin: '10px 0 4px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', fontSize: '14px', fontFamily: 'var(--font-body)', fontWeight: 800, color: 'var(--pink)', letterSpacing: '0.04em' }}>
                      <Flame size={14} strokeWidth={2.5} aria-hidden style={{ stroke: 'var(--pink)', fill: 'none' }} />{streak}
                    </div>
                  ) : null;
                })()}
                <div style={{ fontSize: '12px', color: '#5a6a7d', letterSpacing: '0.06em', textTransform: 'uppercase', margin: '8px 0 10px', textAlign: 'center' }}>
                  {t.daily.oneShot}
                </div>
                <div className="buttons-row" style={{ padding: '0 20px' }}>
                  <button className="btn-long" onClick={() => makeChoice('long')}>
                    <span className="btn-icon">▲</span><span>{t.game.long}</span>
                    <span className="btn-sublabel" style={{ fontSize: 'clamp(9px, 2.4vw, 12px)' }}>{t.game.longSub}</span>
                  </button>
                  <button className="btn-neutral" onClick={() => makeChoice('skip')}>
                    <span className="btn-icon">—</span><span>{t.game.noTrade}</span>
                    <span className="btn-sublabel" style={{ fontSize: 'clamp(9px, 2.4vw, 12px)' }}>{t.game.noTradeSub}</span>
                  </button>
                  <button className="btn-short" onClick={() => makeChoice('short')}>
                    <span className="btn-icon">▼</span><span>{t.game.short}</span>
                    <span className="btn-sublabel" style={{ fontSize: 'clamp(9px, 2.4vw, 12px)' }}>{t.game.shortSub}</span>
                  </button>
                </div>
              </>
            )}

            {phase === 'reveal' && result && !revealing && (
              <div style={{ margin: '12px 20px 0', background: result.win ? 'rgba(0,229,160,0.05)' : 'rgba(255,126,179,0.05)', border: `1px solid ${resultColor}`, borderRadius: '8px', padding: '20px', textAlign: 'center' }}>
                <div style={{ fontFamily: 'var(--font-body)', fontWeight: 800, fontSize: '22px', color: resultColor, marginBottom: '8px' }}>
                  {result.win ? t.daily.correct : t.daily.wrong}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  {result.direction === 'up' ? t.daily.priceUp : result.direction === 'down' ? t.daily.priceDown : t.daily.priceFlat} · {result.pctMove > 0 ? '+' : ''}{result.pctMove.toFixed(2)}%
                </div>
                <div style={{ marginTop: '16px', fontSize: '12px', color: 'var(--text-muted)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                  {t.daily.comeback}
                </div>
                <ShareButton onShare={shareResult} shareStatus={shareStatus} />
                {user?.username && (
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(`https://tradiko.dev?ref=@${user.username}`);
                      setCopiedInvite(true);
                      setTimeout(() => setCopiedInvite(false), 2000);
                    }}
                    style={{ marginTop: '8px', width: '100%', padding: '10px', background: 'transparent', border: '1px dashed var(--bd2)', borderRadius: '6px', color: copiedInvite ? 'var(--green)' : 'var(--text-muted)', fontFamily: 'var(--font-body)', fontSize: '12px', cursor: 'pointer', letterSpacing: '0.06em', transition: 'all 0.15s' }}
                  >
                    {copiedInvite ? t.friends.inviteCopied : t.friends.inviteDaily}
                  </button>
                )}
                {!user && (() => {
                  const streak = parseInt(localStorage.getItem('tradaria_daily_streak') || '1');
                  return (
                    <button
                      onClick={login}
                      style={{ marginTop: '12px', width: '100%', padding: '12px', background: 'transparent', border: '1px dashed var(--border-green)', borderRadius: '6px', color: 'var(--green)', fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 700, letterSpacing: '0.06em', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                    >
                      <Flame size={13} strokeWidth={2.5} aria-hidden style={{ stroke: 'var(--green)', fill: 'none' }} />{streak} · {t.daily.saveStreak}
                    </button>
                  );
                })()}
              </div>
            )}
          </>
        )}

        {phase === 'already' && result && (
          <>
          <div style={{ background: result.win ? 'rgba(0,229,160,0.05)' : 'rgba(255,126,179,0.05)', border: `1px solid ${result.win ? 'var(--green)' : 'var(--color-down)'}`, borderRadius: '8px', padding: '28px', textAlign: 'center' }}>
            <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '12px', letterSpacing: '0.06em', textTransform: 'uppercase' }}>{t.daily.result}</div>
            <div style={{ fontFamily: 'var(--font-body)', fontWeight: 800, fontSize: '22px', color: result.win ? 'var(--green)' : 'var(--color-down)', marginBottom: '8px' }}>
              {result.win ? t.daily.correct : t.daily.wrong}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
              {t.daily.youPlayed} {result.choice.toUpperCase()} · {result.direction === 'up' ? t.daily.priceUp : result.direction === 'down' ? t.daily.priceDown : t.daily.priceFlat}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              {t.daily.next} {timeLeft}
            </div>
            <ShareButton onShare={shareResult} shareStatus={shareStatus} />
            {user?.username && (
              <button
                onClick={() => {
                  navigator.clipboard.writeText(`https://tradiko.dev?ref=@${user.username}`);
                  setCopiedInvite(true);
                  setTimeout(() => setCopiedInvite(false), 2000);
                }}
                style={{ marginTop: '8px', width: '100%', padding: '10px', background: 'transparent', border: '1px dashed var(--bd2)', borderRadius: '6px', color: copiedInvite ? 'var(--green)' : 'var(--text-muted)', fontFamily: 'var(--font-body)', fontSize: '12px', cursor: 'pointer', letterSpacing: '0.06em', transition: 'all 0.15s' }}
              >
                {copiedInvite ? t.friends.inviteCopied : t.friends.inviteDaily}
              </button>
            )}
          </div>
          <div style={{ marginTop: '16px', background: 'var(--bg-surface)', border: '0.5px solid var(--border-default)', borderRadius: 'var(--radius-lg)', padding: '16px', textAlign: 'center' }}>
            <div style={{ fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '8px' }}>{t.daily.comeBack}</div>
            <div style={{ fontFamily: 'var(--font-body)', fontSize: '13px', fontWeight: 700, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{t.daily.comeBackSub}</div>
          </div>
          </>
        )}

        {floatingXP && (
          <div style={{
            position: 'fixed',
            top: '40%',
            left: '50%',
            transform: 'translateX(-50%)',
            fontFamily: 'var(--font-body)',
            fontWeight: 800,
            fontSize: '28px',
            color: 'var(--green)',
            zIndex: 9999,
            pointerEvents: 'none',
            animation: 'floatUp 2s ease forwards',
          }}>
            +{floatingXP} XP
          </div>
        )}
      </div>
      {newBadge && <BadgeNotification badge={newBadge} onDone={() => setNewBadge(null)} />}
      {missionToast[0] && <MissionNotification data={missionToast[0]} onDone={() => setMissionToast(q => q.slice(1))} />}
      <EffectOverlay effect={activeCosmetics?.effect} active={activeEffect} />
    </div>
  );
}