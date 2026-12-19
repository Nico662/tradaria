'use strict';

// Loads the ESM tradingGlossary.js via dynamic import (requires --experimental-vm-modules)
let GLOSSARY;

beforeAll(async () => {
  const mod = await import('../../src/tradingGlossary.js');
  GLOSSARY = mod.GLOSSARY;
});

describe('GLOSSARY completeness', () => {
  test('has at least 45 entries', () => {
    expect(GLOSSARY.length).toBeGreaterThanOrEqual(45);
  });

  test('every entry has word, definition, example in en/es/de', () => {
    const langs = ['en', 'es', 'de'];
    for (const [i, entry] of GLOSSARY.entries()) {
      for (const lang of langs) {
        expect(entry.word[lang]).toBeTruthy();
        expect(entry.definition[lang]).toBeTruthy();
        expect(entry.example[lang]).toBeTruthy();
      }
    }
  });

  test('every entry has a category with en/es/de', () => {
    for (const [i, entry] of GLOSSARY.entries()) {
      expect(entry.category?.en).toBeTruthy();
      expect(entry.category?.es).toBeTruthy();
      expect(entry.category?.de).toBeTruthy();
    }
  });

  test('every entry has a quiz with q, options (3), correct, explanation', () => {
    for (const [i, entry] of GLOSSARY.entries()) {
      expect(entry.quiz).toBeDefined();
      expect(entry.quiz.q?.en).toBeTruthy();
      expect(entry.quiz.q?.es).toBeTruthy();
      expect(entry.quiz.q?.de).toBeTruthy();
      expect(Array.isArray(entry.quiz.options)).toBe(true);
      expect(entry.quiz.options.length).toBe(3);
      expect(typeof entry.quiz.correct).toBe('number');
      expect(entry.quiz.correct).toBeGreaterThanOrEqual(0);
      expect(entry.quiz.correct).toBeLessThanOrEqual(2);
      expect(entry.quiz.explanation?.en).toBeTruthy();
      expect(entry.quiz.explanation?.es).toBeTruthy();
      expect(entry.quiz.explanation?.de).toBeTruthy();
    }
  });

  test('every option in every quiz has en/es/de', () => {
    for (const [i, entry] of GLOSSARY.entries()) {
      for (const [j, opt] of (entry.quiz?.options || []).entries()) {
        expect(opt.en).toBeTruthy();
        expect(opt.es).toBeTruthy();
        expect(opt.de).toBeTruthy();
      }
    }
  });

  test('no duplicate chartIds', () => {
    const ids = GLOSSARY.filter(e => e.chartId).map(e => e.chartId);
    const unique = new Set(ids);
    expect(ids.length).toBe(unique.size);
  });
});
