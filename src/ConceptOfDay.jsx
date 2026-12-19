import { useLang } from './LangContext.jsx';
import { GLOSSARY } from './tradingGlossary.js';
import { CHARTS } from './glossaryCharts.jsx';
import { BookOpen } from 'lucide-react';

function getUTCDoy(offset = 0) {
  const now = new Date();
  const d   = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset));
  const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.floor((d - jan1) / 86400000) + 1;
}

function isTodayLearned() {
  try {
    const days = JSON.parse(localStorage.getItem('tradaria_concepts_days') || '[]');
    const today = new Date();
    const todayStr = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, '0')}-${String(today.getUTCDate()).padStart(2, '0')}`;
    return Array.isArray(days) && days.includes(todayStr);
  } catch { return false; }
}

// Render word with parenthesized acronym in accent color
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

// Minimal animated candle chart for the home card
function MiniCandleChart({ entry }) {
  const ChartComp = entry.chartId ? CHARTS[entry.chartId] : null;
  if (ChartComp) {
    return (
      <div style={{ borderRadius: '8px', overflow: 'hidden', marginBottom: '12px', height: '90px' }}>
        <ChartComp />
      </div>
    );
  }
  // Fallback: generic mini candlestick chart
  const candles = [
    { x: 14, O: 50, H: 55, L: 44, C: 53 },
    { x: 28, O: 53, H: 57, L: 51, C: 52 },
    { x: 42, O: 52, H: 58, L: 48, C: 56 },
    { x: 56, O: 55, H: 60, L: 52, C: 54 },
    { x: 70, O: 54, H: 62, L: 51, C: 60 },
    { x: 84, O: 60, H: 65, L: 58, C: 61 },
  ];
  const pMin = 44, pMax = 65;
  const py = p => 10 + (pMax - p) * 60 / (pMax - pMin);
  return (
    <div style={{ borderRadius: '8px', overflow: 'hidden', marginBottom: '12px' }}>
      <svg viewBox="0 0 98 78" width="100%" style={{ display: 'block' }}>
        {candles.map(({ x, O, H, L, C }, i) => {
          const bull = C >= O;
          const col  = bull ? 'var(--green)' : 'var(--pink)';
          const bodyY = py(Math.max(O, C));
          const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
          return (
            <g key={i}>
              <line
                x1={x} y1={py(H)} x2={x} y2={py(L)}
                stroke={col} strokeWidth="1" opacity="0.7"
                className="concept-candle-wick"
                style={{ animationDelay: `${i * 0.08}s` }}
              />
              <rect
                x={x - 4} y={bodyY} width={8} height={bodyH}
                fill={col} rx="0.5"
                className="concept-candle"
                style={{ animationDelay: `${i * 0.08}s` }}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function ConceptOfDay({ onNavigate }) {
  const { lang, t } = useLang();
  const doy   = getUTCDoy(0);
  const entry = GLOSSARY[doy % GLOSSARY.length];
  const word  = entry.word[lang] || entry.word.en;
  const def   = entry.definition[lang] || entry.definition.en;
  const learned = isTodayLearned();

  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-default)',
        borderRadius: 'var(--radius-lg)',
        padding: '16px',
        marginBottom: '12px',
        animation: 'fadeInUp 0.4s cubic-bezier(0.4,0,0.2,1) 0.05s both',
      }}
    >
      {/* Top row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
        <span style={{
          fontFamily: 'var(--font-body)',
          fontSize: '11px',
          fontWeight: 800,
          letterSpacing: '0.1em',
          color: 'var(--green)',
        }}>
          {t.wotd.conceptLabel}
        </span>
        <button
          onClick={() => onNavigate('concept_library')}
          style={{
            background: 'transparent',
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            color: 'var(--text-hint)',
            fontFamily: 'var(--font-body)',
            fontSize: '12px',
            cursor: 'pointer',
            padding: '2px 0',
          }}
        >
          <BookOpen size={12} strokeWidth={2} style={{ stroke: 'var(--text-hint)' }} />
          {t.wotd.library} ›
        </button>
      </div>

      {/* Term title */}
      <div style={{ marginBottom: '10px' }}>
        <WordTitle
          word={word}
          accentColor="var(--green)"
          style={{
            fontFamily: 'var(--font-body)',
            fontWeight: 800,
            fontSize: '18px',
            color: 'var(--text-primary)',
            lineHeight: 1.2,
          }}
        />
      </div>

      {/* Mini chart */}
      <MiniCandleChart entry={entry} />

      {/* Description */}
      <p style={{
        fontSize: '13px',
        color: 'var(--text-secondary)',
        margin: '0 0 14px',
        lineHeight: 1.5,
        display: '-webkit-box',
        WebkitLineClamp: 2,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
      }}>
        {def}
      </p>

      {/* CTA button */}
      <button
        onClick={() => onNavigate('concept_of_day')}
        style={{
          width: '100%',
          background: learned ? 'var(--bg-elevated)' : 'var(--pink)',
          border: learned ? '1px solid var(--border-default)' : 'none',
          borderRadius: '8px',
          padding: '12px',
          color: learned ? 'var(--green)' : '#0d0d0d',
          fontFamily: 'var(--font-body)',
          fontWeight: 800,
          fontSize: '13px',
          cursor: 'pointer',
          letterSpacing: '0.03em',
        }}
      >
        {learned ? t.wotd.alreadyLearned + ' ✓' : t.wotd.learnNow}
      </button>
    </div>
  );
}
