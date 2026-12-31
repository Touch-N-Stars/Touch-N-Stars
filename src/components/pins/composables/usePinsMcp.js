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

/** How long a code outlives its card: turning the phone builds the page anew. */
export const KEEP_CODE_MS = 60000;

const createState = () => ({
  settings: ref(null),
  token: ref(''),
  busy: ref(false),
  error: ref(''),
  codeUnclear: ref(false),
  cards: 0,
  forgetting: undefined,
  // Creation time PINS gave for the code in `token`
  tokenCreated: undefined,
  // Counts what brought new settings, so that an answer asked for earlier cannot undo it
  asked: 0,
  applied: 0,
});

// Per rig, in memory only: a code must never end up in the storage of the phone.
const states = new Map();

function stateOf(rig) {
  if (!rig) return createState();
  if (!states.has(rig)) states.set(rig, createState());
  return states.get(rig);
}

/**
 * Settings of PINS' MCP server (Services tab). `settings` stays null on a PINS or plugin that has
 * none; `token` is the new access code, which PINS hands out only once. `codeUnclear`: PINS may have
 * replaced or removed the code although its answer got lost.
 *
 * Cards with the same `rig` share one state, so that a code that arrives while the page is built
 * anew still finds its way to the screen. They call attach() and detach().
 */
export function usePinsMcp(api, { rig = '', keepCodeMs = KEEP_CODE_MS } = {}) {
  const state = stateOf(rig);
  const { settings, token, busy, error, codeUnclear } = state;

  function forgetCodeLater() {
    clearTimeout(state.forgetting);
    if (state.cards > 0) return;
    state.forgetting = setTimeout(() => {
      token.value = '';
      error.value = '';
      codeUnclear.value = false;
    }, keepCodeMs);
    // Node only: the timer must not keep a test run alive.
    state.forgetting.unref?.();
  }

  function attach() {
    state.cards++;
    clearTimeout(state.forgetting);
  }

  function detach() {
    state.cards--;
    forgetCodeLater();
  }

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

  // The code on screen only stays while PINS still has that one: another device may have renewed
  // or removed it.
  function apply(answer, ask) {
    if (ask < state.applied) return;
    state.applied = ask;
    settings.value = answer;
    if (token.value && answer && !isCurrentCode(answer)) token.value = '';
  }

  const isCurrentCode = (answer) =>
    Boolean(answer.HasToken) && answer.TokenCreated === state.tokenCreated;

  async function load() {
    const ask = ++state.asked;
    const answer = await api.getMcpSettings();
    // A change that is running brings its own, newer settings.
    if (!busy.value) apply(answer, ask);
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
      const answer = await api.getMcpSettings();
      if (answer) apply(answer, ++state.asked);
      error.value = failure?.message || String(failure);
    } finally {
      busy.value = false;
      // Whatever was asked before the change ended is older than its result.
      state.applied = ++state.asked;
      forgetCodeLater();
    }
  }

  // PINS replaces the code before it answers. So the one on screen goes first, and when the answer
  // is missing, only a look at the settings can tell that the code is still the same.
  const changeToken = (action) =>
    change(async () => {
      const { HasToken, TokenCreated } = settings.value ?? {};
      token.value = '';
      codeUnclear.value = false;
      try {
        await action();
      } catch (failure) {
        const now = await api.getMcpSettings();
        codeUnclear.value = !now || now.HasToken !== HasToken || now.TokenCreated !== TokenCreated;
        throw failure;
      }
    });

  const setEnabled = (enabled) =>
    change(async () => {
      apply(await api.setMcpSettings({ Enabled: enabled }), ++state.asked);
    });

  const setControl = (control) =>
    change(async () => {
      apply(await api.setMcpSettings({ Control: control }), ++state.asked);
    });

  const createToken = () =>
    changeToken(async () => {
      const answer = await api.createMcpToken();
      token.value = answer.Token;
      state.tokenCreated = answer.Settings?.TokenCreated;
      apply(answer.Settings, ++state.asked);
    });

  const removeToken = () =>
    changeToken(async () => {
      apply(await api.removeMcpToken(), ++state.asked);
    });

  return {
    settings,
    token,
    busy,
    error,
    codeUnclear,
    hasToken,
    canControl,
    fromEnvironment,
    attach,
    detach,
    load,
    setEnabled,
    setControl,
    createToken,
    removeToken,
  };
}
