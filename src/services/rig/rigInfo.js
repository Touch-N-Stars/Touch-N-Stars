// What the plugin of the current rig can do (/api/v3/info, "capabilities" in CONTRACT.md). Filled by
// askRig() in rigConnections.js before anything is asked from the ninaAPI. Imports nothing, because
// src/services/api/core.js needs it to build addresses.
export const rigInfo = {
  /**
   * null until the rig has answered, and always null outside of the mode 'v3'; {} for a rig without
   * a v3 contract.
   */
  capabilities: null,
  /** { name: 'NINA' | 'PINS', version }, null as long as and where `capabilities` says nothing. */
  host: null,
};
