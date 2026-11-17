#!/usr/bin/env node
// Rebuild the TypeScript (RSG 2.0) side of the Showcase demo and refresh its committed overlay.
//
//   npm run build:demo-ts          (needs Node >= 24 and pnpm on PATH; works on macOS, Windows and Linux)
//
// roku-components/demo/ is ONE folder: the BrightScript package files (manifest, source/, components/, images/, data/)
// plus the RSG 2.0 project beside them (package.json, roku-config.ts, tsconfig.json, pnpm lockfile, src/). Everything
// here happens in a throwaway OS temp directory: the project files are copied there, pkg/ is composed from the
// BrightScript files with the <ShowcaseShelf> anchor mounted, `pnpm install --frozen-lockfile` pulls the SDK from the
// pnpm store, and `rk dev --no-sideload --no-typecheck` builds. Only what that build ADDS comes back into the repo,
// as roku-components/demo/dist-ts/bundle/ (committed): rk's generated manifest, the compiled bundle + its source
// map and the rsg-tween-shim component. Nothing else touches the workspace. Try Demo App → Showcase TS composes
// the package at install time (buildDemoZip({ app: 'ts' }) = BrightScript files + anchor + this overlay), so the
// BrightScript lives once and RDS itself never depends on the SDK toolchain.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const demo = join(root, 'roku-components', 'demo');
const PROJECT_FILES = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'roku-config.ts', 'tsconfig.json'];
const fail = (msg) => {
  console.error(`[build-demo-ts] ${msg}`);
  process.exit(1);
};

if (Number(process.versions.node.split('.')[0]) < 24) fail(`@roku-sdk/tooling needs Node >= 24 (running ${process.version})`);
// The anchor swap and the BrightScript package entry list belong to the API's demo composer, so rk's input and the
// installed package agree on both.
const template = join(root, 'packages', 'roku-dev-studio-api', 'dist', 'lib', 'demo-channel-template.js');
if (!existsSync(template)) fail(`${template} missing — run: cd packages/roku-dev-studio-api && npm run build`);
const { applyTsAnchor, DEMO_PACKAGE_ENTRIES: PACKAGE_ENTRIES } = createRequire(import.meta.url)(template);

const win = process.platform === 'win32';
const run = (cmd, args, cwd) => {
  const env = { ...process.env, FORCE_COLOR: '0' };
  delete env.ELECTRON_RUN_AS_NODE;
  const r = spawnSync(cmd, args, { cwd, env, stdio: 'inherit', shell: win });
  if (r.error) fail(`${cmd} could not start: ${r.error.message}`);
  if (r.status !== 0) fail(`${cmd} ${args.join(' ')} exited with ${r.status}`);
};
const noJunk = (src) => !/[\\/]\.DS_Store$/.test(src);

const tmp = mkdtempSync(join(tmpdir(), 'rds-demo-ts-'));
console.log(`[build-demo-ts] building in ${tmp}`);
let ok = false;
try {
  // 1. The RSG 2.0 project: sources, config, lockfile.
  for (const f of PROJECT_FILES) cpSync(join(demo, f), join(tmp, f));
  cpSync(join(demo, 'src'), join(tmp, 'src'), { recursive: true, filter: noJunk });

  // 2. pkg/ = rk's static-package input: the BrightScript files with the <ShowcaseShelf> anchor mounted and a
  //    placeholder manifest (roku-config.ts owns the real one).
  const pkg = join(tmp, 'pkg');
  for (const entry of PACKAGE_ENTRIES) cpSync(join(demo, entry), join(pkg, entry), { recursive: true, filter: noJunk });
  const scenePath = join(pkg, 'components', 'MainScene.xml');
  writeFileSync(scenePath, applyTsAnchor(readFileSync(scenePath, 'utf8')));
  writeFileSync(join(pkg, 'manifest'), '# Managed by roku-config.ts manifestEntries at build time.\n');

  // 3. The SDK, from the pnpm store (first run downloads @roku-sdk/* 2.19.x).
  run('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], tmp);
  const toolingPkg = join(tmp, 'node_modules', '@roku-sdk', 'tooling', 'package.json');
  if (!existsSync(toolingPkg)) fail(`pnpm install left no ${toolingPkg}`);
  const rk = join(dirname(toolingPkg), JSON.parse(readFileSync(toolingPkg, 'utf8')).bin?.rk ?? 'bin/rk.mjs');

  // 4. Build.
  run(process.execPath, [rk, 'dev', '--no-sideload', '--no-typecheck'], tmp);
  const pkgDir = join(tmp, 'dist-dev', 'pkg-dir');
  if (!existsSync(join(pkgDir, 'manifest'))) fail(`no manifest in ${pkgDir}`);

  // 5. Overlay = every pkg-dir file that pkg/ does not have, plus the manifest. rk's copies of pkg/ files differ from
  //    the originals only by a sourceMappingURL trailer; anything beyond that would be silently lost at install
  //    time, so it fails the build here instead.
  const out = join(demo, 'dist-ts', 'bundle');
  rmSync(join(demo, 'dist-ts'), { recursive: true, force: true });
  const TRAILER = /\s*(?:'|<!--)\s*\/\/# sourceMappingURL=\S+?\s*(?:-->)?\s*$/;
  const body = (buf) => buf.toString('utf8').replace(TRAILER, '').trimEnd();
  let shipped = 0;
  for (const rel of readdirSync(pkgDir, { recursive: true })) {
    const src = join(pkgDir, rel);
    if (!statSync(src).isFile()) continue;
    const original = join(pkg, rel);
    if (rel !== 'manifest' && existsSync(original)) {
      const built = readFileSync(src);
      const mine = readFileSync(original);
      if (!built.equals(mine) && body(built) !== body(mine)) {
        fail(`rk changed ${rel} beyond a sourceMappingURL trailer — the dist-ts overlay would drop that; compare ${src} with ${original}`);
      }
      continue;
    }
    mkdirSync(dirname(join(out, rel)), { recursive: true });
    cpSync(src, join(out, rel));
    shipped++;
  }
  // The matching source map, beside index.js as in rk's own bundle dir, so RDS's decoder
  // (`<bundleDir>/source/compiled/index.js.map`, bundleDir = demo/dist-ts/bundle) resolves its relative `sources`
  // (`../../../../src/…`) to demo/src/ at the same depth as rk's dist-dev/bundle/.
  const mapSrc = join(tmp, 'dist-dev', 'bundle', 'source', 'compiled', 'index.js.map');
  if (!existsSync(mapSrc)) fail(`${mapSrc} missing`);
  cpSync(mapSrc, join(out, 'source', 'compiled', 'index.js.map'));
  console.log(`[build-demo-ts] wrote ${out}: ${shipped} files + source/compiled/index.js.map`);
  ok = true;
} finally {
  if (ok) rmSync(tmp, { recursive: true, force: true });
  else console.error(`[build-demo-ts] kept ${tmp} for inspection`);
}
