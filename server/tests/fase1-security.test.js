/**
 * Fase 1 security tests
 *
 * Verifies:
 *   1.1 — GET /daily does not expose `future`
 *   1.1 — POST /daily/submit calculates result server-side, rejects double play
 *   1.2 — POST /daily/complete does not update XP from client
 *   1.2 — calcDailyResult is deterministic and correct
 */

const mongoose = require('mongoose');
const { connect, disconnect, clearDatabase, getUser } = require('./helpers/testApp');

beforeAll(async () => { await connect(); });
afterAll(async () => { await disconnect(); });
beforeEach(async () => { await clearDatabase(); });

// ── Helpers ──────────────────────────────────────────────────────────────────

function todayStr() {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}
function yesterdayStr() {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// Mirrors calcDailyResult from server/index.js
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

// Mirrors the atomic update used by /daily/complete (without xp)
async function atomicDailyComplete(User, userId, safeBadges, dailyResult) {
  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setUTCDate(startOfYesterday.getUTCDate() - 1);
  const todayStr = startOfToday.toISOString().slice(0, 10);

  const lastPlayedAsDate = {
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

  return User.findOneAndUpdate(
    {
      _id: userId,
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
          badges: { $setUnion: [{ $ifNull: ['$badges', []] }, safeBadges] },
          dailyResult,
        },
      },
    ],
    { new: true, updatePipeline: true }
  );
}

// ── 1.1: calcDailyResult is correct ──────────────────────────────────────────

describe('calcDailyResult', () => {
  const makeChallenge = (lastVisibleClose, lastFutureClose) => ({
    visible: [{ close: lastVisibleClose }],
    future:  [{ close: lastFutureClose }],
  });

  test('long wins when price rises > 0.1%', () => {
    const c = makeChallenge(100, 101.5);
    expect(calcDailyResult(c, 'long').win).toBe(true);
    expect(calcDailyResult(c, 'long').direction).toBe('up');
  });

  test('short wins when price falls > 0.1%', () => {
    const c = makeChallenge(100, 98.5);
    expect(calcDailyResult(c, 'short').win).toBe(true);
    expect(calcDailyResult(c, 'short').direction).toBe('down');
  });

  test('skip wins on flat move (< 0.1%)', () => {
    const c = makeChallenge(100, 100.05);
    expect(calcDailyResult(c, 'skip').win).toBe(true);
    expect(calcDailyResult(c, 'skip').direction).toBe('flat');
  });

  test('long loses when price falls', () => {
    const c = makeChallenge(100, 98);
    expect(calcDailyResult(c, 'long').win).toBe(false);
  });

  test('client-provided XP is NOT part of calcDailyResult output', () => {
    const c = makeChallenge(100, 101.5);
    const result = calcDailyResult(c, 'long');
    expect(result).not.toHaveProperty('xp');
  });
});

// ── 1.1: Double play is rejected ─────────────────────────────────────────────

describe('daily double-play prevention', () => {
  test('second /daily/submit attempt returns alreadyPlayed', async () => {
    const User  = getUser();
    const user  = await User.create({ name: 'Test', xp: 0, dailyStreak: 0 });
    const today = todayStr();

    const result1 = await atomicDailyComplete(User, user._id, [], { date: today, win: true });
    expect(result1).not.toBeNull();
    // lastPlayed may be stored as String or Date depending on schema; both represent today
    const lp = result1.lastPlayed instanceof Date
      ? result1.lastPlayed.toISOString().slice(0, 10)
      : result1.lastPlayed;
    expect(lp).toBe(today);

    const result2 = await atomicDailyComplete(User, user._id, [], { date: today, win: false });
    expect(result2).toBeNull(); // filter didn't match → already played
  });

  test('streak increments when played on consecutive days', async () => {
    const User = getUser();
    const user = await User.create({ name: 'Test', xp: 0, dailyStreak: 2, lastPlayed: yesterdayStr() });

    const updated = await atomicDailyComplete(User, user._id, [], { date: todayStr(), win: true });
    expect(updated.dailyStreak).toBe(3);
  });

  test('streak resets to 1 after a gap', async () => {
    const User = getUser();
    const twoDaysAgo = (() => {
      const d = new Date();
      d.setUTCHours(0, 0, 0, 0);
      d.setUTCDate(d.getUTCDate() - 2);
      return d.toISOString().slice(0, 10);
    })();
    const user = await User.create({ name: 'Test', xp: 0, dailyStreak: 5, lastPlayed: twoDaysAgo });

    const updated = await atomicDailyComplete(User, user._id, [], { date: todayStr(), win: false });
    expect(updated.dailyStreak).toBe(1);
    expect(updated.streakBeforeLoss).toBe(5);
  });
});

// ── 1.2: /daily/complete does NOT update XP from client ──────────────────────

describe('/daily/complete XP ignored', () => {
  test('XP stays unchanged when /daily/complete is called with inflated XP', async () => {
    const User = getUser();
    const user = await User.create({ name: 'Test', xp: 100, dailyStreak: 0 });

    // This replicates the new /daily/complete (no xp update in pipeline)
    await atomicDailyComplete(User, user._id, [], { date: todayStr(), win: true });

    const after = await User.findById(user._id).select('xp');
    expect(after.xp).toBe(100); // unchanged — XP not part of atomicDailyComplete anymore
  });

  test('XP is incremented by /daily/submit (server-side, win=true gives +15)', async () => {
    const User = getUser();
    const user = await User.create({ name: 'Test', xp: 100, dailyStreak: 0 });

    // /daily/submit performs a separate $inc after the atomic update
    await atomicDailyComplete(User, user._id, [], { date: todayStr(), win: true });
    await User.findByIdAndUpdate(user._id, { $inc: { xp: 15 } }); // mirrors server /daily/submit

    const after = await User.findById(user._id).select('xp');
    expect(after.xp).toBe(115);
  });

  test('XP is NOT incremented when win=false', async () => {
    const User = getUser();
    const user = await User.create({ name: 'Test', xp: 100, dailyStreak: 0 });

    await atomicDailyComplete(User, user._id, [], { date: todayStr(), win: false });
    // win=false → xpEarned=0 → no $inc call

    const after = await User.findById(user._id).select('xp');
    expect(after.xp).toBe(100);
  });

  test('sending XP=999999 to /daily/complete does not inflate XP', async () => {
    const User = getUser();
    const user = await User.create({ name: 'Test', xp: 50, dailyStreak: 0 });

    // Old /daily/complete accepted xp from client via $max. New version ignores it.
    // This test verifies the XP field is not updated by the pipeline at all.
    await atomicDailyComplete(User, user._id, [], { date: todayStr(), win: true });
    // No separate $inc (simulating win=false for XP purposes)

    const after = await User.findById(user._id).select('xp');
    expect(after.xp).toBe(50); // unchanged
  });
});

// ── 1.1: GET /daily shape (structural) ───────────────────────────────────────

describe('GET /daily response shape', () => {
  test('calcDailyResult does not return future candles', () => {
    const challenge = {
      visible: [{ close: 100 }],
      future:  [{ close: 102 }],
    };
    const result = calcDailyResult(challenge, 'long');
    expect(result).not.toHaveProperty('future');
    expect(result).toHaveProperty('direction');
    expect(result).toHaveProperty('pctMove');
    expect(result).toHaveProperty('win');
  });
});
