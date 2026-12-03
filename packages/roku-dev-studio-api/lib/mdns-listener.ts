/**
 * Passive mDNS: hear Roku announcements on 224.0.0.251:5353 without ever sending a query. A Roku is a
 * `_display._tcp.local` service or a TXT record carrying `integrator=roku`; the host label of its SRV
 * target / A record is the serial (`X00400Y65N5F.local`); TTL 0 is a goodbye. `parseMdnsResponse` is
 * pure (fixtures: test/mdns-parse.test.ts); `startMdnsListener` is the socket around it.
 */
const dgram = require('dgram');
const os = require('os');

const MDNS_ADDRESS = '224.0.0.251';
const MDNS_PORT = 5353;
const TYPE_A = 1;
const TYPE_PTR = 12;
const TYPE_TXT = 16;
const TYPE_SRV = 33;
const ROKU_SERVICE = '_display._tcp.local';

type MdnsSighting = { ip: string; serial?: string; name?: string; model?: string; goodbye: boolean };

type RR = { name: string; type: number; ttl: number; data: Buffer; dataOffset: number };

/** DNS name at `offset`, following compression pointers; `next` is the byte after the name as written. */
function readName(buf: Buffer, offset: number): { name: string; next: number } {
  const labels: string[] = [];
  let next = -1;
  let hops = 0;
  while (offset < buf.length) {
    const len = buf[offset];
    if (len === 0) {
      offset += 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      if (offset + 1 >= buf.length || ++hops > 32) break;
      if (next < 0) next = offset + 2;
      offset = ((len & 0x3f) << 8) | buf[offset + 1];
      continue;
    }
    labels.push(buf.toString('utf8', offset + 1, offset + 1 + len));
    offset += 1 + len;
  }
  return { name: labels.join('.'), next: next < 0 ? offset : next };
}

/** Every resource record of a *response* (answers + authority + additional); null for queries / junk. */
function readRecords(buf: Buffer): RR[] | null {
  if (buf.length < 12 || (buf.readUInt16BE(2) & 0x8000) === 0) return null;
  const questions = buf.readUInt16BE(4);
  const total = buf.readUInt16BE(6) + buf.readUInt16BE(8) + buf.readUInt16BE(10);
  let offset = 12;
  for (let i = 0; i < questions && offset < buf.length; i++) offset = readName(buf, offset).next + 4;
  const out: RR[] = [];
  for (let i = 0; i < total; i++) {
    if (offset >= buf.length) break;
    const { name, next } = readName(buf, offset);
    if (next + 10 > buf.length) break;
    const type = buf.readUInt16BE(next);
    const ttl = buf.readUInt32BE(next + 4);
    const len = buf.readUInt16BE(next + 8);
    const dataOffset = next + 10;
    if (dataOffset + len > buf.length) break;
    out.push({ name, type, ttl, data: buf.subarray(dataOffset, dataOffset + len), dataOffset });
    offset = dataOffset + len;
  }
  return out;
}

function txtPairs(data: Buffer): Map<string, string> {
  const out = new Map<string, string>();
  let i = 0;
  while (i < data.length) {
    const len = data[i];
    const entry = data.toString('utf8', i + 1, i + 1 + len);
    const eq = entry.indexOf('=');
    if (eq > 0) out.set(entry.slice(0, eq).toLowerCase(), entry.slice(eq + 1));
    i += 1 + len;
  }
  return out;
}

const firstLabel = (name: string): string => name.split('.')[0];

/**
 * Roku sightings in one mDNS packet. `fromIp` (the UDP sender) stands in when the packet carries no A
 * record for the service host — a Roku on its own subnet always sends from the address it advertises.
 */
function parseMdnsResponse(buf: Buffer, fromIp?: string): MdnsSighting[] {
  const records = readRecords(buf);
  if (!records) return [];
  const instances = new Map<string, { name: string; model?: string; host?: string; ttl: number }>();
  const instance = (key: string, ttl: number) => {
    let inst = instances.get(key);
    if (!inst) instances.set(key, (inst = { name: firstLabel(key), ttl }));
    inst.ttl = Math.min(inst.ttl, ttl);
    return inst;
  };
  for (const r of records) {
    if (r.type === TYPE_PTR && r.name.toLowerCase() === ROKU_SERVICE) {
      instance(readName(buf, r.dataOffset).name, r.ttl);
    } else if (r.type === TYPE_TXT) {
      const txt = txtPairs(r.data);
      if (txt.get('integrator') === 'roku' || r.name.toLowerCase().endsWith('.' + ROKU_SERVICE)) {
        const inst = instance(r.name, r.ttl);
        if (txt.get('model')) inst.model = txt.get('model');
      }
    }
  }
  if (instances.size === 0) return [];
  for (const r of records) {
    const inst = r.type === TYPE_SRV ? instances.get(r.name) : undefined;
    if (inst) {
      inst.host = readName(buf, r.dataOffset + 6).name;
      inst.ttl = Math.min(inst.ttl, r.ttl);
    }
  }
  const addresses = new Map<string, { ip: string; ttl: number }>();
  for (const r of records) {
    if (r.type === TYPE_A && r.data.length === 4) addresses.set(r.name.toLowerCase(), { ip: Array.from(r.data).join('.'), ttl: r.ttl });
  }
  const out: MdnsSighting[] = [];
  const seen = new Set<string>();
  for (const inst of instances.values()) {
    const a = inst.host ? addresses.get(inst.host.toLowerCase()) : undefined;
    const ip = a?.ip || fromIp;
    if (!ip || seen.has(ip)) continue;
    seen.add(ip);
    const serial = inst.host ? firstLabel(inst.host) : undefined;
    out.push({ ip, ...(serial ? { serial } : {}), name: inst.name, ...(inst.model ? { model: inst.model } : {}), goodbye: Math.min(inst.ttl, a?.ttl ?? inst.ttl) === 0 });
  }
  return out;
}

type ListenerOpts = {
  onSighting: (s: MdnsSighting) => void;
  /** Socket-level failure (bind refused, membership denied). Fired once; the listener is dead after it. */
  onNetworkError?: (code: string, message: string) => void;
  log?: (m: string) => void;
};

/** Bind 5353 (shared with the OS resolver via reuseAddr), join the group on every IPv4 interface, never send. */
function startMdnsListener(opts: ListenerOpts): () => void {
  const log = opts.log || (() => {});
  const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    try { socket.close(); } catch { /* already closed */ }
  };
  socket.on('error', (e: NodeJS.ErrnoException) => {
    opts.onNetworkError?.(e.code || 'EUNKNOWN', e.message);
    close();
  });
  socket.on('message', (buf: Buffer, rinfo: { address: string }) => {
    for (const s of parseMdnsResponse(buf, rinfo.address)) opts.onSighting(s);
  });
  socket.bind(MDNS_PORT, () => {
    let joined = 0;
    for (const addrs of Object.values(os.networkInterfaces()) as Array<Array<{ family: string | number; internal: boolean; address: string }> | undefined>) {
      for (const a of addrs || []) {
        if (a.internal || (a.family !== 'IPv4' && a.family !== 4)) continue;
        try {
          socket.addMembership(MDNS_ADDRESS, a.address);
          joined++;
        } catch (e) {
          log('[mdns] join failed on ' + a.address + ': ' + (e instanceof Error ? e.message : String(e)));
        }
      }
    }
    log('[mdns] listening on ' + MDNS_PORT + ' (' + joined + ' interface' + (joined === 1 ? '' : 's') + ')');
  });
  return close;
}

module.exports = { parseMdnsResponse, startMdnsListener };
export type { MdnsSighting };
