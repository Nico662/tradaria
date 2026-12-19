'use strict';

const mongoose = require('mongoose');
const { connect, disconnect, clearDatabase, getUser } = require('./helpers/testApp');

beforeAll(async () => { await connect(); });
afterAll(async () => { await disconnect(); });
beforeEach(async () => { await clearDatabase(); });

// Mirrors the production /concepts/learn logic from server/index.js
async function conceptLearn(User, userId, conceptKey) {
  const result = await User.findOneAndUpdate(
    { _id: userId, [`learnedConcepts.${conceptKey}`]: { $exists: false } },
    { $set: { [`learnedConcepts.${conceptKey}`]: new Date() }, $inc: { xp: 50 } },
    { new: true },
  );
  if (!result) return { ok: true, alreadyLearned: true };
  return { ok: true, alreadyLearned: false, xp: result.xp };
}

describe('/concepts/learn idempotency', () => {
  test('awards +50 XP on first learn', async () => {
    const User = getUser();
    const user = await User.create({ email: 't@t.com', name: 'T', username: 'tester', xp: 100 });
    const res = await conceptLearn(User, user._id, 'concept_0_2026-12-19');
    expect(res.alreadyLearned).toBe(false);
    expect(res.xp).toBe(150);
  });

  test('does NOT award XP on duplicate learn of same concept+day', async () => {
    const User = getUser();
    const user = await User.create({ email: 't@t.com', name: 'T', username: 'tester', xp: 100 });
    await conceptLearn(User, user._id, 'concept_0_2026-12-19');
    const res2 = await conceptLearn(User, user._id, 'concept_0_2026-12-19');
    expect(res2.alreadyLearned).toBe(true);
    const updated = await User.findById(user._id);
    expect(updated.xp).toBe(150); // only +50 total
  });

  test('awards XP for a different concept key on the same day', async () => {
    const User = getUser();
    const user = await User.create({ email: 't@t.com', name: 'T', username: 'tester', xp: 0 });
    await conceptLearn(User, user._id, 'concept_0_2026-12-19');
    const res2 = await conceptLearn(User, user._id, 'concept_1_2026-12-19');
    expect(res2.alreadyLearned).toBe(false);
    const updated = await User.findById(user._id);
    expect(updated.xp).toBe(100);
  });

  test('awards XP for same concept on a different day', async () => {
    const User = getUser();
    const user = await User.create({ email: 't@t.com', name: 'T', username: 'tester', xp: 0 });
    await conceptLearn(User, user._id, 'concept_0_2026-12-18');
    const res2 = await conceptLearn(User, user._id, 'concept_0_2026-12-19');
    expect(res2.alreadyLearned).toBe(false);
    const updated = await User.findById(user._id);
    expect(updated.xp).toBe(100);
  });

  test('concurrent duplicate calls only award XP once', async () => {
    const User = getUser();
    const user = await User.create({ email: 't@t.com', name: 'T', username: 'tester', xp: 0 });
    const key = 'concept_5_2026-12-19';
    const [r1, r2, r3] = await Promise.all([
      conceptLearn(User, user._id, key),
      conceptLearn(User, user._id, key),
      conceptLearn(User, user._id, key),
    ]);
    const results = [r1, r2, r3];
    const wins = results.filter(r => !r.alreadyLearned);
    expect(wins.length).toBe(1);
    const updated = await User.findById(user._id);
    expect(updated.xp).toBe(50);
  });
});
