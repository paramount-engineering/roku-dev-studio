/**
 * Check for renderer/components/inspector/rale-expand.ts — click-to-expand `"{object}"` values in the
 * App Connector Response. Pins: the leaf walk records every `{object}` string in JSON.stringify order
 * (so the Nth rendered token is the Nth leaf), field / child / nested-index paths, that the node itself
 * is not expandable, and that a spliced level re-walks with longer paths.
 * `npm run verify:rale-expand`.
 */
import assert from 'node:assert/strict';
import { buildExpansionValue, collectObjectLeaves, expandRaleNode, parseExpandLabel } from '../renderer/components/inspector/rale-expand.js';

const count = (o: unknown): number => JSON.stringify(o).match(/"\{object\}"/g)?.length ?? 0;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const payload: any = {
  command: 'getNodeByName',
  response: {
    childlist: [{ item: { childrencount: 0, id: '', index: 0, subtype: 'Group', type: 'roSGNode', value: '{object}' } }],
    item: { id: 'uvpVideo', subtype: 'UVPVideo', type: 'roSGNode', value: '{object}' },
    layout: { boundingrect: { x: 0 } },
    path: [{ child: 2 }, { child: 1 }],
    fieldlist: { availableAudioTracks: '{object}', state: 'playing', streamInfo: '{object}' }
  }
};
const base = [{ child: 2 }, { child: 1 }];

const leaves = collectObjectLeaves(payload);
assert.equal(leaves.length, count(payload), 'one entry per "{object}" string');
assert.deepEqual(leaves[0]?.path, [...base, { child: 0 }], 'childlist entry expands via {child}');
assert.deepEqual([leaves[0]?.kind, leaves[0]?.label, leaves[0]?.subtype], ['child', '0', 'Group']);
assert.deepEqual([leaves[2]?.kind, leaves[2]?.label], ['field', 'availableAudioTracks']);
assert.equal(leaves[1], null, 'the node itself is not expandable');
assert.deepEqual(leaves[2]?.path, [...base, { field: 'availableAudioTracks' }]);
assert.deepEqual(leaves[3]?.path, [...base, { field: 'streamInfo' }]);

// Array level: becomes a real array whose elements expand by index.
leaves[2]!.set(buildExpansionValue({ id: 'availableAudioTracks', type: 'roArray' }, { '0': '{object}', '1': '{object}' }, undefined));
assert.deepEqual(payload.response.fieldlist.availableAudioTracks, ['{object}', '{object}']);
const afterArray = collectObjectLeaves(payload);
assert.equal(afterArray.length, count(payload));
assert.deepEqual(afterArray[2]?.path, [...base, { field: 'availableAudioTracks' }, { field: 0 }]);
assert.deepEqual(afterArray[3]?.path, [...base, { field: 'availableAudioTracks' }, { field: 1 }]);
assert.equal(afterArray[2]?.label, 'availableAudioTracks[0]');

// AA level under an array element.
afterArray[2]!.set(buildExpansionValue({ id: 0, type: 'roAssociativeArray' }, { Name: 'English', Track: '{object}' }, undefined));
const afterAa = collectObjectLeaves(payload);
assert.deepEqual(afterAa[2]?.path, [...base, { field: 'availableAudioTracks' }, { field: 0 }, { field: 'Track' }]);
assert.equal(afterAa[2]?.label, 'availableAudioTracks[0].Track');

// Node level under a child: its fields expand via {field}, its children via {child}; its own
// `item.value` is dropped so it is not a dead token.
afterAa[0]!.set(
  buildExpansionValue(
    { subtype: 'Group', type: 'roSGNode', value: '{object}' },
    { visible: true, color: '{object}' },
    [{ item: { index: 0, type: 'roSGNode', value: '{object}' } }]
  )
);
const afterNode = collectObjectLeaves(payload);
assert.deepEqual(afterNode[0]?.path, [...base, { child: 0 }, { field: 'color' }]);
assert.deepEqual(afterNode[1]?.path, [...base, { child: 0 }, { child: 0 }]);
assert.deepEqual([afterNode[0]?.kind, afterNode[0]?.label], ['field', 'color']);
assert.deepEqual([afterNode[1]?.kind, afterNode[1]?.label], ['child', '0']);
assert.equal(afterNode.length, count(payload), 'still one entry per "{object}" after node splice');
assert.equal(payload.response.childlist[0].item.value.item.value, undefined);

// A sparse array keeps the object form; a non-node, non-array level is the flat object.
assert.deepEqual(buildExpansionValue({ type: 'roArray' }, { '0': 1, '2': 3 }, undefined), { '0': 1, '2': 3 });
assert.deepEqual(buildExpansionValue({ type: 'roAssociativeArray' }, { a: 1 }, undefined), { a: 1 });

// Label grammar (the Inspector tooltip labels) → field segments relative to the node.
assert.deepEqual(parseExpandLabel('availableAudioTracks'), [{ field: 'availableAudioTracks' }]);
assert.deepEqual(parseExpandLabel('a[0].Track'), [{ field: 'a' }, { field: 0 }, { field: 'Track' }]);
assert.deepEqual(parseExpandLabel('streamInfo.cdn.host'), [{ field: 'streamInfo' }, { field: 'cdn' }, { field: 'host' }]);
for (const bad of ['', 'a[', 'a[x]', '.a', 'a..b', '[0]']) assert.equal(parseExpandLabel(bad), null, `rejects ${JSON.stringify(bad)}`);

void (async () => {
// Agent fan-out against a fake device: one call per label at any depth, nested levels inlined with depth,
// bad labels and device errors reported, the call cap honoured.
const nodePath = [{ child: 2 }, { child: 1 }];
const key = (p: unknown) => JSON.stringify(p);
const device: Record<string, { item: unknown; fieldlist: Record<string, unknown> }> = {
  [key([...nodePath, { field: 'tracks' }])]: { item: { id: 'tracks', type: 'roArray' }, fieldlist: { '0': { item: { id: 0, type: 'roAssociativeArray', value: '{object}' } }, '1': { item: { id: 1, type: 'roAssociativeArray', value: '{object}' } } } },
  [key([...nodePath, { field: 'tracks' }, { field: 0 }])]: { item: { id: 0, type: 'roAssociativeArray' }, fieldlist: { Name: { item: { id: 'Name', type: 'roString', value: 'English' } }, Extra: { item: { id: 'Extra', type: 'roAssociativeArray', value: '{object}' } } } },
  [key([...nodePath, { field: 'tracks' }, { field: 1 }])]: { item: { id: 1, type: 'roAssociativeArray' }, fieldlist: { Name: { item: { id: 'Name', type: 'roString', value: 'Español' } } } },
  [key([...nodePath, { field: 'tracks' }, { field: 0 }, { field: 'Extra' }])]: { item: { id: 'Extra', type: 'roAssociativeArray' }, fieldlist: { deep: { item: { id: 'deep', type: 'roInt', value: '7' } } } },
  [key([...nodePath, { field: 'info' }])]: { item: { id: 'info', type: 'roAssociativeArray' }, fieldlist: { bitrate: { item: { id: 'bitrate', type: 'roInt', value: '128000' } } } }
};
const calls: string[] = [];
const fetchLevel = async (p: unknown) => { calls.push(key(p)); const level = device[key(p)]; return level ? { level } : { error: 'Invalid Path' }; };

const flat = await expandRaleNode(fetchLevel, nodePath, ['tracks', 'tracks[1]', 'info', 'missing', 'bad['], { depth: 0 });
assert.deepEqual(flat.expanded.tracks, ['{object}', '{object}'], 'depth 0 leaves nested levels collapsed');
assert.deepEqual(flat.expanded['tracks[1]'], { Name: 'Español' }, 'a deep label is a single direct call');
assert.deepEqual(flat.expanded.info, { bitrate: 128000 });
assert.equal(flat.errors.missing, 'Invalid Path');
assert.match(flat.errors['bad['], /Not a field label/);
assert.equal(flat.calls, 4, 'one device call per valid label');
assert.equal(flat.truncated, false);

calls.length = 0;
const deep = await expandRaleNode(fetchLevel, nodePath, ['tracks'], { depth: 2 });
assert.deepEqual(deep.expanded.tracks, [{ Name: 'English', Extra: { deep: 7 } }, { Name: 'Español' }], 'depth 2 inlines two nested levels');
assert.equal(deep.calls, 4);

const capped = await expandRaleNode(fetchLevel, nodePath, ['tracks'], { depth: 2, maxCalls: 2 });
assert.equal(capped.truncated, true);
assert.equal(capped.calls, 2);
assert.deepEqual(capped.expanded.tracks, [{ Name: 'English', Extra: '{object}' }, '{object}'], 'cap stops breadth-first, keeping what was fetched');
})().then(() => console.log('verify-rale-expand: ok'), (e) => { console.error(e); process.exit(1); });
