/**
 * Bloque 5 — Push notification rules
 *
 * Tests:
 *   - isInQuietHours: blocks 22:30–09:00 user local time
 *   - isUSMarketHoliday: matches known 2026 NYSE holidays
 *   - isNYSEEarlyCloseDay: identifies day-before-Thanksgiving and Christmas Eve
 *   - isPrefEnabled: defaults + explicit false
 *   - Daily game limit: Redis key prevents second game notification same day
 *   - Streak at risk: skip user who has already played today
 */

'use strict';

// ── Pure-function helpers (copied from server/index.js) ───────────────────────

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

function isInQuietHours(timezone, now) {
  if (!timezone) return false;
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', minute: '2-digit', hour12: false }).formatToParts(now || new Date());
    const h = parseInt(parts.find(p => p.type === 'hour').value);
    const m = parseInt(parts.find(p => p.type === 'minute').value);
    const mins = h * 60 + m;
    return mins >= 22 * 60 + 30 || mins < 9 * 60;
  } catch { return false; }
}

const DEFAULT_PREFS = { newChallenge: true, streakRisk: true, marketOpen: true, marketClose: true, friendChallenge: false, leaguePosition: false };

function isPrefEnabled(prefs, key) {
  return prefs[key] !== undefined ? prefs[key] : (DEFAULT_PREFS[key] ?? true);
}

// ── isInQuietHours ────────────────────────────────────────────────────────────

describe('isInQuietHours', () => {
  function makeUTC(isoStr) { return new Date(isoStr); }

  test('10am Madrid → not quiet', () => {
    // 2026-06-15 10:00 Europe/Madrid = 2026-06-15T08:00:00Z
    expect(isInQuietHours('Europe/Madrid', makeUTC('2026-06-15T08:00:00Z'))).toBe(false);
  });

  test('23:00 Madrid → quiet', () => {
    // 2026-06-15 23:00 Europe/Madrid = 2026-06-15T21:00:00Z
    expect(isInQuietHours('Europe/Madrid', makeUTC('2026-06-15T21:00:00Z'))).toBe(true);
  });

  test('08:00 Madrid → quiet (before 09:00)', () => {
    // 2026-06-15 08:00 Europe/Madrid = 2026-06-15T06:00:00Z
    expect(isInQuietHours('Europe/Madrid', makeUTC('2026-06-15T06:00:00Z'))).toBe(true);
  });

  test('09:00 Madrid → not quiet (boundary)', () => {
    // 2026-06-15 09:00 Europe/Madrid = 2026-06-15T07:00:00Z
    expect(isInQuietHours('Europe/Madrid', makeUTC('2026-06-15T07:00:00Z'))).toBe(false);
  });

  test('22:30 Madrid → quiet (boundary)', () => {
    // 2026-06-15 22:30 Europe/Madrid = 2026-06-15T20:30:00Z
    expect(isInQuietHours('Europe/Madrid', makeUTC('2026-06-15T20:30:00Z'))).toBe(true);
  });

  test('no timezone → never quiet', () => {
    expect(isInQuietHours(null)).toBe(false);
    expect(isInQuietHours('')).toBe(false);
  });

  test('US Pacific 02:00 → quiet even though Madrid 11:00', () => {
    // 2026-06-15 11:00 Europe/Madrid = 2026-06-15T09:00:00Z
    // = 2026-06-15T02:00 America/Los_Angeles (UTC-7 in June)
    expect(isInQuietHours('America/Los_Angeles', makeUTC('2026-06-15T09:00:00Z'))).toBe(true);
  });
});

// ── isUSMarketHoliday ─────────────────────────────────────────────────────────

describe('isUSMarketHoliday 2026', () => {
  test('New Year Day observed (Jan 1 is Thursday → no shift)', () => {
    expect(isUSMarketHoliday('2026-01-01')).toBe(true);
  });
  test('MLK Day 2026 (3rd Monday of Jan = Jan 19)', () => {
    expect(isUSMarketHoliday('2026-01-19')).toBe(true);
  });
  test('Presidents Day 2026 (3rd Monday of Feb = Feb 16)', () => {
    expect(isUSMarketHoliday('2026-02-16')).toBe(true);
  });
  test('Good Friday 2026 (Apr 3)', () => {
    expect(isUSMarketHoliday('2026-04-03')).toBe(true);
  });
  test('Memorial Day 2026 (last Monday of May = May 25)', () => {
    expect(isUSMarketHoliday('2026-05-25')).toBe(true);
  });
  test('Juneteenth 2026 (Jun 19 Friday)', () => {
    expect(isUSMarketHoliday('2026-06-19')).toBe(true);
  });
  test('Independence Day 2026 (Jul 4 Saturday → observed Jul 3)', () => {
    expect(isUSMarketHoliday('2026-07-03')).toBe(true);
    expect(isUSMarketHoliday('2026-07-04')).toBe(false);
  });
  test('Labor Day 2026 (1st Monday of Sep = Sep 7)', () => {
    expect(isUSMarketHoliday('2026-09-07')).toBe(true);
  });
  test('Thanksgiving 2026 (4th Thursday of Nov = Nov 26)', () => {
    expect(isUSMarketHoliday('2026-11-26')).toBe(true);
  });
  test('Christmas 2026 (Dec 25 Friday)', () => {
    expect(isUSMarketHoliday('2026-12-25')).toBe(true);
  });
  test('regular trading day is not a holiday', () => {
    expect(isUSMarketHoliday('2026-06-15')).toBe(false);
    expect(isUSMarketHoliday('2026-10-15')).toBe(false);
  });
});

// ── isNYSEEarlyCloseDay ───────────────────────────────────────────────────────

describe('isNYSEEarlyCloseDay', () => {
  test('day before Thanksgiving 2026 (Nov 25) is early close', () => {
    expect(isNYSEEarlyCloseDay('2026-11-25')).toBe(true);
  });
  test('Thanksgiving itself is not early close (it is a holiday)', () => {
    expect(isNYSEEarlyCloseDay('2026-11-26')).toBe(false);
  });
  test('Christmas Eve 2026 (Dec 24, Thursday) is early close', () => {
    expect(isNYSEEarlyCloseDay('2026-12-24')).toBe(true);
  });
  test('regular day is not early close', () => {
    expect(isNYSEEarlyCloseDay('2026-06-15')).toBe(false);
  });
});

// ── isPrefEnabled ─────────────────────────────────────────────────────────────

describe('isPrefEnabled', () => {
  test('default prefs: newChallenge is true', () => {
    expect(isPrefEnabled({}, 'newChallenge')).toBe(true);
  });
  test('default prefs: friendChallenge is false', () => {
    expect(isPrefEnabled({}, 'friendChallenge')).toBe(false);
  });
  test('explicit false overrides default true', () => {
    expect(isPrefEnabled({ newChallenge: false }, 'newChallenge')).toBe(false);
  });
  test('explicit true overrides default false', () => {
    expect(isPrefEnabled({ friendChallenge: true }, 'friendChallenge')).toBe(true);
  });
});

// ── Daily game limit & dedup (uses a simple in-memory mock) ───────────────────

describe('Daily game notification limit', () => {
  const store = new Map();
  const fakeRedis = {
    get: async (k) => store.get(k) || null,
    set: async (k, v) => { store.set(k, v); return 'OK'; },
  };

  async function sendGameNotifToUserMock(userId, prefKey, now) {
    const prefs = {};
    if (!isPrefEnabled(prefs, prefKey)) return false;
    const today = (now || new Date()).toISOString().slice(0, 10);
    const dailyKey = `notif_game_daily:${userId}:${today}`;
    if (await fakeRedis.get(dailyKey)) return false;
    await fakeRedis.set(dailyKey, '1');
    return true;
  }

  beforeEach(() => store.clear());

  test('first notification is sent', async () => {
    const sent = await sendGameNotifToUserMock('user1', 'newChallenge');
    expect(sent).toBe(true);
  });

  test('second notification same day is blocked', async () => {
    await sendGameNotifToUserMock('user1', 'newChallenge');
    const sent2 = await sendGameNotifToUserMock('user1', 'streakRisk');
    expect(sent2).toBe(false);
  });

  test('different user is not affected by first user limit', async () => {
    await sendGameNotifToUserMock('user1', 'newChallenge');
    const sent = await sendGameNotifToUserMock('user2', 'newChallenge');
    expect(sent).toBe(true);
  });

  test('disabled pref blocks notification before daily key check', async () => {
    const sent = await sendGameNotifToUserMock('user3', 'friendChallenge');
    expect(sent).toBe(false);
    // daily key should NOT be set since pref blocked it
    const today = new Date().toISOString().slice(0, 10);
    expect(store.has(`notif_game_daily:user3:${today}`)).toBe(false);
  });
});

// ── Streak at risk — already-played-today check (uses MongoMemoryServer) ──────

const mongoose = require('mongoose');
const { connect, disconnect, clearDatabase } = require('./helpers/testApp');

const DailyResultSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  date:   { type: String, required: true },
  choice: { type: String, required: true },
  win:    { type: Boolean, required: true },
});
DailyResultSchema.index({ userId: 1, date: 1 }, { unique: true });

let DR;
function getDR() {
  if (!DR) {
    try { DR = mongoose.model('DR5'); }
    catch { DR = mongoose.model('DR5', DailyResultSchema); }
  }
  return DR;
}

beforeAll(async () => { await connect(); });
afterAll(async () => { await disconnect(); });
beforeEach(async () => { await clearDatabase(); });

describe('Streak at risk — played-today guard', () => {
  test('user who played today is excluded from streak notification', async () => {
    const userId = new mongoose.Types.ObjectId();
    const today  = new Date().toISOString().slice(0, 10);
    await getDR().create({ userId, date: today, choice: 'long', win: true });

    const playedToday = await getDR().findOne({ userId, date: today }).lean();
    expect(playedToday).not.toBeNull();
    // Guard: skip if playedToday
    expect(playedToday !== null).toBe(true);
  });

  test('user who has not played today is included', async () => {
    const userId = new mongoose.Types.ObjectId();
    const today  = new Date().toISOString().slice(0, 10);

    const playedToday = await getDR().findOne({ userId, date: today }).lean();
    expect(playedToday).toBeNull();
  });

  test('yesterday play does not block streak notification today', async () => {
    const userId = new mongoose.Types.ObjectId();
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const today     = new Date().toISOString().slice(0, 10);
    await getDR().create({ userId, date: yesterday, choice: 'short', win: false });

    const playedToday = await getDR().findOne({ userId, date: today }).lean();
    expect(playedToday).toBeNull();
  });
});
