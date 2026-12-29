import { computed, ref } from 'vue';

const FALLBACK_PORT = 4782;
const FALLBACK_PATH = '/mcp';

/** Where an AI client reaches the MCP server of the rig. */
export function mcpAddress(host, settings) {
  const name = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  return `http://${name}:${settings?.Port ?? FALLBACK_PORT}${settings?.Path ?? FALLBACK_PATH}`;
}

/** The command that adds the server to Claude Code, as an example for any client. */
export function mcpCommand(address, token) {
  const header = token ? ` --header "Authorization: Bearer ${token}"` : '';
  return `claude mcp add --transport http pins ${address}${header}`;
}

/**
 * Settings of PINS' MCP server (Services tab). `settings` stays null on a PINS or plugin that has
 * none; `token` is the new access code, which PINS hands out only once.
 */
export function usePinsMcp(api) {
  const settings = ref(null);
  const token = ref('');
  const busy = ref(false);
  const error = ref('');

  const hasToken = computed(() =>
    Boolean(settings.value?.HasToken || settings.value?.TokenFromEnvironment)
  );
  const canControl = computed(() => hasToken.value && !settings.value?.ControlFromEnvironment);
  const fromEnvironment = computed(() =>
    Boolean(
      settings.value?.EnabledFromEnvironment ||
      settings.value?.ControlFromEnvironment ||
      settings.value?.TokenFromEnvironment
    )
  );

  async function load() {
    settings.value = await api.getMcpSettings();
  }

  async function change(action) {
    if (busy.value) return;
    busy.value = true;
    error.value = '';
    try {
      await action();
    } catch (failure) {
      // Another device may have changed the settings in between. While PINS does not answer, the
      // ones on screen stay: without settings the card would disappear along with the error.
      settings.value = (await api.getMcpSettings()) ?? settings.value;
      error.value = failure?.message || String(failure);
    } finally {
      busy.value = false;
    }
  }

  const setEnabled = (enabled) =>
    change(async () => {
      settings.value = await api.setMcpSettings({ Enabled: enabled });
    });

  const setControl = (control) =>
    change(async () => {
      settings.value = await api.setMcpSettings({ Control: control });
    });

  const createToken = () =>
    change(async () => {
      const answer = await api.createMcpToken();
      token.value = answer.Token;
      settings.value = answer.Settings;
    });

  const removeToken = () =>
    change(async () => {
      settings.value = await api.removeMcpToken();
      token.value = '';
    });

  return {
    settings,
    token,
    busy,
    error,
    hasToken,
    canControl,
    fromEnvironment,
    load,
    setEnabled,
    setControl,
    createToken,
    removeToken,
  };
}
