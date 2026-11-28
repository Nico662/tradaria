#!/usr/bin/env node
/**
 * Generates public/og-image-v2.png (1200x630) for Open Graph / Twitter cards.
 * Requires: sharp (already in devDependencies), @fontsource/nunito (devDep).
 * Run: node scripts/generateOgImage.js
 */
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

// ── Fonts ─────────────────────────────────────────────────────────────────────
const fontPath = join(root, 'node_modules/@fontsource/nunito/files/nunito-latin-700-normal.woff');
const fontB64 = readFileSync(fontPath).toString('base64');
const fontDataUri = `data:font/woff;base64,${fontB64}`;

// ── Brand colours ──────────────────────────────────────────────────────────────
const BG      = '#0d0d0d';
const WHITE   = '#ffffff';
const PINK    = '#e05585';
const GREEN   = '#00e5a0';
const PINK_L  = '#ff7eb3';   // top of candle gradient
const MUTED   = '#7a7a8c';

// ── Canvas size ────────────────────────────────────────────────────────────────
const W = 1200;
const H = 630;

// ── Candle SVG (matches TradikoCandleLogo, viewBox 0 0 100 200) ───────────────
// Scaled to 72×144 px, centred in its own group
const CANDLE_W = 72;
const CANDLE_H = 144;
const CANDLE_X = (W - CANDLE_W) / 2;   // horizontally centred
const CANDLE_Y = 170;                   // top of candle bounding box

const candleSvg = `
  <defs>
    <linearGradient id="cg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%"   stop-color="${PINK_L}" />
      <stop offset="100%" stop-color="${GREEN}" />
    </linearGradient>
  </defs>
  <!-- wick top -->
  <line
    x1="${CANDLE_X + CANDLE_W / 2}" y1="${CANDLE_Y}"
    x2="${CANDLE_X + CANDLE_W / 2}" y2="${CANDLE_Y + CANDLE_H * 0.2}"
    stroke="${PINK_L}" stroke-width="6" stroke-linecap="round"
  />
  <!-- body -->
  <rect
    x="${CANDLE_X}" y="${CANDLE_Y + CANDLE_H * 0.2}"
    width="${CANDLE_W}" height="${CANDLE_H * 0.6}"
    rx="5" fill="url(#cg)"
  />
  <!-- wick bottom -->
  <line
    x1="${CANDLE_X + CANDLE_W / 2}" y1="${CANDLE_Y + CANDLE_H * 0.8}"
    x2="${CANDLE_X + CANDLE_W / 2}" y2="${CANDLE_Y + CANDLE_H}"
    stroke="${GREEN}" stroke-width="6" stroke-linecap="round"
  />
`;

// ── Text positions ──────────────────────────────────────────────────────────────
// "Tradiko" baseline at y=405  (font-size 100)
// subtitle baseline at y=460  (font-size 28)
const TITLE_Y    = 405;
const TITLE_SIZE = 100;
const SUB_Y      = 460;
const SUB_SIZE   = 28;

// Split "Tradiko" into "Tradi" (white) + "ko" (pink) using two <tspan>.
// text-anchor="middle" on a <text> at x=600 means the whole word centres.
// We approximate: "Tradi" is ~5/7 of the full width; use two separate <text>
// elements anchored left/right of centre.
// Simpler: a single <text> with two <tspan> and dominant-baseline set.
// librsvg handles tspan fill changes within text-anchor:middle correctly.

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <style>
      @font-face {
        font-family: 'Nunito';
        font-style: normal;
        font-weight: 700;
        src: url('${fontDataUri}') format('woff');
      }
    </style>
  </defs>

  <!-- Background -->
  <rect width="${W}" height="${H}" fill="${BG}" />

  <!-- Subtle radial glow behind candle -->
  <radialGradient id="glow" cx="50%" cy="50%" r="40%">
    <stop offset="0%"   stop-color="${PINK}" stop-opacity="0.08"/>
    <stop offset="100%" stop-color="${BG}"   stop-opacity="0"/>
  </radialGradient>
  <ellipse cx="${W / 2}" cy="${H / 2}" rx="320" ry="220" fill="url(#glow)" />

  <!-- Candle logo -->
  ${candleSvg}

  <!-- "Tradiko" title -->
  <text
    x="${W / 2}" y="${TITLE_Y}"
    font-family="Nunito, sans-serif"
    font-size="${TITLE_SIZE}"
    font-weight="700"
    text-anchor="middle"
    dominant-baseline="auto"
  ><tspan fill="${WHITE}">Tradi</tspan><tspan fill="${PINK}">ko</tspan></text>

  <!-- Subtitle -->
  <text
    x="${W / 2}" y="${SUB_Y}"
    font-family="Nunito, sans-serif"
    font-size="${SUB_SIZE}"
    font-weight="700"
    text-anchor="middle"
    dominant-baseline="auto"
    fill="${MUTED}"
    letter-spacing="3"
  >Test your market instinct</text>
</svg>`;

// ── Render ─────────────────────────────────────────────────────────────────────
const outPath = join(root, 'public', 'og-image-v2.png');
const { data, info } = await sharp(Buffer.from(svg))
  .png()
  .toBuffer({ resolveWithObject: true });

writeFileSync(outPath, data);
console.log(`✓  Written ${outPath}  (${info.width}×${info.height} px, ${(data.length / 1024).toFixed(0)} KB)`);
