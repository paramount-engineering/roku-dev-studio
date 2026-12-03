/**
 * Pure parts of the 8080 one-shot (`lib/system-telnet-command.ts`) and the console allowlist
 * (`lib/catalogs.ts`). Run: `npm test -w roku-dev-studio-api`
 */

import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';

const { systemTelnetReplyComplete, stripSystemTelnetReply } = require('../lib/system-telnet-command');
const { telnetCommandForQueryEndpoint, TELNET_COMMANDS, QUERY_PRESETS, SYSTEM_TELNET_PRESETS } = require('../lib/catalogs');

describe('systemTelnetReplyComplete', () => {
  it('is not done on the echo alone, done once the prompt follows', () => {
    assert.equal(systemTelnetReplyComplete('bsprof-status\r\n'), false);
    assert.equal(systemTelnetReplyComplete('bsprof-status\r\nBS profiling is not enabled\r\n>'), true);
    assert.equal(systemTelnetReplyComplete('clear_launch_caches\r\n> '), true);
    assert.equal(systemTelnetReplyComplete(''), false);
  });
});

describe('stripSystemTelnetReply', () => {
  it('drops echo, banner and prompts and keeps the reply', () => {
    const raw = 'X00400Y65N5F (Roku Express - 16.1.4.1100)\r\n>bsprof-status\r\nBS profiling is not enabled\r\n>';
    assert.equal(stripSystemTelnetReply(raw, 'bsprof-status'), 'BS profiling is not enabled');
  });
  it('is empty for a command that prints nothing', () => {
    assert.equal(stripSystemTelnetReply('clear_launch_caches\r\n>', 'clear_launch_caches'), '');
  });
});

describe('telnetCommandForQueryEndpoint', () => {
  it('accepts allowlisted console commands and the legacy alias', () => {
    assert.equal(telnetCommandForQueryEndpoint('telnet:plugins'), 'plugins');
    assert.equal(telnetCommandForQueryEndpoint('/query/plugins'), 'plugins');
    assert.equal(telnetCommandForQueryEndpoint(' telnet:logrendezvous   on '), 'logrendezvous on');
    assert.equal(telnetCommandForQueryEndpoint('telnet:bsprof-status'), 'bsprof-status');
  });
  it('rejects everything else', () => {
    assert.equal(telnetCommandForQueryEndpoint('telnet:reboot'), null);
    assert.equal(telnetCommandForQueryEndpoint('telnet:genkey'), null);
    assert.equal(telnetCommandForQueryEndpoint('telnet:remove_plugin dev'), null);
    assert.equal(telnetCommandForQueryEndpoint('/query/device-info'), null);
    assert.equal(telnetCommandForQueryEndpoint(42), null);
  });
  it('is the one list behind both preset catalogs', () => {
    const fromPresets = QUERY_PRESETS.filter((p: { group: string }) => p.group === 'console').map((p: { endpoint: string }) => p.endpoint.slice('telnet:'.length));
    assert.deepEqual(fromPresets, TELNET_COMMANDS.map((c: { command: string }) => c.command));
    assert.deepEqual(SYSTEM_TELNET_PRESETS.map((p: { telnetCommand: string }) => p.telnetCommand), TELNET_COMMANDS.map((c: { command: string }) => c.command));
  });
});

describe('TELNET_COMMANDS shortReply', () => {
  it('flags exactly the prompt-only / one-line commands (the Query tab and Remote finish on the prompt for these)', () => {
    const short = TELNET_COMMANDS.filter((c: { shortReply?: boolean }) => c.shortReply).map((c: { command: string }) => c.command);
    assert.deepEqual(short, ['clear_launch_caches', 'fps_display 1', 'fps_display 0', 'logrendezvous on', 'logrendezvous off', 'bsprof-resume', 'bsprof-status', 'bsprof-pause']);
  });
});
