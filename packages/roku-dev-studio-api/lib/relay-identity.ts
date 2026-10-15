/**
 * The Sideload Relay's synthetic Roku identity.
 *
 * While the relay is enabled, Roku Dev Studio answers SSDP and ECP (`/query/device-info` on 8060)
 * as a developer-enabled Roku so IDEs can target it. The identity is deliberately distinctive so
 * every discovery path — `ssdpDiscover`/`subnetScan` here, the Network Inspector's hotspot sweep,
 * the remote server — can drop it at the source: RDS must never list, connect to, or fan out to
 * itself. Owned by this package because all of those consumers already depend on it.
 */

const RELAY_FAKE_SERIAL = 'RDSRELAY0001';
const RELAY_FAKE_MODEL_NAME = 'Roku Dev Studio Relay';

/** True when a discovered device is actually a Roku Dev Studio Relay advertisement. */
function isRelaySelfDevice(
  d: { serialNumber?: unknown; modelName?: unknown } | null | undefined
): boolean {
  if (!d) return false;
  return d.serialNumber === RELAY_FAKE_SERIAL || d.modelName === RELAY_FAKE_MODEL_NAME;
}

module.exports = { RELAY_FAKE_SERIAL, RELAY_FAKE_MODEL_NAME, isRelaySelfDevice };
