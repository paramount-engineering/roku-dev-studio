/**
 * Persisted settings keys for the Remote Section's Device Performance view.
 *
 * Both were renamed away from the "quad" era (the view is a card grid now, not a 2×2 quadrant).
 * The legacy names exist here ONLY so `migrateLegacySettingsKeys` (settings-migrations.ts, run by
 * main/settings.ts on load) can fold an old app-settings.json into the new keys once — nothing
 * else may read them.
 */

/** Per-device map `{ [deviceKey]: true }` of devices whose Device Performance view is shown. */
export const DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY = 'device-performance-shown-devices';
export const LEGACY_DEVICE_PERFORMANCE_SHOWN_DEVICES_KEY = 'device-performance-view-quad-v1';

/** Settings → Device Performance: restore “Show Device Performance” per device between sessions. */
export const DEVICE_PERFORMANCE_REMEMBER_KEY = 'devicePerformanceRememberPerDevice';
export const LEGACY_DEVICE_PERFORMANCE_REMEMBER_KEY = 'devicePerformanceRememberQuadPerDevice';
