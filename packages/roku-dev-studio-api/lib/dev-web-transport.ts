/**
 * How lib/package-signing.ts reaches a device: its developer web (port 80, HTTP Digest) and ECP.
 * The default transport is the LAN device itself (`httpDigestRequest` + `ecp.query`); the desktop
 * app substitutes an RDS Relay proxy (`POST /device/:ip/dev-web`) or the Roku Cloud Emulator's
 * `/sideload/<path>` gateway, so one signing implementation serves every device kind.
 * Type-only module — nothing to require at runtime.
 */
export interface DevWebRequest {
  /** Developer-web path exactly as the device sees it (`/plugin_package`, `/plugin_inspect`, `/pkgs/<file>.pkg`). */
  path: string;
  method: 'GET' | 'POST';
  body?: Buffer;
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxResponseBytes?: number;
}

export interface DevWebTransport {
  request(o: DevWebRequest): Promise<{ statusCode: number; body: Buffer }>;
  /** ECP GET → the api's `{ success, data: <xml text> }` result shape. */
  ecp(path: string): Promise<{ success?: boolean; data?: unknown; error?: string }>;
}
