/** Rewrites `el` to match `html` while keeping every element that did not change, so hovering, pressing and transitions survive updates. */
export function morph(el: Element, html: string): void {
  const store = el as Element & { __html?: string };
  if (store.__html === html) return;
  store.__html = html;
  const t = document.createElement('template');
  t.innerHTML = html;
  sync(el, t.content);
}

function sync(have: Node, want: Node): void {
  let a = have.firstChild, b = want.firstChild;
  while (b) {
    const nextB = b.nextSibling;
    if (!a) have.appendChild(b);
    else {
      const nextA: ChildNode | null = a.nextSibling;
      if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName || (a as Element).id !== (b as Element).id || (a as HTMLElement).dataset?.key !== (b as HTMLElement).dataset?.key) have.replaceChild(b, a);
      else if (a.nodeType === Node.TEXT_NODE) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; }
      else if (a instanceof Element && b instanceof Element && !a.hasAttribute('data-keep')) {
        for (const at of [...a.attributes]) if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
        for (const at of [...b.attributes]) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
        sync(a, b);
      }
      a = nextA;
    }
    b = nextB;
  }
  while (a) { const n: ChildNode | null = a.nextSibling; a.remove(); a = n; }
}

export const esc = (t: string): string => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const clock = (t: number): string => { const v = Math.max(0, t), m = Math.floor(v / 60); return `${m}:${Math.floor(v % 60).toString().padStart(2, '0')}`; };
/** Text for a tooltip: title, body and an optional footnote, carried in an attribute. */
export const tip = (title: string, body = '', foot = ''): string => `data-tip="${esc(JSON.stringify([title, body, foot]))}"`;

export function node(cls: string, parent: Element = document.body, tag = 'div'): HTMLElement {
  const e = document.createElement(tag); e.className = cls; parent.appendChild(e); return e;
}
/** Remembers small preferences on this device only. */
export const prefs = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(`boylar.${k}`); return v === null ? d : (JSON.parse(v) as T); } catch { return d; } },
  set(k: string, v: unknown): void { try { localStorage.setItem(`boylar.${k}`, JSON.stringify(v)); } catch { /* private window: nothing to remember */ } },
};
