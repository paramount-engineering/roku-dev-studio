/**
 * Every IPC channel a preload invokes or sends must be handled in main — a renderer call on a channel nobody
 * registered typechecks clean and fails only at runtime ("No handler registered for …"). Scans every
 * `*preload*.ts` for `ipcRenderer.invoke / send / sendSync(IPC.X)` and requires `IPC.X` (or its literal channel
 * string) to appear in main.ts or main/**. `npm run verify:ipc-channels`.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { IPC } from '../shared/ipc/channels';

const appDir = path.resolve(__dirname, '..');
const walk = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []
  );
const preloads = fs.readdirSync(appDir).filter((f) => /preload.*\.ts$/.test(f)).map((f) => path.join(appDir, f));
const mainSrc = [path.join(appDir, 'main.ts'), ...walk(path.join(appDir, 'main'))].map((f) => fs.readFileSync(f, 'utf8')).join('\n');

const used = new Set<string>();
for (const f of preloads) {
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/ipcRenderer\.(?:invoke|send|sendSync)\(\s*IPC\.(\w+)/g)) used.add(m[1]!);
}
assert.ok(used.size > 100, `expected the preloads to use many channels, saw ${used.size}`);

const channels = IPC as Record<string, string>;
const missing = [...used].sort().filter((name) => {
  assert.ok(channels[name], `IPC.${name} is used in a preload but not defined in shared/ipc/channels.ts`);
  const literal = channels[name]!;
  return !new RegExp(`IPC\\.${name}\\b`).test(mainSrc) && !mainSrc.includes(`'${literal}'`) && !mainSrc.includes(`"${literal}"`);
});
assert.deepEqual(missing, [], `preload channels with no main-process handler: ${missing.join(', ')}`);
console.log(`verify-ipc-channels: OK (${used.size} preload channels across ${preloads.length} preload files all handled in main)`);
