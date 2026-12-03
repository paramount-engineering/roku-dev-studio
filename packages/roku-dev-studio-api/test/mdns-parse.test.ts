/**
 * `parseMdnsResponse` (`lib/mdns-listener.ts`): a Roku's `_display._tcp.local` announcement (PTR + SRV + TXT +
 * A, names compressed) becomes one sighting with ip, serial (A-record host label), name and model; TTL 0 is a
 * goodbye; queries, other vendors' services and junk yield nothing. Run: `npm test -w roku-dev-studio-api`.
 */
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';

const { parseMdnsResponse } = require('../lib/mdns-listener');

type Rec = { name: string; type: number; ttl: number; data: (w: Writer) => void };

/** Tiny mDNS encoder with real name compression (suffix pointers), so the parser's pointer path is exercised. */
class Writer {
  bytes: number[] = [];
  names = new Map<string, number>();
  u8(v: number) { this.bytes.push(v & 0xff); }
  u16(v: number) { this.u8(v >> 8); this.u8(v); }
  u32(v: number) { this.u16(v >>> 16); this.u16(v & 0xffff); }
  name(n: string) {
    const labels = n.split('.');
    for (let i = 0; i < labels.length; i++) {
      const suffix = labels.slice(i).join('.');
      const at = this.names.get(suffix);
      if (at !== undefined) { this.u16(0xc000 | at); return; }
      this.names.set(suffix, this.bytes.length);
      this.u8(labels[i].length);
      for (const c of Buffer.from(labels[i], 'utf8')) this.u8(c);
    }
    this.u8(0);
  }
  txt(entries: string[]) { for (const e of entries) { this.u8(e.length); for (const c of Buffer.from(e)) this.u8(c); } }
}

function response(records: Rec[], flags = 0x8400): Buffer {
  const w = new Writer();
  w.u16(0); w.u16(flags); w.u16(0); w.u16(records.length); w.u16(0); w.u16(0);
  for (const r of records) {
    w.name(r.name); w.u16(r.type); w.u16(0x8001); w.u32(r.ttl);
    const lenAt = w.bytes.length; w.u16(0);
    r.data(w);
    const len = w.bytes.length - lenAt - 2;
    w.bytes[lenAt] = len >> 8; w.bytes[lenAt + 1] = len & 0xff;
  }
  return Buffer.from(w.bytes);
}

const roku = (ttl: number): Rec[] => [
  { name: '_display._tcp.local', type: 12, ttl, data: (w) => w.name('Roku Express._display._tcp.local') },
  { name: 'Roku Express._display._tcp.local', type: 33, ttl, data: (w) => { w.u16(0); w.u16(0); w.u16(8060); w.name('X00400Y65N5F.local'); } },
  { name: 'Roku Express._display._tcp.local', type: 16, ttl, data: (w) => w.txt(['integrator=roku', 'model=3930X', 'sn=X00400Y65N5F']) },
  { name: 'X00400Y65N5F.local', type: 1, ttl: ttl ? 120 : 0, data: (w) => { w.u8(192); w.u8(168); w.u8(1); w.u8(154); } }
];

/** A HomeKit hub's real 5353 traffic captured on this LAN (a query with known answers; one accessory is named "Roku 3820X"). */
const HOMEKIT_QUERY = Buffer.from('AAAAAAAEAAgAAAAABF9oYXAEX3RjcAVsb2NhbAAADAABBF9oYXAEX3VkcMAWAAwAAQdfcmRsaW5rwBEADAABD19jb21wYW5pb24tbGlua8ARAAwAAcAMAAwAAQAAEZMAGBVEdW1teSBDb250cm9sbGVyIEIwN0HADMAMAAwAAQAAEZMAFhNCZWRyb29tIFZvbHVtZSA4RUVBwAzADAAMAAEAABGTABwZSG9tZVBvZFNlbnNvciA4NjY1NDkgQUI1NMAMwAwADAABAAARkwASD1Jva3UgMzgyMFggMjQyM8AMwD8ADAABAAARkwAKB0JlZHJvb23AP8A/AAwAAQAAEZQADQpYMTIxVjZZRzJMwD/APwAMAAEAABGUAA4LTGl2aW5nIFJvb23AP8A/AAwAAQAAEZQACwhEaWdpRG9sbMA/', 'base64');

describe('parseMdnsResponse', () => {
  it('a Roku announcement is one sighting with ip, serial, name and model', () => {
    assert.deepEqual(parseMdnsResponse(response(roku(4500))), [
      { ip: '192.168.1.154', serial: 'X00400Y65N5F', name: 'Roku Express', model: '3930X', goodbye: false }
    ]);
  });

  it('TTL 0 is a goodbye', () => {
    const [s] = parseMdnsResponse(response(roku(0)));
    assert.equal(s.goodbye, true);
    assert.equal(s.serial, 'X00400Y65N5F');
  });

  it('a TXT integrator=roku without the _display service still counts; the sender stands in for a missing A record', () => {
    const pkt = response([{ name: 'Living Room._rsp._tcp.local', type: 16, ttl: 4500, data: (w) => w.txt(['integrator=roku']) }]);
    assert.deepEqual(parseMdnsResponse(pkt, '192.168.1.77'), [{ ip: '192.168.1.77', name: 'Living Room', goodbye: false }]);
    assert.deepEqual(parseMdnsResponse(pkt), [], 'no address at all → nothing');
  });

  it('queries, other vendors and junk yield nothing', () => {
    assert.deepEqual(parseMdnsResponse(HOMEKIT_QUERY, '192.168.1.218'), []);
    assert.deepEqual(parseMdnsResponse(response(roku(4500), 0x0000)), [], 'same records as a query (QR=0)');
    const hap = response([{ name: '_hap._tcp.local', type: 12, ttl: 4500, data: (w) => w.name('Roku 3820X 2423._hap._tcp.local') }]);
    assert.deepEqual(parseMdnsResponse(hap, '192.168.1.218'), []);
    assert.deepEqual(parseMdnsResponse(Buffer.alloc(0)), []);
    assert.deepEqual(parseMdnsResponse(Buffer.from([0, 0, 0x84, 0, 0, 0, 0, 9, 0, 0, 0, 0, 0xc0, 0x0c])), [], 'truncated / self-pointing name');
  });
});
