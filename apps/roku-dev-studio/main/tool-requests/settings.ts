/**
 * Tool Requests settings helpers over the generic app-settings object (design section 13.3).
 *
 * The enabled flag is TRI-STATE: the key is absent until the user actually toggles it, so "unset"
 * behaves as on today and an explicit off survives every update. Only the Settings window writes
 * the key, and only after a real toggle.
 */
import { TOOL_REQUESTS_SETTING_KEYS, type ToolRequestsEnabledSetting } from '../../shared/tool-requests-types';

export function readToolRequestsEnabledSetting(settings: Record<string, unknown>): ToolRequestsEnabledSetting {
  const v = settings[TOOL_REQUESTS_SETTING_KEYS.enabled];
  return v === true ? 'on' : v === false ? 'off' : 'unset';
}

/** Unset → enabled (first-ship default, section 13.3). */
export function isToolRequestsEnabled(settings: Record<string, unknown>): boolean {
  return readToolRequestsEnabledSetting(settings) !== 'off';
}
