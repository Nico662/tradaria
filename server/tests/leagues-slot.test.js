'use strict';

describe('League ranking — slot as independent entry', () => {
  function buildRanking(members, portfolios, priceMap = {}) {
    const pMap = {};
    portfolios.forEach(p => { pMap[`${p.userId}:${p.slot ?? 0}`] = p; });

    return members.map(m => {
      const uid = String(m.userId);
      const slot = m.slot ?? 0;
      const port = pMap[`${uid}:${slot}`];
      let totalValue = m.startValue;
      if (port) {
        const invested = port.positions.reduce(
          (s, pos) => s + (priceMap[pos.symbol] || pos.avgPrice) * pos.qty, 0
        );
        totalValue = port.cash + invested;
      }
      const returnPct = ((totalValue - m.startValue) / m.startValue) * 100;
      return { userId: uid, slot, totalValue, returnPct };
    }).sort((a, b) => b.returnPct - a.returnPct);
  }

  test('user with A and B generates 2 ranking entries', () => {
    const members = [
      { userId: 'u1', startValue: 50000, slot: 0 },
      { userId: 'u1', startValue: 50000, slot: 1 },
    ];
    const portfolios = [
      { userId: 'u1', slot: 0, cash: 55000, positions: [] },
      { userId: 'u1', slot: 1, cash: 60000, positions: [] },
    ];
    const ranking = buildRanking(members, portfolios);
    expect(ranking).toHaveLength(2);
    expect(ranking[0].slot).toBe(1);
    expect(ranking[1].slot).toBe(0);
  });

  test('user with A only generates 1 entry', () => {
    const members = [{ userId: 'u1', startValue: 50000, slot: 0 }];
    const portfolios = [{ userId: 'u1', slot: 0, cash: 55000, positions: [] }];
    const ranking = buildRanking(members, portfolios);
    expect(ranking).toHaveLength(1);
  });

  test('slot A does not overwrite slot B in pMap', () => {
    const portfolios = [
      { userId: 'u1', slot: 0, cash: 55000, positions: [] },
      { userId: 'u1', slot: 1, cash: 60000, positions: [] },
    ];
    const pMap = {};
    portfolios.forEach(p => { pMap[`${p.userId}:${p.slot ?? 0}`] = p; });
    expect(pMap['u1:0'].cash).toBe(55000);
    expect(pMap['u1:1'].cash).toBe(60000);
  });

  test('legacy member without slot treated as slot 0', () => {
    const members = [{ userId: 'u1', startValue: 50000 }];
    const portfolios = [
      { userId: 'u1', slot: null, cash: 55000, positions: [] },
    ];
    const pMap = {};
    portfolios.forEach(p => { pMap[`${p.userId}:${p.slot ?? 0}`] = p; });
    const slot = members[0].slot ?? 0;
    expect(pMap[`u1:${slot}`]).toBeDefined();
    expect(pMap[`u1:${slot}`].cash).toBe(55000);
  });

  test('user1 (A+B) + user2 (A only) produces 3 entries total', () => {
    const members = [
      { userId: 'u1', startValue: 50000, slot: 0 },
      { userId: 'u1', startValue: 50000, slot: 1 },
      { userId: 'u2', startValue: 50000, slot: 0 },
    ];
    const portfolios = [
      { userId: 'u1', slot: 0, cash: 52000, positions: [] },
      { userId: 'u1', slot: 1, cash: 53000, positions: [] },
      { userId: 'u2', slot: 0, cash: 51000, positions: [] },
    ];
    const ranking = buildRanking(members, portfolios);
    expect(ranking).toHaveLength(3);
    expect(ranking[0].userId).toBe('u1');
    expect(ranking[0].slot).toBe(1);
  });

  test('memberCount = unique users (not entries)', () => {
    const members = [
      { userId: 'u1', slot: 0 },
      { userId: 'u1', slot: 1 },
      { userId: 'u2', slot: 0 },
    ];
    const memberCount = new Set(members.map(m => String(m.userId))).size;
    expect(memberCount).toBe(2);
  });

  test('join check blocks duplicate userId+slot but allows different slot', () => {
    const existingMembers = [{ userId: 'u1', slot: 0 }];
    const tryJoin = (userId, slot) =>
      existingMembers.some(m => String(m.userId) === userId && (m.slot ?? 0) === slot);

    expect(tryJoin('u1', 0)).toBe(true);
    expect(tryJoin('u1', 1)).toBe(false);
    expect(tryJoin('u2', 0)).toBe(false);
  });
});
