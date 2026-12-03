/**
 * Shared Roku device discovery (SSDP + subnet scan).
 */

const dgram = require('dgram');
const os = require('os');
const http = require('http');
const { getDeviceInfo: fetchDeviceInfo, getDeviceId } = require('./device-info');
const { getDeviceImageUrl } = require('./device-hardware-image');
const { recordDeviceSeen } = require('./device-registry');
const { isRelaySelfDevice } = require('./relay-identity');

const SSDP_ADDRESS = '239.255.255.250';
const SSDP_PORT = 1900;
const ROKU_SEARCH_TARGET = 'roku:ecp';

const { errorMessage } = require('roku-dev-studio-platform');

type SsdpDiscoverOpts = {
  onDeviceFound?: (d: unknown) => void;
  /** A same-host network failure (EHOSTUNREACH, ETIMEDOUT, …) — fed to the app's LAN-health classifier. */
  onNetworkError?: (ip: string, code: string) => void;
  log?: (m: string) => void;
  timeout?: number;
  earlyFinishMs?: number;
  sendCount?: number;
  sendInterval?: number;
};

type SubnetScanOpts = {
  onDeviceFound?: (d: unknown) => void;
  /** A same-host network failure (EHOSTUNREACH, ETIMEDOUT, …) — fed to the app's LAN-health classifier. */
  onNetworkError?: (ip: string, code: string) => void;
  log?: (m: string) => void;
  requestTimeout?: number;
  concurrency?: number;
  /** Additional /24 prefixes to probe (e.g. hotspot subnet `192.168.2`). Deduped with LAN subnets. */
  extraSubnetPrefixes?: string[];
};

const codeOf = (e: unknown): string => (e as NodeJS.ErrnoException)?.code || 'EUNKNOWN';

function upsertDevice(devices, ipToDeviceId, ip, port, deviceInfo, onDeviceFound) {
  const deviceId = getDeviceId(deviceInfo) || ip;
  const existingDevice = devices.get(deviceId);
  const existingKeyForIp = ipToDeviceId.get(ip);

  if (existingDevice && existingDevice.ip === ip) {
    Object.assign(existingDevice, deviceInfo);
    existingDevice.ip = ip;
    existingDevice.port = port;
    if (existingKeyForIp !== deviceId) {
      devices.delete(existingKeyForIp);
      ipToDeviceId.delete(ip);
    }
    devices.set(deviceId, existingDevice);
    ipToDeviceId.set(ip, deviceId);
    if (onDeviceFound) onDeviceFound(existingDevice);
    return existingDevice;
  }
  if (existingKeyForIp !== undefined) {
    const previous = devices.get(existingKeyForIp);
    if (previous) devices.delete(existingKeyForIp);
  }
  const device = { ip, port, ...deviceInfo };
  devices.set(deviceId, device);
  ipToDeviceId.set(ip, deviceId);
  if (onDeviceFound) onDeviceFound(device);
  return device;
}

function updateDeviceIp(devices, ipToDeviceId, deviceId, ip, port, deviceInfo, onDeviceFound) {
  const existingDevice = devices.get(deviceId);
  if (!existingDevice) return null;
  ipToDeviceId.delete(existingDevice.ip);
  existingDevice.ip = ip;
  existingDevice.port = port;
  Object.assign(existingDevice, deviceInfo);
  ipToDeviceId.set(ip, deviceId);
  if (onDeviceFound) onDeviceFound(existingDevice);
  return existingDevice;
}

function ssdpDiscover(opts: SsdpDiscoverOpts = {}) {
  const onDeviceFound = (d: unknown) => {
    recordDeviceSeen(d as { serialNumber?: unknown; ip?: unknown });
    if (opts.onDeviceFound) opts.onDeviceFound(d);
  };
  const log = opts.log || (() => {});
  const onNetworkError = opts.onNetworkError || (() => {});
  const timeout = opts.timeout != null ? opts.timeout : 6000;
  const earlyFinishMs = opts.earlyFinishMs != null ? opts.earlyFinishMs : 2500;
  const sendCount = opts.sendCount != null ? opts.sendCount : 8;
  const sendInterval = opts.sendInterval != null ? opts.sendInterval : 400;

  return new Promise((resolve, reject) => {
    const devices = new Map();
    const ipToDeviceId = new Map();
    let resolved = false;
    let earlyFinishTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = () => {
      if (resolved) return;
      resolved = true;
      if (earlyFinishTimer) clearTimeout(earlyFinishTimer);
      try { socket.close(); } catch (e) {}
      log('SSDP discovery complete, found ' + devices.size + ' devices');
      resolve(Array.from(devices.values()));
    };

    const scheduleEarlyFinish = () => {
      if (earlyFinishTimer) clearTimeout(earlyFinishTimer);
      if (devices.size > 0) {
        earlyFinishTimer = setTimeout(() => {
          if (!resolved && devices.size > 0) {
            log('Early finish - no new devices for ' + earlyFinishMs + 'ms');
            finish();
          }
        }, earlyFinishMs);
      }
    };

    let socket;
    try {
      socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    } catch (err: unknown) {
      log('Failed to create socket: ' + errorMessage(err));
      reject(err);
      return;
    }

    const searchMessage = Buffer.from(
      'M-SEARCH * HTTP/1.1\r\n' +
      `HOST: ${SSDP_ADDRESS}:${SSDP_PORT}\r\n` +
      'MAN: "ssdp:discover"\r\n' +
      'MX: 3\r\n' +
      `ST: ${ROKU_SEARCH_TARGET}\r\n` +
      '\r\n'
    );

    socket.on('message', async (msg, rinfo) => {
      // Discovery may already be finished (timeout / early-finish closed the socket and
      // resolved the promise). Don't start new work for late datagrams.
      if (resolved) return;
      const response = msg.toString();
      log('Received SSDP response from: ' + rinfo.address);

      const locationMatch = response.match(/LOCATION:\s*http:\/\/([^:]+):(\d+)/i);
      if (!locationMatch) return;

      const ip = locationMatch[1];
      const port = locationMatch[2];

      try {
        const ecpPort = parseInt(String(port), 10) || 8060;
        const [deviceInfo, deviceImageUrl] = await Promise.all([
          fetchDeviceInfo(ip, { includeSameSubnet: true }),
          getDeviceImageUrl(ip, { port: ecpPort }).catch(() => null)
        ]);

        // fetchDeviceInfo can take seconds; the discovery window may have closed while we
        // awaited. If so, drop this device rather than mutate an already-resolved result
        // (which would fire onDeviceFound for a device missing from the returned array).
        if (resolved) return;

        // RDS advertises itself as a Roku while the Sideload Relay is on — never list it.
        if (isRelaySelfDevice(deviceInfo)) {
          log('Ignoring Roku Dev Studio Relay advertisement at ' + ip);
          return;
        }

        const deviceId = getDeviceId(deviceInfo) || ip;
        const existingDevice = devices.get(deviceId);
        const existingKeyForIp = ipToDeviceId.get(ip);

        const enriched = {
          ...deviceInfo,
          ...(deviceImageUrl ? { deviceImageUrl } : {})
        };

        if (existingDevice && existingDevice.ip === ip) {
          upsertDevice(devices, ipToDeviceId, ip, port, enriched, onDeviceFound);
          scheduleEarlyFinish();
        } else if (existingKeyForIp !== undefined) {
          const previous = devices.get(existingKeyForIp);
          if (previous) devices.delete(existingKeyForIp);
          const device = { ip, port, ...enriched };
          devices.set(deviceId, device);
          ipToDeviceId.set(ip, deviceId);
          if (onDeviceFound) onDeviceFound(device);
          scheduleEarlyFinish();
        } else if (!existingDevice) {
          const device = { ip, port, ...enriched };
          devices.set(deviceId, device);
          ipToDeviceId.set(ip, deviceId);
          if (onDeviceFound) onDeviceFound(device);
          scheduleEarlyFinish();
        } else if (existingDevice.ip !== ip) {
          log('Device ' + deviceId + ' IP changed from ' + existingDevice.ip + ' to ' + ip);
          updateDeviceIp(devices, ipToDeviceId, deviceId, ip, port, enriched, onDeviceFound);
        }
      } catch (e: unknown) {
        log('Failed to get device info for ' + ip + ': ' + errorMessage(e));
        onNetworkError(ip, codeOf(e));
      }
    });

    socket.on('error', (err) => {
      log('SSDP socket error: ' + err.message);
      if (!resolved) {
        resolved = true;
        if (earlyFinishTimer) clearTimeout(earlyFinishTimer);
        try { socket.close(); } catch (e) {}
        reject(err);
      }
    });

    socket.bind({ address: '0.0.0.0', port: 0, exclusive: false }, () => {
      const address = socket.address();
      log('SSDP socket bound to ' + address.address + ':' + address.port);

      try { socket.setBroadcast(true); } catch (e) {}
      try { socket.setMulticastTTL(4); } catch (e) {}
      try { socket.addMembership(SSDP_ADDRESS); } catch (e) {}
      try { socket.addMembership(SSDP_ADDRESS, '0.0.0.0'); } catch (e) {}

      const interfaces = os.networkInterfaces();
      for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name] || []) {
          if (iface.family === 'IPv4' && !iface.internal) {
            try {
              socket.addMembership(SSDP_ADDRESS, iface.address);
            } catch (e) {}
          }
        }
      }

      // Multicast first, then every IPv4 interface's directed broadcast. Some corporate Macs (seen
      // 2026-12-02: a filter refusing multicast and LAN unicast UDP with EHOSTUNREACH while broadcast
      // went through) never deliver the multicast M-SEARCH; Rokus answer the broadcast one just the
      // same, and duplicates collapse on serial. A send failure is reported through the callback —
      // without one it surfaces as a socket 'error' and would abort the whole scan.
      const targets = ssdpTargets(interfaces);
      log('Sending SSDP discovery messages to ' + targets.join(', ') + '...');
      for (let i = 0; i < sendCount; i++) {
        setTimeout(() => {
          if (resolved) return;
          for (const target of targets) {
            try {
              socket.send(searchMessage, 0, searchMessage.length, SSDP_PORT, target, (err) => {
                if (err) {
                  log('SSDP send to ' + target + ' failed: ' + errorMessage(err));
                  onNetworkError(target, codeOf(err));
                }
              });
            } catch (e: unknown) {
              log('Failed to send SSDP message to ' + target + ': ' + errorMessage(e));
            }
          }
        }, i * sendInterval);
      }
    });

    setTimeout(finish, timeout);
  });
}

/** Where an M-SEARCH goes: the SSDP multicast group first, then each IPv4 interface's directed broadcast. */
function ssdpTargets(interfaces: Record<string, Array<{ family: string; internal: boolean; address: string; netmask?: string }> | undefined>): string[] {
  const targets = [SSDP_ADDRESS];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family !== 'IPv4' || iface.internal || !iface.netmask) continue;
      const a = iface.address.split('.').map(Number);
      const m = iface.netmask.split('.').map(Number);
      if (a.length !== 4 || m.length !== 4) continue;
      const bcast = a.map((o, i) => (o | (~m[i] & 255))).join('.');
      if (!targets.includes(bcast)) targets.push(bcast);
    }
  }
  return targets;
}

function subnetScan(opts: SubnetScanOpts = {}) {
  const onDeviceFound = (d: unknown) => {
    recordDeviceSeen(d as { serialNumber?: unknown; ip?: unknown });
    if (opts.onDeviceFound) opts.onDeviceFound(d);
  };
  const log = opts.log || (() => {});
  const onNetworkError = opts.onNetworkError || (() => {});
  const requestTimeout = opts.requestTimeout != null ? opts.requestTimeout : 500;
  const concurrency = opts.concurrency != null ? opts.concurrency : 50;

  const interfaces = os.networkInterfaces();
  const subnetSet = new Set<string>();

  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        const parts = iface.address.split('.');
        if (parts.length === 4) {
          subnetSet.add(parts[0] + '.' + parts[1] + '.' + parts[2]);
        }
      }
    }
  }

  for (const prefix of opts.extraSubnetPrefixes || []) {
    if (typeof prefix === 'string' && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(prefix.trim())) {
      subnetSet.add(prefix.trim());
    }
  }

  const subnets = Array.from(subnetSet);
  if (subnets.length === 0) {
    log('No subnets to scan');
    return Promise.resolve([]);
  }
  if ((opts.extraSubnetPrefixes || []).length > 0) {
    log('Subnet scan prefixes: ' + subnets.join(', '));
  }

  const devices = new Map();
  const ipToDeviceId = new Map();
  const allHosts: string[] = [];
  for (const subnet of subnets) {
    for (let host = 1; host <= 254; host++) {
      allHosts.push(subnet + '.' + host);
    }
  }

  function probe(ip: string): Promise<void> {
    return new Promise<void>((resolveScan) => {
      const req = http.get('http://' + ip + ':8060/query/device-info', { timeout: requestTimeout }, (res) => {
        if (res.statusCode !== 200) {
          resolveScan();
          return;
        }
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          if (!data.includes('<device-info>') || !data.includes('Roku')) {
            resolveScan();
            return;
          }
          Promise.all([
            fetchDeviceInfo(ip, { includeSameSubnet: true }),
            getDeviceImageUrl(ip).catch(() => null)
          ])
            .then(([deviceInfo, deviceImageUrl]) => {
              if (deviceInfo && !isRelaySelfDevice(deviceInfo)) {
                const deviceId = getDeviceId(deviceInfo) || ip;
                const existingKeyForIp = ipToDeviceId.get(ip);
                if (existingKeyForIp !== undefined && existingKeyForIp !== deviceId) {
                  devices.delete(existingKeyForIp);
                }
                const device = {
                  ip,
                  port: 8060,
                  ...deviceInfo,
                  ...(deviceImageUrl ? { deviceImageUrl } : {})
                };
                devices.set(deviceId, device);
                ipToDeviceId.set(ip, deviceId);
                if (onDeviceFound) onDeviceFound(device);
              }
            })
            .catch(() => {})
            .then(resolveScan);
        });
      });
      req.on('error', (e: unknown) => {
        onNetworkError(ip, codeOf(e));
        resolveScan();
      });
      req.on('timeout', () => {
        req.destroy();
        resolveScan();
      });
    });
  }

  let index = 0;
  function runBatch(): Promise<void> {
    const batch: Promise<void>[] = [];
    while (batch.length < concurrency && index < allHosts.length) {
      batch.push(probe(allHosts[index++]));
    }
    if (batch.length === 0) return Promise.resolve();
    return Promise.all(batch).then(() => (index < allHosts.length ? runBatch() : undefined));
  }

  return runBatch().then(() => {
    log('Subnet scan complete, found ' + devices.size + ' devices');
    return Array.from(devices.values());
  });
}

/**
 * One device the way ssdpDiscover / subnetScan report it (device-info + hardware image URL, registry
 * updated) for a caller that already has an IP — the passive mDNS listener. Null when the address is
 * RDS's own Sideload Relay; throws on a network failure so the caller can feed `onNetworkError`.
 */
async function describeDiscoveredDevice(ip: string, port = 8060) {
  const [deviceInfo, deviceImageUrl] = await Promise.all([
    fetchDeviceInfo(ip, { includeSameSubnet: true }),
    getDeviceImageUrl(ip, { port }).catch(() => null)
  ]);
  if (isRelaySelfDevice(deviceInfo)) return null;
  const device = { ip, port, ...deviceInfo, ...(deviceImageUrl ? { deviceImageUrl } : {}) };
  recordDeviceSeen(device);
  return device;
}

module.exports = {
  describeDiscoveredDevice,
  ssdpDiscover,
  ssdpTargets,
  subnetScan
};
