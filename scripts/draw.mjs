// Colors, text and shapes shared by every chart. The charts themselves are in cards.mjs.
import { readFile } from 'node:fs/promises';

const fonts = JSON.parse(await readFile(new URL('glyphs.json', import.meta.url), 'utf8'));

export const themes = {
  dark: {
    bg: '#140a07', edge: '#2a150f', ink: '#f5e8da', soft: '#d9bfa6', accent: '#f08a4b',
    langs: ['#f08a4b', '#d9a35c', '#c4462f', '#f5e8da', '#ad8a72', '#6f4b3b'],
    ground: '#321b13', front: '#40211a', side: '#2d1610', roof: '#6f4b3b', window: '#ffb16e',
  },
  light: {
    bg: '#fbf4ea', edge: '#e6d3bf', ink: '#24110a', soft: '#6b4331', accent: '#b8481f',
    langs: ['#b8481f', '#d9963f', '#7d2114', '#24110a', '#a07a60', '#d3b79d'],
    ground: '#ecdcc8', front: '#dcc3a8', side: '#c4a588', roof: '#eddcc8', window: '#b8481f',
  },
};

export const W = 846; // the widest a README gets on a profile page
export const PAD = 44;

export const n = (v) => Number(v.toFixed(1));
export const plural = (count, word) => `${word}${count === 1 ? '' : 's'}`;
export const date = (iso, opts) => new Date(iso).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });

export function width(str, size, font = 'label') {
  const { em, glyphs } = fonts[font];
  return [...str].reduce((w, ch) => w + glyphs[ch][0], 0) * (size / em);
}

/** Text as outlines, because an SVG shown in a README can't load a web font. */
export function text(str, x, y, size, fill, { font = 'label', anchor = 'start' } = {}) {
  const { em, glyphs } = fonts[font];
  const s = size / em;
  const left = x - width(str, size, font) * { start: 0, middle: 0.5, end: 1 }[anchor];
  let at = 0;
  const paths = [...str].map((ch) => {
    const [advance, d] = glyphs[ch];
    const path = d && `<path transform="translate(${at})" d="${d}"/>`;
    at += advance;
    return path;
  });
  return `<g fill="${fill}" transform="translate(${n(left)} ${n(y)}) scale(${s.toFixed(4)} ${(-s).toFixed(4)})">${paths.join('')}</g>`;
}

/**
 * The cards a chart sits on, side by side if there are several. Each is { x, width, body }.
 * Without its animations, each chart shows its finished state.
 */
export function panel(height, title, theme, css, cards) {
  const card = ({ x, width: w, body }, i) => `<clipPath id="card${i}"><rect x="${x}" width="${w}" height="${height}" rx="10"/></clipPath>
<g clip-path="url(#card${i})">
<rect x="${x}" width="${w}" height="${height}" fill="${theme.bg}"/>
${body.flat().join('\n')}
</g>
<rect x="${x + 0.5}" y=".5" width="${w - 1}" height="${height - 1}" rx="9.5" fill="none" stroke="${theme.edge}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" width="${W}" height="${height}" role="img" aria-label="${title}">
<title>${title}</title>
<style>
${css.trim()}
@media (prefers-reduced-motion: reduce) { * { animation: none !important } }
</style>
${cards.map(card).join('\n')}
</svg>
`;
}

/** A smooth curve through the points that never rises above or dips below them (monotone cubic). */
export function curve(pts) {
  const slope = pts.slice(1).map((p, i) => (p.y - pts[i].y) / (p.x - pts[i].x));
  const tangent = pts.map((_, i) => {
    const a = slope[i - 1] ?? 0;
    const b = slope[i] ?? 0;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return pts.slice(1).reduce((d, p, i) => {
    const q = pts[i];
    const h = (p.x - q.x) / 3;
    return `${d}C${n(q.x + h)} ${n(q.y + tangent[i] * h)} ${n(p.x - h)} ${n(p.y - tangent[i + 1] * h)} ${n(p.x)} ${n(p.y)}`;
  }, `M${n(pts[0].x)} ${n(pts[0].y)}`);
}

/** A closed shape through a list of [x, y] corners. */
export const shape = (pts) => `M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`;
