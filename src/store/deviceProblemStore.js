// What went wrong with which device: the one place every page reads it from, whether the device
// was connected alone, with "connect all" or dropped out later. Filled by deviceConnection.js
// (connect attempts) and by the event history in store.js (drop-outs), read by the device rows of
// the equipment page and by the simple mode. Records only: nothing here connects a device or
// changes a setting.
import { defineStore } from 'pinia';
import apiService from '@/services/apiService';
import apiPinsService from '@/services/apiPinsService';
import { clearDisconnectIntents, takeDisconnectIntent } from '@/services/api/disconnectIntents';
import { useSecureObservatoryStore } from '@/store/secureObservatoryStore';
import { DEVICE_MAP, isOfflineDevice } from '@/utils/equipmentDevices';
import { liveSerialState } from '@/utils/serialPorts';
import { readStoredJson, writeStoredJson } from '@/utils/safeStorage';

// Devices that were connected before, as "<profile Id>|<apiAction>|<device Id>", newest last.
// Kept across app starts: a mount that worked last night needs its cable checked, not a driver.
const KNOWN_DEVICES_KEY = 'tns.knownDevices';
const KNOWN_DEVICES_MAX = 200;

// A backend that shuts down disconnects its devices first. Those are no drop-outs, but they only
// show as such once the connection to the backend breaks right after.
const SHUTDOWN_WINDOW_MS = 30000;

let attemptCounter = 0;
// What this session wrote already, so the 2 s poll does not read localStorage for every device.
const notedDevices = new Set();

const time = (value) => new Date(value ?? NaN).getTime();

/**
 * Whether the end-of-night run disconnected the device: it was connected before the run started
 * and went away after that. All three times come from the backend's clock.
 */
export function disconnectedByEndOfNight(status, { at, connectedAt }) {
  if (!status) return false;
  if (status.state === 'running') return true;
  const step = status.steps?.find((entry) => entry.id === 'disconnect');
  if (!step || step.state === 'skipped' || step.state === 'pending') return false;
  return time(connectedAt) < time(status.startedAt) && time(status.startedAt) <= time(at);
}

export const useDeviceProblemStore = defineStore('deviceProblems', {
  state: () => ({
    // apiAction -> { kind, workedBefore, detail, device, serial, at }
    //   kind    'failed' (the backend refused), 'notFound' (OFFLINE and not found again),
    //           'noAnswer' (the request got no answer), 'lost' (was connected and dropped out)
    //           or 'onstepPort' (refused by the app: the native OnStepX mount holds the USB port)
    //   device  { id, name, category } as the device list names it, '' where unknown
    //   serial  false when the running driver has no serial port at all, null when unknown
    problems: {},
    // apiAction -> number of the running connect attempt
    connecting: {},
    // The loaded profile: '' before the first one arrived, and the device and driver per slot.
    profileId: '',
    signatures: {},
    // Raised by reset(): what was still under way for the previous instance or profile is void.
    generation: 0,
  }),

  getters: {
    problemOf: (state) => (apiAction) => state.problems[apiAction] ?? null,
    isAttemptRunning: (state) => (apiAction) => apiAction in state.connecting,
  },

  actions: {
    // --- connect attempts ---------------------------------------------------------------------

    /**
     * A connect starts. An older attempt for the same device no longer counts. The problem stays
     * until the outcome is known, so the help does not vanish while the retry runs.
     */
    begin(apiAction) {
      const attempt = { apiAction, id: ++attemptCounter, cancelled: false };
      this.connecting[apiAction] = attempt.id;
      return attempt;
    },

    isCurrent(attempt) {
      return this.connecting[attempt.apiAction] === attempt.id;
    },

    succeed(attempt) {
      if (!this.isCurrent(attempt)) return;
      delete this.connecting[attempt.apiAction];
      delete this.problems[attempt.apiAction];
      takeDisconnectIntent(attempt.apiAction);
    },

    /** Declined or cancelled: that is no error, and an earlier problem is still the latest one. */
    cancel(attempt) {
      if (this.isCurrent(attempt)) delete this.connecting[attempt.apiAction];
    },

    fail(attempt, { kind = 'failed', detail = '', device = null } = {}) {
      if (!this.isCurrent(attempt)) return;
      delete this.connecting[attempt.apiAction];
      this.record(attempt.apiAction, { kind, detail, device });
    },

    // --- drop-outs ----------------------------------------------------------------------------

    /**
     * Devices that were connected and whose latest event is a disconnect:
     * [{ apiAction, at, connectedAt }]. Keeps those nobody asked for, as far as the app can tell:
     * NINA gives no reason, and a disconnect in N.I.N.A. itself or on another phone looks the same.
     */
    async noteDrops(drops) {
      const unexpected = drops.filter(({ apiAction }) => {
        const intended = takeDisconnectIntent(apiAction);
        return !intended && this.profileId && !this.isAttemptRunning(apiAction);
      });
      if (unexpected.length === 0) return;

      const generation = this.generation;
      const endOfNight = useSecureObservatoryStore();
      // Another phone may have started it, so the state known here can be old.
      if (endOfNight.supported !== false) {
        await endOfNight.refresh().catch(() => {});
      }
      if (generation !== this.generation) return;

      for (const drop of unexpected) {
        if (disconnectedByEndOfNight(endOfNight.status, drop)) continue;
        if (this.isAttemptRunning(drop.apiAction) || this.problems[drop.apiAction]) continue;
        this.record(drop.apiAction, { kind: 'lost' });
      }
    },

    /** The backend reports the device as connected: whatever was wrong is over. */
    noteConnected(apiAction, deviceId) {
      if (this.isAttemptRunning(apiAction)) return;
      if (this.problems[apiAction]) delete this.problems[apiAction];
      this.rememberDevice(apiAction, deviceId);
    },

    // --- known devices ------------------------------------------------------------------------

    deviceKey(apiAction, deviceId) {
      return `${this.profileId}|${apiAction}|${deviceId}`;
    },

    rememberDevice(apiAction, deviceId) {
      const id = deviceId || this.profileDeviceId(apiAction);
      if (!this.profileId || !id) return;
      const key = this.deviceKey(apiAction, id);
      if (notedDevices.has(key)) return;
      notedDevices.add(key);
      const known = this.knownDevices();
      if (known.includes(key)) return;
      writeStoredJson(KNOWN_DEVICES_KEY, [...known, key].slice(-KNOWN_DEVICES_MAX));
    },

    knownDevices() {
      const known = readStoredJson(KNOWN_DEVICES_KEY, []);
      return Array.isArray(known) ? known : [];
    },

    profileDeviceId(apiAction) {
      return this.signatures[apiAction]?.deviceId ?? '';
    },

    // --- records ------------------------------------------------------------------------------

    record(apiAction, { kind, detail = '', device = null }) {
      const deviceId = String(device?.Id ?? this.profileDeviceId(apiAction) ?? '');
      this.problems[apiAction] = {
        kind,
        detail,
        device: {
          id: deviceId,
          name: device?.DisplayName ?? '',
          category: device?.Category ?? '',
        },
        workedBefore:
          kind === 'lost' || this.knownDevices().includes(this.deviceKey(apiAction, deviceId)),
        serial: null,
        at: Date.now(),
      };
      this.loadDetails(apiAction, this.problems[apiAction]);
    },

    /**
     * Reads what the help needs to know about the device: how it is connected at all, and whether
     * its driver uses a serial port. Read-only; `list-devices` answers from the backend's cache.
     */
    async loadDetails(apiAction, problem) {
      const isLatest = () => this.problems[apiAction] === problem;
      try {
        if (!problem.device.category && problem.device.id) {
          // A background read for the help, which does without it when it fails
          const response = await apiService[apiAction]('list-devices', {
            suppressErrorToast: true,
          });
          const list = Array.isArray(response?.Response) ? response.Response : [];
          const entry = list.find((device) => String(device?.Id) === problem.device.id);
          if (!isLatest()) return;
          if (entry) {
            problem.device.name = entry.DisplayName ?? '';
            problem.device.category = entry.Category ?? '';
            // PHD2 shows as OFFLINE while it is not running; nothing to look for on the USB bus.
            if (
              problem.kind === 'failed' &&
              isOfflineDevice(entry) &&
              apiAction !== 'guiderAction'
            ) {
              problem.kind = 'notFound';
            }
          }
        }
        // Only the driver itself knows whether it talks over a serial port or straight over USB.
        if (problem.device.category === 'INDI' && problem.device.id) {
          const response = await apiPinsService.getINDIProperties(problem.device.id);
          const list = Array.isArray(response?.Response) ? response.Response : [];
          const live = liveSerialState(list.find((item) => item?.Device === problem.device.id));
          if (isLatest() && live) problem.serial = live.serial;
        }
      } catch (error) {
        // The help then goes by the profile alone.
        console.warn('[deviceProblems] device details not available:', error);
      }
    },

    clear(apiAction) {
      delete this.problems[apiAction];
    },

    // --- resets -------------------------------------------------------------------------------

    /** Called with every loaded profile. Another profile, device or driver: the old error is void. */
    syncProfile(profile) {
      const profileId = profile?.Id ?? '';
      if (profileId !== this.profileId) {
        this.reset();
        this.profileId = profileId;
      }
      for (const [apiAction, { section, idKey }] of Object.entries(DEVICE_MAP)) {
        const settings = profile?.[section];
        const next = {
          deviceId: String(settings?.[idKey] ?? ''),
          driver: String(settings?.IndiDriver ?? ''),
        };
        const previous = this.signatures[apiAction];
        this.signatures[apiAction] = next;
        // A running attempt changes both itself while it restarts a driver.
        if (!previous || this.isAttemptRunning(apiAction)) continue;
        if (previous.deviceId !== next.deviceId || previous.driver !== next.driver) {
          this.clear(apiAction);
        }
      }
    },

    /** The connection to the backend broke: what follows from that is not the devices' fault. */
    backendLost() {
      for (const [apiAction, problem] of Object.entries(this.problems)) {
        const byShutdown = problem.kind === 'lost' && Date.now() - problem.at < SHUTDOWN_WINDOW_MS;
        if (problem.kind === 'noAnswer' || byShutdown) this.clear(apiAction);
      }
      clearDisconnectIntents();
    },

    reset() {
      this.generation++;
      this.problems = {};
      this.connecting = {};
      this.signatures = {};
      this.profileId = '';
      clearDisconnectIntents();
    },
  },
});
