import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
let hash = 'local'; try { hash = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a repo */ }
export default defineConfig({ base: './', define: { __BUILD__: JSON.stringify(hash.toUpperCase()) }, build: { target: 'es2021', cssCodeSplit: false, assetsInlineLimit: 0 } });
