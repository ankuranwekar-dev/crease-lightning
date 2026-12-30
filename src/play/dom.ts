// Small helpers for the interface that is made of page elements.
export const el = (html: string): HTMLElement => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };
/** write only what changed, so the page is not laid out again for nothing */
export const put = (e: Element | null, s: string) => { if (e && e.textContent !== s) e.textContent = s; };
export const bolt = '<svg class="bolt" viewBox="0 0 20 28" aria-hidden="true"><path d="M12.5 0 1 16h7L5.5 28 19 10.5h-8z"/></svg>';
export const star = '<svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 1.8 3.1 6.7 7.3.8-5.4 5 1.5 7.2L12 17.9l-6.5 3.6L7 14.3l-5.4-5 7.3-.8z"/></svg>';
export const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
/** a press that works with a finger, a mouse and keys. The page cancels touches so that it never scrolls or zooms, and that cancels their clicks too: a finger is followed by hand. */
export function press(e: Element | null, f: () => void) { if (!e) return; let id = -1, at = 0; const h = e as HTMLElement, once = () => { const n = performance.now(); if (n - at < 250) return; at = n; f(); };
  h.addEventListener('pointerdown', ev => { ev.stopPropagation(); if (ev.pointerType !== 'mouse') { id = ev.pointerId; h.classList.add('dn'); } }); h.addEventListener('pointercancel', () => { id = -1; h.classList.remove('dn'); });
  h.addEventListener('pointerup', ev => { if (ev.pointerId !== id) return; id = -1; h.classList.remove('dn'); ev.stopPropagation(); if (!(h as HTMLButtonElement).disabled && h.contains(document.elementFromPoint(ev.clientX, ev.clientY))) once(); }); h.addEventListener('click', ev => { ev.stopPropagation(); once(); }); }
export const num = (n: number) => n.toLocaleString('en-GB');
