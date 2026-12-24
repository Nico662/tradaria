/**
 * Fase 4.5 — variable round count
 *
 * Verifies that evaluateRound respects session.maxRounds:
 *   - completed = true  when newRounds === maxRounds
 *   - completed = false when newRounds < maxRounds
 *   - defaults to 25   when maxRounds is absent
 */

const { evaluateRound } = require('../utils/roundEval');

function makeSession(overrides = {}) {
  return {
    mode: 'guess', score: 0, streak: 0, maxStreak: 0,
    correct: 0, wrong: 0, roundsPlayed: 0, completed: false,
    ...overrides,
  };
}

// visible/future candles where price goes UP → long wins
const visible = [{ close: 100 }];
const future  = [{ close: 102 }]; // +2% → up

describe('evaluateRound — maxRounds', () => {
  test('game completes at maxRounds=5 on round 5', () => {
    const session = makeSession({ roundsPlayed: 4, maxRounds: 5 });
    const { completed } = evaluateRound(session, 'long', visible, future);
    expect(completed).toBe(true);
  });

  test('game is not complete at round 4 of 5', () => {
    const session = makeSession({ roundsPlayed: 3, maxRounds: 5 });
    const { completed } = evaluateRound(session, 'long', visible, future);
    expect(completed).toBe(false);
  });

  test('game completes at maxRounds=10 on round 10', () => {
    const session = makeSession({ roundsPlayed: 9, maxRounds: 10 });
    const { completed } = evaluateRound(session, 'long', visible, future);
    expect(completed).toBe(true);
  });

  test('falls back to 25 when maxRounds is absent', () => {
    const session24 = makeSession({ roundsPlayed: 24 });
    const { completed: done24 } = evaluateRound(session24, 'long', visible, future);
    expect(done24).toBe(true); // round 25 → complete

    const session23 = makeSession({ roundsPlayed: 23 });
    const { completed: done23 } = evaluateRound(session23, 'long', visible, future);
    expect(done23).toBe(false);
  });
});
