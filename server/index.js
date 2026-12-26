const express        = require('express');
const http           = require('http');
const { Server }     = require('socket.io');
const YahooFinance   = require('yahoo-finance2').default;
const cors           = require('cors');
const helmet         = require('helmet');
const cron           = require('node-cron');
const webpush        = require('web-push');
const mongoose       = require('mongoose');
const passport       = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const appleSignin    = require('apple-signin-auth');
const session        = require('express-session');
const jwt            = require('jsonwebtoken');
const Stripe         = require('stripe');
const rateLimit      = require('express-rate-limit');
const cookieParser   = require('cookie-parser');
const { Redis }      = require('@upstash/redis');
const { ApnsClient, Notification } = require('apns2');
const Season      = require('./models/Season');
const season1Cfg  = require('./config/season1');
const VALID_HISTORICAL_EVENT_IDS = require('./config/historicalEvents');
const { fetchKrakenCandles } = require('./providers/kraken');
const { fetchYahooCandles }  = require('./providers/yahoo');
const { evaluateRound }      = require('./utils/roundEval');

const apnsClient = new ApnsClient({
  team: 'KA99F6SRW4',
  keyId: '4QV52YAMPK',
  signingKey: Buffer.from(process.env.APNS_SIGNING_KEY || '', 'base64').toString('utf8'),
  defaultTopic: 'dev.tradiko',
  production: true
});

// ── Config ────────────────────────────────────────────────────────
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) { console.error('FATAL: JWT_SECRET env var is not set'); process.exit(1); }
const ADMIN_SECRET = process.env.ADMIN_SECRET; // protects /push/send against spam
const PUSH_ENABLED = !!process.env.RAILWAY_ENVIRONMENT_NAME || process.env.PUSH_ENABLED === 'true';

const VALID_BADGE_IDS = new Set([
  'first_trade','sniper','on_fire','diamond_hands','consistent','dedicated','legend',
  'rekt','bitcoin_maxi','forex_king','whale','perfectionist','big_brain','all_rounder',
  'screenshot_ready','daily_streak_3','daily_streak_7','daily_streak_30','perfect_week',
  'early_bird','ghost','historical_ace','first_blood','dominator',
  'mission_first','mission_week','mission_master',
  'portfolio_profit','portfolio_10x','portfolio_loss','portfolio_diverse','portfolio_hodl','portfolio_trader',
  'social_first','social_squad','social_duel_win','social_duel_3','social_challenger',
  'streak_14','streak_60','streak_100','arena_streak_3','arena_streak_5',
  'secret_night','secret_allgreen','secret_broke','secret_speedrun','secret_comeback',
  // Battle Pass Season 1 badges
  'bp_s1_early_trader','bp_s1_elite','bp_s1_season1_pro','bp_s1_season1','bp_s1_champion',
]);

const VALID_GAME_MODES = new Set(['guess', 'survival', 'daily', 'arena', 'tournament', 'historical', 'portfolio']);
const SESSION_REQUIRED_MODES = new Set(['guess', 'survival', 'historical']);
// Maximum rounds accepted per mode. Prevents crafted requests from completing
// all survival missions in a single API call (real sessions can't exceed these).
const MODE_ROUND_CAPS = { survival: 300, guess: 200, historical: 1, arena: 30, portfolio: 50, tournament: 50, daily: 50 };
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// ── /candles allowlist & helpers ──────────────────────────────────
const CANDLES_SYMBOL_MAP = new Map([
  // Crypto → Kraken
  ['BTCUSD',   'kraken'], ['ETHUSD',   'kraken'], ['SOLUSD',  'kraken'],
  ['XRPUSD',   'kraken'], ['BNBUSD',   'kraken'], ['DOGEUSD', 'kraken'],
  ['LINKUSD',  'kraken'], ['AVAXUSD',  'kraken'], ['ADAUSD',  'kraken'],
  ['DOTUSD',   'kraken'],
  // Forex → Yahoo
  ['EURUSD=X', 'yahoo'], ['GBPUSD=X', 'yahoo'], ['JPY=X',   'yahoo'],
  ['CHF=X',    'yahoo'], ['AUDUSD=X', 'yahoo'], ['CAD=X',   'yahoo'],
  // Indices → Yahoo
  ['^GSPC', 'yahoo'], ['^IXIC', 'yahoo'], ['^DJI',   'yahoo'],
  ['^GDAXI', 'yahoo'], ['^FTSE', 'yahoo'], ['^N225',  'yahoo'],
  // Commodities → Yahoo
  ['GC=F', 'yahoo'], ['SI=F', 'yahoo'], ['CL=F', 'yahoo'],
  ['NG=F', 'yahoo'], ['HG=F', 'yahoo'],
  // Stocks → Yahoo
  ['AAPL', 'yahoo'], ['TSLA', 'yahoo'], ['MSFT',  'yahoo'], ['AMZN', 'yahoo'],
  ['GOOGL', 'yahoo'], ['META', 'yahoo'], ['NVDA',  'yahoo'],
  // Historical-only symbols → Yahoo
  ['BTC-USD', 'yahoo'], ['ETH-USD', 'yahoo'], ['GME', 'yahoo'], ['NFLX', 'yahoo'],
]);

const VALID_CANDLE_INTERVALS = new Set(['1m', '5m', '15m', '1h', '1d']);
const CANDLES_TTL   = { '1m': 60, '5m': 120, '15m': 300, '1h': 600, '1d': 3600 };
const INTERVAL_SECS = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '1d': 86400 };

function dropUnclosedCandle(candles, interval) {
  if (!candles.length) return candles;
  const last = candles[candles.length - 1];
  const secs = INTERVAL_SECS[interval] || 3600;
  if (last.time + secs > Math.floor(Date.now() / 1000)) return candles.slice(0, -1);
  return candles;
}

// Clip wicks that exceed 6x the batch median range AND >0.8% of mid-price.
// Trims proportionally so the body is always preserved intact.
// Never applied to historical data (oil negative candles, etc.).
function clipAnomalousWicks(candles) {
  if (candles.length < 10) return candles;
  const ranges = candles.map(c => c.high - c.low).sort((a, b) => a - b);
  const medianRange = ranges[Math.floor(ranges.length / 2)];
  const maxRange = medianRange * 6;
  return candles.map(c => {
    const body  = Math.abs(c.close - c.open);
    const range = c.high - c.low;
    const mid   = (c.high + c.low) / 2;
    if (mid <= 0 || range <= maxRange || range <= mid * 0.008) return c;
    const allowedRange = Math.max(maxRange, body * 1.1);
    const upper = c.high - Math.max(c.open, c.close);
    const lower = Math.min(c.open, c.close) - c.low;
    const totalWicks = upper + lower;
    if (totalWicks <= 0) return c;
    const wickBudget = Math.max(0, allowedRange - body);
    const scale = wickBudget / totalWicks;
    return {
      time:  c.time,
      open:  c.open,
      high:  Math.max(c.open, c.close) + upper * scale,
      low:   Math.min(c.open, c.close) - lower * scale,
      close: c.close,
    };
  });
}

const GOOGLE_CLIENT_ID     = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const MONGODB_URI          = process.env.MONGODB_URI;
const CLIENT_URL           = process.env.CLIENT_URL ?? 'https://tradiko.dev';
const PORT                 = process.env.PORT || 3001;
const FINNHUB_KEY = process.env.FINNHUB_KEY;

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const yf     = new YahooFinance();

// ── Express ───────────────────────────────────────────────────────
const app        = express();
const httpServer = http.createServer(app);
const ALLOWED_ORIGINS = ['https://tradiko.dev', 'https://www.tradiko.dev'];
const io         = new Server(httpServer, { cors: { origin: ALLOWED_ORIGINS, credentials: true } });
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: false }));

// ── Redis ─────────────────────────────────────────────────────────
const redis = new Redis({
  url:   process.env.UPSTASH_REDIS_URL,
  token: process.env.UPSTASH_REDIS_TOKEN,
});

// ── MongoDB ───────────────────────────────────────────────────────
mongoose.connect(MONGODB_URI, { autoIndex: false })
  .then(async () => {
    console.log('MongoDB connected');
    const db = mongoose.connection.db;
    const indexes = await db.collection('users').indexes();
    const hasOldIndex = indexes.some(i => i.name === 'username_1');
    if (hasOldIndex) {
      await db.collection('users').dropIndex('username_1');
      console.log('Índice username_1 eliminado');
    }
    const hasGoogleIdIndex = indexes.some(i => i.name === 'googleId_1' && !i.sparse);
    if (hasGoogleIdIndex) {
      await db.collection('users').dropIndex('googleId_1');
      console.log('Dropped googleId_1 index (non-sparse)');
    }
    const hasAppleIdIndex = indexes.some(i => i.name === 'appleId_1' && !i.sparse);
    if (hasAppleIdIndex) {
      await db.collection('users').dropIndex('appleId_1');
      console.log('Dropped appleId_1 index (non-sparse)');
    }
    await User.syncIndexes();
    console.log('User indexes synced');
    const { deletedCount } = await db.collection('asyncduels').deleteMany({
      $or: [{ expiresAt: null }, { expiresAt: { $exists: false } }],
    });
    if (deletedCount > 0) console.log(`Retos fantasma eliminados: ${deletedCount}`);

    // ── Seed Season 1 (idempotent upsert) ────────────────────────────────────
    await Season.findOneAndUpdate(
      { seasonId: season1Cfg.seasonId },
      {
        seasonId:  season1Cfg.seasonId,
        name:      season1Cfg.name,
        startDate: season1Cfg.startDate,
        endDate:   season1Cfg.endDate,
        status:    'upcoming',
      },
      { upsert: true, setDefaultsOnInsert: true }
    );
    console.log('Season 1 seeded (or already present)');

  })
  .catch(err => console.error('MongoDB error:', err));

const UserSchema = new mongoose.Schema({
  googleId:  { type: String, required: false, unique: true, sparse: true },
  appleId:   { type: String, required: false, unique: true, sparse: true },
  email:     { type: String, required: true },
  name:      { type: String, required: true },
  avatar:    { type: String },
  xp:        { type: Number, default: 0 },
  badges:    { type: [String], default: [] },
  purchases: { type: [String], default: [] },
  dailyStreak:      { type: Number, default: 0 },
  lastPlayed:       { type: String, default: null },
  streakBeforeLoss: { type: Number, default: 0 },
  dailyResult: {
    date:      { type: String,  default: null },
    win:       { type: Boolean, default: null },
    choice:    { type: String,  default: null },
    direction: { type: String,  default: null },
    pctMove:   { type: Number,  default: null },
    asset:     { type: String,  default: null },
    interval:  { type: String,  default: null },
  },
  createdAt: { type: Date, default: Date.now },
  lastLogin: { type: Date, default: Date.now },
  username:        { type: String, sparse: true },
  customAvatar:    { type: String, default: null },
  activeCosmetics: { type: mongoose.Schema.Types.Mixed, default: {} },
  portfolioTutorialSeen:  { type: Boolean, default: false },
  academiasTutorialSeen:  { type: Boolean, default: false },
  isPro:                 { type: Boolean, default: false },
  stripeCustomerId:      { type: String,  default: null },
  stripeSubscriptionId:  { type: String,  default: null },
  academyId:             { type: mongoose.Schema.Types.ObjectId, ref: 'Academy', default: null },
  role:                  { type: String,  enum: ['student', 'teacher'], default: 'student' },
  isAcademyPro:          { type: Boolean, default: false },
  // ── Battle Pass ──────────────────────────────────────────────────
  // battlePass is null for users who predate Season 1 or haven't played yet.
  // Initialized on first BP-related request for the active season.
  // level is computed on demand: Math.min(30, Math.floor(bpPoints / 300))
  battlePass: {
    seasonId:             { type: Number,   default: null },
    bpPoints:             { type: Number,   default: 0 },
    completedMissions:    { type: [String], default: [] }, // mission IDs (e.g. 'bp_s1_l1')
    claimedRewards:       { type: [Number], default: [] }, // legacy flat array — kept for idempotency check; do not remove
    claimedFreeRewards:   { type: [Number], default: [] }, // levels where free reward was claimed
    claimedProRewards:    { type: [Number], default: [] }, // levels where pro reward was claimed
    // ── Phase 5A counters ───────────────────────────────────────────────────────
    survivalRoundsTotal:       { type: Number, default: 0 }, // total rounds survived in Survival
    classicMaxStreak:          { type: Number, default: 0 }, // best consecutive streak in Classic
    // ── Phase 5B counters ───────────────────────────────────────────────────────
    dailiesCompleted:          { type: Number, default: 0 }, // total daily challenges finished
    // ── Phase 5C counters ───────────────────────────────────────────────────────
    classicWinsTotal:          { type: Number, default: 0 }, // cumulative correct answers in Classic
    historicalEventsCompleted: { type: Number, default: 0 }, // historical games completed
    completedEventIds:         { type: [String], default: [] }, // unique historical event IDs
    // ── Phase 5D counters ───────────────────────────────────────────────────────
    arenaWinsTotal:            { type: Number, default: 0 }, // real-time + async arena wins
    // ── Phase 5E baselines ──────────────────────────────────────────────────────
    missionBaselines:          { type: Map, of: Number, default: new Map() }, // per-mission counter baseline at unlock
    missionStreakCounters:     { type: Map, of: Number, default: new Map() }, // best post-unlock streak per classic_streak mission
  },
  // Mechanics unlocked through the Battle Pass (e.g. portfolio view, verified badge).
  // Stored as an array of mechanic IDs. Effects are applied elsewhere; this field
  // is the source of truth for whether a mechanic is unlocked.
  battlePassMechanics: { type: [String], default: [] },
  // Mechanic tickets earned through the Battle Pass (e.g. restore streak).
  // Pending design discussion (Fase 6d) — field reserved, logic not yet implemented.
  battlePassItems: [{
    _id:    false,
    itemId: { type: String,  required: true },
    used:   { type: Boolean, default: false },
  }],
  ageConfirmedAt:      { type: Date,   default: null },
  ageConfirmedVersion: { type: Number, default: null },
  // ── Cross-device progress (2.2) ───────────────────────────────────────────
  survivalHighscore:   { type: Number,   default: 0 },
  conceptsDays:        { type: [String], default: [] },
  tradingTutorialSeen: { type: Boolean,  default: false },
  notifPrefs: {
    newChallenge:    { type: Boolean, default: true },
    streakRisk:      { type: Boolean, default: true },
    marketOpen:      { type: Boolean, default: true },
    marketClose:     { type: Boolean, default: true },
    friendChallenge: { type: Boolean, default: false },
    leaguePosition:  { type: Boolean, default: false },
  },
  timezone: { type: String, default: null },
});

const TournamentSchema = new mongoose.Schema({
  weekId:    { type: String, required: true, unique: true },
  assets:    { type: Array, default: [] },
  createdAt: { type: Date, default: Date.now },
});

const PaidTournamentSchema = new mongoose.Schema({
  entryFee:   { type: Number, default: 2 },
  prize:      { type: Number, default: 10 },
  maxPlayers: { type: Number, default: 10 },
  totalPot:   { type: Number, default: 20 },
  createdBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  players:    [{
    _id:            false,
    userId:         { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    paymentIntentId:{ type: String, default: null },
  }],
  status:     { type: String, enum: ['waiting', 'active', 'finished'], default: 'waiting' },
  winner:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  payoutStatus: { type: String, enum: ['pending', 'paid', 'none'], default: 'none' },
  createdAt:  { type: Date, default: Date.now },
});

const ScoreSchema = new mongoose.Schema({
  weekId:         { type: String, required: true },
  userId:         { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name:           { type: String, required: true },
  username:       { type: String, default: null },
  avatar:         { type: String },
  score:          { type: Number, default: 0 },
  rounds:         { type: Array, default: [] },
  cosmeticAvatar: { type: String, default: null },
  createdAt:      { type: Date, default: Date.now },
});
ScoreSchema.index({ weekId: 1, userId: 1 }, { unique: true });

const StatsSchema = new mongoose.Schema({
  _id:   String,
  daily: { type: Number, default: 0 },
});
const PortfolioSchema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  slot:      { type: Number, default: 0, enum: [0, 1] },
  cash:      { type: Number, default: 50000 },
  positions: [{
    symbol:    { type: String, required: true },
    name:      { type: String, required: true },
    qty:       { type: Number, required: true },
    avgPrice:  { type: Number, required: true },
    type:      { type: String, enum: ['stock', 'crypto', 'commodity', 'index'], required: true },
  }],
  transactions: [{
   symbol:  { type: String },
   name:    { type: String },
   type:    { type: String },
   action:  { type: String, enum: ['buy', 'sell'] },
   qty:     { type: Number },
   price:   { type: Number },
   total:   { type: Number },
   date:    { type: Date, default: Date.now },
 }],
  createdAt: { type: Date, default: Date.now },
});
PortfolioSchema.index({ userId: 1, slot: 1 }, { unique: true });
const PortfolioHistorySchema = new mongoose.Schema({
  userId:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  slot:       { type: Number, default: 0, enum: [0, 1] },
  date:       { type: String, required: true },
  totalValue: { type: Number, required: true },
});
PortfolioHistorySchema.index({ userId: 1, slot: 1, date: 1 }, { unique: true });
const PortfolioHistory = mongoose.model('PortfolioHistory', PortfolioHistorySchema);

const PriceAlertSchema = new mongoose.Schema({
  userId:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  ticker:      { type: String, required: true },
  targetPrice: { type: Number, required: true },
  condition:   { type: String, enum: ['above', 'below'], required: true },
  triggered:   { type: Boolean, default: false },
  createdAt:   { type: Date, default: Date.now },
});
const PriceAlert = mongoose.model('PriceAlert', PriceAlertSchema);


const PortfolioDuelSchema = new mongoose.Schema({
  challenger: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  opponent:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  status:     { type: String, enum: ['pending', 'active', 'finished'], default: 'pending' },
  startDate:  { type: String, default: null },
  endDate:    { type: String, default: null },
  challengerStartValue: { type: Number, default: null },
  opponentStartValue:   { type: Number, default: null },
  winner:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdAt:  { type: Date, default: Date.now },
});
const PortfolioDuel = mongoose.model('PortfolioDuel', PortfolioDuelSchema);

const PositionNoteSchema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  ticker:    { type: String, required: true },
  note:      { type: String, maxlength: 1000 },
  updatedAt: { type: Date, default: Date.now },
});
PositionNoteSchema.index({ userId: 1, ticker: 1 }, { unique: true });
const PositionNote = mongoose.model('PositionNote', PositionNoteSchema);

const LeagueSchema = new mongoose.Schema({
  name:      { type: String, required: true, maxlength: 30 },
  code:      { type: String, required: true, unique: true },
  owner:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  members:   [{
    userId:     { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    startValue: { type: Number, default: 50000 },
    slot:       { type: Number, default: 0, enum: [0, 1] },
    joinedAt:   { type: Date, default: Date.now },
  }],
  startDate: { type: String, required: true },
  endDate:   { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
});
const League = mongoose.model('League', LeagueSchema);

const Portfolio       = mongoose.model('Portfolio', PortfolioSchema);
const User            = mongoose.model('User', UserSchema);
const Tournament      = mongoose.model('Tournament', TournamentSchema);
const PaidTournament  = mongoose.model('PaidTournament', PaidTournamentSchema);
const Score           = mongoose.model('Score', ScoreSchema);
const Stats           = mongoose.model('Stats', StatsSchema);

const FriendshipSchema = new mongoose.Schema({
  requester: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  status:    { type: String, enum: ['pending', 'accepted'], default: 'pending' },
  createdAt: { type: Date, default: Date.now },
});
FriendshipSchema.index({ requester: 1, recipient: 1 }, { unique: true });
const Friendship = mongoose.model('Friendship', FriendshipSchema);

const DailyResultSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  date:   { type: String, required: true },
  choice: { type: String, enum: ['long', 'short', 'skip'], required: true },
  win:    { type: Boolean, required: true },
});
DailyResultSchema.index({ userId: 1, date: 1 }, { unique: true });
const DailyResult = mongoose.model('DailyResult', DailyResultSchema);

const GameHistorySchema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  mode:      { type: String, enum: ['guess', 'survival', 'daily', 'arena', 'tournament', 'historical', 'portfolio'], required: true },
  score:     { type: Number, default: 0 },
  correct:   { type: Number, default: 0 },
  wrong:     { type: Number, default: 0 },
  accuracy:  { type: Number, default: 0 },
  streak:    { type: Number, default: 0 },
  rounds:    { type: Number, default: 0 },
  gameId:    { type: String, index: true, sparse: true }, // optional UUID for network-retry deduplication
  createdAt: { type: Date, default: Date.now },
});
const GameHistory = mongoose.model('GameHistory', GameHistorySchema);

const TournamentSessionSchema = new mongoose.Schema({
  weekId:       { type: String, required: true },
  userId:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  rounds:       { type: Array, default: [] },
  currentRound: { type: Number, default: 0 },
  score:        { type: Number, default: 0 },
  history:      { type: Array, default: [] },
  completed:    { type: Boolean, default: false },
  createdAt:    { type: Date, default: Date.now },
});
TournamentSessionSchema.index({ weekId: 1, userId: 1 }, { unique: true });
const TournamentSession = mongoose.model('TournamentSession', TournamentSessionSchema);

const AsyncDuelSchema = new mongoose.Schema({
  code:       { type: String, required: true, unique: true },
  charts:     { type: Array, default: [] },
  challenger: {
    userId:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    name:        { type: String, default: '' },
    answers:     { type: Array, default: [] },
    score:       { type: Number, default: 0 },
    completedAt: { type: Date, default: null },
  },
  rival: {
    userId:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    name:        { type: String, default: '' },
    answers:     { type: Array, default: [] },
    score:       { type: Number, default: 0 },
    completedAt: { type: Date, default: null },
  },
  status:    { type: String, enum: ['waiting_challenger', 'waiting_rival', 'completed', 'expired'], default: 'waiting_challenger' },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
});
const AsyncDuel = mongoose.model('AsyncDuel', AsyncDuelSchema);

// ── Trading Mode models ───────────────────────────────────────────
require('./models/TradingAccount');
require('./models/TradingPosition');
require('./models/TradingTrade');
require('./models/TradingAccountHistory');
require('./models/TradingDuel');
require('./models/TradingLeague');
require('./models/PortfolioOrder');

// ── VAPID / Push ──────────────────────────────────────────────────
webpush.setVapidDetails(
  'mailto:support@tradiko.dev',
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);
// ── Push subscriptions ────────────────────────────────────────────
let pushSubscriptions = [];

async function loadSubscriptions() {
  try {
    const raw = await redis.get('push_subscriptions');
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    return JSON.parse(raw);
  } catch (e) {
    console.log('loadSubscriptions error:', e.message);
    return [];
  }
}

async function saveSubscriptions(subs) {
  try {
    await redis.set('push_subscriptions', JSON.stringify(subs));
  } catch (e) {}
}

loadSubscriptions().then(subs => {
  pushSubscriptions = subs;
  console.log('Loaded', subs.length, 'subscriptions from Redis');
});

async function sendPushToUser(userId, payload) {
  if (!PUSH_ENABLED) { console.log(`[push] PUSH_ENABLED=false — skipping sendPushToUser for userId=${userId}`); return; }
  const title = payload.title || '⚡ Tradiko';
  const body = payload.body || '';
  const url = payload.url || 'https://tradiko.dev';

  // APNs takes priority — if the user has a native token, skip web-push to avoid
  // duplicate notifications on iOS (PWA sub + native app both registered).
  const apnsToken = await redis.get(`apns_token:${userId}`).catch(() => null);

  if (apnsToken) {
    try {
      const notification = new Notification(apnsToken, {
        alert: { title, body },
        sound: 'default',
        badge: 1,
        data: { url }
      });
      await apnsClient.send(notification).catch(err => {
        if (err.reason === 'BadDeviceToken' || err.reason === 'Unregistered') redis.del(`apns_token:${userId}`).catch(() => {});
        console.log('APNs error:', err.message);
      });
    } catch (err) {
      console.log('APNs error:', err.message);
    }
    return;
  }

  // Web Push (only when no APNs token exists)
  try {
    const subRaw = await redis.get(`push_user_sub:${userId}`);
    if (subRaw) {
      const sub = typeof subRaw === 'string' ? JSON.parse(subRaw) : subRaw;
      await webpush.sendNotification(sub, JSON.stringify({ title, body, url })).catch(async err => {
        if (err.statusCode === 410) await redis.del(`push_user_sub:${userId}`);
      });
    }
  } catch (err) {
    console.log('Web push error:', err.message);
  }
}

// Multilingual push notification strings — do NOT collapse to single-lang again (reverted accidentally in 88d853b/971ff0c)
const NOTIF = {
  en: {
    dailyChallenge:  { title: '⚡ Daily Challenge', body: "Can you predict today's chart? One chart, one chance." },
    marketOpen:      { title: '📈 Markets open', body: 'NYSE and NASDAQ just opened. Check your portfolio.' },
    marketClose:     { title: '🔔 Markets closed', body: 'How did your portfolio do today?' },
    weeklyTournament: { title: '🏆 New weekly tournament!', body: "This week's tournament is live — join and climb the rankings." },
    streakAtRisk:    (n) => ({ title: '🔥 Streak at risk!', body: `You have a ${n}-day streak. Play before midnight.` }),
    orderExecuted:   ({ type, name, qty, price }) => ({ title: '✅ Order executed', body: `Your ${type === 'buy' ? 'buy' : 'sell'} order of ${qty} units of ${name} was filled at $${price}.` }),
    orderCancelled:  ({ name, reason }) => ({ title: '❌ Order cancelled', body: `Your order for ${name} was cancelled: ${reason}` }),
    orderPartialExecution: ({ type, name, qty, executedQty, price }) => ({ title: '⚠️ Order partially filled', body: `Your ${type === 'buy' ? 'buy' : 'sell'} order of ${qty} units of ${name} was partially filled: ${executedQty} units at $${price}.` }),
  },
  es: {
    dailyChallenge:  { title: '⚡ Reto Diario', body: '¿Puedes predecir el gráfico de hoy? Un gráfico, una oportunidad.' },
    marketOpen:      { title: '📈 Mercados abiertos', body: 'NYSE y NASDAQ acaban de abrir. Revisa tu portfolio.' },
    marketClose:     { title: '🔔 Mercados cerrados', body: '¿Cómo ha ido tu portfolio hoy?' },
    weeklyTournament: { title: '🏆 ¡Nuevo torneo semanal!', body: 'El torneo de esta semana ya está activo — entra y sube en el ranking.' },
    streakAtRisk:    (n) => ({ title: '🔥 ¡Tu racha está en peligro!', body: `Llevas ${n} días seguidos. Juega antes de medianoche.` }),
    orderExecuted:   ({ type, name, qty, price }) => ({ title: '✅ Orden ejecutada', body: `Tu orden de ${type === 'buy' ? 'compra' : 'venta'} de ${qty} unidades de ${name} se ejecutó a $${price}.` }),
    orderCancelled:  ({ name, reason }) => ({ title: '❌ Orden cancelada', body: `Tu orden de ${name} fue cancelada: ${reason}` }),
    orderPartialExecution: ({ type, name, qty, executedQty, price }) => ({ title: '⚠️ Orden ejecutada parcialmente', body: `Tu orden de ${type === 'buy' ? 'compra' : 'venta'} de ${qty} unidades de ${name} se ejecutó parcialmente: ${executedQty} unidades a $${price}.` }),
  },
  de: {
    dailyChallenge:  { title: '⚡ Tägliche Herausforderung', body: 'Kannst du das heutige Chart vorhersagen? Ein Chart, eine Chance.' },
    marketOpen:      { title: '📈 Märkte geöffnet', body: 'NYSE und NASDAQ haben gerade geöffnet. Schau dir dein Portfolio an.' },
    marketClose:     { title: '🔔 Märkte geschlossen', body: 'Wie hat sich dein Portfolio heute entwickelt?' },
    weeklyTournament: { title: '🏆 Neues Wochenturnier!', body: 'Das Turnier dieser Woche ist live — mitmachen und die Rangliste erklimmen.' },
    streakAtRisk:    (n) => ({ title: '🔥 Deine Serie ist in Gefahr!', body: `Du hast eine Serie von ${n} Tagen. Spiel vor Mitternacht.` }),
    orderExecuted:   ({ type, name, qty, price }) => ({ title: '✅ Auftrag ausgeführt', body: `Dein ${type === 'buy' ? 'Kauf' : 'Verkauf'}sauftrag über ${qty} Einheiten von ${name} wurde zu $${price} ausgeführt.` }),
    orderCancelled:  ({ name, reason }) => ({ title: '❌ Auftrag storniert', body: `Dein Auftrag für ${name} wurde storniert: ${reason}` }),
    orderPartialExecution: ({ type, name, qty, executedQty, price }) => ({ title: '⚠️ Auftrag teilweise ausgeführt', body: `Dein ${type === 'buy' ? 'Kauf' : 'Verkauf'}sauftrag über ${qty} Einheiten von ${name} wurde teilweise ausgeführt: ${executedQty} Einheiten zu $${price}.` }),
  },
};
// Keep NOTIF_ES as alias — order/portfolio/recap code uses it directly and stays in ES
const NOTIF_ES = NOTIF.es;

// ── Notification helpers ─────────────────────────────────────────────────────

function getUserNotif(lang) { return NOTIF[lang] || NOTIF.es; }

function nthWeekday(year, month, weekday, n) {
  if (n > 0) {
    const first = new Date(Date.UTC(year, month - 1, 1));
    const diff = (weekday - first.getUTCDay() + 7) % 7;
    return new Date(Date.UTC(year, month - 1, 1 + diff + (n - 1) * 7)).toISOString().slice(0, 10);
  }
  const last = new Date(Date.UTC(year, month, 0));
  const diff = (last.getUTCDay() - weekday + 7) % 7;
  return new Date(Date.UTC(year, month - 1, last.getUTCDate() - diff)).toISOString().slice(0, 10);
}

function observedWeekday(year, month, day) {
  const d = new Date(Date.UTC(year, month - 1, day));
  const wd = d.getUTCDay();
  if (wd === 6) return new Date(d.getTime() - 86400000).toISOString().slice(0, 10);
  if (wd === 0) return new Date(d.getTime() + 86400000).toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function goodFriday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100,
        d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
        g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
        i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7,
        m = Math.floor((a + 11 * h + 22 * l) / 451);
  const em = Math.floor((h + l - 7 * m + 114) / 31);
  const ed = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = new Date(Date.UTC(year, em - 1, ed));
  return new Date(easter.getTime() - 2 * 86400000).toISOString().slice(0, 10);
}

function getUSMarketHolidays(year) {
  return new Set([
    observedWeekday(year, 1, 1),
    nthWeekday(year, 1, 1, 3),
    nthWeekday(year, 2, 1, 3),
    goodFriday(year),
    nthWeekday(year, 5, 1, -1),
    observedWeekday(year, 6, 19),
    observedWeekday(year, 7, 4),
    nthWeekday(year, 9, 1, 1),
    nthWeekday(year, 11, 4, 4),
    observedWeekday(year, 12, 25),
  ]);
}

function isUSMarketHoliday(dateStr) {
  return getUSMarketHolidays(parseInt(dateStr.slice(0, 4))).has(dateStr);
}

function isNYSEEarlyCloseDay(dateStr) {
  const year = parseInt(dateStr.slice(0, 4));
  const thanksgiving = nthWeekday(year, 11, 4, 4);
  const dayBeforeThanksgiving = new Date(new Date(thanksgiving + 'T12:00:00Z').getTime() - 86400000).toISOString().slice(0, 10);
  const ceDate = new Date(Date.UTC(year, 11, 24));
  const ceWd = ceDate.getUTCDay();
  const christmasEve = (ceWd !== 0 && ceWd !== 6) ? ceDate.toISOString().slice(0, 10) : null;
  return dateStr === dayBeforeThanksgiving || dateStr === christmasEve;
}

function isInQuietHours(timezone) {
  if (!timezone) return false;
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', minute: '2-digit', hour12: false }).formatToParts(new Date());
    const h = parseInt(parts.find(p => p.type === 'hour').value);
    const m = parseInt(parts.find(p => p.type === 'minute').value);
    const mins = h * 60 + m;
    return mins >= 22 * 60 + 30 || mins < 9 * 60;
  } catch { return false; }
}

async function getUserPrefs(userId) {
  const raw = await redis.get(`push_prefs:${userId}`).catch(() => null);
  if (!raw) return {};
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
}

const DEFAULT_PREFS = { newChallenge: true, streakRisk: true, marketOpen: true, marketClose: true, friendChallenge: false, leaguePosition: false };

function isPrefEnabled(prefs, key) {
  return prefs[key] !== undefined ? prefs[key] : (DEFAULT_PREFS[key] ?? true);
}

async function sendGameNotifToUser(userId, payload, prefKey) {
  const prefs = await getUserPrefs(userId);
  if (!isPrefEnabled(prefs, prefKey)) return false;
  const tz = await redis.get(`push_user_tz:${userId}`).catch(() => null);
  if (isInQuietHours(tz)) return false;
  const today = new Date().toISOString().slice(0, 10);
  const dailyKey = `notif_game_daily:${userId}:${today}`;
  if (await redis.get(dailyKey).catch(() => null)) return false;
  await sendPushToUser(userId, payload);
  await redis.set(dailyKey, '1', { ex: 90000 }).catch(() => {});
  return true;
}

async function sendMarketNotifToUser(userId, payload, prefKey) {
  const prefs = await getUserPrefs(userId);
  if (!isPrefEnabled(prefs, prefKey)) return false;
  await sendPushToUser(userId, payload);
  return true;
}

// ── Cache ─────────────────────────────────────────────────────────
async function cachedFetch(key, ttlSeconds, fetchFn) {
  try {
    const cached = await redis.get(key);
    if (cached) {
      console.log('Cache HIT:', key);
      return typeof cached === 'string' ? JSON.parse(cached) : cached;
    }
  } catch (e) {}
  const data = await fetchFn();
  try {
    await redis.set(key, JSON.stringify(data), { ex: ttlSeconds });
    console.log('Cache SET:', key);
  } catch (e) {}
  return data;
}

const PORTFOLIO_ASSETS = [
  // ── Acciones US ──────────────────────────────────────────────────
  { symbol: 'AAPL',  name: 'Apple',             type: 'stock', source: 'finnhub' },
  { symbol: 'MSFT',  name: 'Microsoft',          type: 'stock', source: 'finnhub' },
  { symbol: 'NVDA',  name: 'NVIDIA',             type: 'stock', source: 'finnhub' },
  { symbol: 'GOOGL', name: 'Alphabet',           type: 'stock', source: 'finnhub' },
  { symbol: 'AMZN',  name: 'Amazon',             type: 'stock', source: 'finnhub' },
  { symbol: 'META',  name: 'Meta',               type: 'stock', source: 'finnhub' },
  { symbol: 'TSLA',  name: 'Tesla',              type: 'stock', source: 'finnhub' },
  { symbol: 'JPM',   name: 'JPMorgan',           type: 'stock', source: 'finnhub' },
  { symbol: 'UNH',   name: 'UnitedHealth',       type: 'stock', source: 'finnhub' },
  { symbol: 'BAC',   name: 'Bank of America',    type: 'stock', source: 'finnhub' },
  { symbol: 'NFLX',  name: 'Netflix',            type: 'stock', source: 'finnhub' },
  { symbol: 'ADBE',  name: 'Adobe',              type: 'stock', source: 'finnhub' },
  { symbol: 'AMD',   name: 'AMD',                type: 'stock', source: 'finnhub' },
  { symbol: 'ORCL',  name: 'Oracle',             type: 'stock', source: 'finnhub' },
  { symbol: 'INTC',  name: 'Intel',              type: 'stock', source: 'finnhub' },
  { symbol: 'PLTR',  name: 'Palantir',           type: 'stock', source: 'finnhub' },
  { symbol: 'HOOD',  name: 'Robinhood',          type: 'stock', source: 'finnhub' },
  { symbol: 'MSTR',  name: 'MicroStrategy',      type: 'stock', source: 'finnhub' },
  { symbol: 'TSM',   name: 'TSMC',               type: 'stock', source: 'finnhub' },
  
  // ── Acciones europeas ─────────────────────────────────────────────
  { symbol: 'ASML',  name: 'ASML',               type: 'stock', source: 'finnhub' },
  { symbol: 'IDEXY', name: 'Inditex',            type: 'stock', source: 'finnhub' },
  { symbol: 'ALIZF', name: 'Allianz',            type: 'stock', source: 'finnhub' },
  { symbol: 'BAYZF', name: 'Bayer',              type: 'stock', source: 'finnhub' },
  { symbol: 'RACE', name: 'Ferrari', type: 'stock', source: 'finnhub' },
  { symbol: 'ORAN', name: 'Orange S.A.',           type: 'stock', source: 'yahoo'   },
  // ── Índices y ETFs ────────────────────────────────────────────────
  { symbol: 'SPY',   name: 'S&P 500',            type: 'index', source: 'finnhub' },
  { symbol: 'QQQ',   name: 'NASDAQ 100',         type: 'index', source: 'finnhub' },
  { symbol: 'DIA',   name: 'Dow Jones',          type: 'index', source: 'finnhub' },
  { symbol: 'VTI',   name: 'Total US Market',    type: 'index', source: 'finnhub' },
  { symbol: 'VEA',   name: 'Europe & Asia',      type: 'index', source: 'finnhub' },
  { symbol: 'VWO',   name: 'Emerging Markets',   type: 'index', source: 'finnhub' },
  { symbol: 'EWG',   name: 'Germany ETF',        type: 'index', source: 'finnhub' },
  { symbol: 'EWQ',   name: 'France ETF',         type: 'index', source: 'finnhub' },
  { symbol: 'EWP',   name: 'Spain ETF',          type: 'index', source: 'finnhub' },
  { symbol: 'XLK',   name: 'Tech Sector',        type: 'index', source: 'finnhub' },
  { symbol: 'XLF',   name: 'Financial Sector',   type: 'index', source: 'finnhub' },
  { symbol: 'XLE',   name: 'Energy Sector',      type: 'index', source: 'finnhub' },
  { symbol: 'XLV',   name: 'Health Sector',      type: 'index', source: 'finnhub' },
  // ── Bonos ─────────────────────────────────────────────────────────
  { symbol: 'TLT',   name: 'US Bonds 20Y',       type: 'index', source: 'finnhub' },
  { symbol: 'HYG',   name: 'High Yield Bonds',   type: 'index', source: 'finnhub' },
  // ── Cripto ────────────────────────────────────────────────────────
  { symbol: 'BTCUSDT',  name: 'Bitcoin',         type: 'crypto', source: 'binance' },
  { symbol: 'ETHUSDT',  name: 'Ethereum',        type: 'crypto', source: 'binance' },
  { symbol: 'XRPUSDT',  name: 'XRP',            type: 'crypto', source: 'binance' },
  { symbol: 'SOLUSDT',  name: 'Solana',          type: 'crypto', source: 'binance' },
  // ── Materias primas ───────────────────────────────────────────────
  { symbol: 'GLD',   name: 'Gold',               type: 'commodity', source: 'finnhub' },
  { symbol: 'SLV',   name: 'Silver',             type: 'commodity', source: 'finnhub' },
];

async function getPrice(asset) {
  const cacheKey = `price_v2:${asset.symbol}`;
  return cachedFetch(cacheKey, 300, async () => {
    if (asset.source === 'binance') {
      const coinMap = {
        'BTCUSDT': 'bitcoin',
        'ETHUSDT': 'ethereum',
        'XRPUSDT': 'ripple',
        'SOLUSDT':  'solana',
        'DOGEUSDT': 'dogecoin',
        'BNBUSDT':  'binancecoin',
        'AVAXUSDT': 'avalanche-2',
        'ADAUSDT':  'cardano',
        'DOTUSDT':  'polkadot',
        'LINKUSDT': 'chainlink',
      };
      const coinId = coinMap[asset.symbol];
      const res  = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${coinId}&vs_currencies=usd&include_24hr_change=true`);
      const data = await res.json();
      const coin = data[coinId];
      const prevClose = coin.usd / (1 + coin.usd_24h_change / 100);
      return {
        symbol:    asset.symbol,
        name:      asset.name,
        type:      asset.type,
        price:     coin.usd > 0 ? coin.usd : prevClose,
        change:    coin.usd_24h_change,
        prevClose,
      };
    } else if (asset.source === 'yahoo') {
      const yahooQuoteMap = { 'ORAN': 'ORA.PA', 'IDEXY': 'ITX.MC', 'ALIZF': 'ALV.DE', 'BAYZF': 'BAYN.DE' };
      const yahooSym = yahooQuoteMap[asset.symbol] || asset.symbol;
      const q = await yf.quote(yahooSym);
      const prevClose = q.regularMarketPreviousClose || 0;
      const price     = q.regularMarketPrice > 0 ? q.regularMarketPrice : prevClose;
      const change    = prevClose ? ((price - prevClose) / prevClose) * 100 : 0;
      return {
        symbol:    asset.symbol,
        name:      asset.name,
        type:      asset.type,
        price,
        change,
        prevClose,
      };
    } else {
      const res  = await fetch(`https://finnhub.io/api/v1/quote?symbol=${asset.symbol}&token=${FINNHUB_KEY}`);
      const data = await res.json();
      return {
        symbol:    asset.symbol,
        name:      asset.name,
        type:      asset.type,
        price:     data.c > 0 ? data.c : data.pc,
        change:    data.dp,
        prevClose: data.pc,
      };
    }
  });
}
// ── Middlewares ───────────────────────────────────────────────────
app.use(cors({
  origin: (origin, cb) => {
    const allowed = ['https://tradiko.dev', 'https://www.tradiko.dev'];
    if (!origin || origin === 'null' || allowed.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin)) {
      cb(null, true);
    } else {
      cb(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
}));
app.use(cookieParser());

app.use((req, res, next) => {
  if (req.originalUrl === '/shop/webhook') {
    next();
  } else {
    express.json()(req, res, next);
  }
});

app.use(session({
  secret: JWT_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { secure: true, httpOnly: true, sameSite: 'strict' },
}));

app.use(passport.initialize());
app.use(passport.session());

// ── Rate limiters ─────────────────────────────────────────────────
const rateLimitMessage = { error: 'rate_limit' };
const generalLimiter = rateLimit({
  windowMs: 60 * 1000, max: 100,
  message: rateLimitMessage,
  standardHeaders: true, legacyHeaders: false,
});
const dailyLimiter   = rateLimit({ windowMs: 60 * 1000, max: 10,  message: rateLimitMessage, standardHeaders: true, legacyHeaders: false });
const candlesLimiter = rateLimit({ windowMs: 60 * 1000, max: 30,  message: rateLimitMessage, standardHeaders: true, legacyHeaders: false });
const tradeLimiter   = rateLimit({ windowMs: 60 * 1000, max: 20,  message: rateLimitMessage, standardHeaders: true, legacyHeaders: false });
const authLimiter    = rateLimit({ windowMs: 60 * 1000, max: 10,  message: rateLimitMessage, standardHeaders: true, legacyHeaders: false });
const shareLimiter   = rateLimit({ windowMs: 60 * 1000, max: 5,   message: rateLimitMessage, standardHeaders: true, legacyHeaders: false });
const syncLimiter    = rateLimit({ windowMs: 60 * 1000, max: 30,  message: rateLimitMessage, standardHeaders: true, legacyHeaders: false });
const writeLimiter   = rateLimit({ windowMs: 60 * 1000, max: 10,  message: rateLimitMessage, standardHeaders: true, legacyHeaders: false });

app.use(generalLimiter);
app.use('/daily',              dailyLimiter);
app.use('/candles',            candlesLimiter);
app.use('/portfolio/buy',      tradeLimiter);
app.use('/portfolio/sell',     tradeLimiter);
app.use('/auth/google',         authLimiter);
app.use('/auth/exchange',       authLimiter);
app.use('/auth/username/check', authLimiter);
app.use('/stats/share',         shareLimiter);
app.use('/auth/sync',           syncLimiter);
app.use('/friends/request',           writeLimiter);
app.use('/portfolio/duel/challenge',  writeLimiter);
app.use('/arena/async/create',        writeLimiter);
app.use('/api/alerts',                writeLimiter);
app.use('/leagues/join',              writeLimiter);
app.use('/academy/join',              writeLimiter);
app.use('/academy/preview',           authLimiter);

// ── Passport ──────────────────────────────────────────────────────
passport.use(new GoogleStrategy({
  clientID:     GOOGLE_CLIENT_ID,
  clientSecret: GOOGLE_CLIENT_SECRET,
  callbackURL:  process.env.OAUTH_CALLBACK_URL ?? 'https://tradara-production.up.railway.app/auth/google/callback',
}, async (accessToken, refreshToken, profile, done) => {
  try {
    const existingUser = await User.findOne({ googleId: profile.id });
    if (existingUser) {
      existingUser.lastLogin = new Date();
      await existingUser.save();
      return done(null, existingUser);
    }
    const newUser = await User.create({
      googleId: profile.id,
      email:    profile.emails[0].value,
      name:     profile.displayName,
      avatar:   profile.photos[0]?.value,
    });
    console.log('New user created:', newUser.email);
    return done(null, newUser);
  } catch (err) {
    return done(err, null);
  }
}));

passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser(async (id, done) => {
  try {
    const user = await User.findById(id);
    done(null, user);
  } catch (err) { done(err, null); }
});

// ── Auth routes ───────────────────────────────────────────────────
app.get('/auth/google', (req, res, next) => {
  const state = req.query.platform === 'ios' ? 'ios' : 'web';
  passport.authenticate('google', { scope: ['profile', 'email'], state })(req, res, next);
});

app.get('/auth/google/callback',
  passport.authenticate('google', { failureRedirect: `${CLIENT_URL}?auth=error` }),
  async (req, res) => {
    const token = jwt.sign(
      { id: req.user._id, email: req.user.email, name: req.user.name },
      JWT_SECRET,
      { expiresIn: '30d' }
    );
    const oauthCode = require('crypto').randomBytes(32).toString('hex');
    await redis.set(`oauth_code:${oauthCode}`, token, { ex: 60 });
    if (req.query.state === 'ios') {
      res.redirect(`tradiko://?code=${oauthCode}`);
    } else {
      res.redirect(`${CLIENT_URL}?code=${oauthCode}`);
    }
  }
);

app.post('/auth/exchange', async (req, res) => {
  try {
    const { code } = req.body;
    if (!code || typeof code !== 'string') return res.status(400).json({ error: 'Invalid code' });
    const token = await redis.get(`oauth_code:${code}`);
    if (!token) return res.status(400).json({ error: 'Code expired or invalid' });
    await redis.del(`oauth_code:${code}`);
    res.cookie('tradaria_session', token, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      maxAge: 30 * 24 * 3600 * 1000,
    });
    res.json({ token });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/auth/apple', async (req, res) => {
  try {
    const { identityToken, fullName } = req.body;
    console.log('Apple auth: identityToken length:', identityToken?.length);
    console.log('Apple auth: identityToken first 50 chars:', identityToken?.substring(0, 50));
    if (!identityToken) return res.status(400).json({ error: 'Missing identityToken' });

    const payload = await appleSignin.verifyIdToken(identityToken, {
      audience: 'dev.tradiko',
      ignoreExpiration: false,
    });
    console.log('Apple auth: payload sub:', payload.sub);

    const appleId = payload.sub;
    const email   = payload.email;
    const name    = fullName?.givenName
      ? `${fullName.givenName} ${fullName.familyName || ''}`.trim()
      : email?.split('@')[0] || 'User';

    let user = await User.findOne({ appleId });
    if (!user && email) user = await User.findOne({ email });

    if (!user) {
      user = await User.create({
        appleId,
        email: email || `${appleId}@privaterelay.appleid.com`,
        name,
      });
    } else if (!user.appleId) {
      user.appleId = appleId;
      await user.save();
    }

    user.lastLogin = new Date();
    await user.save();

    const token = jwt.sign(
      { id: user._id, email: user.email, name: user.name },
      JWT_SECRET,
      { expiresIn: '30d' }
    );
    res.json({ token });
  } catch (err) {
    console.error('Apple auth error details:', err.message);
    console.error('Apple auth error name:', err.name);
    res.status(401).json({ error: 'Invalid Apple token' });
  }
});

app.post('/auth/logout', async (req, res) => {
  const auth = req.headers.authorization;
  const cookieToken = req.cookies?.tradaria_session;
  const token = auth ? auth.replace('Bearer ', '') : cookieToken;
  res.clearCookie('tradaria_session', { httpOnly: true, secure: true, sameSite: 'none' });
  if (!token) return res.json({ ok: true });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const ttl = decoded.exp - Math.floor(Date.now() / 1000);
    if (ttl > 0) await redis.set(`blacklist:${token}`, '1', { ex: ttl });
    await redis.del(`apns_token:${decoded.id}`);
    await redis.del(`push_user_sub:${decoded.id}`);
  } catch {}
  res.json({ ok: true });
});

app.get('/auth/me', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const user    = await User.findById(decoded.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    let academyId    = user.academyId    || null;
    let isAcademyPro = user.isAcademyPro || false;
    if (academyId) {
      const AcademyModel = mongoose.model('Academy');
      const academy = await AcademyModel.findById(academyId, '_id');
      if (!academy) {
        await User.findByIdAndUpdate(user._id, { academyId: null, isAcademyPro: false });
        academyId    = null;
        isAcademyPro = false;
      }
    }

    res.json({
      id:     user._id,
      name:   user.name,
      email:  user.email,
      avatar: user.avatar,
      xp:     user.xp,
      badges: user.badges,
      dailyStreak: user.dailyStreak || 0,
      lastPlayed: user.lastPlayed || null,
      username: user.username || null,
      dailyResult:     user.dailyResult  || null,
      customAvatar:    user.customAvatar || null,
      activeCosmetics:  user.activeCosmetics || {},
      isPro:            user.isPro || false,
      role:             user.role || 'student',
      academyId,
      isAcademyPro,
      battlePassItems:     user.battlePassItems     || [],
      battlePassMechanics: user.battlePassMechanics || [],
      ageConfirmedAt:      user.ageConfirmedAt      || null,
    });
  } catch (err) {
    res.status(401).json({ error: 'Invalid token' });
  }
});

app.post('/user/confirm-age', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const { accept } = req.body;
    if (!accept) return res.status(400).json({ error: 'accept must be true' });
    await User.findByIdAndUpdate(decoded.id, {
      $set: { ageConfirmedAt: new Date(), ageConfirmedVersion: 1 },
    }, { new: true });
    res.json({ ok: true });
  } catch (err) {
    console.error('confirm-age error:', err.message);
    res.status(500).json({ error: 'internal_error' });
  }
});

// Backward-compat endpoint for older clients (iOS app). XP is intentionally
// ignored — /daily/submit now handles XP server-side. Badges and streak still apply.
app.post('/daily/complete', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'Unauthorized' });

  const { badges, dailyResult } = req.body;

  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setUTCDate(startOfYesterday.getUTCDate() - 1);
  const todayStr = startOfToday.toISOString().slice(0, 10);

  const safeBadges = Array.isArray(badges)
    ? badges.filter(b => VALID_BADGE_IDS.has(b))
    : [];

  const lastPlayedAsDate = buildLastPlayedAsDate();

  try {
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: decoded.id,
        $or: [
          { lastPlayed: { $exists: false } },
          { lastPlayed: null },
          { lastPlayed: { $type: 'string', $lt: todayStr } },
          { lastPlayed: { $type: 'date', $lt: startOfToday } },
        ],
      },
      [
        {
          $set: {
            lastPlayed: todayStr,
            dailyStreak: {
              $cond: {
                if: {
                  $and: [
                    { $ne: [{ $ifNull: ['$lastPlayed', null] }, null] },
                    { $gte: [lastPlayedAsDate, startOfYesterday] },
                  ],
                },
                then: { $add: ['$dailyStreak', 1] },
                else: 1,
              },
            },
            streakBeforeLoss: {
              $cond: {
                if: {
                  $and: [
                    { $gt: ['$dailyStreak', 1] },
                    {
                      $or: [
                        { $eq: [{ $ifNull: ['$lastPlayed', null] }, null] },
                        { $lt: [lastPlayedAsDate, startOfYesterday] },
                      ],
                    },
                  ],
                },
                then: '$dailyStreak',
                else: { $ifNull: ['$streakBeforeLoss', 0] },
              },
            },
            badges: { $setUnion: [{ $ifNull: ['$badges', []] }, safeBadges] },
            dailyResult: dailyResult,
          },
        },
      ],
      { new: true, updatePipeline: true }
    );

    if (!updatedUser) {
      const user = await User.findById(decoded.id).select('dailyStreak lastPlayed');
      return res.json({
        dailyStreak: user?.dailyStreak || 0,
        lastPlayed: user?.lastPlayed || null,
        alreadyPlayed: true,
      });
    }

    const bpProgress = await processDailyBpProgress(decoded.id, { newStreak: updatedUser.dailyStreak }).catch(() => null);

    res.json({
      dailyStreak: updatedUser.dailyStreak,
      lastPlayed: updatedUser.lastPlayed,
      alreadyPlayed: false,
      bpProgress,
    });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/auth/sync', async (req, res) => {
  const decoded = await verifyTokenBlacklisted(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const current = await User.findById(decoded.id);
    if (!current) return res.status(404).json({ error: 'User not found' });
    const { xp, badges, dailyResult } = req.body;

    // XP: only allow increase, cap delta at 2000 per sync
    const newXP = Number(xp);
    const safeXP = Number.isFinite(newXP) && newXP >= 0
      ? Math.min(newXP, current.xp + 2000)
      : current.xp;

    // Badges: only known IDs, only additive
    const incomingBadges = Array.isArray(badges) ? badges : [];
    const safeBadges = [...new Set([
      ...current.badges,
      ...incomingBadges.filter(b => typeof b === 'string' && VALID_BADGE_IDS.has(b)),
    ])];

    // dailyStreak and lastPlayed are intentionally NOT accepted here.
    // They are only written by /daily/complete (atomic, idempotent) and
    // /tickets/use, preventing stale client data from overwriting the server.

    const update = { xp: safeXP, badges: safeBadges };
    if (dailyResult !== undefined) {
      const dr = dailyResult && typeof dailyResult === 'object' ? dailyResult : {};
      update.dailyResult = {
        date:      typeof dr.date === 'string' && DATE_REGEX.test(dr.date) ? dr.date : null,
        win:       typeof dr.win === 'boolean' ? dr.win : null,
        choice:    ['long', 'short', 'skip'].includes(dr.choice) ? dr.choice : null,
        direction: ['up', 'down', 'flat'].includes(dr.direction) ? dr.direction : null,
        pctMove:   Number.isFinite(Number(dr.pctMove)) ? Number(dr.pctMove) : null,
        asset:     typeof dr.asset === 'string' ? dr.asset.slice(0, 50) : null,
        interval:  ['15m', '1h', '1d'].includes(dr.interval) ? dr.interval : null,
      };
    }
    await User.findByIdAndUpdate(decoded.id, update);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Sync failed' });
  }
});
// ── Cross-device progress sync (2.2) ─────────────────────────────────────────
app.get('/user/progress', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const user = await User.findById(decoded.id).select('survivalHighscore conceptsDays tradingTutorialSeen battlePass');
    if (!user) return res.status(404).json({ error: 'Not found' });
    res.json({
      survivalHighscore:   user.survivalHighscore || 0,
      conceptsDays:        user.conceptsDays || [],
      tradingTutorialSeen: user.tradingTutorialSeen || false,
      historicalCompleted: user.battlePass?.completedEventIds || [],
    });
  } catch { res.status(500).json({ error: 'internal_error' }); }
});

app.post('/user/progress', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const { survivalHighscore, conceptsDays, tradingTutorialSeen } = req.body;
    const $max = {};
    const $addToSet = {};
    const $set = {};
    if (typeof survivalHighscore === 'number' && survivalHighscore >= 0 && survivalHighscore <= 1e7) {
      $max.survivalHighscore = Math.floor(survivalHighscore);
    }
    if (Array.isArray(conceptsDays) && conceptsDays.length > 0) {
      const safe = conceptsDays.filter(d => typeof d === 'string' && d.length <= 30).slice(0, 1000);
      if (safe.length > 0) $addToSet.conceptsDays = { $each: safe };
    }
    if (tradingTutorialSeen === true) $set.tradingTutorialSeen = true;
    const update = {};
    if (Object.keys($max).length)      update.$max      = $max;
    if (Object.keys($addToSet).length) update.$addToSet = $addToSet;
    if (Object.keys($set).length)      update.$set      = $set;
    if (Object.keys(update).length) await User.findByIdAndUpdate(decoded.id, update);
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'internal_error' }); }
});

app.post('/auth/avatar', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const { avatar } = req.body;
    if (!avatar) return res.status(400).json({ error: 'No avatar' });
    const SAFE_AVATAR = /^data:image\/(jpeg|png|webp|gif);base64,/;
    if (typeof avatar !== 'string' || !SAFE_AVATAR.test(avatar)) return res.status(400).json({ error: 'Invalid image format' });
    if (avatar.length > 700000) return res.status(400).json({ error: 'Image too large (max 500KB)' });
    await User.findByIdAndUpdate(decoded.id, { customAvatar: avatar });
    res.json({ ok: true });
  } catch (err) {
    res.status(401).json({ error: 'Invalid token' });
  }
});

app.post('/auth/cosmetics', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const { activeCosmetics } = req.body;
    const user = await User.findById(decoded.id).select('purchases badges');
    if (!user) return res.status(404).json({ error: 'User not found' });

    const VALID_TYPES = new Set(['theme', 'frame', 'avatar', 'effect', 'username_color', 'title', 'badge']);
    const BP_BADGE_IDS = new Set(['bp_s1_early_trader', 'bp_s1_elite', 'bp_s1_season1_pro', 'bp_s1_season1', 'bp_s1_champion']);
    const owned = new Set(user.purchases);
    const safe = {};
    if (activeCosmetics && typeof activeCosmetics === 'object' && !Array.isArray(activeCosmetics)) {
      for (const [type, itemId] of Object.entries(activeCosmetics)) {
        if (!VALID_TYPES.has(type)) continue;
        if (typeof itemId !== 'string') continue;
        if (type === 'title') {
          if (!BP_TITLES.has(itemId) || !owned.has(itemId)) continue;
        } else if (type === 'badge') {
          if (!BP_BADGE_IDS.has(itemId) || !(user.badges || []).includes(itemId)) continue;
        } else {
          if (!SHOP_ITEMS[itemId] && !BP_COSMETICS[itemId]) continue;
          if (!owned.has(itemId)) continue;
        }
        safe[type] = itemId;
      }
    }

    await User.findByIdAndUpdate(decoded.id, { activeCosmetics: safe });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/tickets/use', async (req, res) => {
  const decoded = await verifyTokenBlacklisted(req);
  if (!decoded) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const user = await User.findById(decoded.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Ticket must exist and be unused
    const ticketIdx = (user.battlePassItems || []).findIndex(
      t => !t.used && t.itemId === 'ticket_restore_streak'
    );
    if (ticketIdx === -1) return res.status(400).json({ error: 'No tickets available' });

    // Date helpers (UTC) — same convention as /daily/complete
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const todayStr     = today.toISOString().slice(0, 10);
    const yd           = new Date(today);
    yd.setUTCDate(today.getUTCDate() - 1);
    const yesterdayStr = yd.toISOString().slice(0, 10);

    // Compute snapshot.
    // Prefer streakBeforeLoss (set by /daily/complete when streak resets).
    // If 0, infer from dailyStreak when streak is currently broken but the daily
    // hasn't been played today yet — covers USE pressed before today's /daily/complete.
    let snapshot = user.streakBeforeLoss || 0;
    if (snapshot === 0) {
      const lpDate = user.lastPlayed instanceof Date
        ? user.lastPlayed
        : (user.lastPlayed ? new Date(user.lastPlayed + 'T00:00:00Z') : null);
      const streakBroken = !lpDate || lpDate < yd;
      if (user.dailyStreak > 1 && streakBroken) {
        snapshot = user.dailyStreak;
      } else {
        return res.status(400).json({ error: 'NO_STREAK_TO_RESTORE' });
      }
    } else if (snapshot <= user.dailyStreak) {
      return res.status(400).json({ error: 'NO_STREAK_TO_RESTORE' });
    }

    // lastPlayed: keep today if the daily was already played today so tomorrow's
    // /daily/complete still sees a consecutive play and increments the streak.
    // Otherwise set to yesterday so today's daily can still extend the restored streak.
    const lpStr = user.lastPlayed instanceof Date
      ? user.lastPlayed.toISOString().slice(0, 10)
      : (user.lastPlayed || null);
    const newLastPlayed = lpStr === todayStr ? todayStr : yesterdayStr;

    // Atomically consume the ticket and apply the restore.
    // The $elemMatch condition re-checks that the ticket is still unused,
    // preventing double-use if two requests race.
    const updated = await User.findOneAndUpdate(
      {
        _id:             decoded.id,
        battlePassItems: { $elemMatch: { itemId: 'ticket_restore_streak', used: false } },
      },
      {
        $set: {
          'battlePassItems.$.used': true,
          dailyStreak:              snapshot,
          lastPlayed:               newLastPlayed,
          streakBeforeLoss:         0,
        },
      },
      { new: true }
    );

    if (!updated) return res.status(400).json({ error: 'No tickets available' });

    const remaining = (updated.battlePassItems || []).filter(t => !t.used).length;
    res.json({ success: true, restoredTo: snapshot, lastPlayed: updated.lastPlayed, remaining });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/auth/username/check/:username', async (req, res) => {
  try {
    const { username } = req.params;
    if (!/^[a-zA-Z0-9_]{3,16}$/.test(username)) {
      return res.json({ available: false, error: 'Solo letras, números y _ (3-16 caracteres)' });
    }
    const existing = await User.findOne({ username: username.toLowerCase() });
    res.json({ available: !existing });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/auth/username/set', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const { username } = req.body;
    if (!/^[a-zA-Z0-9_]{3,16}$/.test(username)) {
      return res.status(400).json({ error: 'Solo letras, números y _ (3-16 caracteres)' });
    }
    const existing = await User.findOne({ username: username.toLowerCase(), _id: { $ne: decoded.id } });
    if (existing) return res.status(400).json({ error: 'Username ya en uso' });
    await User.findByIdAndUpdate(decoded.id, { username: username.toLowerCase() });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.delete('/auth/account', async (req, res) => {
  try {
    const decoded = verifyToken(req);
    if (!decoded) return res.status(401).json({ error: 'No token' });
    await User.findByIdAndDelete(decoded.id);
    res.json({ success: true });
  } catch (err) {
    console.error('Delete account error:', err);
    res.status(500).json({ error: 'Error deleting account' });
  }
});

const SHOP_ITEMS = {
  frame_gold:    { name: 'Gold Frame',    price: 299 },
  frame_neon:    { name: 'Neon Frame',    price: 199 },
  frame_fire:    { name: 'Fire Frame',    price: 399 },
  frame_diamond: { name: 'Diamond Frame', price: 499 },
  theme_blood:   { name: 'Blood Theme',   price: 199 },
  theme_matrix: { name: 'Matrix Theme', price: 199 },
  theme_gold:    { name: 'Gold Theme',    price: 199 },
  theme_midnight:{ name: 'Midnight Theme',price: 199 },
  avatar_bull:   { name: 'Bull Avatar',   price: 99 },
  avatar_bear:   { name: 'Bear Avatar',   price: 99 },
  avatar_whale:  { name: 'Whale Avatar',  price: 199 },
  avatar_robot:  { name: 'Robot Avatar',  price: 199 },
  effect_confetti:  { name: 'Confetti Effect',  price: 199 },
  effect_lightning: { name: 'Lightning Effect', price: 299 },
  effect_explosion: { name: 'Explosion Effect', price: 299 },
  effect_stars:     { name: 'Stars Effect',      price: 199 },
};

const BP_COSMETICS = {
  color_green:   { type: 'username_color' },
  color_gold:    { type: 'username_color' },
  color_red:     { type: 'username_color' },
  color_purple:  { type: 'username_color' },
  avatar_fox:    { type: 'avatar' },
  avatar_dragon: { type: 'avatar' },
  frame_season1: { type: 'frame' },
  theme_aurora:  { type: 'theme' },
};

const BP_TITLES = new Set([
  'title_market_watcher',
  'title_chart_reader',
  'title_risk_taker',
  'title_bull_runner',
  'title_bear_hunter',
  'title_survivor',
  'title_veteran',
]);
// ── Shop routes ───────────────────────────────────────────────────
app.post('/shop/checkout', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const { itemId } = req.body;
    const item = SHOP_ITEMS[itemId];
    if (!item) return res.status(400).json({ error: 'Item not found' });
    const stripeSession = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [{
        price_data: {
          currency: 'eur',
          product_data: { name: `Tradiko — ${item.name}` },
          unit_amount: item.price,
        },
        quantity: 1,
      }],
      mode: 'payment',
      success_url: `${CLIENT_URL}?purchase=success&item=${itemId}`,
      cancel_url:  `${CLIENT_URL}?purchase=cancelled`,
      metadata: { userId: String(decoded.id), itemId, type: 'shop' },
    });
    res.json({ url: stripeSession.url });
  } catch (err) {
    console.error('Checkout error:', err.message);
    res.status(500).json({ error: 'Checkout failed' });
  }
});

app.post('/shop/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return res.status(400).json({ error: 'internal_error' });
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const { userId, itemId, type: metaType, tournamentId, academyId, plan: academyPlan } = session.metadata || {};

    // Shop item purchase
    if (metaType === 'shop' && userId && itemId) {
      try {
        await User.findByIdAndUpdate(userId, { $addToSet: { purchases: itemId } });
      } catch (err) { console.error('Error saving purchase:', err.message); }
    }

    // Pro subscription activated
    if (session.mode === 'subscription' && userId && !academyId) {
      try {
        await User.findByIdAndUpdate(userId, {
          isPro: true,
          stripeCustomerId:     session.customer,
          stripeSubscriptionId: session.subscription,
        });
        console.log(`User ${userId} is now Pro`);
      } catch (err) { console.error('Pro activation error:', err.message); }
    }

    // Academy subscription activated
    if (session.mode === 'subscription' && academyId) {
      try {
        const Academy = mongoose.model('Academy');
        const maxStudents = academyPlan === 'pro' ? 60 : 25;
        const academy = await Academy.findByIdAndUpdate(academyId, {
          isActive:             true,
          stripeCustomerId:     session.customer,
          stripeSubscriptionId: session.subscription,
          plan:                 academyPlan || 'starter',
          maxStudents,
          trialEndsAt:          null,
        }, { new: true });
        if (academy) {
          await User.updateMany({ _id: { $in: academy.students } }, { isAcademyPro: true });
          console.log(`Academy ${academyId} activated on plan ${academyPlan}`);
        }
      } catch (err) { console.error('Academy activation error:', err.message); }
    }

    // Paid tournament entry — feature disabled; log for manual review
    if (metaType === 'tournament_entry') {
      console.warn('[IGNORED] tournament_entry webhook received for session', session.id, '— paid tournaments are disabled; requires manual review');
    }
  }

  // Subscription cancelled (Pro user or Academy)
  if (event.type === 'customer.subscription.deleted') {
    const customerId     = event.data.object.customer;
    const subscriptionId = event.data.object.id;
    try {
      await User.findOneAndUpdate({ stripeCustomerId: customerId }, { isPro: false });
      console.log(`Pro cancelled for customer ${customerId}`);
    } catch (err) { console.error('Pro cancellation error:', err.message); }
    try {
      const Academy = mongoose.model('Academy');
      const academy = await Academy.findOne({ stripeSubscriptionId: subscriptionId });
      if (academy) {
        academy.isActive = false;
        academy.stripeSubscriptionId = null;
        await academy.save();
        await User.updateMany({ _id: { $in: academy.students } }, { isAcademyPro: false });
        console.log(`Academy ${academy._id} subscription cancelled`);
      }
    } catch (err) { console.error('Academy cancellation error:', err.message); }
  }

  res.json({ received: true });
});

// ── Pro routes ────────────────────────────────────────────────────
app.post('/pro/checkout', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [{
        price_data: {
          currency: 'eur',
          product_data: { name: 'Tradiko Pro', description: 'Suscripción mensual — sin anuncios, regeneración de vidas, badge Pro y más.' },
          unit_amount: 399,
          recurring: { interval: 'month' },
        },
        quantity: 1,
      }],
      mode: 'subscription',
      success_url: `${CLIENT_URL}?pro=success`,
      cancel_url:  `${CLIENT_URL}?pro=cancelled`,
      metadata: { userId: String(decoded.id), type: 'pro_subscription' },
    });
    res.json({ url: session.url });
  } catch (err) {
    console.error('Pro checkout error:', err.message);
    res.status(500).json({ error: 'Checkout failed' });
  }
});

app.post('/pro/cancel', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const user = await User.findById(decoded.id);
    if (!user || !user.isPro) return res.status(400).json({ error: 'No tienes una suscripción activa.' });
    if (!user.stripeSubscriptionId) {
      console.error(`Pro cancel: user ${decoded.id} has isPro=true but no stripeSubscriptionId`);
      return res.status(400).json({ error: 'No se encontró el ID de suscripción. Contacta con soporte.' });
    }
    try {
      await stripe.subscriptions.cancel(user.stripeSubscriptionId);
    } catch (stripeErr) {
      console.error(`Pro cancel Stripe error for user ${decoded.id}:`, stripeErr.message);
      return res.status(502).json({ error: 'stripe_error' });
    }
    await User.findByIdAndUpdate(decoded.id, { isPro: false, stripeSubscriptionId: null });
    console.log(`Pro cancelled for user ${decoded.id}`);
    res.json({ ok: true, message: 'Suscripción cancelada. Seguirás teniendo acceso Pro hasta el fin del período.' });
  } catch (err) {
    console.error('Pro cancel error:', err.message);
    res.status(500).json({ error: 'Error interno al cancelar. Inténtalo de nuevo.' });
  }
});

// ── Paid tournament routes — DISABLED (410) ──────────────────────
app.post('/tournament/paid/create', (req, res) => {
  res.status(410).json({ error: 'feature_disabled', message: 'Paid tournaments are no longer available' });
});

app.delete('/tournament/paid/:tournamentId', (req, res) => {
  res.status(410).json({ error: 'feature_disabled', message: 'Paid tournaments are no longer available' });
});

app.get('/tournaments', async (req, res) => {
  try {
    const paid = await PaidTournament.find({ status: { $in: ['waiting', 'active'] } })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();
    res.json({ paid });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/tournament/paid/join', (req, res) => {
  res.status(410).json({ error: 'feature_disabled', message: 'Paid tournaments are no longer available' });
});

app.post('/tournament/paid/:tournamentId/leave', (req, res) => {
  res.status(410).json({ error: 'feature_disabled', message: 'Paid tournaments are no longer available' });
});

app.post('/tournament/paid/:id/winner', (req, res) => {
  res.status(410).json({ error: 'feature_disabled', message: 'Paid tournaments are no longer available' });
});

app.get('/shop/purchases', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ purchases: [] });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const user    = await User.findById(decoded.id);
    res.json({ purchases: user?.purchases || [] });
  } catch {
    res.json({ purchases: [] });
  }
});

app.post('/shop/iap-confirm', async (req, res) => {
  const IAP_SHARED_SECRET = process.env.IAP_SHARED_SECRET;
  if (!IAP_SHARED_SECRET) {
    console.error('[iap-confirm] IAP_SHARED_SECRET not set');
    return res.status(500).json({ error: 'internal_error' });
  }

  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const userId = String(decoded.id);
    const { itemId, receiptData } = req.body;
    if (!itemId) return res.status(400).json({ error: 'Missing itemId' });
    if (!receiptData) {
      console.log('[iap-confirm] missing_receiptData', { userId, itemId });
      return res.status(400).json({ error: 'Missing receiptData' });
    }

    const expectedProductId = itemId === 'pro'
      ? 'dev.tradiko.pro.monthly'
      : `dev.tradiko.${itemId.replace('_', '.')}`;

    async function verifyWithApple(url) {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 'receipt-data': receiptData, password: IAP_SHARED_SECRET }),
      });
      return r.json();
    }

    let result = await verifyWithApple('https://buy.itunes.apple.com/verifyReceipt');
    if (result.status === 21007) {
      result = await verifyWithApple('https://sandbox.itunes.apple.com/verifyReceipt');
    }
    if (result.status !== 0) {
      console.log('[iap-confirm] apple_rejected', { userId, itemId, appleStatus: result.status });
      return res.status(400).json({ error: 'Receipt verification failed', appleStatus: result.status });
    }

    const inApp = result.receipt?.in_app || [];
    const latestInfo = result.latest_receipt_info || [];
    const validPurchase = [...inApp, ...latestInfo].some(p => p.product_id === expectedProductId);
    if (!validPurchase) {
      console.log('[iap-confirm] product_mismatch', { userId, itemId, expectedProductId });
      return res.status(400).json({ error: 'Receipt does not contain expected product' });
    }

    const update = itemId === 'pro'
      ? { isPro: true, $addToSet: { purchases: itemId } }
      : { $addToSet: { purchases: itemId } };
    await User.findByIdAndUpdate(decoded.id, update);
    console.log('[iap-confirm] granted', { userId, itemId });
    res.json({ success: true });
  } catch (err) {
    console.error('[iap-confirm] exception', { err: err?.message });
    res.status(401).json({ error: 'Invalid token' });
  }
});

// ── Stats routes ──────────────────────────────────────────────────

// Session tokens are required for BP-critical client-submitted modes: guess, survival, historical.
// Exempt modes and their validation approach:
//   arena      — server controls game via Socket.IO; BP credit from processArenaWinBpProgress
//   daily      — /daily/complete handles BP; /stats/game call is history-only
//   tournament — Socket.IO managed; scoring via Score model
//   portfolio  — no BP missions tied to portfolio gameplay
app.post('/game/start', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  const { mode, rounds } = req.body;
  if (!mode || !VALID_GAME_MODES.has(mode)) return res.status(400).json({ error: 'Invalid mode' });
  const VALID_ROUND_COUNTS = new Set([5, 10, 25]);
  const maxRounds = (mode === 'guess' && VALID_ROUND_COUNTS.has(Number(rounds))) ? Number(rounds) : 25;
  try {
    // Per-user rate limit: max 10 game starts per minute via Redis counter
    const rateKey = `game_start_rate:${decoded.id}`;
    const calls = await redis.incr(rateKey);
    if (calls === 1) await redis.expire(rateKey, 60);
    if (calls > 10) return res.status(429).set('Retry-After', '60').json({ error: 'rate_limit' });

    const sessionToken = require('crypto').randomUUID();
    const sessionData = {
      userId: String(decoded.id), mode, maxRounds,
      score: 0, correct: 0, wrong: 0, streak: 0, maxStreak: 0, roundsPlayed: 0, completed: false,
    };
    if (mode === 'survival') {
      const u = await User.findById(decoded.id).select('isPro').lean();
      const maxLives = u?.isPro ? 5 : 3;
      sessionData.lives    = maxLives;
      sessionData.maxLives = maxLives;
    }
    await redis.set(`game_session:${sessionToken}`, JSON.stringify(sessionData), { ex: 1800 });
    res.json({ sessionToken });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create session' });
  }
});

// ── Server-side rounds for Classic (guess) and Survival ───────────────────────
// Returns only visible candles; stores future in Redis so the client never sees it.
app.post('/game/round/start', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  const { sessionToken, category } = req.body;
  if (!sessionToken || typeof sessionToken !== 'string') return res.status(400).json({ error: 'SESSION_REQUIRED' });

  try {
    const sessionKey = `game_session:${sessionToken}`;
    const sessionRaw = await redis.get(sessionKey);
    if (!sessionRaw) return res.status(400).json({ error: 'INVALID_SESSION' });
    const session = typeof sessionRaw === 'string' ? JSON.parse(sessionRaw) : sessionRaw;
    if (session.userId !== String(decoded.id)) return res.status(403).json({ error: 'SESSION_USER_MISMATCH' });
    if (!['guess', 'survival'].includes(session.mode)) return res.status(400).json({ error: 'INVALID_MODE' });
    if (session.completed) return res.status(409).json({ error: 'GAME_COMPLETED' });
    if (session.mode === 'guess'    && session.roundsPlayed >= (session.maxRounds || 25)) return res.status(409).json({ error: 'MAX_ROUNDS_REACHED' });
    if (session.mode === 'survival' && (session.lives ?? 1) <= 0)  return res.status(409).json({ error: 'NO_LIVES' });

    // Return the pending unanswered round if one exists (client retry / page reload).
    const roundKey   = `game_round:${sessionToken}`;
    const pendingRaw = await redis.get(roundKey);
    if (pendingRaw) {
      const p = typeof pendingRaw === 'string' ? JSON.parse(pendingRaw) : pendingRaw;
      return res.json({ visible: p.visible, assetName: p.assetName, interval: p.interval, roundNum: p.roundNum });
    }

    // Pick a random asset from the requested category.
    const catFilter = (category && category !== 'all') ? category : null;
    const pool      = catFilter ? CLASSIC_ASSETS.filter(a => a.cat === catFilter) : CLASSIC_ASSETS;
    const shuffled  = [...pool].sort(() => Math.random() - 0.5);

    for (const asset of shuffled) {
      try {
        const candles = await fetchCandlesForRound(asset);
        if (!candles || candles.length < 100) continue;
        const clean = candles.filter(c => c && c.open > 0 && c.high > 0 && c.low > 0 && c.close > 0);
        if (clean.length < 100) continue;
        const win      = randomWindow(clean);
        const roundNum = (session.roundsPlayed || 0) + 1;
        await redis.set(roundKey, JSON.stringify({
          visible:   win.visible,
          future:    win.future,
          assetName: asset.name,
          interval:  asset.interval,
          roundNum,
        }), { ex: 600 });
        return res.json({ visible: win.visible, assetName: asset.name, interval: asset.interval, roundNum });
      } catch (e) { console.log('[round/start] error', asset.name, e.message); }
    }
    res.status(503).json({ error: 'CANDLES_UNAVAILABLE' });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

// Client sends its choice; server validates against stored future and updates session stats.
app.post('/game/round/submit', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  const { sessionToken, choice } = req.body;
  if (!sessionToken || typeof sessionToken !== 'string') return res.status(400).json({ error: 'SESSION_REQUIRED' });
  if (!['long', 'short', 'skip'].includes(choice)) return res.status(400).json({ error: 'INVALID_CHOICE' });

  try {
    const sessionKey = `game_session:${sessionToken}`;
    const sessionRaw = await redis.get(sessionKey);
    if (!sessionRaw) return res.status(400).json({ error: 'INVALID_SESSION' });
    const session = typeof sessionRaw === 'string' ? JSON.parse(sessionRaw) : sessionRaw;
    if (session.userId !== String(decoded.id)) return res.status(403).json({ error: 'SESSION_USER_MISMATCH' });

    const roundKey   = `game_round:${sessionToken}`;
    const pendingRaw = await redis.get(roundKey);
    if (!pendingRaw) return res.status(404).json({ error: 'NO_PENDING_ROUND' });
    const pending = typeof pendingRaw === 'string' ? JSON.parse(pendingRaw) : pendingRaw;

    const { visible, future, assetName, interval, roundNum } = pending;

    const { direction, win, pts, pctMove, newScore, newStreak, newMaxStreak, newCorrect, newWrong, newRounds, newLives, completed } = evaluateRound(session, choice, visible, future);

    const updatedSession = {
      ...session,
      score: newScore, correct: newCorrect, wrong: newWrong,
      streak: newStreak, maxStreak: newMaxStreak,
      roundsPlayed: newRounds, lives: newLives, completed,
    };
    await redis.set(sessionKey, JSON.stringify(updatedSession), { ex: 1800 });
    await redis.del(roundKey);

    res.json({ future, win, direction, pctMove, pts, score: newScore, streak: newStreak, lives: newLives, completed, assetName, interval, roundNum });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/stats', (req, res) => {
  try {
    res.json({ online: io.engine?.clientsCount || 0, gamesPlayed: totalGamesPlayed || 0 });
  } catch (e) {
    res.json({ online: 0, gamesPlayed: 0 });
  }
});
app.get('/stats/share', async (req, res) => {
  try {
    const doc = await Stats.findById('shares');
    res.json(doc || { daily: 0 });
  } catch { res.json({ daily: 0 }); }
});

app.post('/stats/share', async (req, res) => {
  if (!verifyToken(req)) return res.status(401).json({ error: 'No token' });
  try {
    await Stats.findByIdAndUpdate('shares', { $inc: { daily: 1 } }, { upsert: true, new: true });
    res.json({ ok: true });
  } catch { res.json({ ok: false }); }
});

app.post('/stats/game', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const { mode, score, correct, wrong, accuracy, streak, rounds, eventId, sessionToken } = req.body;
    if (!VALID_GAME_MODES.has(mode)) return res.status(400).json({ error: 'Invalid mode' });

    // Session token validation (required for BP-critical modes)
    let sessionStatsOverride = null; // populated for guess/survival from server-authoritative session
    if (SESSION_REQUIRED_MODES.has(mode)) {
      if (!sessionToken || typeof sessionToken !== 'string') {
        return res.status(400).json({ error: 'SESSION_REQUIRED' });
      }
      const sessionKey = `game_session:${sessionToken}`;
      const sessionRaw = await redis.get(sessionKey);
      if (!sessionRaw) return res.status(400).json({ error: 'INVALID_SESSION' });
      const session = typeof sessionRaw === 'string' ? JSON.parse(sessionRaw) : sessionRaw;
      if (session.userId !== String(decoded.id)) return res.status(403).json({ error: 'SESSION_USER_MISMATCH' });
      if (session.mode !== mode) return res.status(400).json({ error: 'SESSION_MODE_MISMATCH' });
      const deleted = await redis.del(sessionKey);
      if (deleted === 0) return res.status(409).json({ error: 'SESSION_ALREADY_USED' });

      // For guess and survival, ignore client-provided stats — use the server-tracked values.
      if ((mode === 'guess' || mode === 'survival') && session.roundsPlayed > 0) {
        const sRounds  = session.roundsPlayed || 0;
        const sCorrect = session.correct      || 0;
        const sWrong   = session.wrong        || 0;
        const nonSkips = sCorrect + sWrong;
        sessionStatsOverride = {
          score:    session.score    || 0,
          correct:  sCorrect,
          wrong:    sWrong,
          accuracy: nonSkips > 0 ? Math.round(sCorrect / nonSkips * 100) : 0,
          streak:   session.maxStreak || 0,
          rounds:   sRounds,
        };
      }
    }

    const roundCap = MODE_ROUND_CAPS[mode] ?? 100;
    let safeScore, safeCorrect, safeWrong, safeAccuracy, safeStreak, safeRounds;
    if (sessionStatsOverride) {
      // Server-authoritative values — still clamp to prevent DB corruption from bugs.
      safeScore    = Math.max(0, Math.min(sessionStatsOverride.score,    200000));
      safeCorrect  = Math.max(0, Math.min(sessionStatsOverride.correct,  roundCap));
      safeWrong    = Math.max(0, Math.min(sessionStatsOverride.wrong,    roundCap));
      safeAccuracy = Math.max(0, Math.min(sessionStatsOverride.accuracy, 100));
      safeStreak   = Math.max(0, Math.min(sessionStatsOverride.streak,   roundCap));
      safeRounds   = Math.max(0, Math.min(sessionStatsOverride.rounds,   roundCap));
    } else {
      safeScore    = Math.max(0, Math.min(Number(score)    || 0, 100000));
      safeCorrect  = Math.max(0, Math.min(Number(correct)  || 0, roundCap));
      safeWrong    = Math.max(0, Math.min(Number(wrong)    || 0, roundCap));
      safeAccuracy = Math.max(0, Math.min(Number(accuracy) || 0, 100));
      safeStreak   = Math.max(0, Math.min(Number(streak)   || 0, roundCap));
      safeRounds   = Math.max(0, Math.min(Number(rounds)   || 0, roundCap));
    }
    const safeEventId = (typeof eventId === 'string' && VALID_HISTORICAL_EVENT_IDS.has(eventId))
      ? eventId : null;

    const finalStreak = (mode === 'guess' && safeRounds > 0) ? Math.min(safeStreak, safeRounds) : safeStreak;

    await GameHistory.create({ userId: decoded.id, mode, score: safeScore, correct: safeCorrect, wrong: safeWrong, accuracy: safeAccuracy, streak: finalStreak, rounds: safeRounds, gameId: sessionToken || null });
    const bpProgress = await processGameBpProgress(decoded.id, { mode, streak: finalStreak, rounds: safeRounds, correct: safeCorrect, eventId: safeEventId });
    res.json({ ok: true, bpProgress });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/stats/personal', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const games = await GameHistory.find({ userId: decoded.id }).sort({ createdAt: -1 }).limit(200);
    const totalGames   = games.length;
    const totalCorrect = games.reduce((s, g) => s + g.correct, 0);
    const totalWrong   = games.reduce((s, g) => s + g.wrong, 0);
    const avgAccuracy  = totalGames ? Math.round(games.reduce((s, g) => s + g.accuracy, 0) / totalGames) : 0;
    const bestScore    = games.reduce((m, g) => Math.max(m, g.score), 0);
    const bestStreak   = games.reduce((m, g) => Math.max(m, g.streak), 0);
    const modeCounts   = {};
    games.forEach(g => { modeCounts[g.mode] = (modeCounts[g.mode] || 0) + 1; });
    const favoriteMode = Object.keys(modeCounts).sort((a, b) => modeCounts[b] - modeCounts[a])[0] || null;
    const arenaGames   = games.filter(g => g.mode === 'arena');
    const arenaWins    = arenaGames.filter(g => g.score > 0).length;
    const winRate      = arenaGames.length ? Math.round(arenaWins / arenaGames.length * 100) : 0;
    const user         = await require('mongoose').model('User').findById(decoded.id).select('dailyStreak lastPlayed');
    const dailyStreak  = user?.dailyStreak || 0;
    const weekStart    = new Date(); weekStart.setDate(weekStart.getDate() - weekStart.getDay());
    const gamesThisWeek = games.filter(g => new Date(g.createdAt) >= weekStart).length;
    const accuracyTrend = games.slice(0, 7).map(g => g.accuracy).reverse();
    // global comparison
    const allAvg = await GameHistory.aggregate([{ $group: { _id: null, avg: { $avg: '$accuracy' } } }]);
    const globalAvg = allAvg[0]?.avg || 50;
    const betterThan = avgAccuracy >= globalAvg ? Math.round(((avgAccuracy - globalAvg) / (100 - globalAvg)) * 50 + 50) : Math.round((avgAccuracy / globalAvg) * 50);
    res.json({ totalGames, totalCorrect, totalWrong, avgAccuracy, bestScore, bestStreak, favoriteMode, winRate, dailyStreak, gamesThisWeek, accuracyTrend, betterThan: Math.min(99, Math.max(1, betterThan)), modeCounts });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

// ── Candles route ─────────────────────────────────────────────────
app.get('/candles', async (req, res) => {
  const { symbol, interval = '1h', from, to } = req.query;
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 700, 1), 1000);

  if (!symbol) return res.status(400).json({ error: 'symbol is required' });
  const provider = CANDLES_SYMBOL_MAP.get(symbol);
  if (!provider) return res.status(400).json({ error: 'Unknown symbol: ' + symbol });
  if (!VALID_CANDLE_INTERVALS.has(interval)) return res.status(400).json({ error: 'Invalid interval: ' + interval });
  if (from && !DATE_REGEX.test(from)) return res.status(400).json({ error: 'Invalid from date' });
  if (to   && !DATE_REGEX.test(to))   return res.status(400).json({ error: 'Invalid to date' });

  const isHistorical = !!(from && to);
  const cacheKey = isHistorical
    ? 'cv2:' + symbol + ':' + interval + ':' + from + ':' + to
    : 'cv2:' + symbol + ':' + interval;
  const ttl = isHistorical ? 86400 : (CANDLES_TTL[interval] || 600);

  try {
    let candles = await cachedFetch(cacheKey, ttl, async () => {
      const raw = provider === 'kraken'
        ? await fetchKrakenCandles(symbol, interval)
        : await fetchYahooCandles(symbol, interval, { from: from, to: to });
      return isHistorical ? raw : clipAnomalousWicks(raw);
    });

    if (!isHistorical) candles = dropUnclosedCandle(candles, interval);

    if (!isHistorical && candles.length < 100) {
      return res.status(502).json({ error: 'Provider returned insufficient candles: ' + candles.length });
    }

    res.json(candles.slice(-limit));
  } catch (err) {
    console.error('[/candles] ' + symbol + ' ' + interval + ':', err.message);
    res.status(502).json({ error: 'Data provider error' });
  }
});

// ── Daily routes ──────────────────────────────────────────────────
const DAILY_ASSETS = [
  { source: 'kraken', symbol: 'BTCUSD',   name: 'BTC/USD', interval: '15m' },
  { source: 'kraken', symbol: 'ETHUSD',   name: 'ETH/USD', interval: '15m' },
  { source: 'kraken', symbol: 'SOLUSD',   name: 'SOL/USD', interval: '15m' },
  { source: 'kraken', symbol: 'XRPUSD',   name: 'XRP/USD', interval: '15m' },
  { source: 'yahoo',  symbol: 'EURUSD=X', name: 'EUR/USD', interval: '1h'  },
  { source: 'yahoo',  symbol: 'GBPUSD=X', name: 'GBP/USD', interval: '1h'  },
  { source: 'yahoo',  symbol: 'JPY=X',    name: 'USD/JPY', interval: '1h'  },
  { source: 'yahoo',  symbol: 'AUDUSD=X', name: 'AUD/USD', interval: '1h'  },
];

let dailyChallenge = null;
let dailyDate      = null;

async function getDailyChallenge() {
  const today = new Date().toISOString().split('T')[0];
  if (dailyDate === today && dailyChallenge) return dailyChallenge;
  const seed     = today.replace(/-/g, '');
  const idx      = parseInt(seed) % DAILY_ASSETS.length;
  const asset    = DAILY_ASSETS[idx];
  const candles  = await fetchCandles(asset);
  const total    = candles.length;
  const visible  = Math.min(80, Math.floor(total * 0.8));
  const future   = Math.min(20, total - visible);
  const maxStart = Math.max(0, total - visible - future);
  const start    = parseInt(seed.slice(-4)) % (maxStart || 1);
  dailyChallenge = {
    date:     today,
    asset:    asset.name,
    interval: asset.interval,
    visible:  candles.slice(start, start + visible),
    future:   candles.slice(start + visible, start + visible + future),
  };
  dailyDate = today;
  return dailyChallenge;
}

async function getDailyStats(date) {
  const agg = await DailyResult.aggregate([
    { $match: { date } },
    { $group: { _id: '$choice', total: { $sum: 1 }, wins: { $sum: { $cond: ['$win', 1, 0] } } } },
  ]);
  const s = { long: 0, short: 0, skip: 0, longWins: 0, shortWins: 0, skipWins: 0, total: 0 };
  for (const r of agg) { s[r._id] = r.total; s[`${r._id}Wins`] = r.wins; }
  s.total = s.long + s.short + s.skip;
  return s;
}

async function getFriendsDailyResults(userId, date) {
  const friendships = await Friendship.find({
    $or: [{ requester: userId }, { recipient: userId }], status: 'accepted',
  });
  if (!friendships.length) return [];
  const uid = userId.toString();
  const friendIds = friendships.map(f => f.requester.toString() === uid ? f.recipient : f.requester);
  const [users, results] = await Promise.all([
    User.find({ _id: { $in: friendIds } }).select('username avatar customAvatar'),
    DailyResult.find({ userId: { $in: friendIds }, date }),
  ]);
  const rmap = new Map(results.map(r => [r.userId.toString(), r]));
  return users
    .filter(u => rmap.has(u._id.toString()))
    .map(u => {
      const r = rmap.get(u._id.toString());
      return { username: u.username, avatar: u.avatar || null, customAvatar: u.customAvatar || null, choice: r.choice, win: r.win };
    });
}

app.get('/daily', async (req, res) => {
  try {
    const challenge = await getDailyChallenge();
    res.json({
      date:     challenge.date,
      asset:    challenge.asset,
      interval: challenge.interval,
      visible:  challenge.visible,
    });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

// Helper shared by /daily/submit and /daily/complete
function buildLastPlayedAsDate() {
  return {
    $cond: {
      if: { $eq: [{ $type: '$lastPlayed' }, 'date'] },
      then: '$lastPlayed',
      else: {
        $cond: {
          if: { $ne: [{ $ifNull: ['$lastPlayed', null] }, null] },
          then: { $dateFromString: { dateString: '$lastPlayed', onError: null, onNull: null } },
          else: null,
        },
      },
    },
  };
}

// Server-side daily result calculation — used by /daily/submit
function calcDailyResult(challenge, choice) {
  const { visible, future } = challenge;
  const lastClose  = visible[visible.length - 1].close;
  const lastFuture = future[future.length - 1].close;
  const pctMove    = (lastFuture - lastClose) / lastClose * 100;
  const direction  = pctMove > 0.1 ? 'up' : pctMove < -0.1 ? 'down' : 'flat';
  const win        = (choice === 'long'  && direction === 'up')
                  || (choice === 'short' && direction === 'down')
                  || (choice === 'skip'  && direction === 'flat');
  return { direction, pctMove, win };
}

app.post('/daily/submit', async (req, res) => {
  const { choice } = req.body;
  if (!['long', 'short', 'skip'].includes(choice)) {
    return res.status(400).json({ error: 'invalid_choice' });
  }
  try {
    const challenge              = await getDailyChallenge();
    const { direction, pctMove, win } = calcDailyResult(challenge, choice);
    const xpEarned               = win ? 15 : 0;
    const dailyResult            = {
      date: challenge.date, win, choice, direction, pctMove,
      asset: challenge.asset, interval: challenge.interval,
    };

    const decoded = verifyToken(req);
    if (!decoded) {
      const stats = await getDailyStats(challenge.date).catch(() => null);
      return res.json({ future: challenge.future, direction, pctMove, win, xpEarned, anonymous: true, stats });
    }

    const startOfToday = new Date();
    startOfToday.setUTCHours(0, 0, 0, 0);
    const startOfYesterday = new Date(startOfToday);
    startOfYesterday.setUTCDate(startOfYesterday.getUTCDate() - 1);
    const todayStr         = startOfToday.toISOString().slice(0, 10);
    const lastPlayedAsDate = buildLastPlayedAsDate();

    const updatedUser = await User.findOneAndUpdate(
      {
        _id: decoded.id,
        $or: [
          { lastPlayed: { $exists: false } },
          { lastPlayed: null },
          { lastPlayed: { $type: 'string', $lt: todayStr } },
          { lastPlayed: { $type: 'date',   $lt: startOfToday } },
        ],
      },
      [
        {
          $set: {
            lastPlayed: todayStr,
            dailyStreak: {
              $cond: {
                if: {
                  $and: [
                    { $ne: [{ $ifNull: ['$lastPlayed', null] }, null] },
                    { $gte: [lastPlayedAsDate, startOfYesterday] },
                  ],
                },
                then: { $add: ['$dailyStreak', 1] },
                else: 1,
              },
            },
            streakBeforeLoss: {
              $cond: {
                if: {
                  $and: [
                    { $gt: ['$dailyStreak', 1] },
                    {
                      $or: [
                        { $eq: [{ $ifNull: ['$lastPlayed', null] }, null] },
                        { $lt: [lastPlayedAsDate, startOfYesterday] },
                      ],
                    },
                  ],
                },
                then: '$dailyStreak',
                else: { $ifNull: ['$streakBeforeLoss', 0] },
              },
            },
            dailyResult,
          },
        },
      ],
      { new: true, updatePipeline: true }
    );

    if (!updatedUser) {
      const user = await User.findById(decoded.id).select('dailyStreak lastPlayed');
      return res.json({ alreadyPlayed: true, dailyStreak: user?.dailyStreak || 0 });
    }

    if (xpEarned > 0) {
      await User.findByIdAndUpdate(decoded.id, { $inc: { xp: xpEarned } });
    }

    const bpProgress = await processDailyBpProgress(decoded.id, { newStreak: updatedUser.dailyStreak }).catch(() => null);

    // Record in DailyResult — unique index prevents double-write on race
    await DailyResult.updateOne(
      { userId: decoded.id, date: todayStr },
      { $setOnInsert: { choice, win } },
      { upsert: true }
    ).catch(() => {});

    const [stats, friends] = await Promise.all([
      getDailyStats(todayStr),
      getFriendsDailyResults(decoded.id, todayStr),
    ]).catch(() => [null, null]);

    return res.json({
      future:      challenge.future,
      direction,
      pctMove,
      win,
      xpEarned,
      dailyStreak: updatedUser.dailyStreak,
      lastPlayed:  updatedUser.lastPlayed,
      bpProgress,
      stats,
      friends,
    });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/daily/stats', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const todayStr = new Date().toISOString().slice(0, 10);
    const played = await DailyResult.findOne({ userId: decoded.id, date: todayStr });
    if (!played) return res.status(403).json({ error: 'not_played_today' });
    const [stats, friends] = await Promise.all([
      getDailyStats(todayStr),
      getFriendsDailyResults(decoded.id, todayStr),
    ]);
    res.json({ stats, friends });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.get('/daily/calendar', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  const { month } = req.query;
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: 'invalid_month' });
  try {
    const results = await DailyResult.find({
      userId: decoded.id,
      date: { $gte: `${month}-01`, $lte: `${month}-31` },
    }).select('date win -_id');
    res.json(results.map(r => ({ date: r.date, win: r.win })));
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

// ── Tournament routes ─────────────────────────────────────────────
const ASSETS = [
  { name: 'BTC/USD',  source: 'kraken', symbol: 'XBTUSD',   interval: '15m' },
  { name: 'ETH/USD',  source: 'kraken', symbol: 'ETHUSD',   interval: '15m' },
  { name: 'SOL/USD',  source: 'kraken', symbol: 'SOLUSD',   interval: '15m' },
  { name: 'XRP/USD',  source: 'kraken', symbol: 'XRPUSD',   interval: '15m' },
  { name: 'DOGE/USD', source: 'kraken', symbol: 'DOGEUSD',  interval: '15m' },
  { name: 'LINK/USD', source: 'kraken', symbol: 'LINKUSD',  interval: '15m' },
  { name: 'AVAX/USD', source: 'kraken', symbol: 'AVAXUSD',  interval: '15m' },
  { name: 'ADA/USD',  source: 'kraken', symbol: 'ADAUSD',   interval: '15m' },
  { name: 'DOT/USD',  source: 'kraken', symbol: 'DOTUSD',   interval: '15m' },
  { name: 'EUR/USD',  source: 'yahoo',  symbol: 'EURUSD=X', interval: '1h'  },
  { name: 'GBP/USD',  source: 'yahoo',  symbol: 'GBPUSD=X', interval: '1h'  },
  { name: 'USD/JPY',  source: 'yahoo',  symbol: 'JPY=X',    interval: '1h'  },
  { name: 'AUD/USD',  source: 'yahoo',  symbol: 'AUDUSD=X', interval: '1h'  },
];

// ── Classic / Survival server-side rounds ─────────────────────────────────────
// Mirrors client assets.js but uses server-side symbols (same as CANDLES_SYMBOL_MAP).
// Source 'kraken' → fetchKrakenCandles; source 'yahoo' → fetchYahooCandles.
// Shares the cv2: Redis cache with the /candles endpoint to avoid redundant fetches.
const CLASSIC_ASSETS = [
  // Crypto
  { name: 'BTC/USD',  source: 'kraken', symbol: 'BTCUSD',   interval: '15m', cat: 'crypto'      },
  { name: 'ETH/USD',  source: 'kraken', symbol: 'ETHUSD',   interval: '15m', cat: 'crypto'      },
  { name: 'SOL/USD',  source: 'kraken', symbol: 'SOLUSD',   interval: '15m', cat: 'crypto'      },
  { name: 'XRP/USD',  source: 'kraken', symbol: 'XRPUSD',   interval: '15m', cat: 'crypto'      },
  { name: 'DOGE/USD', source: 'kraken', symbol: 'DOGEUSD',  interval: '15m', cat: 'crypto'      },
  { name: 'LINK/USD', source: 'kraken', symbol: 'LINKUSD',  interval: '15m', cat: 'crypto'      },
  { name: 'AVAX/USD', source: 'kraken', symbol: 'AVAXUSD',  interval: '15m', cat: 'crypto'      },
  { name: 'ADA/USD',  source: 'kraken', symbol: 'ADAUSD',   interval: '15m', cat: 'crypto'      },
  { name: 'DOT/USD',  source: 'kraken', symbol: 'DOTUSD',   interval: '15m', cat: 'crypto'      },
  // Forex
  { name: 'EUR/USD',  source: 'yahoo',  symbol: 'EURUSD=X', interval: '1h',  cat: 'forex'       },
  { name: 'GBP/USD',  source: 'yahoo',  symbol: 'GBPUSD=X', interval: '1h',  cat: 'forex'       },
  { name: 'USD/JPY',  source: 'yahoo',  symbol: 'JPY=X',    interval: '1h',  cat: 'forex'       },
  { name: 'USD/CHF',  source: 'yahoo',  symbol: 'CHF=X',    interval: '1h',  cat: 'forex'       },
  { name: 'AUD/USD',  source: 'yahoo',  symbol: 'AUDUSD=X', interval: '1h',  cat: 'forex'       },
  { name: 'USD/CAD',  source: 'yahoo',  symbol: 'CAD=X',    interval: '1h',  cat: 'forex'       },
  // Indices
  { name: 'S&P 500',  source: 'yahoo',  symbol: '^GSPC',    interval: '1h',  cat: 'indices'     },
  { name: 'NASDAQ',   source: 'yahoo',  symbol: '^IXIC',    interval: '1h',  cat: 'indices'     },
  { name: 'DOW',      source: 'yahoo',  symbol: '^DJI',     interval: '1h',  cat: 'indices'     },
  { name: 'GER40',    source: 'yahoo',  symbol: '^GDAXI',   interval: '1h',  cat: 'indices'     },
  { name: 'UK100',    source: 'yahoo',  symbol: '^FTSE',    interval: '1h',  cat: 'indices'     },
  { name: 'JPN225',   source: 'yahoo',  symbol: '^N225',    interval: '1h',  cat: 'indices'     },
  // Commodities
  { name: 'GOLD',     source: 'yahoo',  symbol: 'GC=F',     interval: '1h',  cat: 'commodities' },
  { name: 'SILVER',   source: 'yahoo',  symbol: 'SI=F',     interval: '1h',  cat: 'commodities' },
  { name: 'OIL/USD',  source: 'yahoo',  symbol: 'CL=F',     interval: '1h',  cat: 'commodities' },
  { name: 'NGAS',     source: 'yahoo',  symbol: 'NG=F',     interval: '1h',  cat: 'commodities' },
  { name: 'COPPER',   source: 'yahoo',  symbol: 'HG=F',     interval: '1h',  cat: 'commodities' },
  // Stocks
  { name: 'AAPL',     source: 'yahoo',  symbol: 'AAPL',     interval: '1d',  cat: 'stocks'      },
  { name: 'TSLA',     source: 'yahoo',  symbol: 'TSLA',     interval: '1d',  cat: 'stocks'      },
  { name: 'MSFT',     source: 'yahoo',  symbol: 'MSFT',     interval: '1d',  cat: 'stocks'      },
  { name: 'AMZN',     source: 'yahoo',  symbol: 'AMZN',     interval: '1d',  cat: 'stocks'      },
  { name: 'GOOGL',    source: 'yahoo',  symbol: 'GOOGL',    interval: '1d',  cat: 'stocks'      },
  { name: 'META',     source: 'yahoo',  symbol: 'META',     interval: '1d',  cat: 'stocks'      },
  { name: 'NVDA',     source: 'yahoo',  symbol: 'NVDA',     interval: '1d',  cat: 'stocks'      },
];

// Fetches candles for a Classic/Survival round, sharing the cv2: cache with /candles.
async function fetchCandlesForRound(asset) {
  const interval = asset.interval || '1h';
  const cacheKey = `cv2:${asset.symbol}:${interval}`;
  const ttl      = CANDLES_TTL[interval] || 600;
  return cachedFetch(cacheKey, ttl, async () => {
    if (asset.source === 'kraken') {
      const raw = await fetchKrakenCandles(asset.symbol, interval);
      return clipAnomalousWicks(raw);
    } else {
      const raw = await fetchYahooCandles(asset.symbol, interval);
      return clipAnomalousWicks(raw);
    }
  });
}

function getWeekId() {
  const now    = new Date();
  const day    = now.getUTCDay();
  const diff   = (day === 0) ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setUTCDate(now.getUTCDate() + diff);
  const year  = monday.getUTCFullYear();
  const start = new Date(Date.UTC(year, 0, 1));
  const week  = Math.ceil(((monday - start) / 86400000 + start.getUTCDay() + 1) / 7);
  return `${year}-W${String(week).padStart(2, '00')}`;
}

async function ensureWeeklyTournament() {
  const weekId   = getWeekId();
  const existing = await Tournament.findOne({ weekId });
  if (existing) return { tournament: existing, created: false };
  const shuffled         = [...ASSETS].sort(() => Math.random() - 0.5).slice(0, 10);
  const tournamentAssets = shuffled.map(a => ({ ...a, interval: '1h' }));
  const tournament       = await Tournament.create({ weekId, assets: tournamentAssets });
  return { tournament, created: true };
}

app.get('/tournament', async (req, res) => {
  try {
    const { tournament } = await ensureWeeklyTournament();
    const rounds = [];
    for (const asset of tournament.assets) {
      try {
        const candles      = await fetchCandles({ ...asset, interval: '1h' });
        const cleanCandles = candles.filter(c => c && c.open > 0 && c.high > 0 && c.low > 0 && c.close > 0);
        if (cleanCandles.length < 100) continue;
        const win = randomWindow(cleanCandles);
        rounds.push({ asset: asset.name, interval: '1h', visible: win.visible, future: win.future });
      } catch (e) { console.log('Tournament fetch error:', e.message); }
    }
    res.json({ weekId: tournament.weekId, rounds });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/tournament/leaderboard', async (req, res) => {
  try {
    const weekId = getWeekId();
    const scores = await Score.find({ weekId }).sort({ score: -1 }).limit(100)
      .populate('userId', 'username name avatar customAvatar activeCosmetics battlePassMechanics');

    // Resolve caller identity from token (optional — no auth required for this endpoint)
    let callerId = null;
    try {
      const auth = req.headers.authorization;
      if (auth) callerId = String(jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET).id);
    } catch (_) {}

    const allScores = scores.map(s => {
      const ownerId = String(s.userId?._id || s.userId || '');
      return {
        _id:             String(s._id),
        name:            s.userId?.username ? `@${s.userId.username}` : (s.name || s.userId?.name || '—'),
        username:        s.userId?.username || s.username || null,
        avatar:          s.userId?.avatar   || s.avatar   || null,
        customAvatar:    s.userId?.customAvatar || null,
        activeCosmetics: s.userId?.activeCosmetics || {},
        hasVerifiedBadge: s.userId?.battlePassMechanics?.includes('mechanic_verified_badge') || false,
        score:           s.score,
        isMe:            callerId ? callerId === ownerId : false,
        // ownerId kept in-memory only for userPosition lookup — not sent to client
        _ownerId:        ownerId,
      };
    });

    const top10 = allScores.slice(0, 10).map(({ _ownerId, ...pub }) => pub);
    let userPosition = null;
    if (callerId) {
      const idx = allScores.findIndex(s => s._ownerId === callerId);
      if (idx >= 10) {
        const { _ownerId, ...u } = allScores[idx];
        userPosition = { rank: idx + 1, score: u.score, name: u.name, username: u.username, avatar: u.avatar, customAvatar: u.customAvatar, activeCosmetics: u.activeCosmetics, hasVerifiedBadge: u.hasVerifiedBadge || false, isMe: true };
      }
    }
    res.json({ weekId, scores: top10, userPosition });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/tournament/score', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded  = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const user     = await User.findById(decoded.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const weekId   = getWeekId();
    const existing = await Score.findOne({ weekId, userId: user._id });
    if (existing) return res.status(400).json({ error: 'Already played this week' });

    const { cosmeticAvatar } = req.body;

    const session = await TournamentSession.findOne({ weekId, userId: user._id });
    if (!session || !session.history || session.history.length === 0) return res.status(400).json({ error: 'No session found' });
    if (session.history.length > TOTAL_ROUNDS) return res.status(400).json({ error: 'Invalid session' });
    if (session.currentRound < TOTAL_ROUNDS) return res.status(400).json({ error: 'Tournament not completed' });

    let calculatedScore = 0;
    for (const round of session.history) {
      if (round.win && round.choice === 'skip') calculatedScore += 50;
      else if (round.win) calculatedScore += 100;
    }

    await Score.create({ weekId, userId: user._id, name: user.username || user.name, username: user.username || null, avatar: user.avatar, score: calculatedScore, rounds: session.history, cosmeticAvatar: cosmeticAvatar || null });
    await TournamentSession.findOneAndUpdate({ weekId, userId: user._id }, { completed: true });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/tournament/played', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(200).json({ played: false });
  try {
    const decoded  = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const weekId   = getWeekId();
    const existing = await Score.findOne({ weekId, userId: decoded.id });
    res.json({ played: !!existing, score: existing?.score });
  } catch {
    res.json({ played: false });
  }
});

app.get('/tournament/session', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const weekId  = getWeekId();

    let session = await TournamentSession.findOne({ weekId, userId: decoded.id });
    if (!session) {
      const { tournament } = await ensureWeeklyTournament();
      const rounds = [];
      for (const asset of tournament.assets) {
        try {
          const candles      = await fetchCandles({ ...asset, interval: '1h' });
          const cleanCandles = candles.filter(c => c && c.open > 0 && c.high > 0 && c.low > 0 && c.close > 0);
          if (cleanCandles.length < 100) continue;
          const win = randomWindow(cleanCandles);
          rounds.push({ asset: asset.name, interval: '1h', visible: win.visible, future: win.future });
        } catch (e) { console.log('Tournament session fetch error:', e.message); }
      }
      session = await TournamentSession.create({ weekId, userId: decoded.id, rounds, currentRound: 0, score: 0, history: [] });
    }

    res.json({
      weekId:       session.weekId,
      rounds:       session.rounds.map(r => ({ asset: r.asset, interval: r.interval, visible: r.visible })),
      currentRound: session.currentRound,
      score:        session.score,
      history:      session.history,
      completed:    session.completed,
    });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/tournament/progress', (req, res) => {
  res.status(410).json({ error: 'Gone — use /tournament/progress/round' });
});

app.post('/tournament/progress/round', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const weekId  = getWeekId();
    const { roundIndex, choice } = req.body;

    const session = await TournamentSession.findOne({ weekId, userId: decoded.id });
    if (!session) return res.status(404).json({ error: 'Session not found' });

    if (roundIndex < session.currentRound) return res.json({ alreadyPlayed: true });

    const roundData = session.rounds[roundIndex];
    if (!roundData) return res.status(400).json({ error: 'Invalid round' });

    const visible    = roundData.visible;
    const future     = roundData.future;
    const lastClose  = visible[visible.length - 1].close;
    const lastFuture = future[future.length - 1].close;
    const pctMove    = (lastFuture - lastClose) / lastClose * 100;
    const direction  = pctMove > 0.1 ? 'up' : pctMove < -0.1 ? 'down' : 'flat';
    const win = (choice === 'long'  && direction === 'up')
             || (choice === 'short' && direction === 'down')
             || (choice === 'skip'  && direction === 'flat');
    const pts = win && choice !== 'skip' ? 100 : win && choice === 'skip' ? 50 : 0;

    const newHistory = [...session.history, { choice, win, pts }];
    const newScore   = session.score + pts;

    await TournamentSession.findOneAndUpdate(
      { weekId, userId: decoded.id },
      { currentRound: roundIndex + 1, score: newScore, history: newHistory },
    );

    res.json({ ok: true, win, pts, pctMove, direction, future: roundData.future });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

// ── Async duel routes ─────────────────────────────────────────────
app.post('/arena/async/create', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const user    = await User.findById(decoded.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const challengerName = req.body.name || user.username || user.name;

    const recentCutoff = new Date(Date.now() - 60 * 1000);
    const existing = await AsyncDuel.findOne({
      'challenger.userId': user._id,
      status: 'waiting_challenger',
      createdAt: { $gte: recentCutoff },
    });
    if (existing) {
      return res.json({ code: existing.code, charts: existing.charts, challengerName });
    }

    const shuffled = [...ASSETS].sort(() => Math.random() - 0.5);
    const charts   = [];
    for (const asset of shuffled) {
      if (charts.length >= 10) break;
      try {
        const candles      = await fetchCandles({ ...asset, interval: '1h' });
        const cleanCandles = candles.filter(c => c && c.open > 0 && c.high > 0 && c.low > 0 && c.close > 0);
        if (cleanCandles.length < 100) continue;
        const win = randomWindow(cleanCandles);
        charts.push({ asset: asset.name, interval: '1h', visible: win.visible, future: win.future });
      } catch (e) { console.log('Async duel chart error:', e.message); }
    }
    if (charts.length < 10) return res.status(500).json({ error: 'Failed to generate charts' });

    let code, attempts = 0;
    do {
      code = Array.from({ length: 4 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)]).join('');
      attempts++;
    } while (attempts < 10 && await AsyncDuel.findOne({ code }));

    const now       = new Date();
    const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const duel      = await AsyncDuel.create({
      code, charts,
      challenger: { userId: user._id, name: challengerName },
      status: 'waiting_challenger',
      createdAt: now, expiresAt,
    });
    res.json({ code: duel.code, charts: duel.charts, challengerName });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/arena/async/my-duels', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const uid     = decoded.id;
    const duels   = await AsyncDuel.find({
      $or: [{ 'challenger.userId': uid }, { 'rival.userId': uid }],
    }).sort({ createdAt: -1 }).limit(10);

    const now = Date.now();
    const result = duels.map(d => {
      const isChallenger  = String(d.challenger.userId) === String(uid);
      const status        = d.status === 'waiting_rival' && new Date(d.expiresAt) < now ? 'expired' : d.status;
      const myScore       = isChallenger ? d.challenger.score : d.rival.score;
      const oppScore      = isChallenger ? d.rival.score       : d.challenger.score;
      const oppName       = isChallenger ? d.rival.name        : d.challenger.name;
      const myCorrect     = Number.isFinite(myScore)  ? Math.round(myScore  / 100) : null;
      const oppCorrect    = Number.isFinite(oppScore) ? Math.round(oppScore / 100) : null;
      const hoursLeft     = Math.max(0, Math.floor((new Date(d.expiresAt) - now) / 3600000));
      return {
        code:        d.code,
        status,
        isChallenger,
        myCorrect,
        oppCorrect,
        oppName,
        hoursLeft,
        expiresAt:   d.expiresAt,
        createdAt:   d.createdAt,
      };
    });
    res.json({ duels: result });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/arena/async/:code', async (req, res) => {
  try {
    const duel = await AsyncDuel.findOne({ code: req.params.code.toUpperCase() });
    if (!duel) return res.status(404).json({ error: 'Duel not found' });
    if (duel.status === 'waiting_rival' && new Date() > duel.expiresAt) {
      await AsyncDuel.findByIdAndUpdate(duel._id, { status: 'expired' });
      return res.json({ duel: { code: duel.code, status: 'expired', challenger: { name: duel.challenger.name }, rival: { name: '' }, charts: [], expiresAt: duel.expiresAt } });
    }
    const completed = duel.status === 'completed';
    res.json({
      duel: {
        code:             duel.code,
        status:           duel.status,
        charts:           duel.charts,
        challengerUserId: String(duel.challenger.userId || ''),
        challenger: { name: duel.challenger.name, score: completed ? duel.challenger.score : null, answers: completed ? duel.challenger.answers : [] },
        rival:      { name: duel.rival.name,       score: completed ? duel.rival.score       : null, answers: completed ? duel.rival.answers       : [] },
        expiresAt:  duel.expiresAt,
        createdAt:  duel.createdAt,
      },
    });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/arena/async/:code/submit', async (req, res) => {
  try {
    const code = req.params.code.toUpperCase();
    const duel = await AsyncDuel.findOne({ code });
    if (!duel) return res.status(404).json({ error: 'Duel not found' });
    const { name, answers, score, role } = req.body;
    let userId = null;
    const auth = req.headers.authorization;
    if (auth) { try { userId = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET).id; } catch {} }

    if (role === 'challenger') {
      if (!userId) return res.status(401).json({ error: 'Authentication required' });
      if (!duel.challenger.userId || userId !== duel.challenger.userId.toString()) return res.status(403).json({ error: 'Forbidden' });
      if (duel.status !== 'waiting_challenger') return res.status(400).json({ error: 'Already submitted' });

      const serverScore = duel.charts.reduce((total, chart, i) => {
        const choice = answers?.[i]?.choice;
        if (!choice) return total;
        const lastClose  = chart.visible[chart.visible.length - 1].close;
        const lastFuture = chart.future[chart.future.length - 1].close;
        const pctMove    = (lastFuture - lastClose) / lastClose * 100;
        const direction  = pctMove > 0.1 ? 'up' : pctMove < -0.1 ? 'down' : 'flat';
        const win = (choice === 'long' && direction === 'up') || (choice === 'short' && direction === 'down') || (choice === 'skip' && direction === 'flat');
        return total + (win && choice !== 'skip' ? 100 : win && choice === 'skip' ? 50 : 0);
      }, 0);

      const safeAnswers = (answers || []).map((a, i) => {
        const chart      = duel.charts[i];
        const choice     = ['long', 'short', 'skip'].includes(a?.choice) ? a.choice : 'skip';
        const lastClose  = chart.visible[chart.visible.length - 1].close;
        const lastFuture = chart.future[chart.future.length - 1].close;
        const pctMove    = (lastFuture - lastClose) / lastClose * 100;
        const direction  = pctMove > 0.1 ? 'up' : pctMove < -0.1 ? 'down' : 'flat';
        const win = (choice === 'long' && direction === 'up') || (choice === 'short' && direction === 'down') || (choice === 'skip' && direction === 'flat');
        const pts = win && choice !== 'skip' ? 100 : win && choice === 'skip' ? 50 : 0;
        return { choice, win, pts, direction, pctMove: +pctMove.toFixed(2) };
      });

      await AsyncDuel.findByIdAndUpdate(duel._id, { 'challenger.answers': safeAnswers, 'challenger.score': serverScore, 'challenger.completedAt': new Date(), status: 'waiting_rival' });
    } else {
      if (duel.status !== 'waiting_rival') return res.status(400).json({ error: 'Cannot submit now' });

      // Compute rival score server-side using the stored charts — same logic as challenger.
      const rivalServerScore = duel.charts.reduce((total, chart, i) => {
        const choice = answers?.[i]?.choice;
        if (!choice || !chart) return total;
        const lastClose  = chart.visible[chart.visible.length - 1].close;
        const lastFuture = chart.future[chart.future.length - 1].close;
        const pctMove    = (lastFuture - lastClose) / lastClose * 100;
        const direction  = pctMove > 0.1 ? 'up' : pctMove < -0.1 ? 'down' : 'flat';
        const win = (choice === 'long' && direction === 'up') || (choice === 'short' && direction === 'down') || (choice === 'skip' && direction === 'flat');
        return total + (win && choice !== 'skip' ? 100 : win && choice === 'skip' ? 50 : 0);
      }, 0);

      const safeRivalAnswers = (answers || []).map((a, i) => {
        const chart = duel.charts[i];
        if (!chart) return { choice: 'skip', win: false, pts: 0, direction: 'flat', pctMove: 0 };
        const choice     = ['long', 'short', 'skip'].includes(a?.choice) ? a.choice : 'skip';
        const lastClose  = chart.visible[chart.visible.length - 1].close;
        const lastFuture = chart.future[chart.future.length - 1].close;
        const pctMove    = (lastFuture - lastClose) / lastClose * 100;
        const direction  = pctMove > 0.1 ? 'up' : pctMove < -0.1 ? 'down' : 'flat';
        const win = (choice === 'long' && direction === 'up') || (choice === 'short' && direction === 'down') || (choice === 'skip' && direction === 'flat');
        const pts = win && choice !== 'skip' ? 100 : win && choice === 'skip' ? 50 : 0;
        return { choice, win, pts, direction, pctMove: +pctMove.toFixed(2) };
      });

      await AsyncDuel.findByIdAndUpdate(duel._id, { 'rival.name': name, 'rival.userId': userId, 'rival.answers': safeRivalAnswers, 'rival.score': rivalServerScore, 'rival.completedAt': new Date(), status: 'completed' });
    }
    const updated = await AsyncDuel.findOne({ code });
    // 5D: award arena win BP progress when async duel completes.
    // NOTE: rival score is client-submitted (not server-computed) — existing behaviour.
    if (updated.status === 'completed') {
      const cScore = updated.challenger.score ?? 0;
      const rScore = updated.rival.score       ?? 0;
      if (cScore !== rScore) {
        const winnerId = cScore > rScore ? updated.challenger.userId : updated.rival.userId;
        if (winnerId) processArenaWinBpProgress(String(winnerId)).catch(() => {});
      }
    }
    res.json({ ok: true, duel: {
      code: updated.code, status: updated.status, charts: updated.charts,
      challenger: { name: updated.challenger.name, score: updated.challenger.score, answers: updated.challenger.answers },
      rival:      { name: updated.rival.name,       score: updated.rival.score,       answers: updated.rival.answers },
    }});
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/arena/async/:code/status', async (req, res) => {
  try {
    const duel = await AsyncDuel.findOne({ code: req.params.code.toUpperCase() });
    if (!duel) return res.status(404).json({ error: 'Not found' });
    res.json({ status: duel.status, expiresAt: duel.expiresAt });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

// ── Push routes ───────────────────────────────────────────────────
app.post('/push/subscribe', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'Unauthorized' });
  const { userId, lang, timezone, ...sub } = req.body;
  if (!sub || !sub.endpoint) return res.status(400).json({ error: 'Invalid subscription' });
  if (userId && String(userId) !== String(decoded.id)) return res.status(403).json({ error: 'Forbidden' });
  pushSubscriptions = await loadSubscriptions();
  const exists = pushSubscriptions.find(s => s.endpoint === sub.endpoint);
  if (!exists) {
    pushSubscriptions.push(sub);
    await saveSubscriptions(pushSubscriptions);
  }
  await redis.set(`push_user_sub:${decoded.id}`, JSON.stringify(sub));
  if (lang) await redis.set(`push_user_lang:${decoded.id}`, lang);
  if (timezone) await redis.set(`push_user_tz:${decoded.id}`, timezone);
  res.json({ ok: true });
});

app.post('/push/unsubscribe', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'Unauthorized' });
  const { endpoint } = req.body;
  await redis.del(`push_user_sub:${decoded.id}`);
  if (endpoint) {
    pushSubscriptions = await loadSubscriptions();
    pushSubscriptions = pushSubscriptions.filter(s => s.endpoint !== endpoint);
    await saveSubscriptions(pushSubscriptions);
  }
  res.json({ ok: true });
});

app.post('/push/send', (req, res) => {
  // Deprecated 2026-10-05: bypasaba sendPushToUser, los cron_lock y el idioma. Usar el cron de daily challenge.
  res.status(410).json({ error: 'Gone — endpoint desactivado, usar cron' });
});

app.post('/push/apns-register', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'Unauthorized' });
  const { deviceToken, lang, timezone } = req.body;
  if (!deviceToken) return res.status(400).json({ error: 'No token' });
  // Remove the token from any other userId that already holds it — one token, one user.
  const allApnsKeys = await redis.keys('apns_token:*');
  for (const k of allApnsKeys) {
    const otherId = k.replace('apns_token:', '');
    if (otherId === decoded.id) continue;
    const existing = await redis.get(k);
    if (existing === deviceToken) await redis.del(k);
  }
  await redis.set(`apns_token:${decoded.id}`, deviceToken);
  if (lang) await redis.set(`push_user_lang:${decoded.id}`, lang);
  if (timezone) await redis.set(`push_user_tz:${decoded.id}`, timezone);
  res.json({ ok: true });
});

app.get('/push/apns-token', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'Unauthorized' });
  const token = await redis.get(`apns_token:${decoded.id}`);
  res.json({ token: token || null });
});

app.post('/push/send-apns', async (req, res) => {
  const key = req.headers['x-admin-secret'];
  if (!ADMIN_SECRET || key !== ADMIN_SECRET) return res.status(403).json({ error: 'Forbidden' });
  if (!PUSH_ENABLED) { console.log('[push] PUSH_ENABLED=false — skipping /push/send-apns'); return res.status(503).json({ error: 'Push disabled in this environment' }); }

  const { title, body, userId } = req.body;

  try {
    const tokenRaw = await redis.get(`apns_token:${userId}`);
    if (!tokenRaw) return res.status(404).json({ error: 'No APNs token for user' });

    const { Notification } = require('apns2');
    const notification = new Notification(tokenRaw, {
      alert: { title: title || '⚡ Tradiko', body: body || 'Test' },
      sound: 'default',
      badge: 1,
    });

    await apnsClient.send(notification);
    res.json({ ok: true, token: tokenRaw.substring(0, 10) + '...' });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/push/prefs', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'Unauthorized' });
  const prefs = await getUserPrefs(decoded.id);
  res.json(prefs);
});

app.put('/push/prefs', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'Unauthorized' });
  const { prefs, timezone } = req.body;
  if (prefs && typeof prefs === 'object') {
    const allowed = ['newChallenge', 'streakRisk', 'marketOpen', 'marketClose', 'friendChallenge', 'leaguePosition'];
    const sanitized = {};
    for (const k of allowed) {
      if (typeof prefs[k] === 'boolean') sanitized[k] = prefs[k];
    }
    await redis.set(`push_prefs:${decoded.id}`, JSON.stringify(sanitized));
    await User.findByIdAndUpdate(decoded.id, { notifPrefs: sanitized }).catch(() => {});
  }
  if (timezone && typeof timezone === 'string') {
    await redis.set(`push_user_tz:${decoded.id}`, timezone);
    await User.findByIdAndUpdate(decoded.id, { timezone }).catch(() => {});
  }
  res.json({ ok: true });
});

app.post('/push/test', async (req, res) => {
  const key = req.headers['x-admin-secret'];
  if (!ADMIN_SECRET || key !== ADMIN_SECRET) return res.status(403).json({ error: 'Forbidden' });
  if (!PUSH_ENABLED) return res.status(503).json({ error: 'Push disabled' });
  const { userId, type } = req.body;
  if (!userId || !type) return res.status(400).json({ error: 'userId and type required' });
  const lang = await redis.get(`push_user_lang:${userId}`).catch(() => null) || 'es';
  const notif = getUserNotif(lang);
  const payloads = {
    dailyChallenge: notif.dailyChallenge,
    streakAtRisk:   notif.streakAtRisk(5),
    marketOpen:     notif.marketOpen,
    marketClose:    notif.marketClose,
  };
  const payload = payloads[type];
  if (!payload) return res.status(400).json({ error: 'unknown type. Valid: dailyChallenge, streakAtRisk, marketOpen, marketClose' });
  await sendPushToUser(userId, { ...payload, url: 'https://tradiko.dev' });
  res.json({ ok: true, type, lang });
});

// ── Candles helpers ───────────────────────────────────────────────
async function fetchCandles(asset) {
  console.log('Fetching:', asset.name, asset.source);
  const cacheKey = `candles:${asset.symbol}:${asset.interval}`;
  const ttl      = asset.interval === '15m' ? 300 : 600;

  return cachedFetch(cacheKey, ttl, async () => {
    if (asset.source === 'kraken') {
      const intervalMap = { '15m': 15, '1h': 60, '1d': 1440 };
      const minutes     = intervalMap[asset.interval] || 15;
      const url         = `https://api.kraken.com/0/public/OHLC?pair=${asset.symbol}&interval=${minutes}`;
      const res         = await fetch(url);
      const data        = await res.json();
      if (data.error && data.error.length > 0) throw new Error('Kraken error: ' + data.error[0]);
      const pair = Object.keys(data.result).find(k => k !== 'last');
      return data.result[pair].map(k => ({
        time:  k[0],
        open:  parseFloat(k[1]),
        high:  parseFloat(k[2]),
        low:   parseFloat(k[3]),
        close: parseFloat(k[4]),
      }));
    } else {
      const from   = new Date(); from.setDate(from.getDate() - 29);
      const result = await yf.chart(asset.symbol, { interval: '1h', period1: from.toISOString().split('T')[0] });
      return result.quotes
        .filter(q => q.open && q.high && q.low && q.close)
        .map(q => ({
          time:  Math.floor(new Date(q.date).getTime() / 1000),
          open:  q.open, high: q.high, low: q.low, close: q.close,
        }));
    }
  });
}

function randomWindow(candles) {
  const maxStart = Math.max(0, candles.length - 100);
  const start    = Math.floor(Math.random() * maxStart);
  return { visible: candles.slice(start, start + 80), future: candles.slice(start + 80, start + 100) };
}

// ── Socket.io ─────────────────────────────────────────────────────
const TOTAL_ROUNDS  = 10;
const rooms         = {};
const finishedRooms = {};
let   waiting       = null;
let   totalGamesPlayed = 0;

async function startRoom(socket1, socket2) {
  const shuffled = [...ASSETS].sort(() => Math.random() - 0.5);
  for (const asset of shuffled) {
    try {
      const candles = await fetchCandles(asset);
      if (!candles || candles.length < 100) continue;
      const roomId = `room_${Date.now()}`;
      const win    = randomWindow(candles);
      rooms[roomId] = {
        players:    [socket1.id, socket2.id],
        scores:     { [socket1.id]: 0, [socket2.id]: 0 },
        names:      { [socket1.id]: socket1.playerName, [socket2.id]: socket2.playerName },
        round:      1,
        choices:    {},
        allCandles: candles,
        visible:    win.visible,
        future:     win.future,
        asset,
        usedAssets: [asset.name],
      };
      socket1.join(roomId); socket2.join(roomId);
      socket1.roomId = roomId; socket2.roomId = roomId;
      const payload = { roomId, round: 1, total: TOTAL_ROUNDS, asset: asset.name, interval: asset.interval, visible: win.visible, future: win.future };
      socket1.emit('game:start', { ...payload, opponent: socket2.playerName });
      socket2.emit('game:start', { ...payload, opponent: socket1.playerName });
      totalGamesPlayed++;
      return;
    } catch (err) { console.log('Error con', asset.name, ':', err.message); }
  }
  socket1.emit('game:error', { message: 'Error al cargar datos. Intenta de nuevo.' });
  socket2.emit('game:error', { message: 'Error al cargar datos. Intenta de nuevo.' });
}

function resolveRound(roomId) {
  const room = rooms[roomId];
  if (!room) return;
  const lastClose   = room.visible[room.visible.length - 1].close;
  const lastFuture  = room.future[room.future.length - 1].close;
  const pctMove     = (lastFuture - lastClose) / lastClose * 100;
  const direction   = pctMove > 0.1 ? 'up' : pctMove < -0.1 ? 'down' : 'flat';
  const roundResult = {};
  for (const [pid, choice] of Object.entries(room.choices)) {
    const win = (choice === 'long' && direction === 'up') || (choice === 'short' && direction === 'down') || (choice === 'skip' && direction === 'flat');
    const pts = win && choice !== 'skip' ? 100 : win && choice === 'skip' ? 50 : 0;
    room.scores[pid] += pts;
    roundResult[pid]  = { choice, win, pts };
  }
  io.to(roomId).emit('game:round_result', { direction, pctMove, future: room.future, results: roundResult, scores: room.scores, names: room.names, round: room.round, total: TOTAL_ROUNDS });
  if (room.round >= TOTAL_ROUNDS) {
    setTimeout(() => {
      io.to(roomId).emit('game:over', { scores: room.scores, names: room.names });
      finishedRooms[roomId] = { ...room };
      // 5D: award arena win BP progress to the higher-scoring player.
      // Tie (s1 === s2): no winner, neither player is credited.
      const [p1, p2] = room.players;
      const s1 = room.scores[p1] ?? 0;
      const s2 = room.scores[p2] ?? 0;
      if (s1 !== s2) {
        const winnerSocketId = s1 > s2 ? p1 : p2;
        const winnerSocket   = io.sockets.sockets.get(winnerSocketId);
        if (winnerSocket?.userId) {
          console.log(`[Arena BP] Crediting arena win for userId: ${winnerSocket.userId}`);
          processArenaWinBpProgress(winnerSocket.userId)
            .then(() => { winnerSocket.emit('bp:updated'); })
            .catch(err => console.error('[Arena BP] Error crediting arena win:', err));
        } else {
          console.warn(`[Arena BP] Winner socket ${winnerSocketId} has no userId — arena win not credited`);
        }
      }
      delete rooms[roomId];
      setTimeout(() => delete finishedRooms[roomId], 120000);
    }, 3000);
    return;
  }
  room.round++;
  room.choices = {};
  const available = ASSETS.filter(a => !room.usedAssets.includes(a.name));
  if (available.length < 3) room.usedAssets = [room.asset.name];
  const pool      = ASSETS.filter(a => !room.usedAssets.includes(a.name));
  const nextAsset = pool[Math.floor(Math.random() * pool.length)];
  room.usedAssets.push(nextAsset.name);
  fetchCandles(nextAsset).then(candles => {
    const win = randomWindow(candles);
    room.visible = win.visible; room.future = win.future;
    room.asset = nextAsset; room.allCandles = candles;
    setTimeout(() => {
      io.to(roomId).emit('game:next_round', { round: room.round, total: TOTAL_ROUNDS, asset: nextAsset.name, interval: nextAsset.interval, visible: room.visible, future: room.future });
    }, 3000);
  }).catch(async (err) => {
    console.log('Error next round:', err.message, '— trying fallback');
    const fallbackPool = ASSETS.filter(a => a.name !== nextAsset.name && !room.usedAssets.includes(a.name));
    if (fallbackPool.length > 0) {
      const fallback = fallbackPool[Math.floor(Math.random() * fallbackPool.length)];
      try {
        const candles = await fetchCandles(fallback);
        const win = randomWindow(candles);
        room.visible = win.visible; room.future = win.future;
        room.asset = fallback; room.allCandles = candles;
        room.usedAssets.push(fallback.name);
        setTimeout(() => {
          io.to(roomId).emit('game:next_round', { round: room.round, total: TOTAL_ROUNDS, asset: fallback.name, interval: fallback.interval, visible: room.visible, future: room.future });
        }, 3000);
        return;
      } catch (e) { console.log('Fallback failed:', e.message); }
    }
    const win = randomWindow(room.allCandles);
    room.visible = win.visible; room.future = win.future;
    setTimeout(() => {
      io.to(roomId).emit('game:next_round', { round: room.round, total: TOTAL_ROUNDS, asset: room.asset.name, interval: room.asset.interval, visible: room.visible, future: room.future });
    }, 3000);
  });
}

const privateLobby   = {};
const userSockets    = {}; // username → socket (for challenge targeting)
const challengeRooms = {}; // roomCode → challenge state

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return privateLobby[code] ? generateCode() : code;
}

const { verifySocketToken } = require('./utils/socketAuth');

io.on('connection', (socket) => {
  console.log('Connected:', socket.id);

  socket.on('matchmaking:join', ({ name, token }) => {
    socket.playerName = name || 'Player';
    if (!socket.userId) socket.userId = verifySocketToken(token) || undefined;
    if (waiting && waiting.id !== socket.id) {
      const opponent = waiting; waiting = null;
      startRoom(opponent, socket);
    } else {
      waiting = socket;
      socket.emit('matchmaking:waiting');
    }
  });

  socket.on('game:forfeit', () => {
    if (socket.roomId && rooms[socket.roomId]) {
      const room     = rooms[socket.roomId];
      const winnerId = room.players.find(id => id !== socket.id);
      io.to(socket.roomId).emit('game:opponent_forfeited', { winner: room.names[winnerId] });
      delete rooms[socket.roomId];
    }
  });

  socket.on('game:choice', ({ choice }) => {
    const room = rooms[socket.roomId];
    if (!room) return;
    room.choices[socket.id] = choice;
    socket.to(socket.roomId).emit('game:opponent_chose');
    if (Object.keys(room.choices).length === 2) resolveRound(socket.roomId);
  });

  socket.on('chat:message', ({ msg }) => {
    if (socket.roomId && rooms[socket.roomId])
      socket.to(socket.roomId).emit('chat:message', { msg, from: socket.playerName });
  });

  socket.on('room:create', ({ name, token }) => {
    socket.playerName = name || 'Player';
    if (!socket.userId) socket.userId = verifySocketToken(token) || undefined;
    const code = generateCode();
    privateLobby[code] = { host: socket, name };
    socket.roomCode = code;
    socket.emit('room:created', { code });
  });

  socket.on('room:join', ({ name, code, token }) => {
    socket.playerName = name || 'Player';
    if (!socket.userId) socket.userId = verifySocketToken(token) || undefined;
    const lobby = privateLobby[code.toUpperCase()];
    if (!lobby) { socket.emit('room:error', { message: 'Sala no encontrada' }); return; }
    if (!lobby.host.connected) { socket.emit('room:error', { message: 'El host se desconectó' }); delete privateLobby[code]; return; }
    delete privateLobby[code];
    startRoom(lobby.host, socket);
  });

  socket.on('room:cancel', () => {
    if (socket.roomCode && privateLobby[socket.roomCode]) {
      delete privateLobby[socket.roomCode];
      socket.roomCode = null;
    }
  });

  socket.on('rematch:request', () => {
    const roomId = socket.roomId;
    if (!roomId) return;
    socket.to(roomId).emit('rematch:requested');
  });

  socket.on('rematch:accept', () => {
    const roomId = socket.roomId;
    if (!roomId) return;
    io.to(roomId).emit('rematch:countdown');
    setTimeout(async () => {
      const room = finishedRooms[roomId] || rooms[roomId];
      if (!room) return;
      const shuffled = [...ASSETS].sort(() => Math.random() - 0.5);
      for (const asset of shuffled) {
        try {
          const candles = await fetchCandles(asset);
          if (!candles || candles.length < 100) continue;
          const win = randomWindow(candles);
          rooms[roomId] = {
            players:    room.players,
            scores:     { [room.players[0]]: 0, [room.players[1]]: 0 },
            names:      room.names,
            round:      1,
            choices:    {},
            allCandles: candles,
            visible:    win.visible,
            future:     win.future,
            asset,
            usedAssets: [asset.name],
          };
          delete finishedRooms[roomId];
          const [id1, id2] = room.players;
          const payload = { roomId, round: 1, total: TOTAL_ROUNDS, asset: asset.name, interval: asset.interval, visible: win.visible, future: win.future };
          io.to(id1).emit('game:start', { ...payload, opponent: room.names[id2] });
          io.to(id2).emit('game:start', { ...payload, opponent: room.names[id1] });
          totalGamesPlayed++;
          return;
        } catch (err) { console.log('Rematch error:', err.message); }
      }
    }, 10000);
  });

  // ── Challenge system ────────────────────────────────────────────────
  socket.on('user:register', async ({ username, token }) => {
    if (!username || !token) return;
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      const user = await User.findById(decoded.id).select('username');
      if (!user || user.username !== username) return;
      socket.username = username;
      socket.userId   = decoded.id;
      userSockets[username] = socket;
    } catch {}
  });

  socket.on('friend:challenge', ({ targetUsername }) => {
    const challengerUsername = socket.username;
    if (!challengerUsername || !targetUsername) return;
    const targetSocket = userSockets[targetUsername];
    if (!targetSocket?.connected) {
      socket.emit('friend:challenge:expired');
      return;
    }
    const code = generateCode();
    const timeoutId = setTimeout(() => {
      if (challengeRooms[code]) {
        socket.emit('friend:challenge:expired');
        delete challengeRooms[code];
      }
    }, 30000);
    challengeRooms[code] = { challengerSocketId: socket.id, challengerUsername, targetUsername, timeoutId };
    targetSocket.emit('friend:challenged', { challengerUsername, roomCode: code });
  });

  socket.on('friend:challenge:accept', ({ roomCode }) => {
    const challenge = challengeRooms[roomCode];
    if (!challenge) return;
    clearTimeout(challenge.timeoutId);
    challengeRooms[roomCode] = { ...challenge, accepted: true };
    socket.emit('friend:challenge:ready', { roomCode });
    io.to(challenge.challengerSocketId).emit('friend:challenge:ready', { roomCode });
  });

  socket.on('friend:challenge:reject', ({ roomCode }) => {
    const challenge = challengeRooms[roomCode];
    if (!challenge) return;
    clearTimeout(challenge.timeoutId);
    io.to(challenge.challengerSocketId).emit('friend:challenge:rejected');
    delete challengeRooms[roomCode];
  });

  socket.on('challenge:join', ({ name, code, token }) => {
    socket.playerName = name || 'Player';
    if (!socket.userId) socket.userId = verifySocketToken(token) || undefined;
    const challenge = challengeRooms[code];
    if (!challenge?.accepted) {
      socket.emit('room:error', { message: 'Reto no encontrado o expirado' });
      return;
    }
    if (!challenge.waitingSocket) {
      const cleanupId = setTimeout(() => { delete challengeRooms[code]; }, 60000);
      challengeRooms[code] = { ...challenge, waitingSocket: socket, cleanupId };
    } else {
      clearTimeout(challenge.cleanupId);
      const host = challenge.waitingSocket;
      delete challengeRooms[code];
      startRoom(host, socket);
    }
  });

  socket.on('disconnect', () => {
    if (socket.username && userSockets[socket.username] === socket) delete userSockets[socket.username];
    for (const [code, ch] of Object.entries(challengeRooms)) {
      if (ch.challengerSocketId === socket.id || ch.waitingSocket?.id === socket.id) {
        clearTimeout(ch.timeoutId);
        clearTimeout(ch.cleanupId);
        delete challengeRooms[code];
      }
    }
    if (socket.roomCode && privateLobby[socket.roomCode]) delete privateLobby[socket.roomCode];
    if (socket.roomId && rooms[socket.roomId]) {
      socket.to(socket.roomId).emit('game:opponent_disconnected');
      delete rooms[socket.roomId];
    }
    if (waiting?.id === socket.id) waiting = null;
    console.log('Disconnected:', socket.id);
  });
});
// Precargar precios cada 5 minutos
async function warmPriceCache() {
  console.log('Warming price cache...');
  for (let i = 0; i < PORTFOLIO_ASSETS.length; i += 5) {
    const batch = PORTFOLIO_ASSETS.slice(i, i + 5);
    await Promise.all(batch.map(a => getPrice(a).catch(() => null)));
    if (i + 5 < PORTFOLIO_ASSETS.length) {
      await new Promise(r => setTimeout(r, 1200));
    }
  }
  console.log('Price cache warmed');
}

// Ejecutar al arrancar y cada 5 minutos
warmPriceCache();
cron.schedule('*/5 * * * *', warmPriceCache);

if (PUSH_ENABLED) {
// ── Price alerts cron (every 15 min) ──────────────────────────────
cron.schedule('*/15 * * * *', async () => {
  try {
    const alerts = await PriceAlert.find({ triggered: false });
    if (!alerts.length) return;
    for (const alert of alerts) {
      try {
        const cached = await redis.get(`price_v2:${alert.ticker}`);
        if (!cached) continue;
        const priceData    = typeof cached === 'string' ? JSON.parse(cached) : cached;
        const currentPrice = priceData.price;
        const hit =
          (alert.condition === 'above' && currentPrice >= alert.targetPrice) ||
          (alert.condition === 'below' && currentPrice <= alert.targetPrice);
        if (!hit) continue;
        await PriceAlert.findByIdAndUpdate(alert._id, { triggered: true });
        const emoji = alert.condition === 'above' ? '📈' : '📉';
        const dir   = alert.condition === 'above' ? 'subido a' : 'bajado a';
        await sendPushToUser(alert.userId, {
          title: `${emoji} Alerta: ${alert.ticker}`,
          body:  `${alert.ticker} ha ${dir} $${currentPrice.toFixed(2)} (objetivo: $${alert.targetPrice})`,
          url:   'https://tradiko.dev',
        });
      } catch (e) {
        console.error('Alert check error:', e.message);
      }
    }
  } catch (e) {
    console.error('Alerts cron error:', e.message);
  }
});

// ── Cron ──────────────────────────────────────────────────────────
cron.schedule('0 9 * * *', async () => {
  console.log(`[daily-challenge-cron] START ${new Date().toISOString()} pid=${process.pid} replica=${process.env.RAILWAY_REPLICA_ID || 'none'} deploy=${process.env.RAILWAY_DEPLOYMENT_ID || 'none'}`);
  const lockDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
  const lockKey  = `cron_lock:dailyChallenge:${lockDate}`;
  const acquired = await redis.set(lockKey, '1', { nx: true, ex: 93600 });
  if (!acquired) { console.log(`[daily-challenge-cron] ${lockKey} ya enviado, saltando`); return; }

  const userSubKeys = await redis.keys('push_user_sub:*');
  const apnsKeys    = await redis.keys('apns_token:*');
  const allUserIds  = new Set([
    ...userSubKeys.map(k => k.replace('push_user_sub:', '')),
    ...apnsKeys.map(k => k.replace('apns_token:', '')),
  ]);

  let sent = 0;
  for (const userId of allUserIds) {
    try {
      const user = await User.findById(userId).select('dailyStreak').lean().catch(() => null);
      if (user?.dailyStreak > 0) continue; // streak users get streak-at-risk notification at 9pm instead
      const lang = await redis.get(`push_user_lang:${userId}`).catch(() => null) || 'es';
      const payload = { ...getUserNotif(lang).dailyChallenge, url: 'https://tradiko.dev' };
      const ok = await sendGameNotifToUser(userId, payload, 'newChallenge');
      if (ok) sent++;
    } catch (e) { console.error(`[daily-challenge-cron] user ${userId}:`, e.message); }
  }
  console.log(`[daily-challenge-cron] done — sent ${sent}`);
}, { timezone: 'Europe/Madrid' });

// Market open — 9:30 AM New York (timezone handles DST automatically)
cron.schedule('30 9 * * 1-5', async () => {
  console.log(`[market-open-cron] START ${new Date().toISOString()} pid=${process.pid} replica=${process.env.RAILWAY_REPLICA_ID || 'none'} deploy=${process.env.RAILWAY_DEPLOYMENT_ID || 'none'}`);
  const lockDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  if (isUSMarketHoliday(lockDate)) { console.log(`[market-open-cron] Holiday ${lockDate}, skipping`); return; }
  const lockKey  = `cron_lock:marketOpen:${lockDate}`;
  const acquired = await redis.set(lockKey, '1', { nx: true, ex: 93600 });
  if (!acquired) { console.log(`[market-open-cron] ${lockKey} ya enviado, saltando`); return; }

  const userSubKeys = await redis.keys('push_user_sub:*');
  const apnsKeys    = await redis.keys('apns_token:*');
  const allUserIds  = new Set([
    ...userSubKeys.map(k => k.replace('push_user_sub:', '')),
    ...apnsKeys.map(k => k.replace('apns_token:', '')),
  ]);

  let sent = 0;
  for (const userId of allUserIds) {
    try {
      const lang = await redis.get(`push_user_lang:${userId}`).catch(() => null) || 'es';
      const payload = { ...getUserNotif(lang).marketOpen, url: 'https://tradiko.dev' };
      const ok = await sendMarketNotifToUser(userId, payload, 'marketOpen');
      if (ok) sent++;
    } catch (e) { console.error(`[market-open-cron] user ${userId}:`, e.message); }
  }
  console.log(`[market-open-cron] done — sent ${sent}`);
}, { timezone: 'America/New_York' });

// Market close — 4:00 PM New York (timezone handles DST automatically)
cron.schedule('0 16 * * 1-5', async () => {
  console.log(`[market-close-cron] START ${new Date().toISOString()} pid=${process.pid} replica=${process.env.RAILWAY_REPLICA_ID || 'none'} deploy=${process.env.RAILWAY_DEPLOYMENT_ID || 'none'}`);
  const lockDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  if (isUSMarketHoliday(lockDate) || isNYSEEarlyCloseDay(lockDate)) { console.log(`[market-close-cron] Holiday or early close ${lockDate}, skipping`); return; }
  const lockKey  = `cron_lock:marketClose:${lockDate}`;
  const acquired = await redis.set(lockKey, '1', { nx: true, ex: 93600 });
  if (!acquired) { console.log(`[market-close-cron] ${lockKey} ya enviado, saltando`); return; }

  const userSubKeys = await redis.keys('push_user_sub:*');
  const apnsKeys    = await redis.keys('apns_token:*');
  const allUserIds  = new Set([
    ...userSubKeys.map(k => k.replace('push_user_sub:', '')),
    ...apnsKeys.map(k => k.replace('apns_token:', '')),
  ]);

  let sent = 0;
  for (const userId of allUserIds) {
    try {
      const lang = await redis.get(`push_user_lang:${userId}`).catch(() => null) || 'es';
      const payload = { ...getUserNotif(lang).marketClose, url: 'https://tradiko.dev' };
      const ok = await sendMarketNotifToUser(userId, payload, 'marketClose');
      if (ok) sent++;
    } catch (e) { console.error(`[market-close-cron] user ${userId}:`, e.message); }
  }
  console.log(`[market-close-cron] done — sent ${sent}`);
}, { timezone: 'America/New_York' });

// Weekly tournament creation — Monday 00:05 Madrid time
cron.schedule('5 0 * * 1', async () => {
  console.log(`[tournament-cron] START ${new Date().toISOString()} pid=${process.pid} replica=${process.env.RAILWAY_REPLICA_ID || 'none'} deploy=${process.env.RAILWAY_DEPLOYMENT_ID || 'none'}`);
  const lockDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
  const lockKey  = `cron_lock:weeklyTournament:${lockDate}`;
  const acquired = await redis.set(lockKey, '1', { nx: true, ex: 172800 });
  if (!acquired) { console.log(`[tournament-cron] ${lockKey} ya enviado, saltando`); return; }

  try {
    const { created } = await ensureWeeklyTournament();
    if (!created) {
      console.log('[tournament-cron] Tournament already existed, skipping notification.');
      return;
    }
    console.log('[tournament-cron] New tournament created, sending notifications...');
    const userSubKeys = await redis.keys('push_user_sub:*');
    const apnsKeysT   = await redis.keys('apns_token:*');
    const allTUserIds = new Set([
      ...userSubKeys.map(k => k.replace('push_user_sub:', '')),
      ...apnsKeysT.map(k => k.replace('apns_token:', '')),
    ]);
    for (const userId of allTUserIds) {
      try {
        const lang = await redis.get(`push_user_lang:${userId}`).catch(() => null) || 'es';
        await sendPushToUser(userId, { ...getUserNotif(lang).weeklyTournament, url: 'https://tradiko.dev' });
      } catch {}
    }
    console.log('[tournament-cron] Notifications sent.');
  } catch (err) {
    console.error('[tournament-cron] Error:', err.message);
  }
}, { timezone: 'Europe/Madrid' });

cron.schedule('0 7 * * 0', async () => {
  console.log(`[portfolio-recap-cron] START ${new Date().toISOString()} pid=${process.pid} replica=${process.env.RAILWAY_REPLICA_ID || 'none'} deploy=${process.env.RAILWAY_DEPLOYMENT_ID || 'none'}`);
  const lockDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
  const lockKey  = `cron_lock:portfolioRecap:${lockDate}`;
  const acquired = await redis.set(lockKey, '1', { nx: true, ex: 93600 });
  if (!acquired) { console.log(`[portfolio-recap-cron] ${lockKey} ya enviado, saltando`); return; }

  const now        = new Date();
  const dayOfWeek  = now.getDay(); // 0=domingo, 6=sábado
  const isWeekend  = dayOfWeek === 0 || dayOfWeek === 6;

  const portfolios = await Portfolio.find({ slot: { $in: [0, null] } }).populate('userId', 'name');
  for (const portfolio of portfolios) {
    try {
      if (!portfolio.userId) continue;

      let histEnd, histRef, title;

      if (isWeekend) {
        // sábado → viernes=1d atrás, lunes=5d atrás; domingo → viernes=2d, lunes=6d
        const fridayOffset = dayOfWeek === 6 ? 1 : 2;
        const mondayOffset = dayOfWeek === 6 ? 5 : 6;
        const fridayDate = new Date(Date.now() - fridayOffset * 86400000).toISOString().split('T')[0];
        const mondayDate = new Date(Date.now() - mondayOffset * 86400000).toISOString().split('T')[0];
        histEnd = await PortfolioHistory.findOne({ userId: portfolio.userId._id, date: fridayDate });
        histRef = await PortfolioHistory.findOne({ userId: portfolio.userId._id, date: mondayDate });
        title   = '📊 Resumen semanal';
      } else {
        const today     = new Date().toISOString().split('T')[0];
        const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
        histEnd = await PortfolioHistory.findOne({ userId: portfolio.userId._id, date: today });
        histRef = await PortfolioHistory.findOne({ userId: portfolio.userId._id, date: yesterday });
        title   = '📊 Actualización de portfolio';
      }

      if (!histEnd || !histRef) continue;
      const change    = histEnd.totalValue - histRef.totalValue;
      const changePct = ((change / histRef.totalValue) * 100).toFixed(2);
      const sign      = change >= 0 ? '+' : '';
      await sendPushToUser(portfolio.userId._id, {
        title,
        body:  `${sign}${changePct}% (${sign}${change.toFixed(0)}) · Valor total: ${histEnd.totalValue.toFixed(0)}`,
        url:   'https://tradiko.dev',
      });
    } catch (e) {
      console.error('Portfolio notification error:', e.message);
    }
  }
}, { timezone: 'Europe/Madrid' });

cron.schedule('0 21 * * *', async () => {
  console.log(`[streak-cron] START ${new Date().toISOString()} pid=${process.pid} replica=${process.env.RAILWAY_REPLICA_ID || 'none'} deploy=${process.env.RAILWAY_DEPLOYMENT_ID || 'none'}`);
  const lockDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
  const lockKey  = `cron_lock:streakRisk:${lockDate}`;
  const acquired = await redis.set(lockKey, '1', { nx: true, ex: 93600 });
  if (!acquired) { console.log(`[streak-cron] ${lockKey} ya enviado, saltando`); return; }

  const todayMadrid = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid' })).toISOString().split('T')[0];
  console.log(`[streak-cron] Fired — today (Madrid): ${todayMadrid}`);

  const usersAtRisk = await User.find({
    dailyStreak: { $gt: 0 },
    $or: [{ lastPlayed: { $ne: todayMadrid } }, { lastPlayed: null }],
  }).select('_id dailyStreak');

  console.log(`[streak-cron] Found ${usersAtRisk.length} users at risk`);

  let sent = 0;
  for (const user of usersAtRisk) {
    try {
      const playedToday = await DailyResult.findOne({ userId: user._id, date: todayMadrid }).lean().catch(() => null);
      if (playedToday) continue;
      const lang = await redis.get(`push_user_lang:${user._id}`).catch(() => null) || 'es';
      const payload = { ...getUserNotif(lang).streakAtRisk(user.dailyStreak), url: 'https://tradiko.dev' };
      const ok = await sendGameNotifToUser(user._id.toString(), payload, 'streakRisk');
      if (ok) sent++;
    } catch (e) { console.error(`[streak-cron] user ${user._id}:`, e.message); }
  }

  console.log(`[streak-cron] Done — sent ${sent}/${usersAtRisk.length}`);
}, { timezone: 'Europe/Madrid' });
} // end if (PUSH_ENABLED)

cron.schedule('0 0 * * *', async () => {
  const today = new Date().toISOString().split('T')[0];
  const expiredDuels = await PortfolioDuel.find({ status: 'active', endDate: { $lte: today } });
  for (const duel of expiredDuels) {
    const cVal = await getPortfolioValue(duel.challenger);
    const oVal = await getPortfolioValue(duel.opponent);
    const cReturn = (cVal - duel.challengerStartValue) / duel.challengerStartValue;
    const oReturn = (oVal - duel.opponentStartValue)   / duel.opponentStartValue;
    duel.status = 'finished';
    duel.winner = cReturn >= oReturn ? duel.challenger : duel.opponent;
    await duel.save();
  }
});

// ── Portfolio pending orders execution (fires every minute, executes once at market open) ─
// Uses a Redis distributed lock so only one replica runs this per day, plus
// atomic per-order claiming (pending → processing) to prevent double execution
// on concurrent invocations.
cron.schedule('* * * * 1-5', async () => {
  if (!isPortfolioMarketOpen('stock')) return;

  const todayNY  = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const lockKey  = `cron_lock:portfolioOrders:${todayNY}`;
  const acquired = await redis.set(lockKey, '1', { nx: true, ex: 7200 });
  if (!acquired) return; // another replica already running / already ran today

  console.log(`[portfolio-orders-cron] START ${new Date().toISOString()} pid=${process.pid} replica=${process.env.RAILWAY_REPLICA_ID || 'none'}`);
  const PortfolioOrder = mongoose.model('PortfolioOrder');
  try {
    const pendingIds = await PortfolioOrder.distinct('_id', { status: 'pending' });
    if (!pendingIds.length) {
      console.log('[portfolio-orders-cron] No pending orders at market open');
      return;
    }
    console.log(`[portfolio-orders-cron] Executing ${pendingIds.length} pending order(s)`);

    async function cancelOrder(order, reason) {
      order.status = 'cancelled';
      order.cancelReason = reason;
      await order.save();
      await sendPushToUser(order.userId, { ...NOTIF_ES.orderCancelled({ name: order.name, reason }), url: 'https://tradiko.dev' });
    }

    for (const orderId of pendingIds) {
      // Atomically claim: only one replica/process can change pending → processing
      const order = await PortfolioOrder.findOneAndUpdate(
        { _id: orderId, status: 'pending' },
        { $set: { status: 'processing' } },
        { new: true }
      );
      if (!order) continue; // already claimed by another invocation

      try {
        const asset = PORTFOLIO_ASSETS.find(a => a.symbol === order.symbol);
        if (!asset) { await cancelOrder(order, 'asset_not_found'); continue; }
        const priceData = await getPrice(asset);
        const execPrice = priceData.price;
        const orderSlot = order.slot ?? 0;
        const portfolio = await Portfolio.findOne(portfolioFilter(order.userId, orderSlot));
        if (!portfolio) { await cancelOrder(order, 'portfolio_not_found'); continue; }

        if (order.type === 'buy') {
          portfolio.cash += order.reservedCash;
          const fullTotal = execPrice * order.qty;
          let execQty = order.qty;
          if (portfolio.cash < fullTotal) {
            execQty = Math.floor((portfolio.cash / execPrice) * 10000) / 10000;
            if (execQty < 0.0001) {
              await portfolio.save();
              redis.del(`portfolio:${order.userId}:${orderSlot}`).catch(() => {});
              redis.del(`portfolio:${order.userId}`).catch(() => {});
              await cancelOrder(order, 'insufficient_funds_at_open');
              continue;
            }
          }
          const total = execPrice * execQty;
          portfolio.cash -= total;
          const existing = portfolio.positions.find(p => p.symbol === order.symbol);
          if (existing) {
            existing.avgPrice = (existing.avgPrice * existing.qty + execPrice * execQty) / (existing.qty + execQty);
            existing.qty += execQty;
          } else {
            portfolio.positions.push({ symbol: order.symbol, name: asset.name, qty: execQty, avgPrice: execPrice, type: asset.type });
          }
          portfolio.transactions.push({ symbol: order.symbol, name: asset.name, type: asset.type, action: 'buy', qty: execQty, price: execPrice, total });
          await portfolio.save();
          redis.del(`portfolio:${order.userId}:${orderSlot}`).catch(() => {});
          redis.del(`portfolio:${order.userId}`).catch(() => {});
          order.status = 'executed';
          order.executedAt = new Date();
          order.executedPrice = execPrice;
          order.executedQty = execQty;
          await order.save();
          const isPartial = execQty < order.qty;
          await sendPushToUser(order.userId, {
            ...(isPartial
              ? NOTIF_ES.orderPartialExecution({ type: order.type, name: order.name, qty: parseFloat(order.qty.toFixed(4)), executedQty: parseFloat(execQty.toFixed(4)), price: execPrice.toFixed(2) })
              : NOTIF_ES.orderExecuted({ type: order.type, name: order.name, qty: order.qty, price: execPrice.toFixed(2) })),
            url: 'https://tradiko.dev',
          });
          console.log(`[portfolio-orders-cron] Executed buy ${execQty}/${order.qty}x${order.symbol} @ $${execPrice} for userId=${order.userId} slot=${orderSlot}`);
        } else {
          // sell
          const position = portfolio.positions.find(p => p.symbol === order.symbol);
          if (!position || position.qty < order.qty) { await cancelOrder(order, 'insufficient_position'); continue; }
          const total = execPrice * order.qty;
          portfolio.cash += total;
          position.qty = Math.round((position.qty - order.qty) * 10000) / 10000;
          if (position.qty < 0.0001) portfolio.positions = portfolio.positions.filter(p => p.symbol !== order.symbol);
          portfolio.transactions.push({ symbol: order.symbol, name: asset.name, type: asset.type, action: 'sell', qty: order.qty, price: execPrice, total });
          await portfolio.save();
          redis.del(`portfolio:${order.userId}:${orderSlot}`).catch(() => {});
          redis.del(`portfolio:${order.userId}`).catch(() => {});
          order.status = 'executed';
          order.executedAt = new Date();
          order.executedPrice = execPrice;
          order.executedQty = order.qty;
          await order.save();
          await sendPushToUser(order.userId, {
            ...NOTIF_ES.orderExecuted({ type: order.type, name: order.name, qty: order.qty, price: execPrice.toFixed(2) }),
            url: 'https://tradiko.dev',
          });
          console.log(`[portfolio-orders-cron] Executed sell ${order.qty}x${order.symbol} @ $${execPrice} for userId=${order.userId} slot=${orderSlot}`);
        }
      } catch (err) {
        // Revert to pending so a manual retry or future run can recover it
        await PortfolioOrder.updateOne({ _id: order._id }, { $set: { status: 'pending' } }).catch(() => {});
        console.error(`[portfolio-orders-cron] Error on order ${order._id}:`, err.message);
      }
    }
  } catch (err) {
    console.error('[portfolio-orders-cron] Error:', err.message);
  }
}, { timezone: 'America/New_York' });

// ── Phase 5E: weekly ranking BP missions cron ────────────────────────────────
// Fires Sunday 23:55 Madrid time (CET/CEST handles DST automatically).
// In winter (UTC+1) → 22:55 UTC; in summer (UTC+2) → 21:55 UTC — both well
// before Monday 00:00 UTC when getWeekId() rolls to the next week.
//
// The closing week's Score documents are NEVER deleted — old scores keep their
// weekId string forever. The cron computes the closing weekId by anchoring to
// "1 hour ago" (still Sunday in all cases) to stay robust against tiny slippage.
//
// Only reads Score documents. addBattlePassProgress() idempotency ensures
// missions are awarded at most once even if the cron fires twice.
cron.schedule('55 23 * * 0', async () => {
  // Anchor to 1 hour ago — guarantees we get Sunday's weekId even if the
  // cron fires a few minutes late and wall-clock UTC has already ticked to Monday.
  const anchor  = new Date(Date.now() - 60 * 60 * 1000);
  const anchorDay  = anchor.getUTCDay();
  const anchorDiff = anchorDay === 0 ? -6 : 1 - anchorDay;
  const anchorMonday = new Date(anchor);
  anchorMonday.setUTCDate(anchor.getUTCDate() + anchorDiff);
  const anchorYear  = anchorMonday.getUTCFullYear();
  const anchorStart = new Date(Date.UTC(anchorYear, 0, 1));
  const anchorWeek  = Math.ceil(((anchorMonday - anchorStart) / 86400000 + anchorStart.getUTCDay() + 1) / 7);
  const weekId = `${anchorYear}-W${String(anchorWeek).padStart(2, '00')}`;

  console.log(`[bp-ranking-cron] Fired — evaluating weekId=${weekId}`);
  try {
    const scores = await Score.find({ weekId }).sort({ score: -1 });
    if (!scores.length) {
      console.log('[bp-ranking-cron] No scores for this week, skipping.');
      return;
    }

    // Ranking-based missions: awarded to any user whose final position ≤ threshold.
    // Progressive: position 1 qualifies for ALL thresholds; position 3 qualifies for
    // top-50/25/10/5/3 but NOT win_tournament.
    const rankingMissions = [
      { id: 'bp_s1_l8_pro',  threshold: 50 },
      { id: 'bp_s1_l13_pro', threshold: 25 },
      { id: 'bp_s1_l19_pro', threshold: 10 },
      { id: 'bp_s1_l24_pro', threshold: 5  },
      { id: 'bp_s1_l29_pro', threshold: 3  },
    ];

    let processed = 0, awarded = 0;
    for (let i = 0; i < scores.length; i++) {
      const position = i + 1;
      const userId   = String(scores[i].userId);
      for (const m of rankingMissions) {
        if (position <= m.threshold) {
          const result = await addBattlePassProgress(userId, 300, m.id, 'weekly_ranking');
          if (!result.alreadyCompleted && !result.noActiveSeason) awarded++;
        }
      }
      // Check level-30 completion missions after all ranking awards for this user.
      await checkCompletionBpMissions(userId).catch(() => {});
      processed++;
    }

    console.log(`[bp-ranking-cron] Done — ${processed} players, ${awarded} missions awarded.`);
  } catch (err) {
    console.error('[bp-ranking-cron] Error:', err.message);
  }
}, { timezone: 'Europe/Madrid' });

const ADMIN_STATS_CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'x-admin-secret, Content-Type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

app.options('/stats/dashboard', (req, res) => res.set(ADMIN_STATS_CORS).sendStatus(200));
app.options('/stats/revenue',   (req, res) => res.set(ADMIN_STATS_CORS).sendStatus(200));
app.options('/stats/diag',      (req, res) => res.set(ADMIN_STATS_CORS).sendStatus(200));

// Diagnostic endpoint (read-only) — verifica si createdAt está congelada o es correcto,
// y muestra la fecha UTC vs. Europe/Berlin de los últimos 20 usuarios.
app.get('/stats/diag', async (req, res) => {
  res.set(ADMIN_STATS_CORS);
  const key = req.headers['x-admin-secret'];
  if (!ADMIN_SECRET || key !== ADMIN_SECRET) return res.status(403).json({ error: 'Forbidden' });
  try {
    const now = new Date();
    const recent = await User.aggregate([
      { $sort: { _id: -1 } },
      { $limit: 20 },
      { $project: {
        _id: 1,
        createdAt: 1,
        dateUTC:    { $dateToString: { format: '%Y-%m-%d %H:%M', date: '$createdAt' } },
        dateBerlin: { $dateToString: { format: '%Y-%m-%d %H:%M', date: '$createdAt', timezone: 'Europe/Berlin' } },
        oidTimestamp: { $dateToString: { format: '%Y-%m-%d %H:%M', date: { $toDate: '$_id' } } },
      }},
    ]);
    res.json({
      serverNowUTC:    now.toISOString(),
      serverNowBerlin: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now),
      recentUsers: recent,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/stats/dashboard', async (req, res) => {
  res.set(ADMIN_STATS_CORS);
  const key = req.headers['x-admin-secret'];
  if (!ADMIN_SECRET || key !== ADMIN_SECRET) return res.status(403).json({ error: 'Forbidden' });
  try {
    const todayBerlin = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
    const users  = await User.aggregate([
      { $match: { createdAt: { $ne: null } } },
      { $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Europe/Berlin' } },
        count: { $sum: 1 }
      }},
      { $sort: { _id: 1 } }
    ]);
    // Garantiza que hoy (hora Berlín) siempre aparece aunque nadie se haya registrado todavía
    if (!users.length || users[users.length - 1]._id < todayBerlin) {
      users.push({ _id: todayBerlin, count: 0 });
    }
    const scores = await Score.aggregate([
      { $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Europe/Berlin' } },
        count: { $sum: 1 },
        avgScore: { $avg: '$score' }
      }},
      { $sort: { _id: 1 } }
    ]);
    const purchases = await User.aggregate([
      { $unwind: '$purchases' },
      { $group: { _id: '$purchases', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);
    const totalUsers     = await User.countDocuments();
    const totalScores    = await Score.countDocuments();
    const totalPurchases = await User.aggregate([
      { $project: { count: { $size: { $ifNull: ['$purchases', []] } } } },
      { $group: { _id: null, total: { $sum: '$count' } } }
    ]);
    res.json({ users, scores, purchases, totalUsers, totalScores, totalPurchases: totalPurchases[0]?.total || 0 });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

let revenueCache = null;
let revenueCacheAt = 0;
const REVENUE_CACHE_TTL = 5 * 60 * 1000;

app.get('/stats/revenue', async (req, res) => {
  res.set(ADMIN_STATS_CORS);
  const key = req.headers['x-admin-secret'];
  if (!ADMIN_SECRET || key !== ADMIN_SECRET) return res.status(403).json({ error: 'Forbidden' });
  try {
    if (revenueCache && Date.now() - revenueCacheAt < REVENUE_CACHE_TTL) {
      return res.json(revenueCache);
    }

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfDay   = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    let totalRevenue = 0;
    let monthRevenue = 0;
    let todayRevenue = 0;

    let hasMore = true;
    let startingAfter = undefined;
    while (hasMore) {
      const params = { limit: 100, currency: 'eur', status: 'succeeded' };
      if (startingAfter) params.starting_after = startingAfter;
      const page = await stripe.charges.list(params);
      for (const charge of page.data) {
        const amount = charge.amount / 100;
        const created = new Date(charge.created * 1000);
        totalRevenue += amount;
        if (created >= startOfMonth) monthRevenue += amount;
        if (created >= startOfDay)   todayRevenue += amount;
      }
      hasMore = page.has_more;
      if (hasMore) startingAfter = page.data[page.data.length - 1].id;
    }

    revenueCache = {
      totalRevenue: +totalRevenue.toFixed(2),
      monthRevenue: +monthRevenue.toFixed(2),
      todayRevenue: +todayRevenue.toFixed(2),
      currency: 'eur',
    };
    revenueCacheAt = Date.now();
    res.json(revenueCache);
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

// ── Portfolio routes ──────────────────────────────────────────────

function getMondayStr(now = new Date()) {
  const day  = now.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon  = new Date(now);
  mon.setUTCDate(now.getUTCDate() + diff);
  mon.setUTCHours(0, 0, 0, 0);
  return mon.toISOString().split('T')[0];
}

function portfolioFilter(userId, slot) {
  return slot === 1
    ? { userId, slot: 1 }
    : { userId, slot: { $in: [0, null] } };
}

// Obtener todos los precios
app.get('/portfolio/prices', async (req, res) => {
  try {
    const keys = PORTFOLIO_ASSETS.map(a => `price_v2:${a.symbol}`);
    let rawValues;
    try { rawValues = await redis.mget(...keys); } catch { rawValues = []; }
    const cached = (rawValues || []).map(v => {
      if (!v) return null;
      try { return typeof v === 'string' ? JSON.parse(v) : v; } catch { return null; }
    }).filter(Boolean);

    res.json(cached);

    const missingAssets = PORTFOLIO_ASSETS.filter(a => !cached.find(c => c.symbol === a.symbol));
    if (missingAssets.length > 0) {
      (async () => {
        for (let i = 0; i < missingAssets.length; i += 5) {
          const batch = missingAssets.slice(i, i + 5);
          await Promise.all(batch.map(a => getPrice(a).catch(() => null)));
          if (i + 5 < missingAssets.length) await new Promise(r => setTimeout(r, 1200));
        }
      })();
    }
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});
// Obtener portfolio del usuario
app.get('/portfolio', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const slot = Number(req.query?.slot) === 1 ? 1 : 0;
    const cacheKey = `portfolio:${decoded.id}:${slot}`;
    try {
      const cached = await redis.get(cacheKey);
      if (cached) return res.json(typeof cached === 'string' ? JSON.parse(cached) : cached);
    } catch {}
    let portfolio = await Portfolio.findOne(portfolioFilter(decoded.id, slot));
    if (!portfolio) {
      if (slot === 1) {
        const u = await User.findById(decoded.id).select('battlePassMechanics');
        if (!u?.battlePassMechanics?.includes('mechanic_portfolio_double'))
          return res.status(403).json({ error: 'Portfolio B requires mechanic_portfolio_double' });
      }
      portfolio = await Portfolio.create({ userId: decoded.id, slot, cash: 50000, positions: [], transactions: [] });
    }
    const user = await User.findById(decoded.id).select('portfolioTutorialSeen');
    const obj = portfolio.toObject();
    obj.tutorialSeen = user?.portfolioTutorialSeen ?? false;
    redis.set(cacheKey, JSON.stringify(obj), { ex: 30 }).catch(() => {});
    res.json(obj);
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/portfolio/tutorial-seen', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    await User.findByIdAndUpdate(decoded.id, { portfolioTutorialSeen: true });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/academias/intro', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.json({ seen: false });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const user = await User.findById(decoded.id).select('academiasTutorialSeen');
    res.json({ seen: user?.academiasTutorialSeen ?? false });
  } catch {
    res.json({ seen: false });
  }
});

app.post('/academias/tutorial-seen', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    await User.findByIdAndUpdate(decoded.id, { academiasTutorialSeen: true });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/admin/reset-portfolio/:username', async (req, res) => {
  const key = req.headers['x-admin-secret'];
  if (!ADMIN_SECRET || key !== ADMIN_SECRET) return res.status(403).json({ error: 'Forbidden' });
  try {
    const user = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!user) return res.status(404).json({ error: 'User not found' });
    const PortfolioOrder = mongoose.model('PortfolioOrder');
    // Cancel any pending/processing orders (return reserved cash is irrelevant after reset)
    await PortfolioOrder.updateMany(
      { userId: user._id, status: { $in: ['pending', 'processing'] } },
      { $set: { status: 'cancelled', cancelReason: 'admin_portfolio_reset' } }
    );
    // Reset portfolio to initial state
    await Portfolio.findOneAndUpdate(
      { userId: user._id, slot: { $in: [0, null] } },
      { $set: { cash: 50000, positions: [], transactions: [] } },
      { upsert: true }
    );
    // Remove all history snapshots so no stale baseline survives
    await PortfolioHistory.deleteMany({ userId: user._id, slot: { $in: [0, null] } });
    redis.del(`portfolio:${user._id}`).catch(() => {});
    redis.del(`portfolio:${user._id}:0`).catch(() => {});
    console.log(`[admin] Portfolio reset to $50k for username=${req.params.username} userId=${user._id}`);
    res.json({ ok: true, username: req.params.username, cash: 50000 });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/admin/reset-portfolio-tutorial/:username', async (req, res) => {
  const key = req.headers['x-admin-secret'];
  if (!ADMIN_SECRET || key !== ADMIN_SECRET) return res.status(403).json({ error: 'Forbidden' });
  try {
    const user = await User.findOneAndUpdate({ username: req.params.username }, { portfolioTutorialSeen: false });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ ok: true, username: req.params.username });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/admin/reset-academias/:username', async (req, res) => {
  const key = req.headers['x-admin-secret'];
  if (!ADMIN_SECRET || key !== ADMIN_SECRET) return res.status(403).json({ error: 'Forbidden' });
  try {
    const user = await User.findOneAndUpdate({ username: req.params.username }, { academiasTutorialSeen: false });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ ok: true, username: req.params.username });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/admin/portfolio/:username', async (req, res) => {
  const key = req.headers['x-admin-secret'];
  if (!ADMIN_SECRET || key !== ADMIN_SECRET) return res.status(403).json({ error: 'Forbidden' });
  try {
    const user = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!user) return res.status(404).json({ error: 'User not found' });
    const portfolio = await Portfolio.findOne({ userId: user._id });
    if (!portfolio) return res.json({ cash: 50000, positions: [], transactions: [] });
    const priceMap = {};
    await Promise.all(PORTFOLIO_ASSETS.map(async a => {
      try {
        const c = await redis.get(`price_v2:${a.symbol}`);
        if (c) { const p = typeof c === 'string' ? JSON.parse(c) : c; priceMap[p.symbol] = p.price; }
      } catch {}
    }));
    const positions = portfolio.positions.map(pos => {
      const currentPrice = priceMap[pos.symbol] || pos.avgPrice;
      const value = currentPrice * pos.qty;
      const pnl = (currentPrice - pos.avgPrice) * pos.qty;
      const pnlPct = ((currentPrice - pos.avgPrice) / pos.avgPrice) * 100;
      return { symbol: pos.symbol, name: pos.name, type: pos.type, qty: pos.qty, avgPrice: pos.avgPrice, currentPrice, value, pnl, pnlPct };
    });
    const invested = positions.reduce((s, p) => s + p.value, 0);
    const totalValue = portfolio.cash + invested;
    const portfolioReturn = ((totalValue - 50000) / 50000) * 100;
    res.json({ username: user.username, name: user.name, cash: portfolio.cash, invested, totalValue, portfolioReturn, positions, transactions: portfolio.transactions.slice(-20) });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

// ── Ligas ─────────────────────────────────────────────────────────────────────

function generateLeagueCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

// Shared league member return calculation (2.3)
function calcMemberReturn(member, port, priceMap) {
  let totalValue = member.startValue;
  if (port) {
    const invested = port.positions.reduce(
      (s, pos) => s + (priceMap[pos.symbol] || pos.avgPrice) * pos.qty, 0
    );
    totalValue = port.cash + invested;
  }
  return { totalValue, returnPct: ((totalValue - member.startValue) / member.startValue) * 100 };
}

app.post('/leagues/create', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const { name, endDate, slot: rawSlot } = req.body;
    const slot = Number(rawSlot) === 1 ? 1 : 0;
    if (!name || name.trim().length < 2) return res.status(400).json({ error: 'Nombre demasiado corto' });
    let code, tries = 0;
    do { code = generateLeagueCode(); tries++; }
    while (await League.exists({ code }) && tries < 10);
    const startValue = await getPortfolioValue(decoded.id, slot);
    const today      = new Date().toISOString().split('T')[0];
    const league     = await League.create({
      name: name.trim().slice(0, 30), code, owner: decoded.id,
      members: [{ userId: decoded.id, startValue, slot, joinedAt: new Date() }],
      startDate: today, endDate: endDate || null,
    });
    res.json({ leagueId: league._id, code });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.post('/leagues/join', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const { code, slot: rawSlot } = req.body;
    const slot = Number(rawSlot) === 1 ? 1 : 0;
    const league = await League.findOne({ code: (code || '').toUpperCase() });
    if (!league) return res.status(404).json({ error: 'Liga no encontrada' });
    if (league.members.some(m => m.userId.toString() === decoded.id && (m.slot ?? 0) === slot))
      return res.status(400).json({ error: 'Ya eres miembro de esta liga con este portfolio' });
    const startValue = await getPortfolioValue(decoded.id, slot);
    league.members.push({ userId: decoded.id, startValue, slot, joinedAt: new Date() });
    await league.save();
    res.json({ leagueId: league._id, name: league.name });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.get('/leagues/mine', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const myLeagues = await League.find({ 'members.userId': decoded.id });
    if (myLeagues.length === 0) return res.json([]);
    const priceMap = {};
    await Promise.all(PORTFOLIO_ASSETS.map(async a => {
      try {
        const c = await redis.get(`price_v2:${a.symbol}`);
        if (c) { const p = typeof c === 'string' ? JSON.parse(c) : c; priceMap[p.symbol] = p.price; }
      } catch {}
    }));
    const allIds = [...new Set(myLeagues.flatMap(l => l.members.map(m => m.userId.toString())))];
    const portfolios = await Portfolio.find({ userId: { $in: allIds } });
    const pMap = {};
    portfolios.forEach(p => { pMap[`${p.userId}:${p.slot ?? 0}`] = p; });
    res.json(myLeagues.map(l => {
      const ranked = l.members.map(m => {
        const uid = m.userId.toString();
        const slot = m.slot ?? 0;
        const { totalValue, returnPct } = calcMemberReturn(m, pMap[`${uid}:${slot}`], priceMap);
        return { uid, slot, totalValue, returnPct };
      }).sort((a, b) => b.returnPct - a.returnPct);
      const myBestIdx = ranked.findIndex(r => r.uid === decoded.id);
      const me = myBestIdx >= 0 ? ranked[myBestIdx] : { totalValue: 0, returnPct: 0 };
      const memberCount = new Set(l.members.map(m => m.userId.toString())).size;
      return {
        _id: l._id, name: l.name, code: l.code, owner: l.owner,
        memberCount, startDate: l.startDate, endDate: l.endDate,
        isOwner: l.owner.toString() === decoded.id,
        myRank: myBestIdx >= 0 ? myBestIdx + 1 : 0,
        myReturnPct: me.returnPct,
        myTotalValue: me.totalValue,
      };
    }));
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.get('/leagues/:leagueId/ranking', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  if (!mongoose.isValidObjectId(req.params.leagueId))
    return res.status(404).json({ error: 'Liga no encontrada' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const league  = await League.findById(req.params.leagueId);
    if (!league) return res.status(404).json({ error: 'Liga no encontrada' });
    if (!league.members.some(m => m.userId.toString() === decoded.id))
      return res.status(403).json({ error: 'No eres miembro de esta liga' });
    const priceMap = {};
    await Promise.all(PORTFOLIO_ASSETS.map(async a => {
      try {
        const c = await redis.get(`price_v2:${a.symbol}`);
        if (c) { const p = typeof c === 'string' ? JSON.parse(c) : c; priceMap[p.symbol] = p.price; }
      } catch {}
    }));
    const memberIds = league.members.map(m => m.userId);
    const [portfolios, users] = await Promise.all([
      Portfolio.find({ userId: { $in: memberIds } }),
      User.find({ _id: { $in: memberIds } }).select('name username avatar customAvatar activeCosmetics battlePassMechanics'),
    ]);
    const pMap = {}; portfolios.forEach(p => { pMap[`${p.userId}:${p.slot ?? 0}`] = p; });
    const uMap = {}; users.forEach(u => { uMap[u._id.toString()] = u; });
    const memberCount = new Set(league.members.map(m => m.userId.toString())).size;
    const ranking = league.members.map(m => {
      const uid  = m.userId.toString();
      const slot = m.slot ?? 0;
      const u    = uMap[uid];
      const { totalValue, returnPct } = calcMemberReturn(m, pMap[`${uid}:${slot}`], priceMap);
      return {
        userId: m.userId, slot, name: u?.name || 'Anonymous', username: u?.username || null,
        avatar: u?.avatar || null, customAvatar: u?.customAvatar || null,
        activeCosmetics:  u?.activeCosmetics || {},
        hasVerifiedBadge: u?.battlePassMechanics?.includes('mechanic_verified_badge') || false,
        startValue: m.startValue, totalValue, returnPct,
        isYou: uid === decoded.id,
      };
    }).sort((a, b) => b.returnPct - a.returnPct);
    const top10 = ranking.slice(0, 10);
    let userPosition = null;
    const firstYouOutside = ranking.findIndex((e, i) => e.isYou && i >= 10);
    if (firstYouOutside >= 0) {
      userPosition = { rank: firstYouOutside + 1, ...ranking[firstYouOutside] };
    }
    res.json({
      _id: league._id, name: league.name, code: league.code,
      owner: league.owner, startDate: league.startDate, endDate: league.endDate,
      isOwner: league.owner.toString() === decoded.id,
      memberCount, ranking: top10, userPosition,
    });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.post('/leagues/:leagueId/leave', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  if (!mongoose.isValidObjectId(req.params.leagueId))
    return res.status(404).json({ error: 'Liga no encontrada' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const league  = await League.findById(req.params.leagueId);
    if (!league) return res.status(404).json({ error: 'Liga no encontrada' });
    if (league.owner.toString() === decoded.id)
      return res.status(400).json({ error: 'El owner no puede abandonar la liga. Elimínala.' });
    league.members = league.members.filter(m => m.userId.toString() !== decoded.id);
    await league.save();
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.delete('/leagues/:leagueId', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  if (!mongoose.isValidObjectId(req.params.leagueId))
    return res.status(404).json({ error: 'Liga no encontrada' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const league  = await League.findById(req.params.leagueId);
    if (!league) return res.status(404).json({ error: 'Liga no encontrada' });
    if (league.owner.toString() !== decoded.id)
      return res.status(403).json({ error: 'Solo el owner puede eliminar la liga' });
    await League.findByIdAndDelete(req.params.leagueId);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

// Comprar
app.post('/portfolio/buy', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const { symbol, qty, slot: rawSlot } = req.body;
    const slot = Number(rawSlot) === 1 ? 1 : 0;
    if (slot === 1) {
      const u = await User.findById(decoded.id).select('battlePassMechanics');
      if (!u?.battlePassMechanics?.includes('mechanic_portfolio_double'))
        return res.status(403).json({ error: 'Portfolio B requires mechanic_portfolio_double' });
    }
    if (!qty || qty <= 0 || !Number.isFinite(qty)) return res.status(400).json({ error: 'Invalid quantity' });
    const asset    = PORTFOLIO_ASSETS.find(a => a.symbol === symbol);
    if (!asset) return res.status(400).json({ error: 'Asset not found' });
    const priceData = await getPrice(asset);
    const price     = priceData.price;
    const total     = price * qty;
    let portfolio   = await Portfolio.findOne(portfolioFilter(decoded.id, slot));
    if (!portfolio) portfolio = await Portfolio.create({ userId: decoded.id, slot, cash: 50000, positions: [], transactions: [] });
    if (portfolio.cash < total) return res.status(400).json({ error: 'Insufficient funds' });
    portfolio.cash -= total;
    const existing = portfolio.positions.find(p => p.symbol === symbol);
    if (existing) {
      existing.avgPrice = (existing.avgPrice * existing.qty + price * qty) / (existing.qty + qty);
      existing.qty += qty;
    } else {
      portfolio.positions.push({ symbol, name: asset.name, qty, avgPrice: price, type: asset.type });
    }
    portfolio.transactions.push({ symbol, name: asset.name, type: asset.type, action: 'buy', qty, price, total });
    await portfolio.save();
    redis.del(`portfolio:${decoded.id}:${slot}`).catch(() => {});
    redis.del(`portfolio:${decoded.id}`).catch(() => {});  // legacy key
    res.json({ ok: true, cash: portfolio.cash });
  } catch (err) {
    console.error('Buy error:', err.message);
    res.status(500).json({ error: 'Trade failed' });
  }
});

// Vender
app.post('/portfolio/sell', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const { symbol, qty, slot: rawSlot } = req.body;
    const slot = Number(rawSlot) === 1 ? 1 : 0;
    if (slot === 1) {
      const u = await User.findById(decoded.id).select('battlePassMechanics');
      if (!u?.battlePassMechanics?.includes('mechanic_portfolio_double'))
        return res.status(403).json({ error: 'Portfolio B requires mechanic_portfolio_double' });
    }
    if (!qty || qty <= 0 || !Number.isFinite(qty)) return res.status(400).json({ error: 'Invalid quantity' });
    const asset    = PORTFOLIO_ASSETS.find(a => a.symbol === symbol);
    if (!asset) {
      const portfolio = await Portfolio.findOne(portfolioFilter(decoded.id, slot));
      if (!portfolio) return res.status(404).json({ error: 'Portfolio not found' });
      const position = portfolio.positions.find(p => p.symbol === symbol);
      if (!position) return res.status(404).json({ error: 'Position not found' });
      const refund = position.avgPrice * position.qty;
      portfolio.cash += refund;
      portfolio.positions = portfolio.positions.filter(p => p.symbol !== symbol);
      portfolio.transactions.push({ symbol, name: position.name, type: position.type, action: 'sell', qty: position.qty, price: position.avgPrice, total: refund });
      await portfolio.save();
      redis.del(`portfolio:${decoded.id}:${slot}`).catch(() => {});
      redis.del(`portfolio:${decoded.id}`).catch(() => {});  // legacy key
      return res.json({ ok: true, cash: portfolio.cash, refunded: true });
    }
    const priceData = await getPrice(asset);
    const price     = priceData.price;
    const total     = price * qty;
    const portfolio = await Portfolio.findOne(portfolioFilter(decoded.id, slot));
    if (!portfolio) return res.status(404).json({ error: 'Portfolio not found' });
    const position  = portfolio.positions.find(p => p.symbol === symbol);
    if (!position || position.qty < qty) return res.status(400).json({ error: 'Insufficient position' });
    portfolio.cash += total;
    position.qty = Math.round((position.qty - qty) * 10000) / 10000;
    if (position.qty < 0.0001) {
      portfolio.positions = portfolio.positions.filter(p => p.symbol !== symbol);
    }
    portfolio.transactions.push({ symbol, name: asset.name, type: asset.type, action: 'sell', qty, price, total, avgPrice: position?.avgPrice ?? price });
    await portfolio.save();
    redis.del(`portfolio:${decoded.id}:${slot}`).catch(() => {});
    redis.del(`portfolio:${decoded.id}`).catch(() => {});  // legacy key
    res.json({ ok: true, cash: portfolio.cash });
  } catch (err) {
    console.error('Sell error:', err.message);
    res.status(500).json({ error: 'Trade failed' });
  }
});
// ── Portfolio pending orders ──────────────────────────────────────

function isPortfolioMarketOpen(assetType) {
  if (assetType === 'crypto') return true;
  const now   = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(now);
  const weekday = parts.find(p => p.type === 'weekday').value;
  if (weekday === 'Sat' || weekday === 'Sun') return false;
  if (assetType === 'commodity') return true;
  const hour    = parseInt(parts.find(p => p.type === 'hour').value, 10);
  const minute  = parseInt(parts.find(p => p.type === 'minute').value, 10);
  const minutes = hour * 60 + minute;
  return minutes >= 9 * 60 + 30 && minutes < 16 * 60;
}

app.post('/portfolio/order', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const { symbol, type, qty, slot: rawSlot } = req.body;
    const slot = Number(rawSlot) === 1 ? 1 : 0;
    if (!qty || qty <= 0 || !Number.isFinite(qty)) return res.status(400).json({ error: 'Invalid quantity' });
    if (type !== 'buy' && type !== 'sell') return res.status(400).json({ error: 'Invalid type' });
    const asset = PORTFOLIO_ASSETS.find(a => a.symbol === symbol);
    if (!asset) return res.status(400).json({ error: 'Asset not found' });
    if (isPortfolioMarketOpen(asset.type)) return res.status(400).json({ error: 'Market is open — use the regular buy/sell flow' });
    const PortfolioOrder = mongoose.model('PortfolioOrder');
    let portfolio = await Portfolio.findOne(portfolioFilter(decoded.id, slot));
    if (!portfolio) portfolio = await Portfolio.create({ userId: decoded.id, slot, cash: 50000, positions: [], transactions: [] });
    let reservedCash = 0;
    if (type === 'buy') {
      const priceData = await getPrice(asset);
      reservedCash = priceData.price * qty;
      if (portfolio.cash < reservedCash) return res.status(400).json({ error: 'Insufficient funds' });
      portfolio.cash -= reservedCash;
      await portfolio.save();
      redis.del(`portfolio:${decoded.id}:${slot}`).catch(() => {});
      redis.del(`portfolio:${decoded.id}`).catch(() => {});  // legacy key
    } else {
      const position = portfolio.positions.find(p => p.symbol === symbol);
      if (!position || position.qty < qty) return res.status(400).json({ error: 'Insufficient position' });
    }
    const order = await PortfolioOrder.create({ userId: decoded.id, slot, symbol, name: asset.name, type, qty, reservedCash });
    res.json({ ok: true, orderId: order._id });
  } catch (err) {
    console.error('Portfolio order error:', err.message);
    res.status(500).json({ error: 'Failed to place order' });
  }
});

app.get('/portfolio/orders', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const PortfolioOrder = mongoose.model('PortfolioOrder');
    const orders = await PortfolioOrder.find({ userId: decoded.id }).sort({ createdAt: -1 }).limit(20);
    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.delete('/portfolio/order/:orderId', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const PortfolioOrder = mongoose.model('PortfolioOrder');
    const order = await PortfolioOrder.findById(req.params.orderId);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.userId.toString() !== decoded.id) return res.status(403).json({ error: 'Forbidden' });
    if (order.status !== 'pending') return res.status(400).json({ error: 'Order is not pending' });
    order.status = 'cancelled';
    order.cancelReason = 'user_cancelled';
    await order.save();
    if (order.type === 'buy' && order.reservedCash > 0) {
      const portfolio = await Portfolio.findOne({ userId: decoded.id });
      if (portfolio) {
        portfolio.cash += order.reservedCash;
        await portfolio.save();
        redis.del(`portfolio:${decoded.id}`).catch(() => {});
      }
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/admin/refund-unlisted/:username', async (req, res) => {
  const key = req.headers['x-admin-secret'];
  if (!ADMIN_SECRET || key !== ADMIN_SECRET) return res.status(403).json({ error: 'forbidden' });
  try {
    const user = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!user) return res.status(404).json({ error: 'user not found' });
    const portfolio = await Portfolio.findOne({ userId: user._id });
    if (!portfolio) return res.status(404).json({ error: 'portfolio not found' });

    const listed = new Set(PORTFOLIO_ASSETS.map(a => a.symbol));
    const stuck  = portfolio.positions.filter(p => !listed.has(p.symbol));

    if (stuck.length === 0) {
      return res.json({ ok: true, message: 'no unlisted positions', positions: portfolio.positions.map(p => p.symbol) });
    }

    let refund = 0;
    for (const pos of stuck) {
      refund += pos.avgPrice * pos.qty;
      portfolio.transactions.push({ symbol: pos.symbol, name: pos.name, type: pos.type, action: 'sell', qty: pos.qty, price: pos.avgPrice, total: pos.avgPrice * pos.qty, date: new Date() });
    }
    portfolio.positions = portfolio.positions.filter(p => listed.has(p.symbol));
    portfolio.cash += refund;
    await portfolio.save();

    res.json({ ok: true, refundedSymbols: stuck.map(p => p.symbol), refund: refund.toFixed(2), newCash: portfolio.cash.toFixed(2) });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/portfolio/refund-delisted', async (req, res) => {
  const key = req.headers['x-admin-secret'] || req.query.secret;
  if (!ADMIN_SECRET || key !== ADMIN_SECRET) return res.status(403).json({ error: 'Forbidden' });
  const DELISTED = ['BRK.B', 'LVMUY', 'NSRGY', 'AGG', 'SAP'];
  try {
    const portfolios = await Portfolio.find({});
    let totalRefunded = 0;
    let usersAffected = 0;
    for (const portfolio of portfolios) {
      const delistedPositions = portfolio.positions.filter(p => DELISTED.includes(p.symbol));
      if (delistedPositions.length === 0) continue;
      let refund = 0;
      for (const pos of delistedPositions) {
        refund += pos.avgPrice * pos.qty;
        portfolio.transactions.push({ symbol: pos.symbol, name: pos.name, type: pos.type, action: 'sell', qty: pos.qty, price: pos.avgPrice, total: pos.avgPrice * pos.qty, date: new Date() });
      }
      portfolio.positions = portfolio.positions.filter(p => !DELISTED.includes(p.symbol));
      portfolio.cash += refund;
      await portfolio.save();
      totalRefunded += refund;
      usersAffected++;
      console.log(`Refunded $${refund.toFixed(2)} to portfolio ${portfolio._id}`);
    }
    res.json({ ok: true, usersAffected, totalRefunded: totalRefunded.toFixed(2) });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});


app.get('/portfolio/clear-crypto-cache', async (req, res) => {
  await redis.del('price:BTCUSDT');
  await redis.del('price:ETHUSDT');
  await redis.del('price:XRPUSDT');
  res.json({ ok: true });
});
app.get('/portfolio/candles/:symbol', async (req, res) => {
  const { symbol } = req.params;
  const asset = PORTFOLIO_ASSETS.find(a => a.symbol === symbol);
  if (!asset) return res.status(404).json({ error: 'Asset not found' });

  try {
    let candles;
    if (asset.source === 'binance') {
      const coinMap = { 'BTCUSDT': 'BTC-USD', 'ETHUSDT': 'ETH-USD', 'XRPUSDT': 'XRP-USD' ,'SOLUSDT':  'SOL-USD', 'DOGEUSDT': 'DOGE-USD', 'BNBUSDT': 'BNB-USD', 'AVAXUSDT': 'AVAX-USD', 'ADAUSDT': 'ADA-USD', 'DOTUSDT': 'DOT-USD', 'LINKUSDT': 'LINK-USD' };
      const yahooSymbol = coinMap[symbol];
      const d = new Date(); d.setFullYear(d.getFullYear() - 1);
      const result = await yf.chart(yahooSymbol, { interval: '1d', period1: d.toISOString().split('T')[0] });
      candles = result.quotes.filter(q => q.open && q.high && q.low && q.close).map(q => ({
        time:  Math.floor(new Date(q.date).getTime() / 1000),
        open:  q.open, high: q.high, low: q.low, close: q.close,
      }));
    } else {
      const yahooSymbolMap = { 'ORAN': 'ORA.PA', 'IDEXY': 'ITX.MC', 'ALIZF': 'ALV.DE', 'BAYZF': 'BAYN.DE' };
      const yahooSym = yahooSymbolMap[symbol] || symbol;
      const d = new Date(); d.setFullYear(d.getFullYear() - 1);
      const result = await yf.chart(yahooSym, { interval: '1d', period1: d.toISOString().split('T')[0] });
      candles = result.quotes.filter(q => q.open && q.high && q.low && q.close).map(q => ({
        time:  Math.floor(new Date(q.date).getTime() / 1000),
        open:  q.open, high: q.high, low: q.low, close: q.close,
      }));
    }
    res.json(candles);
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});
const MIN_PORTFOLIO_SNAPSHOT_VALUE = 100; // below $100 is always a bug; initial capital is $50k

app.post('/portfolio/snapshot', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  let decoded, slot;
  try {
    decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    slot = Number(req.body?.slot ?? req.query?.slot) === 1 ? 1 : 0;

    // Guard: skip if portfolio hasn't been initialized yet — avoids storing $50k fallback as a real baseline.
    const portfolioExists = !!(await Portfolio.exists(portfolioFilter(decoded.id, slot)));
    if (!portfolioExists) return res.json({ ok: true, skipped: true });

    const totalValue = await getPortfolioValue(decoded.id, slot);
    if (!Number.isFinite(totalValue)) {
      console.warn(`[snapshot] Non-finite totalValue (${totalValue}) for userId=${decoded.id} slot=${slot} — skipping; possible data corruption`);
      return res.json({ ok: true, skipped: true });
    }
    if (totalValue < MIN_PORTFOLIO_SNAPSHOT_VALUE) {
      console.warn(`[snapshot] Skipped suspiciously low equity $${totalValue.toFixed(4)} for userId=${decoded.id} slot=${slot}`);
      return res.json({ ok: true, skipped: true });
    }

    const date = new Date().toISOString().split('T')[0];

    // PortfolioHistory: always overwrite (used for the chart, not for weekly %)
    const histFilter = slot === 1
      ? { userId: decoded.id, date, slot: 1 }
      : { userId: decoded.id, date, slot: { $in: [0, null] } };
    await PortfolioHistory.findOneAndUpdate(histFilter, { $set: { totalValue, slot } }, { upsert: true });

    res.json({ ok: true });
  } catch (err) {
    console.error(`[snapshot] userId=${decoded?.id} slot=${slot} error: ${err.message}\n${err.stack}`);
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/portfolio/history', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const slot = Number(req.query?.slot) === 1 ? 1 : 0;
    const histQuery = slot === 1
      ? { userId: decoded.id, slot: 1 }
      : { userId: decoded.id, slot: { $in: [0, null] } };
    const history = await PortfolioHistory.find(histQuery).sort({ date: 1 });
    res.json(history);
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});
app.get('/portfolio/clear-cache', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try { jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET); } 
  catch { return res.status(401).json({ error: 'Invalid token' }); }
  try {
    const keys = PORTFOLIO_ASSETS
      .filter(a => a.source === 'finnhub')
      .map(a => `price:${a.symbol}`);
    await Promise.all(keys.map(k => redis.del(k)));
    res.json({ ok: true, cleared: keys.length });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

app.get('/portfolio/leaderboard', async (req, res) => {
  try {
    const portfolios = await Portfolio.find({}).populate('userId', 'name avatar customAvatar username activeCosmetics battlePassMechanics');
    const prices     = await Promise.all(PORTFOLIO_ASSETS.map(a => getPrice(a).catch(() => null)));
    const priceMap   = {};
    prices.filter(Boolean).forEach(p => { priceMap[p.symbol] = p.price; });

    // Resolve caller identity from token (optional — no auth required for this endpoint)
    let callerId = null;
    try {
      const auth = req.headers.authorization;
      if (auth) callerId = String(jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET).id);
    } catch (_) {}

    const allLeaderboard = portfolios.map(p => {
      const slotNum  = p.slot ?? 0;
      const ownerId  = String(p.userId?._id || '');
      const invested = p.positions.reduce((s, pos) => {
        const price = priceMap[pos.symbol] || pos.avgPrice;
        return s + price * pos.qty;
      }, 0);
      const totalValue = p.cash + invested;
      const returnPct  = ((totalValue - 50000) / 50000) * 100;
      return {
        // _ownerId kept in-memory only for sort and userPosition lookup
        _ownerId:        ownerId,
        name:            p.userId?.username || p.userId?.name || 'Anonymous',
        username:        p.userId?.username || null,
        avatar:          p.userId?.avatar   || null,
        customAvatar:    p.userId?.customAvatar || null,
        activeCosmetics: p.userId?.activeCosmetics || {},
        hasVerifiedBadge: p.userId?.battlePassMechanics?.includes('mechanic_verified_badge') || false,
        totalValue,
        returnPct,
        slot:            slotNum,
        isMe:            callerId ? callerId === ownerId : false,
      };
    })
    .filter(p => p.totalValue !== 50000)
    .sort((a, b) => {
      if (b.returnPct !== a.returnPct) return b.returnPct - a.returnPct;
      if (b.totalValue !== a.totalValue) return b.totalValue - a.totalValue;
      return a._ownerId < b._ownerId ? -1 : 1;
    });

    const top10 = allLeaderboard.slice(0, 10).map(({ _ownerId, ...pub }) => pub);
    let userPosition = null;
    if (callerId) {
      const allEntries = allLeaderboard.map((e, idx) => ({ ...e, rank: idx + 1 }));
      const outsideTop10 = allEntries.filter(e => e._ownerId === callerId && e.rank > 10);
      if (outsideTop10.length > 0) {
        const { _ownerId, ...best } = outsideTop10.reduce((a, b) => a.rank < b.rank ? a : b);
        userPosition = { rank: best.rank, returnPct: best.returnPct, totalValue: best.totalValue, name: best.name, username: best.username, avatar: best.avatar, customAvatar: best.customAvatar, activeCosmetics: best.activeCosmetics, hasVerifiedBadge: best.hasVerifiedBadge, slot: best.slot, isMe: true };
      }
    }
    res.json({ leaderboard: top10, userPosition });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});
async function getPortfolioValue(userId, slot = 0) {
  try {
    const portfolio = await Portfolio.findOne(portfolioFilter(userId, slot));
    if (!portfolio) return 50000;
    const priceMap = {};
    // Use getPrice() so we always get a live price even if Redis is cold (e.g. Monday 00:05 UTC cron).
    // Reading only from Redis caused the weekly snapshot to save cost-basis ($50k) instead of
    // market value when the price cache had expired overnight.
    await Promise.all(PORTFOLIO_ASSETS.map(async a => {
      try {
        const p = await getPrice(a);
        if (p) priceMap[p.symbol] = p.price;
      } catch {}
    }));
    // Include cash reserved for pending buy orders — without this, an all-in
    // user with no positions yet shows near-zero equity and corrupts the snapshot baseline.
    const PortfolioOrder = mongoose.model('PortfolioOrder');
    const orderSlotFilter = slot === 1 ? { slot: 1 } : { slot: { $in: [0, null] } };
    const pendingBuys = await PortfolioOrder.find({ userId, ...orderSlotFilter, type: 'buy', status: { $in: ['pending', 'processing'] } });
    const reservedCash = pendingBuys.reduce((s, o) => s + (o.reservedCash || 0), 0);
    const invested = portfolio.positions.reduce((s, pos) => s + (priceMap[pos.symbol] || pos.avgPrice) * pos.qty, 0);
    return portfolio.cash + reservedCash + invested;
  } catch { return 50000; }
}

// ── Portfolio duels ───────────────────────────────────────────────
app.post('/portfolio/duel/challenge', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const { username } = req.body;
    const target = await User.findOne({ username: username.toLowerCase() });
    if (!target) return res.status(404).json({ error: 'User not found' });
    const friendship = await Friendship.findOne({
      $or: [{ requester: decoded.id, recipient: target._id }, { requester: target._id, recipient: decoded.id }],
      status: 'accepted',
    });
    if (!friendship) return res.status(403).json({ error: 'Not friends' });
    const existing = await PortfolioDuel.findOne({
      $or: [{ challenger: decoded.id, opponent: target._id }, { challenger: target._id, opponent: decoded.id }],
      status: { $in: ['pending', 'active'] },
    });
    if (existing) return res.status(400).json({ error: 'Already have an active duel' });
    const duel = await PortfolioDuel.create({ challenger: decoded.id, opponent: target._id });
    res.json({ ok: true, duelId: duel._id });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.post('/portfolio/duel/accept/:duelId', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const duel = await PortfolioDuel.findOne({ _id: req.params.duelId, opponent: decoded.id, status: 'pending' });
    if (!duel) return res.status(404).json({ error: 'Duel not found' });
    const [cVal, oVal] = await Promise.all([getPortfolioValue(duel.challenger), getPortfolioValue(duel.opponent)]);
    const startDate = new Date().toISOString().split('T')[0];
    const endD = new Date(); endD.setDate(endD.getDate() + 7);
    const endDate = endD.toISOString().split('T')[0];
    duel.status = 'active'; duel.startDate = startDate; duel.endDate = endDate;
    duel.challengerStartValue = cVal; duel.opponentStartValue = oVal;
    await duel.save();
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.post('/portfolio/duel/reject/:duelId', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    await PortfolioDuel.findOneAndDelete({ _id: req.params.duelId, opponent: decoded.id, status: 'pending' });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.get('/portfolio/duel/pending', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const duels = await PortfolioDuel.find({ opponent: decoded.id, status: 'pending' })
      .populate('challenger', 'name avatar customAvatar username');
    res.json(duels.map(d => ({
      id:         d._id,
      challenger: { name: d.challenger.name, username: d.challenger.username, avatar: d.challenger.avatar, customAvatar: d.challenger.customAvatar || null },
      createdAt:  d.createdAt,
    })));
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.get('/portfolio/duel/active', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const duel = await PortfolioDuel.findOne({
      $or: [{ challenger: decoded.id }, { opponent: decoded.id }],
      status: 'active',
    }).populate('challenger', 'name avatar customAvatar username')
      .populate('opponent',   'name avatar customAvatar username');
    if (!duel) return res.json(null);
    const [cVal, oVal] = await Promise.all([getPortfolioValue(duel.challenger._id), getPortfolioValue(duel.opponent._id)]);
    const endDate  = new Date(duel.endDate);
    const daysLeft = Math.max(0, Math.ceil((endDate - new Date()) / 86400000));
    res.json({
      id: duel._id,
      challenger: { name: duel.challenger.name, username: duel.challenger.username, avatar: duel.challenger.avatar, customAvatar: duel.challenger.customAvatar, returnPct: ((cVal - duel.challengerStartValue) / duel.challengerStartValue) * 100, currentValue: cVal },
      opponent:   { name: duel.opponent.name,   username: duel.opponent.username,   avatar: duel.opponent.avatar,   customAvatar: duel.opponent.customAvatar,   returnPct: ((oVal - duel.opponentStartValue)   / duel.opponentStartValue)   * 100, currentValue: oVal },
      startDate: duel.startDate, endDate: duel.endDate, daysLeft,
    });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

// ── Auth helpers ──────────────────────────────────────────────────
function verifyToken(req) {
  const auth = req.headers.authorization;
  const cookieToken = req.cookies?.tradaria_session;
  const token = auth ? auth.replace('Bearer ', '') : cookieToken;
  if (!token) return null;
  try { return jwt.verify(token, JWT_SECRET); } catch { return null; }
}

async function verifyTokenBlacklisted(req) {
  const auth = req.headers.authorization;
  if (!auth) return null;
  const token = auth.replace('Bearer ', '');
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const blacklisted = await redis.get(`blacklist:${token}`);
    if (blacklisted) return null;
    return decoded;
  } catch { return null; }
}

// ── Friends routes ────────────────────────────────────────────────

app.post('/friends/request', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const { username } = req.body;
    if (!username) return res.status(400).json({ error: 'Username required' });
    const recipient = await User.findOne({ username: username.toLowerCase() });
    if (!recipient) return res.status(404).json({ error: 'User not found' });
    if (recipient._id.equals(decoded.id)) return res.status(400).json({ error: 'Cannot add yourself' });
    const existing = await Friendship.findOne({
      $or: [
        { requester: decoded.id, recipient: recipient._id },
        { requester: recipient._id, recipient: decoded.id },
      ],
    });
    if (existing) return res.status(400).json({ error: existing.status === 'accepted' ? 'Already friends' : 'Request already sent' });
    await Friendship.create({ requester: decoded.id, recipient: recipient._id });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.post('/friends/accept', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const { friendshipId } = req.body;
    const friendship = await Friendship.findOne({ _id: friendshipId, recipient: decoded.id, status: 'pending' });
    if (!friendship) return res.status(404).json({ error: 'Request not found' });
    friendship.status = 'accepted';
    await friendship.save();
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.post('/friends/reject', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const { friendshipId } = req.body;
    const friendship = await Friendship.findOne({ _id: friendshipId, recipient: decoded.id, status: 'pending' });
    if (!friendship) return res.status(404).json({ error: 'Request not found' });
    await friendship.deleteOne();
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.get('/friends/list', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const friendships = await Friendship.find({
      $or: [{ requester: decoded.id }, { recipient: decoded.id }],
      status: 'accepted',
    }).populate('requester', 'name avatar customAvatar username xp badges activeCosmetics battlePassMechanics')
      .populate('recipient', 'name avatar customAvatar username xp badges activeCosmetics battlePassMechanics');
    const validFriendships = friendships.filter(f => f.requester && f.recipient);
    const friends = validFriendships.map(f => {
      const friend = f.requester._id.equals(decoded.id) ? f.recipient : f.requester;
      return { friendshipId: f._id, id: friend._id, name: friend.name, avatar: friend.avatar, customAvatar: friend.customAvatar || null, activeCosmetics: friend.activeCosmetics || {}, username: friend.username, xp: friend.xp, badges: friend.badges, hasVerifiedBadge: friend.battlePassMechanics?.includes('mechanic_verified_badge') || false };
    });
    res.json(friends);
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.get('/friends/pending', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const pending = await Friendship.find({ recipient: decoded.id, status: 'pending' })
      .populate('requester', 'name avatar customAvatar username xp activeCosmetics battlePassMechanics');
    const validPending = pending.filter(f => f.requester);
    const requests = validPending.map(f => ({
      friendshipId:    f._id,
      id:              f.requester._id,
      name:            f.requester.name,
      avatar:          f.requester.avatar,
      customAvatar:    f.requester.customAvatar || null,
      activeCosmetics: f.requester.activeCosmetics || {},
      username:        f.requester.username,
      xp:              f.requester.xp,
      createdAt:       f.createdAt,
      hasVerifiedBadge: f.requester.battlePassMechanics?.includes('mechanic_verified_badge') || false,
    }));
    res.json(requests);
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.delete('/friends/:userId', writeLimiter, async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const { userId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(userId)) return res.status(400).json({ error: 'Invalid user id' });
    if (decoded.id === userId) return res.status(400).json({ error: 'Cannot remove yourself' });
    const myId    = new mongoose.Types.ObjectId(decoded.id);
    const theirId = new mongoose.Types.ObjectId(userId);
    await Friendship.deleteOne({
      $or: [{ requester: myId, recipient: theirId }, { requester: theirId, recipient: myId }],
      status: 'accepted',
    });
    await PortfolioDuel.deleteMany({
      $or: [{ challenger: myId, opponent: theirId }, { challenger: theirId, opponent: myId }],
      status: 'pending',
    });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.get('/friends/profile/:username', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const target = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!target) return res.status(404).json({ error: 'User not found' });
    let portfolioReturn = null;
    try {
      const portfolio = await Portfolio.findOne({ userId: target._id });
      if (portfolio) {
        const priceMap = {};
        await Promise.all(PORTFOLIO_ASSETS.map(async a => {
          try {
            const c = await redis.get(`price_v2:${a.symbol}`);
            if (c) { const p = typeof c === 'string' ? JSON.parse(c) : c; priceMap[p.symbol] = p.price; }
          } catch {}
        }));
        const invested = portfolio.positions.reduce((s, pos) => s + (priceMap[pos.symbol] || pos.avgPrice) * pos.qty, 0);
        portfolioReturn = ((portfolio.cash + invested - 50000) / 50000) * 100;
      }
    } catch {}
    const friendship = await Friendship.findOne({
      $or: [{ requester: decoded.id, recipient: target._id }, { requester: target._id, recipient: decoded.id }],
    });
    res.json({
      id:              target._id,
      name:            target.name,
      avatar:          target.avatar,
      customAvatar:    target.customAvatar || null,
      activeCosmetics: target.activeCosmetics || {},
      username:        target.username,
      xp:              target.xp,
      badges:          target.badges,
      portfolioReturn,
      hasVerifiedBadge: target.battlePassMechanics?.includes('mechanic_verified_badge') || false,
      friendshipStatus: friendship?.status || null,
      friendshipId: friendship?._id || null,
      isRequester: friendship ? friendship.requester.equals(decoded.id) : null,
    });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.get('/u/:username', async (req, res) => {
  res.header('Access-Control-Allow-Origin', '*');
  try {
    const target = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!target) return res.status(404).json({ error: 'User not found' });

    let portfolioReturn = null, totalValue = null, enrichedPositions = null;
    let portfolio2Return = null, totalValue2 = null, enrichedPositions2 = null;
    try {
      const portfolio = await Portfolio.findOne(portfolioFilter(target._id, 0));
      if (portfolio) {
        const priceMap = {};
        await Promise.all(PORTFOLIO_ASSETS.map(async a => {
          try {
            const c = await redis.get(`price_v2:${a.symbol}`);
            if (c) { const p = typeof c === 'string' ? JSON.parse(c) : c; priceMap[p.symbol] = p.price; }
          } catch {}
        }));
        const invested = portfolio.positions.reduce((s, pos) => s + (priceMap[pos.symbol] || pos.avgPrice) * pos.qty, 0);
        totalValue = portfolio.cash + invested;
        portfolioReturn = ((totalValue - 50000) / 50000) * 100;
        enrichedPositions = portfolio.positions.map(pos => {
          const currentPrice = priceMap[pos.symbol] || pos.avgPrice;
          const currentValue = currentPrice * pos.qty;
          const costBasis    = pos.avgPrice * pos.qty;
          const pnl          = currentValue - costBasis;
          return { symbol: pos.symbol, name: pos.name, type: pos.type, qty: pos.qty, avgPrice: pos.avgPrice, currentPrice, currentValue, pnl, pnlPct: costBasis > 0 ? (pnl / costBasis) * 100 : 0 };
        });

        if (target.battlePassMechanics?.includes('mechanic_portfolio_double')) {
          try {
            const portfolio2 = await Portfolio.findOne({ userId: target._id, slot: 1 });
            if (portfolio2) {
              const invested2 = portfolio2.positions.reduce((s, pos) => s + (priceMap[pos.symbol] || pos.avgPrice) * pos.qty, 0);
              totalValue2 = portfolio2.cash + invested2;
              portfolio2Return = ((totalValue2 - 50000) / 50000) * 100;
              enrichedPositions2 = portfolio2.positions.map(pos => {
                const currentPrice = priceMap[pos.symbol] || pos.avgPrice;
                const currentValue = currentPrice * pos.qty;
                const costBasis = pos.avgPrice * pos.qty;
                const pnl = currentValue - costBasis;
                return { symbol: pos.symbol, name: pos.name, type: pos.type, qty: pos.qty, avgPrice: pos.avgPrice, currentPrice, currentValue, pnl, pnlPct: costBasis > 0 ? (pnl / costBasis) * 100 : 0 };
              });
            }
          } catch {}
        }
      }
    } catch {}

    let friendshipStatus = null;
    let requesterMechanics = [];
    const decoded = verifyToken(req);
    if (decoded) {
      try {
        if (decoded.id !== target._id.toString()) {
          const fr = await Friendship.findOne({
            $or: [{ requester: decoded.id, recipient: target._id }, { requester: target._id, recipient: decoded.id }],
          });
          friendshipStatus = fr?.status || null;
        }
        const requester = await User.findById(decoded.id).select('battlePassMechanics');
        requesterMechanics = requester?.battlePassMechanics || [];
      } catch {}
    }

    res.json({
      username:         target.username,
      googleId:         target.googleId,
      name:             target.name,
      avatar:           target.avatar,
      customAvatar:     target.customAvatar || null,
      activeCosmetics:  target.activeCosmetics || {},
      hasVerifiedBadge: target.battlePassMechanics?.includes('mechanic_verified_badge') || false,
      xp:               target.xp,
      badges:           target.badges,
      dailyStreak:      target.dailyStreak,
      portfolioReturn,
      totalValue,
      positions:        requesterMechanics.includes('mechanic_portfolio_view') ? enrichedPositions : null,
      portfolio2Return,
      totalValue2,
      positions2:      requesterMechanics.includes('mechanic_portfolio_view') ? enrichedPositions2 : null,
      joinedAt:        target.createdAt,
      friendshipStatus,
      isPro:           target.isPro || false,
      hasVerifiedBadge: target.battlePassMechanics?.includes('mechanic_verified_badge') || false,
    });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.use('/academy', require('./routes/academy'));
const { router: battlePassRouter, addBattlePassProgress, processGameBpProgress, processDailyBpProgress, processArenaWinBpProgress, checkCompletionBpMissions } = require('./routes/battlepass');
app.use('/battle-pass', battlePassRouter);

// ── Stripe academy billing portal ─────────────────────────────────
app.post('/stripe/academy-portal', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token' });
  try {
    const decoded  = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
    const { academyId } = req.body;
    const Academy  = mongoose.model('Academy');
    const academy  = await Academy.findById(academyId);
    if (!academy) return res.status(404).json({ error: 'Academia no encontrada' });
    if (academy.ownerId.toString() !== decoded.id)
      return res.status(403).json({ error: 'No autorizado' });
    if (!academy.stripeCustomerId)
      return res.status(400).json({ error: 'No hay suscripción activa' });
    const session = await stripe.billingPortal.sessions.create({
      customer:   academy.stripeCustomerId,
      return_url: 'https://tradiko.dev/teacher-dashboard',
    });
    res.json({ url: session.url });
  } catch (err) {
    console.error('Academy portal error:', err.message);
    res.status(500).json({ error: 'Portal failed' });
  }
});

// ── Academy trial expiry cron (every 24h) ─────────────────────────
setInterval(async () => {
  try {
    const Academy = mongoose.model('Academy');
    const expired = await Academy.find({
      trialEndsAt:          { $lt: new Date() },
      isActive:             true,
      stripeSubscriptionId: null,
    });
    for (const academy of expired) {
      academy.isActive = false;
      await academy.save();
      await User.updateMany({ _id: { $in: academy.students } }, { isAcademyPro: false });
      console.log(`Academy ${academy._id} trial expired`);
    }
    if (expired.length) console.log(`Expired ${expired.length} academy trial(s)`);
  } catch (err) { console.error('Trial expiry cron error:', err.message); }
}, 24 * 60 * 60 * 1000);

// ── Price alerts ──────────────────────────────────────────────────
app.get('/api/alerts', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'Unauthorized' });
  const user = await User.findById(decoded.id).select('isPro');
  if (!user?.isPro) return res.status(403).json({ error: 'Pro required' });
  const alerts = await PriceAlert.find({ userId: decoded.id, triggered: false });
  res.json(alerts);
});

app.post('/api/alerts', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'Unauthorized' });
  const user = await User.findById(decoded.id).select('isPro');
  if (!user?.isPro) return res.status(403).json({ error: 'Pro required' });
  const { ticker, targetPrice, condition } = req.body;
  const validTickers = new Set(PORTFOLIO_ASSETS.map(a => a.symbol));
  if (!ticker || !validTickers.has(ticker) || !targetPrice || !['above', 'below'].includes(condition))
    return res.status(400).json({ error: 'Invalid params' });
  await PriceAlert.deleteMany({ userId: decoded.id, ticker, triggered: false });
  const alert = await PriceAlert.create({ userId: decoded.id, ticker, targetPrice, condition });
  res.json({ ok: true, alert });
});

app.delete('/api/alerts/:id', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'Unauthorized' });
  await PriceAlert.deleteOne({ _id: req.params.id, userId: decoded.id });
  res.json({ ok: true });
});

// ── Position notes (Pro) ─────────────────────────────────────────
app.get('/api/portfolio/notes', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const user = await User.findById(decoded.id).select('isPro');
    if (!user?.isPro) return res.status(403).json({ error: 'Pro required' });
    const notes = await PositionNote.find({ userId: decoded.id });
    res.json(notes);
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.post('/api/portfolio/note', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const user = await User.findById(decoded.id).select('isPro');
    if (!user?.isPro) return res.status(403).json({ error: 'Pro required' });
    const { ticker, note } = req.body;
    if (!ticker || !note?.trim()) return res.status(400).json({ error: 'ticker and note required' });
    const saved = await PositionNote.findOneAndUpdate(
      { userId: decoded.id, ticker },
      { note: note.trim(), updatedAt: new Date() },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    res.json({ ok: true, note: saved });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.delete('/api/portfolio/note/:ticker', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    await PositionNote.deleteOne({ userId: decoded.id, ticker: req.params.ticker });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

// ── Portfolio compare vs #1 (Pro) ─────────────────────────────────
app.get('/api/portfolio/compare', async (req, res) => {
  const decoded = verifyToken(req);
  if (!decoded) return res.status(401).json({ error: 'No token' });
  try {
    const user = await User.findById(decoded.id).select('isPro');
    if (!user?.isPro) return res.status(403).json({ error: 'Pro required' });
    const myPortfolio = await Portfolio.findOne({ userId: decoded.id });
    if (!myPortfolio) return res.json({ top1: null, onlyInTop1: [], inCommon: [], onlyInMe: [] });
    // Read cached prices
    const keys = PORTFOLIO_ASSETS.map(a => `price_v2:${a.symbol}`);
    let rawValues;
    try { rawValues = await redis.mget(...keys); } catch { rawValues = []; }
    const priceMap = {};
    (rawValues || []).forEach(v => {
      if (!v) return;
      try { const p = typeof v === 'string' ? JSON.parse(v) : v; if (p?.symbol) priceMap[p.symbol] = p.price; } catch {}
    });
    // Rank all portfolios
    const allPortfolios = await Portfolio.find({}).populate('userId', 'name username');
    const ranked = allPortfolios
      .map(p => {
        const invested   = p.positions.reduce((s, pos) => s + (priceMap[pos.symbol] || pos.avgPrice) * pos.qty, 0);
        const totalValue = p.cash + invested;
        const returnPct  = ((totalValue - 50000) / 50000) * 100;
        return { p, totalValue, returnPct, u: p.userId };
      })
      .filter(e => e.totalValue !== 50000)
      .sort((a, b) => b.returnPct - a.returnPct);
    if (ranked.length === 0) return res.json({ top1: null, onlyInTop1: [], inCommon: [], onlyInMe: [] });
    const top1Entry     = ranked[0];
    const top1Portfolio = top1Entry.p;
    const mySymbols   = new Set(myPortfolio.positions.map(p => p.symbol));
    const top1Symbols = new Set(top1Portfolio.positions.map(p => p.symbol));
    const calcReturn = (sym, positions) => {
      const pos = positions.find(p => p.symbol === sym);
      if (!pos) return 0;
      return ((( priceMap[sym] || pos.avgPrice) - pos.avgPrice) / pos.avgPrice) * 100;
    };
    const myTotalValue = myPortfolio.cash + myPortfolio.positions.reduce((s, p) => s + (priceMap[p.symbol] || p.avgPrice) * p.qty, 0);
    res.json({
      top1: {
        username:   top1Entry.u?.username || top1Entry.u?.name || 'Anonymous',
        returnPct:  top1Entry.returnPct,
        totalValue: top1Entry.totalValue,
      },
      myReturnPct: ((myTotalValue - 50000) / 50000) * 100,
      onlyInTop1: [...top1Symbols].filter(s => !mySymbols.has(s)).map(s => {
        const pos = top1Portfolio.positions.find(p => p.symbol === s);
        return { symbol: s, name: pos?.name || s, type: pos?.type, top1Return: calcReturn(s, top1Portfolio.positions) };
      }),
      inCommon: [...mySymbols].filter(s => top1Symbols.has(s)).map(s => {
        const pos = myPortfolio.positions.find(p => p.symbol === s);
        return { symbol: s, name: pos?.name || s, type: pos?.type, myReturn: calcReturn(s, myPortfolio.positions), top1Return: calcReturn(s, top1Portfolio.positions) };
      }),
      onlyInMe: [...mySymbols].filter(s => !top1Symbols.has(s)).map(s => {
        const pos = myPortfolio.positions.find(p => p.symbol === s);
        return { symbol: s, name: pos?.name || s, type: pos?.type, myReturn: calcReturn(s, myPortfolio.positions) };
      }),
    });
  } catch (err) { res.status(500).json({ error: 'internal_error' }); }
});

app.get('/', (req, res) => res.json({ status: 'ok' }));

// ── Trading Mode — price adapter + routes (Fase 1-2) ─────────────
const { priceRouter }         = require('./trading/priceProvider');
const { StubPriceProvider }   = require('./trading/stubProvider');
const tradingStub = new StubPriceProvider(redis);
priceRouter.register('stub', tradingStub);

if (process.env.USE_UPSCALE_PRICES === 'true') {
  const apiKey = process.env.UPSCALE_API_KEY;
  if (!apiKey) {
    console.error('[trading] USE_UPSCALE_PRICES=true pero falta UPSCALE_API_KEY — usando stub');
  } else {
    const { UpscalePriceProvider } = require('./trading/upscaleProvider');
    const upscale = new UpscalePriceProvider({ apiKey, fallback: tradingStub });
    upscale.start()
      .then(() => {
        priceRouter.register('upscale', upscale);
        priceRouter.setDefault('upscale');
        console.log('[trading] UpscalePriceProvider activo — precios reales');
      })
      .catch(err => {
        console.error('[trading] UpscalePriceProvider falló al iniciar, usando stub:', err.message);
      });
  }
} else {
  console.log('[trading] StubPriceProvider activo (USE_UPSCALE_PRICES no activado)');
}

app.use('/api/trading', require('./routes/trading'));

// ⚠️  DEV-ONLY — price override endpoints (Fase 1 testing).
// La condición NODE_ENV aquí es la primera capa de seguridad:
// en producción este router no se monta en absoluto.
// La segunda capa está dentro del router (x-admin-secret).
if (process.env.NODE_ENV !== 'production') {
  const { makeTradingAdminRouter } = require('./routes/tradingAdmin');
  app.use('/api/admin/trading', makeTradingAdminRouter(redis, ADMIN_SECRET));
  console.log('[trading] admin override endpoints registered (dev only)');
}

// ── Trading Mode background worker (Fase 4) ───────────────────────────────────
const { runTradingWorker } = require('./trading/worker');
const { checkMarginLevel, checkStopLossTakeProfit, getTradingEquity } = require('./routes/trading');
runTradingWorker(checkStopLossTakeProfit, checkMarginLevel);

// ── Trading social crons (Fase 5) ─────────────────────────────────────────────

// Daily equity snapshot at 23:30 UTC for all trading accounts
cron.schedule('30 23 * * *', async () => {
  try {
    const TradingAccount        = mongoose.model('TradingAccount');
    const TradingPosition       = mongoose.model('TradingPosition');
    const TradingAccountHistory = mongoose.model('TradingAccountHistory');

    const date     = new Date().toISOString().split('T')[0];
    const accounts = await TradingAccount.find({});
    const allPositions = await TradingPosition.find({});

    // Group positions by userId
    const posMap = {};
    for (const pos of allPositions) {
      const uid = pos.userId.toString();
      if (!posMap[uid]) posMap[uid] = [];
      posMap[uid].push(pos);
    }

    // Batch price fetch for all unique symbols
    const uniqueSymbols = [...new Set(allPositions.map(p => p.symbol))];
    const priceMap = {};
    await Promise.all(uniqueSymbols.map(async sym => {
      try {
        priceMap[sym] = await priceRouter.getPrice(sym);
      } catch {}
    }));

    let saved = 0;
    for (const account of accounts) {
      try {
        const uid       = account.userId.toString();
        const positions = posMap[uid] || [];
        const totalPnl  = positions.reduce((s, pos) => {
          const priceObj = priceMap[pos.symbol] || { bid: pos.entryPrice, ask: pos.entryPrice };
          const close    = pos.direction === 'long' ? priceObj.bid : priceObj.ask;
          const pnl      = pos.direction === 'long'
            ? (close - pos.entryPrice) * pos.contractSize * pos.lots
            : (pos.entryPrice - close) * pos.contractSize * pos.lots;
          return s + pnl;
        }, 0);
        const equity = account.balance + totalPnl;
        await TradingAccountHistory.findOneAndUpdate(
          { userId: account.userId, date },
          { equity },
          { upsert: true }
        );
        saved++;
      } catch {}
    }
    console.log(`[trading-snapshot-cron] ${saved}/${accounts.length} equity snapshots saved for ${date}`);
  } catch (err) {
    console.error('[trading-snapshot-cron] Error:', err.message);
  }
});

// Daily cron to close expired trading duels (00:05 UTC)
cron.schedule('5 0 * * *', async () => {
  try {
    const TradingDuel = mongoose.model('TradingDuel');
    const today = new Date().toISOString().split('T')[0];
    const expired = await TradingDuel.find({ status: 'active', endDate: { $lte: today } });
    for (const duel of expired) {
      try {
        const [cEquity, oEquity] = await Promise.all([
          getTradingEquity(duel.challenger),
          getTradingEquity(duel.opponent),
        ]);
        const cReturn = (cEquity - duel.challengerStartEquity) / duel.challengerStartEquity;
        const oReturn = (oEquity - duel.opponentStartEquity)   / duel.opponentStartEquity;
        duel.status = 'finished';
        duel.winner = cReturn >= oReturn ? duel.challenger : duel.opponent;
        await duel.save();
      } catch {}
    }
    if (expired.length > 0)
      console.log(`[trading-duel-cron] Closed ${expired.length} expired duel(s)`);
  } catch (err) {
    console.error('[trading-duel-cron] Error:', err.message);
  }
});

// ── 404 JSON for unknown routes ───────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'not_found' });
});

// ── Global error middleware ───────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[unhandled error]', err.message);
  res.status(500).json({ error: 'internal_error' });
});

// ── Start ─────────────────────────────────────────────────────────
httpServer.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`PUSH_ENABLED=${PUSH_ENABLED}, RAILWAY_ENVIRONMENT_NAME=${process.env.RAILWAY_ENVIRONMENT_NAME || '(unset)'}, pid=${process.pid}`);
  // Remove scores that exceed the maximum possible tournament score
  const maxScore = TOTAL_ROUNDS * 100;
  Score.deleteMany({ weekId: getWeekId(), score: { $gt: maxScore } })
    .then(r => { if (r.deletedCount > 0) console.log(`Removed ${r.deletedCount} invalid tournament score(s)`); })
    .catch(e => console.error('Score cleanup error:', e.message));
});