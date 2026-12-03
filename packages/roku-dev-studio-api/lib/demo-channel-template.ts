/**
 * Build the "Roku Dev Studio Showcase" demo channel into a sideloadable
 * .zip on disk.
 *
 * Unlike BrightScript Fiddle (`bs-fiddle-template.ts`), this channel is
 * static — no per-run templating, no user code injected. The BrightScript
 * Showcase is a 1:1 copy of `roku-components/demo/` (copied into
 * `dist/roku-components/demo/` by `build.mjs`). The TypeScript (RSG 2.0)
 * Showcase TS is the SAME tree with the `<ShowcaseShelf>` anchor mounted in
 * the scene and `roku-components/demo/dist-ts/bundle/` laid over it — only
 * what the rk build adds (manifest, compiled bundle, rsg-tween-shim). The
 * BrightScript lives once; both apps are composed here at install time.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const archiver = require('archiver');

export type DemoApp = 'brs' | 'ts';

export interface BuildDemoZipOpts {
  /** Optional override for the temp directory (defaults to OS temp). */
  tmpDir?: string;
  /** Which bundled demo: the BrightScript Showcase (default) or the TypeScript (RSG 2.0) Showcase TS,
   *  composed from the same tree plus the committed `roku-components/demo/dist-ts/` overlay. */
  app?: DemoApp;
}

export interface BuildDemoZipResult {
  zipPath: string;
}

/**
 * Resolve the directory that holds the static demo channel assets
 * (manifest, source/*, components/*, images/*, data/*).
 *
 * Same repo-source-first, dist-fallback resolution as
 * `bs-fiddle-template.ts`'s `resolveFiddleAssetsDir()` — see that function's
 * doc comment for why. At runtime this file lives at
 * `dist/lib/demo-channel-template.js`, so `__dirname` is `<pkg>/dist/lib`.
 */
function resolveDemoAssetsDir(...segments: string[]): string {
  const rel = segments.length ? segments : ['demo'];
  // <pkg>/dist/lib → up 4 → repo root → roku-components/<…>
  const repoCandidate = path.resolve(__dirname, '..', '..', '..', '..', 'roku-components', ...rel);
  if (fs.existsSync(repoCandidate)) return repoCandidate;
  // <pkg>/dist/lib → up 1 → <pkg>/dist → roku-components/<…>
  const distCandidate = path.resolve(__dirname, '..', 'roku-components', ...rel);
  if (fs.existsSync(distCandidate)) return distCandidate;
  throw new Error(
    `roku-components/${rel.join('/')} assets not found. Expected at ` +
      repoCandidate +
      ' (repo) or ' +
      distCandidate +
      ' (built).'
  );
}

function readDemoAssetText(relPath: string): string {
  return fs.readFileSync(path.join(resolveDemoAssetsDir(), relPath), 'utf8');
}

function readDemoAssetBuffer(relPath: string): Buffer {
  return fs.readFileSync(path.join(resolveDemoAssetsDir(), relPath));
}

/** The BrightScript package = these five top-level entries of `roku-components/demo/`; everything else there is the
 * TypeScript project or repo-only. The ONE list: `build.mjs` ships them and `scripts/build-demo-ts.mjs` composes
 * rk's input from them. */
const DEMO_PACKAGE_ENTRIES: ReadonlyArray<string> = ['manifest', 'source', 'components', 'images', 'data'];

/** The full inventory of files packaged into the demo channel zip. Paths are
 * relative to `roku-components/demo/` and mirror the in-zip layout. Deliberately
 * excludes `generate-images.mjs`, `README.md`, and `.DS_Store` — those are
 * repo-only, not part of the channel package. */
const DEMO_ZIP_TEXT_ENTRIES: ReadonlyArray<string> = [
  'manifest',
  'source/main.brs',
  'components/TrackerTask.xml',
  'components/HelperTask.xml',
  'components/HelperTask.brs',
  'components/MainScene.xml',
  'components/MainScene.brs',
  'data/catalog.json'
];

const DEMO_ZIP_BINARY_ENTRIES: ReadonlyArray<string> = [
  'images/channel_icon_hd.png',
  'images/channel_icon_fhd.png',
  'images/channel_icon_wide.png',
  'images/splash.png',
  'images/splash_hd.png'
];

/** `demo/components/MainScene.xml` carries an `rds:ts-anchor` comment where the TypeScript (RSG 2.0) build
 * mounts its `<ShowcaseShelf>` anchor node (`demo/src/components/showcase-shelf.tsx`). The BrightScript
 * Showcase ships the comment as-is; Showcase TS swaps it for the node. This is the ONE place the swap lives —
 * `scripts/build-demo-ts.mjs` applies it to rk's input and `buildDemoZip` to the installed package. */
const TS_ANCHOR_MARKER = /<!--\s*rds:ts-anchor[\s\S]*?-->/;
const TS_ANCHOR_NODE =
  '<!-- TypeScript (RSG 2.0) anchor node — demo/src/components/showcase-shelf.tsx. RenderGrid /\n' +
  '             UpdateFocusHighlight feed it; TriggerTsCrash / AllocateHeap / GetTsState drive its fields. -->\n' +
  '        <ShowcaseShelf id="tsShelf" translation="[1200, 164]" crashNonce="0" allocateMb="0" focusedIndex="0" />';

function applyTsAnchor(mainSceneXml: string): string {
  if (!TS_ANCHOR_MARKER.test(mainSceneXml)) {
    throw new Error('roku-components/demo/components/MainScene.xml has no rds:ts-anchor marker');
  }
  return mainSceneXml.replace(TS_ANCHOR_MARKER, TS_ANCHOR_NODE);
}

async function buildDemoZip({ tmpDir, app = 'brs' }: BuildDemoZipOpts = {}): Promise<BuildDemoZipResult> {
  const baseTmp = tmpDir || os.tmpdir();
  const zipPath = path.join(baseTmp, `rds-demo-${app}-${Date.now()}.zip`);
  // Both apps start from the same BrightScript tree. Showcase TS then mounts the <ShowcaseShelf> anchor in the
  // scene and lays the committed `demo/dist-ts/bundle/` overlay on top: rk's generated manifest,
  // source/compiled/index.js and the rsg-tween-shim component. Its source map stays out of the package.
  const entries = new Map<string, string | Buffer>();
  for (const rel of DEMO_ZIP_TEXT_ENTRIES) entries.set(rel, readDemoAssetText(rel));
  for (const rel of DEMO_ZIP_BINARY_ENTRIES) entries.set(rel, readDemoAssetBuffer(rel));
  if (app === 'ts') {
    entries.set('components/MainScene.xml', applyTsAnchor(readDemoAssetText('components/MainScene.xml')));
    const overlay = resolveDemoAssetsDir('demo', 'dist-ts', 'bundle');
    for (const rel of fs.readdirSync(overlay, { recursive: true }) as string[]) {
      const abs = path.join(overlay, rel);
      if (rel.endsWith('.map') || !fs.statSync(abs).isFile()) continue;
      entries.set(rel.split(path.sep).join('/'), fs.readFileSync(abs));
    }
  }

  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => resolve());
    output.on('error', (err: Error) => reject(err));
    archive.on('warning', (err: Error) => {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') reject(err);
    });
    archive.on('error', (err: Error) => reject(err));

    archive.pipe(output);
    for (const [name, data] of entries) archive.append(data, { name });

    void archive.finalize();
  });

  return { zipPath };
}

module.exports = {
  DEMO_PACKAGE_ENTRIES,
  applyTsAnchor,
  buildDemoZip,
  resolveDemoAssetsDir
};
export { DEMO_PACKAGE_ENTRIES, applyTsAnchor, buildDemoZip, resolveDemoAssetsDir };
