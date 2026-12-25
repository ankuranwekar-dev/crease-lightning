import { SECTORS } from '../sim/shots';
// How a written commentary line becomes speech. A line is cut at its blanks. Names, numbers and scores have clips of
// their own; a name in the middle of a phrase is said as "the batter" and so on, because a join there would be audible.
export type Part = { clip: string } | { v: 'b' | 'w' | 'f' | 'n' | 'k' | 't' | 's'; end: boolean };
const PLAIN: Record<string, string> = { b: 'the batter', w: 'the bowler', f: 'the fielder', t: 'the batting side' };
export const REGIONS = [...new Set(['STRAIGHT', 'FINE', ...SECTORS.filter(Boolean)])];
const place = (r: string) => (r === 'STRAIGHT' ? 'the straight boundary' : r === 'FINE' ? 'the fine boundary' : r.toLowerCase());
const cap = (s: string) => s.replace(/(^|[.!?] )([a-z])/g, (_, a, b) => a + b.toUpperCase());
/** v = values for r (region); the other blanks are left as parts. */
export function script(key: string, s: string, r = 'STRAIGHT'): { say: string; parts: Part[] } {
  s = s.replace(/\{r\}/g, place(r)).replace(/\{x\}/g, 'shot');
  s = s.replace(/\{([bwft])\}('s)?/g, (m, k: string, poss: string | undefined, at: number) => {
    const before = s.slice(0, at), after = s.slice(at + m.length), open = !before.trim() || /[.!?,] $/.test(before), close = /^[,.!?]/.test(after);
    if (!poss && close && (open || key === 'newBat')) return m; return PLAIN[k] + (poss ?? '');
  });
  s = cap(s); const parts: Part[] = []; let i = 0;
  for (const m of s.matchAll(/\{(\w)\}/g)) { const pre = s.slice(i, m.index).trim(); if (/[a-z0-9]/i.test(pre)) parts.push({ clip: pre.replace(/^[,.!?] ?/, '') }); parts.push({ v: m[1] as 'b', end: /^\s*[.!?]/.test(s.slice(m.index! + 3)) }); i = m.index! + 3; }
  const rest = s.slice(i).trim(); if (/[a-z0-9]/i.test(rest)) parts.push({ clip: rest.replace(/^[,.!?]+ ?/, '') });
  return { say: s, parts };
}
export function clipsFor(key: string, _v: string, s: string): string[] { const out: string[] = []; for (const r of /\{r\}/.test(s) ? REGIONS : ['STRAIGHT']) for (const p of script(key, s, r).parts) if ('clip' in p) out.push(p.clip); return out; }

/** Fill a line: what the caption shows, and the recorded pieces that say the same thing. Scores look like "India 123-4". */
export function fill(key: string, s: string, v: Record<string, string | number>): { text: string; clips: string[] } {
  const { say, parts } = script(key, s, String(v.r ?? 'STRAIGHT').toUpperCase()), m = /^(.*?)\s*(\d+)-(\d+)/.exec(String(v.s ?? '')), w = m ? +m[3] : 0, tail = w === 10 ? 'all out' : w === 0 ? 'without loss' : `for ${w}`, clips: string[] = [];
  for (const p of parts) if ('clip' in p) clips.push(p.clip); else if (p.v === 's') { if (m) { if (m[1]) clips.push(`${m[1]},`); clips.push(m[2], tail); } } else clips.push(String(v[p.v] ?? ''));
  return { text: say.replace(/\{(\w)\}/g, (_, k: string) => (k === 's' ? (m ? `${m[1] ? m[1] + ' ' : ''}${m[2]} ${tail}` : '') : String(v[k] ?? ''))), clips };
}
