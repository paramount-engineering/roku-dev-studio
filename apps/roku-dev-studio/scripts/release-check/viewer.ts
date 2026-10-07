/**
 * The single self-contained viewer written to reports/index.html by report.ts. Vanilla HTML/CSS/JS, no
 * network: data arrives via <script> tags (reports/index.js, <run>/report.js, <run>/screencast/frames.js)
 * because fetch() is blocked over file:// — the same mechanism works when served over http.
 *
 * String.raw so the viewer's own regex/JS escapes survive; the body must not contain a backtick or "${".
 * Tests drive the pure render path through window.__rdsViewer.
 */
export const VIEWER_HTML: string = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Roku Dev Studio · release checks</title>
<style>
  :root { --bg: #0f1115; --panel: #171a21; --line: #262b36; --fg: #d7dbe3; --dim: #8b93a5; --link: #7fb2ff;
          --pass: #2f9e63; --fail: #d9534f; --skip: #8a8f9c; --untestable: #b8862b; --blocker: #d9534f; --major: #e0a03a; --minor: #6d7fa3; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 13px/1.45 -apple-system, system-ui, "Segoe UI", sans-serif; }
  a { color: var(--link); text-decoration: none; } a:hover { text-decoration: underline; }
  code, pre, .mono { font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
  header { display: flex; flex-wrap: wrap; gap: 12px 18px; align-items: center; padding: 10px 16px; background: var(--panel); border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 2; }
  header h1 { font-size: 15px; margin: 0 6px 0 0; font-weight: 600; }
  header label { display: flex; gap: 6px; align-items: center; color: var(--dim); }
  select { background: #0c0e12; color: var(--fg); border: 1px solid var(--line); border-radius: 4px; padding: 4px 6px; font: inherit; max-width: 60vw; }
  #generated { margin-left: auto; color: var(--dim); font-size: 12px; }
  main { padding: 14px 16px 40px; max-width: 1400px; margin: 0 auto; }
  section { margin: 0 0 22px; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: var(--dim); margin: 0 0 8px; font-weight: 600; }
  .empty { color: var(--dim); font-style: italic; }
  dl.meta { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; margin: 0; background: var(--panel); border: 1px solid var(--line); border-radius: 6px; padding: 10px 12px; }
  dl.meta dt { color: var(--dim); } dl.meta dd { margin: 0; overflow-wrap: anywhere; }
  .totals { display: inline-flex; gap: 6px; margin-left: 4px; }
  .badge { display: inline-block; padding: 1px 7px; border-radius: 10px; font-size: 11px; font-weight: 600; color: #fff; text-transform: uppercase; letter-spacing: .03em; }
  .badge.pass { background: var(--pass); } .badge.fail { background: var(--fail); } .badge.skip { background: var(--skip); } .badge.untestable { background: var(--untestable); }
  .sev { font-size: 11px; font-weight: 600; text-transform: uppercase; }
  .sev.blocker { color: var(--blocker); } .sev.major { color: var(--major); } .sev.minor { color: var(--minor); }
  table.results { width: 100%; border-collapse: collapse; background: var(--panel); border: 1px solid var(--line); border-radius: 6px; overflow: hidden; }
  table.results th, table.results td { text-align: left; padding: 6px 10px; border-top: 1px solid var(--line); vertical-align: top; }
  table.results th { color: var(--dim); font-weight: 600; font-size: 12px; border-top: 0; }
  tr.row { cursor: pointer; } tr.row:hover td { background: #1c2029; }
  tr.row.fail td:first-child { box-shadow: inset 3px 0 0 var(--fail); }
  tr.row .title { color: var(--dim); font-size: 12px; }
  tr.detail td { background: #0c0e12; padding: 10px 14px 14px; }
  tr.detail[hidden] { display: none; }
  .reason { overflow-wrap: anywhere; }
  .num { white-space: nowrap; font-variant-numeric: tabular-nums; }
  details summary { cursor: pointer; color: var(--dim); }
  pre.json { margin: 6px 0 0; padding: 8px 10px; background: #0a0c10; border: 1px solid var(--line); border-radius: 4px; max-height: 420px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
  .detail-shot { margin-top: 10px; } .detail-shot img { max-width: 100%; max-height: 520px; border: 1px solid var(--line); border-radius: 4px; background: #000; }
  .strip { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 6px; }
  .strip figure { margin: 0; flex: 0 0 auto; width: 320px; }
  .strip img { width: 320px; height: 200px; object-fit: contain; background: #000; border: 1px solid var(--line); border-radius: 4px; display: block; }
  .strip figcaption { color: var(--dim); font-size: 11px; margin-top: 3px; overflow-wrap: anywhere; }
  .player { background: var(--panel); border: 1px solid var(--line); border-radius: 6px; padding: 10px; }
  .player img { display: block; width: 100%; max-height: 62vh; object-fit: contain; background: #000; border-radius: 4px; }
  .bar { display: flex; gap: 10px; align-items: center; margin-top: 8px; flex-wrap: wrap; }
  .bar input[type=range] { flex: 1; min-width: 200px; }
  button { background: #222733; color: var(--fg); border: 1px solid var(--line); border-radius: 4px; padding: 4px 10px; font: inherit; cursor: pointer; }
  button:hover { background: #2b3140; } button.current { border-color: var(--link); color: var(--link); }
  .checks { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
  .checks button { font-size: 12px; padding: 2px 8px; }
  .checks button.fail { border-color: var(--fail); } .checks button.pass { border-color: var(--pass); }
  video { width: 100%; max-height: 62vh; background: #000; border-radius: 4px; }
  .note { color: var(--dim); font-size: 12px; margin: 6px 0 0; }
  ul.files { margin: 0; padding-left: 18px; } ul.files li { margin: 2px 0; }
  .dirty { color: var(--major); }
</style>
</head>
<body>
<header>
  <h1>Release checks</h1>
  <label>Platform <select id="platform"></select></label>
  <label>Run <select id="run"></select></label>
  <span id="generated"></span>
</header>
<main id="main"><p class="empty">No runs yet — run <code>npm run release:check</code>.</p></main>
<script src="index.js"></script>
<script>
(function () {
  var data = window.RDS_REPORTS || { platforms: {} };
  var ORDER = ['mac', 'win', 'linux'];
  var platforms = ORDER.filter(function (p) { return (data.platforms[p] || []).length; })
    .concat(Object.keys(data.platforms).filter(function (p) { return ORDER.indexOf(p) < 0 && data.platforms[p].length; }));
  var platformSel = document.getElementById('platform'), runSel = document.getElementById('run'), main = document.getElementById('main');
  var current = { platform: null, runId: null };
  var player = null;

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'onclick') n.onclick = v; else if (k === 'text') n.textContent = String(v); else n.setAttribute(k, v === true ? '' : String(v));
    });
    (kids || []).forEach(function (c) { if (c != null) n.append(c); });
    return n;
  }
  function fmtDate(iso) { var d = new Date(iso); return isNaN(d) ? String(iso) : d.toLocaleString(); }
  function fmtMs(ms) { if (!isFinite(ms)) return 'n/a'; return ms >= 1000 ? (ms / 1000).toFixed(1) + 's' : Math.round(ms) + 'ms'; }
  function badge(status) { return el('span', { class: 'badge ' + status, text: status }); }
  function runLabel(r) {
    var s = r.summary || {};
    return fmtDate(r.startedAt) + ' · ' + (s.pass || 0) + '/' + (s.fail || 0) + '/' + (s.skip || 0) + ' · exit ' + r.exitCode + ' · ' + (r.artifactSource || 'unknown');
  }
  // Runs before 20260924T180020Z recorded absolute host paths; strip everything up to and including /<runId>/.
  function inRun(dir, p) {
    var id = dir.split('/')[1], i = p.indexOf('/' + id + '/');
    return dir + '/' + (i < 0 ? p : p.slice(i + id.length + 2));
  }
  function screenshotsOf(ev, out) {
    out = out || [];
    if (Array.isArray(ev)) { ev.forEach(function (v) { screenshotsOf(v, out); }); return out; }
    if (!ev || typeof ev !== 'object') return out;
    Object.keys(ev).forEach(function (k) {
      var v = ev[k];
      if (k === 'screenshot' && typeof v === 'string' && /\.png$/i.test(v)) { if (out.indexOf(v) < 0) out.push(v); }
      else if (v && typeof v === 'object') screenshotsOf(v, out);
    });
    return out;
  }

  function fillPlatforms() {
    platformSel.innerHTML = '';
    platforms.forEach(function (p) { platformSel.append(el('option', { value: p, text: p + ' (' + data.platforms[p].length + ')' })); });
    document.getElementById('generated').textContent = data.generatedAt ? 'index built ' + fmtDate(data.generatedAt) : '';
  }
  function fillRuns(platform) {
    runSel.innerHTML = '';
    (data.platforms[platform] || []).forEach(function (r) { runSel.append(el('option', { value: r.runId, text: runLabel(r) })); });
    runSel.dataset.platform = platform;
  }

  function loadScript(id, src, global, cb) {
    var old = document.getElementById(id);
    if (old) old.remove();
    delete window[global];
    var s = document.createElement('script');
    s.id = id; s.src = src;
    s.onload = function () { cb(window[global] || null); };
    s.onerror = function () { cb(null); };
    document.body.appendChild(s);
  }

  function selectRun(platform, runId) {
    var runs = data.platforms[platform] || [];
    if (!runs.length) return null;
    var run = runs.filter(function (r) { return r.runId === runId; })[0] || runs[0];
    platformSel.value = platform;
    if (runSel.dataset.platform !== platform) fillRuns(platform);
    runSel.value = run.runId;
    current = { platform: platform, runId: run.runId };
    if (location.hash !== '#' + platform + '/' + run.runId) location.hash = platform + '/' + run.runId;
    stopPlayer();
    main.innerHTML = '';
    main.append(el('p', { class: 'empty', text: 'Loading ' + run.dir + '…' }));
    loadScript('rds-report', run.dir + '/report.js', 'RDS_REPORT', function (report) {
      if (current.runId !== run.runId) return;
      // A detached in-flight script from the previous pick can still land in the same global; re-request once it has.
      if (report && report.runId !== run.runId) { selectRun(platform, run.runId); return; }
      if (!report) {
        main.innerHTML = '';
        main.append(el('p', { class: 'empty', text: 'No data: ' + run.dir + '/report.js could not be loaded (run npm run release:check -- --reindex).' }));
        return;
      }
      renderReport(report, run.dir);
      if (report.files && report.files.screencast) {
        loadScript('rds-frames', run.dir + '/screencast/frames.js', 'RDS_FRAMES', function (frames) {
          if (current.runId === run.runId) renderScreencast(frames, run.dir);
        });
      }
    });
    return run;
  }

  function renderReport(report, dir) {
    var a = report.artifact || {}, s = report.summary || {}, g = report.git || {}, h = report.host || {}, t = report.target || {};
    main.innerHTML = '';
    var meta = el('dl', { class: 'meta' });
    function row(k, v) { meta.append(el('dt', { text: k })); meta.append(typeof v === 'string' ? el('dd', { text: v }) : el('dd', {}, [v])); }
    row('Run', report.platform + ' · ' + report.runId);
    row('Target', (t.description || '?') + ' · fidelity ' + (t.fidelity || '?'));
    row('Artifact', el('span', {}, [el('code', { text: a.path || '(none)' }), ' · sha ', el('code', { text: a.sha256 ? a.sha256.slice(0, 12) : 'n/a' }), ' · source ', el('code', { text: a.source || 'unknown' })]));
    row('App', 'version ' + ((report.app || {}).version || 'unknown'));
    row('Git', el('span', {}, [el('code', { text: g.commit ? g.commit.slice(0, 10) : 'unknown' }), g.dirty === true ? el('span', { class: 'dirty', text: ' (dirty)' }) : g.dirty === false ? ' (clean)' : null]));
    row('Host', (h.os || '') + ' ' + (h.arch || '') + ' · node ' + (h.node || ''));
    row('Wall time', fmtDate(report.startedAt) + ' → ' + fmtDate(report.finishedAt) + ' (' + fmtMs(Date.parse(report.finishedAt) - Date.parse(report.startedAt)) + ')');
    row('Result', el('span', {}, ['exit ' + s.exitCode, el('span', { class: 'totals' }, [
      el('span', { class: 'badge pass', text: (s.pass || 0) + ' pass' }), el('span', { class: 'badge fail', text: (s.fail || 0) + ' fail' }),
      el('span', { class: 'badge skip', text: (s.skip || 0) + ' skip' }), s.untestable ? el('span', { class: 'badge untestable', text: s.untestable + ' untestable' }) : null])]));
    main.append(el('section', { id: 'run-header' }, [meta]));

    var SEV = { blocker: 0, major: 1, minor: 2 };
    var results = (report.results || []).slice();
    var fails = results.filter(function (r) { return r.status === 'fail'; }).sort(function (x, y) { return (SEV[x.severity] || 0) - (SEV[y.severity] || 0); });
    var rest = results.filter(function (r) { return r.status !== 'fail'; });
    var table = el('table', { class: 'results' }, [el('thead', {}, [el('tr', {}, ['ID', 'Status', 'Severity', 'How', 'Duration', 'Reason'].map(function (x) { return el('th', { text: x }); }))])]);
    var tbody = el('tbody');
    fails.concat(rest).forEach(function (r) {
      var shots = screenshotsOf(r.evidence);
      var detail = el('tr', { class: 'detail', hidden: r.status !== 'fail' }, [el('td', { colspan: 6 }, [
        el('details', { open: true }, [el('summary', { text: 'Evidence' }), el('pre', { class: 'json', text: JSON.stringify(r.evidence || {}, null, 2) })]),
        typeof (r.evidence || {}).screenshot === 'string' ? el('div', { class: 'detail-shot' }, [el('a', { href: inRun(dir, r.evidence.screenshot), target: '_blank' }, [el('img', { src: inRun(dir, r.evidence.screenshot), alt: r.id, loading: 'lazy' })])]) : null,
        shots.length > 1 ? el('p', { class: 'note', text: 'Screenshots: ' + shots.join(', ') }) : null])]);
      var row = el('tr', { class: 'row ' + r.status, onclick: function () { detail.hidden = !detail.hidden; } }, [
        el('td', {}, [el('div', { class: 'mono', text: r.id }), el('div', { class: 'title', text: r.title || '' })]),
        el('td', {}, [badge(r.status)]),
        el('td', {}, [el('span', { class: 'sev ' + r.severity, text: r.severity })]),
        el('td', { text: r.how || '' }),
        el('td', { class: 'num', text: fmtMs(r.duration_ms) }),
        el('td', { class: 'reason', text: r.reason || (r.status === 'pass' && (r.evidence || {}).actual !== undefined ? (typeof r.evidence.actual === 'string' ? r.evidence.actual : JSON.stringify(r.evidence.actual)) : '') })]);
      tbody.append(row, detail);
    });
    table.append(tbody);
    main.append(el('section', { id: 'results' }, [el('h2', { text: 'Results (' + results.length + ', failures first)' }), results.length ? table : el('p', { class: 'empty', text: 'No checks ran.' })]));

    var all = [];
    results.forEach(function (r) { screenshotsOf(r.evidence).forEach(function (p) { all.push({ id: r.id, file: p }); }); });
    main.append(el('section', { id: 'shots' }, [el('h2', { text: 'Screenshots (' + all.length + ')' }),
      all.length ? el('div', { class: 'strip' }, all.map(function (x) {
        return el('figure', {}, [el('a', { href: inRun(dir, x.file), target: '_blank' }, [el('img', { src: inRun(dir, x.file), alt: x.file, loading: 'lazy' })]), el('figcaption', { text: x.id + ' · ' + x.file })]);
      })) : el('p', { class: 'empty', text: 'None.' })]));

    var f = report.files || {};
    main.append(el('section', { id: 'screencast' }, [el('h2', { text: 'Screencast' }), el('p', { class: 'empty', text: f.screencast ? 'Loading frames…' : 'Not recorded.' })]));

    var v = f.desktopVideo;
    main.append(el('section', { id: 'video' }, [el('h2', { text: 'Desktop video' }), v
      ? el('div', {}, [el('video', { controls: true, preload: 'metadata', src: dir + '/' + v.path }),
          el('p', { class: 'note' }, ['Recording started ', el('code', { text: v.startedAt }), ' — offset into the video = check started_at − that instant. Browsers may not play .mkv inline; ', el('a', { href: dir + '/' + v.path, download: true, text: 'download ' + v.path }), '.'])])
      : el('p', { class: 'empty', text: 'Not recorded.' })]));

    var links = [['summary.md', 'summary.md'], ['run.log', f.runLog || 'run.log'], ['app.log', f.appLog], ['chromium.log', f.chromiumLog], ['report.json', 'report.json']]
      .filter(function (x) { return x[1]; });
    main.append(el('section', { id: 'files' }, [el('h2', { text: 'Files' }), el('ul', { class: 'files' }, links.map(function (x) {
      return el('li', {}, [el('a', { href: inRun(dir, x[1]), target: '_blank', text: x[0] }), ' ', el('span', { class: 'note', text: inRun(dir, x[1]) })]);
    }))]));
  }

  function stopPlayer() { if (player) { player.stop(); player = null; } }

  function renderScreencast(frames, dir) {
    var sec = document.getElementById('screencast');
    if (!sec) return;
    sec.innerHTML = '';
    sec.append(el('h2', { text: 'Screencast' }));
    var list = Array.isArray(frames) ? frames : (frames && frames.frames) || [];
    if (!list.length) { sec.append(el('p', { class: 'empty', text: 'No frames: ' + dir + '/screencast/frames.js could not be loaded.' })); return; }
    var checks = (frames && frames.checks) || [];
    var img = el('img', { alt: 'screencast frame' });
    var play = el('button', { text: 'Play' });
    var seek = el('input', { type: 'range', min: 0, max: list.length - 1, value: 0 });
    var info = el('span', { class: 'mono' });
    var checkEl = el('span', { class: 'mono' });
    var buttons = el('div', { class: 'checks' });
    var t0 = list[0].t, i = 0, timer = null;
    function checkAt(t) { var c = null; checks.forEach(function (x) { if (x.start <= t) c = x; }); return c; }
    function show(n) {
      i = Math.max(0, Math.min(list.length - 1, n));
      img.src = dir + '/screencast/' + list[i].file;
      seek.value = i;
      var c = checkAt(list[i].t);
      info.textContent = (i + 1) + ' / ' + list.length + ' · +' + ((list[i].t - t0) / 1000).toFixed(2) + 's · ' + new Date(list[i].t).toLocaleTimeString();
      checkEl.textContent = c ? c.id + ' (' + c.status + ')' : '—';
      Array.prototype.forEach.call(buttons.children, function (b) { b.classList.toggle('current', !!c && b.dataset.id === c.id); });
    }
    function step() {
      if (i >= list.length - 1) return stop();
      var gap = Math.min(2000, Math.max(0, list[i + 1].t - list[i].t));
      timer = setTimeout(function () { show(i + 1); step(); }, gap);
    }
    function start() { if (timer) return; if (i >= list.length - 1) show(0); play.textContent = 'Pause'; step(); }
    function stop() { clearTimeout(timer); timer = null; play.textContent = 'Play'; }
    play.onclick = function () { timer ? stop() : start(); };
    seek.oninput = function () { stop(); show(Number(seek.value)); };
    checks.forEach(function (c) {
      var first = -1;
      list.some(function (f, k) { if (f.t >= c.start) { first = k; return true; } return false; });
      buttons.append(el('button', { class: c.status, 'data-id': c.id, text: c.id + ' ' + c.status, title: new Date(c.start).toISOString() + ' → ' + new Date(c.end).toISOString(),
        onclick: function () { stop(); show(first < 0 ? list.length - 1 : first); } }));
    });
    sec.append(el('div', { class: 'player' }, [img,
      el('div', { class: 'bar' }, [play, seek, info, el('span', { class: 'note', text: 'check:' }), checkEl]),
      buttons,
      el('p', { class: 'note', text: list.length + ' frame(s) at real pace (gaps clamped to 2 s) · ←/→ step, space plays · ' + dir + '/screencast/frames.json' })]));
    player = { stop: stop, prev: function () { stop(); show(i - 1); }, next: function () { stop(); show(i + 1); }, toggle: function () { play.click(); }, index: function () { return i; } };
    show(0);
  }

  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (!player || /^(INPUT|SELECT|TEXTAREA)$/.test(tag)) return;
    if (e.key === 'ArrowLeft') player.prev();
    else if (e.key === 'ArrowRight') player.next();
    else if (e.key === ' ' && tag !== 'BUTTON') { e.preventDefault(); player.toggle(); }
  });
  platformSel.onchange = function () { selectRun(platformSel.value); };
  runSel.onchange = function () { selectRun(platformSel.value, runSel.value); };
  window.addEventListener('hashchange', function () { var h = location.hash.slice(1).split('/'); if (h[0] && (h[0] !== current.platform || h[1] !== current.runId)) selectRun(h[0], h[1]); });

  window.__rdsViewer = { selectRun: selectRun, renderReport: renderReport, renderScreencast: renderScreencast, runLabel: runLabel, platforms: platforms };
  fillPlatforms();
  if (platforms.length) {
    var h = location.hash.slice(1).split('/');
    selectRun(platforms.indexOf(h[0]) >= 0 ? h[0] : platforms[0], h[1]);
  }
})();
</script>
</body>
</html>
`;
