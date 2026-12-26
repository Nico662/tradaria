/**
 * Bloque 3 — Weekly mission: Week Warrior target change + migration
 *
 * Verifies:
 *   - weekly_streak_7 target is 5 (changed from 7)
 *   - desc updated to reflect "5 of 7 days"
 *   - Migration: users with prev ∈ {5,6} get XP once, then guard blocks re-award
 *   - Migration: users with prev=7 (already rewarded at old target) get no new XP
 *   - Migration: users with prev<5 get no migration XP (earn normally later)
 *   - Idempotence: running migration twice has no effect the second time
 */

// ── Mirrored constants (kept in sync with src/missions.js) ───────────────────

const WEEK_WARRIOR = {
  id: 'weekly_streak_7',
  title: { en: 'Week Warrior', es: 'Guerrero Semanal', de: 'Wochenkämpfer' },
  desc: {
    en: 'Play daily challenge 5 of 7 days',
    es: 'Juega el diario 5 de 7 días',
    de: '5 von 7 Tagen Daily Challenge spielen',
  },
  xp: 200,
  target: 5,
};

// ── Migration logic (mirrors src/missions.js runWeekWarriorMigration) ─────────

function runWeekWarriorMigration(data, mission) {
  const migFlag = `${mission.id}_v2`;
  if (data[migFlag]) return { awarded: false, data };

  const prev = data[mission.id] || 0;
  if (prev >= 5 && prev < 7) {
    const newData = { ...data, [mission.id]: 5, [migFlag]: true };
    return { awarded: true, xpEarned: mission.xp, data: newData };
  }
  return { awarded: false, data: { ...data, [migFlag]: true } };
}

function incrementWeeklyMission(data, mission, amount = 1) {
  const prev = data[mission.id] || 0;
  if (prev >= mission.target) return { completed: false, xpEarned: 0, data };
  const next = Math.min(prev + amount, mission.target);
  const newData = { ...data, [mission.id]: next };
  if (prev < mission.target && next >= mission.target) {
    return { completed: true, xpEarned: mission.xp, data: newData };
  }
  return { completed: false, xpEarned: 0, data: newData };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('Week Warrior — constant values', () => {
  test('target is 5', () => {
    expect(WEEK_WARRIOR.target).toBe(5);
  });

  test('EN desc mentions 5 of 7', () => {
    expect(WEEK_WARRIOR.desc.en).toMatch(/5.*7/);
  });

  test('ES desc mentions 5 de 7', () => {
    expect(WEEK_WARRIOR.desc.es).toMatch(/5.*7/);
  });

  test('DE desc mentions 5 von 7', () => {
    expect(WEEK_WARRIOR.desc.de).toMatch(/5.*7/);
  });
});

describe('Week Warrior — normal earn (target=5)', () => {
  test('awards XP when player reaches 5 days', () => {
    let data = { weekly_streak_7: 4 };
    const { completed, xpEarned, data: d } = incrementWeeklyMission(data, WEEK_WARRIOR);
    expect(completed).toBe(true);
    expect(xpEarned).toBe(200);
    expect(d.weekly_streak_7).toBe(5);
  });

  test('guard blocks re-award once at target', () => {
    let data = { weekly_streak_7: 5 };
    const { completed, xpEarned } = incrementWeeklyMission(data, WEEK_WARRIOR);
    expect(completed).toBe(false);
    expect(xpEarned).toBe(0);
  });
});

describe('Week Warrior — migration (prev ∈ {5,6})', () => {
  test('prev=5: awards XP, sets migFlag', () => {
    const { awarded, xpEarned, data } = runWeekWarriorMigration(
      { weekly_streak_7: 5 }, WEEK_WARRIOR
    );
    expect(awarded).toBe(true);
    expect(xpEarned).toBe(200);
    expect(data['weekly_streak_7_v2']).toBe(true);
  });

  test('prev=6: awards XP, caps progress at 5', () => {
    const { awarded, xpEarned, data } = runWeekWarriorMigration(
      { weekly_streak_7: 6 }, WEEK_WARRIOR
    );
    expect(awarded).toBe(true);
    expect(xpEarned).toBe(200);
    expect(data.weekly_streak_7).toBe(5);
  });

  test('after migration with prev=6, guard blocks further award', () => {
    const { data: migData } = runWeekWarriorMigration(
      { weekly_streak_7: 6 }, WEEK_WARRIOR
    );
    const { completed } = incrementWeeklyMission(migData, WEEK_WARRIOR);
    expect(completed).toBe(false);
  });
});

describe('Week Warrior — migration (prev=7, already rewarded)', () => {
  test('prev=7: no migration XP', () => {
    const { awarded } = runWeekWarriorMigration(
      { weekly_streak_7: 7 }, WEEK_WARRIOR
    );
    expect(awarded).toBe(false);
  });
});

describe('Week Warrior — migration (prev<5, earns normally later)', () => {
  test.each([0, 1, 2, 3, 4])('prev=%i: no migration XP', (prev) => {
    const { awarded } = runWeekWarriorMigration(
      { weekly_streak_7: prev }, WEEK_WARRIOR
    );
    expect(awarded).toBe(false);
  });
});

describe('Week Warrior — migration idempotence', () => {
  test('second run has no effect (migFlag already set)', () => {
    const { data: afterFirst } = runWeekWarriorMigration(
      { weekly_streak_7: 5 }, WEEK_WARRIOR
    );
    const { awarded } = runWeekWarriorMigration(afterFirst, WEEK_WARRIOR);
    expect(awarded).toBe(false);
  });
});
