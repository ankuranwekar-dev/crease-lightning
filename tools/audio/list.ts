// Works out every clip the commentators need and prints it as JSON for speak.py.
import { ALL_LINES } from '../../src/data/commentary';
import { TEAMS } from '../../src/data/teams';
import { clipsFor } from '../../src/audio/script';
const out: { id: string; v: string; s: string }[] = [], seen = new Set<string>();
const put = (v: string, s: string) => { const id = v + ':' + s; if (!seen.has(id)) { seen.add(id); out.push({ id, v, s }); } };
for (const l of ALL_LINES) for (const c of clipsFor(l.key, l.v, l.s)) put(l.v, c);
for (const t of TEAMS) { put('B', t.name + ','); put('D', t.name + ','); for (const v of 'BD') { put(v, t.name); for (const p of t.players) put(v, p.name.split(' ').slice(1).join(' ')); } }
for (let n = 0; n <= 420; n++) put('B', String(n)); for (let w = 0; w <= 9; w++) put('B', `for ${w}`); put('B', 'all out'); put('B', 'without loss');
for (let n = 0; n <= 420; n++) put('D', String(n)); for (let w = 0; w <= 9; w++) put('D', `for ${w}`); put('D', 'all out'); put('D', 'without loss');
process.stdout.write(JSON.stringify(out));
