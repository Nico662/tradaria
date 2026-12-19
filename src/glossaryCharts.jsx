// Chart components for glossary terms.
// To add a new chart: create a component here, add its key to CHARTS,
// and add chartId: 'key' to the corresponding GLOSSARY entry.

// ─── FVG Chart ─────────────────────────────────────────────────────────────

function FVGChart() {
  // price → SVG y  (price range 115-178, y range 14-150)
  const py = p => 14 + (178 - p) * 136 / 63;

  const fvgTopY = py(152);   // top of gap (higher price → lower y)
  const fvgBotY = py(137);   // bottom of gap

  // step=13 for context; slight extra gap (15) around displacement
  const candles = [
    { x: 14,  O: 130, H: 133, L: 128, C: 131 },
    { x: 27,  O: 131, H: 135, L: 129, C: 133 },
    { x: 40,  O: 133, H: 136, L: 131, C: 134 },
    { x: 53,  O: 133, H: 137, L: 131, C: 135 }, // FVG candle-1
    { x: 68,  O: 134, H: 172, L: 132, C: 169, bw: 10 }, // displacement
    { x: 83,  O: 169, H: 175, L: 152, C: 155 }, // FVG candle-3
    { x: 96,  O: 155, H: 158, L: 148, C: 150 },
    { x: 109, O: 150, H: 153, L: 136, C: 138 }, // enters zone
    { x: 122, O: 138, H: 143, L: 134, C: 141 }, // bounce
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* FVG zone — extends from after C1 to right edge */}
      <rect x="60" y={fvgTopY} width="122" height={fvgBotY - fvgTopY} fill="var(--green)1a" />
      <line x1="60" y1={fvgTopY} x2="182" y2={fvgTopY} stroke="var(--green)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.55" />
      <line x1="60" y1={fvgBotY} x2="182" y2={fvgBotY} stroke="var(--green)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.55" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull = C >= O;
        const col  = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* displacement label — above the tall candle */}
      <text
        x="68" y="11"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--color-neutral)" opacity="0.9"
      >↑ displacement</text>

      {/* FVG label — vertically centered in the zone */}
      <text
        x="182" y={(fvgTopY + fvgBotY) / 2 + 3.5}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="8" fontWeight="bold" fill="var(--green)" opacity="0.9"
      >FVG</text>

      {/* fill label — below the candles that re-enter the zone */}
      <text
        x="115" y={fvgBotY + 11}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--green)" opacity="0.6"
      >fill ↑</text>

      {/* bottom watermark */}
      <text
        x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em"
      >BULLISH FVG</text>
    </svg>
  );
}

// ─── Displacement Chart ─────────────────────────────────────────────────────

function DisplacementChart() {
  // price range 120-180 → y range 12-150  (scale 2.3 px/unit)
  const py = p => 12 + (180 - p) * 2.3;

  // displacement group spans candles 4-6
  const dispTop  = py(172) - 4;
  const dispBot  = py(131) + 4;

  const candles = [
    { x: 14,  O: 128, H: 133, L: 126, C: 130 }, // context
    { x: 27,  O: 130, H: 135, L: 128, C: 132 }, // context
    { x: 40,  O: 132, H: 137, L: 130, C: 134 }, // context
    { x: 53,  O: 134, H: 138, L: 132, C: 133 }, // last context (slight bearish)
    { x: 66,  O: 132, H: 150, L: 131, C: 148, bw: 10 }, // displacement 1
    { x: 79,  O: 148, H: 163, L: 147, C: 161, bw: 10 }, // displacement 2
    { x: 92,  O: 161, H: 172, L: 160, C: 170, bw: 10 }, // displacement 3
    { x: 105, O: 170, H: 173, L: 166, C: 167 }, // aftermath
    { x: 118, O: 167, H: 170, L: 163, C: 165 }, // aftermath
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Displacement highlight box */}
      <rect
        x="60" y={dispTop}
        width="38" height={dispBot - dispTop}
        fill="var(--color-neutral)10" rx="3"
      />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* Label above displacement candles */}
      <text
        x="79" y="11"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--color-neutral)" opacity="0.9"
      >↑ displacement</text>

      {/* Bracket lines connecting label to candle group */}
      <line x1="61" y1="14" x2="61" y2="18" stroke="var(--color-neutral)" strokeWidth="0.6" opacity="0.35" />
      <line x1="61" y1="14" x2="97" y2="14" stroke="var(--color-neutral)" strokeWidth="0.6" opacity="0.35" />
      <line x1="97" y1="14" x2="97" y2="18" stroke="var(--color-neutral)" strokeWidth="0.6" opacity="0.35" />

      {/* Watermark */}
      <text
        x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em"
      >DISPLACEMENT</text>
    </svg>
  );
}

// ─── MSS Chart ──────────────────────────────────────────────────────────────

function MSSChart() {
  // price range 119-163, y range 12-150  (scale ≈ 3.27 px/unit)
  const py = p => 12 + (163 - p) * 138 / 44;

  const mssLevel = 150; // the lower high that gets broken
  const mssY = py(mssLevel);

  const candles = [
    { x: 14,  O: 156, H: 162, L: 149, C: 151 }, // swing high (bearish)
    { x: 27,  O: 151, H: 154, L: 139, C: 141 }, // bearish
    { x: 40,  O: 141, H: 149, L: 132, C: 146 }, // bullish pullback
    { x: 53,  O: 146, H: 150, L: 138, C: 140 }, // bearish — LH at 150 (key level)
    { x: 66,  O: 140, H: 143, L: 123, C: 125 }, // big bearish, new LL
    { x: 79,  O: 125, H: 135, L: 122, C: 132 }, // bullish recovery
    { x: 93,  O: 132, H: 147, L: 131, C: 145 }, // bullish, approaching LH
    { x: 108, O: 145, H: 157, L: 144, C: 155, bw: 10 }, // MSS break — closes above 150
    { x: 123, O: 155, H: 160, L: 153, C: 158 }, // continuation
    { x: 136, O: 158, H: 163, L: 156, C: 161 }, // continuation
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* MSS level line — dashed red up to break, then faint green as support */}
      <line x1="53" y1={mssY} x2="108" y2={mssY} stroke="var(--color-down)" strokeWidth="0.9" strokeDasharray="3 2" opacity="0.7" />
      <line x1="108" y1={mssY} x2="182" y2={mssY} stroke="var(--green)" strokeWidth="0.9" strokeDasharray="3 2" opacity="0.3" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* LH marker above the key candle */}
      <text
        x="53" y={py(152)}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--color-down)" opacity="0.85"
      >LH</text>

      {/* MSS label at the breakout candle */}
      <text
        x="108" y="11"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--green)" opacity="0.9"
      >↑ MSS</text>

      {/* Small tick line from label to candle */}
      <line x1="108" y1="13" x2="108" y2="17" stroke="var(--green)" strokeWidth="0.6" opacity="0.4" />

      {/* Watermark */}
      <text
        x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em"
      >BULLISH MSS</text>
    </svg>
  );
}

// ─── Order Block Chart ───────────────────────────────────────────────────────

function OrderBlockChart() {
  // price range 125–185, y range 12–150  (scale 2.3 px/unit)
  const py = p => 12 + (185 - p) * 2.3;

  const obTopY = py(150); // top of OB zone (body open of OB candle)
  const obBotY = py(142); // bottom of OB zone (body close of OB candle)

  const candles = [
    // Context — slight sideways
    { x: 14,  O: 150, H: 153, L: 147, C: 149 },
    { x: 27,  O: 149, H: 152, L: 145, C: 148 },
    { x: 40,  O: 148, H: 151, L: 145, C: 150 },
    // OB candle — last bearish before the move
    { x: 54,  O: 150, H: 154, L: 139, C: 142, bw: 10 },
    // Displacement — strong bullish away
    { x: 68,  O: 143, H: 160, L: 142, C: 156, bw: 10 },
    { x: 82,  O: 156, H: 171, L: 155, C: 168, bw: 10 },
    { x: 96,  O: 168, H: 181, L: 167, C: 178, bw: 10 },
    // Distribution near top
    { x: 110, O: 178, H: 182, L: 173, C: 175 },
    { x: 123, O: 175, H: 177, L: 167, C: 169 },
    // Return to OB
    { x: 136, O: 169, H: 171, L: 159, C: 161 },
    { x: 149, O: 161, H: 163, L: 150, C: 152 },
    // Reaction — bounce from OB zone
    { x: 163, O: 151, H: 164, L: 148, C: 161, bw: 10 },
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* OB zone — from just before the OB candle to right edge */}
      <rect x="48" y={obTopY} width="134" height={obBotY - obTopY} fill="var(--color-neutral)18" />
      <line x1="48" y1={obTopY} x2="182" y2={obTopY} stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.6" />
      <line x1="48" y1={obBotY} x2="182" y2={obBotY} stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.6" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* OB label above the OB candle */}
      <text
        x="54" y="11"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--color-neutral)" opacity="0.9"
      >OB ↓</text>
      <line x1="54" y1="13" x2="54" y2="17" stroke="var(--color-neutral)" strokeWidth="0.6" opacity="0.35" />

      {/* OB label inside the zone on the right */}
      <text
        x="182" y={(obTopY + obBotY) / 2 + 3.5}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="8" fontWeight="bold" fill="var(--color-neutral)" opacity="0.9"
      >OB</text>

      {/* Reaction label above the bounce candle */}
      <text
        x="163" y="11"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--green)" opacity="0.9"
      >↑ reacción</text>
      <line x1="163" y1="13" x2="163" y2="17" stroke="var(--green)" strokeWidth="0.6" opacity="0.4" />

      {/* Watermark */}
      <text
        x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em"
      >BULLISH ORDER BLOCK</text>
    </svg>
  );
}

// ─── Daily Bias Chart ────────────────────────────────────────────────────────

function DailyBiasChart() {
  // price range 112–160, y range 12–135  (scale 2.56 px/unit)
  const py = p => 12 + (160 - p) * 2.56;

  const prevDay = [
    { x: 14, O: 115, H: 120, L: 112, C: 118 },
    { x: 27, O: 118, H: 124, L: 115, C: 122 },
    { x: 40, O: 122, H: 128, L: 119, C: 126 },
    { x: 53, O: 126, H: 132, L: 123, C: 130 },
    { x: 66, O: 130, H: 138, L: 128, C: 136 }, // closes near high → bullish
  ];

  const today = [
    { x: 90,  O: 135, H: 138, L: 126, C: 128, bw: 10 }, // pullback
    { x: 103, O: 128, H: 130, L: 124, C: 125, bw: 10 }, // deeper dip
    { x: 116, O: 125, H: 131, L: 124, C: 129, bw: 10 }, // reversal
    { x: 129, O: 129, H: 137, L: 128, C: 135, bw: 10 }, // push up
    { x: 142, O: 135, H: 143, L: 134, C: 141, bw: 10 }, // strong bull
    { x: 155, O: 141, H: 149, L: 140, C: 147, bw: 10 }, // continuation
    { x: 168, O: 147, H: 156, L: 146, C: 154, bw: 10 }, // strong close
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Today section tint */}
      <rect x="80" y="14" width="104" height="124" fill="var(--green)08" rx="2" />

      {/* Vertical separator */}
      <line x1="79" y1="14" x2="79" y2="138" stroke="#1e2530" strokeWidth="0.8" strokeDasharray="3 2" />

      {/* Section labels */}
      <text x="41"  y="10" textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="#2a3345"  letterSpacing="0.12em">PREV DAY</text>
      <text x="133" y="10" textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)" letterSpacing="0.12em" opacity="0.75">TODAY</text>

      {/* PDC carry-over line from prev day close */}
      <line x1="70" y1={py(136)} x2="182" y2={py(136)}
        stroke="var(--green)" strokeWidth="0.7" strokeDasharray="3 2" opacity="0.2" />
      <text x="181" y={py(136) - 2.5} textAnchor="end" fontFamily="var(--font-body)" fontSize="4.5" fill="var(--green)" opacity="0.35">PDC</text>

      {/* Prev day candles */}
      {prevDay.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* Today candles */}
      {today.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* Bias direction — dashed diagonal from pullback low to final close */}
      <line x1="82" y1={py(128)} x2="176" y2={py(154)}
        stroke="var(--green)" strokeWidth="1.2" strokeDasharray="5 3" opacity="0.28" />

      {/* BULLISH BIAS badge */}
      <rect x="83" y="139" width="96" height="11" fill="var(--green)14" rx="2.5" />
      <text x="131" y="147.5" textAnchor="middle" fontFamily="var(--font-body)" fontSize="6.5" fill="var(--green)" letterSpacing="0.1em" opacity="0.85">BULLISH BIAS ↑</text>

      {/* Watermark */}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">DAILY BIAS</text>
    </svg>
  );
}

// ─── Premium & Discount Chart ────────────────────────────────────────────────

function PremiumDiscountChart() {
  // price range 115–165, y range 16–144  (scale 2.56 px/unit)
  const py  = p => 16 + (165 - p) * 2.56;
  const eqY = py(140); // 50% midpoint = 80
  const shY = py(165); // swing high  = 16
  const slY = py(115); // swing low   = 144

  const candles = [
    // Discount → EQ → Premium (rally)
    { x: 14,  O: 120, H: 124, L: 116, C: 122 },
    { x: 27,  O: 122, H: 130, L: 120, C: 128 },
    { x: 40,  O: 128, H: 143, L: 126, C: 140, bw: 10 }, // crosses EQ
    { x: 53,  O: 140, H: 155, L: 139, C: 152, bw: 10 }, // premium
    { x: 66,  O: 152, H: 165, L: 150, C: 161, bw: 10 }, // SH
    // Retracement through EQ into discount
    { x: 80,  O: 161, H: 163, L: 148, C: 150 },
    { x: 93,  O: 150, H: 153, L: 136, C: 140 },          // back to EQ
    { x: 106, O: 140, H: 142, L: 128, C: 130 },          // discount
    { x: 119, O: 130, H: 132, L: 118, C: 120 },          // deep discount
    // Bounce from discount
    { x: 132, O: 120, H: 126, L: 118, C: 124 },
    { x: 145, O: 124, H: 135, L: 122, C: 133, bw: 10 }, // BUY impulse
    { x: 158, O: 133, H: 144, L: 131, C: 141, bw: 10 }, // back through EQ
    { x: 171, O: 141, H: 150, L: 140, C: 147 },          // premium again
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Zone fills */}
      <rect x="4" y={shY} width="180" height={eqY - shY} fill="var(--color-down)10" />
      <rect x="4" y={eqY} width="180" height={slY - eqY} fill="var(--green)0e" />

      {/* SH / SL boundary lines */}
      <line x1="4" y1={shY} x2="184" y2={shY} stroke="var(--color-down)" strokeWidth="0.7" strokeDasharray="4 2" opacity="0.35" />
      <line x1="4" y1={slY} x2="184" y2={slY} stroke="var(--green)" strokeWidth="0.7" strokeDasharray="4 2" opacity="0.35" />

      {/* EQ 50% — main divider */}
      <line x1="4" y1={eqY} x2="184" y2={eqY} stroke="var(--color-neutral)" strokeWidth="1.2" strokeDasharray="6 3" opacity="0.65" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* Zone labels */}
      <text x="8" y={shY + 14} fontFamily="var(--font-body)" fontSize="7.5" fill="var(--color-down)" letterSpacing="0.06em" opacity="0.75">PREMIUM</text>
      <text x="8" y={eqY + 14} fontFamily="var(--font-body)" fontSize="7.5" fill="var(--green)" letterSpacing="0.06em" opacity="0.75">DISCOUNT</text>

      {/* ↓ SELL annotation above SH candle */}
      <text x="66" y="11" textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-down)" opacity="0.9">↓ SELL</text>
      <line x1="66" y1="13" x2="66" y2="17" stroke="var(--color-down)" strokeWidth="0.6" opacity="0.4" />

      {/* ↑ BUY annotation below deep-discount candles */}
      <text x="138" y={slY - 6} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)" opacity="0.9">↑ BUY</text>
      <line x1="138" y1={slY - 14} x2="138" y2={slY - 11} stroke="var(--green)" strokeWidth="0.6" opacity="0.4" />

      {/* EQ label */}
      <text x="183" y={eqY - 3} textAnchor="end" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-neutral)" opacity="0.85">EQ 50%</text>

      {/* SH / SL tiny labels */}
      <text x="183" y={shY + 5.5} textAnchor="end" fontFamily="var(--font-body)" fontSize="5" fill="var(--color-down)" opacity="0.45">SH</text>
      <text x="183" y={slY - 2.5} textAnchor="end" fontFamily="var(--font-body)" fontSize="5" fill="var(--green)" opacity="0.45">SL</text>

      {/* Watermark */}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">PREMIUM &amp; DISCOUNT</text>
    </svg>
  );
}

// ─── Buyside Liquidity Chart ─────────────────────────────────────────────────

function BuysideLiquidityChart() {
  // price range 120–170, y range 12–148  (scale 2.72 px/unit)
  const py = p => 12 + (170 - p) * 136 / 50;

  const bslLevel = 158;
  const bslY     = py(bslLevel);

  const candles = [
    // Rally that creates the swing high
    { x: 14,  O: 130, H: 134, L: 128, C: 132 },
    { x: 27,  O: 132, H: 142, L: 130, C: 140 },
    { x: 40,  O: 140, H: 158, L: 138, C: 142, bw: 10 }, // swing high at BSL
    // Pullback and consolidation below BSL
    { x: 53,  O: 142, H: 145, L: 133, C: 135 },
    { x: 66,  O: 135, H: 140, L: 132, C: 138 },
    { x: 79,  O: 138, H: 146, L: 136, C: 143 },
    { x: 92,  O: 143, H: 153, L: 141, C: 150 },
    { x: 105, O: 150, H: 157, L: 148, C: 153 }, // just below BSL
    // BSL sweep — wick spikes above 158, closes back below
    { x: 118, O: 153, H: 168, L: 151, C: 155, bw: 10 },
    // Reversal after sweep
    { x: 131, O: 155, H: 157, L: 144, C: 146 },
    { x: 144, O: 146, H: 148, L: 137, C: 139 },
    { x: 157, O: 139, H: 141, L: 130, C: 132 },
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Liquidity pool shading above BSL */}
      <rect x="4" y={bslY - 14} width="180" height="14" fill="#378ADD0c" />

      {/* BSL level line */}
      <line x1="4" y1={bslY} x2="182" y2={bslY} stroke="#378ADD" strokeWidth="1" strokeDasharray="4 2.5" opacity="0.65" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* "stops above" label inside the liquidity zone */}
      <text x="8" y={bslY - 4} fontFamily="var(--font-body)" fontSize="4.8" fill="#378ADD" opacity="0.55" letterSpacing="0.08em">stops above</text>

      {/* BSL label — right side */}
      <text x="182" y={bslY + 5.5} textAnchor="end" fontFamily="var(--font-body)" fontSize="8" fontWeight="bold" fill="#378ADD" opacity="0.9">BSL</text>

      {/* Sweep annotation above sweep candle */}
      <text x="118" y="9" textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-neutral)" opacity="0.9">↑ sweep</text>
      <line x1="118" y1="11" x2="118" y2="15" stroke="var(--color-neutral)" strokeWidth="0.6" opacity="0.4" />

      {/* Reversal annotation above reversal candles */}
      <text x="144" y="9" textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-down)" opacity="0.9">↓ reversal</text>
      <line x1="144" y1="11" x2="144" y2="15" stroke="var(--color-down)" strokeWidth="0.6" opacity="0.4" />

      {/* Watermark */}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">BUY-SIDE LIQUIDITY</text>
    </svg>
  );
}

// ─── Sellside Liquidity Chart ────────────────────────────────────────────────

function SellsideLiquidityChart() {
  // price range 120–172, y range 12–148  (scale 2.615 px/unit)
  const py = p => 12 + (172 - p) * 136 / 52;

  const sslLevel = 134;
  const sslY     = py(sslLevel);

  const candles = [
    // Drop that creates the swing low at SSL
    { x: 14,  O: 164, H: 170, L: 158, C: 160 },
    { x: 27,  O: 160, H: 162, L: 149, C: 151 },
    { x: 40,  O: 151, H: 153, L: 134, C: 138, bw: 10 }, // swing low — wick at SSL
    // Consolidation above SSL (stops accumulate below)
    { x: 53,  O: 138, H: 147, L: 136, C: 144 },
    { x: 66,  O: 144, H: 149, L: 141, C: 143 },
    { x: 79,  O: 143, H: 147, L: 138, C: 140 },
    { x: 92,  O: 140, H: 145, L: 136, C: 142 },
    { x: 105, O: 142, H: 145, L: 136, C: 138 }, // pressing toward SSL
    // Sweep — wick dips below SSL, body closes above
    { x: 118, O: 137, H: 140, L: 123, C: 135, bw: 10 },
    // Reversal after stops cleared
    { x: 131, O: 135, H: 147, L: 133, C: 145 },
    { x: 144, O: 145, H: 157, L: 143, C: 155, bw: 10 },
    { x: 157, O: 155, H: 164, L: 153, C: 162, bw: 10 },
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Liquidity pool shading below SSL */}
      <rect x="4" y={sslY} width="180" height="15" fill="var(--color-neutral)0c" />

      {/* SSL level line */}
      <line x1="4" y1={sslY} x2="182" y2={sslY} stroke="var(--color-neutral)" strokeWidth="1" strokeDasharray="4 2.5" opacity="0.65" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* "stops below" label inside the liquidity zone */}
      <text x="8" y={sslY + 11} fontFamily="var(--font-body)" fontSize="4.8" fill="var(--color-neutral)" opacity="0.55" letterSpacing="0.08em">stops below</text>

      {/* SSL label — right side */}
      <text x="182" y={sslY - 3} textAnchor="end" fontFamily="var(--font-body)" fontSize="8" fontWeight="bold" fill="var(--color-neutral)" opacity="0.9">SSL</text>

      {/* Sweep annotation above sweep candle */}
      <text x="118" y="9" textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-neutral)" opacity="0.9">↓ sweep</text>
      <line x1="118" y1="11" x2="118" y2="15" stroke="var(--color-neutral)" strokeWidth="0.6" opacity="0.4" />

      {/* Reversal annotation above reversal candles */}
      <text x="148" y="9" textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)" opacity="0.9">↑ reversal</text>
      <line x1="144" y1="11" x2="144" y2="15" stroke="var(--green)" strokeWidth="0.6" opacity="0.4" />

      {/* Watermark */}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">SELL-SIDE LIQUIDITY</text>
    </svg>
  );
}

// ─── Liquidity Sweep Chart ──────────────────────────────────────────────────

function LiquiditySweepChart() {
  // price range 118–168, y range 14–148  (scale 2.68 px/unit)
  const py = p => 14 + (168 - p) * 134 / 50;

  const sweepLevel = 158;
  const sweepY     = py(sweepLevel);

  const candles = [
    // Rally builds swing high at 158
    { x: 14,  O: 128, H: 133, L: 125, C: 131 },
    { x: 27,  O: 131, H: 140, L: 129, C: 138 },
    { x: 40,  O: 138, H: 150, L: 136, C: 148 },
    { x: 53,  O: 148, H: 158, L: 146, C: 152, bw: 10 }, // swing HIGH — BSL created
    // Consolidation below level (stops accumulate above)
    { x: 66,  O: 152, H: 156, L: 148, C: 150 },
    { x: 79,  O: 150, H: 155, L: 147, C: 153 },
    { x: 92,  O: 153, H: 157, L: 150, C: 155 },
    // Sweep — wick above 158, body closes back below
    { x: 106, O: 155, H: 165, L: 153, C: 156, bw: 10 },
    // Reversal after stops cleared
    { x: 120, O: 156, H: 157, L: 144, C: 146 },
    { x: 134, O: 146, H: 148, L: 136, C: 138 },
    { x: 148, O: 138, H: 140, L: 128, C: 130 },
    { x: 162, O: 130, H: 132, L: 121, C: 123 },
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Liquidity pool shading above sweep level */}
      <rect x="50" y={sweepY - 18} width="56" height="18" fill="var(--color-neutral)10" />

      {/* Sweep level — yellow before break, faint red after (held as resistance) */}
      <line x1="50" y1={sweepY} x2="103" y2={sweepY} stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="3 2" opacity="0.65" />
      <line x1="103" y1={sweepY} x2="182" y2={sweepY} stroke="var(--color-down)" strokeWidth="0.9" strokeDasharray="3 2" opacity="0.28" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* "stops above" label inside liquidity zone */}
      <text x="76" y={sweepY - 6} textAnchor="middle" fontFamily="var(--font-body)" fontSize="4.5" fill="var(--color-neutral)" opacity="0.5" letterSpacing="0.06em">stops above</text>

      {/* SH label above swing-high candle */}
      <text x="53" y={py(160)} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-neutral)" opacity="0.8">SH</text>

      {/* ↑ sweep annotation above sweep candle wick */}
      <text x="106" y="9" textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-neutral)" opacity="0.9">↑ sweep</text>
      <line x1="106" y1="11" x2="106" y2="15" stroke="var(--color-neutral)" strokeWidth="0.6" opacity="0.4" />

      {/* ↓ reversal annotation */}
      <text x="134" y="9" textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-down)" opacity="0.9">↓ reversal</text>
      <line x1="120" y1="11" x2="120" y2="15" stroke="var(--color-down)" strokeWidth="0.6" opacity="0.4" />

      {/* BSL label — right side */}
      <text x="182" y={sweepY + 5.5} textAnchor="end" fontFamily="var(--font-body)" fontSize="8" fontWeight="bold" fill="var(--color-neutral)" opacity="0.9">BSL</text>

      {/* Watermark */}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">LIQUIDITY SWEEP</text>
    </svg>
  );
}

// ─── Break of Structure Chart ────────────────────────────────────────────────

function BOSChart() {
  const py = p => 14 + (165 - p) * 134 / 45;

  const bosLevel = 140;
  const bosY     = py(bosLevel);

  const candles = [
    { x: 14,  O: 123, H: 127, L: 120, C: 125 },
    { x: 27,  O: 125, H: 132, L: 123, C: 130 },
    { x: 40,  O: 130, H: 140, L: 128, C: 137, bw: 10 }, // HH1 — creates BOS level
    { x: 53,  O: 137, H: 140, L: 130, C: 132 },          // pullback (HL)
    { x: 66,  O: 132, H: 135, L: 129, C: 134 },
    { x: 80,  O: 134, H: 138, L: 132, C: 136 },
    { x: 94,  O: 136, H: 150, L: 135, C: 148, bw: 10 }, // BOS — breaks above 140
    { x: 108, O: 148, H: 155, L: 146, C: 152 },
    { x: 122, O: 152, H: 160, L: 150, C: 157 },
    { x: 136, O: 157, H: 164, L: 155, C: 162 },
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Prior HH level — resistance until break, then flips to support */}
      <line x1="36" y1={bosY} x2="91" y2={bosY} stroke="var(--color-down)" strokeWidth="0.9" strokeDasharray="3 2" opacity="0.65" />
      <line x1="91" y1={bosY} x2="182" y2={bosY} stroke="var(--green)" strokeWidth="0.9" strokeDasharray="3 2" opacity="0.25" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* HH label above swing-high candle */}
      <text
        x="40" y={py(142)}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--color-down)" opacity="0.8"
      >HH</text>

      {/* HL label below pullback candle */}
      <text
        x="53" y={py(128) + 1}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--green)" opacity="0.7"
      >HL</text>

      {/* Prior HH label just before BOS candle */}
      <text
        x="90" y={bosY - 3}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="4.8" fill="var(--color-down)" opacity="0.55"
      >prior HH</text>

      {/* ↑ BOS annotation above breakout candle */}
      <text
        x="94" y="11"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--green)" opacity="0.9"
      >↑ BOS</text>
      <line x1="94" y1="13" x2="94" y2="17" stroke="var(--green)" strokeWidth="0.6" opacity="0.4" />

      {/* Watermark */}
      <text
        x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em"
      >BULLISH BOS</text>
    </svg>
  );
}

// ─── Change of Character Chart ──────────────────────────────────────────────

function CHoCHChart() {
  const py = p => 14 + (165 - p) * 134 / 45;

  const chochLevel = 150;
  const chochY     = py(chochLevel);

  const candles = [
    { x: 10,  O: 153, H: 158, L: 150, C: 151 }, // LH1 ≈ 158
    { x: 23,  O: 151, H: 153, L: 144, C: 145 }, // drop
    { x: 36,  O: 145, H: 148, L: 141, C: 147 }, // bullish bounce
    { x: 49,  O: 147, H: 150, L: 143, C: 144 }, // LH2 = 150 ← CHoCH level
    { x: 62,  O: 144, H: 146, L: 137, C: 138 }, // LL1
    { x: 75,  O: 138, H: 140, L: 133, C: 135 }, // LL2
    { x: 88,  O: 135, H: 139, L: 133, C: 138 }, // reversal start
    { x: 101, O: 138, H: 143, L: 137, C: 142 }, // bullish
    { x: 114, O: 142, H: 151, L: 141, C: 150 }, // approaching level
    { x: 127, O: 150, H: 157, L: 149, C: 156, bw: 10 }, // ↑ CHoCH break
    { x: 141, O: 156, H: 162, L: 155, C: 160 }, // continuation
    { x: 154, O: 160, H: 165, L: 159, C: 163 }, // continuation
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* CHoCH level (LH2) — resistance before break, then flips support */}
      <line x1="45" y1={chochY} x2="124" y2={chochY} stroke="var(--color-down)" strokeWidth="0.9" strokeDasharray="3 2" opacity="0.65" />
      <line x1="124" y1={chochY} x2="182" y2={chochY} stroke="var(--green)" strokeWidth="0.9" strokeDasharray="3 2" opacity="0.25" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* LH1 */}
      <text x="10" y={py(160)} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-down)" opacity="0.75">LH1</text>

      {/* LH2 / CHoCH level label */}
      <text x="47" y={chochY - 3} textAnchor="start" fontFamily="var(--font-body)" fontSize="4.8" fill="var(--color-down)" opacity="0.6">LH2 · CHoCH</text>

      {/* LL2 */}
      <text x="75" y={py(131)} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)" opacity="0.7">LL2</text>

      {/* ↑ CHoCH annotation */}
      <text x="127" y="11" textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)" opacity="0.9">↑ CHoCH</text>
      <line x1="127" y1="13" x2="127" y2="17" stroke="var(--green)" strokeWidth="0.6" opacity="0.4" />

      {/* Watermark */}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">CHANGE OF CHARACTER</text>
    </svg>
  );
}

// ─── OTE Chart ──────────────────────────────────────────────────────────────

function OTEChart() {
  // price range 118-168, y range 14-148  (scale 2.68 px/unit)
  const py = p => 14 + (168 - p) * 134 / 50;

  const sl    = 122;
  const sh    = 162;
  const range = sh - sl; // 40

  const oteTop  = sh - range * 0.618; // ≈ 137.3  (61.8%)
  const oteBot  = sh - range * 0.786; // ≈ 130.6  (78.6%)

  const oteTopY = py(oteTop);
  const oteBotY = py(oteBot);
  const shY     = py(sh);
  const slY     = py(sl);

  const candles = [
    { x: 14,  O: 132, H: 135, L: 128, C: 130 },          // context
    { x: 28,  O: 130, H: 132, L: 122, C: 126 },          // swing low wick
    { x: 43,  O: 127, H: 140, L: 125, C: 138, bw: 10 }, // impulse 1
    { x: 57,  O: 138, H: 153, L: 136, C: 150, bw: 10 }, // impulse 2
    { x: 72,  O: 150, H: 162, L: 148, C: 158, bw: 10 }, // swing high
    { x: 86,  O: 158, H: 160, L: 150, C: 152 },          // pullback starts
    { x: 99,  O: 152, H: 154, L: 144, C: 146 },
    { x: 112, O: 146, H: 148, L: 138, C: 140 },          // entering OTE zone
    { x: 125, O: 140, H: 141, L: 132, C: 134 },          // inside OTE zone
    { x: 139, O: 133, H: 147, L: 131, C: 145, bw: 10 }, // OTE entry / bounce
    { x: 153, O: 145, H: 156, L: 143, C: 153, bw: 10 }, // continuation
    { x: 167, O: 153, H: 163, L: 151, C: 161, bw: 10 }, // continuation
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* SH / SL reference lines — extend from left to just after the swing candles */}
      <line x1="4" y1={shY} x2="83" y2={shY} stroke="var(--color-neutral)" strokeWidth="0.6" strokeDasharray="3 2" opacity="0.3" />
      <line x1="4" y1={slY} x2="83" y2={slY} stroke="var(--color-neutral)" strokeWidth="0.6" strokeDasharray="3 2" opacity="0.3" />

      {/* Fibonacci bracket: vertical spine + tick marks on the left */}
      <line x1="6" y1={shY} x2="6" y2={slY} stroke="var(--color-neutral)" strokeWidth="0.5" opacity="0.2" />
      <line x1="4" y1={shY}     x2="9" y2={shY}     stroke="var(--color-neutral)" strokeWidth="0.8" opacity="0.4" />
      <line x1="4" y1={oteTopY} x2="9" y2={oteTopY} stroke="var(--green)" strokeWidth="0.8" opacity="0.55" />
      <line x1="4" y1={oteBotY} x2="9" y2={oteBotY} stroke="var(--green)" strokeWidth="0.8" opacity="0.55" />
      <line x1="4" y1={slY}     x2="9" y2={slY}     stroke="var(--color-neutral)" strokeWidth="0.8" opacity="0.4" />

      {/* OTE zone fill */}
      <rect x="4" y={oteTopY} width="180" height={oteBotY - oteTopY} fill="var(--green)14" />

      {/* OTE zone borders */}
      <line x1="4" y1={oteTopY} x2="184" y2={oteTopY} stroke="var(--green)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.6" />
      <line x1="4" y1={oteBotY} x2="184" y2={oteBotY} stroke="var(--green)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.6" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* SL label */}
      <text x="28" y={slY + 9} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-neutral)" opacity="0.75">SL</text>

      {/* SH label */}
      <text x="72" y={shY - 3} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-neutral)" opacity="0.75">SH</text>

      {/* Fib labels — right edge */}
      <text x="183" y={shY + 4}     textAnchor="end" fontFamily="var(--font-body)" fontSize="4.8" fill="var(--color-neutral)" opacity="0.45">0%</text>
      <text x="183" y={oteTopY + 4} textAnchor="end" fontFamily="var(--font-body)" fontSize="4.8" fill="var(--green)" opacity="0.85">61.8%</text>
      <text x="183" y={oteBotY + 4} textAnchor="end" fontFamily="var(--font-body)" fontSize="4.8" fill="var(--green)" opacity="0.85">79%</text>
      <text x="183" y={slY + 4}     textAnchor="end" fontFamily="var(--font-body)" fontSize="4.8" fill="var(--color-neutral)" opacity="0.45">100%</text>

      {/* OTE label centred in zone */}
      <text
        x="13" y={(oteTopY + oteBotY) / 2 + 3.5}
        fontFamily="var(--font-body)"
        fontSize="8" fontWeight="bold" fill="var(--green)" opacity="0.9"
      >OTE</text>

      {/* ↑ entry annotation */}
      <text x="139" y="11" textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)" opacity="0.9">↑ entry</text>
      <line x1="139" y1="13" x2="139" y2="17" stroke="var(--green)" strokeWidth="0.6" opacity="0.4" />

      {/* Watermark */}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">OTE · OPTIMAL TRADE ENTRY</text>
    </svg>
  );
}

// ─── Smart Money Concept Chart ──────────────────────────────────────────────

function SmartMoneyChart() {
  // price 112–178 → y 14–150  (2.06 px per unit)
  const py = p => 14 + (178 - p) * 136 / 66;

  const eqLow    = 128;
  const eqLowY   = py(eqLow);   // ≈ 117 — equal lows / sell-side liquidity
  const sweepLow = 120;
  const swpY     = py(sweepLow); // ≈ 133.5

  const candles = [
    { x: 14,  O: 155, H: 158, L: 151, C: 153 },           // context
    { x: 27,  O: 153, H: 155, L: 146, C: 147 },           // drift down
    { x: 40,  O: 147, H: 149, L: 128, C: 130 },           // 1st touch equal low
    { x: 53,  O: 130, H: 138, L: 128, C: 135 },           // bounce
    { x: 66,  O: 135, H: 140, L: 134, C: 137 },
    { x: 79,  O: 137, H: 140, L: 128, C: 130 },           // 2nd touch → equal lows
    { x: 93,  O: 130, H: 131, L: 120, C: 122, bw: 8 },    // SWEEP below SSL
    { x: 108, O: 122, H: 156, L: 121, C: 154, bw: 10 },   // institutional displacement
    { x: 123, O: 154, H: 162, L: 152, C: 160, bw: 10 },   // continuation
    { x: 138, O: 160, H: 168, L: 158, C: 165, bw: 10 },   // continuation
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Equal lows — sell-side liquidity */}
      <line x1="35" y1={eqLowY} x2="88" y2={eqLowY}
        stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="3 2" opacity="0.7" />

      {/* Sweep zone */}
      <rect x="86" y={eqLowY} width="15" height={swpY - eqLowY} fill="var(--color-down)0e" />
      <line x1="86" y1={eqLowY}  x2="101" y2={eqLowY}  stroke="var(--color-down)" strokeWidth="0.5" opacity="0.35" />
      <line x1="86" y1={swpY}    x2="101" y2={swpY}    stroke="var(--color-down)" strokeWidth="0.5" opacity="0.35" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* Labels */}
      <text x="62" y={eqLowY - 4}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="4.8" fill="var(--color-neutral)" opacity="0.8">sell-side liq.</text>

      <text x="93" y={swpY + 9}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--color-down)" opacity="0.9">sweep ↓</text>

      <text x="122" y="10"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--green)" opacity="0.9">SM entry ↑</text>

      {/* Watermark */}
      <text x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em">SMART MONEY CONCEPT</text>
    </svg>
  );
}

// ─── Support Chart ──────────────────────────────────────────────────────────

function SupportChart() {
  // price range 120–172 → y range 12–148  (scale 2.615 px/unit)
  const py = p => 12 + (172 - p) * 136 / 52;

  const supportLevel = 136;
  const supportY     = py(supportLevel);

  const candles = [
    // Context — downtrend approaching support
    { x: 14,  O: 162, H: 166, L: 158, C: 160 },
    { x: 27,  O: 160, H: 162, L: 153, C: 155 },
    { x: 40,  O: 155, H: 157, L: 146, C: 148 },
    // 1st touch — wick into support, close above
    { x: 53,  O: 148, H: 150, L: 134, C: 143, bw: 10 },
    // 1st bounce
    { x: 66,  O: 143, H: 153, L: 141, C: 151, bw: 10 },
    { x: 79,  O: 151, H: 157, L: 149, C: 153 },
    // Pullback — 2nd test
    { x: 92,  O: 153, H: 155, L: 143, C: 145 },
    { x: 105, O: 145, H: 147, L: 135, C: 138 }, // near support
    // 2nd bounce from support zone
    { x: 118, O: 138, H: 148, L: 136, C: 146, bw: 10 },
    { x: 131, O: 146, H: 156, L: 144, C: 154, bw: 10 },
    // Continuation up
    { x: 144, O: 154, H: 162, L: 152, C: 159 },
    { x: 157, O: 159, H: 166, L: 157, C: 163 },
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Support zone fill */}
      <rect x="4" y={supportY} width="180" height="12" fill="var(--green)0d" />

      {/* Support level line */}
      <line x1="4" y1={supportY} x2="182" y2={supportY} stroke="var(--green)" strokeWidth="1.1" strokeDasharray="4 2.5" opacity="0.65" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* Support label — right side */}
      <text x="182" y={supportY - 3} textAnchor="end" fontFamily="var(--font-body)" fontSize="8" fontWeight="bold" fill="var(--green)" opacity="0.9">SUP</text>

      {/* 1st bounce annotation */}
      <text x="66" y="9" textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)" opacity="0.9">↑ bounce 1</text>
      <line x1="66" y1="11" x2="66" y2="15" stroke="var(--green)" strokeWidth="0.6" opacity="0.4" />

      {/* 2nd bounce annotation */}
      <text x="124" y="9" textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)" opacity="0.9">↑ bounce 2</text>
      <line x1="118" y1="11" x2="118" y2="15" stroke="var(--green)" strokeWidth="0.6" opacity="0.4" />

      {/* "buying pressure" label inside zone */}
      <text x="8" y={supportY + 10} fontFamily="var(--font-body)" fontSize="4.8" fill="var(--green)" opacity="0.5" letterSpacing="0.08em">buying pressure</text>

      {/* Watermark */}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">SUPPORT LEVEL</text>
    </svg>
  );
}

// ─── Resistance Chart ────────────────────────────────────────────────────────

function ResistanceChart() {
  // price range 128–180 → y range 12–148  (scale 2.615 px/unit)
  const py = p => 12 + (180 - p) * 136 / 52;

  const resistanceLevel = 164;
  const resistanceY     = py(resistanceLevel);

  const candles = [
    // Context — uptrend approaching resistance
    { x: 14,  O: 136, H: 140, L: 134, C: 139 },
    { x: 27,  O: 139, H: 144, L: 137, C: 143 },
    { x: 40,  O: 143, H: 149, L: 141, C: 147 },
    // 1st touch — wick into resistance, close below
    { x: 53,  O: 147, H: 167, L: 145, C: 156, bw: 10 },
    // 1st rejection
    { x: 66,  O: 156, H: 161, L: 147, C: 149, bw: 10 },
    // Pullback then 2nd approach
    { x: 79,  O: 149, H: 154, L: 147, C: 152 },
    { x: 92,  O: 152, H: 157, L: 150, C: 155 },
    // 2nd touch — wick into resistance, close below
    { x: 105, O: 155, H: 167, L: 153, C: 157, bw: 10 },
    // 2nd rejection — big bearish candle
    { x: 118, O: 157, H: 161, L: 147, C: 149, bw: 10 },
    // Continuation down
    { x: 131, O: 149, H: 151, L: 141, C: 143 },
    { x: 144, O: 143, H: 145, L: 136, C: 138 },
    { x: 157, O: 138, H: 140, L: 131, C: 134 },
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Resistance zone fill */}
      <rect x="4" y={resistanceY - 10} width="180" height="10" fill="var(--color-down)0d" />

      {/* Resistance level line */}
      <line x1="4" y1={resistanceY} x2="182" y2={resistanceY} stroke="var(--color-down)" strokeWidth="1.1" strokeDasharray="4 2.5" opacity="0.65" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* Resistance label — right side */}
      <text x="182" y={resistanceY - 3} textAnchor="end" fontFamily="var(--font-body)" fontSize="8" fontWeight="bold" fill="var(--color-down)" opacity="0.9">RES</text>

      {/* 1st rejection annotation */}
      <text x="59" y={resistanceY + 14} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-down)" opacity="0.9">↓ reject 1</text>
      <line x1="59" y1={resistanceY + 1} x2="59" y2={resistanceY + 8} stroke="var(--color-down)" strokeWidth="0.6" opacity="0.4" />

      {/* 2nd rejection annotation */}
      <text x="111" y={resistanceY + 14} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-down)" opacity="0.9">↓ reject 2</text>
      <line x1="111" y1={resistanceY + 1} x2="111" y2={resistanceY + 8} stroke="var(--color-down)" strokeWidth="0.6" opacity="0.4" />

      {/* "selling pressure" label inside zone */}
      <text x="8" y={resistanceY - 2} fontFamily="var(--font-body)" fontSize="4.8" fill="var(--color-down)" opacity="0.5" letterSpacing="0.08em">selling pressure</text>

      {/* Watermark */}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">RESISTANCE LEVEL</text>
    </svg>
  );
}

// ─── ICT Kill Zones Chart ────────────────────────────────────────────────────

function KillZonesChart() {
  // x axis: 00:00–24:00 UTC → x 6..182 (176 px / 24 h)
  const tx = h => 6 + h * 176 / 24;
  // price 120–168 → y 12..130
  const py = p => 12 + (168 - p) * 118 / 48;

  const zones = [
    { h1: 1,    h2: 5,  fill: '#6678ff12', stroke: '#6678ff', label: 'Asian',   col: '#6678ff' },
    { h1: 7,    h2: 10, fill: 'var(--color-neutral)12', stroke: 'var(--color-neutral)', label: 'London',  col: 'var(--color-neutral)' },
    { h1: 12,   h2: 15, fill: 'var(--green)12', stroke: 'var(--green)', label: 'NY Open', col: 'var(--green)' },
    { h1: 18.5, h2: 21, fill: 'var(--color-down)12', stroke: 'var(--color-down)', label: 'NY PM',   col: 'var(--color-down)' },
  ];

  const candles = [
    { x: tx(1),  O: 140, H: 143, L: 136, C: 138 }, // 00-02 quiet
    { x: tx(3),  O: 138, H: 140, L: 133, C: 135 }, // Asian KZ — sweep low
    { x: tx(5),  O: 135, H: 140, L: 134, C: 139 }, // recovery
    { x: tx(7),  O: 139, H: 141, L: 137, C: 140 }, // pre-London
    { x: tx(9),  O: 140, H: 154, L: 139, C: 152, bw: 9 }, // London — displacement!
    { x: tx(11), O: 152, H: 160, L: 150, C: 158 }, // London continuation
    { x: tx(13), O: 158, H: 160, L: 148, C: 150 }, // NY pullback (OTE)
    { x: tx(15), O: 150, H: 164, L: 149, C: 162, bw: 9 }, // NY Open — push!
    { x: tx(17), O: 162, H: 168, L: 160, C: 165 }, // high of day
    { x: tx(19), O: 165, H: 166, L: 155, C: 157 }, // NY PM — distribution
    { x: tx(21), O: 157, H: 159, L: 151, C: 153 }, // fade
    { x: tx(23), O: 153, H: 155, L: 149, C: 151 }, // close
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Horizontal grid */}
      {[38, 58, 78, 98, 118].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Kill zone bands */}
      {zones.map(z => (
        <g key={z.label}>
          <rect x={tx(z.h1)} y="12" width={tx(z.h2) - tx(z.h1)} height="118" fill={z.fill} />
          <line x1={tx(z.h1)} y1="12" x2={tx(z.h1)} y2="130" stroke={z.stroke} strokeWidth="0.7" opacity="0.55" strokeDasharray="2 2" />
        </g>
      ))}

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 7 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="0.9" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.4" opacity="0.95" />
          </g>
        );
      })}

      {/* Zone label tags */}
      {zones.map(z => {
        const cx = (tx(z.h1) + tx(z.h2)) / 2;
        return (
          <text key={`lbl-${z.label}`}
            x={cx} y="10"
            textAnchor="middle" fontFamily="var(--font-body)"
            fontSize="5" fill={z.col} opacity="0.9" letterSpacing="0.04em"
          >{z.label}</text>
        );
      })}

      {/* London displacement annotation */}
      <text x={tx(9)} y={py(157)} textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="4.8" fill="var(--color-neutral)" opacity="0.85">↑ disp.</text>

      {/* NY Open annotation */}
      <text x={tx(15)} y={py(167)} textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="4.8" fill="var(--green)" opacity="0.85">↑ NY</text>

      {/* OTE pullback annotation */}
      <text x={tx(13)} y={py(146) + 7} textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="4.5" fill="#6678ff" opacity="0.75">OTE</text>

      {/* NY PM reversal annotation */}
      <text x={tx(19)} y={py(169)} textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="4.8" fill="var(--color-down)" opacity="0.85">↓ dist.</text>

      {/* Time axis line */}
      <line x1="6" y1="130" x2="182" y2="130" stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />

      {/* Time ticks: 00h 06h 12h 18h */}
      {[0, 6, 12, 18].map(h => (
        <g key={`t${h}`}>
          <line x1={tx(h)} y1="130" x2={tx(h)} y2="133" stroke="#1e2d3d" strokeWidth="0.8" />
          <text x={tx(h)} y="141"
            textAnchor="middle" fontFamily="var(--font-body)"
            fontSize="5" fill="var(--text-muted)" letterSpacing="0.04em"
          >{String(h).padStart(2,'0')}h</text>
        </g>
      ))}
      <text x="182" y="141" textAnchor="end" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--text-muted)">24h</text>

      {/* Watermark */}
      <text x="6" y="154" fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em">ICT KILL ZONES · UTC</text>
    </svg>
  );
}

// ─── Trend Chart ────────────────────────────────────────────────────────────

function TrendChart() {
  // price range 113–149 → y range 12–148
  const py = p => 12 + (149 - p) * 136 / 36;

  const upCandles = [
    { x: 13,  O: 116, H: 120, L: 114, C: 119 },
    { x: 26,  O: 118, H: 123, L: 116, C: 122 },
    { x: 39,  O: 121, H: 127, L: 119, C: 126 }, // HH1
    { x: 52,  O: 125, H: 127, L: 121, C: 122 }, // HL1
    { x: 65,  O: 122, H: 132, L: 120, C: 131 }, // HH2
    { x: 78,  O: 130, H: 132, L: 126, C: 127 }, // HL2
    { x: 90,  O: 127, H: 141, L: 125, C: 139 }, // HH3 (peak)
  ];

  const downCandles = [
    { x: 103, O: 138, H: 140, L: 130, C: 131 },
    { x: 116, O: 131, H: 136, L: 129, C: 135 }, // LH1
    { x: 129, O: 134, H: 136, L: 122, C: 123 }, // LL1
    { x: 142, O: 123, H: 128, L: 121, C: 127 }, // LH2
    { x: 155, O: 127, H: 129, L: 116, C: 117 }, // LL2
  ];

  // Uptrend support line: through swing lows at x=13 (114) and x=78 (126)
  const utX1 = 13,  utY1 = py(114);
  const utX2 = 96,  utY2 = utY1 + (96 - 13) * (py(126) - py(114)) / (78 - 13);

  // Downtrend resistance line: through swing highs at x=116 (136) and x=142 (128)
  const dtSlope = (py(128) - py(136)) / (142 - 116);
  const dtX1 = 101, dtY1 = py(136) - (116 - 101) * dtSlope;
  const dtX2 = 168, dtY2 = py(128) + (168 - 142) * dtSlope;

  const renderCandles = (list, prefix) => list.map(({ x, O, H, L, C, bw = 8 }, i) => {
    const bull  = C >= O;
    const col   = bull ? 'var(--green)' : 'var(--color-down)';
    const bodyY = py(Math.max(O, C));
    const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
    return (
      <g key={`${prefix}${i}`}>
        <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
        <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
      </g>
    );
  });

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Phase tints */}
      <rect x="4"  y="12" width="90" height="136" fill="var(--green)08" />
      <rect x="98" y="12" width="86" height="136" fill="var(--color-down)08" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Phase divider */}
      <line x1="97" y1="14" x2="97" y2="146" stroke="#1e2e40" strokeWidth="1" strokeDasharray="3 3" />

      {/* Trend lines */}
      <line x1={utX1} y1={utY1} x2={utX2} y2={utY2} stroke="var(--green)" strokeWidth="1.3" strokeDasharray="4 2" opacity="0.75" />
      <line x1={dtX1} y1={dtY1} x2={dtX2} y2={dtY2} stroke="var(--color-down)" strokeWidth="1.3" strokeDasharray="4 2" opacity="0.75" />

      {/* Candles */}
      {renderCandles(upCandles, 'u')}
      {renderCandles(downCandles, 'd')}

      {/* HH labels */}
      <text x="39" y={py(127) - 4} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--green)" opacity="0.9">HH</text>
      <text x="65" y={py(132) - 4} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--green)" opacity="0.9">HH</text>
      <text x="90" y={py(141) - 4} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--green)" opacity="0.9">HH</text>

      {/* HL labels */}
      <text x="52" y={py(121) + 9} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)" opacity="0.7">HL</text>
      <text x="78" y={py(126) + 9} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)" opacity="0.7">HL</text>

      {/* LH labels */}
      <text x="116" y={py(136) - 4} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--color-down)" opacity="0.9">LH</text>
      <text x="142" y={py(128) - 4} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--color-down)" opacity="0.9">LH</text>

      {/* LL labels */}
      <text x="129" y={py(122) + 9} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-down)" opacity="0.7">LL</text>
      <text x="155" y={py(116) + 9} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-down)" opacity="0.7">LL</text>

      {/* Section labels */}
      <text x="48"  y="153" textAnchor="middle" fontFamily="var(--font-body)" fontSize="6" fill="var(--green)" opacity="0.5" letterSpacing="0.06em">UPTREND ↑</text>
      <text x="140" y="153" textAnchor="middle" fontFamily="var(--font-body)" fontSize="6" fill="var(--color-down)" opacity="0.5" letterSpacing="0.06em">DOWNTREND ↓</text>
    </svg>
  );
}

// ─── Doji Chart ─────────────────────────────────────────────────────────────

function DojiChart() {
  const py = p => 12 + (155 - p) * 136 / 40;

  const rally = [
    { x: 12,  O: 116, H: 119, L: 115, C: 118 },
    { x: 25,  O: 118, H: 122, L: 116, C: 121 },
    { x: 38,  O: 120, H: 124, L: 118, C: 123 },
    { x: 51,  O: 122, H: 126, L: 120, C: 125 },
    { x: 64,  O: 124, H: 128, L: 122, C: 127 },
    { x: 77,  O: 126, H: 130, L: 124, C: 129 },
  ];

  // Doji: open ≈ close, long symmetric wicks
  const dX = 100;
  const dO = 135, dC = 135.5, dH = 143, dL = 127;

  const topY  = py(dH);
  const botY  = py(dL);
  const midY  = (py(dO) + py(dC)) / 2;
  const bodyT = py(Math.max(dO, dC));
  const bodyH = Math.max(py(Math.min(dO, dC)) - bodyT, 1.5);

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Doji glow */}
      <rect x={dX - 12} y={topY - 2} width="24" height={botY - topY + 4}
        fill="var(--color-neutral)10" rx="4" />

      {/* Rally candles */}
      {rally.map(({ x, O, H, L, C }, i) => {
        const bY = py(Math.max(O, C));
        const bH = Math.max(py(Math.min(O, C)) - bY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke="var(--green)" strokeWidth="1" opacity="0.65" />
            <rect x={x - 4} y={bY} width="8" height={bH} fill="var(--green)" rx="0.5" opacity="0.85" />
          </g>
        );
      })}

      {/* Doji wick */}
      <line x1={dX} y1={topY} x2={dX} y2={botY} stroke="var(--color-neutral)" strokeWidth="1.3" opacity="0.95" />
      {/* Doji body (tiny) */}
      <rect x={dX - 5} y={bodyT} width="10" height={bodyH} fill="var(--color-neutral)" rx="0.5" opacity="0.95" />

      {/* DOJI label above candle */}
      <text x={dX} y={topY - 7}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="6.5" fontWeight="bold" fill="var(--color-neutral)" letterSpacing="0.1em">DOJI</text>

      {/* Annotation: upper wick */}
      <line x1={dX + 8} y1={topY} x2={148} y2={topY}
        stroke="var(--color-neutral)" strokeWidth="0.7" strokeDasharray="2 2" opacity="0.4" />
      <text x={182} y={topY + 2}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--color-neutral)" opacity="0.7">upper wick</text>

      {/* Annotation: open ≈ close */}
      <line x1={dX + 8} y1={midY} x2={148} y2={midY}
        stroke="var(--color-neutral)" strokeWidth="0.7" strokeDasharray="2 2" opacity="0.4" />
      <text x={182} y={midY + 2}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--color-neutral)" opacity="0.7">open ≈ close</text>

      {/* Annotation: lower wick */}
      <line x1={dX + 8} y1={botY} x2={148} y2={botY}
        stroke="var(--color-neutral)" strokeWidth="0.7" strokeDasharray="2 2" opacity="0.4" />
      <text x={182} y={botY + 2}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--color-neutral)" opacity="0.7">lower wick</text>

      {/* indecision label below doji */}
      <text x={dX} y={botY + 11}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--color-neutral)" opacity="0.45" letterSpacing="0.08em">indecision</text>

      {/* Rally section label */}
      <text x="44" y="153"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="6" fill="var(--green)" opacity="0.45" letterSpacing="0.06em">RALLY ↑</text>
    </svg>
  );
}

// ─── MACD Chart ─────────────────────────────────────────────────────────────

function MACDChart() {
  // Top panel: price candles  y 12–92  (price 120–160, 80 px)
  const py = p => 12 + (160 - p) * 2;

  // Bottom panel: MACD  y 103–148  (45 px). Zero line at midpoint y 125.5.
  const zeroY  = 125.5;
  const my = v => zeroY - v * 9;  // ±2.5 MACD units → ±22.5 px

  const candles = [
    { x: 13,  O: 128, H: 131, L: 126, C: 129 },
    { x: 26,  O: 129, H: 132, L: 127, C: 130 },
    { x: 39,  O: 130, H: 133, L: 128, C: 129 }, // losing momentum
    { x: 52,  O: 129, H: 131, L: 125, C: 126 },
    { x: 65,  O: 126, H: 128, L: 122, C: 123 }, // bottom
    { x: 78,  O: 123, H: 126, L: 121, C: 125 }, // reversal starts
    { x: 91,  O: 125, H: 129, L: 123, C: 128 },
    { x: 104, O: 128, H: 133, L: 126, C: 132 }, // crossover candle
    { x: 117, O: 132, H: 137, L: 130, C: 136 },
    { x: 130, O: 136, H: 141, L: 134, C: 140 },
    { x: 143, O: 140, H: 145, L: 138, C: 144 },
    { x: 156, O: 144, H: 149, L: 142, C: 148 },
    { x: 169, O: 148, H: 152, L: 146, C: 151 },
  ];

  // MACD line values (12-EMA minus 26-EMA, scaled)
  const macdVals   = [-1.8, -2.1, -2.3, -2.0, -1.5, -0.8, -0.1, 0.5, 1.1, 1.6, 2.0, 2.2, 2.3];
  // Signal line (9-EMA of MACD, lags slightly)
  const signalVals = [-1.2, -1.5, -1.8, -1.9, -1.8, -1.5, -1.0, -0.4, 0.2, 0.8, 1.3, 1.7, 2.0];

  // Histogram = MACD − Signal
  const histVals = macdVals.map((m, i) => m - signalVals[i]);
  // histVals approx: [-0.6,-0.6,-0.5,-0.1,0.3,0.7,0.9,0.9,0.9,0.8,0.7,0.5,0.3]

  const macdPath   = candles.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x},${my(macdVals[i]).toFixed(1)}`).join(' ');
  const signalPath = candles.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x},${my(signalVals[i]).toFixed(1)}`).join(' ');

  // Crossover happens between index 6 (x=91, MACD=-0.1, Signal=-1.0) and index 7 (x=104, MACD=+0.5, Signal=-0.4)
  // Mark the crossover at ~x=98 (midpoint)
  const crossX = 97;

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* ── PRICE PANEL ── */}
      {[30, 50, 70, 90].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Candles */}
      {candles.map(({ x, O, H, L, C }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - 4} y={bodyY} width={8} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* Crossover vertical guide */}
      <line x1={crossX} y1="14" x2={crossX} y2="92"
        stroke="var(--color-neutral)" strokeWidth="0.7" strokeDasharray="3 2" opacity="0.35" />

      {/* "↑ crossover" annotation */}
      <text x={crossX} y="11" textAnchor="middle"
        fontFamily="var(--font-body)" fontSize="5" fill="var(--color-neutral)" opacity="0.8">↑ cross</text>

      {/* ── SEPARATOR ── */}
      <line x1="6" y1="97" x2="182" y2="97" stroke="#1e2d3d" strokeWidth="0.8" />
      <text x="8" y="101" fontFamily="var(--font-body)" fontSize="4.5" fill="var(--text-muted)">MACD(12,26,9)</text>

      {/* ── MACD PANEL ── */}

      {/* Zero line */}
      <line x1="6" y1={zeroY} x2="182" y2={zeroY}
        stroke="#2a3d52" strokeWidth="0.8" opacity="0.6" />
      <text x="8" y={zeroY - 1.5}
        fontFamily="var(--font-body)" fontSize="4.5" fill="var(--text-muted)" opacity="0.6">0</text>

      {/* Crossover vertical guide in MACD panel */}
      <line x1={crossX} y1="103" x2={crossX} y2="148"
        stroke="var(--color-neutral)" strokeWidth="0.7" strokeDasharray="3 2" opacity="0.35" />

      {/* Histogram bars */}
      {candles.map(({ x }, i) => {
        const hv  = histVals[i];
        const col = hv >= 0 ? 'var(--green)' : 'var(--color-down)';
        const barY = hv >= 0 ? my(hv) : zeroY;
        const barH = Math.abs(my(hv) - zeroY);
        return (
          <rect key={i}
            x={x - 4} y={barY}
            width={8} height={Math.max(barH, 0.8)}
            fill={col} opacity="0.35" rx="0.5" />
        );
      })}

      {/* Signal line */}
      <path d={signalPath} fill="none" stroke="var(--color-neutral)" strokeWidth="1.3" opacity="0.85" />

      {/* MACD line */}
      <path d={macdPath} fill="none" stroke="var(--green)" strokeWidth="1.5" opacity="0.9" />

      {/* Legend */}
      <line x1="8"  y1="144" x2="18" y2="144" stroke="var(--green)" strokeWidth="1.5" opacity="0.9" />
      <text x="20" y="147" fontFamily="var(--font-body)" fontSize="4.5" fill="var(--green)" opacity="0.8">MACD</text>
      <line x1="48" y1="144" x2="58" y2="144" stroke="var(--color-neutral)" strokeWidth="1.3" opacity="0.85" />
      <text x="60" y="147" fontFamily="var(--font-body)" fontSize="4.5" fill="var(--color-neutral)" opacity="0.8">Signal</text>

      {/* Watermark */}
      <text x="182" y="154" textAnchor="end" fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em">BULLISH CROSSOVER</text>
    </svg>
  );
}

// ─── Volume Chart ───────────────────────────────────────────────────────────

function VolumeChart() {
  // Top panel: price candles  y 12–92  (price 120–160, 80 px)
  const py = p => 12 + (160 - p) * 2;

  // Bottom panel: volume bars  y 103–143  (40 px). Bar anchored at y 143.
  const maxVol = 92;
  const vH   = v => (v / maxVol) * 40;
  const vTop = v => 143 - vH(v);

  const candles = [
    { x: 13,  O: 131, H: 133, L: 129, C: 132, vol: 22 }, // consolidation
    { x: 27,  O: 132, H: 134, L: 130, C: 131, vol: 18 },
    { x: 41,  O: 131, H: 134, L: 129, C: 133, vol: 25 },
    { x: 55,  O: 133, H: 135, L: 131, C: 132, vol: 20 },
    { x: 69,  O: 132, H: 135, L: 130, C: 134, vol: 28 },
    { x: 83,  O: 134, H: 143, L: 133, C: 141, vol: 92, bw: 10 }, // breakout — 3× vol
    { x: 97,  O: 141, H: 147, L: 139, C: 145, vol: 55 }, // continuation
    { x: 111, O: 145, H: 150, L: 143, C: 148, vol: 48 },
    { x: 125, O: 148, H: 153, L: 146, C: 152, vol: 52 },
    { x: 139, O: 151, H: 153, L: 147, C: 149, vol: 22 }, // pullback — low vol
    { x: 153, O: 149, H: 152, L: 146, C: 147, vol: 18 },
    { x: 167, O: 147, H: 151, L: 145, C: 150, vol: 42 }, // recovery
  ];

  const avgVol = 36;
  const avgY   = vTop(avgVol);

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* ── PRICE PANEL ── */}
      {[30, 50, 70, 90].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Resistance level — splits before/after breakout */}
      <line x1="4" y1={py(135)} x2="78" y2={py(135)}
        stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4 2" opacity="0.55" />
      <line x1="88" y1={py(135)} x2="182" y2={py(135)}
        stroke="var(--color-neutral)" strokeWidth="0.7" strokeDasharray="4 2" opacity="0.22" />
      <text x="182" y={py(135) - 2} textAnchor="end"
        fontFamily="var(--font-body)" fontSize="4.5" fill="var(--color-neutral)" opacity="0.5">res</text>

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      <text x="83" y="11" textAnchor="middle"
        fontFamily="var(--font-body)" fontSize="5" fill="var(--green)" opacity="0.8">↑ breakout</text>

      {/* ── SEPARATOR ── */}
      <line x1="6" y1="97" x2="182" y2="97" stroke="#1e2d3d" strokeWidth="0.8" />
      <text x="8" y="101" fontFamily="var(--font-body)" fontSize="4.5" fill="var(--text-muted)">VOLUME</text>

      {/* ── VOLUME PANEL ── */}

      {/* Average volume reference line */}
      <line x1="6" y1={avgY} x2="182" y2={avgY}
        stroke="#2a3d52" strokeWidth="0.7" strokeDasharray="3 2" opacity="0.7" />
      <text x="182" y={avgY - 1.5} textAnchor="end"
        fontFamily="var(--font-body)" fontSize="4.5" fill="var(--text-muted)" opacity="0.75">avg</text>

      {/* Volume bars */}
      {candles.map(({ x, C, O, vol, bw = 8 }, i) => {
        const bull = C >= O;
        const col  = bull ? 'var(--green)' : 'var(--color-down)';
        return (
          <rect key={i}
            x={x - bw / 2} y={vTop(vol)}
            width={bw} height={vH(vol)}
            fill={col} opacity="0.75" rx="0.5" />
        );
      })}

      {/* "3×" spike label — above the breakout bar, inside the gap */}
      <text x="83" y="100" textAnchor="middle"
        fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold"
        fill="var(--green)" opacity="0.9">3×</text>

      {/* "low vol" pullback label */}
      <text x="146" y={vTop(20) - 3} textAnchor="middle"
        fontFamily="var(--font-body)" fontSize="4.5"
        fill="var(--color-down)" opacity="0.7">low vol</text>

      {/* Watermark */}
      <text x="6" y="154" fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em">VOLUME CONFIRMS MOVES</text>
    </svg>
  );
}

// ─── RSI Chart ──────────────────────────────────────────────────────────────

function RSIChart() {
  // Top panel: price candles  y 12–92  (price 120–160, 80 px)
  const py = p => 12 + (160 - p) * 2;

  // Bottom panel: RSI oscillator  y 103–143  (RSI 0–100, 40 px)
  const ry = r => 103 + (100 - r) * 0.4;

  const candles = [
    { x: 13,  O: 128, H: 131, L: 126, C: 130 },
    { x: 29,  O: 130, H: 134, L: 128, C: 133 },
    { x: 45,  O: 133, H: 137, L: 131, C: 136 },
    { x: 61,  O: 136, H: 140, L: 134, C: 139 },
    { x: 77,  O: 139, H: 144, L: 137, C: 143, bw: 9 }, // first peak H1
    { x: 93,  O: 142, H: 144, L: 136, C: 138 },
    { x: 109, O: 138, H: 140, L: 133, C: 135 },
    { x: 125, O: 135, H: 140, L: 133, C: 139 },
    { x: 141, O: 139, H: 148, L: 137, C: 147 },
    { x: 157, O: 147, H: 153, L: 145, C: 149, bw: 9 }, // second peak H2 (higher)
    { x: 173, O: 149, H: 151, L: 142, C: 144 },
  ];

  // RSI values aligned to each candle (first peak 78, second peak 66 → bearish divergence)
  const rsiVals = [45, 52, 60, 67, 78, 58, 51, 58, 65, 66, 52];
  const rsiPath = candles
    .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x},${ry(rsiVals[i]).toFixed(1)}`)
    .join(' ');

  const pk1x  = 77,  pk1py = py(144), pk1ry = ry(78);
  const pk2x  = 157, pk2py = py(153), pk2ry = ry(66);

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* ── PRICE PANEL ── */}
      {[30, 50, 70, 90].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Price: higher-high diagonal */}
      <line x1={pk1x} y1={pk1py} x2={pk2x} y2={pk2py}
        stroke="var(--color-down)" strokeWidth="1.1" strokeDasharray="4 2" opacity="0.6" />
      <circle cx={pk1x} cy={pk1py} r="2.5" fill="none" stroke="var(--color-down)" strokeWidth="1" opacity="0.8" />
      <circle cx={pk2x} cy={pk2py} r="2.5" fill="none" stroke="var(--color-down)" strokeWidth="1" opacity="0.8" />
      <text x={pk2x} y={pk2py - 6} textAnchor="middle"
        fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold"
        fill="var(--color-down)" opacity="0.85">HH</text>

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      <text x="9" y="11" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--color-down)" opacity="0.6">price ↑ HH</text>

      {/* ── SEPARATOR ── */}
      <line x1="6" y1="97" x2="182" y2="97" stroke="#1e2d3d" strokeWidth="0.8" />
      <text x="8" y="101" fontFamily="var(--font-body)" fontSize="5" fill="var(--text-muted)">RSI(14)</text>

      {/* ── RSI PANEL ── */}

      {/* Overbought / oversold zones */}
      <rect x="6" y={ry(100)} width="176" height={ry(70) - ry(100)} fill="var(--color-down)08" />
      <rect x="6" y={ry(30)}  width="176" height={ry(0)  - ry(30)}  fill="var(--green)08" />

      {/* Level lines */}
      <line x1="6" y1={ry(70)} x2="182" y2={ry(70)}
        stroke="var(--color-down)" strokeWidth="0.8" strokeDasharray="3 2" opacity="0.45" />
      <text x="176" y={ry(70) - 1} textAnchor="end" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--color-down)" opacity="0.9">70</text>

      <line x1="6" y1={ry(50)} x2="182" y2={ry(50)}
        stroke="#2a3d52" strokeWidth="0.6" opacity="0.45" />

      <line x1="6" y1={ry(30)} x2="182" y2={ry(30)}
        stroke="var(--green)" strokeWidth="0.8" strokeDasharray="3 2" opacity="0.45" />
      <text x="176" y={ry(30) + 5} textAnchor="end" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--green)" opacity="0.9">30</text>

      {/* RSI line */}
      <path d={rsiPath} fill="none" stroke="var(--color-neutral)" strokeWidth="1.5" opacity="0.9" />

      {/* RSI: lower-high diagonal */}
      <line x1={pk1x} y1={pk1ry} x2={pk2x} y2={pk2ry}
        stroke="var(--color-down)" strokeWidth="1.1" strokeDasharray="4 2" opacity="0.6" />
      <circle cx={pk1x} cy={pk1ry} r="2.5" fill="none" stroke="var(--color-down)" strokeWidth="1" opacity="0.8" />
      <circle cx={pk2x} cy={pk2ry} r="2.5" fill="none" stroke="var(--color-down)" strokeWidth="1" opacity="0.8" />
      <text x={pk2x} y={pk2ry + 9} textAnchor="middle"
        fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold"
        fill="var(--color-down)" opacity="0.85">LH</text>

      <text x="95" y={ry(100) + 8} textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--color-down)" opacity="0.75">RSI ↓ LH</text>

      {/* Watermark */}
      <text x="6" y="154" fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em">BEARISH DIVERGENCE</text>
    </svg>
  );
}

// ─── Spread Chart ───────────────────────────────────────────────────────────

function SpreadChart() {
  // Top panel: price  y 12–88  (price 101–106, 15.2 px/unit)
  const py = p => 12 + (106 - p) * 76 / 5;

  // Bottom spread bars: anchor y=144, max sp=7 → max height 36
  const bh = s => s * 36 / 7;

  const data = [
    { x: 13,  O: 103.9, H: 104.5, L: 103.5, C: 104.2, sp: 1.0 },
    { x: 27,  O: 104.2, H: 104.7, L: 103.8, C: 104.0, sp: 0.9 },
    { x: 41,  O: 104.0, H: 104.5, L: 103.7, C: 104.3, sp: 1.1 },
    { x: 55,  O: 104.3, H: 104.8, L: 103.9, C: 104.0, sp: 1.0 },
    { x: 69,  O: 104.0, H: 104.5, L: 103.7, C: 104.2, sp: 0.8 },
    { x: 83,  O: 104.2, H: 104.7, L: 103.8, C: 104.4, sp: 1.0 },
    // NEWS EVENT
    { x: 97,  O: 104.0, H: 104.9, L: 101.8, C: 102.3, sp: 6.5 },
    { x: 111, O: 102.3, H: 103.5, L: 101.6, C: 103.1, sp: 4.8 },
    { x: 125, O: 103.1, H: 104.0, L: 102.6, C: 103.7, sp: 3.0 },
    { x: 139, O: 103.7, H: 104.5, L: 103.3, C: 104.2, sp: 1.8 },
    { x: 153, O: 104.2, H: 104.8, L: 103.8, C: 104.5, sp: 1.1 },
    { x: 167, O: 104.5, H: 105.2, L: 104.1, C: 104.8, sp: 1.0 },
  ];

  // Normal spread zone: mid ~104.0, ±0.3
  const nAskY = py(104.3);  // ≈ 37.8
  const nBidY = py(103.7);  // ≈ 46.9

  // News spread zone: mid ~103.5, ±2.0
  const wAskY = py(105.5);  // ≈ 19.6
  const wBidY = py(101.5);  // ≈ 80.4

  const sp1Y = 144 - bh(1);  // ≈ 138.9
  const sp5Y = 144 - bh(5);  // ≈ 118.3

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* ─ PRICE PANEL grid ─ */}
      {[30, 50, 70, 90].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Normal (tight) bid/ask zone — left half */}
      <rect x="6" y={nAskY} width="84" height={nBidY - nAskY} fill="var(--color-neutral)14" />
      <line x1="6"  y1={nAskY} x2="90" y2={nAskY} stroke="var(--green)" strokeWidth="0.9" strokeDasharray="3 2" opacity="0.8" />
      <line x1="6"  y1={nBidY} x2="90" y2={nBidY} stroke="var(--color-down)" strokeWidth="0.9" strokeDasharray="3 2" opacity="0.8" />

      {/* News (wide) bid/ask zone — right half */}
      <rect x="92" y={wAskY} width="90" height={wBidY - wAskY} fill="var(--color-neutral)12" />
      <line x1="92" y1={wAskY} x2="182" y2={wAskY} stroke="var(--green)" strokeWidth="0.9" strokeDasharray="3 2" opacity="0.8" />
      <line x1="92" y1={wBidY} x2="182" y2={wBidY} stroke="var(--color-down)" strokeWidth="0.9" strokeDasharray="3 2" opacity="0.8" />

      {/* Labels — left zone */}
      <text x="8" y={nAskY - 2}
        fontFamily="var(--font-body)" fontSize="5" fill="var(--green)" opacity="0.9">ASK</text>
      <text x="8" y={nBidY + 6}
        fontFamily="var(--font-body)" fontSize="5" fill="var(--color-down)" opacity="0.9">BID</text>
      <text x="88" y={(nAskY + nBidY) / 2 + 2}
        textAnchor="end"
        fontFamily="var(--font-body)" fontSize="4.5" fill="var(--color-neutral)" opacity="0.7">1 pip</text>

      {/* Labels — right zone */}
      <text x="94" y={wAskY + 7}
        fontFamily="var(--font-body)" fontSize="5" fill="var(--green)" opacity="0.9">ASK</text>
      <text x="94" y={wBidY - 3}
        fontFamily="var(--font-body)" fontSize="5" fill="var(--color-down)" opacity="0.9">BID</text>
      <text x="182" y={(wAskY + wBidY) / 2 + 2}
        textAnchor="end"
        fontFamily="var(--font-body)" fontSize="4.5" fill="var(--color-neutral)" opacity="0.7">5 pips</text>

      {/* News divider */}
      <line x1="91" y1="12" x2="91" y2="88"
        stroke="var(--color-neutral)" strokeWidth="0.7" strokeDasharray="2 2" opacity="0.55" />
      <text x="91" y="11"
        textAnchor="middle"
        fontFamily="var(--font-body)" fontSize="4.5" fill="var(--color-neutral)" opacity="0.9">NEWS</text>

      {/* Candles */}
      {data.map(({ x, O, H, L, C }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - 4} y={bodyY} width="8" height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* ─ SEPARATOR ─ */}
      <line x1="6" y1="94" x2="182" y2="94" stroke="#1e2d3d" strokeWidth="0.8" />
      <text x="8" y="101"
        fontFamily="var(--font-body)" fontSize="4.5" fill="var(--text-muted)">SPREAD</text>

      {/* ─ SPREAD PANEL ─ */}

      {/* Reference: 1 pip */}
      <line x1="6" y1={sp1Y} x2="182" y2={sp1Y}
        stroke="#2a3d52" strokeWidth="0.6" strokeDasharray="3 2" opacity="0.6" />
      <text x="182" y={sp1Y - 1.5}
        textAnchor="end"
        fontFamily="var(--font-body)" fontSize="4.5" fill="var(--text-muted)" opacity="0.7">1p</text>

      {/* Reference: 5 pips */}
      <line x1="6" y1={sp5Y} x2="182" y2={sp5Y}
        stroke="var(--color-neutral)" strokeWidth="0.6" strokeDasharray="3 2" opacity="0.4" />
      <text x="182" y={sp5Y - 1.5}
        textAnchor="end"
        fontFamily="var(--font-body)" fontSize="4.5" fill="var(--color-neutral)" opacity="0.55">5p</text>

      {/* Spread bars */}
      {data.map(({ x, sp }, i) => {
        const h   = bh(sp);
        const col = sp > 2 ? 'var(--color-neutral)' : 'var(--green)';
        return (
          <rect key={i}
            x={x - 4} y={144 - h}
            width={8} height={Math.max(h, 1.5)}
            fill={col} opacity="0.75" rx="0.5" />
        );
      })}

      {/* Spike annotation */}
      <text x="97" y={144 - bh(6.5) - 4}
        textAnchor="middle"
        fontFamily="var(--font-body)" fontSize="5" fontWeight="bold"
        fill="var(--color-neutral)" opacity="0.9">wide!</text>

      {/* Watermark */}
      <text x="6" y="154"
        fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">BID / ASK SPREAD</text>
    </svg>
  );
}

// ─── Volatility Chart ───────────────────────────────────────────────────────

function VolatilityChart() {
  // price → SVG y  (price range 110–175, y range 14–144)
  const py = p => 14 + (175 - p) * 130 / 65;

  const candles = [
    // Low volatility — tight range
    { x: 18,  O: 139, H: 141, L: 137, C: 140, bw: 7 },
    { x: 30,  O: 140, H: 142, L: 138, C: 139, bw: 7 },
    { x: 42,  O: 139, H: 141, L: 137, C: 140, bw: 7 },
    { x: 54,  O: 140, H: 142, L: 138, C: 139, bw: 7 },
    { x: 66,  O: 139, H: 141, L: 137, C: 140, bw: 7 },
    // Transition — growing
    { x: 80,  O: 140, H: 147, L: 132, C: 145, bw: 9 },
    { x: 93,  O: 145, H: 153, L: 128, C: 130, bw: 9 },
    // High volatility — large swings
    { x: 108, O: 130, H: 165, L: 116, C: 160, bw: 10 },
    { x: 123, O: 160, H: 172, L: 124, C: 127, bw: 10 },
    { x: 138, O: 127, H: 168, L: 112, C: 164, bw: 10 },
    { x: 153, O: 164, H: 174, L: 118, C: 121, bw: 10 },
    { x: 168, O: 121, H: 163, L: 111, C: 157, bw: 10 },
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Expanding ATR envelope fill */}
      <polygon points="6,80 182,16 182,142 6,88" fill="var(--green)08" />

      {/* Envelope boundary lines — expanding from narrow to wide */}
      <line x1="6" y1="80" x2="182" y2="16"
        stroke="var(--green)" strokeWidth="0.8" strokeDasharray="3 2" opacity="0.4" />
      <line x1="6" y1="88" x2="182" y2="142"
        stroke="var(--green)" strokeWidth="0.8" strokeDasharray="3 2" opacity="0.4" />

      {/* Subtle divider between low / high vol sections */}
      <line x1="74" y1="14" x2="74" y2="144"
        stroke="var(--color-neutral)" strokeWidth="0.5" strokeDasharray="2 3" opacity="0.2" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.9" />
          </g>
        );
      })}

      {/* Low vol label */}
      <text x="42" y="10"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--green)" opacity="0.7" letterSpacing="0.05em">low vol</text>

      {/* High vol label */}
      <text x="140" y="10"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--color-down)" opacity="0.85" letterSpacing="0.05em">high vol</text>

      {/* ATR label — right edge mid-chart */}
      <text x="182" y="84"
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="6" fontWeight="bold" fill="var(--green)" opacity="0.5">ATR</text>

      {/* Watermark */}
      <text x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em">VOLATILITY</text>
    </svg>
  );
}

// ─── Drawdown Chart ─────────────────────────────────────────────────────────

function DrawdownChart() {
  const py = p => 14 + (170 - p) * 130 / 80;

  const peakPrice   = 158;
  const troughPrice = 117;
  const peakY   = py(peakPrice);    // ≈ 33.5
  const troughY = py(troughPrice);  // ≈ 100.1
  const midY    = (peakY + troughY) / 2;

  const rising = [
    { x: 12,  O: 100, H: 103, L:  98, C: 103 },
    { x: 24,  O: 103, H: 108, L: 101, C: 107 },
    { x: 36,  O: 107, H: 113, L: 105, C: 112 },
    { x: 48,  O: 112, H: 118, L: 110, C: 117 },
    { x: 60,  O: 117, H: 124, L: 115, C: 123 },
    { x: 72,  O: 123, H: 130, L: 121, C: 129 },
    { x: 84,  O: 129, H: 137, L: 127, C: 136 },
  ];

  const peakCandle  = { x: 97,  O: 136, H: 159, L: 134, C: peakPrice };

  const falling = [
    { x: 110, O: peakPrice, H: peakPrice + 1, L: 148, C: 149 },
    { x: 122, O: 149, H: 151, L: 139, C: 140 },
    { x: 134, O: 140, H: 142, L: 130, C: 131 },
    { x: 146, O: 131, H: 133, L: 121, C: 122 },
    { x: 158, O: 122, H: 124, L: troughPrice - 1, C: troughPrice },
  ];

  const recover = [{ x: 170, O: troughPrice, H: troughPrice + 6, L: troughPrice - 1, C: troughPrice + 5 }];

  const allCandles = [...rising, peakCandle, ...falling, ...recover];

  const bX = 181; // bracket x

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Drawdown zone fill */}
      <rect x="6" y={peakY} width="170" height={troughY - peakY} fill="var(--color-down)10" />

      {/* Peak dashed line */}
      <line x1={97} y1={peakY} x2={bX} y2={peakY}
        stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.55" />

      {/* Trough dashed line */}
      <line x1={158} y1={troughY} x2={bX} y2={troughY}
        stroke="var(--color-down)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.55" />

      {/* Bracket */}
      <line x1={bX} y1={peakY} x2={bX} y2={troughY} stroke="var(--color-down)" strokeWidth="1.1" opacity="0.75" />
      <line x1={bX - 2.5} y1={peakY}   x2={bX + 2.5} y2={peakY}   stroke="var(--color-down)" strokeWidth="1.1" opacity="0.75" />
      <line x1={bX - 2.5} y1={troughY} x2={bX + 2.5} y2={troughY} stroke="var(--color-down)" strokeWidth="1.1" opacity="0.75" />

      {/* Candles */}
      {allCandles.map(({ x, O, H, L, C }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - 4} y={bodyY} width="8" height={bodyH} fill={col} rx="0.5" opacity="0.9" />
          </g>
        );
      })}

      {/* PEAK label */}
      <text x={97} y={py(159) - 4}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fontWeight="bold" fill="var(--color-neutral)" opacity="0.9">PEAK</text>

      {/* TROUGH label */}
      <text x={158} y={troughY + 9}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--color-down)" opacity="0.9">TROUGH</text>

      {/* DD annotation — left of bracket, vertically centered */}
      <text x={bX - 5} y={midY - 3}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="6.5" fontWeight="bold" fill="var(--color-down)" opacity="0.9">-26%</text>
      <text x={bX - 5} y={midY + 6}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--color-down)" opacity="0.6" letterSpacing="0.05em">MAX DD</text>

      {/* Watermark */}
      <text x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em">DRAWDOWN</text>
    </svg>
  );
}

// ─── Rally Chart ─────────────────────────────────────────────────────────────

function RallyChart() {
  const py = p => 14 + (150 - p) * 130 / 62;

  const rallyStartPrice = 120;
  const rallyEndPrice   = 148;
  const rallyStartY = py(rallyStartPrice);   // ≈ 76.9
  const rallyEndY   = py(rallyEndPrice);     // ≈ 18.2
  const midY        = (rallyStartY + rallyEndY) / 2;

  const candles = [
    // decline
    { x: 12,  O: 138, H: 141, L: 134, C: 135 },
    { x: 25,  O: 135, H: 137, L: 131, C: 132 },
    { x: 38,  O: 132, H: 134, L: 128, C: 129 },
    { x: 51,  O: 129, H: 131, L: 125, C: 126 },
    // consolidation
    { x: 64,  O: 126, H: 129, L: 123, C: 127 },
    { x: 77,  O: 127, H: 129, L: 122, C: 120 },
    // rally
    { x: 90,  O: 120, H: 130, L: 119, C: 129 },
    { x: 103, O: 129, H: 135, L: 128, C: 134 },
    { x: 116, O: 134, H: 140, L: 133, C: 139 },
    { x: 129, O: 139, H: 144, L: 138, C: 143 },
    { x: 142, O: 143, H: 147, L: 142, C: 146 },
    { x: 155, O: 146, H: 149, L: 145, C: 148 },
    { x: 168, O: 148, H: 150, L: 147, C: 149 },
  ];

  const bX = 180;

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Rally zone fill */}
      <rect x="84" y={rallyEndY} width={bX - 84} height={rallyStartY - rallyEndY} fill="var(--green)10" />

      {/* Rally baseline dashed line */}
      <line x1="84" y1={rallyStartY} x2={bX} y2={rallyStartY}
        stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.55" />

      {/* Rally peak dashed line */}
      <line x1="162" y1={rallyEndY} x2={bX} y2={rallyEndY}
        stroke="var(--green)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.55" />

      {/* Bracket */}
      <line x1={bX} y1={rallyStartY} x2={bX} y2={rallyEndY}
        stroke="var(--green)" strokeWidth="1.1" opacity="0.75" />
      <line x1={bX - 2.5} y1={rallyStartY} x2={bX + 2.5} y2={rallyStartY}
        stroke="var(--green)" strokeWidth="1.1" opacity="0.75" />
      <line x1={bX - 2.5} y1={rallyEndY} x2={bX + 2.5} y2={rallyEndY}
        stroke="var(--green)" strokeWidth="1.1" opacity="0.75" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - 4} y={bodyY} width="8" height={bodyH} fill={col} rx="0.5" opacity="0.9" />
          </g>
        );
      })}

      {/* Catalyst label below breakout candle */}
      <text x={90} y={rallyStartY + 12}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--color-neutral)" opacity="0.75">▲ catalyst</text>

      {/* Gain annotation */}
      <text x={bX - 5} y={midY - 3}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="6.5" fontWeight="bold" fill="var(--green)" opacity="0.9">+12%</text>
      <text x={bX - 5} y={midY + 6}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--green)" opacity="0.6" letterSpacing="0.05em">RALLY</text>

      {/* Watermark */}
      <text x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em">RALLY</text>
    </svg>
  );
}

// ─── Correction Chart ───────────────────────────────────────────────────────

function CorrectionChart() {
  // price 115–155 → y 14–148
  const py = p => 14 + (155 - p) * 134 / 40;

  const peakPrice   = 150;
  const troughPrice = 130;
  const peakY       = py(peakPrice);    // ≈ 30.75
  const troughY     = py(troughPrice);  // ≈ 97.75
  const midY        = (peakY + troughY) / 2;

  const candles = [
    // uptrend
    { x: 13,  O: 120, H: 124, L: 118, C: 123 },
    { x: 26,  O: 123, H: 127, L: 121, C: 126 },
    { x: 39,  O: 126, H: 131, L: 124, C: 130 },
    { x: 52,  O: 130, H: 134, L: 128, C: 133 },
    { x: 65,  O: 133, H: 138, L: 131, C: 137 },
    { x: 78,  O: 137, H: 142, L: 136, C: 141 },
    { x: 91,  O: 141, H: 146, L: 140, C: 145 },
    { x: 104, O: 145, H: 151, L: 144, C: 150 }, // PEAK
    // correction
    { x: 117, O: 150, H: 151, L: 143, C: 144 },
    { x: 130, O: 144, H: 145, L: 137, C: 138 },
    { x: 143, O: 138, H: 139, L: 132, C: 133 },
    { x: 156, O: 133, H: 134, L: 129, C: 130 }, // TROUGH
    // resume
    { x: 169, O: 130, H: 138, L: 129, C: 137 },
  ];

  const bX = 181;

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Correction zone fill */}
      <rect x="108" y={peakY} width="60" height={troughY - peakY} fill="var(--color-down)10" />

      {/* Peak dashed line */}
      <line x1={100} y1={peakY} x2={bX} y2={peakY}
        stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.55" />

      {/* Trough dashed line */}
      <line x1={152} y1={troughY} x2={bX} y2={troughY}
        stroke="var(--color-down)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.55" />

      {/* Right bracket */}
      <line x1={bX} y1={peakY}   x2={bX} y2={troughY}   stroke="var(--color-down)" strokeWidth="1.1" opacity="0.75" />
      <line x1={bX - 2.5} y1={peakY}   x2={bX + 2.5} y2={peakY}   stroke="var(--color-down)" strokeWidth="1.1" opacity="0.75" />
      <line x1={bX - 2.5} y1={troughY} x2={bX + 2.5} y2={troughY} stroke="var(--color-down)" strokeWidth="1.1" opacity="0.75" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - 4} y={bodyY} width="8" height={bodyH} fill={col} rx="0.5" opacity="0.9" />
          </g>
        );
      })}

      {/* Uptrend phase label */}
      <text x="55" y="12"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--green)" opacity="0.5" letterSpacing="0.04em">↑ uptrend</text>

      {/* PEAK label */}
      <text x={104} y={py(151) - 4}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fontWeight="bold" fill="var(--color-neutral)" opacity="0.9">PEAK</text>

      {/* TROUGH label */}
      <text x={156} y={troughY + 9}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--color-down)" opacity="0.9">TROUGH</text>

      {/* Bracket annotation */}
      <text x={bX - 5} y={midY - 3}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="6.5" fontWeight="bold" fill="var(--color-down)" opacity="0.9">-13%</text>
      <text x={bX - 5} y={midY + 6}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--color-down)" opacity="0.6" letterSpacing="0.05em">CORRECTION</text>

      {/* Watermark */}
      <text x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em">CORRECTION · 10–20% FROM PEAK</text>
    </svg>
  );
}

// ─── Bull Market Chart ──────────────────────────────────────────────────────

function BullMarketChart() {
  const py = p => 14 + (155 - p) * 134 / 68;

  const confY = py(113); // +20% above trough (94 → 113)

  const candles = [
    // bear market base
    { x: 14,  O: 108, H: 112, L:  97, C:  98, bw: 10 },
    { x: 27,  O:  98, H: 102, L:  93, C: 101, bw: 10 },
    { x: 40,  O: 101, H: 106, L:  94, C: 105, bw: 10 },
    { x: 53,  O: 105, H: 111, L: 103, C: 110, bw: 10 },
    { x: 66,  O: 110, H: 115, L: 108, C: 113, bw: 10 },
    // bull market confirmed — HH/HL structure
    { x: 79,  O: 113, H: 121, L: 111, C: 120, bw: 10 }, // HH1
    { x: 92,  O: 120, H: 123, L: 115, C: 116, bw: 10 }, // HL1
    { x: 105, O: 116, H: 128, L: 114, C: 127, bw: 10 }, // HH2
    { x: 118, O: 127, H: 130, L: 122, C: 123, bw: 10 }, // HL2
    { x: 131, O: 123, H: 137, L: 121, C: 136, bw: 10 }, // HH3
    { x: 144, O: 136, H: 139, L: 131, C: 132, bw: 10 }, // HL3
    { x: 157, O: 132, H: 144, L: 130, C: 143, bw: 10 }, // HH4
    { x: 170, O: 143, H: 149, L: 141, C: 147, bw: 10 }, // continuation
  ];

  const tlX1 = 40, tlY1 = py(94);
  const tlX2 = 170, tlY2 = py(141);

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Bear base background */}
      <rect x="6" y="14" width="66" height="134" fill="var(--color-down)0a" />

      {/* +20% confirmation line */}
      <line x1="6" y1={confY} x2="182" y2={confY}
        stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.6" />
      <text x="8" y={confY - 2.5}
        fontFamily="var(--font-body)" fontSize="4.5" fill="var(--color-neutral)" opacity="0.8">+20% from low</text>

      {/* Rising trendline */}
      <line x1={tlX1} y1={tlY1} x2={tlX2} y2={tlY2}
        stroke="var(--green)" strokeWidth="1.2" strokeDasharray="4 2" opacity="0.45" />

      {/* Bear → bull separator */}
      <line x1="72" y1="14" x2="72" y2="148"
        stroke="var(--color-neutral)" strokeWidth="0.6" strokeDasharray="2 3" opacity="0.35" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* Trough marker */}
      <circle cx={40} cy={py(94)} r="2.5" fill="none" stroke="var(--color-down)" strokeWidth="1" opacity="0.7" />

      {/* HH labels */}
      <text x={79}  y={py(121) - 5} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--green)" opacity="0.9">HH</text>
      <text x={105} y={py(128) - 5} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--green)" opacity="0.9">HH</text>
      <text x={131} y={py(137) - 5} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--green)" opacity="0.9">HH</text>
      <text x={157} y={py(144) - 5} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--green)" opacity="0.9">HH</text>

      {/* HL labels */}
      <text x={92}  y={py(115) + 10} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)" opacity="0.7">HL</text>
      <text x={118} y={py(122) + 10} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)" opacity="0.7">HL</text>
      <text x={144} y={py(131) + 10} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)" opacity="0.7">HL</text>

      {/* Section labels */}
      <text x="38" y="11"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--color-down)" opacity="0.55" letterSpacing="0.04em">BEAR BASE</text>
      <text x="128" y="11"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--green)" opacity="0.55" letterSpacing="0.04em">BULL MARKET ↑</text>

      {/* Watermark */}
      <text x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em">BULL MARKET · +20% FROM LOWS</text>
    </svg>
  );
}

// ─── Bear Market Chart ──────────────────────────────────────────────────────

function BearMarketChart() {
  const py = p => 14 + (155 - p) * 134 / 68;

  const confY = py(120); // -20% from peak (150 * 0.8 = 120)

  const candles = [
    // brief bull run to peak
    { x: 14,  O: 133, H: 138, L: 130, C: 136, bw: 10 },
    { x: 27,  O: 136, H: 143, L: 134, C: 142, bw: 10 },
    { x: 40,  O: 142, H: 150, L: 140, C: 148, bw: 10 }, // peak
    // bear market — LH/LL structure
    { x: 53,  O: 148, H: 150, L: 136, C: 137, bw: 10 }, // initial drop
    { x: 66,  O: 137, H: 144, L: 132, C: 142, bw: 10 }, // LH1 bounce
    { x: 79,  O: 142, H: 143, L: 128, C: 129, bw: 10 }, // LL1 drop
    { x: 92,  O: 129, H: 136, L: 121, C: 134, bw: 10 }, // LH2 bounce
    { x: 105, O: 134, H: 135, L: 116, C: 117, bw: 10 }, // LL2 drop
    { x: 118, O: 117, H: 124, L: 108, C: 122, bw: 10 }, // LH3 bounce
    { x: 131, O: 122, H: 123, L: 103, C: 104, bw: 10 }, // LL3 drop
    { x: 144, O: 104, H: 108, L:  97, C:  99, bw: 10 }, // continuation
    { x: 157, O:  99, H: 102, L:  91, C:  92, bw: 10 }, // decline
    { x: 170, O:  92, H:  96, L:  87, C:  89, bw: 10 }, // bottom area
  ];

  // falling trendline through LH peaks
  const tlX1 = 66, tlY1 = py(144);
  const tlX2 = 118, tlY2 = py(124);

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Bear zone background */}
      <rect x="47" y="14" width="135" height="134" fill="var(--color-down)0a" />

      {/* -20% confirmation line */}
      <line x1="6" y1={confY} x2="182" y2={confY}
        stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.6" />
      <text x="8" y={confY - 2.5}
        fontFamily="var(--font-body)" fontSize="4.5" fill="var(--color-neutral)" opacity="0.8">-20% from peak</text>

      {/* Falling trendline */}
      <line x1={tlX1} y1={tlY1} x2={tlX2} y2={tlY2}
        stroke="var(--color-down)" strokeWidth="1.2" strokeDasharray="4 2" opacity="0.45" />

      {/* Bull → bear separator */}
      <line x1="47" y1="14" x2="47" y2="148"
        stroke="var(--color-neutral)" strokeWidth="0.6" strokeDasharray="2 3" opacity="0.35" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* Peak marker */}
      <circle cx={40} cy={py(150)} r="2.5" fill="none" stroke="var(--color-neutral)" strokeWidth="1" opacity="0.7" />
      <text x={40} y={py(150) - 4}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fontWeight="bold" fill="var(--color-neutral)" opacity="0.9">PEAK</text>

      {/* LH labels */}
      <text x={66}  y={py(144) - 5} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--color-down)" opacity="0.9">LH</text>
      <text x={92}  y={py(136) - 5} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--color-down)" opacity="0.9">LH</text>
      <text x={118} y={py(124) - 5} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--color-down)" opacity="0.9">LH</text>

      {/* LL labels */}
      <text x={79}  y={py(128) + 10} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-down)" opacity="0.7">LL</text>
      <text x={105} y={py(116) + 10} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-down)" opacity="0.7">LL</text>
      <text x={131} y={py(103) + 10} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-down)" opacity="0.7">LL</text>

      {/* Section labels */}
      <text x="27" y="11"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--green)" opacity="0.55" letterSpacing="0.04em">BULL RUN</text>
      <text x="122" y="11"
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--color-down)" opacity="0.55" letterSpacing="0.04em">BEAR MARKET ↓</text>

      {/* Watermark */}
      <text x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em">BEAR MARKET · -20% FROM PEAK</text>
    </svg>
  );
}

// ─── Fibonacci Chart ────────────────────────────────────────────────────────

function FibonacciChart() {
  const py = p => 14 + (155 - p) * 134 / 62;

  const swingLow  = 100;
  const swingHigh = 150;
  const r = swingHigh - swingLow; // 50

  const fib = [
    { pct: '0%',    p: swingHigh,           col: 'var(--green)', op: 0.55 },
    { pct: '23.6%', p: swingHigh - 0.236*r, col: '#4a6680', op: 0.75 },
    { pct: '38.2%', p: swingHigh - 0.382*r, col: '#4a6680', op: 0.75 },
    { pct: '50%',   p: swingHigh - 0.5  *r, col: 'var(--color-neutral)', op: 0.65 },
    { pct: '61.8%', p: swingHigh - 0.618*r, col: 'var(--color-neutral)', op: 1.0  },
    { pct: '100%',  p: swingLow,            col: 'var(--color-down)', op: 0.55 },
  ];

  const p618 = swingHigh - 0.618 * r; // 119.1

  const candles = [
    // uptrend to swing high
    { x: 13,  O: 100, H: 105, L:  99, C: 104, bw: 7 },
    { x: 23,  O: 104, H: 110, L: 102, C: 109, bw: 7 },
    { x: 33,  O: 109, H: 116, L: 107, C: 115, bw: 7 },
    { x: 43,  O: 115, H: 122, L: 113, C: 121, bw: 7 },
    { x: 53,  O: 121, H: 128, L: 119, C: 127, bw: 7 },
    { x: 63,  O: 127, H: 135, L: 125, C: 133, bw: 7 },
    { x: 73,  O: 133, H: 141, L: 131, C: 140, bw: 7 },
    { x: 83,  O: 140, H: 151, L: 138, C: 150, bw: 7 }, // swing high
    // retracement toward 61.8%
    { x: 95,  O: 150, H: 151, L: 140, C: 141, bw: 7 },
    { x: 105, O: 141, H: 143, L: 131, C: 133, bw: 7 },
    { x: 115, O: 133, H: 135, L: 124, C: 126, bw: 7 },
    { x: 125, O: 126, H: 128, L: 119, C: 122, bw: 7 }, // touch 61.8%
    // bounce and continuation
    { x: 135, O: 122, H: 130, L: 120, C: 129, bw: 7 },
    { x: 145, O: 129, H: 137, L: 127, C: 135, bw: 7 },
    { x: 155, O: 135, H: 143, L: 133, C: 141, bw: 7 },
    { x: 165, O: 141, H: 149, L: 139, C: 147, bw: 7 },
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* 61.8% golden zone fill */}
      <rect x="6" y={py(p618 + 2.5)} width="176" height={py(p618 - 2.5) - py(p618 + 2.5)}
        fill="var(--color-neutral)12" />

      {/* Fibonacci level lines + labels */}
      {fib.map(({ pct, p, col, op }) => {
        const y = py(p);
        return (
          <g key={pct}>
            <line x1="6" y1={y} x2="170" y2={y}
              stroke={col} strokeWidth={pct === '61.8%' ? 1.2 : 0.8}
              strokeDasharray="4 2.5" opacity={op} />
            <text x="182" y={y + 2.5}
              textAnchor="end" fontFamily="var(--font-body)"
              fontSize="5" fill={col} opacity={op}>{pct}</text>
          </g>
        );
      })}

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      {/* Swing high marker */}
      <circle cx={83} cy={py(150)} r="2.5" fill="none" stroke="var(--green)" strokeWidth="1" opacity="0.7" />

      {/* Bounce at 61.8% marker */}
      <circle cx={125} cy={py(119)} r="3" fill="none" stroke="var(--color-neutral)" strokeWidth="1.3" opacity="0.95" />

      {/* Golden ratio label */}
      <text x="8" y={py(p618) - 4}
        fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold"
        fill="var(--color-neutral)" opacity="0.85">golden ratio</text>

      {/* Watermark */}
      <text x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em">FIBONACCI RETRACEMENT</text>
    </svg>
  );
}

// ─── Moving Average Chart ───────────────────────────────────────────────────

function MovingAverageChart() {
  const py = p => 12 + (160 - p) * 4.25;

  const candles = [
    { x: 14,  O: 137, H: 140, L: 134, C: 136 },
    { x: 29,  O: 136, H: 138, L: 132, C: 134 },
    { x: 44,  O: 134, H: 136, L: 131, C: 133 },
    { x: 59,  O: 133, H: 138, L: 131, C: 137 },
    { x: 74,  O: 137, H: 142, L: 135, C: 141 },
    { x: 89,  O: 141, H: 147, L: 139, C: 146 },
    { x: 104, O: 146, H: 152, L: 144, C: 151 },
    { x: 119, O: 151, H: 153, L: 145, C: 147 },
    { x: 134, O: 147, H: 151, L: 144, C: 150 },
    { x: 149, O: 150, H: 156, L: 148, C: 155 },
    { x: 164, O: 155, H: 160, L: 153, C: 158 },
  ];

  // 50 MA (fast, yellow) — starts below 200 MA, crosses above at candle 5→6
  const ma50  = [135, 136, 135, 136, 138, 141, 143, 145, 145, 146, 147];
  // 200 MA (slow, teal) — flat dynamic support line
  const ma200 = [143, 143, 142, 141, 141, 140, 140, 141, 141, 142, 143];

  const ma50Path  = candles.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x},${py(ma50[i]).toFixed(1)}`).join(' ');
  const ma200Path = candles.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x},${py(ma200[i]).toFixed(1)}`).join(' ');

  // golden cross: 50 MA crosses above 200 MA between candle 4 (x=74) and 5 (x=89)
  const crossX = 85;
  const crossY = 96;

  // bounce: candle 7 (x=119) low touches the 50 MA at price 145
  const bounceY = py(145); // 75.75

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* Grid */}
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* 200 MA — teal, flat dynamic support */}
      <path d={ma200Path} fill="none" stroke="var(--green)" strokeWidth="1.8"
        strokeLinejoin="round" opacity="0.85" />

      {/* 50 MA — yellow, tracks price closely */}
      <path d={ma50Path} fill="none" stroke="var(--color-neutral)" strokeWidth="1.8"
        strokeLinejoin="round" opacity="0.85" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.7" />
            <rect x={x - 4} y={bodyY} width={8} height={bodyH} fill={col} rx="0.5" opacity="0.9" />
          </g>
        );
      })}

      {/* Golden cross annotation */}
      <line x1="55" y1="55" x2={crossX - 3} y2={crossY - 3}
        stroke="var(--color-neutral)" strokeWidth="0.8" strokeDasharray="3 2" opacity="0.55" />
      <circle cx={crossX} cy={crossY} r="3.5" fill="none"
        stroke="var(--color-neutral)" strokeWidth="1.2" opacity="0.9" />
      <text x="10" y="48"
        fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold"
        fill="var(--color-neutral)" opacity="0.9">golden</text>
      <text x="10" y="56"
        fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold"
        fill="var(--color-neutral)" opacity="0.9">cross</text>

      {/* Bounce off 50 MA — label between the two MAs at the pullback */}
      <text x="124" y={bounceY + 11}
        textAnchor="start" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--color-neutral)" opacity="0.7">↑ bounce</text>

      {/* MA labels on the right */}
      <text x="181" y={py(147) - 3}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="6" fontWeight="bold" fill="var(--color-neutral)" opacity="0.9">50 MA</text>
      <text x="181" y={py(143) + 8}
        textAnchor="end" fontFamily="var(--font-body)"
        fontSize="6" fontWeight="bold" fill="var(--green)" opacity="0.9">200 MA</text>

      {/* Watermark */}
      <text x="6" y="154"
        fontFamily="var(--font-body)"
        fontSize="5" fill="#4a6888" letterSpacing="0.1em">MOVING AVERAGE</text>
    </svg>
  );
}

// ─── exports ────────────────────────────────────────────────────────────────

// ─── Divergence Chart ───────────────────────────────────────────────────────

function DivergenceChart() {
  // Top panel: price candles  y 12–92  (price 120–160, 80 px)
  const py = p => 12 + (160 - p) * 2;

  // Bottom panel: RSI  y 103–148  (RSI 0–100, 45 px)
  const ry = r => 103 + (100 - r) * 0.4;

  const candles = [
    { x: 13,  O: 152, H: 153, L: 147, C: 148 },
    { x: 29,  O: 148, H: 150, L: 143, C: 144 },
    { x: 45,  O: 144, H: 148, L: 143, C: 147 },
    { x: 61,  O: 147, H: 148, L: 142, C: 143 }, // LL1
    { x: 77,  O: 143, H: 148, L: 142, C: 146 },
    { x: 93,  O: 146, H: 147, L: 143, C: 144 },
    { x: 109, O: 144, H: 145, L: 138, C: 140 }, // LL2 (lower low)
    { x: 125, O: 140, H: 144, L: 139, C: 143 },
    { x: 141, O: 143, H: 149, L: 142, C: 148 },
    { x: 157, O: 148, H: 153, L: 147, C: 152 },
    { x: 173, O: 152, H: 157, L: 151, C: 156 },
  ];

  // RSI 26 at LL1, RSI 40 at LL2 → bullish divergence (higher low while price lower low)
  const rsiVals = [48, 38, 44, 26, 38, 34, 40, 50, 58, 65, 72];
  const rsiPath = candles
    .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x},${ry(rsiVals[i]).toFixed(1)}`)
    .join(' ');

  const d1x = 61,  d1py = py(142), d1ry = ry(26); // LL1 / HL1
  const d2x = 109, d2py = py(138), d2ry = ry(40); // LL2 / HL2

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {/* ── PRICE PANEL ── */}
      {[30, 50, 70, 90].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Price: lower-low diagonal */}
      <line x1={d1x} y1={d1py} x2={d2x} y2={d2py}
        stroke="var(--color-down)" strokeWidth="1.1" strokeDasharray="4 2" opacity="0.65" />
      <circle cx={d1x} cy={d1py} r="2.5" fill="none" stroke="var(--color-down)" strokeWidth="1" opacity="0.85" />
      <circle cx={d2x} cy={d2py} r="2.5" fill="none" stroke="var(--color-down)" strokeWidth="1" opacity="0.85" />

      {/* Candles */}
      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      <text x={d1x} y={d1py + 9} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--color-down)" opacity="0.85">LL1</text>
      <text x={d2x} y={d2py + 9} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--color-down)" opacity="0.85">LL2</text>
      <text x="9" y="11" fontFamily="var(--font-body)" fontSize="5" fill="var(--color-down)" opacity="0.6">price ↓ LL</text>

      {/* ── SEPARATOR ── */}
      <line x1="6" y1="97" x2="182" y2="97" stroke="#1e2d3d" strokeWidth="0.8" />
      <text x="8" y="101" fontFamily="var(--font-body)" fontSize="4.5" fill="var(--text-muted)">RSI(14)</text>

      {/* ── RSI PANEL ── */}

      {/* Oversold zone */}
      <rect x="6" y={ry(30)} width="176" height={ry(0) - ry(30)} fill="var(--green)08" />

      <line x1="6" y1={ry(70)} x2="182" y2={ry(70)} stroke="var(--color-down)" strokeWidth="0.8" strokeDasharray="3 2" opacity="0.35" />
      <text x="176" y={ry(70) - 1} textAnchor="end" fontFamily="var(--font-body)" fontSize="5" fill="var(--color-down)" opacity="0.9">70</text>

      <line x1="6" y1={ry(50)} x2="182" y2={ry(50)} stroke="#2a3d52" strokeWidth="0.6" opacity="0.35" />

      <line x1="6" y1={ry(30)} x2="182" y2={ry(30)} stroke="var(--green)" strokeWidth="0.8" strokeDasharray="3 2" opacity="0.45" />
      <text x="176" y={ry(30) + 5} textAnchor="end" fontFamily="var(--font-body)" fontSize="5" fill="var(--green)" opacity="0.9">30</text>

      {/* RSI line */}
      <path d={rsiPath} fill="none" stroke="var(--color-neutral)" strokeWidth="1.5" opacity="0.9" />

      {/* RSI: higher-low diagonal (the divergence) */}
      <line x1={d1x} y1={d1ry} x2={d2x} y2={d2ry}
        stroke="var(--green)" strokeWidth="1.2" strokeDasharray="4 2" opacity="0.7" />
      <circle cx={d1x} cy={d1ry} r="2.5" fill="none" stroke="var(--green)" strokeWidth="1" opacity="0.85" />
      <circle cx={d2x} cy={d2ry} r="2.5" fill="none" stroke="var(--green)" strokeWidth="1" opacity="0.85" />

      <text x={d1x} y={d1ry - 4} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--green)" opacity="0.85">HL1</text>
      <text x={d2x} y={d2ry - 4} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5.5" fontWeight="bold" fill="var(--green)" opacity="0.85">HL2</text>
      <text x="95" y={ry(100) + 8} textAnchor="middle" fontFamily="var(--font-body)" fontSize="5" fill="var(--green)" opacity="0.75">RSI ↑ HL</text>

      {/* Watermark */}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">BULLISH DIVERGENCE</text>
    </svg>
  );
}

// ─── Liquidity Chart ─────────────────────────────────────────────────────────

function LiquidityChart() {
  const py = p => 10 + (148 - p) * 138 / 48;

  const liqLevel = 136;
  const liqY = py(liqLevel);

  const candles = [
    { x: 10,  O: 107, H: 112, L: 105, C: 110 },
    { x: 25,  O: 110, H: 116, L: 108, C: 114 },
    { x: 40,  O: 114, H: 120, L: 112, C: 118 },
    { x: 55,  O: 118, H: 127, L: 116, C: 125 },
    { x: 70,  O: 125, H: 136, L: 123, C: 134 }, // swing high → pool
    { x: 85,  O: 134, H: 137, L: 126, C: 128 }, // pullback
    { x: 100, O: 128, H: 132, L: 125, C: 130 },
    { x: 115, O: 130, H: 134, L: 128, C: 132 },
    { x: 130, O: 132, H: 135, L: 130, C: 133 },
    { x: 145, O: 133, H: 143, L: 132, C: 136, bw: 10 }, // SWEEP
    { x: 160, O: 136, H: 137, L: 127, C: 128 }, // reversal
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {[35, 60, 85, 110, 135].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Liquidity pool line */}
      <line x1="6" y1={liqY} x2="182" y2={liqY}
        stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.5" />

      {/* Stop order tick marks clustered above the level */}
      {[88, 97, 106, 115, 124].map(x => (
        <line key={x} x1={x} y1={liqY - 7} x2={x} y2={liqY - 2}
          stroke="var(--color-neutral)" strokeWidth="1" opacity="0.4" />
      ))}

      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      <text x="8" y={liqY - 3}
        fontFamily="var(--font-body)" fontSize="5.5"
        fill="var(--color-neutral)" opacity="0.7">LIQUIDITY POOL</text>

      <text x="106" y={liqY - 10}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="4.5" fill="var(--color-neutral)" opacity="0.5">stops ↑</text>

      <text x="145" y={py(143) - 3}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="6" fontWeight="bold" fill="var(--color-neutral)" opacity="0.85">SWEEP ↑</text>

      <text x="6" y="154"
        fontFamily="var(--font-body)" fontSize="5"
        fill="#4a6888" letterSpacing="0.1em">LIQUIDITY HUNT</text>
    </svg>
  );
}

// ─── Consolidation Chart ─────────────────────────────────────────────────────

function ConsolidationChart() {
  const py = p => 10 + (148 - p) * 138 / 48;

  const rangeTop = 128;
  const rangeBot = 117;
  const topY = py(rangeTop);
  const botY = py(rangeBot);

  const candles = [
    // Flagpole
    { x: 12,  O: 107, H: 113, L: 105, C: 111 },
    { x: 25,  O: 111, H: 118, L: 109, C: 116 },
    { x: 38,  O: 116, H: 124, L: 114, C: 122 },
    { x: 51,  O: 122, H: 130, L: 120, C: 128 },
    // Consolidation
    { x: 64,  O: 128, H: 130, L: 120, C: 122 },
    { x: 77,  O: 122, H: 127, L: 118, C: 125 },
    { x: 90,  O: 125, H: 128, L: 119, C: 121 },
    { x: 103, O: 121, H: 126, L: 117, C: 124 },
    { x: 116, O: 124, H: 128, L: 120, C: 122 },
    { x: 129, O: 122, H: 127, L: 118, C: 125 },
    // Breakout
    { x: 142, O: 125, H: 138, L: 124, C: 136, bw: 10 },
    { x: 157, O: 136, H: 142, L: 134, C: 140 },
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {[35, 60, 85, 110, 135].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Consolidation zone */}
      <rect x="57" y={topY} width="78" height={botY - topY} fill="var(--color-neutral)0d" />
      <line x1="57" y1={topY} x2="135" y2={topY}
        stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.45" />
      <line x1="57" y1={botY} x2="135" y2={botY}
        stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4 2.5" opacity="0.45" />

      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      <text x="96" y={(topY + botY) / 2 + 3}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5.5" fill="var(--color-neutral)" opacity="0.5">CONSOLIDATION</text>

      <text x="142" y={py(138) - 3}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="6" fontWeight="bold" fill="var(--green)" opacity="0.9">BREAKOUT ↑</text>

      <text x="6" y="154"
        fontFamily="var(--font-body)" fontSize="5"
        fill="#4a6888" letterSpacing="0.1em">CONSOLIDATION BREAKOUT</text>
    </svg>
  );
}

// ─── Breakout Chart ─────────────────────────────────────────────────────────

function BreakoutChart() {
  const py = p => 10 + (145 - p) * 138 / 45;

  const resLevel = 132;
  const resY = py(resLevel);
  const brkX = 96;

  const candles = [
    { x: 12,  O: 114, H: 119, L: 112, C: 117 },
    { x: 26,  O: 117, H: 123, L: 115, C: 120 },
    { x: 40,  O: 120, H: 131, L: 118, C: 124 },
    { x: 54,  O: 124, H: 132, L: 120, C: 121 },
    { x: 68,  O: 121, H: 129, L: 118, C: 127 },
    { x: 82,  O: 127, H: 132, L: 124, C: 128 },
    { x: 96,  O: 128, H: 142, L: 127, C: 139, bw: 10 },
    { x: 110, O: 139, H: 143, L: 131, C: 133 },
    { x: 124, O: 133, H: 138, L: 130, C: 136 },
    { x: 138, O: 136, H: 143, L: 134, C: 141 },
    { x: 152, O: 141, H: 146, L: 139, C: 144 },
  ];

  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />

      {[35, 60, 85, 110, 135].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}

      {/* Resistance line → becomes support after breakout */}
      <line x1="6" y1={resY} x2={brkX - 6} y2={resY}
        stroke="var(--color-down)" strokeWidth="1" strokeDasharray="4 2.5" opacity="0.7" />
      <line x1={brkX + 6} y1={resY} x2="182" y2={resY}
        stroke="var(--green)" strokeWidth="1" strokeDasharray="4 2.5" opacity="0.45" />

      {candles.map(({ x, O, H, L, C, bw = 8 }, i) => {
        const bull  = C >= O;
        const col   = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}

      <text x="8" y={resY - 3}
        fontFamily="var(--font-body)" fontSize="5.5"
        fill="var(--color-down)" opacity="0.7">RESISTANCE</text>

      <text x={brkX} y={py(142) - 3}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="6" fontWeight="bold" fill="var(--green)" opacity="0.9">BREAKOUT ↑</text>

      <text x="117" y={resY + 13}
        textAnchor="middle" fontFamily="var(--font-body)"
        fontSize="5" fill="var(--color-neutral)" opacity="0.6">retest</text>

      <text x="6" y="154"
        fontFamily="var(--font-body)" fontSize="5"
        fill="#4a6888" letterSpacing="0.1em">BULLISH BREAKOUT</text>
    </svg>
  );
}

// ── Breaker Block ──────────────────────────────────────────────────────────────
function BreakerBlockChart() {
  const py = p => 14 + (155 - p) * 136 / 55;
  const obLo = 128, obHi = 138;
  const candles = [
    {x:14,  O:106, H:110, L:104, C:108},
    {x:22,  O:108, H:116, L:106, C:114},
    {x:30,  O:114, H:122, L:112, C:120},
    {x:38,  O:120, H:130, L:118, C:128},
    {x:46,  O:128, H:138, L:126, C:135, bw:8},
    {x:54,  O:135, H:145, L:133, C:142},
    {x:66,  O:142, H:144, L:124, C:126},
    {x:74,  O:126, H:128, L:116, C:118},
    {x:82,  O:118, H:120, L:108, C:110},
    {x:98,  O:110, H:116, L:108, C:112},
    {x:106, O:112, H:134, L:110, C:132},
    {x:114, O:132, H:136, L:122, C:124},
    {x:122, O:124, H:126, L:114, C:116},
    {x:130, O:116, H:118, L:106, C:108},
  ];
  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}
      <rect x="6" y={py(obHi)} width="176" height={py(obLo) - py(obHi)} fill="rgba(224,85,133,0.08)" />
      <line x1="6" y1={py(obHi)} x2="182" y2={py(obHi)} stroke="var(--color-down)" strokeWidth="0.8" strokeDasharray="4,2" opacity="0.7" />
      <line x1="6" y1={py(obLo)} x2="182" y2={py(obLo)} stroke="var(--color-down)" strokeWidth="0.8" strokeDasharray="4,2" opacity="0.7" />
      <text x="8" y={py(obHi) - 2} fontFamily="var(--font-body)" fontSize="5" fill="var(--color-down)" opacity="0.85" letterSpacing="0.05em">BREAKER</text>
      {candles.map(({x, O, H, L, C, bw = 7}, i) => {
        const bull = C >= O;
        const col  = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">BREAKER BLOCK</text>
    </svg>
  );
}

// ── Mitigation Block ───────────────────────────────────────────────────────────
function MitigationBlockChart() {
  const py = p => 14 + (162 - p) * 136 / 47;
  const mbLo = 120, mbHi = 132;
  const candles = [
    {x:14,  O:138, H:142, L:135, C:140},
    {x:22,  O:140, H:143, L:130, C:132},
    {x:30,  O:132, H:134, L:120, C:122},
    {x:42,  O:122, H:154, L:120, C:152, bw:9},
    {x:52,  O:152, H:158, L:150, C:155},
    {x:66,  O:155, H:157, L:138, C:140},
    {x:74,  O:140, H:142, L:122, C:124},
    {x:86,  O:124, H:132, L:118, C:130},
    {x:94,  O:130, H:138, L:128, C:136},
    {x:106, O:136, H:146, L:134, C:144},
    {x:114, O:144, H:154, L:142, C:152},
    {x:122, O:152, H:158, L:150, C:155},
  ];
  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}
      <rect x="6" y={py(mbHi)} width="176" height={py(mbLo) - py(mbHi)} fill="rgba(196,154,42,0.08)" />
      <line x1="6" y1={py(mbHi)} x2="182" y2={py(mbHi)} stroke="var(--color-neutral)" strokeWidth="0.8" strokeDasharray="4,2" opacity="0.7" />
      <line x1="6" y1={py(mbLo)} x2="182" y2={py(mbLo)} stroke="var(--color-neutral)" strokeWidth="0.8" strokeDasharray="4,2" opacity="0.7" />
      <text x="8" y={py(mbHi) - 2} fontFamily="var(--font-body)" fontSize="5" fill="var(--color-neutral)" opacity="0.85" letterSpacing="0.05em">MB</text>
      {candles.map(({x, O, H, L, C, bw = 7}, i) => {
        const bull = C >= O;
        const col  = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">MITIGATION BLOCK</text>
    </svg>
  );
}

// ── Inducement ─────────────────────────────────────────────────────────────────
function InducementChart() {
  const py = p => 14 + (155 - p) * 136 / 55;
  const idmHigh = 148;
  const candles = [
    {x:14,  O:148, H:152, L:145, C:147},
    {x:22,  O:147, H:150, L:140, C:142},
    {x:30,  O:142, H:145, L:134, C:136},
    {x:38,  O:136, H:140, L:130, C:132},
    {x:50,  O:132, H:134, L:128, C:132},
    {x:58,  O:132, H:148, L:130, C:146},
    {x:66,  O:146, H:149, L:138, C:140},
    {x:78,  O:140, H:142, L:124, C:126},
    {x:86,  O:126, H:128, L:116, C:118},
    {x:94,  O:118, H:120, L:110, C:112},
    {x:102, O:112, H:114, L:103, C:105},
    {x:110, O:105, H:107, L:100, C:102},
  ];
  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}
      <line x1="6" y1={py(idmHigh)} x2="182" y2={py(idmHigh)} stroke="var(--color-neutral)" strokeWidth="0.8" strokeDasharray="4,2" opacity="0.6" />
      <text x="130" y={py(idmHigh) - 2} fontFamily="var(--font-body)" fontSize="5" fill="var(--color-neutral)" opacity="0.85" letterSpacing="0.05em">IDM</text>
      {candles.map(({x, O, H, L, C, bw = 7}, i) => {
        const bull = C >= O;
        const col  = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">INDUCEMENT</text>
    </svg>
  );
}

// ── Equal Highs / Lows ─────────────────────────────────────────────────────────
function EqualHighsLowsChart() {
  const py = p => 14 + (158 - p) * 136 / 58;
  const eqHigh = 150;
  const candles = [
    {x:14,  O:118, H:122, L:116, C:120},
    {x:22,  O:120, H:130, L:118, C:128},
    {x:30,  O:128, H:140, L:126, C:138},
    {x:38,  O:138, H:150, L:136, C:143},
    {x:50,  O:143, H:145, L:132, C:134},
    {x:58,  O:134, H:136, L:124, C:126},
    {x:70,  O:126, H:132, L:124, C:130},
    {x:78,  O:130, H:142, L:128, C:140},
    {x:86,  O:140, H:150, L:138, C:143},
    {x:98,  O:143, H:145, L:132, C:134},
    {x:106, O:134, H:136, L:124, C:126},
    {x:118, O:126, H:134, L:124, C:132},
    {x:126, O:132, H:150, L:130, C:143},
    {x:134, O:143, H:157, L:141, C:150},
    {x:146, O:150, H:152, L:132, C:134},
    {x:154, O:134, H:136, L:122, C:124},
    {x:162, O:124, H:126, L:110, C:112},
  ];
  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}
      <line x1="6" y1={py(eqHigh)} x2="182" y2={py(eqHigh)} stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4,2" opacity="0.75" />
      <text x="8" y={py(eqHigh) - 2} fontFamily="var(--font-body)" fontSize="5" fill="var(--color-neutral)" opacity="0.9" letterSpacing="0.05em">EQH</text>
      {candles.map(({x, O, H, L, C, bw = 7}, i) => {
        const bull = C >= O;
        const col  = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">EQUAL HIGHS / LOWS</text>
    </svg>
  );
}

// ── Power of 3 (AMD) ───────────────────────────────────────────────────────────
function PowerOf3Chart() {
  const py = p => 14 + (150 - p) * 136 / 50;
  const candles = [
    {x:14,  O:118, H:121, L:115, C:118},
    {x:22,  O:118, H:122, L:114, C:120},
    {x:30,  O:120, H:122, L:116, C:118},
    {x:38,  O:118, H:121, L:114, C:117},
    {x:46,  O:117, H:122, L:115, C:120},
    {x:62,  O:120, H:126, L:118, C:124},
    {x:70,  O:124, H:134, L:122, C:132},
    {x:78,  O:132, H:142, L:130, C:134},
    {x:86,  O:134, H:136, L:122, C:124},
    {x:94,  O:124, H:126, L:114, C:116},
    {x:114, O:116, H:118, L:108, C:110},
    {x:122, O:110, H:112, L:103, C:105},
    {x:130, O:105, H:107, L:102, C:104},
    {x:138, O:104, H:106, L:101, C:103},
    {x:146, O:103, H:105, L:101, C:102},
  ];
  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />
      {/* Phase zone backgrounds */}
      <rect x="6"   y="20" width="52"  height="128" fill="rgba(0,192,135,0.06)"   />
      <rect x="58"  y="20" width="52"  height="128" fill="rgba(196,154,42,0.06)"  />
      <rect x="110" y="20" width="72"  height="128" fill="rgba(224,85,133,0.06)"  />
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}
      {/* Phase dividers */}
      <line x1="58"  y1="20" x2="58"  y2="148" stroke="rgba(255,255,255,0.08)" strokeWidth="0.6" />
      <line x1="110" y1="20" x2="110" y2="148" stroke="rgba(255,255,255,0.08)" strokeWidth="0.6" />
      {/* Phase labels */}
      <text x="10"  y="30" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--green)"         opacity="0.75" letterSpacing="0.05em">A</text>
      <text x="62"  y="30" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-neutral)" opacity="0.75" letterSpacing="0.05em">M</text>
      <text x="114" y="30" fontFamily="var(--font-body)" fontSize="5.5" fill="var(--color-down)"    opacity="0.75" letterSpacing="0.05em">D</text>
      {candles.map(({x, O, H, L, C, bw = 7}, i) => {
        const bull = C >= O;
        const col  = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">POWER OF 3 (AMD)</text>
    </svg>
  );
}

// ── Judas Swing ────────────────────────────────────────────────────────────────
function JudasSwingChart() {
  const py = p => 14 + (155 - p) * 136 / 55;
  const candles = [
    {x:14,  O:126, H:130, L:122, C:128},
    {x:22,  O:128, H:132, L:124, C:126},
    {x:30,  O:126, H:130, L:122, C:128},
    {x:38,  O:128, H:131, L:124, C:126},
    {x:54,  O:126, H:134, L:124, C:132},
    {x:62,  O:132, H:142, L:130, C:140},
    {x:70,  O:140, H:150, L:138, C:143},
    {x:82,  O:143, H:145, L:132, C:134},
    {x:90,  O:134, H:136, L:122, C:124},
    {x:98,  O:124, H:126, L:114, C:116},
    {x:106, O:116, H:118, L:106, C:108},
    {x:114, O:108, H:110, L:102, C:104},
  ];
  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}
      {/* Session open marker */}
      <line x1="50" y1="18" x2="50" y2="148" stroke="var(--color-neutral)" strokeWidth="0.8" strokeDasharray="3,2" opacity="0.5" />
      <text x="43" y="16" fontFamily="var(--font-body)" fontSize="4.5" fill="var(--color-neutral)" opacity="0.7" letterSpacing="0.04em">OPEN</text>
      {/* Judas label at spike */}
      <text x="55" y={py(150) - 3} fontFamily="var(--font-body)" fontSize="5" fill="var(--green)" opacity="0.85" letterSpacing="0.04em">JUDAS ↑</text>
      {candles.map(({x, O, H, L, C, bw = 7}, i) => {
        const bull = C >= O;
        const col  = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">JUDAS SWING</text>
    </svg>
  );
}

// ── Dealing Range ──────────────────────────────────────────────────────────────
function DealingRangeChart() {
  const py = p => 14 + (160 - p) * 136 / 60;
  const rHigh = 155, rLow = 108, rMid = (rHigh + rLow) / 2;
  const candles = [
    {x:14,  O:148, H:154, L:145, C:149},
    {x:22,  O:149, H:152, L:136, C:138},
    {x:30,  O:138, H:140, L:122, C:124},
    {x:38,  O:124, H:126, L:110, C:112},
    {x:46,  O:112, H:118, L:108, C:116},
    {x:54,  O:116, H:128, L:114, C:126},
    {x:62,  O:126, H:140, L:124, C:138},
    {x:70,  O:138, H:150, L:136, C:146},
    {x:78,  O:146, H:154, L:138, C:140},
    {x:86,  O:140, H:142, L:126, C:128},
    {x:94,  O:128, H:130, L:116, C:118},
    {x:102, O:118, H:120, L:108, C:110},
    {x:110, O:110, H:116, L:107, C:114},
    {x:118, O:114, H:126, L:112, C:124},
  ];
  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />
      {/* Premium zone (top half) */}
      <rect x="6" y={py(rHigh)} width="176" height={py(rMid) - py(rHigh)} fill="rgba(224,85,133,0.06)" />
      {/* Discount zone (bottom half) */}
      <rect x="6" y={py(rMid)} width="176" height={py(rLow) - py(rMid)} fill="rgba(0,192,135,0.06)" />
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}
      <line x1="6" y1={py(rHigh)} x2="182" y2={py(rHigh)} stroke="var(--color-down)"    strokeWidth="0.9" strokeDasharray="4,2" opacity="0.6" />
      <line x1="6" y1={py(rMid)}  x2="182" y2={py(rMid)}  stroke="var(--color-neutral)" strokeWidth="0.8" strokeDasharray="3,2" opacity="0.5" />
      <line x1="6" y1={py(rLow)}  x2="182" y2={py(rLow)}  stroke="var(--green)"         strokeWidth="0.9" strokeDasharray="4,2" opacity="0.6" />
      <text x="8" y={py(rHigh) + 8}  fontFamily="var(--font-body)" fontSize="5" fill="var(--color-down)"    opacity="0.8" letterSpacing="0.04em">PREMIUM</text>
      <text x="8" y={py(rLow)  - 3}  fontFamily="var(--font-body)" fontSize="5" fill="var(--green)"         opacity="0.8" letterSpacing="0.04em">DISCOUNT</text>
      <text x="8" y={py(rMid)  - 2}  fontFamily="var(--font-body)" fontSize="4.5" fill="var(--color-neutral)" opacity="0.7">50%</text>
      {candles.map(({x, O, H, L, C, bw = 7}, i) => {
        const bull = C >= O;
        const col  = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">DEALING RANGE</text>
    </svg>
  );
}

// ── Turtle Soup ────────────────────────────────────────────────────────────────
function TurtleSoupChart() {
  const py = p => 14 + (160 - p) * 136 / 60;
  const prevHigh = 150;
  const candles = [
    {x:14,  O:118, H:122, L:116, C:120},
    {x:22,  O:120, H:130, L:118, C:128},
    {x:30,  O:128, H:138, L:126, C:136},
    {x:38,  O:136, H:144, L:134, C:142},
    {x:46,  O:142, H:150, L:140, C:143},
    {x:54,  O:143, H:146, L:136, C:138},
    {x:62,  O:138, H:150, L:136, C:143},
    {x:74,  O:143, H:157, L:141, C:150, bw:8},
    {x:86,  O:150, H:152, L:136, C:138},
    {x:94,  O:138, H:140, L:126, C:128},
    {x:102, O:128, H:130, L:116, C:118},
    {x:110, O:118, H:120, L:108, C:110},
    {x:118, O:110, H:112, L:103, C:105},
  ];
  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}
      <line x1="6" y1={py(prevHigh)} x2="182" y2={py(prevHigh)} stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4,2" opacity="0.75" />
      <text x="130" y={py(prevHigh) - 2} fontFamily="var(--font-body)" fontSize="5" fill="var(--color-neutral)" opacity="0.85" letterSpacing="0.04em">PREV HIGH</text>
      <text x="78"  y={py(157) - 3}       fontFamily="var(--font-body)" fontSize="5" fill="var(--green)"         opacity="0.85" letterSpacing="0.04em">FAKE ↑</text>
      {candles.map(({x, O, H, L, C, bw = 7}, i) => {
        const bull = C >= O;
        const col  = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">TURTLE SOUP</text>
    </svg>
  );
}

// ── Risk / Reward ──────────────────────────────────────────────────────────────
function RiskRewardChart() {
  const py = p => 14 + (170 - p) * 136 / 60;
  const entry = 130, sl = 118, tp = 166;
  const candles = [
    {x:14,  O:132, H:136, L:124, C:126},
    {x:22,  O:126, H:128, L:118, C:120},
    {x:30,  O:120, H:124, L:117, C:122},
    {x:38,  O:122, H:130, L:118, C:128},
    {x:50,  O:128, H:132, L:126, C:130},
    {x:62,  O:130, H:140, L:128, C:138},
    {x:70,  O:138, H:148, L:136, C:146},
    {x:78,  O:146, H:154, L:144, C:152},
    {x:86,  O:152, H:160, L:150, C:158},
    {x:94,  O:158, H:166, L:156, C:164},
  ];
  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />
      {/* Reward zone (green) */}
      <rect x="6" y={py(tp)}    width="176" height={py(entry) - py(tp)}   fill="rgba(0,192,135,0.07)"   />
      {/* Risk zone (red) */}
      <rect x="6" y={py(entry)} width="176" height={py(sl)    - py(entry)} fill="rgba(224,85,133,0.07)"  />
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}
      <line x1="6" y1={py(tp)}    x2="182" y2={py(tp)}    stroke="var(--green)"         strokeWidth="0.9" strokeDasharray="4,2" opacity="0.75" />
      <line x1="6" y1={py(entry)} x2="182" y2={py(entry)} stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4,2" opacity="0.75" />
      <line x1="6" y1={py(sl)}    x2="182" y2={py(sl)}    stroke="var(--color-down)"    strokeWidth="0.9" strokeDasharray="4,2" opacity="0.75" />
      <text x="8" y={py(tp)    + 8}  fontFamily="var(--font-body)" fontSize="5" fill="var(--green)"         opacity="0.85" letterSpacing="0.04em">TP</text>
      <text x="8" y={py(entry) - 2}  fontFamily="var(--font-body)" fontSize="5" fill="var(--color-neutral)" opacity="0.85" letterSpacing="0.04em">ENTRY</text>
      <text x="8" y={py(sl)    + 8}  fontFamily="var(--font-body)" fontSize="5" fill="var(--color-down)"    opacity="0.85" letterSpacing="0.04em">SL</text>
      <text x="148" y={py(tp) + 16} fontFamily="var(--font-body)" fontSize="9" fontWeight="bold" fill="var(--green)" opacity="0.9">1:3</text>
      {candles.map(({x, O, H, L, C, bw = 7}, i) => {
        const bull = C >= O;
        const col  = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">RISK / REWARD</text>
    </svg>
  );
}

// ── Position Sizing ────────────────────────────────────────────────────────────
function PositionSizingChart() {
  const py = p => 14 + (162 - p) * 136 / 50;
  const entry = 140, sl = 128;
  const candles = [
    {x:14,  O:132, H:136, L:128, C:130},
    {x:22,  O:130, H:134, L:126, C:132},
    {x:30,  O:132, H:140, L:130, C:138},
    {x:38,  O:138, H:142, L:136, C:140},
    {x:50,  O:140, H:148, L:138, C:146},
    {x:58,  O:146, H:154, L:144, C:152},
    {x:66,  O:152, H:158, L:150, C:156},
    {x:74,  O:156, H:160, L:154, C:158},
  ];
  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />
      {/* Risk zone */}
      <rect x="6" y={py(entry)} width="176" height={py(sl) - py(entry)} fill="rgba(224,85,133,0.07)" />
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}
      <line x1="6" y1={py(entry)} x2="182" y2={py(entry)} stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4,2" opacity="0.75" />
      <line x1="6" y1={py(sl)}    x2="182" y2={py(sl)}    stroke="var(--color-down)"    strokeWidth="0.9" strokeDasharray="4,2" opacity="0.75" />
      <text x="8" y={py(entry) - 2} fontFamily="var(--font-body)" fontSize="5" fill="var(--color-neutral)" opacity="0.85" letterSpacing="0.04em">ENTRY</text>
      <text x="8" y={py(sl) + 8}    fontFamily="var(--font-body)" fontSize="5" fill="var(--color-down)"    opacity="0.85" letterSpacing="0.04em">SL</text>
      {/* Annotation */}
      <text x="100" y="38"  fontFamily="var(--font-body)" fontSize="5"   fill="var(--color-neutral)" opacity="0.8"  letterSpacing="0.04em">1% RISK</text>
      <text x="100" y="48"  fontFamily="var(--font-body)" fontSize="4.5" fill="var(--color-down)"    opacity="0.7"  letterSpacing="0.03em">SL: 12 pts</text>
      <text x="100" y="60"  fontFamily="var(--font-body)" fontSize="5"   fill="var(--green)"         opacity="0.85" letterSpacing="0.04em">= 2 LOTS</text>
      {candles.map(({x, O, H, L, C, bw = 7}, i) => {
        const bull = C >= O;
        const col  = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">POSITION SIZING</text>
    </svg>
  );
}

// ── Leverage & Margin Call ─────────────────────────────────────────────────────
function LeverageMarginChart() {
  const py = p => 14 + (165 - p) * 136 / 55;
  const entry = 140, mcLevel = 126;
  const candles = [
    {x:14,  O:138, H:142, L:136, C:140},
    {x:22,  O:140, H:144, L:138, C:142},
    {x:30,  O:142, H:146, L:140, C:144},
    {x:46,  O:144, H:146, L:120, C:122, bw:8},
    {x:54,  O:122, H:124, L:114, C:116},
    {x:62,  O:116, H:118, L:110, C:112},
  ];
  return (
    <svg viewBox="0 0 188 158" width="100%" style={{ display: 'block', borderRadius: '8px' }}>
      <rect width="188" height="158" fill="transparent" rx="8" />
      {/* Margin call zone */}
      <rect x="6" y={py(mcLevel)} width="176" height={py(mcLevel - 16) - py(mcLevel)} fill="rgba(224,85,133,0.08)" />
      {[40, 65, 90, 115, 140].map(y => (
        <line key={y} x1="6" y1={y} x2="182" y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
      ))}
      <line x1="6" y1={py(entry)}   x2="182" y2={py(entry)}   stroke="var(--color-neutral)" strokeWidth="0.9" strokeDasharray="4,2" opacity="0.75" />
      <line x1="6" y1={py(mcLevel)} x2="182" y2={py(mcLevel)} stroke="var(--color-down)"    strokeWidth="1"   strokeDasharray="4,2" opacity="0.8"  />
      <text x="8" y={py(entry) - 2}    fontFamily="var(--font-body)" fontSize="5"   fill="var(--color-neutral)" opacity="0.85" letterSpacing="0.04em">ENTRY</text>
      <text x="8" y={py(mcLevel) + 8}  fontFamily="var(--font-body)" fontSize="5"   fill="var(--color-down)"    opacity="0.9"  letterSpacing="0.04em">MARGIN CALL</text>
      <text x="130" y="28"             fontFamily="var(--font-body)" fontSize="8"   fontWeight="bold" fill="var(--color-neutral)" opacity="0.8">100x</text>
      <text x="130" y="37"             fontFamily="var(--font-body)" fontSize="4.5" fill="var(--color-neutral)" opacity="0.6" letterSpacing="0.03em">leverage</text>
      {candles.map(({x, O, H, L, C, bw = 7}, i) => {
        const bull = C >= O;
        const col  = bull ? 'var(--green)' : 'var(--color-down)';
        const bodyY = py(Math.max(O, C));
        const bodyH = Math.max(py(Math.min(O, C)) - bodyY, 1.5);
        return (
          <g key={i}>
            <line x1={x} y1={py(H)} x2={x} y2={py(L)} stroke={col} strokeWidth="1" opacity="0.75" />
            <rect x={x - bw / 2} y={bodyY} width={bw} height={bodyH} fill={col} rx="0.5" opacity="0.95" />
          </g>
        );
      })}
      <text x="6" y="154" fontFamily="var(--font-body)" fontSize="5" fill="#4a6888" letterSpacing="0.1em">LEVERAGE &amp; MARGIN CALL</text>
    </svg>
  );
}

export const CHARTS = {
  fvg:                FVGChart,
  displacement:       DisplacementChart,
  mss:                MSSChart,
  order_block:        OrderBlockChart,
  daily_bias:         DailyBiasChart,
  premium_discount:   PremiumDiscountChart,
  buyside_liquidity:   BuysideLiquidityChart,
  sellside_liquidity:  SellsideLiquidityChart,
  bos:                 BOSChart,
  liquidity_sweep:     LiquiditySweepChart,
  choch:               CHoCHChart,
  ote:                 OTEChart,
  smart_money:         SmartMoneyChart,
  support:             SupportChart,
  resistance:          ResistanceChart,
  kill_zones:          KillZonesChart,
  trend:               TrendChart,
  doji:                DojiChart,
  rsi:                 RSIChart,
  volume:              VolumeChart,
  macd:                MACDChart,
  spread:              SpreadChart,
  volatility:          VolatilityChart,
  drawdown:            DrawdownChart,
  rally:               RallyChart,
  correction:          CorrectionChart,
  bull_market:         BullMarketChart,
  bear_market:         BearMarketChart,
  fibonacci:           FibonacciChart,
  moving_average:      MovingAverageChart,
  divergence:          DivergenceChart,
  breakout:            BreakoutChart,
  liquidity:           LiquidityChart,
  consolidation:       ConsolidationChart,
  breaker_block:       BreakerBlockChart,
  mitigation_block:    MitigationBlockChart,
  inducement:          InducementChart,
  equal_highs_lows:    EqualHighsLowsChart,
  power_of_3:          PowerOf3Chart,
  judas_swing:         JudasSwingChart,
  dealing_range:       DealingRangeChart,
  turtle_soup:         TurtleSoupChart,
  risk_reward:         RiskRewardChart,
  position_sizing:     PositionSizingChart,
  leverage_margin:     LeverageMarginChart,
};
