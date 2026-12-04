/**
 * `lib/app-ui-tree.ts`: parse an ECP `/query/app-ui` tree without a DOM and evaluate `app-ui-node`
 * wait / if conditions against it. Run: `npm test -w roku-dev-studio-api`.
 */

import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';

const { parseAppUiXml, findAppUiNode, evaluateAppUiNodeCondition, condenseAppUiNodes, formatAppUiTreeText, appUiReadiness } =
  require('../lib/app-ui-tree');

// Shape recorded from a Streaming Stick 4K on OS 16 (two-cowboys example), trimmed.
const XML = `<app-ui><status>OK</status><topscreen>
  <plugin id="dev" name="Two Cowboys Demo (development)" />
  <screen type="SGScreen" focused="true">
    <TwoCowboysScene extends="Scene" focused="true" focusable="true" bounds="{0, 0, 1920, 1080}">
      <Sun children="1" extends="Group" name="sun" translation="{100, 50}" bounds="{100, 50, 200, 200}">
        <Poster bounds="{0, 0, 200, 200}" uri="pkg:/images/sun22-*.webp" loadStatus="3" />
      </Sun>
      <Label name="titleLabel" translation="{560, 100}" text="Howdy &amp; welcome &gt; all" color="#654321ff" />
      <Label name="hiddenLabel" visible="false" text="" />
    </TwoCowboysScene>
  </screen>
</topscreen></app-ui>`;

describe('parseAppUiXml', () => {
  it('builds the tree with depths, decoded attributes and self-closing nodes', () => {
    const root = parseAppUiXml(XML);
    assert.ok(root);
    const title = findAppUiNode(root, { name: 'titleLabel' });
    assert.ok(title);
    assert.equal(title.type, 'Label');
    assert.equal(title.attrs.text, 'Howdy & welcome > all');
    assert.equal(title.depth, 4); // app-ui 0 > topscreen 1 > screen 2 > scene 3 > label 4
    const poster = findAppUiNode(root, { type: 'poster' });
    assert.ok(poster);
    assert.equal(poster.depth, 5);
    assert.equal(findAppUiNode(root, { name: 'nope' }), null);
    assert.equal(parseAppUiXml('<status>ERR</status>'), null);
  });

  it('condenses and formats for agents', () => {
    const root = parseAppUiXml(XML);
    const labels = condenseAppUiNodes(root, { type: 'Label' }, ['name', 'text']);
    assert.deepEqual(labels.map((n: { name?: string }) => n.name), ['titleLabel', 'hiddenLabel']);
    assert.equal('color' in labels[0], false);
    const text = formatAppUiTreeText(root, 2);
    assert.match(text, /^topscreen\n  plugin id=dev /);
    assert.doesNotMatch(text, /TwoCowboysScene/);
  });
});

describe('evaluateAppUiNodeCondition', () => {
  const ev = (cond: Record<string, unknown>) => evaluateAppUiNodeCondition(cond, XML);

  it('compares attributes with the RALE operators', () => {
    assert.equal(ev({ node: 'titleLabel', attribute: 'text', operator: 'beginsWith', value: 'howdy', caseInsensitive: true }).pass, true);
    assert.equal(ev({ node: 'titleLabel', attribute: 'text', operator: 'is', value: 'Howdy' }).pass, false);
    assert.equal(ev({ type: 'Poster', attribute: 'loadStatus', operator: 'is', value: 3 }).pass, true);
  });

  it('defaults visible / focused when the attribute is not printed', () => {
    assert.equal(ev({ node: 'titleLabel', attribute: 'visible', operator: 'is', value: 'true' }).pass, true);
    assert.equal(ev({ node: 'hiddenLabel', attribute: 'visible', operator: 'is', value: 'false' }).pass, true);
    assert.equal(ev({ node: 'titleLabel', attribute: 'focused', operator: 'is', value: 'false' }).pass, true);
    assert.equal(ev({ type: 'TwoCowboysScene', attribute: 'focused', operator: 'is', value: 'true' }).pass, true);
  });

  it('a missing node only satisfies `exists` checks', () => {
    const gone = ev({ node: 'spinner', attribute: 'exists', operator: 'is', value: 'false' });
    assert.equal(gone.found, false);
    assert.equal(gone.pass, true);
    assert.equal(ev({ node: 'spinner', attribute: 'text', operator: 'hasNoValue' }).pass, false);
    assert.equal(ev({ node: 'titleLabel', attribute: 'exists', operator: 'is', value: 'true' }).pass, true);
  });

  it('rejects malformed conditions and non-app-ui responses', () => {
    assert.equal(ev({ attribute: 'text', operator: 'is', value: 'x' }).ok, false); // no node / type
    assert.equal(ev({ node: 'a', attribute: 'nope', operator: 'is', value: 'x' }).ok, false);
    assert.equal(ev({ node: 'a', attribute: 'text', operator: 'is' }).ok, false); // value required
    assert.equal(evaluateAppUiNodeCondition({ node: 'a', attribute: 'exists', operator: 'is', value: 'true' }, '<x/>').ok, false);
  });
});

describe('appUiReadiness', () => {
  const root = parseAppUiXml(XML);

  it('is ready once the scene has children, and reports the foreground app', () => {
    const r = appUiReadiness(root);
    assert.equal(r.ready, true);
    assert.equal(r.rendered, true);
    assert.equal(r.appId, 'dev');
    assert.equal(r.nodeCount, 8); // topscreen, plugin, screen, scene, sun, poster, two labels
    assert.equal(r.matched, undefined);
    assert.equal(appUiReadiness(root, 'dev').ready, true);
  });

  it('another app in front is rendered but not ready', () => {
    const r = appUiReadiness(root, '837');
    assert.equal(r.rendered, true);
    assert.equal(r.ready, false);
    assert.equal(r.appId, 'dev');
  });

  it('an empty scene is not ready', () => {
    const empty = parseAppUiXml(
      '<app-ui><status>OK</status><topscreen><plugin id="dev" /><screen type="SGScreen"><MainScene extends="Scene" /></screen></topscreen></app-ui>'
    );
    const r = appUiReadiness(empty, 'dev');
    assert.equal(r.rendered, false);
    assert.equal(r.ready, false);
    assert.equal(r.appId, 'dev');
  });

  it('a node filter waits for that node instead', () => {
    assert.equal(appUiReadiness(root, 'dev', { name: 'titleLabel' }).ready, true);
    assert.equal(appUiReadiness(root, 'dev', { name: 'titleLabel' }).matched, 1);
    assert.equal(appUiReadiness(root, 'dev', { type: 'Video' }).ready, false);
    assert.equal(appUiReadiness(root, 'dev', { type: 'Video' }).matched, 0);
  });
});
