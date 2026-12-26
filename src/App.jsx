import { useState, useRef, useCallback, useEffect } from "react";
import { io } from 'socket.io-client';
import { SERVER } from './config.js';
import { trackEvent } from './analytics.js';
import Pricing from './Pricing.jsx';
import { ASSETS } from './assets.js';
import Chart from "./Chart";
import Home from "./Home";
import { useLang } from './LangContext.jsx';
import Arena from './Arena.jsx';
import { copyToClipboard } from './utils/share.js';
import { playWin, playLose, playClick, playStreak } from './sounds.js';
import Legal from './Legal.jsx';
import Privacy from './Privacy.jsx';
import Support from './Support.jsx';
import { BADGES, unlockBadge } from './badges.js';
import BadgeNotification from './BadgeNotification.jsx';
import Badges from './Badges.jsx';
import Daily from './Daily.jsx';
import NotificationBanner from './NotificationBanner.jsx';
import { addXP, getXP, getLevel, getNextLevel, getProgress } from './levels.js';
import Historical from './Historical.jsx';
import { useAuth } from './AuthContext';
import Tournament from './Tournament.jsx';
import Survival from './Survival.jsx';
import Shop from './Shop.jsx';
import Portfolio from './Portfolio.jsx';
import League from './League.jsx';
import LeagueList from './LeagueList.jsx';
import Friends from './Friends.jsx';
import EffectOverlay from './EffectOverlay.jsx';
import ChallengeNotification from './ChallengeNotification.jsx';
import PublicProfile from './PublicProfile.jsx';
import Tutorial from './Tutorial.jsx';
import Landing from './Landing.jsx';
import Stats from './Stats.jsx';
import { incrementMission, recordModePlayed, incrementWeeklyMission, recordWeeklyModePlayed } from './missions.js';
import MissionNotification from './MissionNotification.jsx';
import Settings from './Settings.jsx';
import JoinAcademy from './JoinAcademy.jsx';
import TeacherDashboard from './TeacherDashboard.jsx';
import { LevelIcon } from './components/AppIcons.jsx';
import StudentDashboard from './StudentDashboard.jsx';
import AppLayout from './components/layout/AppLayout.jsx';
import ModesPage from './components/ModesPage.jsx';
import GameThemeBg from './GameThemeBg.jsx';
import BattlePass from './BattlePass.jsx';
import TradingMode from './TradingMode.jsx';
import BattlePassNotification from './BattlePassNotification.jsx';
import { useBattlePass } from './BattlePassContext.jsx';
import { TextTabs } from './components/ui';
import Inventory from './Inventory.jsx';
import ConceptScreen from './ConceptScreen.jsx';


const SCREEN_TO_PATH = {
  home:            '/',
  game:            '/play',
  daily:           '/daily',
  survival:        '/survival',
  historical:      '/historical',
  arena:           '/arena',
  tournament:      '/tournament',
  portfolio:       '/portfolio',
  league:          '/leagues',
  shop:            '/shop',
  stats:           '/profile',
  battle_pass:     '/pass',
  concept_library: '/library',
};

function pathToScreen(pathname) {
  if (pathname.startsWith('/u/'))          return { screen: 'public_profile', extra: null };
  if (pathname === '/privacy')             return { screen: 'privacy',         extra: null };
  if (pathname === '/support')             return { screen: 'support',         extra: null };
  if (pathname === '/play')                return { screen: 'game',            extra: null };
  if (pathname === '/daily')               return { screen: 'daily',           extra: null };
  if (pathname === '/survival')            return { screen: 'survival',        extra: null };
  if (pathname.startsWith('/historical/')) return { screen: 'historical',      extra: pathname.slice(12) };
  if (pathname === '/historical')          return { screen: 'historical',      extra: null };
  if (pathname === '/arena')               return { screen: 'arena',           extra: null };
  if (pathname === '/tournament')          return { screen: 'tournament',      extra: null };
  if (pathname === '/portfolio')           return { screen: 'portfolio',       extra: null };
  if (pathname.startsWith('/leagues/'))    return { screen: 'league',          extra: pathname.slice(9) };
  if (pathname === '/leagues')             return { screen: 'league',          extra: null };
  if (pathname === '/shop')                return { screen: 'shop',            extra: null };
  if (pathname === '/profile')             return { screen: 'stats',           extra: null };
  if (pathname === '/pass')                return { screen: 'battle_pass',     extra: null };
  if (pathname.startsWith('/library'))     return { screen: 'concept_library', extra: null };
  return { screen: 'home', extra: null };
}

const CATEGORIES = [
  { id: 'all',         labelKey: 'all'         },
  { id: 'crypto',      labelKey: 'crypto'      },
  { id: 'forex',       labelKey: 'forex'       },
  { id: 'indices',     labelKey: 'indices'     },
  { id: 'commodities', labelKey: 'commodities' },
  { id: 'stocks',      labelKey: 'stocks'      },
];

function randomAsset(cat = 'all') {
  const pool = cat === 'all' ? ASSETS : ASSETS.filter(a => a.cat === cat);
  return pool[Math.floor(Math.random() * pool.length)];
}

export default function App() {
  const [screen,      setScreen]    = useState(() => pathToScreen(window.location.pathname).screen);
  const [publicProfileUsername, setPublicProfileUsername] = useState(() => {
    const p = window.location.pathname;
    return p.startsWith('/u/') ? p.split('/u/')[1] || null : null;
  });
  const [leagueId, setLeagueId] = useState(() => {
    const { screen, extra } = pathToScreen(window.location.pathname);
    return screen === 'league' ? extra : null;
  });
  const [historicalEventId, setHistoricalEventId] = useState(() => {
    const { screen, extra } = pathToScreen(window.location.pathname);
    return screen === 'historical' ? extra : null;
  });
  const [leaguesState, setLeaguesState] = useState({ status: 'idle', list: [] });
  const [prevScreen, setPrevScreen] = useState('home');
  const [academyTournamentCtx, setAcademyTournamentCtx] = useState(null); // { academyId, tournamentId }
  const [showLanding,  setShowLanding]  = useState(() => !localStorage.getItem('tradaria_landing_seen'));
  const [showTutorial, setShowTutorial] = useState(false);
  const [category,    setCategory]  = useState('all');
  const [asset,       setAsset]     = useState(() => randomAsset('all'));
  const [phase,       setPhase]     = useState('choose');
  const [result,      setResult]    = useState(null);
  const [score,       setScore]     = useState(0);
  const [streak,      setStreak]    = useState(0);
  const [round,       setRound]     = useState(1);
  const [history,     setHistory]   = useState([]);
  const [selected,    setSelected]  = useState(null);
  const [gameOver,    setGameOver]  = useState(false);
  const [revealing,   setRevealing] = useState(false);
  const [highscore,   setHighscore] = useState(() => parseInt(localStorage.getItem('tradaria_highscore') || '0'));
  const [newBadge,    setNewBadge]  = useState(null);
  const [personalStats, setPersonalStats] = useState(null);
  const [xp,          setXp]        = useState(() => getXP());
  const [floatingXP,  setFloatingXP]= useState(null);
  const [activeEffect,setActiveEffect] = useState(false);
  const [missionToast, setMissionToast] = useState([]);
  const pushMission = data => setMissionToast(q => [...q, data]);
  const [bpLevelUp,   setBpLevelUp]   = useState(null); // newLevel when Trader Pass levels up
  const floatingXPKeyRef = useRef(0);
  const gameStartRef     = useRef(Date.now());
  const wonCatsRef       = useRef(new Set());
  const sessionTokenRef  = useRef(null);
  const failCountRef     = useRef(0);
  const [serverRound,   setServerRound]   = useState(null); // {visible,assetName,interval,roundNum} from /game/round/start
  const serverRoundRef  = useRef(null);                     // mirror for makeChoice (avoids stale closure)
  const [selectedRounds, setSelectedRounds] = useState(25);
  const selectedRoundsRef = useRef(25);
  const [roundsPicked,  setRoundsPicked]  = useState(false);
  const [chartReady, setChartReady] = useState(false);
  const [chartLoadError, setChartLoadError] = useState(false);
  const [pricingFromTournament, setPricingFromTournament] = useState(false);
  const [shareStatus, setShareStatus] = useState('idle');

  const { syncProgress, activeCosmetics = {}, user, checkLevelUp } = useAuth();
  const { refreshBattlePass } = useBattlePass();
  const { lang, setLang, t } = useLang();
  const chartRef = useRef(null);

  const fetchSessionToken = useCallback(async (mode, category = 'all', rounds = 25) => {
    const tok = localStorage.getItem('tradaria_token');
    if (!tok) return;
    try {
      const r = await fetch(`${SERVER}/game/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, rounds }),
      });
      const d = await r.json();
      if (d.sessionToken) {
        sessionTokenRef.current = d.sessionToken;
        if (mode === 'guess') {
          const rr = await fetch(`${SERVER}/game/round/start`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionToken: d.sessionToken, category }),
          });
          const rd = await rr.json();
          if (!rd.error && rd.visible) {
            serverRoundRef.current = rd;
            setServerRound(rd);
          }
        }
      }
    } catch (_) {}
  }, []);

  // ── Challenge socket (global, lives while user is logged in) ──────
  const challengeSocketRef          = useRef(null);
  const [challengeSocket,     setChallengeSocket]     = useState(null);
  const [pendingChallenge,    setPendingChallenge]    = useState(null); // incoming
  const [challengeRoomCode,   setChallengeRoomCode]   = useState(null);
  const [asyncDuelCode,       setAsyncDuelCode]       = useState(null);

  useEffect(() => {
    if (!user?.username) return;
    const socket = io(SERVER, { reconnection: true });
    challengeSocketRef.current = socket;
    setChallengeSocket(socket);
    socket.on('connect', () => socket.emit('user:register', { username: user.username, token: localStorage.getItem('tradaria_token') }));
    socket.on('friend:challenged', ({ challengerUsername, roomCode }) => {
      setPendingChallenge({ challengerUsername, roomCode });
    });
    socket.on('friend:challenge:ready', ({ roomCode }) => {
      setPendingChallenge(null);
      setChallengeRoomCode(roomCode);
      setScreen('arena');
    });
    return () => { socket.disconnect(); challengeSocketRef.current = null; setChallengeSocket(null); };
  }, [user?.username]);

  async function loadLeagues(silent = false) {
    const tok = localStorage.getItem('tradaria_token');
    if (!tok) return;
    if (!silent) setLeaguesState(s => ({ ...s, status: 'loading' }));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const r = await fetch(`${SERVER}/leagues/mine`, {
        headers: { Authorization: `Bearer ${tok}` },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!r.ok) throw new Error('not ok');
      const data = await r.json();
      setLeaguesState({ status: 'done', list: Array.isArray(data) ? data : [] });
    } catch {
      clearTimeout(timer);
      setLeaguesState(s => ({ status: s.status === 'done' ? 'done' : 'error', list: s.list }));
    }
  }

  useEffect(() => {
    if (!user) {
      setLeagueId(null);
      setLeaguesState({ status: 'idle', list: [] });
      return;
    }
    // Re-sync XP to server's authoritative value to prevent stale XP from a previous account
    const correctXp = Math.max(user.xp ?? 0, parseInt(localStorage.getItem('tradaria_xp') || '0'));
    localStorage.setItem('tradaria_xp', String(correctXp));
    setXp(correctXp);
    setLeagueId(null);
    loadLeagues();
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps


  // When the server provides a new round, update the asset so Chart renders only visible candles.
  useEffect(() => {
    if (!serverRound) return;
    setChartLoadError(false);
    failCountRef.current = 0;
    setChartReady(false);
    const matchedCat = ASSETS.find(a => a.name === serverRound.assetName)?.cat || 'crypto';
    setAsset({
      name: serverRound.assetName,
      tf:   serverRound.interval,
      vol:  0.02, cat: matchedCat, candle: null, binance: null, yahoo: null, alphavantage: null,
      base: () => 0,
      _dailyVisible: serverRound.visible,
      _dailyFuture:  [],
    });
  }, [serverRound]);

  useEffect(() => {
    if (screen === 'game') setRoundsPicked(false);
  }, [screen]);

  const screenRef = useRef(screen);
  useEffect(() => { screenRef.current = screen; }, [screen]);

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('code')) {
      const initPath = window.location.pathname;
      if (initPath !== '/') {
        // Deep link: insert home so browser back goes to /
        window.history.replaceState({ screen: 'home' }, '', '/');
        window.history.pushState({ screen: pathToScreen(initPath).screen }, '', initPath);
      } else {
        window.history.replaceState({ screen: 'home' }, '', '/');
      }
    }
    const onPopState = () => {
      const { screen: s, extra } = pathToScreen(window.location.pathname);
      setPrevScreen(screenRef.current);
      setScreen(s);
      if (s === 'league')         setLeagueId(extra || null);
      if (s === 'historical')     setHistoricalEventId(extra || null);
      if (s === 'public_profile') setPublicProfileUsername(window.location.pathname.split('/u/')[1] || null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelect = (newScreen) => {
    if (newScreen === 'league') {
      setLeagueId(null);
      if (leaguesState.status === 'done') {
        loadLeagues(true); // silent background refresh
      } else if (leaguesState.status !== 'loading') {
        loadLeagues(false); // show spinner first time or after error
      }
    }
    setPrevScreen(screen);
    setScreen(newScreen);
    trackEvent('screen_view', { screen_name: newScreen });
    window.scrollTo(0, 0);
    window.history.pushState({ screen: newScreen }, '', SCREEN_TO_PATH[newScreen] || '/');
  };

  function handleAcceptChallenge() {
    if (!pendingChallenge) return;
    challengeSocketRef.current?.emit('friend:challenge:accept', { roomCode: pendingChallenge.roomCode });
    setPendingChallenge(null);
  }

  function handleRejectChallenge() {
    if (!pendingChallenge) return;
    challengeSocketRef.current?.emit('friend:challenge:reject', { roomCode: pendingChallenge.roomCode });
    setPendingChallenge(null);
  }

  const challengeOverlay = pendingChallenge ? (
    <ChallengeNotification
      challenge={pendingChallenge}
      onAccept={handleAcceptChallenge}
      onReject={handleRejectChallenge}
    />
  ) : null;

 useEffect(() => {
     const root = document.getElementById('root');
     if (!root) return;
     root.classList.remove('theme_matrix', 'theme_blood', 'theme_gold', 'theme_midnight', 'theme_aurora');
     if (activeCosmetics?.theme) root.classList.add(activeCosmetics.theme);
   }, [activeCosmetics?.theme]);

  useEffect(() => {
    if (screen !== 'game') return;
    const userId = user?.id || user?._id;
    const tKey = userId ? `tradiko_tutorial_seen_${userId}` : 'tradiko_tutorial_seen';
    if (localStorage.getItem('tradaria_tutorial_done') || parseInt(localStorage.getItem('tradaria_highscore') || '0') > 0) {
      if (!localStorage.getItem(tKey)) localStorage.setItem(tKey, '1');
    } else if (!localStorage.getItem(tKey)) {
      setShowTutorial(true);
    }
  }, [screen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user?.role) return;
    const params  = new URLSearchParams(window.location.search);
    const payment = params.get('payment');
    if ((payment === 'success' || payment === 'cancelled') && user.role === 'teacher') {
      setScreen('teacher_dashboard');
    }
  }, [user?.role]);

  useEffect(() => {
    const params   = new URLSearchParams(window.location.search);
    const retoCode = params.get('reto');
    if (retoCode) {
      setAsyncDuelCode(retoCode.toUpperCase());
      setScreen('arena');
    }
  }, []);
  function analyzeCandles(candles) {
  if (!candles || candles.length < 5) return null;
   const last5    = candles.slice(-5);
   const green    = last5.filter(c => c.close > c.open).length;
   const red      = last5.length - green;
   const visible  = candles.slice(-20);
   const first    = visible[0].close;
   const last     = visible[visible.length - 1].close;
   const change   = ((last - first) / first) * 100;
   const trend    = change > 0.5 ? 'bullish' : change < -0.5 ? 'bearish' : 'neutral';
   const ranges   = candles.map(c => (c.high - c.low) / c.close * 100);
   const avgRange = ranges.reduce((a, b) => a + b, 0) / ranges.length;
   const vol      = avgRange < 0.5 ? 'low' : avgRange < 1.5 ? 'medium' : 'high';
   return { trend, green, red, change, vol };
 }

  function tryUnlockBadge(id) {
    const unlocked = unlockBadge(id);
    if (unlocked) {
      const badge = BADGES.find(b => b.id === id);
      if (badge) setNewBadge(badge);
      const badges = JSON.parse(localStorage.getItem('tradaria_badges') || '[]');
      const xp = getXP();
      syncProgress(xp, badges);
      trackEvent('badge_unlocked', { badge_id: id });
    }
  }

  function earnXP(amount) {
    const prevXP = getXP();
    const newXP  = addXP(amount);
    setXp(newXP);
    checkLevelUp(prevXP, newXP);
    setFloatingXP(null);
    setTimeout(() => {
      floatingXPKeyRef.current += 1;
      setFloatingXP(amount);
      setTimeout(() => setFloatingXP(null), 2000);
    }, 50);
    const badges = JSON.parse(localStorage.getItem('tradaria_badges') || '[]');
    syncProgress(newXP, badges);
  }

  function triggerEffect() {
    setActiveEffect(true);
    setTimeout(() => setActiveEffect(false), 1500);
  }

  function updateDailyStreak() {
    const today      = new Date().toISOString().split('T')[0];
    const lastPlayed = localStorage.getItem('tradaria_daily_last');
    const yesterday  = new Date(Date.now() - 86400000).toISOString().split('T')[0];
    if (lastPlayed === today) return;
    const current   = parseInt(localStorage.getItem('tradaria_daily_streak') || '0');
    const newStreak = lastPlayed === yesterday ? current + 1 : 1;
    localStorage.setItem('tradaria_daily_streak', String(newStreak));
    localStorage.setItem('tradaria_daily_last', today);
    if (newStreak >= 3)   tryUnlockBadge('consistent');
    if (newStreak >= 7)   tryUnlockBadge('dedicated');
    if (newStreak >= 14)  tryUnlockBadge('streak_14');
    if (newStreak >= 30)  tryUnlockBadge('legend');
    if (newStreak >= 60)  tryUnlockBadge('streak_60');
    if (newStreak >= 100) tryUnlockBadge('streak_100');
  }

  // Shared post-round logic (badges, missions, sounds, XP) — called from both server and client paths.
  const applyRoundOutcome = useCallback((choice, win, neutral, pts, pctMove, direction, svrStreak, svrScore) => {
    if (win && !neutral) {
      if (svrScore > highscore) { setHighscore(svrScore); localStorage.setItem('tradaria_highscore', String(svrScore)); }
      if (svrStreak >= 3) playStreak(); else playWin();
      triggerEffect();
      earnXP(10);
      localStorage.setItem('tradaria_lose_streak', '0');
    } else if (win && neutral) {
      if (svrScore > highscore) { setHighscore(svrScore); localStorage.setItem('tradaria_highscore', String(svrScore)); }
      playWin();
      triggerEffect();
      earnXP(5);
      localStorage.setItem('tradaria_lose_streak', '0');
    } else if (!win && !neutral) {
      playLose();
      const loseStreak = parseInt(localStorage.getItem('tradaria_lose_streak') || '0') + 1;
      localStorage.setItem('tradaria_lose_streak', String(loseStreak));
      if (loseStreak >= 10) tryUnlockBadge('rekt');
    }
    if (win && svrStreak >= 5)  tryUnlockBadge('sniper');
    if (win && svrStreak >= 10) tryUnlockBadge('on_fire');
    if (choice === 'skip' && win) {
      const ss = parseInt(localStorage.getItem('tradaria_skip_streak') || '0') + 1;
      localStorage.setItem('tradaria_skip_streak', String(ss));
      if (ss >= 3) tryUnlockBadge('diamond_hands');
    } else {
      localStorage.setItem('tradaria_skip_streak', '0');
    }
    if (asset.name === 'BTC/USD' && win) {
      const bw = parseInt(localStorage.getItem('tradaria_btc_wins') || '0') + 1;
      localStorage.setItem('tradaria_btc_wins', String(bw));
      if (bw >= 10) tryUnlockBadge('bitcoin_maxi');
    }
    if (asset.cat === 'forex' && win) {
      const fs = parseInt(localStorage.getItem('tradaria_forex_streak') || '0') + 1;
      localStorage.setItem('tradaria_forex_streak', String(fs));
      if (fs >= 5) tryUnlockBadge('forex_king');
    } else if (asset.cat === 'forex' && !win) {
      localStorage.setItem('tradaria_forex_streak', '0');
    }
    if (win && asset.base && asset.base() >= 10000) {
      const ww = parseInt(localStorage.getItem('tradaria_whale_wins') || '0') + 1;
      localStorage.setItem('tradaria_whale_wins', String(ww));
      if (ww >= 3) tryUnlockBadge('whale');
    } else if (!win) {
      localStorage.setItem('tradaria_whale_wins', '0');
    }
    if (win) wonCatsRef.current.add(asset.cat);
    if (win) {
      const r1 = incrementMission('correct_10');
      if (r1.completed) pushMission({ xpEarned: r1.xpEarned, title: r1.mission.title });
      const wr1 = incrementWeeklyMission('weekly_correct_50');
      if (wr1.completed) pushMission({ xpEarned: wr1.xpEarned, title: wr1.mission.title });
      if (svrStreak === 3) { const r2 = incrementMission('play_3_guess', 3); if (r2.completed) pushMission({ xpEarned: r2.xpEarned, title: r2.mission.title }); }
      if (svrStreak === 5) { const r3 = incrementMission('streak_5', 5);    if (r3.completed) pushMission({ xpEarned: r3.xpEarned, title: r3.mission.title }); }
      if (choice === 'skip') { const r4 = incrementMission('no_trade_3'); if (r4.completed) pushMission({ xpEarned: r4.xpEarned, title: r4.mission.title }); }
    }
  }, [asset, highscore]); // eslint-disable-line react-hooks/exhaustive-deps

  const makeChoice = useCallback((choice) => {
    if (phase !== 'choose') return;

    const tok = localStorage.getItem('tradaria_token');

    // ── Server-side path (logged-in users) ────────────────────────
    if (tok && sessionTokenRef.current && serverRoundRef.current) {
      updateDailyStreak();
      playClick();
      setSelected(choice);
      setPhase('reveal');
      setRevealing(true);

      fetch(`${SERVER}/game/round/submit`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionToken: sessionTokenRef.current, choice }),
      }).then(r => r.json()).then(data => {
        if (data.error) { setPhase('choose'); setRevealing(false); return; }
        const { future, win, direction, pctMove, pts, score: svrScore, streak: svrStreak, completed } = data;
        const neutral = choice === 'skip';
        setScore(svrScore);
        setStreak(svrStreak);
        chartRef.current?.revealFuture(future, () => setRevealing(false));
        applyRoundOutcome(choice, win, neutral, pts, pctMove, direction, svrStreak, svrScore);
        const outcome = win && !neutral ? 'win' : !win && !neutral ? 'lose' : 'skip';
        setHistory(h => [...h, outcome]);
        const displayPts = pts < 0 ? svrScore - score : pts;
        setResult({ win, neutral, pts: displayPts, pctMove, direction, choice });
        if (completed) {
          if ((Date.now() - gameStartRef.current) / 1000 < 180) tryUnlockBadge('secret_speedrun');
          setTimeout(() => setGameOver(true), 2000);
        }
      }).catch(() => { setPhase('choose'); setRevealing(false); });
      return;
    }

    // ── Client-side fallback (anonymous / no session) ─────────────
    const candles   = chartRef.current.getCandles();
    const lastClose = candles[candles.length - 1].close;
    const future    = chartRef.current.getRealReveal?.() ?? null;
    if (!future || !future.length) {
      failCountRef.current += 1;
      if (failCountRef.current >= 2) { setChartLoadError(true); }
      else { setChartReady(false); setAsset(randomAsset(category)); }
      return;
    }
    failCountRef.current = 0;

    updateDailyStreak();
    playClick();
    setSelected(choice);
    setPhase('reveal');
    setRevealing(true);

    const lastReveal = future[future.length - 1].close;
    const pctMove    = (lastReveal - lastClose) / lastClose * 100;
    const direction  = pctMove > 0.1 ? 'up' : pctMove < -0.1 ? 'down' : 'flat';

    chartRef.current.revealFuture(future, () => setRevealing(false));

    const win     = (choice === 'long'  && direction === 'up')
                 || (choice === 'short' && direction === 'down')
                 || (choice === 'skip'  && direction === 'flat');
    const neutral = choice === 'skip';

    let pts = 0;
    if (win && !neutral) {
      pts = 100 + streak * 10;
      const newScore = score + pts;
      setScore(newScore);
      setStreak(s => s + 1);
      applyRoundOutcome(choice, win, neutral, pts, pctMove, direction, streak + 1, newScore);
    } else if (win && neutral) {
      pts = 50;
      const newScore = score + pts;
      setScore(newScore);
      setStreak(s => s + 1);
      applyRoundOutcome(choice, win, neutral, pts, pctMove, direction, streak + 1, newScore);
    } else if (!win && !neutral) {
      pts = -50;
      setScore(s => Math.max(0, s + pts));
      setStreak(0);
      applyRoundOutcome(choice, win, neutral, pts, pctMove, direction, 0, Math.max(0, score + pts));
    }

    const outcome = win && !neutral ? 'win' : !win && !neutral ? 'lose' : 'skip';
    setHistory(h => [...h, outcome]);
    const effectivePts = pts < 0 ? Math.max(0, score + pts) - score : pts;
    setResult({ win, neutral, pts: effectivePts, pctMove, direction, choice });
  }, [phase, asset, streak, score, highscore, applyRoundOutcome]);

  // Client-path game-over after selectedRounds (server path uses `completed` flag)
  useEffect(() => {
    if (gameOver || !roundsPicked || screen !== 'game' || serverRoundRef.current) return;
    if (history.length >= selectedRoundsRef.current) {
      const id = setTimeout(() => setGameOver(true), 2000);
      return () => clearTimeout(id);
    }
  }, [history.length, roundsPicked, gameOver, screen]);

  useEffect(() => {
    if (!gameOver) return;
    const wins     = history.filter(h => h === 'win').length;
    const losses   = history.filter(h => h === 'lose').length;
    const nonSkips = history.filter(h => h !== 'skip').length;
    const acc      = nonSkips > 0 ? Math.round(wins / nonSkips * 100) : 0;
    trackEvent('classic_end', { rounds: history.length, score, accuracy: acc, wins });
    const token = localStorage.getItem('tradaria_token');
    if (!token) return;
    const maxStr   = history.reduce((m, h, i) => { if (h !== 'win') return m; let s = 1; while (history[i+s] === 'win') s++; return Math.max(m, s); }, 0);
    fetch(`${SERVER}/stats/game`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'guess', score, correct: wins, wrong: losses, accuracy: acc, streak: maxStr, rounds: history.length, sessionToken: sessionTokenRef.current }),
    }).then(r => r.json()).then(data => {
      if (data?.ok || data?.bpProgress) refreshBattlePass({ force: true });
      if (data?.bpProgress?.leveledUp) setBpLevelUp(data.bpProgress.newLevel);
    }).catch(() => {});
    fetch(`${SERVER}/stats/personal`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json()).then(setPersonalStats).catch(() => {});
  }, [gameOver]);

  const changeCategory = async (cat) => {
    failCountRef.current = 0;
    setChartLoadError(false);
    setChartReady(false);
    setCategory(cat);
    setPhase('choose');
    setResult(null);
    setSelected(null);

    const tok = localStorage.getItem('tradaria_token');
    if (tok && sessionTokenRef.current) {
      try {
        const rr = await fetch(`${SERVER}/game/round/start`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionToken: sessionTokenRef.current, category: cat }),
        });
        const rd = await rr.json();
        if (!rd.error && rd.visible) { serverRoundRef.current = rd; setServerRound(rd); return; }
      } catch (_) {}
    }
    serverRoundRef.current = null;
    setServerRound(null);
    setAsset(randomAsset(cat));
  };

  const nextRound = async () => {
    failCountRef.current = 0;
    setChartLoadError(false);
    setChartReady(false);
    const mr = incrementMission('play_5_guess');
    if (mr.completed) pushMission({ xpEarned: mr.xpEarned, title: mr.mission.title });
    const modeR = recordModePlayed('guess');
    if (modeR.completed) pushMission({ xpEarned: modeR.xpEarned, title: modeR.mission.title });
    recordWeeklyModePlayed('guess');
    setRound(r => r + 1);
    setPhase('choose');
    setResult(null);
    setSelected(null);

    const tok = localStorage.getItem('tradaria_token');
    if (tok && sessionTokenRef.current) {
      try {
        const rr = await fetch(`${SERVER}/game/round/start`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionToken: sessionTokenRef.current, category }),
        });
        const rd = await rr.json();
        if (!rd.error && rd.visible) {
          serverRoundRef.current = rd;
          setServerRound(rd);
          return;
        }
      } catch (_) {}
    }
    // Fallback: client-side random asset (anonymous or server unavailable)
    const next = randomAsset(category);
    serverRoundRef.current = null;
    setServerRound(null);
    setAsset(next);
  };

  const goHome = () => {
    failCountRef.current = 0;
    setChartLoadError(false);
    sessionTokenRef.current = null;
    serverRoundRef.current  = null;
    setServerRound(null);
    setRoundsPicked(false);
    setGameOver(false);
    setScreen('home');
    window.history.pushState({ screen: 'home' }, '', '/');
    setAsset(randomAsset('all'));
    setCategory('all');
    setPhase('choose');
    setResult(null);
    setSelected(null);
    setRound(1);
    setScore(0);
    setStreak(0);
    setHistory([]);
    wonCatsRef.current = new Set();
  };

  const playAgain = () => {
    failCountRef.current = 0;
    setChartLoadError(false);
    const wins     = history.filter(h => h === 'win').length;
    const nonSkips = history.filter(h => h !== 'skip').length;
    const acc      = nonSkips > 0 ? Math.round(wins / nonSkips * 100) : 0;
    if (acc >= 90) tryUnlockBadge('big_brain');
    if (acc === 100 && nonSkips === 25) tryUnlockBadge('perfectionist');
    if (wins === 25) tryUnlockBadge('secret_allgreen');
    if (wonCatsRef.current.size >= 4) tryUnlockBadge('all_rounder');
    gameStartRef.current = Date.now();
    wonCatsRef.current = new Set();
    sessionTokenRef.current = null;
    serverRoundRef.current  = null;
    setServerRound(null);
    fetchSessionToken('guess', category, selectedRoundsRef.current);
    setGameOver(false);
    setRound(1);
    setScore(0);
    setStreak(0);
    setHistory([]);
    setResult(null);
    setSelected(null);
    setPhase('choose');
    setAsset(randomAsset(category));
  };

  const shareResult = async () => {
    const wins      = history.filter(h => h === 'win').length;
    const losses    = history.filter(h => h === 'lose').length;
    const accuracy  = Math.round(wins / (wins + losses || 1) * 100);
    const maxStreak = history.reduce((acc, h, i) => {
      if (h !== 'win') return acc;
      let s = 1;
      while (history[i + s] === 'win') s++;
      return Math.max(acc, s);
    }, 0);
    const bar  = history.map(h => h === 'win' ? '✅' : h === 'lose' ? '❌' : '➖').join('');
    const text = `🎯 Tradiko Classic Mode\n${wins}/${selectedRounds} correct · ${accuracy}% accuracy\n🔥 Best streak: ${maxStreak}x · ${score} pts\n${bar}\ntradiko.dev #Tradiko`;
    const ok = await copyToClipboard(text);
    if (ok) trackEvent('share', { mode: 'classic' });
    setShareStatus(ok ? 'copied' : 'error');
    setTimeout(() => setShareStatus('idle'), 2000);
  };

  // ── Game Over ─────────────────────────────────────────────────────
  if (gameOver) {
    const wins      = history.filter(h => h === 'win').length;
    const losses    = history.filter(h => h === 'lose').length;
    const accuracy  = Math.round(wins / (wins + losses || 1) * 100);
    const maxStreak = history.reduce((acc, h, i) => {
      if (h !== 'win') return acc;
      let s = 1;
      while (history[i + s] === 'win') s++;
      return Math.max(acc, s);
    }, 0);
    const level    = getLevel(xp);
    const next     = getNextLevel(xp);
    const progress = getProgress(xp);

    return (
      <>
      <GameThemeBg screen={screen} />
      <div id="gtm-root" className={activeCosmetics?.theme || ''} style={{ position: 'relative' }}>
        <div className="scanlines" />
        <div style={{ padding: '40px 28px 36px', position: 'relative', zIndex: 2 }}>

          <div style={{ marginBottom: '16px', padding: '12px 16px', background: 'var(--bg-card)', border: '1px solid var(--bd)', borderRadius: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <LevelIcon id={level.id} size={20} />
                <span style={{ fontFamily: 'var(--font-body)', fontWeight: 800, fontSize: '13px', color: 'var(--t1)' }}>{level.name}</span>
              </div>
              <span style={{ fontSize: '12px', color: 'var(--t6)', letterSpacing: '0.1em' }}>{xp} XP</span>
            </div>
            {next && (
              <>
                <div style={{ height: '4px', background: 'var(--bd)', borderRadius: '2px', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${progress}%`, background: 'var(--green)', borderRadius: '2px', transition: 'width 0.5s ease' }} />
                </div>
                <div style={{ fontSize: '12px', color: 'var(--t6)', marginTop: '4px', textAlign: 'right' }}>
                  <LevelIcon id={next.id} size={12} style={{ display: 'inline-block', verticalAlign: 'middle' }} /> {next.name} {t.game.xpToNext.replace('{n}', next.xp - xp)}
                </div>
              </>
            )}
          </div>

          <div id="share-card" style={{ background: 'var(--bg-page)', border: '1px solid var(--bd)', borderRadius: '12px', padding: '28px 24px', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
              <div style={{ fontFamily: 'var(--font-body)', fontWeight: 800, fontSize: '18px', color: 'var(--t1)' }}>
                {t.game.guessTheMarket}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--t6)', letterSpacing: '0.1em' }}>tradiko.dev</div>
            </div>
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <div style={{ fontFamily: 'var(--font-body)', fontWeight: 800, fontSize: '52px', color: 'var(--color-neutral)', letterSpacing: '-0.02em', lineHeight: 1 }}>
                {score}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--t5)', letterSpacing: '0.1em', textTransform: 'uppercase', marginTop: '4px' }}>
                {t.gameover.finalScore}
              </div>
              {score >= highscore && score > 0 && (
                <div style={{ marginTop: '8px', fontSize: '12px', color: 'var(--green)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                  {t.game.newHighscore}
                </div>
              )}
              <div style={{ fontSize: '12px', color: 'var(--t6)', marginTop: '4px' }}>{t.game.best}: {highscore}</div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '20px' }}>
              {[
                { label: t.gameover.correct,    value: wins,           color: 'var(--green)' },
                { label: t.gameover.accuracy,   value: accuracy + '%', color: 'var(--t2)' },
                { label: t.gameover.bestStreak, value: maxStreak+'x',  color: 'var(--color-neutral)' },
              ].map(s => (
                <div key={s.label} className="game-stat-card">
                  <div style={{ fontFamily: 'var(--font-body)', fontWeight: 800, fontSize: '22px', color: s.color }}>{s.value}</div>
                  <div style={{ fontSize: '12px', color: 'var(--t5)', letterSpacing: '0.06em', textTransform: 'uppercase', marginTop: '2px' }}>{s.label}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', justifyContent: 'center' }}>
              {history.map((h, i) => (
                <div key={i} style={{ width: '10px', height: '10px', borderRadius: '50%', background: h === 'win' ? 'var(--green)' : h === 'lose' ? 'var(--color-down)' : 'var(--color-neutral)' }} />
              ))}
            </div>
          </div>

          {personalStats && (
            <div style={{ marginBottom: '12px', padding: '12px 16px', background: 'var(--bg-page)', border: '1px solid var(--bd)', borderRadius: '8px' }}>
              <div style={{ fontSize: '12px', color: 'var(--t5)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: '8px', fontFamily: 'var(--font-body)' }}>{t.stats.myHistory}</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                {[
                  { label: t.stats.games,      value: personalStats.totalGames },
                  { label: t.stats.avgAccuracy, value: `${personalStats.avgAccuracy}%` },
                  { label: t.stats.bestStreak,  value: `${personalStats.bestStreak}x` },
                ].map(s => (
                  <div key={s.label} style={{ textAlign: 'center' }}>
                    <div style={{ fontFamily: 'var(--font-body)', fontWeight: 800, fontSize: '16px', color: 'var(--green)' }}>{s.value}</div>
                    <div style={{ fontSize: '12px', color: 'var(--t6)', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: '2px' }}>{s.label}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px', marginBottom: '10px' }}>
            <button onClick={shareResult}
              style={{ flex: 1, padding: '14px', background: shareStatus === 'error' ? 'rgba(224,85,85,0.08)' : 'rgba(0,229,160,0.08)', border: `1px solid ${shareStatus === 'error' ? 'var(--color-down)' : 'var(--green)'}`, borderRadius: '8px', color: shareStatus === 'error' ? 'var(--color-down)' : 'var(--green)', fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', cursor: 'pointer', transition: 'all 0.18s', boxShadow: shareStatus === 'error' ? 'none' : '0 0 20px rgba(0,229,160,0.08)' }}
            >
              {shareStatus === 'copied' ? t.common.shareCopied : shareStatus === 'error' ? t.common.shareError : t.common.shareBtn}
            </button>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button onClick={playAgain}
              style={{ flex: 1, padding: '14px', background: 'var(--bg-card)', border: '1px solid var(--bd2)', borderRadius: '8px', color: 'var(--t3)', fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', cursor: 'pointer', transition: 'all 0.18s' }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--green)'; e.currentTarget.style.color = 'var(--green)'; }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--bd2)'; e.currentTarget.style.color = 'var(--t3)'; }}
            >
              {t.gameover.playAgain}
            </button>
            <button onClick={goHome}
              style={{ flex: 1, padding: '14px', background: 'var(--bg-card)', border: '1px solid var(--bd2)', borderRadius: '8px', color: 'var(--t3)', fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', cursor: 'pointer', transition: 'all 0.18s' }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--t3)'; e.currentTarget.style.color = 'var(--t2)'; }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--bd2)'; e.currentTarget.style.color = 'var(--t3)'; }}
            >
              {t.gameover.menu}
            </button>
          </div>
        </div>
        {newBadge && <BadgeNotification badge={newBadge} onDone={() => setNewBadge(null)} />}
        {challengeOverlay}
      </div>
      </>
    );
  }

  // ── Landing ───────────────────────────────────────────────────────
  if (showLanding) {
    return (
      <Landing
        onEnter={() => setShowLanding(false)}
        onNavigate={(sc) => { setShowLanding(false); setScreen(sc); }}
      />
    );
  }

  // ── Modes ─────────────────────────────────────────────────────────
  if (screen === 'modes') return (
    <AppLayout currentScreen={screen} onSelect={handleSelect}>
      <ModesPage onSelect={handleSelect} />
    </AppLayout>
  );

  // ── Home ──────────────────────────────────────────────────────────
  if (screen === 'home') {
    return (
      <AppLayout currentScreen={screen} onSelect={handleSelect}>
        <Home onSelect={(mode) => {
          if (mode === 'arena')              handleSelect('arena');
          else if (mode === 'legal')         setScreen('legal');
          else if (mode === 'badges')        setScreen('badges');
          else if (mode === 'stats')         handleSelect('stats');
          else if (mode === 'daily')         handleSelect('daily');
          else if (mode === 'historical')    handleSelect('historical');
          else if (mode === 'tournament')    { setAcademyTournamentCtx(null); handleSelect('tournament'); }
          else if (mode === 'survival')      handleSelect('survival');
          else if (mode === 'shop')          handleSelect('shop');
          else if (mode === 'portfolio')     handleSelect('portfolio');
          else if (mode === 'friends')       setScreen('friends');
          else if (mode === 'settings')      setScreen('settings');
          else if (mode === 'inventory')     setScreen('inventory');
          else if (mode === 'battle_pass')   handleSelect('battle_pass');
          else if (mode === 'pricing')       setScreen('pricing');
          else if (mode === 'join_academy')      setScreen('join_academy');
          else if (mode === 'teacher_dashboard') setScreen('teacher_dashboard');
          else if (mode === 'student_dashboard') setScreen('student_dashboard');
          else if (mode === 'privacy')       setScreen('privacy');
          else if (mode === 'support')       setScreen('support');
          else if (mode === 'trading')       setScreen('trading');
          else if (mode === 'concept_of_day')    setScreen('concept_of_day');
          else if (mode === 'concept_library')   handleSelect('concept_library');
          else                               handleSelect('game');
        }} />
        <NotificationBanner />
        {challengeOverlay}
      </AppLayout>
    );
  }

  if (screen === 'concept_of_day')  return <ConceptScreen onBack={() => setScreen('home')} startView="detail" />;
  if (screen === 'concept_library') return <ConceptScreen onBack={() => window.history.back()} startView="library" />;
  if (screen === 'battle_pass') return <BattlePass onBack={() => { window.scrollTo(0,0); window.history.back(); }} onGoPricing={() => setScreen('pricing')} />;
  if (screen === 'trading')    return <TradingMode onBack={() => setScreen('home')} />;

  if (screen === 'arena') return (
    <>
      <GameThemeBg screen={screen} />
      <Arena onBack={() => { setChallengeRoomCode(null); setAsyncDuelCode(null); window.history.back(); }} challengeRoomCode={challengeRoomCode} asyncDuelCode={asyncDuelCode} />
      {challengeOverlay}
    </>
  );
  if (screen === 'pricing')    return <><Pricing    onBack={() => { setScreen('home'); setPricingFromTournament(false); }} fromTournament={pricingFromTournament} />{challengeOverlay}</>;
  if (screen === 'legal')      return <><Legal      onBack={() => setScreen('home')} />{challengeOverlay}</>;
  if (screen === 'privacy')    return <><Privacy    onSelect={setScreen} />{challengeOverlay}</>;
  if (screen === 'support')    return <><Support    onSelect={setScreen} />{challengeOverlay}</>;
  if (screen === 'badges')     return <><Badges     onBack={() => setScreen('home')} onSelect={handleSelect} />{challengeOverlay}</>;
  if (screen === 'stats')      return <AppLayout currentScreen={screen} onSelect={handleSelect}><Stats      onBack={() => window.history.back()} onSelect={handleSelect} />{challengeOverlay}</AppLayout>;
  if (screen === 'daily')      return <><GameThemeBg screen={screen} /><Daily      onBack={() => window.history.back()} />{challengeOverlay}</>;
  if (screen === 'historical') return <><GameThemeBg screen={screen} /><Historical
    initialEventId={historicalEventId}
    onEventSelected={(id) => window.history.replaceState({ screen: 'historical' }, '', '/historical/' + id)}
    onEventBack={() => window.history.replaceState({ screen: 'historical' }, '', '/historical')}
    onBack={() => window.history.back()}
  />{challengeOverlay}</>;
  if (screen === 'tournament') return <><GameThemeBg screen={screen} /><Tournament onBack={() => { setAcademyTournamentCtx(null); if (academyTournamentCtx) { setScreen('student_dashboard'); } else { window.history.back(); } }} onViewProfile={(uname) => { setPublicProfileUsername(uname); setScreen('public_profile'); window.history.pushState({}, '', `/u/${uname}`); }} onGoPricing={() => { setPricingFromTournament(true); setScreen('pricing'); }} academyTournamentId={academyTournamentCtx?.tournamentId ?? null} academyId={academyTournamentCtx?.academyId ?? null} />{challengeOverlay}</>;
  if (screen === 'survival')   return <><GameThemeBg screen={screen} /><Survival   onBack={() => window.history.back()} />{challengeOverlay}</>;
  if (screen === 'shop')       return <><Shop       onBack={() => window.history.back()} />{challengeOverlay}</>;
  if (screen === 'settings')   return <><Settings   onBack={() => setScreen('home')} onShowTutorial={() => setShowTutorial(true)} onGoPricing={() => setScreen('pricing')} />{showTutorial && <Tutorial onDone={() => setShowTutorial(false)} />}{challengeOverlay}</>;
  if (screen === 'inventory')  return <AppLayout currentScreen={screen} onSelect={handleSelect}><Inventory onBack={() => setScreen('stats')} /></AppLayout>;
  if (screen === 'portfolio')  return <AppLayout currentScreen={screen} onSelect={handleSelect}><Portfolio  onBack={() => window.history.back()} onViewProfile={(uname) => { setPublicProfileUsername(uname); setScreen('public_profile'); window.history.pushState({}, '', `/u/${uname}`); }} onOpenLeague={(id) => { setLeagueId(id); setScreen('league'); window.history.pushState({ screen: 'league', leagueId: id }, '', '/leagues/' + id); }} onGoPricing={() => setScreen('pricing')} />{challengeOverlay}</AppLayout>;
  if (screen === 'league') return (
    <AppLayout currentScreen={screen} onSelect={handleSelect}>
      {leagueId
        ? <League
            leagueId={leagueId}
            onBack={() => window.history.back()}
            onSwitchLeague={(id) => { setLeagueId(id); window.history.replaceState({ screen: 'league', leagueId: id }, '', '/leagues/' + id); }}
            onViewProfile={(uname) => { setPublicProfileUsername(uname); setScreen('public_profile'); window.history.pushState({}, '', `/u/${uname}`); }}
            onLeagueClosed={() => { setLeagueId(null); window.history.replaceState({ screen: 'league' }, '', '/leagues'); }}
          />
        : <LeagueList
            leaguesState={leaguesState}
            onRefreshLeagues={() => loadLeagues(false)}
            onOpenLeague={(id) => { setLeagueId(id); window.history.pushState({ screen: 'league', leagueId: id }, '', '/leagues/' + id); }}
            onBack={() => window.history.back()}
          />
      }
      {challengeOverlay}
    </AppLayout>
  );
  if (screen === 'join_academy')     return <JoinAcademy onBack={() => setScreen('home')} />;
  if (screen === 'student_dashboard') return <StudentDashboard onBack={() => setScreen('home')} onPlayTournament={(aId, tId) => { setAcademyTournamentCtx({ academyId: aId, tournamentId: tId }); setScreen('tournament'); }} />;
  if (screen === 'teacher_dashboard') return user?.role === 'teacher'
    ? <TeacherDashboard academyId={String(user.academyId)} onBack={() => setScreen('home')} />
    : null;
  if (screen === 'friends') return (
    <AppLayout currentScreen={screen} onSelect={handleSelect}>
      <Friends
        onBack={() => setScreen('home')}
        challengeSocket={challengeSocket}
        onViewProfile={(uname) => {
          setPublicProfileUsername(uname);
          setScreen('public_profile');
          window.history.pushState({}, '', `/u/${uname}`);
        }}
      />
      {challengeOverlay}
    </AppLayout>
  );

  if (screen === 'public_profile') return (
    <>
      <PublicProfile
        username={publicProfileUsername}
        onBack={() => window.history.back()}
        onChallenge={(uname) => {
          challengeSocketRef.current?.emit('friend:challenge', { targetUsername: uname });
          window.history.pushState({}, '', '/');
          setScreen('home');
        }}
      />
      {challengeOverlay}
    </>
  );

  // ── Game ──────────────────────────────────────────────────────────
  const cls      = result ? (result.win && !result.neutral ? 'win' : !result.win && !result.neutral ? 'lose' : 'neutral') : '';
  const recent   = history.slice(-12);
  const dirLabel = result ? (result.direction === 'up' ? t.game.up : result.direction === 'down' ? t.game.down : t.game.flatDir) : '';

  return (
    <>
    <GameThemeBg screen={screen} />
    <div id="gtm-root" className={activeCosmetics?.theme || ''} style={{ position: 'relative' }}>

      {/* Round picker — shown before first round is selected */}
      {!roundsPicked && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(6,11,16,0.92)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 999, padding: '24px' }}>
          <div style={{ fontFamily: 'var(--font-body)', fontWeight: 900, fontSize: '18px', color: 'var(--text-primary)', marginBottom: '8px', letterSpacing: '-0.01em' }}>{t.game.mode}</div>
          <div style={{ fontFamily: 'var(--font-body)', fontSize: '12px', color: 'var(--text-muted)', marginBottom: '28px', letterSpacing: '0.08em', textTransform: 'uppercase' }}>{t.game.round}s</div>
          <div style={{ display: 'flex', gap: '12px' }}>
            {[5, 10, 25].map(n => (
              <button key={n} onClick={() => {
                setSelectedRounds(n);
                selectedRoundsRef.current = n;
                setRoundsPicked(true);
                fetchSessionToken('guess', category, n);
                trackEvent('classic_start', { rounds: n });
              }}
                style={{ width: '72px', height: '72px', borderRadius: 'var(--radius-md)', background: 'var(--bg-card)', border: '1px solid var(--border-default)', color: 'var(--text-primary)', fontFamily: 'var(--font-body)', fontWeight: 900, fontSize: '22px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px', transition: 'border-color 0.15s, transform 0.1s' }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--green)'; e.currentTarget.style.transform = 'scale(1.04)'; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.transform = 'scale(1)'; }}
                onMouseDown={e => e.currentTarget.style.transform = 'scale(0.96)'}
                onMouseUp={e => e.currentTarget.style.transform = 'scale(1.04)'}
                onTouchStart={e => e.currentTarget.style.transform = 'scale(0.96)'}
                onTouchEnd={e => e.currentTarget.style.transform = 'scale(1.04)'}
              >
                <span>{n}</span>
                {n === 5 && <span style={{ fontSize: '9px', color: 'var(--text-muted)', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>quick</span>}
                {n === 25 && <span style={{ fontSize: '9px', color: 'var(--text-muted)', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>full</span>}
              </button>
            ))}
          </div>
          <button onClick={goHome} style={{ marginTop: '28px', background: 'transparent', border: 'none', color: 'var(--text-muted)', fontFamily: 'var(--font-body)', fontSize: '12px', cursor: 'pointer', padding: '4px 8px' }}>{t.game.back}</button>
        </div>
      )}

      {/* Header */}
      <div style={{ padding: '10px 16px 10px', background: 'var(--bg-surface)', borderBottom: '0.5px solid var(--border-default)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
          <button onClick={goHome}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 800, cursor: 'pointer', padding: 0 }}>
            {t.game.back}
          </button>
          <div style={{ fontFamily: 'var(--font-body)', fontWeight: 900, fontSize: '15px', color: 'var(--text-primary)' }}>
            {t.game.mode}
          </div>
          <TextTabs
            tabs={[{ value: 'en', label: 'EN' }, { value: 'es', label: 'ES' }, { value: 'de', label: 'DE' }]}
            active={lang}
            onChange={l => setLang(l)}
          />
        </div>
        <div style={{ display: 'flex', gap: '16px', justifyContent: 'center' }}>
          {[
            { label: t.game.round,  value: `${round}/${selectedRounds}`, color: 'var(--text-primary)' },
            { label: t.game.points, value: score,          color: 'var(--green)'        },
            { label: t.game.streak, value: streak,         color: streak > 0 ? 'var(--pink)' : 'var(--text-muted)' },
          ].map(({ label, value, color }) => (
            <div key={label} style={{ textAlign: 'center' }}>
              <div style={{ fontFamily: 'var(--font-body)', fontSize: '18px', fontWeight: 900, color, lineHeight: 1 }}>{value}</div>
              <div style={{ fontFamily: 'var(--font-body)', fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Cat bar */}
      <div style={{ display: 'flex', gap: '6px', padding: '10px 16px', overflowX: 'auto', scrollbarWidth: 'none' }}>
        {CATEGORIES.map(c => (
          <button key={c.id} onClick={() => changeCategory(c.id)}
            style={{ flexShrink: 0, background: category === c.id ? 'var(--green-dim)' : 'var(--bg-elevated)', border: `1.5px solid ${category === c.id ? 'var(--border-green)' : 'var(--border-default)'}`, borderRadius: 'var(--radius-full)', padding: '5px 12px', fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 800, color: category === c.id ? 'var(--green)' : 'var(--text-muted)', cursor: 'pointer', letterSpacing: '0.06em', textTransform: 'uppercase', whiteSpace: 'nowrap', transition: 'all 0.15s' }}>
            {t.cats[c.labelKey]}
          </button>
        ))}
      </div>

      {/* Asset bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 16px 8px', background: 'var(--bg-surface)' }}>
        <div style={{ fontFamily: 'var(--font-body)', fontWeight: 900, fontSize: '16px', color: 'var(--text-primary)', letterSpacing: '-0.3px' }}>{asset.name}</div>
        <span style={{ background: 'var(--pink-dim)', color: 'var(--pink)', border: '1px solid var(--border-pink)', borderRadius: 'var(--radius-full)', padding: '3px 10px', fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 800, letterSpacing: '0.08em' }}>{asset.tf}</span>
      </div>

      <div className="chart-area">
        <div className="chart-wrapper">
          <Chart ref={chartRef} asset={asset} onReady={() => setChartReady(true)} />
          <div className={`phase-label${phase === 'reveal' ? ' active' : ''}`}>
            {phase === 'choose' ? t.game.reading : result
              ? (result.direction === 'up' ? t.game.bullish : result.direction === 'down' ? t.game.bearish : t.game.ranging)
              : t.game.revealing}
          </div>
        </div>
      </div>

      {/* Streak bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '6px 16px', flexWrap: 'wrap' }}>
        {Array.from({ length: selectedRounds }, (_, i) => {
          const h = history[i];
          const bg = !h ? 'var(--border-default)' : h === 'win' ? 'var(--green)' : h === 'lose' ? 'var(--pink)' : 'var(--color-neutral)';
          return <div key={i} style={{ width: '8px', height: '8px', borderRadius: '50%', background: bg, flexShrink: 0 }} />;
        })}
        {streak > 1 && <span style={{ fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 800, color: 'var(--pink)', marginLeft: '6px' }}>{streak}× {t.common.streak}</span>}
      </div>
      {/* Analysis cards — space always reserved to avoid layout shift */}
      {phase === 'choose' && (() => {
        const candles  = chartReady ? chartRef.current?.getCandles?.() : null;
        const analysis = candles ? analyzeCandles(candles) : null;
        const trendColor = analysis ? (analysis.trend === 'bullish' ? 'var(--green)' : analysis.trend === 'bearish' ? 'var(--pink)' : 'var(--color-neutral)') : 'var(--text-muted)';
        const trendLabel = analysis ? (analysis.trend === 'bullish' ? t.game.bullish : analysis.trend === 'bearish' ? t.game.bearish : t.game.ranging) : '—';
        const volColor   = analysis ? (analysis.vol === 'low' ? 'var(--green)' : analysis.vol === 'medium' ? 'var(--color-neutral)' : 'var(--pink)') : 'var(--text-muted)';
        const volLabel   = analysis ? (analysis.vol === 'low' ? t.game.low : analysis.vol === 'medium' ? t.game.medium : t.game.high) : '—';
        const rows = [
          { label: t.game.trend,      value: trendLabel,                                                                      color: trendColor },
          { label: t.game.last5,      value: analysis ? `${analysis.green}▲ ${analysis.red}▼` : '—',                         color: analysis ? (analysis.green > analysis.red ? 'var(--green)' : 'var(--pink)') : 'var(--text-muted)' },
          { label: t.game.change,     value: analysis ? `${analysis.change >= 0 ? '+' : ''}${analysis.change.toFixed(1)}%` : '—', color: analysis ? (analysis.change >= 0 ? 'var(--green)' : 'var(--pink)') : 'var(--text-muted)' },
          { label: t.game.volatility, value: volLabel,                                                                         color: volColor },
        ];
        return (
          <div style={{ padding: '6px 16px 0', visibility: analysis ? 'visible' : 'hidden' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
              {rows.map(s => (
                <div key={s.label} style={{ background: 'var(--bg-elevated)', border: '0.5px solid var(--border-default)', borderRadius: 'var(--radius-md)', padding: '7px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.10em' }}>{s.label}</span>
                  <span style={{ fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 900, color: s.color }}>{s.value}</span>
                </div>
              ))}
            </div>
          </div>
        );
      })()}
      {/* Action zone */}
      {phase === 'choose' && chartLoadError && (
        <div style={{ padding: '16px', textAlign: 'center' }}>
          <div style={{ fontFamily: 'var(--font-body)', fontSize: '13px', color: 'var(--text-muted)', marginBottom: '12px' }}>{t.game.chartError}</div>
          <button className="btn-neutral" onClick={() => { failCountRef.current = 0; setChartLoadError(false); setChartReady(false); setAsset(randomAsset(category)); }} style={{ maxWidth: '160px', margin: '0 auto' }}>
            {t.game.retry}
          </button>
        </div>
      )}
      {phase === 'choose' && !chartLoadError && (
        <div style={{ padding: '10px 16px 0' }}>
          <div style={{ fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.12em', textTransform: 'uppercase', textAlign: 'center', marginBottom: '8px' }}>{t.game.whatNext}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
            <button className={`btn-long${selected === 'long' ? ' selected' : ''}`} onClick={() => makeChoice('long')}>
              <span style={{ fontSize: '18px', lineHeight: 1 }}>↑</span>
              <span>{t.game.long}</span>
              <span style={{ fontSize: 'clamp(9px, 2.4vw, 12px)', opacity: 0.7, fontWeight: 700 }}>{t.game.longSub}</span>
            </button>
            <button className={`btn-neutral${selected === 'skip' ? ' selected' : ''}`} onClick={() => makeChoice('skip')}>
              <span style={{ fontSize: '18px', lineHeight: 1 }}>—</span>
              <span>{t.game.noTrade}</span>
              <span style={{ fontSize: 'clamp(9px, 2.4vw, 12px)', opacity: 0.7, fontWeight: 700 }}>{t.game.noTradeSub}</span>
            </button>
            <button className={`btn-short${selected === 'short' ? ' selected' : ''}`} onClick={() => makeChoice('short')}>
              <span style={{ fontSize: '18px', lineHeight: 1 }}>↓</span>
              <span>{t.game.short}</span>
              <span style={{ fontSize: 'clamp(9px, 2.4vw, 12px)', opacity: 0.7, fontWeight: 700 }}>{t.game.shortSub}</span>
            </button>
          </div>
        </div>
      )}

      {/* Result overlay */}
      {result && (
        <div style={{ padding: '10px 16px 0' }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: '10px',
            background: cls === 'win' ? 'rgba(0,229,160,0.06)' : cls === 'lose' ? 'rgba(255,126,179,0.06)' : 'rgba(232,184,75,0.06)',
            border: `1px solid ${cls === 'win' ? 'var(--border-green)' : cls === 'lose' ? 'var(--border-pink)' : 'var(--border-default)'}`,
            borderRadius: 'var(--radius-md)', padding: '12px 14px',
          }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: 'var(--font-body)', fontWeight: 900, fontSize: '14px', marginBottom: '2px', color: cls === 'win' ? 'var(--green)' : cls === 'lose' ? 'var(--pink)' : 'var(--color-neutral)' }}>
                {result.win && !result.neutral ? t.game.correct : !result.win && !result.neutral ? t.game.wrong : t.game.flat}
              </div>
              <div style={{ fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>
                {t.game.price} {dirLabel} {result.pctMove > 0 ? '+' : ''}{result.pctMove.toFixed(2)}% · {result.choice.toUpperCase()}
              </div>
            </div>
            <div style={{ fontFamily: 'var(--font-body)', fontWeight: 900, fontSize: '18px', color: result.pts > 0 ? 'var(--green)' : result.pts < 0 ? 'var(--pink)' : 'var(--color-neutral)', flexShrink: 0 }}>
              {result.pts > 0 ? '+' + result.pts : result.pts === 0 ? '±0' : result.pts}
            </div>
            <button onClick={nextRound} disabled={revealing}
              style={{ background: 'var(--gradient-brand)', border: 'none', borderRadius: 'var(--radius-full)', padding: '10px 18px', fontFamily: 'var(--font-body)', fontWeight: 900, fontSize: '12px', color: '#0d0d0d', cursor: revealing ? 'not-allowed' : 'pointer', opacity: revealing ? 0.4 : 1, flexShrink: 0, transition: 'transform 0.1s' }}
              onMouseDown={e => e.currentTarget.style.transform = 'scale(0.97)'}
              onMouseUp={e => e.currentTarget.style.transform = 'scale(1)'}
            >
              {revealing ? '...' : t.game.next}
            </button>
          </div>
        </div>
      )}

      {/* Stat cards */}
      <div style={{ padding: '10px 16px 16px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px' }}>
        {[
          { label: t.game.correct,  value: history.filter(h => h === 'win').length,  color: 'var(--green)' },
          { label: t.game.wrong,    value: history.filter(h => h === 'lose').length, color: 'var(--pink)' },
          { label: t.game.accuracy, value: history.filter(h => h !== 'skip').length > 0
              ? Math.round(history.filter(h => h === 'win').length / history.filter(h => h !== 'skip').length * 100) + '%'
              : '—', color: 'var(--color-neutral)' },
        ].map(s => (
          <div key={s.label} style={{ textAlign: 'center', padding: '8px 4px' }}>
            <div style={{ fontFamily: 'var(--font-body)', fontWeight: 900, fontSize: '20px', color: s.color, letterSpacing: '-0.5px', lineHeight: 1 }}>{s.value}</div>
            <div style={{ fontFamily: 'var(--font-body)', fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>{s.label}</div>
          </div>
        ))}
      </div>

      {floatingXP && (
        <div key={floatingXPKeyRef.current} style={{
          position: 'fixed', top: '40%', left: '50%', transform: 'translateX(-50%)',
          fontFamily: 'var(--font-body)', fontWeight: 800, fontSize: '28px',
          color: 'var(--green)', zIndex: 9999, pointerEvents: 'none',
          animation: 'floatUp 2s ease forwards',
        }}>
          +{floatingXP} XP
        </div>
      )}

      {newBadge && <BadgeNotification badge={newBadge} onDone={() => setNewBadge(null)} />}

      {missionToast[0] && <MissionNotification data={missionToast[0]} onDone={() => setMissionToast(q => q.slice(1))} />}
      {bpLevelUp && <BattlePassNotification level={bpLevelUp} onDone={() => setBpLevelUp(null)} />}

      <EffectOverlay effect={activeCosmetics.effect} active={activeEffect} />
      {challengeOverlay}
      {showTutorial && <Tutorial onDone={() => setShowTutorial(false)} />}
    </div>
    </>
  );
}