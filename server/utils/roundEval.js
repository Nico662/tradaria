/**
 * Pure round-evaluation logic shared by /game/round/submit and tests.
 *
 * "No Trade" (skip) wins ONLY when direction is flat.
 * In Survival mode, a skip on a moving market counts as a miss (loses a life).
 * In Classic (guess) mode, skip is always neutral — existing behaviour preserved.
 */

/**
 * @param {object} session  - game session (mode, score, streak, lives, maxLives, …)
 * @param {string} choice   - 'long' | 'short' | 'skip'
 * @param {Array}  visible  - visible candles array (last element used)
 * @param {Array}  future   - future candles array  (last element used)
 * @returns {object}
 */
function evaluateRound(session, choice, visible, future) {
  const lastClose  = visible[visible.length - 1].close;
  const lastFuture = future[future.length - 1].close;
  const pctMove    = (lastFuture - lastClose) / lastClose * 100;
  const direction  = pctMove > 0.1 ? 'up' : pctMove < -0.1 ? 'down' : 'flat';

  // In Survival, skip is only neutral when the market is actually flat.
  // In Classic (guess), skip is always neutral (no change to existing behaviour).
  const neutral = choice === 'skip' && (session.mode !== 'survival' || direction === 'flat');

  const win = (choice === 'long'  && direction === 'up')
           || (choice === 'short' && direction === 'down')
           || (choice === 'skip'  && direction === 'flat');

  const curStreak = session.streak || 0;
  let pts;
  if (win && !neutral)       pts = 100 + curStreak * 10;
  else if (win && neutral)   pts = 50;
  else if (!neutral)         pts = session.mode === 'guess' ? -50 : 0;
  else                       pts = 0; // wrong skip in Classic

  const newScore     = Math.max(0, (session.score || 0) + pts);
  const newStreak    = win ? curStreak + 1 : 0;
  const newMaxStreak = Math.max(session.maxStreak || 0, newStreak);
  const newCorrect   = (session.correct || 0) + (win && !neutral ? 1 : 0);
  const newWrong     = (session.wrong   || 0) + (!win && !neutral ? 1 : 0);
  const newRounds    = (session.roundsPlayed || 0) + 1;

  let newLives = session.lives ?? null;
  if (session.mode === 'survival') {
    if (!win && !neutral)
      newLives = (newLives || 1) - 1;
    else if (win && !neutral && newLives < (session.maxLives || 3))
      newLives = Math.min(newLives + 1, session.maxLives || 3);
  }

  const completed = (session.mode === 'guess'    && newRounds >= (session.maxRounds || 25))
                 || (session.mode === 'survival'  && (newLives ?? 1) <= 0);

  return { direction, neutral, win, pts, pctMove, newScore, newStreak, newMaxStreak, newCorrect, newWrong, newRounds, newLives, completed };
}

module.exports = { evaluateRound };
