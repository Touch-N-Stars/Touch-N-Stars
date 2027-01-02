import { defineStore } from 'pinia';
import apiService from '@/services/apiService';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';
import liveState from '@/services/rig/liveState';
import { timeSync } from '@/utils/timeSync';
import { extendTrail, newTppaRun, nextTppaRun } from '@/utils/tppaRun';

// Older versions persisted the complete store state for ALL instances under
// this one global key; kept only as a read-once migration fallback.
const LEGACY_GLOBAL_KEY = 'tppaStore';

// Filter, gain and exposure are equipment properties, not device preferences:
// every client connected to the same rig should see the same values. They
// used to be scoped per (device, instance) via this localStorage key - kept
// only as a one-time migration source for the first client to reconnect after
// the update, then removed.
function legacyInstanceKey() {
  const connection = useSettingsStore().connection;
  return `tppaStore.settings:${connection?.ip ?? ''}:${connection?.port ?? ''}`;
}

const BACKEND_SETTINGS_KEY = 'tppa_settings';
const LAST_RESULT_KEY = 'tppa_last_result';

// The plugin still sends what it was at when it was stopped
const AFTERMATH_MS = 3000;
// Between the start message and the first sign of the run
const STARTING_MS = 5000;
// Nothing is sent when the alignment ends by itself, so silence is looked into
const SILENCE_MS = 8000;
// Plugins without the info endpoint: this long without a word means stopped
const GIVE_UP_MS = 30000;
// TPPA ends right after a measurement below the tolerance
const FINISHED_CHECK_MS = 1500;

let silenceTimer = null;
let finishedTimer = null;
let lastMessageAt = 0;
let startedAt = 0;
let endedAt = 0;

// The start on its way, from the tap until TPPA has been told. Kept here and not in the page, which
// is built anew when the phone is turned.
let pendingStart = null;

const rigKey = () => {
  const connection = useSettingsStore().connection;
  return `${connection?.ip ?? ''}:${connection?.port ?? ''}`;
};

async function writeSetting(key, value) {
  const Value = JSON.stringify(value);
  const res = await apiService.createSetting({ Key: key, Value });
  if (res?.StatusCode === 409) await apiService.updateSetting(key, Value);
}

const defaultSettings = () => ({
  StartFromCurrentPosition: false,
  EastDirection: false,
  ManualMode: false,
  ExposureTime: null,
  Gain: null,
  Filter: null,
  Binning: null,
  // TPPA ends by itself below this total error in arcminutes, 0 = never. On PINS it is an
  // option of the plugin instead. null = never set here, NINA's own value counts.
  AlignmentTolerance: null,
});

export const useTppaStore = defineStore('tppaStore', {
  state: () => ({
    isRunning: false,
    // TppaPage components on screen, see isShownOnPage()
    openPages: 0,
    // The app prepares a start: unparks, slews to the start position, reads the options
    isStarting: false,
    isPause: false,
    // Where the run is, see utils/tppaRun.js
    run: null,
    // The newest errors in degrees, with their sign: { azimuthDeg, altitudeDeg, totalDeg, at }
    measurement: null,
    startDeg: null,
    trail: [],
    // Below this total error in arcminutes TPPA ends this run by itself, 0 = not or unknown
    tolerance: 0,
    // What the plugin says about the measurement itself
    warnings: {},
    // The run that just ended, until it is closed or a new one starts. finishedBelow is the
    // tolerance when TPPA ended it by itself.
    result: null,
    // The one before, kept with the rig: { totalDeg, azimuthDeg, altitudeDeg, startDeg, at }
    lastResult: null,
    // The rig the values above came from
    rig: null,
    settings: defaultSettings(),
    // Why the alignment does not get anywhere ({ key, detail }), shown on the TPPA page. The
    // socket itself never reports an error, see utils/tppaProblems.js.
    problem: null,
    // The alignment ran and was stopped: NINA switches tracking off at that point.
    stoppedAfterRun: false,
    // Guards the save watcher in TppaPage.vue: must stay false until
    // loadTppaSettings() has applied either backend or migrated values, so the
    // watcher never writes the pre-load defaults back to the backend.
    settingsReady: false,
  }),

  getters: {
    /** @returns {'idle' | 'measuring' | 'adjusting' | 'result'} */
    phase(state) {
      // The app's own slew to the start belongs to the measurement
      if (state.isStarting) return 'measuring';
      if (state.isRunning) return state.measurement ? 'adjusting' : 'measuring';
      return state.result ? 'result' : 'idle';
    },
    isSouthernHemisphere: () => apiStore().profileInfo?.AstrometrySettings?.Latitude < 0,
  },

  actions: {
    /**
     * Opens a start; the ones before it are void. Ask `isCancelled()` after every wait and before
     * every command, and call `finish()` in the end.
     */
    openStart() {
      const start = { rig: rigKey(), cancelled: false };
      pendingStart = start;
      this.isStarting = true;
      return {
        isCancelled: () => start.cancelled || pendingStart !== start || start.rig !== rigKey(),
        finish: () => {
          if (pendingStart !== start) return;
          pendingStart = null;
          this.isStarting = false;
        },
      };
    },

    cancelStart() {
      if (pendingStart) pendingStart.cancelled = true;
      pendingStart = null;
      this.isStarting = false;
    },

    /** The start message went out, here or at another client. */
    beginRun(tolerance = 0) {
      this.clearRun();
      this.tolerance = tolerance;
      this.rig = rigKey();
      this.run = newTppaRun();
      this.stoppedAfterRun = false;
      this.isRunning = true;
      startedAt = lastMessageAt = Date.now();
      endedAt = 0;
      this.watchSilence();
    },

    /** A run that began without the app: whatever is known belongs to the one before. */
    joinRun() {
      this.clearRun();
      this.rig = rigKey();
      this.isRunning = true;
      lastMessageAt = Date.now();
      endedAt = 0;
      this.watchSilence();
    },

    clearRun() {
      clearTimeout(silenceTimer);
      clearTimeout(finishedTimer);
      this.isRunning = false;
      this.isPause = false;
      this.run = null;
      this.measurement = null;
      this.startDeg = null;
      this.trail = [];
      this.tolerance = 0;
      this.warnings = {};
      this.result = null;
    },

    /** @param {boolean} byItself - nobody stopped it, TPPA is just not running any more */
    endRun(byItself = false) {
      clearTimeout(silenceTimer);
      clearTimeout(finishedTimer);
      endedAt = Date.now();
      if (!this.isRunning) return;
      this.isRunning = false;
      this.isPause = false;
      this.stoppedAfterRun = true;
      if (!this.measurement) return;
      this.result = { ...this.measurement, startDeg: this.startDeg };
      if (byItself && this.isBelowTolerance()) this.result.finishedBelow = this.tolerance;
      this.lastResult = this.result;
      writeSetting(LAST_RESULT_KEY, this.result).catch((error) =>
        console.error('Error saving the TPPA result:', error)
      );
    },

    /** NINA's message that TPPA ended by itself: the open page says so, and it would cover it. */
    isShownOnPage(message) {
      return this.openPages > 0 && /^Total Error is below alignment tolerance/i.test(message ?? '');
    },

    isBelowTolerance() {
      return this.tolerance > 0 && this.measurement?.totalDeg * 60 <= this.tolerance;
    },

    /** A message of the TPPA socket. */
    handleMessage(message) {
      const response = message?.Response;
      if (!response) return;
      if (response === 'stopped procedure') return this.endRun();
      if (response === 'started procedure') {
        // The answer to a start from here comes after the first signs of the run
        if (!this.isRunning || Date.now() - startedAt > STARTING_MS) this.beginRun();
        return;
      }
      if (response === 'paused procedure') this.isPause = this.isRunning;
      if (response === 'resumed procedure') this.isPause = false;
      if (typeof response !== 'object') return;
      if (Date.now() - endedAt < AFTERMATH_MS) return;

      lastMessageAt = Date.now();
      if (!this.isRunning) this.joinRun();
      else this.watchSilence();
      if (response.TotalError !== undefined) this.takeMeasurement(response);
      else this.takeStatus(response);
    },

    takeStatus(response) {
      if (response.Status === 'Paused') {
        this.isPause = true;
        return;
      }
      const blind = !apiStore().mountInfo?.Connected;
      this.run = nextTppaRun(this.run ?? newTppaRun(false), response, blind);
    },

    takeMeasurement(response) {
      this.measurement = {
        azimuthDeg: response.AzimuthError,
        altitudeDeg: response.AltitudeError,
        totalDeg: response.TotalError,
        // Only v3 says when it was, and may tell one from before the app was opened
        at: Date.parse(response.date) || timeSync.getServerTime(),
      };
      // What TPPA really goes by
      if (Number.isFinite(response.AlignmentTolerance))
        this.tolerance = response.AlignmentTolerance;
      this.startDeg ??= response.TotalError;
      this.trail = extendTrail(this.trail, this.measurement);
      if (this.isBelowTolerance()) {
        clearTimeout(finishedTimer);
        finishedTimer = setTimeout(() => this.fetchInfo(), FINISHED_CHECK_MS);
      }
      this.warnings = {
        errorHuge: response.InitialErrorHuge ?? false,
        errorLarge: response.InitialErrorLarge ?? false,
        declinationSpread: response.DeclinationSpreadLarge
          ? (response.DeclinationSpreadArcsec ?? 0)
          : null,
        eastWestDistance: response.NearEastWest ? (response.DistanceToEastWest ?? '?') : null,
      };
    },

    watchSilence() {
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(async () => {
        const known = await this.fetchInfo();
        if (!this.isRunning) return;
        const silent = Date.now() - lastMessageAt > GIVE_UP_MS;
        if (known === false && silent && !this.isPause) this.endRun(true);
        else this.watchSilence();
      }, SILENCE_MS);
    },

    async loadLastResult() {
      try {
        const value = (await apiService.getSetting(LAST_RESULT_KEY))?.Response?.Value;
        this.lastResult = value ? JSON.parse(value) : null;
      } catch (error) {
        console.error('Error loading the last TPPA result:', error);
      }
    },

    setRunning(isRunning) {
      if (isRunning && !this.isRunning) this.joinRun();
      else this.isRunning = isRunning;
    },
    /**
     * Ask the backend whether an alignment runs.
     * @returns {Promise<boolean | null>} false when the plugin cannot tell, null without an answer
     */
    async fetchInfo() {
      // The topic tells every change by itself, and this address takes a paused alignment for none.
      if (liveState.sourceOf('tppa') === 'v3') return true;
      try {
        const response = await apiService.getTppaInfo();
        // v3 has taken over while this was under way.
        if (liveState.sourceOf('tppa') === 'v3') return true;
        if (response?.Success) {
          if (response.IsRunning) {
            // Right after a stop the plugin may still be busy ending the run
            if (!this.isRunning && Date.now() - endedAt >= AFTERMATH_MS) this.joinRun();
          } else if (this.isRunning && Date.now() - startedAt > STARTING_MS) this.endRun(true);
          return true;
        }
        return response?.StatusCode === 404 ? false : null;
      } catch (error) {
        console.error('Error fetching TPPA info:', error);
        return null;
      }
    },

    // One-time migration source: the instance-scoped key from the client this
    // rig was first reconnected with after the update, falling back to the
    // even older global key. Both are removed once consumed.
    _readLegacySettings() {
      try {
        const scoped = localStorage.getItem(legacyInstanceKey());
        if (scoped) return JSON.parse(scoped);
        const global = localStorage.getItem(LEGACY_GLOBAL_KEY);
        if (global) return JSON.parse(global)?.settings ?? null;
      } catch (error) {
        console.error('Error reading legacy TPPA settings from localStorage:', error);
      }
      return null;
    },

    _clearLegacySettings() {
      localStorage.removeItem(legacyInstanceKey());
      localStorage.removeItem(LEGACY_GLOBAL_KEY);
    },

    // Called from a floating debounce timer in TppaPage.vue, so it must never
    // reject. A failed write is not fatal: settingsReady stays true and the
    // next edit retries. Deliberately no toast - the watcher fires on every
    // change, and an unreachable rig would spam the user.
    async saveSettings() {
      try {
        await writeSetting(BACKEND_SETTINGS_KEY, this.settings);
      } catch (error) {
        console.error('Error saving TPPA settings:', error);
      }
    },

    // Load the rig-shared settings from the backend. Called once per
    // connection from settingsStore.loadAllBackendSettings(), which runs
    // unawaited, so this must never reject.
    async loadTppaSettings() {
      // Another rig: its alignment is another one
      if (this.rig && this.rig !== rigKey()) this.clearRun();
      if (pendingStart && pendingStart.rig !== rigKey()) this.cancelStart();
      try {
        const legacy = this._readLegacySettings();
        const response = await apiService.getSetting(BACKEND_SETTINGS_KEY);

        if (response?.Response?.Value !== undefined) {
          // Merge onto defaults, not onto the in-memory values: switching to a
          // rig with nothing saved for a given field must not carry over the
          // previous rig's value.
          this.settings = { ...defaultSettings(), ...JSON.parse(response.Response.Value) };
        } else if (response?.StatusCode === 404) {
          this.settings = { ...defaultSettings(), ...(legacy ?? {}) };
          await this.saveSettings();
        } else {
          // Neither a stored value nor a clean "not found" - e.g. a 500 or an
          // empty body while the plugin restarts. Nothing was migrated, so the
          // legacy keys must survive for the next attempt.
          return;
        }

        // Only reached once the legacy data was actually consumed.
        this._clearLegacySettings();
        this.settingsReady = true;
      } catch (error) {
        // settingsReady stays false on purpose: the save watcher must not go
        // live while only the defaults are in memory, or the first edit would
        // overwrite the rig's real settings. TppaPage retries on open, and the
        // next connection re-runs loadAllBackendSettings().
        console.error('Error loading TPPA settings:', error);
      }
    },
  },
});
