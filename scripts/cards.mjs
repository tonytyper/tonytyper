// One function per chart. Each takes data from stats.mjs and a theme, and returns an SVG.
import { PAD, W, curve, date, n, panel, plural, shape, text, width } from './draw.mjs';

/** The year as an elevation profile: one point per week, as tall as that week's contributions. */
export function contributionsCard({ total, weeks, current, longest, active }, theme) {
  const counters = [
    [total, `${plural(total, 'contribution')} this past year`],
    // After a missed day, show the number of active days in place of a zero.
    current ? [current, `${plural(current, 'day')}, current streak`] : [active, `active ${plural(active, 'day')}`],
    [longest, `${plural(longest, 'day')}, longest streak`],
  ];

  const base = 280;
  const tall = 122;
  const totals = weeks.map((w) => w.reduce((sum, d) => sum + d.count, 0));
  const busiest = Math.max(...totals);
  const max = busiest || 1;
  const x = (i) => PAD + (i * (W - 2 * PAD)) / (weeks.length - 1);
  const ridge = (scale) => curve(totals.map((t, i) => ({ x: x(i), y: base - (t / max) * tall * scale })));

  const top = totals.indexOf(busiest);
  const peak = `${busiest} in the week of ${date(weeks[top][0].date, { month: 'short', day: 'numeric' })}`;
  const peakY = base - (busiest / max) * tall;
  const onRight = top > weeks.length / 2;

  const css = `
.rise { animation: rise .7s ease-out backwards }
.draw { stroke-dasharray: 1 1; animation: draw 2.6s ease-in-out backwards }
.fade { animation: fade 1.2s ease-out 1.6s backwards }
.glint { stroke-dasharray: .04 1.04; stroke-dashoffset: .04; animation: glint 10s linear 3s infinite }
@keyframes rise { from { opacity: 0; transform: translateY(10px) } }
@keyframes draw { from { stroke-dashoffset: 1 } }
@keyframes fade { from { opacity: 0 } }
@keyframes glint { 80%, 100% { stroke-dashoffset: -1 } }`;

  const body = [
    counters.map(([value, label], k) => {
      const left = PAD + [0, 312, 562][k];
      const number = text(value.toLocaleString('en-US'), left, 74, 50, k === 1 ? theme.accent : theme.ink, { font: 'number' });
      return `<g class="rise" style="animation-delay:${k * 150}ms">${number}${text(label, left, 102, 16, theme.soft)}</g>`;
    }),
    `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${theme.accent}" stop-opacity=".34"/><stop offset="1" stop-color="${theme.accent}" stop-opacity=".04"/></linearGradient>`,
    `<path class="fade" d="${ridge(1)}L${W - PAD} ${base}L${PAD} ${base}Z" fill="url(#g)"/>`,
    `<g class="fade" fill="none" stroke="${theme.accent}" stroke-linejoin="round">`,
    [0.8, 0.6, 0.4, 0.2].map((s) => `<path d="${ridge(s)}" opacity="${n(0.2 + s * 0.4)}"/>`),
    `</g><g fill="none" stroke-linejoin="round">`,
    `<path class="draw" pathLength="1" d="${ridge(1)}" stroke="${theme.accent}" stroke-width="2"/>`,
    `<path class="glint" pathLength="1" d="${ridge(1)}" stroke="${theme.ink}" stroke-width="2.6"/></g>`,
    `<g class="fade"><circle cx="${n(x(top))}" cy="${n(peakY)}" r="4.5" fill="${theme.accent}" stroke="${theme.bg}" stroke-width="2"/>`,
    text(peak, x(top) + (onRight ? -14 : 14), peakY + 5, 15, theme.ink, { anchor: onRight ? 'end' : 'start' }),
    `</g>`,
    everyOtherMonth(weeks).map((m) => text(m.name, x(m.week), base + 26, 15, theme.soft)),
  ];
  const title = `${counters.map((c) => c.join(' ')).join('; ')}. Busiest week: ${peak}.`;
  return panel(326, title, theme, css, body);
}

/** Every other month, with the first week that starts in it. */
function everyOtherMonth(weeks) {
  const month = (w) => date(w[0].date, { month: 'short' });
  return weeks
    .map((w, week) => ({ week, name: month(w), starts: week > 0 && month(w) !== month(weeks[week - 1]) }))
    .filter((m) => m.starts && m.week < weeks.length - 2)
    .filter((_, k) => k % 2 === 0);
}

/** The year as a city: a tower per day and a floor per contribution. A drone lights it up as it passes. */
export function skylineCard({ weeks }, theme) {
  const days = weeks.flat();
  const tallest = days.reduce((a, b) => (b.count > a.count ? b : a));
  const floor = Math.min(5, 90 / (tallest.count || 1));

  // Weeks step right and slightly down, weekdays step left and down, floors go up.
  const right = [(W - 2 * PAD - 42) / weeks.length, 2.2];
  const down = [-6, 5];
  const at = (week, day, up = 0) => [PAD + 42 + week * right[0] + day * down[0], 128 + week * right[1] + day * down[1] - up];
  const gap = 0.12; // the street around each tower

  const loop = 24; // seconds for one flight
  const passes = (week) => 4 + (80 * week) / (weeks.length - 1); // percent of the loop when the drone gets there

  const tower = (week, day, count) => {
    const [l, r, b, f] = [week + gap, week + 1 - gap, day + gap, day + 1 - gap];
    const up = count * floor;
    const front = shape([at(l, f), at(r, f), at(r, f, up), at(l, f, up)]);
    const side = shape([at(r, f), at(r, b), at(r, b, up), at(r, f, up)]);
    const roof = shape([at(l, b, up), at(r, b, up), at(r, f, up), at(l, f, up)]);
    let windows = '';
    for (let k = 0; k < count; k++) {
      const [lo, hi] = [(k + 0.25) * floor, (k + 0.8) * floor];
      const span = r - l;
      for (const [from, to] of [[0.12, 0.45], [0.55, 0.88]]) {
        const [a, c] = [l + from * span, l + to * span];
        windows += shape([at(a, f, lo), at(c, f, lo), at(c, f, hi), at(a, f, hi)]);
      }
      windows += shape([at(r, f - 0.2, lo), at(r, b + 0.2, lo), at(r, b + 0.2, hi), at(r, f - 0.2, hi)]);
    }
    return `<g class="up" style="animation-delay:${week * 25}ms"><path d="${front}" fill="${theme.front}"/><path d="${side}" fill="${theme.side}"/><path d="${roof}" fill="${theme.roof}"/><path class="w${week}" d="${windows}" fill="${theme.window}"/></g>`;
  };

  // The drone keeps clear of the towers ahead of it, then its path is averaged so it glides.
  const near = (list, i, reach) => list.slice(Math.max(0, i - reach), i + reach + 1);
  const tops = weeks.map((w, i) => Math.min(...w.map((d, day) => at(i, day, d.count * floor)[1])));
  const clear = tops.map((_, i) => Math.min(...near(tops, i, 3)) - 30);
  const flight = clear.map((_, i) => {
    const around = near(clear, i, 3);
    return [at(i + 0.5, 3.5)[0], around.reduce((a, b) => a + b, 0) / around.length];
  });
  const move = ([x, y]) => `transform:translate(${n(x)}px,${n(y)}px)`;
  const [first, last] = [flight[0], flight.at(-1)];

  const css = `
.up { transform-box: fill-box; transform-origin: 50% 100%; animation: up .8s ease-out backwards }
.drone { ${move(last)}; animation: fly ${loop}s linear infinite }
.bob { animation: bob 1.6s ease-in-out infinite alternate }
.rotor { transform-box: fill-box; transform-origin: center; animation: spin .18s linear infinite alternate }
@keyframes up { from { transform: scaleY(0) } }
@keyframes bob { from { transform: translateY(-1.5px) } to { transform: translateY(1.5px) } }
@keyframes spin { to { transform: scaleX(.35) } }
@keyframes fly {
0% { ${move([-60, first[1]])} }
${flight.map((p, i) => `${passes(i).toFixed(1)}% { ${move(p)} }`).join('\n')}
92%, 100% { ${move([W + 60, last[1] - 30])} }
}
${weeks
  .map((w, i) => [i, passes(i), w.some((d) => d.count)])
  .filter(([, , busy]) => busy)
  .map(([i, p]) => `.w${i} { animation: w${i} ${loop}s linear infinite }
@keyframes w${i} { 0%, ${p.toFixed(1)}% { opacity: .12 } ${(p + 1.2).toFixed(1)}%, 97% { opacity: 1 } 100% { opacity: .12 } }`)
  .join('\n')}`;

  const drone = `<g class="drone"><path d="M-3 4L-13 34H13L3 4Z" fill="url(#beam)"/><g class="bob" stroke-linecap="round">
<path d="M-15 -4L-5 0H5L15 -4M-5 3L-8 8H-11M5 3L8 8H11" fill="none" stroke="${theme.ink}" stroke-width="1.6"/>
<rect x="-7" y="-3" width="14" height="7" rx="3" fill="${theme.ink}"/><circle cx="3.5" cy=".5" r="1.6" fill="${theme.accent}"/>
<ellipse class="rotor" cx="-15" cy="-6" rx="9" ry="1.3" fill="${theme.soft}"/><ellipse class="rotor" cx="15" cy="-6" rx="9" ry="1.3" fill="${theme.soft}"/></g></g>`;

  const plots = weeks.flatMap((w, i) =>
    w.map((_, day) => shape([at(i + gap, day + gap), at(i + 1 - gap, day + gap), at(i + 1 - gap, day + 1 - gap), at(i + gap, day + 1 - gap)])),
  );
  const best = `${tallest.count} on ${date(tallest.date, { month: 'short', day: 'numeric' })}`;
  const body = [
    `<linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${theme.window}" stop-opacity=".6"/><stop offset="1" stop-color="${theme.window}" stop-opacity="0"/></linearGradient>`,
    text('One floor per contribution', W - PAD, 46, 16, theme.ink, { anchor: 'end' }),
    text(`Tallest tower: ${best}`, W - PAD, 70, 15, theme.soft, { anchor: 'end' }),
    `<path d="${plots.join('')}" fill="${theme.ground}"/>`,
    weeks.map((w, i) => w.map((d, day) => (d.count ? tower(i, day, d.count) : '')).join('')),
    drone,
    everyOtherMonth(weeks).map((m) => {
      const [x, y] = at(m.week, 7);
      return text(m.name, x - 4, y + 22, 15, theme.soft);
    }),
  ];
  return panel(304, `The past year as a city, with one floor per contribution. Tallest tower: ${best}.`, theme, css, body);
}

/** When the commits happen: a 24 hour dial and a bar for each weekday. */
export function clockCard({ hours, weekdays }, theme) {
  const [cx, cy, inner, outer] = [212, 154, 34, 112];
  const max = Math.max(...hours);
  const total = hours.reduce((a, b) => a + b, 0);
  const point = (hour, r) => {
    const a = (hour / 24) * 2 * Math.PI;
    return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  };
  const turn = 16; // seconds for the hand to go around

  const wedge = (hour) => {
    if (!hours[hour]) return '';
    const r = inner + (hours[hour] / max) * (outer - inner);
    const [a, b, c, d] = [point(hour + 0.06, inner), point(hour + 0.06, r), point(hour + 0.94, r), point(hour + 0.94, inner)].map((p) => p.map(n).join(' '));
    const path = `M${a}L${b}A${n(r)} ${n(r)} 0 0 1 ${c}L${d}A${inner} ${inner} 0 0 0 ${a}Z`;
    return `<path class="hour" style="animation-delay:${n((hour / 24) * turn - turn)}s" d="${path}"/>`;
  };

  // The five hours in a row with the most commits.
  const five = hours.map((_, start) => [0, 1, 2, 3, 4].reduce((sum, k) => sum + hours[(start + k) % 24], 0));
  const start = five.indexOf(Math.max(...five));
  const clock = (h) => `${h % 12 || 12} ${h % 24 < 12 ? 'am' : 'pm'}`;
  const share = `${Math.round((five[start] / total) * 100)}%`;
  const when = `of my commits land between ${clock(start)} and ${clock((start + 5) % 24)}`;

  const left = 400;
  const step = (W - PAD - left) / 7;
  const most = Math.max(...weekdays);
  const css = `
.hour { opacity: .85; animation: hit ${turn}s linear infinite }
.hand { transform-origin: ${cx}px ${cy}px; animation: turn ${turn}s linear infinite }
.bar { transform-box: fill-box; transform-origin: 50% 100%; animation: grow .9s ease-out backwards }
@keyframes hit { 0% { opacity: 1 } 45%, 99% { opacity: .6 } 100% { opacity: 1 } }
@keyframes turn { to { transform: rotate(360deg) } }
@keyframes grow { from { transform: scaleY(0) } }`;

  const body = [
    `<g fill="none" stroke="${theme.soft}" stroke-opacity=".25">${[inner, (inner + outer) / 2, outer].map((r) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`).join('')}</g>`,
    `<g fill="${theme.accent}">${hours.map((_, h) => wedge(h)).join('')}</g>`,
    `<g class="hand"><path d="M${cx} ${cy}V${cy - outer - 5}" stroke="${theme.ink}" stroke-width="1.6" stroke-linecap="round"/></g><circle cx="${cx}" cy="${cy}" r="4" fill="${theme.ink}"/>`,
    text('12 am', cx, cy - outer - 14, 15, theme.soft, { anchor: 'middle' }),
    text('6 am', cx + outer + 14, cy + 5, 15, theme.soft),
    text('noon', cx, cy + outer + 25, 15, theme.soft, { anchor: 'middle' }),
    text('6 pm', cx - outer - 14, cy + 5, 15, theme.soft, { anchor: 'end' }),
    text(share, left, 82, 50, theme.accent, { font: 'number' }),
    text(when, left, 110, 15, theme.soft),
    ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((name, i) => {
      const tall = (weekdays[i] / most) * 90;
      const x = left + i * step;
      const middle = x + (step - 14) / 2;
      return [
        `<rect class="bar" style="animation-delay:${i * 90}ms" x="${n(x)}" y="${n(246 - tall)}" width="${n(step - 14)}" height="${n(tall)}" rx="3" fill="${weekdays[i] === most ? theme.accent : theme.langs[5]}"/>`,
        text(name, middle, 268, 15, theme.soft, { anchor: 'middle' }),
      ].join('');
    }),
  ];
  return panel(306, `When I commit: ${share} ${when}.`, theme, css, body);
}

/** Share of code by language, as one bar that fills in from the left. */
export function languagesCard(langs, theme) {
  const gap = 3;
  const shown = langs.reduce((sum, l) => sum + l.share, 0);
  const room = W - 2 * PAD - gap * (langs.length - 1);
  const labels = langs.map((l) => `${l.name} ${Math.round(l.share * 100)}%`);
  const space = (W - 2 * PAD - labels.reduce((sum, l) => sum + 18 + width(l, 15), 0)) / Math.max(langs.length - 1, 1);

  const css = `
.fill { transform-origin: ${PAD}px 0; animation: fill 1.6s cubic-bezier(.2, .8, .2, 1) backwards }
.key { animation: key .6s ease-out backwards }
.shine { transform: translateX(-200px); animation: shine 8s ease-in-out 2s infinite }
@keyframes fill { from { transform: scaleX(0) } }
@keyframes key { from { opacity: 0; transform: translateY(6px) } }
@keyframes shine { 35%, 100% { transform: translateX(${W}px) } }`;

  let bar = PAD;
  let key = PAD;
  const segments = [];
  const legend = langs.map((l, i) => {
    const w = (l.share / shown) * room;
    segments.push(`<rect x="${n(bar)}" y="30" width="${n(w)}" height="16" rx="3" fill="${theme.langs[i]}"/>`);
    const item = `<g class="key" style="animation-delay:${400 + i * 120}ms"><circle cx="${n(key + 5)}" cy="73" r="5" fill="${theme.langs[i]}"/>${text(labels[i], key + 18, 78, 15, theme.soft)}</g>`;
    bar += w + gap;
    key += 18 + width(labels[i], 15) + Math.min(space, 40);
    return item;
  });
  const body = [
    `<linearGradient id="s"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`,
    `<clipPath id="bar">${segments.join('')}</clipPath>`,
    `<g class="fill">${segments.join('')}</g>`,
    `<g clip-path="url(#bar)"><rect class="shine" x="0" y="30" width="140" height="16" fill="url(#s)"/></g>`,
    legend,
  ];
  return panel(104, `Languages in my pinned repos: ${labels.join(', ')}`, theme, css, body);
}
