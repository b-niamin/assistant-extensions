// npm run check [<id>...]: what CI checks, against the core next to this repo. `ext check` (manifest,
// imports, routes, look, tools, the Polish translation), catalog.json, the extensions' tests and the types.
// Without ids, every extension; tests and types always cover them all (they share one build).
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { corePath, root } from './core.mjs';

const core = corePath();
const dir = path.join(root, 'extensions');
const all = readdirSync(dir).filter((f) => existsSync(path.join(dir, f, 'extension.json')));
const ids = process.argv.slice(2).filter((a) => !a.startsWith('-'));
for (const id of ids) if (!all.includes(id)) fail(`no extension "${id}" here (${all.join(', ')})`);

const env = { ...process.env, EXTENSIONS_DIR: dir };
const web = path.join(core, 'apps', 'web');
function run(title, cmd, args, cwd) {
  console.log(`\n== ${title}`);
  const r = spawnSync(cmd, args, { cwd, env, stdio: 'inherit' });
  if (r.status !== 0) fail(`${title} failed`);
}
function fail(msg) {
  console.error(`check: ${msg}`);
  process.exit(1);
}

run('catalog.json', 'node', ['scripts/build-catalog.mjs', '--check'], root);
run('ext check', 'node', [path.join(core, 'scripts', 'ext.mjs'), 'check', ...(ids.length ? ids : all), '--languages', 'pl'], core);
if (!existsSync(path.join(web, 'node_modules'))) run('npm ci (core)', 'npm', ['ci', '--no-audit', '--no-fund'], web);
run('tests', 'npm', ['test', '--silent'], web);
run('types', 'npm', ['run', 'check', '--silent'], web);
console.log(`\ncheck: ${ids.length ? ids.join(', ') : 'every extension'} ok`);
