import { useState, useEffect, useMemo, useRef } from 'react';
import { Flame, BookOpen, Search, ChevronRight, Check, X } from 'lucide-react';
import { useLang } from './LangContext.jsx';
import { useAuth } from './AuthContext.jsx';
import { GLOSSARY } from './tradingGlossary.js';
import { CHARTS } from './glossaryCharts.jsx';
import ScreenHeader from './components/ui/ScreenHeader.jsx';
import TextTabs from './components/ui/TextTabs.jsx';
import { SERVER } from './config.js';
import { addXP } from './levels.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getUTCDoy(offset = 0) {
  const now = new Date();
  const d   = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset));
  const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.floor((d - jan1) / 86400000) + 1;
}

function todayUTCStr() {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function getLearnedDays() {
  try { return new Set(JSON.parse(localStorage.getItem('tradaria_concepts_days') || '[]')); }
  catch { return new Set(); }
}

function computeStreak(days) {
  if (!days.size) return 0;
  const today = todayUTCStr();
  let streak = 0;
  let check  = new Date();
  check.setUTCHours(0, 0, 0, 0);
  while (true) {
    const str = `${check.getUTCFullYear()}-${String(check.getUTCMonth() + 1).padStart(2, '0')}-${String(check.getUTCDate()).padStart(2, '0')}`;
    if (days.has(str)) {
      streak++;
      check.setUTCDate(check.getUTCDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

function mondayOfCurrentWeek() {
  const now = new Date();
  const utcDay = now.getUTCDay(); // 0=Sun..6=Sat
  const diff   = utcDay === 0 ? -6 : 1 - utcDay;
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + diff));
  return monday;
}

function isoDate(d) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function formatCountdown(secsLeft) {
  const h = Math.floor(secsLeft / 3600);
  const m = Math.floor((secsLeft % 3600) / 60);
  const s = secsLeft % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function secsToMidnightUTC() {
  const now       = new Date();
  const midnight  = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return Math.max(0, Math.floor((midnight - now) / 1000));
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function WordTitle({ word, accentColor, style }) {
  const parts = word.split(/(\([^)]+\))/);
  return (
    <span style={style}>
      {parts.map((p, i) =>
        /^\(/.test(p)
          ? <span key={i} style={{ color: accentColor }}>{p}</span>
          : p
      )}
    </span>
  );
}

function WeeklyRow({ learnedDays, weekDays }) {
  const monday = mondayOfCurrentWeek();
  const today  = todayUTCStr();
  return (
    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '16px' }}>
      {weekDays.map((label, i) => {
        const d    = new Date(monday);
        d.setUTCDate(monday.getUTCDate() + i);
        const str  = isoDate(d);
        const done = learnedDays.has(str);
        const isToday  = str === today;
        const isFuture = str > today;
        return (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', flex: 1 }}>
            <span style={{ fontSize: '9px', color: 'var(--text-hint)', fontFamily: 'var(--font-body)', fontWeight: 600 }}>
              {label}
            </span>
            <div style={{
              width: 22, height: 22, borderRadius: '50%',
              border: done
                ? 'none'
                : isToday
                  ? '2px solid var(--pink)'
                  : isFuture
                    ? '1.5px dashed var(--border-default)'
                    : '1.5px solid var(--text-hint)',
              background: done ? 'var(--green)' : 'transparent',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}>
              {done && <Check size={12} strokeWidth={3} style={{ stroke: '#0d0d0d' }} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Progress ring SVG
function ProgressRing({ value, total, size = 72 }) {
  const r     = (size / 2) - 6;
  const circ  = 2 * Math.PI * r;
  const pct   = total > 0 ? Math.round((value / total) * 100) : 0;
  const dash  = circ - (pct / 100) * circ;
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="var(--border-default)" strokeWidth="5" />
        <circle
          cx={size/2} cy={size/2} r={r} fill="none"
          stroke="var(--green)" strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dash}
          className="concept-progress-ring"
        />
      </svg>
      <div style={{
        position: 'absolute', inset: 0,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      }}>
        <span style={{ fontFamily: 'var(--font-body)', fontWeight: 800, fontSize: '15px', color: 'var(--text-primary)', lineHeight: 1 }}>
          {pct}%
        </span>
        <span style={{ fontFamily: 'var(--font-body)', fontSize: '9px', color: 'var(--text-muted)', marginTop: '2px' }}>
          {value}/{total}
        </span>
      </div>
    </div>
  );
}

function CategoryBadge({ cat, style }) {
  return (
    <span style={{
      fontFamily: 'var(--font-body)',
      fontSize: '10px',
      fontWeight: 700,
      letterSpacing: '0.08em',
      padding: '2px 7px',
      borderRadius: '4px',
      background: 'var(--bg-elevated)',
      color: 'var(--text-muted)',
      ...style,
    }}>
      {cat}
    </span>
  );
}

// ─── Concept Detail View ──────────────────────────────────────────────────────

function ConceptDetail({ index, isToday, learnedDays, onLearn, onQuiz, onLibrary, onBack, onSelectIndex }) {
  const { lang, t } = useLang();
  const entry  = GLOSSARY[index];
  const word   = entry.word[lang]       || entry.word.en;
  const def    = entry.definition[lang] || entry.definition.en;
  const ex     = entry.example?.[lang]  || entry.example?.en;
  const cat    = entry.category?.[lang] || entry.category?.en || '';
  const ChartComp = entry.chartId ? CHARTS[entry.chartId] : null;

  const todayStr  = todayUTCStr();
  const learned   = learnedDays.has(isToday ? todayStr : `learned_${index}`);
  const [showXP, setShowXP] = useState(false);

  // Countdown (only for today's concept)
  const [secs, setSecs] = useState(() => secsToMidnightUTC());
  useEffect(() => {
    if (!isToday) return;
    const id = setInterval(() => setSecs(secsToMidnightUTC()), 1000);
    return () => clearInterval(id);
  }, [isToday]);

  // Streak & weekly data (only used for today view)
  const streak = useMemo(() => isToday ? computeStreak(learnedDays) : 0, [learnedDays, isToday]);
  const doy    = getUTCDoy(0);
  const totalN = GLOSSARY.length;
  const conceptX = (doy % totalN) + 1;

  const tomorrowEntry = GLOSSARY[getUTCDoy(1) % totalN];
  const tomorrowWord  = tomorrowEntry.word[lang] || tomorrowEntry.word.en;

  function handleLearn() {
    if (learnedDays.has(isToday ? todayStr : `learned_${index}`)) return;
    setShowXP(true);
    setTimeout(() => setShowXP(false), 1200);
    onLearn(index, isToday);
  }

  const isLearned = isToday
    ? learnedDays.has(todayStr)
    : learnedDays.has(`learned_${index}`);

  return (
    <div style={{ padding: '0 20px 80px' }}>
      {/* Streak header (today only) */}
      {isToday && (
        <div style={{ marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px' }}>
            <Flame size={16} strokeWidth={2} style={{ stroke: 'var(--pink)', flexShrink: 0 }} />
            <span style={{ fontFamily: 'var(--font-body)', fontWeight: 800, fontSize: '15px', color: 'var(--pink)' }}>
              {streak}
            </span>
            <span style={{ fontFamily: 'var(--font-body)', fontSize: '12px', color: 'var(--text-muted)' }}>
              {t.common.streak}
            </span>
          </div>
          <WeeklyRow learnedDays={learnedDays} weekDays={t.wotd.weekDays} />
        </div>
      )}

      {/* Concept label */}
      {isToday && (
        <div style={{ marginBottom: '10px' }}>
          <span style={{ fontSize: '11px', fontFamily: 'var(--font-body)', color: 'var(--green)', fontWeight: 800, letterSpacing: '0.08em' }}>
            {t.wotd.conceptOf
              .replace('{x}', conceptX)
              .replace('{n}', totalN)}
          </span>
        </div>
      )}

      {/* Title */}
      <div style={{ marginBottom: '8px' }}>
        <WordTitle
          word={word}
          accentColor="var(--green)"
          style={{
            fontFamily: 'var(--font-body)',
            fontWeight: 800,
            fontSize: '26px',
            color: 'var(--text-primary)',
            lineHeight: 1.15,
            overflowWrap: 'break-word',
          }}
        />
      </div>

      {/* Meta: category · read time */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px' }}>
        {cat && <CategoryBadge cat={cat} />}
        <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'var(--font-body)' }}>
          {t.wotd.readMin}
        </span>
      </div>

      {/* Chart */}
      {ChartComp && (
        <div style={{ borderRadius: '10px', overflow: 'hidden', marginBottom: '24px' }}>
          <ChartComp />
        </div>
      )}

      {/* Definition */}
      <p style={{ fontSize: '15px', color: 'var(--text-primary)', lineHeight: 1.65, margin: '0 0 20px' }}>
        {def}
      </p>

      {/* Example */}
      {ex && (
        <div style={{
          background: 'rgba(0,192,135,0.06)',
          borderLeft: '3px solid var(--green)',
          borderRadius: '0 6px 6px 0',
          padding: '12px 16px',
          marginBottom: '28px',
        }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--green)', fontFamily: 'var(--font-body)', letterSpacing: '0.08em', marginBottom: '6px' }}>
            {t.wotd.example.toUpperCase()}
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', fontStyle: 'italic', margin: 0, lineHeight: 1.6 }}>
            {ex}
          </p>
        </div>
      )}

      {/* Mark as learned button */}
      <div style={{ position: 'relative', marginBottom: '14px' }}>
        {showXP && <div className="xp-pop">+50 XP</div>}
        <button
          onClick={handleLearn}
          disabled={isLearned}
          style={{
            width: '100%',
            background: isLearned ? 'var(--green-dim)' : 'var(--pink)',
            border: isLearned ? '1px solid var(--green)' : 'none',
            borderRadius: '10px',
            padding: '14px',
            color: isLearned ? 'var(--green)' : '#0d0d0d',
            fontFamily: 'var(--font-body)',
            fontWeight: 800,
            fontSize: '14px',
            cursor: isLearned ? 'default' : 'pointer',
            letterSpacing: '0.02em',
            transition: 'background 0.2s',
          }}
        >
          {isLearned ? `${t.wotd.alreadyLearned} ✓` : t.wotd.markLearned}
        </button>
      </div>

      {/* Quiz link */}
      {entry.quiz && (
        <button
          onClick={onQuiz}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--green)',
            fontFamily: 'var(--font-body)',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            padding: '8px 0',
            width: '100%',
            textAlign: 'center',
            letterSpacing: '0.02em',
          }}
        >
          {t.wotd.quickQuiz} ›
        </button>
      )}

      {/* Countdown (today only) */}
      {isToday && (
        <div style={{ marginTop: '28px', paddingTop: '20px', borderTop: '1px solid var(--border-default)' }}>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'var(--font-body)', margin: 0, textAlign: 'center' }}>
            {t.wotd.tomorrow
              .replace('{word}', tomorrowWord)
              .replace('{time}', formatCountdown(secs))}
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Quiz View ────────────────────────────────────────────────────────────────

function ConceptQuiz({ index, learnedDays, onLearn, onBack }) {
  const { lang, t } = useLang();
  const entry = GLOSSARY[index];
  const quiz  = entry.quiz;
  if (!quiz) { onBack(); return null; }

  const q       = quiz.q[lang]           || quiz.q.en;
  const opts    = quiz.options.map(o => o[lang] || o.en);
  const expl    = quiz.explanation[lang]  || quiz.explanation.en;

  const [selected, setSelected] = useState(null);

  const totalN  = GLOSSARY.length;
  const learned = learnedDays.size;
  const streak  = computeStreak(learnedDays);

  const wordName   = entry.word[lang] || entry.word.en;
  const siglaMatch = wordName.match(/\(([^)]+)\)/);
  const sigla      = siglaMatch
    ? siglaMatch[1]
    : wordName.split(/\s+/).slice(0, 3).map(w => w[0]).join('').toUpperCase();

  function handleSelect(i) {
    if (selected !== null) return;
    setSelected(i);
    if (i === quiz.correct) onLearn(index, index === (getUTCDoy(0) % totalN));
  }

  const isCorrect = selected === quiz.correct;
  const LETTERS   = ['A', 'B', 'C'];

  return (
    <div style={{ padding: '0 20px 80px' }}>
      {/* Quiz label */}
      <p style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', fontFamily: 'var(--font-body)', letterSpacing: '0.08em', margin: '0 0 10px' }}>
        {sigla} · {t.wotd.quizTitle.toUpperCase()}
      </p>
      {/* Question */}
      <p style={{ fontSize: '24px', fontWeight: 900, color: 'var(--text-primary)', lineHeight: 1.25, margin: '0 0 24px', fontFamily: 'var(--font-body)' }}>
        {q}
      </p>

      {/* Options */}
      {opts.map((opt, i) => {
        const isOpt = i === quiz.correct;
        const isSel = selected === i;
        const shown = selected !== null;
        let rowBg = 'transparent', border = '1px solid transparent';
        let circBg = 'transparent', circBorder = 'var(--border-default)';
        let circContent = <span style={{ fontFamily: 'var(--font-body)', fontSize: '12px', fontWeight: 800, color: shown ? 'var(--text-hint)' : 'var(--text-secondary)' }}>{LETTERS[i]}</span>;
        let optColor = shown ? 'var(--text-hint)' : 'var(--text-secondary)';
        if (shown) {
          if (isSel && isOpt)  { rowBg = 'rgba(0,192,135,0.07)'; circBg = 'var(--green)'; circBorder = 'var(--green)'; circContent = <Check size={14} strokeWidth={3} style={{ stroke: '#0d0d0d' }} />; optColor = 'var(--green)'; }
          if (isSel && !isOpt) { rowBg = 'rgba(224,85,133,0.07)'; circBg = 'var(--pink)'; circBorder = 'var(--pink)'; circContent = <X size={14} strokeWidth={3} style={{ stroke: '#0d0d0d' }} />; optColor = 'var(--pink)'; }
          if (!isSel && isOpt && !isCorrect) { border = '1px solid var(--green)'; optColor = 'var(--text-primary)'; }
        }
        return (
          <button
            key={i}
            onClick={() => handleSelect(i)}
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '14px', background: rowBg, border, borderRadius: '10px', padding: '14px 16px', cursor: selected !== null ? 'default' : 'pointer', textAlign: 'left', marginBottom: '10px', transition: 'background 0.15s' }}
          >
            <div
              className={shown && isSel ? 'quiz-circle-anim' : ''}
              style={{ width: 28, height: 28, borderRadius: '50%', border: `2px solid ${circBorder}`, background: circBg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
            >
              {circContent}
            </div>
            <span style={{ fontSize: '14px', color: optColor, fontFamily: 'var(--font-body)', lineHeight: 1.4 }}>{opt}</span>
          </button>
        );
      })}

      {/* Post-answer */}
      {selected !== null && (
        isCorrect ? (
          <div style={{ marginTop: '8px' }}>
            <div className="xp-pop-big" style={{ fontSize: '50px', fontWeight: 900, color: 'var(--green)', fontFamily: 'var(--font-body)', textAlign: 'center', margin: '0 0 8px' }}>
              +50 XP
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', marginBottom: '20px' }}>
              <Flame size={16} strokeWidth={2.5} aria-hidden style={{ stroke: 'var(--pink)', fill: 'none' }} />
              <span style={{ fontSize: '14px', color: 'var(--pink)', fontWeight: 700, fontFamily: 'var(--font-body)' }}>
                {t.wotd.quizStreakLine.replace('{n}', streak)}
              </span>
            </div>
            <div style={{ marginBottom: '20px' }}>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'var(--font-body)', marginBottom: '8px' }}>
                {t.wotd.quizProgress.replace('{x}', learned).replace('{n}', totalN)}
              </div>
              <div style={{ height: '6px', background: 'var(--border-default)', borderRadius: '3px', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${Math.min(100, (learned / totalN) * 100)}%`, background: 'var(--green)', borderRadius: '3px', transition: 'width 0.5s ease' }} />
              </div>
            </div>
            <button
              onClick={onBack}
              style={{ width: '100%', padding: '14px', background: 'var(--pink)', border: 'none', borderRadius: '12px', color: '#fff', fontFamily: 'var(--font-body)', fontSize: '16px', fontWeight: 800, cursor: 'pointer', letterSpacing: '0.03em' }}
            >
              {t.wotd.quizContinue}
            </button>
          </div>
        ) : (
          <div style={{ marginTop: '12px' }}>
            <div style={{ fontSize: '36px', fontWeight: 900, color: 'var(--pink)', fontFamily: 'var(--font-body)', marginBottom: '10px' }}>
              {t.wotd.quizAlmost}
            </div>
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: '0 0 20px', lineHeight: 1.6 }}>{expl}</p>
            <div style={{ marginBottom: '20px' }}>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'var(--font-body)', marginBottom: '8px' }}>
                {t.wotd.quizProgress.replace('{x}', learned).replace('{n}', totalN)}
              </div>
              <div style={{ height: '6px', background: 'var(--border-default)', borderRadius: '3px', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${Math.min(100, (learned / totalN) * 100)}%`, background: 'var(--green)', borderRadius: '3px', transition: 'width 0.5s ease' }} />
              </div>
            </div>
            <button
              onClick={onBack}
              style={{ width: '100%', padding: '14px', background: 'transparent', border: '1.5px solid var(--pink)', borderRadius: '12px', color: 'var(--pink)', fontFamily: 'var(--font-body)', fontSize: '16px', fontWeight: 800, cursor: 'pointer', letterSpacing: '0.03em' }}
            >
              {t.wotd.quizContinue}
            </button>
          </div>
        )
      )}
    </div>
  );
}

// ─── Library View ─────────────────────────────────────────────────────────────

function ConceptLibrary({ learnedDays, onSelectIndex, onClose }) {
  const { lang, t }   = useLang();
  const [tab,    setTab]    = useState('all');
  const [search, setSearch] = useState('');
  const doy     = getUTCDoy(0);
  const totalN  = GLOSSARY.length;
  const todayIdx    = doy % totalN;
  const tomorrowIdx = getUTCDoy(1) % totalN;

  const CAT_TABS = [
    { value: 'all',        label: t.wotd.catAll },
    { value: 'Structure',  label: t.wotd.catStructure },
    { value: 'Liquidity',  label: t.wotd.catLiquidity },
    { value: 'Entries',    label: t.wotd.catEntries },
    { value: 'Management', label: t.wotd.catManagement },
  ];

  const learned   = learnedDays.size;
  const todayStr  = todayUTCStr();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GLOSSARY.map((e, i) => ({ e, i })).filter(({ e }) => {
      const w = (e.word[lang] || e.word.en).toLowerCase();
      const d = (e.definition[lang] || e.definition.en).toLowerCase();
      const matchSearch = !q || w.includes(q) || d.includes(q);
      const matchTab    = tab === 'all' || (e.category?.en || '') === tab;
      return matchSearch && matchTab;
    });
  }, [search, tab, lang]);

  const CAT_COLORS = {
    Structure:  'var(--green)',
    Liquidity:  '#22d3a5',
    Entries:    'var(--pink)',
    Management: 'var(--color-neutral)',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Header */}
      <ScreenHeader title={t.wotd.libraryTitle} onBack={onClose} />

      {/* Progress ring */}
      <div style={{ padding: '12px 20px 16px', display: 'flex', alignItems: 'center', gap: '16px', borderBottom: '1px solid var(--border-default)', flexShrink: 0 }}>
        <ProgressRing value={learned} total={totalN} size={72} />
        <div>
          <div style={{ fontFamily: 'var(--font-body)', fontWeight: 800, fontSize: '20px', color: 'var(--text-primary)' }}>
            {t.wotd.libraryTotal.replace('{learned}', learned).replace('{total}', totalN)}
          </div>
          <div style={{ fontFamily: 'var(--font-body)', fontSize: '13px', color: 'var(--text-muted)', marginTop: '2px' }}>
            {t.wotd.libraryProgress.replace('{pct}', learned > 0 ? Math.round((learned / totalN) * 100) : 0)}
          </div>
        </div>
      </div>

      {/* Category tabs */}
      <div style={{ padding: '12px 20px 0', flexShrink: 0 }}>
        <TextTabs tabs={CAT_TABS} active={tab} onChange={setTab} />
      </div>

      {/* Search */}
      <div style={{ padding: '10px 20px', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1.5px solid var(--border-default)', paddingBottom: '8px' }}>
          <Search size={14} strokeWidth={2} style={{ stroke: 'var(--text-hint)', flexShrink: 0 }} />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search..."
            autoComplete="off"
            spellCheck={false}
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-body)',
              fontSize: '14px',
              outline: 'none',
            }}
          />
        </div>
      </div>

      {/* Term count */}
      <div style={{ padding: '0 20px 6px', flexShrink: 0 }}>
        <span style={{ fontFamily: 'var(--font-body)', fontSize: '12px', color: 'var(--text-muted)' }}>
          {filtered.length} {filtered.length === 1 ? 'term' : 'terms'}
        </span>
      </div>

      {/* List */}
      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 'env(safe-area-inset-bottom, 20px)' }}>
        {filtered.map(({ e, i }) => {
          const word  = e.word[lang] || e.word.en;
          const def   = e.definition[lang] || e.definition.en;
          const catEn = e.category?.en || 'Structure';
          const isLearned = learnedDays.has(i === todayIdx ? todayStr : `learned_${i}`);

          return (
            <button
              key={i}
              onClick={() => onSelectIndex(i)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                background: 'transparent',
                border: 'none',
                borderBottom: '1px solid var(--border-subtle)',
                padding: '12px 20px',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              {/* Cat icon square */}
              <div style={{
                width: 36, height: 36, borderRadius: '8px', flexShrink: 0,
                background: (CAT_COLORS[catEn] || 'var(--green)') + '18',
                border: `1px solid ${(CAT_COLORS[catEn] || 'var(--green)') + '44'}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <BookOpen size={16} strokeWidth={1.8} style={{ stroke: CAT_COLORS[catEn] || 'var(--green)' }} />
              </div>

              {/* Text */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: '14px', color: 'var(--text-primary)', marginBottom: '2px' }}>
                  {word}
                </div>
                <div style={{
                  fontFamily: 'var(--font-body)', fontSize: '12px', color: 'var(--text-muted)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {def.slice(0, 65)}{def.length > 65 ? '…' : ''}
                </div>
              </div>

              {/* Right badges */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flexShrink: 0 }}>
                {isLearned && <Check size={14} strokeWidth={3} style={{ stroke: 'var(--green)' }} />}
                {i === todayIdx && (
                  <span style={{ fontSize: '9px', fontWeight: 800, color: 'var(--green)', background: 'var(--green-dim)', borderRadius: '3px', padding: '1px 5px', letterSpacing: '0.06em' }}>
                    {t.wotd.labelToday}
                  </span>
                )}
                {i === tomorrowIdx && i !== todayIdx && (
                  <span style={{ fontSize: '9px', fontWeight: 800, color: 'var(--text-muted)', background: 'var(--bg-elevated)', borderRadius: '3px', padding: '1px 5px', letterSpacing: '0.06em' }}>
                    {t.wotd.labelTomorrow}
                  </span>
                )}
                {e.isNew && (
                  <span style={{ fontSize: '9px', fontWeight: 800, color: 'var(--green)', background: 'var(--green-dim)', borderRadius: '3px', padding: '1px 5px', letterSpacing: '0.06em' }}>
                    {t.wotd.labelNew}
                  </span>
                )}
                {!isLearned && i !== todayIdx && i !== tomorrowIdx && !e.isNew && (
                  <ChevronRight size={14} strokeWidth={2} style={{ stroke: 'var(--text-hint)' }} />
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Main ConceptScreen ───────────────────────────────────────────────────────

export default function ConceptScreen({ onBack, startView = 'detail' }) {
  const { user } = useAuth();
  const { t }    = useLang();
  const [view,          setView]          = useState(startView);
  const [libraryIndex,  setLibraryIndex]  = useState(null);
  const [learnedDays,   setLearnedDays]   = useState(() => getLearnedDays());

  const doy      = getUTCDoy(0);
  const todayIdx = doy % GLOSSARY.length;
  const todayStr = todayUTCStr();

  // Which index to show in detail
  const detailIndex = libraryIndex !== null ? libraryIndex : todayIdx;
  const isToday     = detailIndex === todayIdx;

  function markLearned(idx, isToday) {
    const key = isToday ? todayStr : `learned_${idx}`;
    if (learnedDays.has(key)) return;
    // Update localStorage
    const newDays = new Set(learnedDays);
    newDays.add(key);
    setLearnedDays(newDays);
    // Persist to localStorage (store only real date strings for streak calc)
    let newStored = null;
    try {
      const stored = JSON.parse(localStorage.getItem('tradaria_concepts_days') || '[]');
      if (!stored.includes(key)) {
        stored.push(key);
        localStorage.setItem('tradaria_concepts_days', JSON.stringify(stored));
        newStored = stored;
      }
    } catch {}
    // Local XP
    try { addXP(50); } catch {}
    // Server sync (fire-and-forget)
    const token = localStorage.getItem('tradaria_token');
    if (token && user) {
      if (newStored) {
        fetch(`${SERVER}/user/progress`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ conceptsDays: newStored }),
        }).catch(() => {});
      }
    }
  }

  function handleSelectLibraryIndex(i) {
    setLibraryIndex(i);
    setView('library_detail');
  }

  // Scroll to top on view change
  const scrollRef = useRef(null);
  useEffect(() => { scrollRef.current?.scrollTo(0, 0); }, [view, libraryIndex]);

  const header = (() => {
    if (view === 'quiz')           return <ScreenHeader title={''} onBack={() => setView('detail')} />;
    if (view === 'library')        return null; // library has its own header
    if (view === 'library_detail') return <ScreenHeader title={''} onBack={() => setView('library')} />;
    return <ScreenHeader title={''} onBack={onBack} />;
  })();

  if (view === 'library') {
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'var(--bg-base)', zIndex: 10000, display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <div style={{ maxWidth: '480px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', height: '100%' }}>
          <ConceptLibrary
            learnedDays={learnedDays}
            onSelectIndex={handleSelectLibraryIndex}
            onClose={() => setView('detail')}
          />
        </div>
      </div>
    );
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'var(--bg-base)', zIndex: 10000, overflowY: 'auto', paddingTop: 'env(safe-area-inset-top, 0px)' }} ref={scrollRef}>
      <div style={{ maxWidth: '480px', margin: '0 auto' }}>
        {header}
        {/* Library link in header area for detail views */}
        {(view === 'detail' || view === 'library_detail') && (
          <div style={{ padding: '0 20px', display: 'flex', justifyContent: 'flex-end', marginBottom: '4px' }}>
            <button
              onClick={() => setView('library')}
              style={{ background: 'transparent', border: 'none', display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--text-hint)', fontFamily: 'var(--font-body)', fontSize: '12px', cursor: 'pointer', padding: '4px 0' }}
            >
              <BookOpen size={12} strokeWidth={2} style={{ stroke: 'var(--text-hint)' }} />
              {t.wotd.library + ' ›'}
            </button>
          </div>
        )}
        {view === 'quiz' && (
          <div style={{ padding: '0 20px 12px' }}>
            <span style={{ fontFamily: 'var(--font-body)', fontSize: '11px', fontWeight: 800, letterSpacing: '0.08em', color: 'var(--text-muted)' }}>
              {/* Quiz title shown via ScreenHeader subtitle-less design */}
            </span>
          </div>
        )}

        {(view === 'detail' || view === 'library_detail') && (
          <ConceptDetail
            index={detailIndex}
            isToday={isToday && view === 'detail'}
            learnedDays={learnedDays}
            onLearn={markLearned}
            onQuiz={() => setView('quiz')}
            onLibrary={() => setView('library')}
            onBack={view === 'library_detail' ? () => setView('library') : onBack}
            onSelectIndex={handleSelectLibraryIndex}
          />
        )}
        {view === 'quiz' && (
          <ConceptQuiz
            index={detailIndex}
            learnedDays={learnedDays}
            onLearn={markLearned}
            onBack={() => setView('detail')}
          />
        )}
      </div>
    </div>
  );
}

