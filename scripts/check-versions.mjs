// node scripts/check-versions.mjs <base commit>: every extension changed since <base> has a higher version
// there (CI). Servers install an extension's new code only when its version grows (System settings ->
// Apps, apps=auto), so a change without one would never arrive. Docs-only changes (README.md, AGENTS.md,
// docs/) need none.
import { execFileSync } from 'node:child_process';
import { root } from './core.mjs';

const base = process.argv[2];
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
if (!base || /^0+$/.test(base)) {
  console.log('versions: no base commit, nothing to compare');
  process.exit(0);
}
try {
  git('cat-file', '-e', `${base}^{commit}`);
} catch {
  console.log(`versions: ${base} is not in this clone, nothing to compare`);
  process.exit(0);
}
const parts = (v) => (/^\d+\.\d+\.\d+$/.test(v ?? '') ? v.split('.').map(Number) : [0, 0, 0]);
const newer = (a, b) => {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};
const docs = (f) => /\/(README|AGENTS|CLAUDE)\.md$/.test(f) || /^extensions\/[^/]+\/docs\//.test(f);
const changed = new Map();
for (const f of git('diff', '--name-only', base, 'HEAD', '--', 'extensions').split('\n').filter(Boolean)) {
  const id = f.split('/')[1];
  if (!docs(f)) changed.set(id, [...(changed.get(id) ?? []), f]);
}
const bad = [];
for (const [id, files] of changed) {
  let now, before;
  try {
    now = JSON.parse(git('show', `HEAD:extensions/${id}/extension.json`)).version;
  } catch {
    continue; // removed
  }
  try {
    before = JSON.parse(git('show', `${base}:extensions/${id}/extension.json`)).version;
  } catch {
    continue; // new: any version
  }
  if (!newer(now, before)) bad.push(`${id}: ${files.length} file(s) changed, version still ${now} (was ${before}): npm run release ${id}`);
}
if (bad.length) {
  for (const b of bad) console.error(`versions: ${b}`);
  process.exit(1);
}
console.log(`versions: ok (${changed.size} extension(s) changed)`);
