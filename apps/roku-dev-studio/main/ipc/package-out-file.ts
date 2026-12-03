/**
 * Where a package lands: `<fileName>.pkg` inside `folder` — no path parts, `.pkg` exactly once — and a second run with
 * the same name gets ` (2)`, ` (3)`, …, never an overwrite. Used by the Application Packager window and MCP
 * `create_package` (main/ipc/packager-handlers.ts); pinned by scripts/verify-packager-names.ts.
 */
const fs = require('fs');
const path = require('path');

export function packageOutFile(folder: string, fileName: string, exists: (p: string) => boolean = fs.existsSync): string {
  const base = path.basename(fileName).replace(/\.pkg$/i, '').trim() || 'app';
  let out = path.join(folder, `${base}.pkg`);
  for (let n = 2; exists(out); n++) out = path.join(folder, `${base} (${n}).pkg`);
  return out;
}
