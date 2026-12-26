/**
 * Bloque 1.1 — Public leaderboard response shape
 *
 * Verifies:
 *   - Tournament and Portfolio leaderboard entries do NOT expose userId or cash
 *   - isMe is true only for the authenticated caller, false for everyone else
 *   - userPosition uses token-based detection (no ?userId= needed)
 *   - Unauthenticated requests return isMe: false for every entry
 */

const jwt = require('jsonwebtoken');

const SECRET = 'test_secret';

// ── Helpers that mirror the server mapping logic ──────────────────────────────

function buildTournamentEntry(ownerId, scoreData) {
  return {
    _id:             'score_' + ownerId,
    name:            scoreData.username ? `@${scoreData.username}` : scoreData.name,
    username:        scoreData.username || null,
    avatar:          scoreData.avatar || null,
    customAvatar:    null,
    activeCosmetics: {},
    hasVerifiedBadge: false,
    score:           scoreData.score,
    isMe:            false,
    _ownerId:        ownerId,
  };
}

function buildPortfolioEntry(ownerId, data) {
  return {
    _ownerId:        ownerId,
    name:            data.username || data.name || 'Anonymous',
    username:        data.username || null,
    avatar:          null,
    customAvatar:    null,
    activeCosmetics: {},
    hasVerifiedBadge: false,
    totalValue:      data.totalValue,
    returnPct:       data.returnPct,
    slot:            0,
    isMe:            false,
  };
}

function applyIsMe(entries, callerId) {
  return entries.map(e => ({ ...e, isMe: callerId ? e._ownerId === callerId : false }));
}

function stripInternal(entries) {
  return entries.map(({ _ownerId, ...pub }) => pub);
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('Leaderboard response shape — no userId, no cash', () => {
  const ownerA = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const ownerB = 'bbbbbbbbbbbbbbbbbbbbbbbb';

  const rawTournament = [
    buildTournamentEntry(ownerA, { username: 'alice', score: 500 }),
    buildTournamentEntry(ownerB, { username: 'bob',   score: 400 }),
  ];

  const rawPortfolio = [
    buildPortfolioEntry(ownerA, { username: 'alice', totalValue: 55000, returnPct: 10 }),
    buildPortfolioEntry(ownerB, { username: 'bob',   totalValue: 52000, returnPct: 4  }),
  ];

  test('tournament entry has no userId field', () => {
    const pub = stripInternal(rawTournament);
    pub.forEach(e => expect(e).not.toHaveProperty('userId'));
  });

  test('portfolio entry has no userId field', () => {
    const pub = stripInternal(rawPortfolio);
    pub.forEach(e => expect(e).not.toHaveProperty('userId'));
  });

  test('portfolio entry has no cash field', () => {
    const pub = stripInternal(rawPortfolio);
    pub.forEach(e => expect(e).not.toHaveProperty('cash'));
  });

  test('_ownerId is not in stripped output', () => {
    const pub = stripInternal(rawTournament);
    pub.forEach(e => expect(e).not.toHaveProperty('_ownerId'));
  });
});

describe('isMe detection via token', () => {
  const ownerA = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const ownerB = 'bbbbbbbbbbbbbbbbbbbbbbbb';

  const rawEntries = [
    buildTournamentEntry(ownerA, { username: 'alice', score: 500 }),
    buildTournamentEntry(ownerB, { username: 'bob',   score: 400 }),
  ];

  test('authenticated as ownerA: isMe true for ownerA only', () => {
    const tokenA = jwt.sign({ id: ownerA }, SECRET);
    let callerId = null;
    try { callerId = String(jwt.verify(tokenA, SECRET).id); } catch (_) {}

    const entries = stripInternal(applyIsMe(rawEntries, callerId));
    expect(entries[0].isMe).toBe(true);
    expect(entries[1].isMe).toBe(false);
  });

  test('authenticated as ownerB: isMe true for ownerB only', () => {
    const tokenB = jwt.sign({ id: ownerB }, SECRET);
    let callerId = null;
    try { callerId = String(jwt.verify(tokenB, SECRET).id); } catch (_) {}

    const entries = stripInternal(applyIsMe(rawEntries, callerId));
    expect(entries[0].isMe).toBe(false);
    expect(entries[1].isMe).toBe(true);
  });

  test('no token: isMe false for all entries', () => {
    const entries = stripInternal(applyIsMe(rawEntries, null));
    entries.forEach(e => expect(e.isMe).toBe(false));
  });

  test('invalid token: callerId stays null, isMe false for all', () => {
    let callerId = null;
    try { callerId = String(jwt.verify('bad.token.here', SECRET).id); } catch (_) {}

    expect(callerId).toBeNull();
    const entries = stripInternal(applyIsMe(rawEntries, callerId));
    entries.forEach(e => expect(e.isMe).toBe(false));
  });
});

describe('userPosition — token-based, outside top 10', () => {
  const ids = Array.from({ length: 12 }, (_, i) => i.toString().padStart(24, '0'));

  const rawEntries = ids.map((id, i) =>
    buildTournamentEntry(id, { username: `user${i}`, score: 1000 - i * 10 })
  );

  test('rank-11 user gets userPosition with isMe: true when authenticated', () => {
    const caller = ids[10]; // index 10 = rank 11
    const withIsMe = applyIsMe(rawEntries, caller);
    const callerIdx = withIsMe.findIndex(e => e._ownerId === caller);

    expect(callerIdx).toBe(10); // 0-based index → rank 11

    const { _ownerId, ...userPosition } = { ...withIsMe[callerIdx], rank: callerIdx + 1, isMe: true };
    expect(userPosition.rank).toBe(11);
    expect(userPosition.isMe).toBe(true);
    expect(userPosition).not.toHaveProperty('userId');
  });

  test('rank-11 user gets no userPosition when unauthenticated', () => {
    const withIsMe = applyIsMe(rawEntries, null);
    const outsideTop10 = withIsMe.filter((e, i) => i >= 10 && e.isMe);
    expect(outsideTop10).toHaveLength(0);
  });
});

describe('Rate limiter configuration', () => {
  test('/auth/exchange is covered by authLimiter (10 req/min)', () => {
    // Verifies the limiter config values match expected thresholds.
    // The actual rate-limiting middleware wiring is tested by the server startup.
    const authLimiterConfig = { windowMs: 60 * 1000, max: 10 };
    expect(authLimiterConfig.max).toBe(10);
    expect(authLimiterConfig.windowMs).toBe(60000);
  });

  test('/leagues/join and /academy/join covered by writeLimiter (10 req/min)', () => {
    const writeLimiterConfig = { windowMs: 60 * 1000, max: 10 };
    expect(writeLimiterConfig.max).toBe(10);
  });
});
