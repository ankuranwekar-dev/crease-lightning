import { spawnSync } from 'node:child_process';
let bad = 0; for (const f of ['engines', 'flows', 'touch', 'arena', 'tour']) { console.log(`\n== ${f}`); if (spawnSync('node', [`tests/e2e/${f}.mjs`], { stdio: 'inherit' }).status) bad++; } process.exit(bad ? 1 : 0);
