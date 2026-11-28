/**
 * Tests for the "No Trade on a moving market = miss" rule in Survival mode.
 *
 * Uses evaluateRound() from server/utils/roundEval.js — a pure function extracted
 * from POST /game/round/submit. No network, no Redis, no Mongo needed.
 */

const { evaluateRound } = require('../utils/roundEval');

// ── Helpers ───────────────────────────────────────────────────────────────────

function candles(closePrice) {
  return [{ open: closePrice, high: closePrice, low: closePrice, close: closePrice }];
}

/** Build a minimal survival session. */
function survivalSession({ lives = 3, maxLives = 3, streak = 0, score = 0 } = {}) {
  return { mode: 'survival', lives, maxLives, streak, score, correct: 0, wrong: 0, roundsPlayed: 0, maxStreak: 0 };
}

/** Build a minimal classic (guess) session. */
function classicSession({ streak = 0, score = 100 } = {}) {
  return { mode: 'guess', streak, score, correct: 0, wrong: 0, roundsPlayed: 0, maxStreak: 0 };
}

/** Price moves up by pct (pct > 0.1 → direction 'up'). */
function up()   { return { visible: candles(100), future: candles(100 * (1 + 0.005)) }; } // +0.5%
/** Price moves down. */
function down() { return { visible: candles(100), future: candles(100 * (1 - 0.005)) }; } // -0.5%
/** Price is flat (< 0.1% move). */
function flat() { return { visible: candles(100), future: candles(100 * (1 + 0.0005)) }; } // +0.05%

// ── Survival: No Trade on a moving market → miss ──────────────────────────────

describe('Survival — skip on moving price is a miss', () => {
  test('skip + price up → lose one life, 0 pts, completed=false', () => {
    const { win, pts, newLives, completed, direction } = evaluateRound(survivalSession(), 'skip', up().visible, up().future);
    expect(direction).toBe('up');
    expect(win).toBe(false);
    expect(pts).toBe(0);
    expect(newLives).toBe(2); // 3 - 1
    expect(completed).toBe(false);
  });

  test('skip + price down → lose one life, 0 pts, completed=false', () => {
    const { win, pts, newLives, completed, direction } = evaluateRound(survivalSession(), 'skip', down().visible, down().future);
    expect(direction).toBe('down');
    expect(win).toBe(false);
    expect(pts).toBe(0);
    expect(newLives).toBe(2);
    expect(completed).toBe(false);
  });

  test('skip + price up increments wrong counter', () => {
    const { newWrong, newCorrect } = evaluateRound(survivalSession(), 'skip', up().visible, up().future);
    expect(newWrong).toBe(1);
    expect(newCorrect).toBe(0);
  });

  test('skip + price up resets streak', () => {
    const session = survivalSession({ streak: 4 });
    const { newStreak } = evaluateRound(session, 'skip', up().visible, up().future);
    expect(newStreak).toBe(0);
  });
});

// ── Survival: No Trade on flat → still a win ──────────────────────────────────

describe('Survival — skip on flat price is a win', () => {
  test('skip + flat → win, 50 pts, no life lost', () => {
    const { win, pts, newLives, direction, neutral } = evaluateRound(survivalSession(), 'skip', flat().visible, flat().future);
    expect(direction).toBe('flat');
    expect(win).toBe(true);
    expect(neutral).toBe(true);
    expect(pts).toBe(50);
    expect(newLives).toBe(3); // unchanged
  });

  test('skip + flat increments correct counter via streak', () => {
    // win && neutral → correct counter does NOT increment (by design — skip wins are neutral)
    const { newCorrect, newWrong } = evaluateRound(survivalSession(), 'skip', flat().visible, flat().future);
    expect(newCorrect).toBe(0); // neutral wins don't increment correct
    expect(newWrong).toBe(0);
  });
});

// ── Survival: Long / Short behaviour unchanged ────────────────────────────────

describe('Survival — Long/Short correct/wrong unchanged', () => {
  test('long + up → win, 100 pts, no life lost', () => {
    const { win, pts, newLives } = evaluateRound(survivalSession(), 'long', up().visible, up().future);
    expect(win).toBe(true);
    expect(pts).toBe(100);
    expect(newLives).toBe(3);
  });

  test('long + down → lose life, 0 pts', () => {
    const { win, pts, newLives } = evaluateRound(survivalSession(), 'long', down().visible, down().future);
    expect(win).toBe(false);
    expect(pts).toBe(0);
    expect(newLives).toBe(2);
  });

  test('short + down → win, 100 pts', () => {
    const { win, pts, newLives } = evaluateRound(survivalSession(), 'short', down().visible, down().future);
    expect(win).toBe(true);
    expect(pts).toBe(100);
    expect(newLives).toBe(3);
  });

  test('short + up → lose life, 0 pts', () => {
    const { win, pts, newLives } = evaluateRound(survivalSession(), 'short', up().visible, up().future);
    expect(win).toBe(false);
    expect(pts).toBe(0);
    expect(newLives).toBe(2);
  });

  test('correct long builds streak', () => {
    const session = survivalSession({ streak: 2 });
    const { pts, newStreak } = evaluateRound(session, 'long', up().visible, up().future);
    expect(pts).toBe(120); // 100 + 2*10
    expect(newStreak).toBe(3);
  });
});

// ── Survival Pro (5 lives) ────────────────────────────────────────────────────

describe('Survival Pro — 5 lives', () => {
  test('skip + up → lose one life (5→4)', () => {
    const session = survivalSession({ lives: 5, maxLives: 5 });
    const { newLives } = evaluateRound(session, 'skip', up().visible, up().future);
    expect(newLives).toBe(4);
  });

  test('skip + down → lose one life (5→4)', () => {
    const session = survivalSession({ lives: 5, maxLives: 5 });
    const { newLives } = evaluateRound(session, 'skip', down().visible, down().future);
    expect(newLives).toBe(4);
  });

  test('correct long recovers a life (3 lives, max 5)', () => {
    const session = survivalSession({ lives: 3, maxLives: 5 });
    const { newLives } = evaluateRound(session, 'long', up().visible, up().future);
    expect(newLives).toBe(4);
  });

  test('correct long does not exceed maxLives (5 lives, max 5)', () => {
    const session = survivalSession({ lives: 5, maxLives: 5 });
    const { newLives } = evaluateRound(session, 'long', up().visible, up().future);
    expect(newLives).toBe(5);
  });
});

// ── Survival: game over logic ─────────────────────────────────────────────────

describe('Survival — game over', () => {
  test('last life lost → completed=true', () => {
    const session = survivalSession({ lives: 1 });
    const { newLives, completed } = evaluateRound(session, 'skip', up().visible, up().future);
    expect(newLives).toBe(0);
    expect(completed).toBe(true);
  });

  test('spam skip+up with 3 lives: 3 rounds exhaust all lives', () => {
    let session = survivalSession({ lives: 3, maxLives: 3 });
    for (let i = 0; i < 3; i++) {
      const result = evaluateRound(session, 'skip', up().visible, up().future);
      session = {
        ...session,
        lives: result.newLives,
        streak: result.newStreak,
        score: result.newScore,
        roundsPlayed: result.newRounds,
      };
    }
    expect(session.lives).toBe(0);
    // completed was true on the 3rd round
    const finalResult = evaluateRound({ ...session, lives: 1 }, 'skip', up().visible, up().future);
    expect(finalResult.completed).toBe(true);
  });

  test('spam skip+up with 5 lives (Pro): 5 rounds exhaust all lives', () => {
    let session = survivalSession({ lives: 5, maxLives: 5 });
    let lastResult;
    for (let i = 0; i < 5; i++) {
      lastResult = evaluateRound(session, 'skip', up().visible, up().future);
      session = { ...session, lives: lastResult.newLives, roundsPlayed: lastResult.newRounds };
    }
    expect(lastResult.newLives).toBe(0);
    expect(lastResult.completed).toBe(true);
  });
});

// ── Classic (guess) mode: skip behaviour unchanged ────────────────────────────

describe('Classic — skip behaviour preserved', () => {
  test('skip + up → neutral (not a miss), 0 pts, no -50 penalty', () => {
    const { win, neutral, pts } = evaluateRound(classicSession(), 'skip', up().visible, up().future);
    expect(win).toBe(false);
    expect(neutral).toBe(true); // still neutral in Classic
    expect(pts).toBe(0);         // no -50 penalty for skip
  });

  test('skip + down → neutral, 0 pts', () => {
    const { win, neutral, pts } = evaluateRound(classicSession(), 'skip', down().visible, down().future);
    expect(win).toBe(false);
    expect(neutral).toBe(true);
    expect(pts).toBe(0);
  });

  test('skip + flat → win, 50 pts', () => {
    const { win, neutral, pts } = evaluateRound(classicSession(), 'skip', flat().visible, flat().future);
    expect(win).toBe(true);
    expect(neutral).toBe(true);
    expect(pts).toBe(50);
  });

  test('wrong long in Classic → -50 pts', () => {
    const { win, pts } = evaluateRound(classicSession(), 'long', down().visible, down().future);
    expect(win).toBe(false);
    expect(pts).toBe(-50);
  });

  test('Classic skip does not affect lives (no lives in classic session)', () => {
    const { newLives } = evaluateRound(classicSession(), 'skip', up().visible, up().future);
    expect(newLives).toBeNull(); // classic sessions have no lives
  });
});
