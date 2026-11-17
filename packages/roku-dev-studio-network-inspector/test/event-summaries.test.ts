/**
 * `filterEventSummaries` / `analyzeEventSummaries` are the pure forms of the service's
 * `queryEventSummaries` / `analyzeEvents`, exported so the MCP bridge can apply the SAME query to
 * summaries fetched from an RDS Relay's `/network/events`. Pins: filter applies the most-recent
 * `limit` window (default 200), analyze counts every match (no window), and both honor the filters.
 *
 * Run: `npm test -w roku-dev-studio-network-inspector`
 */

import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';

import { analyzeEventSummaries, filterEventSummaries } from '../index';
import type { ParsedNetworkEvent } from '../types';

function http(id: number, status: number, host = 'api.example.com'): ParsedNetworkEvent {
  return {
    id: String(id),
    type: 'http',
    deviceIp: '10.0.0.5',
    hostname: host,
    httpRequest: { method: 'GET', url: `https://${host}/${id}`, headers: {} },
    httpResponse: { statusCode: status, headers: {}, bodyBytes: id }
  } as unknown as ParsedNetworkEvent;
}

const events = Array.from({ length: 250 }, (_, i) => http(i + 1, i % 5 === 0 ? 500 : 200));

describe('filterEventSummaries', () => {
  it('returns the most-recent default window of 200', () => {
    const out = filterEventSummaries(events);
    assert.equal(out.length, 200);
    assert.equal(out[0].id, '51');
    assert.equal(out[199].id, '250');
  });
  it('applies the query filters, then the limit', () => {
    const out = filterEventSummaries(events, { errorsOnly: true, limit: 3 });
    assert.deepEqual(out.map((e) => e.id), ['236', '241', '246']);
    assert.equal(filterEventSummaries(events, { deviceIp: '10.0.0.9' }).length, 0);
  });
});

describe('analyzeEventSummaries', () => {
  it('counts every match (no window) and rolls up errors/hosts/sizes', () => {
    const a = analyzeEventSummaries(events);
    assert.equal(a.totalMatched, 250);
    assert.equal(a.httpTransactions, 250);
    assert.equal(a.errors, 50);
    assert.deepEqual(a.byStatusClass, { '2xx': 200, '5xx': 50 });
    assert.deepEqual(a.topHosts, [{ host: 'api.example.com', count: 250, errors: 50 }]);
    assert.equal(a.largestResponses[0].id, '250');
    assert.equal(analyzeEventSummaries(events, { status: 500 }).totalMatched, 50);
  });
});
