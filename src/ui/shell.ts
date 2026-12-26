import type { Match } from '../game/match';
import { wireCharts } from './chart';
import { esc, morph, node, prefs } from './dom';
import { battleHtml, bottomHtml, dockHtml, leftHtml, topHtml } from './hud';
import { icon } from './icons';
import { confirmHtml, menuHtml, resultHtml } from './modals';
import { battlesHtml, diplomacyHtml, opsHtml } from './panels';

export type Tone = 'red' | 'green' | 'gold' | 'grey';

/** The frame around the picture: puts each part of the interface in its place and passes clicks on. */
export class Shell {
  readonly root = node('hud');
  private part = (cls: string): HTMLElement => node(cls, this.root);
  private top = this.part('top');
  private left = this.part('left');
  /** Everything that speaks up during play stands in one column, so messages never cover each other. */
  private news = this.part('news');
  private drawer = this.part('drawer');
  private bottom = this.part('bottom');
  private dock = this.part('dock');
  readonly map = this.part('map');
  private still = node('still', this.news);
  private banner = node('banner', this.news);
  private fight = node('battle', this.news);
  private toasts = node('toasts', this.news);
  private over = this.part('over');
  private tipBox = this.part('tip');
  private tipFor: Element | null = null;
  private queue: { text: string; tone: Tone; ic: string }[] = [];
  private showing = false;
  private timer = 0;
  private endKey = '';

  constructor(private m: Match) {
    this.banner.setAttribute('role', 'status'); this.toasts.setAttribute('aria-live', 'polite');
    // The panels are redrawn while the finger is down; a press only counts for the button it began on.
    let pressed: string | undefined;
    this.root.addEventListener('pointerdown', (e) => { pressed = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act; });
    this.root.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-act]');
      if (!b || (e.detail > 0 && b.dataset.act !== pressed)) return;
      // A clicked button must not keep the keyboard, or the space bar would press it again.
      if (e.detail > 0) b.blur();
      const [act, ...arg] = b.dataset.act!.split(':');
      m.sound.play('click'); m.act(act, arg.join(':'));
    });
    this.root.addEventListener('input', (e) => {
      const i = e.target as HTMLInputElement;
      if (i.dataset.vol) m.sound.set({ ...m.sound.vol, [i.dataset.vol]: Number(i.value) / 100 });
      if (i.dataset.pref) { m.pref(i.dataset.pref, i.checked); }
    });
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.root.addEventListener('pointerover', (e) => { const t = (e.target as Element).closest('[data-tip]'); if (t !== this.tipFor) { this.tipFor = t; this.tooltip(); } });
    this.root.addEventListener('pointerleave', () => { this.tipFor = null; this.tooltip(); });
    this.root.addEventListener('focusin', (e) => { const t = e.target as Element; if (t.matches('[data-tip]:focus-visible')) { this.tipFor = t; this.tooltip(); } });
    this.root.addEventListener('focusout', () => { this.tipFor = null; this.tooltip(); });
    wireCharts(this.root);
  }

  private tooltip(): void {
    const t = this.tipFor, box = this.tipBox, raw = t?.isConnected ? t.getAttribute('data-tip') : null;
    if (!t || !raw) { box.classList.remove('on'); return; }
    const [title, body, foot] = JSON.parse(raw) as [string, string, string];
    morph(box, `<b>${esc(title)}</b>${body ? `<p>${esc(body)}</p>` : ''}${foot ? `<small>${esc(foot)}</small>` : ''}`);
    box.classList.add('on');
    const r = t.getBoundingClientRect(), b = box.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
    const below = r.top < H * 0.35, side = r.left > W * 0.72 && r.width > 200;
    box.style.left = `${side ? r.left - b.width - 10 : Math.max(8, Math.min(W - b.width - 8, r.left + r.width / 2 - b.width / 2))}px`;
    box.style.top = `${side ? Math.max(8, Math.min(H - b.height - 8, r.top)) : below ? r.bottom + 8 : r.top - b.height - 8}px`;
  }

  /** Brings every part up to date. Parts whose text did not change are left alone. */
  render(): void {
    const m = this.m;
    this.root.classList.toggle('planning', !!m.plan); this.root.classList.toggle('placing', !!m.placing); this.root.classList.toggle('open', !!m.drawer); this.root.classList.toggle('stopped', m.paused);
    morph(this.top, topHtml(m)); morph(this.left, leftHtml(m)); morph(this.fight, battleHtml(m)); morph(this.dock, dockHtml(m));
    this.still.textContent = m.plan ? 'Oyun durdu · rahatça planla' : 'Duraklatıldı · emir verebilirsin';
    const bottom = bottomHtml(m);
    morph(this.bottom, bottom); this.bottom.classList.toggle('empty', !bottom);
    morph(this.drawer, m.drawer === 'diplomacy' ? diplomacyHtml(m) : m.drawer === 'ops' ? opsHtml(m) : m.drawer === 'battles' ? battlesHtml(m) : '');
    this.drawer.classList.toggle('on', !!m.drawer);
    // The report card is written once, so its charts and tables keep still while it is read.
    const key = m.resultOpen ? 'end' : m.ask ? 'ask' : m.menuOpen ? 'menu' : '';
    if (key === 'end') { if (this.endKey !== 'end') { this.over.innerHTML = resultHtml(m); (this.over as HTMLElement & { __html?: string }).__html = undefined; } }
    else morph(this.over, confirmHtml(m) || menuHtml(m));
    if (key !== this.endKey) { this.endKey = key; this.over.classList.toggle('on', !!key); if (key) this.over.querySelector<HTMLElement>(key === 'ask' ? '[data-act="no"]' : 'button')?.focus({ preventScroll: true }); }
    if (this.tipFor) this.tooltip();
  }

  /** A line across the top; several are shown one after another. */
  announce(text: string, tone: Tone, ic: string): void {
    this.queue.push({ text, tone, ic });
    if (this.queue.length > 4) this.queue.shift();
    if (!this.showing) this.next();
  }
  private next(): void {
    const n = this.queue.shift();
    this.showing = !!n;
    clearTimeout(this.timer);
    if (!n) { this.banner.className = 'banner'; return; }
    this.banner.className = `banner on ${n.tone}`; this.banner.innerHTML = `${icon(n.ic, 26)}<span>${esc(n.text)}</span>`;
    this.m.sound.speak(n.text);
    this.timer = window.setTimeout(() => this.next(), this.queue.length ? 2800 : 4500);
  }
  toast(text: string, ic = 'why', tone = ''): void {
    // Saying the same thing twice in a row only makes noise.
    const last = this.toasts.lastElementChild as HTMLElement | null;
    if (last?.dataset.text === text) { last.classList.remove('again'); void last.offsetWidth; last.classList.add('again'); return; }
    const t = node(`toast ${tone}`, this.toasts); t.dataset.text = text; t.innerHTML = `${icon(ic, 18)}<span>${esc(text)}</span>`;
    while (this.toasts.children.length > 4) this.toasts.firstElementChild!.remove();
    setTimeout(() => { t.classList.add('gone'); setTimeout(() => t.remove(), 300); }, 3600 + text.length * 28);
  }
  dispose(): void { clearTimeout(this.timer); this.root.remove(); document.querySelector('.rite')?.remove(); }
}
export const savedQuality = (): 'auto' | 'low' | 'medium' | 'high' => prefs.get('quality', 'auto');
