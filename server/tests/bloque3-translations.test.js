/**
 * Bloque 3 — Trader Pass translation coverage
 *
 * Verifies that every mission desc in season1Config.js
 * has a corresponding key in i18n.js for EN and DE.
 *
 * A failing test means the BattlePass UI would fall back to raw
 * Spanish for English or German users on that mission.
 */

const fs   = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '../../src');

// ── Helpers ───────────────────────────────────────────────────────────────────

function getConfigDescs() {
  const src = fs.readFileSync(path.join(SRC, 'config/season1Config.js'), 'utf8');
  const descs = new Set();
  const re = /desc:\s*'([^']+)'/g;
  let m;
  while ((m = re.exec(src)) !== null) descs.add(m[1]);
  return [...descs].sort();
}

function getMissionDescSections(i18nSrc) {
  // Returns [enKeys, deKeys] by extracting each missionDesc block in order
  const sections = [];
  const headerRe = /missionDesc:\s*\{/g;
  let hm;
  while ((hm = headerRe.exec(i18nSrc)) !== null) {
    const braceStart = i18nSrc.indexOf('{', hm.index);
    let depth = 0, i = braceStart;
    while (i < i18nSrc.length) {
      if      (i18nSrc[i] === '{') depth++;
      else if (i18nSrc[i] === '}') { if (--depth === 0) break; }
      i++;
    }
    const block  = i18nSrc.slice(braceStart, i + 1);
    const keys   = new Set();
    const keyRe  = /'([^']+)':/g;
    let km;
    while ((km = keyRe.exec(block)) !== null) keys.add(km[1]);
    sections.push(keys);
  }
  return sections;
}

const i18nSrc    = fs.readFileSync(path.join(SRC, 'i18n.js'), 'utf8');
const [enKeys, deKeys] = getMissionDescSections(i18nSrc);
const configDescs = getConfigDescs();

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('Trader Pass — EN missionDesc coverage', () => {
  test.each(configDescs)('"%s" has EN translation', (desc) => {
    expect(enKeys.has(desc)).toBe(true);
  });
});

describe('Trader Pass — DE missionDesc coverage', () => {
  test.each(configDescs)('"%s" has DE translation', (desc) => {
    expect(deKeys.has(desc)).toBe(true);
  });
});

describe('i18n.js — missionDesc sections found', () => {
  test('two missionDesc blocks exist (EN and DE)', () => {
    expect(enKeys.size).toBeGreaterThan(0);
    expect(deKeys.size).toBeGreaterThan(0);
  });

  test('EN and DE have the same number of keys', () => {
    expect(enKeys.size).toBe(deKeys.size);
  });

  test('EN has at least as many keys as config descs', () => {
    expect(enKeys.size).toBeGreaterThanOrEqual(configDescs.length);
  });
});
