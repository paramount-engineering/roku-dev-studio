/**
 * Pins the Application Packager's file naming: the default `<Name>_<version>.pkg` (shared/package-file-name.ts,
 * also what MCP `create_package` uses) and the on-disk target (main/ipc/package-out-file.ts): no path parts,
 * `.pkg` exactly once, and ` (2)`, ` (3)`, … instead of overwriting. `npm run verify:packager-names`.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { defaultPackageFileName } from '../shared/package-file-name';
import { packageOutFile } from '../main/ipc/package-out-file';

assert.equal(defaultPackageFileName('Roku Dev Studio Showcase', '1.2.0'), 'Roku-Dev-Studio-Showcase_1.2.0.pkg');
assert.equal(defaultPackageFileName('Avia-Roku Reference App', ''), 'Avia-Roku-Reference-App.pkg', 'no version → no underscore');
assert.equal(defaultPackageFileName('  ***  ', '1'), 'app_1.pkg', 'nothing usable in the name falls back to app');
assert.equal(defaultPackageFileName('Café TV', '2'), 'Cafe-TV_2.pkg', 'accents fold to ASCII');

const dir = path.join(path.sep, 'tmp', 'pk');
const taken = new Set<string>();
const exists = (p: string) => taken.has(p);
assert.equal(packageOutFile(dir, 'my-app_1.0.pkg', exists), path.join(dir, 'my-app_1.0.pkg'));
assert.equal(packageOutFile(dir, 'my-app_1.0', exists), path.join(dir, 'my-app_1.0.pkg'), '.pkg added when missing');
assert.equal(packageOutFile(dir, 'MY-APP.PKG', exists), path.join(dir, 'MY-APP.pkg'), 'extension matched case-insensitively, written once');
assert.equal(packageOutFile(dir, '../../etc/evil.pkg', exists), path.join(dir, 'evil.pkg'), 'path parts are dropped — the file stays in the folder');
assert.equal(packageOutFile(dir, '   ', exists), path.join(dir, 'app.pkg'), 'blank name falls back to app');
taken.add(path.join(dir, 'my-app_1.0.pkg'));
assert.equal(packageOutFile(dir, 'my-app_1.0.pkg', exists), path.join(dir, 'my-app_1.0 (2).pkg'), 'never overwrites');
taken.add(path.join(dir, 'my-app_1.0 (2).pkg'));
assert.equal(packageOutFile(dir, 'my-app_1.0.pkg', exists), path.join(dir, 'my-app_1.0 (3).pkg'));

console.log('verify-packager-names: OK');
