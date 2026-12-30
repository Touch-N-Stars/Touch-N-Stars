import { ref } from 'vue';

/** How often and how long the check asks again while the INDI server starts. */
export const FOLLOW_UP_MS = 3000;
export const FOLLOW_UPS = 20;

/**
 * State of IndiSetupCheck. `setup` stays null on a plugin that cannot check it; once known, the last
 * answer stays on screen when a later question fails, and `rescanFailed` says so.
 */
export function useIndiSetupCheck(
  api,
  { wait = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}
) {
  const setup = ref(null);
  const busy = ref(false);
  const rescanFailed = ref(false);
  // Only the newest question counts; dispose() makes every running one old.
  let round = 0;

  async function followStart(own) {
    for (let i = 0; i < FOLLOW_UPS && setup.value?.ServerState === 'Starting'; i++) {
      await wait(FOLLOW_UP_MS);
      if (own !== round) return;
      const answer = await api.getINDISetup();
      if (own !== round) return;
      if (answer) setup.value = answer;
    }
  }

  async function load() {
    const own = ++round;
    const answer = await api.getINDISetup();
    if (own !== round) return;
    if (answer) setup.value = answer;
    await followStart(own);
  }

  /** Resolves once the search is over, not only when a server that still starts has started. */
  async function rescan() {
    if (busy.value) return;
    const own = ++round;
    busy.value = true;
    rescanFailed.value = false;
    try {
      const searched = await api.rescanINDIDrivers();
      const answer = await api.getINDISetup();
      if (own !== round) return;
      if (answer) setup.value = answer;
      rescanFailed.value = !searched || !answer;
      followStart(own);
    } finally {
      busy.value = false;
    }
  }

  function dispose() {
    round++;
  }

  return { setup, busy, rescanFailed, load, rescan, dispose };
}
