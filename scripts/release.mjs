// npm run release <id> [patch|minor|major] [-m "what changed"]: a new version of one extension.
// Raises "version" in its extension.json (patch by default), rebuilds catalog.json and commits both with
// whatever else of that extension is staged or changed. Push it, and servers with apps on Automatic install
// it within minutes (the others show it in System settings -> Apps). Nothing is pushed here.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './core.mjs';

const args = process.argv.slice(2);
const fail = (msg) => {
  console.error(`release: ${msg}`);
  process.exit(1);
};
const mi = args.indexOf('-m');
const note = mi >= 0 ? args.splice(mi, 2)[1] : '';
const [id, level = 'patch'] = args;
if (!id) fail('usage: npm run release <id> [patch|minor|major] [-m "what changed"]');
if (!['patch', 'minor', 'major'].includes(level)) fail(`"${level}" is not patch, minor or major`);
const file = path.join(root, 'extensions', id, 'extension.json');
if (!existsSync(file)) fail(`no extensions/${id}/extension.json`);

// Not trimmed at the start: `git status --porcelain` lines begin with their two status columns.
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trimEnd();
const ours = (f) => f.startsWith(`extensions/${id}/`) || f === 'catalog.json';
const others = git('status', '--porcelain', '--', '.').split('\n').filter(Boolean).map((l) => l.slice(3)).filter((f) => !ours(f));
const staged = git('diff', '--cached', '--name-only').split('\n').filter((f) => f && !ours(f));
if (staged.length) fail(`changes of something else are staged: commit or unstage them first (${staged.join(', ')})`);

const raw = readFileSync(file, 'utf8');
const manifest = JSON.parse(raw);
const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(manifest.version ?? '');
if (!m) fail(`version "${manifest.version}" is not x.y.z`);
const [maj, min, pat] = m.slice(1).map(Number);
const next = level === 'major' ? `${maj + 1}.0.0` : level === 'minor' ? `${maj}.${min + 1}.0` : `${maj}.${min}.${pat + 1}`;
// Only the version line changes: the file keeps its own formatting.
writeFileSync(file, raw.replace(/("version"\s*:\s*")[^"]*(")/, `$1${next}$2`));
execFileSync('node', ['scripts/build-catalog.mjs'], { cwd: root, stdio: 'inherit' });
git('add', '--', `extensions/${id}`, 'catalog.json');
const msg = `${id} ${next}${note ? `: ${note}` : ''}`;
execFileSync('git', ['commit', '-q', '-m', msg], { cwd: root, stdio: 'inherit' });
console.log(`release: committed "${msg}" (${manifest.version} -> ${next}). Push it: git push`);
if (others.length) console.log(`release: not in it (other changes): ${others.join(', ')}`);
