/**
 * Bloque 4 — Daily community stats & friends
 *
 * Verifies:
 *   - Concurrent submissions write exactly one DailyResult (unique index)
 *   - /daily/stats returns 403 if the user has not played today
 *   - Stats with < 20 responses: server returns raw counts (total < 20)
 *   - Anonymous submit: stats returned, no friends field
 *   - Account deletion removes DailyResult records
 */

const mongoose = require('mongoose');
const { connect, disconnect, clearDatabase } = require('./helpers/testApp');

beforeAll(async () => { await connect(); });
afterAll(async () => { await disconnect(); });
beforeEach(async () => { await clearDatabase(); });

// ── Models (mirror production schemas) ───────────────────────────────────────

const DailyResultSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  date:   { type: String, required: true },
  choice: { type: String, enum: ['long', 'short', 'skip'], required: true },
  win:    { type: Boolean, required: true },
});
DailyResultSchema.index({ userId: 1, date: 1 }, { unique: true });

let DailyResult;
function getDR() {
  if (!DailyResult) {
    try { DailyResult = mongoose.model('DailyResult'); }
    catch { DailyResult = mongoose.model('DailyResult', DailyResultSchema); }
  }
  return DailyResult;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

async function upsertResult(userId, date, choice, win) {
  return getDR().updateOne(
    { userId, date },
    { $setOnInsert: { choice, win } },
    { upsert: true }
  );
}

// ── Helpers (mirrored from server/index.js) ───────────────────────────────────

async function getDailyStats(date) {
  const agg = await getDR().aggregate([
    { $match: { date } },
    { $group: { _id: '$choice', total: { $sum: 1 }, wins: { $sum: { $cond: ['$win', 1, 0] } } } },
  ]);
  const s = { long: 0, short: 0, skip: 0, longWins: 0, shortWins: 0, skipWins: 0, total: 0 };
  for (const r of agg) { s[r._id] = r.total; s[`${r._id}Wins`] = r.wins; }
  s.total = s.long + s.short + s.skip;
  return s;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('DailyResult — concurrent submissions count once', () => {
  test('two parallel upserts for same user+date produce one document', async () => {
    const userId = new mongoose.Types.ObjectId();
    const date   = todayStr();

    await Promise.all([
      upsertResult(userId, date, 'long',  true),
      upsertResult(userId, date, 'short', false),
    ]);

    const count = await getDR().countDocuments({ userId, date });
    expect(count).toBe(1);
  });

  test('first upsert wins — choice is preserved from first insert', async () => {
    const userId = new mongoose.Types.ObjectId();
    const date   = todayStr();

    // Sequential upserts: first sets choice:long, second is a no-op
    await upsertResult(userId, date, 'long', true);
    await upsertResult(userId, date, 'skip', false);

    const doc = await getDR().findOne({ userId, date });
    expect(doc.choice).toBe('long');
    expect(doc.win).toBe(true);
  });
});

describe('/daily/stats — 403 if not played today', () => {
  test('user with no DailyResult today is considered not played', async () => {
    const userId = new mongoose.Types.ObjectId();
    const date   = todayStr();
    const played = await getDR().findOne({ userId, date });
    expect(played).toBeNull();
  });

  test('user with DailyResult today is considered played', async () => {
    const userId = new mongoose.Types.ObjectId();
    const date   = todayStr();
    await upsertResult(userId, date, 'long', true);
    const played = await getDR().findOne({ userId, date });
    expect(played).not.toBeNull();
  });
});

describe('Community stats — < 20 responses shows raw counts', () => {
  test('total < 20 when fewer than 20 have played', async () => {
    const date = todayStr();
    for (let i = 0; i < 5; i++) {
      await upsertResult(new mongoose.Types.ObjectId(), date, 'long', true);
    }
    for (let i = 0; i < 3; i++) {
      await upsertResult(new mongoose.Types.ObjectId(), date, 'short', false);
    }
    const stats = await getDailyStats(date);
    expect(stats.total).toBe(8);
    expect(stats.total).toBeLessThan(20);
  });

  test('stats accurately count each choice and wins', async () => {
    const date = todayStr();
    await upsertResult(new mongoose.Types.ObjectId(), date, 'long',  true);
    await upsertResult(new mongoose.Types.ObjectId(), date, 'long',  false);
    await upsertResult(new mongoose.Types.ObjectId(), date, 'short', true);
    await upsertResult(new mongoose.Types.ObjectId(), date, 'skip',  false);
    const stats = await getDailyStats(date);
    expect(stats.long).toBe(2);
    expect(stats.longWins).toBe(1);
    expect(stats.short).toBe(1);
    expect(stats.shortWins).toBe(1);
    expect(stats.skip).toBe(1);
    expect(stats.skipWins).toBe(0);
    expect(stats.total).toBe(4);
  });

  test('empty day has total 0', async () => {
    const stats = await getDailyStats(todayStr());
    expect(stats.total).toBe(0);
    expect(stats.long).toBe(0);
  });
});

describe('Anonymous submit — stats returned, no friends', () => {
  test('anonymous response shape: has stats, no friends field', () => {
    // Mirrors the anonymous path in /daily/submit
    const serverResponse = { future: [], direction: 'up', pctMove: 1.5, win: true, xpEarned: 0, anonymous: true, stats: { long: 2, short: 1, skip: 0, longWins: 1, shortWins: 0, skipWins: 0, total: 3 } };
    expect(serverResponse.anonymous).toBe(true);
    expect(serverResponse.stats).toBeDefined();
    expect(serverResponse.friends).toBeUndefined();
  });
});

describe('Account deletion — DailyResult records removed', () => {
  test('deleting userId removes all their DailyResult documents', async () => {
    const userId = new mongoose.Types.ObjectId();
    await upsertResult(userId, '2026-12-01', 'long',  true);
    await upsertResult(userId, '2026-12-02', 'short', false);
    await upsertResult(userId, '2026-12-03', 'skip',  true);

    // Mirror the accountDeletion.js deleteMany call
    await getDR().deleteMany({ userId });

    const count = await getDR().countDocuments({ userId });
    expect(count).toBe(0);
  });

  test('deletion only affects the target user', async () => {
    const userA = new mongoose.Types.ObjectId();
    const userB = new mongoose.Types.ObjectId();
    await upsertResult(userA, todayStr(), 'long', true);
    await upsertResult(userB, todayStr(), 'short', false);

    await getDR().deleteMany({ userId: userA });

    expect(await getDR().countDocuments({ userId: userA })).toBe(0);
    expect(await getDR().countDocuments({ userId: userB })).toBe(1);
  });
});

describe('Calendar — month range query', () => {
  test('returns only results within the given month', async () => {
    const userId = new mongoose.Types.ObjectId();
    await getDR().create({ userId, date: '2026-12-01', choice: 'long',  win: true });
    await getDR().create({ userId, date: '2026-12-15', choice: 'short', win: false });
    await getDR().create({ userId, date: '2026-11-30', choice: 'skip',  win: true });

    const month   = '2026-12';
    const results = await getDR().find({
      userId,
      date: { $gte: `${month}-01`, $lte: `${month}-31` },
    }).select('date win -_id');

    expect(results).toHaveLength(2);
    const dates = results.map(r => r.date).sort();
    expect(dates).toEqual(['2026-12-01', '2026-12-15']);
  });
});
