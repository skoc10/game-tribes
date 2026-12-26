import { clock, esc } from './dom';

export interface Series { name: string; css: string; values: number[]; dash?: string }
export interface ChartSpec { title: string; note: string; series: Series[]; times: number[] }
const W = 520, H = 168, L = 40, R = 84, T = 12, B = 24;
const store = new Map<string, ChartSpec>();

const nice = (v: number): number => { const p = 10 ** Math.floor(Math.log10(Math.max(1, v))), k = v / p; return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 5 ? 5 : 10) * p; };

/** A line per series over the match, with a shared readout under the pointer and the same numbers as a table. */
export function chart(c: ChartSpec): string {
  store.set(c.title, c);
  const n = c.times.length, end = c.times[n - 1] ?? 1, top = nice(Math.max(10, ...c.series.flatMap((s) => s.values)));
  if (n < 3) return `<figure class="viz"><figcaption>${esc(c.title)}</figcaption><p class="empty">Çizecek kadar uzun sürmedi.</p></figure>`;
  const x = (t: number) => L + (t / end) * (W - L - R), y = (v: number) => H - B - (v / top) * (H - T - B);
  // Long matches have far more samples than pixels; the line keeps at most 160 of them.
  const every = Math.max(1, Math.ceil(n / 160)), at = c.times.map((_, i) => i).filter((i) => i % every === 0 || i === n - 1);
  const grid = [0, 0.5, 1].map((k) => `<line x1="${L}" x2="${W - R}" y1="${y(top * k)}" y2="${y(top * k)}" class="grid"/><text x="${L - 7}" y="${y(top * k) + 4}" text-anchor="end">${Math.round(top * k)}</text>`).join('');
  const step = [60, 120, 300, 600, 1200].find((s) => end / s <= 6) ?? 1800;
  const ticks = Array.from({ length: Math.floor(end / step) + 1 }, (_, i) => i * step).map((t) => `<text x="${x(t)}" y="${H - 6}" text-anchor="middle">${t / 60}</text>`).join('');
  const lines = c.series.map((s) => `<path d="${at.map((i, k) => `${k ? 'L' : 'M'}${x(c.times[i]).toFixed(1)} ${y(s.values[i]).toFixed(1)}`).join('')}" stroke="${s.css}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>`).join('');
  // Names stand at the ends of the lines, pushed apart where they would touch.
  const ends = c.series.map((s) => ({ s, y: y(s.values[n - 1]), to: y(s.values[n - 1]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].to = Math.max(ends[i].to, ends[i - 1].to + 14);
  for (let i = ends.length - 1, low = H - B; i >= 0; i--, low -= 14) ends[i].to = Math.min(ends[i].to, low);
  const names = ends.map((e) => `<circle cx="${W - R}" cy="${e.y}" r="4" fill="${e.s.css}" class="dot"/><path d="M${W - R + 5} ${e.y}L${W - R + 11} ${e.to}" class="lead"/><text x="${W - R + 14}" y="${e.to + 4}" class="name">${esc(e.s.name)}</text>`).join('');
  const rows = c.times.map((t, i) => [t, i] as const).filter(([t]) => t % step === 0 || t === end);
  const table = `<details><summary>Tablo olarak göster</summary><table><tr><th>Dakika</th>${c.series.map((s) => `<th>${esc(s.name)}</th>`).join('')}</tr>${rows.map(([t, i]) => `<tr><td>${clock(t)}</td>${c.series.map((s) => `<td>${Math.round(s.values[i])}</td>`).join('')}</tr>`).join('')}</table></details>`;
  const legend = `<div class="legend">${c.series.map((s) => `<span><svg width="22" height="8"><line x1="1" x2="21" y1="4" y2="4" stroke="${s.css}" stroke-width="2" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/></svg>${esc(s.name)}</span>`).join('')}</div>`;
  return `<figure class="viz" data-chart="${esc(c.title)}"><figcaption>${esc(c.title)} <small>${esc(c.note)}</small></figcaption>${legend}<div class="plot" tabindex="0" aria-label="${esc(c.title)} grafiği. Ok tuşlarıyla gez."><svg viewBox="0 0 ${W} ${H}">${grid}${ticks}<g class="lines">${lines}</g>${names}<line class="cross" y1="${T}" y2="${H - B}"/></svg><div class="read"></div></div>${table}</figure>`;
}

/** Makes every chart inside `root` answer to the pointer and the arrow keys. */
export function wireCharts(root: HTMLElement): void {
  const spots = new WeakMap<Element, number>();
  const show = (plot: HTMLElement, i: number): void => {
    const c = store.get((plot.parentElement as HTMLElement).dataset.chart ?? '');
    if (!c) return;
    const k = Math.max(0, Math.min(c.times.length - 1, i)), end = c.times[c.times.length - 1], fx = (L + (c.times[k] / end) * (W - L - R)) / W, line = plot.querySelector('.cross')!, box = plot.querySelector<HTMLElement>('.read')!;
    spots.set(plot, k);
    line.setAttribute('x1', String(fx * W)); line.setAttribute('x2', String(fx * W)); plot.classList.add('on');
    box.replaceChildren();
    const time = document.createElement('time'); time.textContent = clock(c.times[k]); box.append(time);
    for (const s of c.series) { const r = document.createElement('div'), key = document.createElement('i'), v = document.createElement('b'), n = document.createElement('span'); key.style.background = s.css; v.textContent = String(Math.round(s.values[k])); n.textContent = s.name; r.append(key, v, n); box.append(r); }
    box.style.left = `${fx * 100}%`; box.classList.toggle('flip', fx > 0.55);
  };
  const plotOf = (e: Event): HTMLElement | null => (e.target as Element).closest?.<HTMLElement>('.plot') ?? null;
  root.addEventListener('pointermove', (e) => {
    const p = plotOf(e); if (!p) return;
    const c = store.get((p.parentElement as HTMLElement).dataset.chart ?? ''), r = p.getBoundingClientRect(); if (!c) return;
    const f = (((e.clientX - r.left) / r.width) * W - L) / (W - L - R);
    show(p, Math.round(Math.max(0, Math.min(1, f)) * (c.times.length - 1)));
  });
  root.addEventListener('pointerout', (e) => { const p = plotOf(e); if (p && !p.contains(e.relatedTarget as Node)) p.classList.remove('on'); });
  root.addEventListener('focusin', (e) => { const p = plotOf(e); if (p) show(p, spots.get(p) ?? 0); });
  root.addEventListener('focusout', (e) => plotOf(e)?.classList.remove('on'));
  root.addEventListener('keydown', (e) => { const p = plotOf(e); if (!p || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return; e.preventDefault(); e.stopPropagation(); show(p, (spots.get(p) ?? 0) + (e.key === 'ArrowLeft' ? -3 : 3)); });
}
