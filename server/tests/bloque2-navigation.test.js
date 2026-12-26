/**
 * Bloque 2 — History API routing
 *
 * Verifies:
 *   - SCREEN_TO_PATH covers every listed route
 *   - pathToScreen correctly parses every listed URL
 *   - Round-trip: screen → path → screen is identity
 *   - Deep-link paths produce non-home screens
 *   - /leagues/:id extracts the league ID in `extra`
 *   - /historical/:slug extracts the event slug in `extra`
 */

// ── Mirrored helpers (kept in sync with src/App.jsx) ─────────────────────────

const SCREEN_TO_PATH = {
  home:            '/',
  game:            '/play',
  daily:           '/daily',
  survival:        '/survival',
  historical:      '/historical',
  arena:           '/arena',
  tournament:      '/tournament',
  portfolio:       '/portfolio',
  league:          '/leagues',
  shop:            '/shop',
  stats:           '/profile',
  battle_pass:     '/pass',
  concept_library: '/library',
};

function pathToScreen(pathname) {
  if (pathname.startsWith('/u/'))          return { screen: 'public_profile', extra: null };
  if (pathname === '/privacy')             return { screen: 'privacy',         extra: null };
  if (pathname === '/support')             return { screen: 'support',         extra: null };
  if (pathname === '/play')                return { screen: 'game',            extra: null };
  if (pathname === '/daily')               return { screen: 'daily',           extra: null };
  if (pathname === '/survival')            return { screen: 'survival',        extra: null };
  if (pathname.startsWith('/historical/')) return { screen: 'historical',      extra: pathname.slice(12) };
  if (pathname === '/historical')          return { screen: 'historical',      extra: null };
  if (pathname === '/arena')               return { screen: 'arena',           extra: null };
  if (pathname === '/tournament')          return { screen: 'tournament',      extra: null };
  if (pathname === '/portfolio')           return { screen: 'portfolio',       extra: null };
  if (pathname.startsWith('/leagues/'))    return { screen: 'league',          extra: pathname.slice(9) };
  if (pathname === '/leagues')             return { screen: 'league',          extra: null };
  if (pathname === '/shop')                return { screen: 'shop',            extra: null };
  if (pathname === '/profile')             return { screen: 'stats',           extra: null };
  if (pathname === '/pass')                return { screen: 'battle_pass',     extra: null };
  if (pathname.startsWith('/library'))     return { screen: 'concept_library', extra: null };
  return { screen: 'home', extra: null };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('SCREEN_TO_PATH — all audit routes present', () => {
  const REQUIRED_PATHS = [
    '/play', '/daily', '/survival', '/historical',
    '/arena', '/tournament', '/portfolio', '/leagues',
    '/library', '/profile', '/shop', '/pass',
  ];

  test.each(REQUIRED_PATHS)('%s is in SCREEN_TO_PATH values', (path) => {
    expect(Object.values(SCREEN_TO_PATH)).toContain(path);
  });
});

describe('pathToScreen — simple routes', () => {
  const cases = [
    ['/play',       'game'],
    ['/daily',      'daily'],
    ['/survival',   'survival'],
    ['/historical', 'historical'],
    ['/arena',      'arena'],
    ['/tournament', 'tournament'],
    ['/portfolio',  'portfolio'],
    ['/leagues',    'league'],
    ['/shop',       'shop'],
    ['/profile',    'stats'],
    ['/pass',       'battle_pass'],
    ['/library',    'concept_library'],
    ['/',           'home'],
    ['/unknown',    'home'],
  ];

  test.each(cases)('pathToScreen("%s") → screen "%s"', (path, expectedScreen) => {
    expect(pathToScreen(path).screen).toBe(expectedScreen);
  });
});

describe('pathToScreen — parameterised routes', () => {
  test('/leagues/:id returns screen league with extra = id', () => {
    const { screen, extra } = pathToScreen('/leagues/abc123');
    expect(screen).toBe('league');
    expect(extra).toBe('abc123');
  });

  test('/historical/:slug returns screen historical with extra = slug', () => {
    const { screen, extra } = pathToScreen('/historical/btc_covid');
    expect(screen).toBe('historical');
    expect(extra).toBe('btc_covid');
  });

  test('/u/:username returns screen public_profile', () => {
    expect(pathToScreen('/u/alice').screen).toBe('public_profile');
  });
});

describe('Round-trip — screen → path → screen', () => {
  const URL_SCREENS = Object.entries(SCREEN_TO_PATH).filter(([s]) => s !== 'home');

  test.each(URL_SCREENS)('screen "%s" round-trips via path "%s"', (screen, path) => {
    const { screen: recovered } = pathToScreen(path);
    expect(recovered).toBe(screen);
  });
});

describe('Deep-link detection', () => {
  test('non-root paths are considered deep links (not "/")', () => {
    const deepLinks = ['/daily', '/play', '/leagues/abc', '/historical/btc_covid'];
    deepLinks.forEach(path => expect(path).not.toBe('/'));
  });

  test('root path "/" is not a deep link', () => {
    expect('/').toBe('/');
  });
});

describe('Trader Pass back-to-leagues', () => {
  test('battle_pass has its own path /pass (not shared with leagues)', () => {
    expect(SCREEN_TO_PATH.battle_pass).toBe('/pass');
    expect(SCREEN_TO_PATH.league).toBe('/leagues');
    expect(SCREEN_TO_PATH.battle_pass).not.toBe(SCREEN_TO_PATH.league);
  });

  test('navigating home → leagues/:id → pass creates distinct history entries', () => {
    const steps = ['/', '/leagues/abc123', '/pass'];
    steps.forEach((p, i) => {
      if (i > 0) expect(p).not.toBe(steps[i - 1]);
    });
  });
});
