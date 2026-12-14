// Where the core checkout is: ASSISTANT_CORE, else ../assistant next to this repo (the layout of the
// development loop, docs/extensions.md in the core). Shared by dev.mjs and check.mjs.
import { existsSync } from 'node:fs';
import path from 'node:path';

export const root = path.resolve(import.meta.dirname, '..');

export function corePath() {
  const dir = path.resolve(process.env.ASSISTANT_CORE ?? path.join(root, '..', 'assistant'));
  if (!existsSync(path.join(dir, 'scripts', 'ext.mjs'))) {
    console.error(`No core checkout at ${dir}: clone github.com/b-niamin/assistant next to this repo, or set ASSISTANT_CORE.`);
    process.exit(1);
  }
  return dir;
}
