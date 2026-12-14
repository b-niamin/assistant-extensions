// npm run dev [-- --only a,b]: the core's `./assistant.sh dev` against this repo (the app with live reload).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { corePath, root } from './core.mjs';

const core = corePath();
const r = spawnSync('sh', [path.join(core, 'scripts', 'dev.sh'), root, ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(r.status ?? 1);
