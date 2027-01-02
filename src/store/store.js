import { defineStore } from 'pinia';
import apiService from '@/services/apiService';
import apiPinsService from '@/services/apiPinsService';
import { useSettingsStore } from '@/store/settingsStore';
import { usePinsStore } from '@/store/pinsStore';
import { useToastStore } from '@/store/toastStore';
import { useImagetStore } from './imageStore';
import { useAutofocusStore } from '@/store/autofocusStore';
import { useProgressStore } from '@/store/progressStore';
import { useSessionTimelineStore } from '@/store/sessionTimelineStore';
import { useSecureObservatoryStore } from '@/store/secureObservatoryStore';
import { useLivestackStore } from '@/plugins/livestack/store/livestackStore';
import { useNightSummaryStore } from '@/plugins/nightsummary/store/nightsummaryStore';
import { useGuiderStore } from '@/store/guiderStore';
import { useTppaStore } from '@/store/tppaStore';
import { useCameraStore } from '@/store/cameraStore';
import { useFramingStore } from '@/store/framingStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { useDialogStore } from '@/store/dialogStore';
import { useLogStore } from '@/store/logStore';
import { useFlatassistantStore } from '@/store/flatassistantStore';
import * as rigConnections from '@/services/rig/rigConnections';
import liveState from '@/services/rig/liveState';
import { rigInfo } from '@/services/rig/rigInfo';
import { getDeviceDateTimePayload, parsePinsTimeToSeconds } from '@/utils/pinsTimeUtils';
import { createPoller } from '@/utils/poller';
import { withoutHtmlPage } from '@/utils/embeddedHtml';
import { isMountLocationSyncError, mountSiteDiffers } from '@/utils/profileLocation';
import { abortInFlightRequests } from '@/utils/httpLifecycle';
import { takeProfileStale } from '@/services/api/profileStaleness';
import { handleFailureEvent, isBackendRefusal } from '@/utils/backendErrors';
import { useDeviceProblemStore } from '@/store/deviceProblemStore';
import { DEVICE_SLOTS } from '@/utils/deviceSlots';
import { expireDisconnectIntent } from '@/services/api/disconnectIntents';

// Serialized snapshots of the last payload written per state key (module-level,
// deliberately non-reactive). Used by setInfoIfChanged() so the 2s poll only
// touches the store when the backend data actually changed - every write swaps
// the object reference and re-renders all consumers, even for identical data.
let lastWrittenInfoJson = {};

// After a negative PINS-detection result, re-probe on this cadence instead of
// staying silenced for the rest of the session (see checkForPINS()).
const PINS_RECHECK_INTERVAL_MS = 15000;

// A plugin without the sequence controller only gains it through an update, which needs a
// NINA restart and therefore a reconnect (clearAllStates) - so a negative probe is only
// repeated rarely, as a safety net for a transient wrong answer.
const SEQUENCE_EDITOR_RECHECK_INTERVAL_MS = 60000;

// A failed PINS time sync is retried, but not on every 2s poll cycle.
export const TIME_SYNC_RETRY_INTERVAL_MS = 30000;

// The time sync awaits two daemon calls and the poll runs every 2s; module-level
// (not reactive state) so overlapping cycles cannot each send their own set request.
let timeSyncInFlight = null;
// Bumped whenever the sync state is reset, so an attempt started before the reset
// (e.g. aborted on resume) cannot write its outcome over the fresh state.
let timeSyncGeneration = 0;

// The active profile is ~20 kB and was the largest payload of the 2s poll while
// rarely changing. Writes from the app mark it stale (profileStaleness.js), so
// this interval only bounds how long a change made elsewhere (NINA UI, another
// client) takes to show up.
const PROFILE_REFRESH_INTERVAL_MS = 10000;
let loadedProfileVersion = null;
// The running request of refreshConnections()
let connectionsRequest = null;
// Whether v3 said last whether the camera is connected, or only the event history
let isCameraKnownByV3 = false;
// Devices v3 has reported as gone before the event history had it
const dropsWithoutEvent = new Set();

/** Which state of the profile v3 announces, null while it does not. */
function profileVersion() {
  const topic = liveState.delivered('profile');
  return topic ? `${liveState.session} ${topic.id} ${topic.revision}` : null;
}

// Initial profileInfo shape. Also used by switchBackend() to drop the previous
// instance's profile (readers like capturePhoto's SnapShotControlSettings.Save
// must not see another instance's values until the new profile is fetched).
const defaultProfileInfo = () => ({
  CameraSettings: {
    MinFlatExposureTime: 0,
    MaxFlatExposureTime: 0,
  },
  FlatWizardSettings: {
    HistogramTolerance: 0,
    HistogramMeanTarget: 0,
    FlatCount: 0,
    DarkFlatCount: 0,
  },
  TelescopeSettings: {
    Id: 'Celestron AVX',
  },
  FilterWheelSettings: {
    Id: 'ZWO EFW',
  },
  FocuserSettings: {
    Id: 'ZWO EAF',
  },
  RotatorSettings: {
    Id: 'Mock Rotator',
  },
  GuiderSettings: {
    GuiderName: 'PHD2_Single',
  },
  FlatDeviceSettings: {
    Id: 'Mock Flat Device',
  },
  DomeSettings: {
    Id: 'Mock Dome',
  },
  SwitchSettings: {
    Id: 'Mock Switch',
  },
  WeatherDataSettings: {
    Id: 'Mock Weather',
  },
  SafetyMonitorSettings: {
    Id: 'Mock Safety',
  },
  FramingAssistantSettings: {
    LastSelectedImageSource: 'SKYATLAS',
    CameraWidth: 3001,
    CameraHeight: 1501,
  },
  PlateSolveSettings: {
    Gain: 0,
    ExposureTime: 0,
  },
  ImageFileSettings: {
    FilePattern: '',
    FilePatternDARK: '',
    FilePatternBIAS: '',
    FilePatternFLAT: '',
    FileType: 'TIFF',
  },
  SnapShotControlSettings: {
    Save: false,
    Gain: 0,
  },
  AstrometrySettings: {
    Latitude: 0,
    Longitude: 0,
    Elevation: 0,
  },
  MeridianFlipSettings: {
    MinutesAfterMeridian: 0,
    MaxMinutesAfterMeridian: 0,
    PauseTimeBeforeMeridian: 0,
    Recenter: false,
    SettleTime: 0,
    UseSideOfPier: false,
    AutoFocusAfterFlip: false,
    RotateImageAfterFlip: false,
  },
});

// Device info polled on every tick while the device is connected:
// [connection flag, response key for handleApiResponses, request].
// The store field of a response is named after its key: cameraResponse -> cameraInfo.
const DEVICE_INFO_REQUESTS = [
  ['isCameraConnected', 'cameraResponse', () => apiService.cameraAction('info')],
  ['isGuideCameraConnected', 'guideCameraResponse', () => apiService.guideCameraAction('info')],
  ['isMountConnected', 'mountResponse', () => apiService.mountAction('info')],
  ['isFilterConnected', 'filterResponse', () => apiService.filterAction('info')],
  ['isRotatorConnected', 'rotatorResponse', () => apiService.rotatorAction('info')],
  ['isFocuserConnected', 'focuserResponse', () => apiService.focusAction('info')],
  ['isFocuserConnected', 'focuserAfResponse', () => apiService.focuserAfAction('info')],
  ['isGuiderConnected', 'guiderResponse', () => apiService.guiderAction('info')],
  ['isFlatdeviceConnected', 'flatdeviceResponse', () => apiService.flatdeviceAction('info')],
  ['isDomeConnected', 'domeResponse', () => apiService.domeAction('info')],
  ['isSafetyConnected', 'safetyResponse', () => apiService.safetyAction('info')],
  ['isWeatherConnected', 'weatherResponse', () => apiService.weatherAction('info')],
  ['isSwitchConnected', 'switchResponse', () => apiService.switchAction('info')],
];
const infoKeyOf = (responseKey) => responseKey.replace(/Response$/, 'Info');

export const apiStore = defineStore('store', {
  state: () => ({
    apiPort: null,
    // See setWorksWithoutNinaApi()
    worksWithoutNinaApi: false,
    // Bumped by switchBackend(), i.e. whenever the endpoint changes in place
    // (onboarding; post-onboarding switches reload the page instead).
    // fetchAllInfos() cycles capture it at entry and bail after each await once
    // it moved on, so an in-flight cycle for the OLD instance can neither write
    // its apiPort back nor tear down the freshly built session via its error
    // branches. Deliberately NOT reset in clearAllStates().
    connectionEpoch: 0,
    pinsFaults: { underVoltage: false, usbOverCurrent: false },
    showPowerFault: false,
    powerUnconfirmed: false,
    isPINS: false,
    isPinsCheckDone: false,
    // Latches true after the PINS mode is resolved the first time and stays true
    // across the periodic re-probe (which toggles isPinsCheckDone back to false).
    // The UI gates its "still detecting" spinner on this so a background re-probe
    // never tears the page down and remounts it. Reset only on clearAllStates().
    pinsCheckResolvedOnce: false,
    pinsCheckNegativeCount: 0,
    pinsLastNegativeCheckAt: 0,
    // Whether the TNS plugin serves the id-based sequence editor (/api/sequence/*).
    // null = not probed yet. Feature-detected instead of tied to isPINS, because the same
    // plugin runs on Windows NINA and on PINS. Read it through sequenceEditorAvailable.
    sequenceEditorSupported: null,
    sequenceEditorLastNegativeCheckAt: 0,
    isTimeSynced: false,
    // Earliest Date.now() for the next attempt after a failed time sync (0 = no wait).
    timeSyncRetryAt: 0,
    intervalIdGraph: null,
    lastEventHistoryFetch: 0,
    lastProfileFetch: 0,
    profileInfo: defaultProfileInfo(),
    // Whether profileInfo is the backend's profile yet: 'loading' until the first answer of a
    // session, then 'ready' - or 'error' when the backend answered without a profile. Until it is
    // 'ready', an empty existingEquipmentList does not mean that there are no devices.
    profileStatus: 'loading',
    cameraInfo: { Connected: false, IsExposing: false, BinningModes: [], ReadoutModes: [] },
    // PINS' guide camera slot (/equipment/guidecamera). Stays disconnected against official NINA.
    guideCameraInfo: { Connected: false, IsExposing: false, BinningModes: [] },
    mountInfo: { Connected: false, TrackingMode: null },
    filterInfo: { Connected: false },
    focuserInfo: { Connected: false, CanReverse: false, CanSetMaxStep: false },
    rotatorInfo: { Connected: false },
    focuserAfInfo: { Connected: false },
    guiderInfo: { Connected: false },
    flatdeviceInfo: { Connected: false },
    domeInfo: { Connected: false },
    safetyInfo: { Connected: false, IsSafe: false },
    switchInfo: { Connected: false },
    weatherInfo: { Connected: false },
    afTimestampLastStart: null,
    afCurveData: [],
    // The last autofocus was cancelled by the user (the plugin reports that as an error)
    afCancelled: false,
    attemptsToConnect: 0,
    isBackendReachable: false,
    isWebSocketConnected: false,
    isTnsPluginConnected: false,
    isApiConnected: false,
    isApiVersionNewerOrEqual: false,
    isTnsPluginVersionNewerOrEqual: false,
    filterName: 'unbekannt',
    filterNr: null,
    imageData: null,
    imageSavePath: null,
    isLoadingImage: false,
    captureRunning: false,
    existingEquipmentList: [],
    currentLanguage: 'en',
    showSettings: false,
    showFocuser: false,
    showMount: false,
    showSkyAtlas: false,
    skyAtlasPlan: null,
    minimumApiVersion: '2.2.11.0',
    minimumTnsPluginVersion: '1.2.0.0',
    currentApiVersion: null,
    currentTnsPluginVersion: null,
    currentPinsVersion: null,
    isApiVersionNewerOrEqual: false,
    isTnsPluginVersionNewerOrEqual: false,
    mount: {
      currentTab: 'showMount',
    },
    focuser: {
      currentTab: 'showFocus',
    },
    closeErrorModal: false,
    // Why the last connection attempt failed, null while connected or before the first attempt:
    // { type: 'unreachable' | 'tnsVersion' | 'api' | 'apiVersion' | 'liveUpdates' }, the version
    // types with { current, minimum }. Survives clearAllStates(), which runs on every failure.
    connectionIssue: null,
    connectingAttempts: 2,
    setupCheckConnectionDone: false,
    pageReturnedFromBackground: false,
    pageReturnTime: null,
    isRedirecting: false,
    backendReachableTimeoutId: null,
    // Set by the first event history of a session: only later histories can show a connect
    // that really happened, the first one just lists what was connected already.
    eventHistoryBaselineKnown: false,
    isMountConnected: false,
    isCameraConnected: false,
    isGuideCameraConnected: false,
    isFilterConnected: false,
    isRotatorConnected: false,
    isFocuserConnected: false,
    isGuiderConnected: false,
    isFlatdeviceConnected: false,
    isDomeConnected: false,
    isSwitchConnected: false,
    isWeatherConnected: false,
    isSafetyConnected: false,
    lastImageStats: null,
  }),

  getters: {
    // Some drivers (e.g. ZWO AM5N) leave Slewing set after a park slew has
    // finished. AtPark rules out a running slew, so AtPark wins.
    mountIsSlewing: (state) => Boolean(state.mountInfo.Slewing) && !state.mountInfo.AtPark,

    // A parked mount rejects tracking changes and axis moves. AtPark is only meaningful
    // while the mount is connected; on disconnect mountInfo is reset to
    // { Connected: false, TrackingMode: null } and AtPark is undefined.
    mountIsParked: (state) => Boolean(state.mountInfo.Connected && state.mountInfo.AtPark),

    // The guider only counts as running while it actually guides or calibrates.
    // Every other PHD2 app state (Stopped, Looping, Selected, Paused, LostLock)
    // still allows changing settings.
    guiderIsRunning: (state) => ['Guiding', 'Calibrating'].includes(state.guiderInfo?.State),

    // The id-based sequence editor (SequenceV2Page) instead of the legacy NINA view.
    sequenceEditorAvailable: (state) => state.isPINS || state.sequenceEditorSupported === true,

    // Still waiting for the PINS check or the sequence editor probe to answer.
    sequenceEditorDetectionPending: (state) =>
      state.isTnsPluginConnected &&
      !state.isPINS &&
      (!state.pinsCheckResolvedOnce || state.sequenceEditorSupported === null),
  },

  actions: {
    /**
     * The info of every connected device, requested in parallel: { cameraResponse, ... }.
     * Each response is keyed by what was requested, not by the connection flags afterwards:
     * a CONNECTED/DISCONNECTED event can flip a flag while the requests are in flight (e.g. the
     * native guider connecting its guide camera) and would shift every later response onto the
     * wrong device. A device whose state v3 delivers is not asked.
     */
    async fetchDeviceInfos() {
      // While v3 delivers, the ninaAPI is asked only for a device v3 cannot read; there may be none. The
      // autofocus has an address of our own plugin.
      const isAskable = (key) =>
        !this.worksWithoutNinaApi ||
        key === 'focuserAfResponse' ||
        liveState.hasFailed(infoKeyOf(key));
      const pending = DEVICE_INFO_REQUESTS.filter(
        ([flag, key]) => this[flag] && isAskable(key) && !liveState.owns(infoKeyOf(key))
      );
      const responses = await Promise.all(pending.map(([, , request]) => request()));
      return Object.fromEntries(pending.map(([, key], index) => [key, responses[index]]));
    },

    /**
     * Asks one connected device for its info ahead of the 2 s poll, e.g. to confirm a command.
     * @param {string} device prefix of its key in DEVICE_INFO_REQUESTS, e.g. 'flatdevice'
     */
    async refreshDeviceInfo(device) {
      const startEpoch = this.connectionEpoch;
      const [flag, key, request] = DEVICE_INFO_REQUESTS.find(
        ([, responseKey]) => responseKey === `${device}Response`
      );
      // v3 sends a change by itself, at most a second after NINA knows it.
      if (!this[flag] || this.worksWithoutNinaApi || liveState.owns(infoKeyOf(key))) return;
      const response = await request();
      if (this.connectionEpoch !== startEpoch || !this[flag]) return;
      this.handleApiResponses({ [key]: response });
    },

    // Called on every failed attempt; the same issue again must not re-trigger watchers.
    setConnectionIssue(type, details = {}) {
      if (this.connectionIssue?.type === type) return;
      this.connectionIssue = { type, ...details };
    },

    async fetchAllInfos() {
      // Staleness guard: if switchBackend() bumps the epoch while this cycle
      // is parked on an await, every result below belongs to the OLD instance.
      // Each checkpoint bails BEFORE the result is inspected, so a stale cycle
      // can neither write the old apiPort nor hit a clearAllStates() error
      // branch against the new session.
      const startEpoch = this.connectionEpoch;
      const isStale = () => this.connectionEpoch !== startEpoch;

      const toastStore = useToastStore();
      //const settingsStore = useSettingsStore();
      //this.isPINS = settingsStore.isPinsEnabled;

      const tryWithRetry = async (fn, retries = 1, delay = 2000) => {
        let result = null;
        for (let attempt = 0; attempt <= retries; attempt++) {
          try {
            result = await fn();
            //console.log(fn, 'Attempt', attempt);
            if (result) break;
          } catch (e) {
            // ignore error, continue retrying
          }
          if (attempt < retries) await new Promise((resolve) => setTimeout(resolve, delay));
        }
        return result;
      };

      if (!this.isBackendReachable) this.closeErrorModal = false;

      // While disconnected (or right after a resume, when the pool may hold
      // dead sockets), probe fast and without inner retries: the 2s poller IS
      // the retry loop, and stacking 3 attempts x 10s per probe inside one
      // cycle means the user stares at the splash for ~36s after the network
      // returns. The long timeout + inner retries only stay in place while the
      // backend is reachable, where they prevent a single slow response from
      // tearing the whole session down (clearAllStates).
      const probingWhileDisconnected =
        !this.isBackendReachable || this.isPageRecentlyReturnedFromBackground();
      const probeTimeout = probingWhileDisconnected ? 3000 : undefined;
      const probeRetries = probingWhileDisconnected ? 0 : this.connectingAttempts;

      try {
        //const tnsVersionResponse = await apiService.fetchTnsPluginVersion(); //Check if Plugin is reachable
        const tnsVersionResponse = await tryWithRetry(
          () => apiService.fetchTnsPluginVersion(probeTimeout),
          probeRetries
        );
        if (isStale()) return;
        if (!tnsVersionResponse) {
          console.warn('TNS-Plugin not reachable');
          this.setConnectionIssue('unreachable');
          this.isTnsPluginConnected = false;
          this.clearAllStates();
          return;
        } else {
          this.isTnsPluginConnected = true;

          //console.log('TNS Plugin reachable');
          //Check the plugin version
          if (!this.isTnsPluginVersionNewerOrEqual) {
            this.currentTnsPluginVersion = tnsVersionResponse.version;
            this.isTnsPluginVersionNewerOrEqual = this.checkVersionNewerOrEqual(
              this.currentTnsPluginVersion,
              this.minimumTnsPluginVersion
            );
            if (!this.isTnsPluginVersionNewerOrEqual) {
              console.warn('TNS version incompatible', this.currentTnsPluginVersion);
              this.setConnectionIssue('tnsVersion', {
                current: this.currentTnsPluginVersion,
                minimum: this.minimumTnsPluginVersion,
              });
              this.clearAllStates();
              this.isTnsPluginVersionNewerOrEqual = false;
              return;
            }
            this.isTnsPluginVersionNewerOrEqual = true;
            console.log('TNS Plugin Version:', this.currentTnsPluginVersion);
          }
        }

        // Decides which way everything below takes to the ninaAPI.
        const hasAnswered = await rigConnections.askRig(probeTimeout);
        if (isStale()) return;
        if (!hasAnswered) {
          this.setConnectionIssue('unreachable');
          return;
        }

        const source = await rigConnections.whoDelivers();
        if (isStale()) return;
        // Known within seconds: either the state arrives or the attempt to read it fails.
        if (source === 'pending') return;
        this.setWorksWithoutNinaApi(source === 'v3');
        // Else in checkForPINS(), once the ninaAPI has answered as well
        if (source === 'v3') this.takeHost(rigInfo.host);

        if (!this.apiPort && !this.worksWithoutNinaApi) {
          //fetch API Port
          //const response = await apiService.fetchApiPort();
          const response = await tryWithRetry(
            () => apiService.fetchApiPort(probeTimeout),
            probeRetries
          );
          if (isStale()) return;
          //console.log('API Port response:', response);
          if (!response) {
            console.error('API not reachable');
            this.setConnectionIssue('api');
            this.isApiConnected = false;
            this.apiPort = null;
            this.clearAllStates();
            return;
          }
          if (response.data === -1) {
            console.error('API not reachable');
            this.setConnectionIssue('api');
            this.isApiConnected = false;
            this.apiPort = null;
            this.clearAllStates();
            return;
          }
          this.apiPort = response.data;
          console.log('api Port:', this.apiPort);
          this.isApiConnected = true;
        }

        // Prüfe API-Version bei jedem Durchlauf (validiert auch dass API erreichbar ist)
        if (!this.worksWithoutNinaApi) {
          //const responseApoVersion = await apiService.fetchApiVersion();
          const responseApiVersion = await tryWithRetry(
            () => apiService.fetchApiVersion(probeTimeout),
            probeRetries
          );
          if (isStale()) return;
          //console.log('API Version response:', responseApiVersion);
          // null = all attempts failed (fetchApiVersion maps network errors to
          // null); without this check a null would fall through to the else
          // branch and mark the API as connected.
          if (!responseApiVersion || responseApiVersion.Success === false) {
            console.warn('API-Plugin not reachable');
            this.setConnectionIssue('api');
            this.clearAllStates();
            return;
          } else {
            // API ist erreichbar!
            this.isApiConnected = true;

            //Check the API version (nur beim ersten Mal)
            if (!this.isApiVersionNewerOrEqual) {
              this.currentApiVersion = responseApiVersion.Response;

              this.isApiVersionNewerOrEqual = this.checkVersionNewerOrEqual(
                this.currentApiVersion,
                this.minimumApiVersion
              );

              if (!this.isApiVersionNewerOrEqual) {
                console.warn('API version incompatible', this.currentApiVersion);
                this.setConnectionIssue('apiVersion', {
                  current: this.currentApiVersion,
                  minimum: this.minimumApiVersion,
                });
                this.clearAllStates();
                return;
              }
              console.log('API Version:', this.currentApiVersion);
              this.isApiVersionNewerOrEqual = true;
            }
          }
        }

        // checkForPINS() owns its own "already done / re-probe after cooldown"
        // logic internally, so it must be called every cycle - gating it on
        // !isPinsCheckDone here would make the periodic negative-result re-probe
        // (PINS may come up after NINA) permanently unreachable.
        if (this.isApiVersionNewerOrEqual) {
          await this.checkForPINS();
          if (isStale()) return;
          await this.checkSequenceEditorSupport();
          if (isStale()) return;
        }

        try {
          const isNewSocket = await rigConnections.openEvents((message) =>
            this.handleWebSocketMessage(message)
          );
          if (isStale()) return;
          if (isNewSocket) {
            this.isWebSocketConnected = true;
            // Initial image history load after WS connect
            await rigConnections.openImages();
            if (isStale()) return;
          }
        } catch (error) {
          // Connect failed or timed out; the service will keep retrying via its
          // own reconnect loop.
          console.warn('[API Store] WebSocket connection failed or timeout:', error.message);
          // Can still be true: the close of a replaced socket is reported late or never.
          this.isWebSocketConnected = false;
        }

        rigConnections.openNotifications((notification) => this.showNotification(notification));

        // If all conditions are met, mark backend as reachable
        if (
          this.isApiConnected &&
          this.isTnsPluginConnected &&
          this.isApiVersionNewerOrEqual &&
          this.isTnsPluginVersionNewerOrEqual &&
          this.isWebSocketConnected
        ) {
          if (!this.isBackendReachable) {
            const settingsStore = useSettingsStore();
            settingsStore.loadAllBackendSettings();
          }
          this.isBackendReachable = true;
          this.connectionIssue = null;
          this.attemptsToConnect = 0;
          //console.log('Backend is reachable', new Date().toLocaleTimeString());
        } else if (this.attemptsToConnect < 5) {
          // Backend ist NICHT erreichbar - Flag explizit auf false setzen
          this.isBackendReachable = false;
          this.setConnectionIssue('liveUpdates');
          this.attemptsToConnect += 1;
          // WICHTIG: Bei Backend-Ausfall auch Equipment-Anfragen überspringen!
          console.log(
            'Backend not reachable, attempt',
            this.attemptsToConnect,
            new Date().toLocaleTimeString()
          );
          return; // Equipment-Anfragen überspringen wenn Backend nicht erreichbar
        } else {
          this.clearAllStates();
          this.setConnectionIssue('liveUpdates');
          console.warn(
            'Backend not reachable after multiple attempts, clearing states',
            new Date().toLocaleTimeString()
          );
        }

        // Fetch event history only every 15 seconds (or on startup if lastEventHistoryFetch = 0)
        const now = Date.now();
        if (this.lastEventHistoryFetch === 0 || now - this.lastEventHistoryFetch >= 15000) {
          //console.log('[Store] Fetch history');
          const eventHistoryResponse = await apiService.getEventHistory();
          if (isStale()) return;

          // Process event history to determine connection status. Without an answer the connection
          // states are unknown, so ask again in the next cycle instead of in 15 seconds.
          if (this.processEventHistory(eventHistoryResponse)) this.lastEventHistoryFetch = now;
        }

        liveState.publish();
        const deviceResponses = await this.fetchDeviceInfos();
        if (isStale()) return;

        const responseData = {
          imageHistoryResponse: null,
          cameraResponse: null,
          guideCameraResponse: null,
          mountResponse: null,
          filterResponse: null,
          rotatorResponse: null,
          focuserResponse: null,
          focuserAfResponse: null,
          guiderResponse: null,
          flatdeviceResponse: null,
          domeResponse: null,
          safetyResponse: null,
          weatherResponse: null,
          switchResponse: null,
          ...deviceResponses,
        };

        this.handleApiResponses(responseData);
        this.noteConnectedDevices();
        // Last: nothing the user sees may depend on it.
        liveState.compare(deviceResponses);
      } catch (error) {
        console.error('Error fetching information:', error);
      }
      if (isStale()) return;
      if (this.isProfileOutdated()) {
        await this.fetchProfilInfos();
        if (isStale()) return;
      }
      //when the backend is accessible again close modal
      if (this.isBackendReachable && !this.closeErrorModal) {
        this.closeErrorModal = true;
        console.log('Backend is reachable');
        toastStore.newMessage = false;
      }
    },

    async loadImageHistory() {
      const startEpoch = this.connectionEpoch;
      try {
        const historyResponse = await apiService.imageHistoryAll();
        if (this.connectionEpoch !== startEpoch) return;
        // v3 has taken over while this was under way.
        if (liveState.sourceOf('images') === 'v3') return;
        if (historyResponse?.Success) {
          this.imageHistoryInfo = historyResponse.Response;
        }
      } catch (e) {
        console.warn('[API Store] Could not load initial image history:', e.message);
      }
    },

    // For everything that was asked from the ninaAPI. A device v3 delivers has one writer,
    // liveState.js: an answer that was still under way must not win over it.
    setInfoIfChanged(key, payload) {
      if (liveState.owns(key)) return false;
      return this.writeInfo(key, payload);
    },

    // Writes only when the payload differs from the last written one; returns
    // whether a write happened so callers can skip derived updates too.
    writeInfo(key, payload) {
      const json = JSON.stringify(payload);
      if (lastWrittenInfoJson[key] === json) return false;
      lastWrittenInfoJson[key] = json;
      this[key] = payload;
      return true;
    },

    clearAllStates() {
      // A sequence target being edited in the atlas belongs to this session.
      if (this.skyAtlasPlan?.edit) this.showSkyAtlas = false;
      this.skyAtlasPlan = null;
      // The reset below writes defaults directly, bypassing the cache; without
      // clearing it, an identical post-reconnect payload would be skipped and
      // the state would stay stuck at the cleared defaults.
      lastWrittenInfoJson = {};
      this.isBackendReachable = false;
      this.isApiConnected = false;
      this.isTnsPluginConnected = false;
      this.isWebSocketConnected = false;
      this.isApiVersionNewerOrEqual = false;
      this.isTnsPluginVersionNewerOrEqual = false;
      this.apiPort = null;
      this.worksWithoutNinaApi = false;
      this.attemptsToConnect = 0;
      this.lastEventHistoryFetch = 0;
      this.eventHistoryBaselineKnown = false;
      this.lastProfileFetch = 0;
      this.showPowerFault = false;
      this.pinsFaults = { underVoltage: false, usbOverCurrent: false };
      this.powerUnconfirmed = false;
      this.isPINS = false;
      this.isPinsCheckDone = false;
      this.pinsCheckResolvedOnce = false;
      this.pinsCheckNegativeCount = 0;
      this.sequenceEditorSupported = null;
      this.sequenceEditorLastNegativeCheckAt = 0;
      this.resetTimeSync();
      this.imageHistoryInfo = null;
      this.lastImageStats = null;

      // Clear equipment connection flags
      this.isMountConnected = false;
      this.isCameraConnected = false;
      this.isGuideCameraConnected = false;
      this.isFilterConnected = false;
      this.isRotatorConnected = false;
      this.isFocuserConnected = false;
      this.isGuiderConnected = false;
      this.isFlatdeviceConnected = false;
      this.isDomeConnected = false;
      this.isSwitchConnected = false;
      this.isWeatherConnected = false;
      this.isSafetyConnected = false;

      // Clear equipment info from previous instance
      this.cameraInfo = { Connected: false, IsExposing: false, BinningModes: [], ReadoutModes: [] };
      this.guideCameraInfo = { Connected: false, IsExposing: false, BinningModes: [] };
      this.mountInfo = { Connected: false, TrackingMode: null };
      this.filterInfo = { Connected: false };
      this.focuserInfo = { Connected: false, CanReverse: false, CanSetMaxStep: false };
      this.rotatorInfo = { Connected: false };
      this.focuserAfInfo = { Connected: false };
      this.guiderInfo = { Connected: false };
      this.flatdeviceInfo = { Connected: false };
      this.domeInfo = { Connected: false };
      this.safetyInfo = { Connected: false, IsSafe: false };
      this.switchInfo = { Connected: false };
      this.weatherInfo = { Connected: false };

      // Clear other instance-specific state
      this.filterName = 'unbekannt';
      this.filterNr = null;
      this.existingEquipmentList = [];
      this.profileStatus = 'loading';
      useDeviceProblemStore().backendLost();
      this.imageData = null;
      this.afCurveData = [];
      this.afTimestampLastStart = null;
      this.afCancelled = false;
      this.currentApiVersion = null;
      this.currentTnsPluginVersion = null;
      this.currentPinsVersion = null;

      rigConnections.closeAll();

      // Clear progress data from the previous instance
      const progressStore = useProgressStore();
      progressStore.clearAll();

      // Session timeline mirrors backend buffers of the previous instance
      useSessionTimelineStore().reset();

      // Ask the next session again whether the plugin has "End night"
      useSecureObservatoryStore().forgetSupport();

      // Clear autofocus data from the previous instance
      const autofocusStore = useAutofocusStore();
      autofocusStore.clearAutofocusData();

      // Drop the solved camera rotation: it belongs to the previous instance
      // and must not leak into the next one.
      useFramingStore().resetSolvedRotation();

      // Stop any client-driven capture loop/countdown: it would otherwise
      // survive the teardown and start commanding the next backend's camera.
      const cameraStore = useCameraStore();
      cameraStore.resetCaptureState();

      // Clear guider graph data and stop polling
      const guiderStore = useGuiderStore();
      guiderStore.stopFetching();
      guiderStore.stopDarkLibraryBuildPolling();
      guiderStore.$patch({
        RADistanceRaw: [],
        DECDistanceRaw: [],
        raDuration: [],
        decDuration: [],
        chartInfo: [],
        phd2Connection: [],
        phd2Status: [],
        phd2StarLostInfo: [],
        phd2StarLost: false,
        phd2IsConnected: false,
        phd2StarInfo: null,
        phd2CalibrationMessage: null,
        phd2EquipmentProfiles: [],
        phd2CurrentEquipment: [],
        phd2Cameras: [],
        phd2SelectedCameraIndex: null,
        phd2SelectedCameraName: null,
        phd2SelectedMountIndex: null,
        phd2SelectedMountName: null,
      });

      // Stop sequence editor polling and drop its data from the previous
      // instance. The available* lists must be cleared too: their fetchers
      // return early when the list is non-empty, so a stale cache from another
      // instance (different plugins installed) would never be refreshed.
      const sequenceV2Store = useSequenceV2Store();
      sequenceV2Store.stopPolling();
      sequenceV2Store.$patch({
        data: [],
        loaded: false,
        revision: null,
        statusEndpointSupported: null,
        availableItems: [],
        availableTriggers: [],
        availableConditions: [],
      });

      // Clear sequence data from the previous instance
      const sequenceStore = useSequenceStore();
      sequenceStore.$patch({
        sequenceInfo: [],
        sequenceIsLoaded: false,
        sequenceRunning: false,
        targetName: '',
        lastTargetName: '',
        imageTargetNames: {},
        runningItems: [],
        runningConditions: [],
        firstLoad: true,
      });

      // Clear dialog data from the previous instance
      const dialogStore = useDialogStore();
      dialogStore.$patch({
        dialogs: [],
        dialogCount: 0,
        meridianFlipData: null,
      });

      // Clear log data from the previous instance
      const logStore = useLogStore();
      logStore.$patch({
        LogsInfo: { logs: [] },
        focuserData: [],
        foundPos: 0,
      });

      // Clear livestack state from the previous instance
      const livestackStore = useLivestackStore();
      livestackStore.$patch({
        availableImages: [],
        availableTargets: [],
        availableFilters: [],
        selectedFilter: null,
        selectedTarget: null,
        currentImageTarget: null,
        currentImageFilter: null,
        currentImageUrl: null,
        currentImageRevision: null,
        lastImageUpdate: null,
        status: 'stopped',
        stacksRead: false,
        followPaused: false,
      });

      // Clear night summary state from the previous instance
      const nightSummaryStore = useNightSummaryStore();
      nightSummaryStore.$patch({
        pluginInstalled: null,
        settings: null,
        settingsLoading: false,
        settingsSaving: false,
        settingsError: null,
        filterNames: [],
        emailTestStatus: null,
        discordTestStatus: null,
        pushoverTestStatus: null,
        emailTesting: false,
        discordTesting: false,
        pushoverTesting: false,
        sessions: [],
        selectedSessionId: null,
        sessionDetail: null,
        loadingSessions: false,
        loadingDetail: false,
        resendingSession: false,
        resendStatus: null,
        error: null,
        deleteError: null,
      });
    },

    handleApiResponses({
      imageHistoryResponse,
      cameraResponse,
      guideCameraResponse,
      mountResponse,
      filterResponse,
      rotatorResponse,
      focuserResponse,
      focuserAfResponse,
      guiderResponse,
      flatdeviceResponse,
      domeResponse,
      safetyResponse,
      weatherResponse,
      switchResponse,
    }) {
      if (imageHistoryResponse?.Success) {
        this.setInfoIfChanged('imageHistoryInfo', imageHistoryResponse.Response);
      }

      if (cameraResponse?.Success) {
        this.setInfoIfChanged('cameraInfo', cameraResponse.Response);
      } else if (cameraResponse) {
        console.error('Error in camera API response:', cameraResponse.Error);
      }

      if (guideCameraResponse?.Success) {
        this.setInfoIfChanged('guideCameraInfo', guideCameraResponse.Response);
      } else if (guideCameraResponse) {
        console.error('Error in guide camera API response:', guideCameraResponse.Error);
      }

      if (mountResponse?.Success) {
        this.setInfoIfChanged('mountInfo', mountResponse.Response);
      } else if (mountResponse) {
        console.error('Error in mount API response:', mountResponse.Error);
      }

      if (filterResponse?.Success) {
        this.setInfoIfChanged('filterInfo', filterResponse.Response);
      } else if (filterResponse) {
        console.error('Error in filter API response:', filterResponse.Error);
      }

      if (rotatorResponse?.Success) {
        this.setInfoIfChanged('rotatorInfo', rotatorResponse.Response);
      } else if (rotatorResponse) {
        console.error('Error in rotator API response:', rotatorResponse.Error);
      }

      if (focuserResponse?.Success) {
        this.setInfoIfChanged('focuserInfo', focuserResponse.Response);
      } else if (focuserResponse) {
        console.error('Error in focuser API response:', focuserResponse.Error);
      }

      if (focuserAfResponse?.Success) {
        // Only a new run: a poll sent before the cancel may still report the old one running
        const isNew = focuserAfResponse.autofocus_running && !this.focuserAfInfo?.autofocus_running;
        if (isNew && !liveState.owns('focuserAfInfo')) {
          this.afCancelled = false;
        }
        this.setInfoIfChanged('focuserAfInfo', focuserAfResponse);
      } else if (focuserAfResponse) {
        console.error('Error in focuser AF API response:', focuserAfResponse.Error);
      }

      if (safetyResponse?.Success) {
        this.setInfoIfChanged('safetyInfo', safetyResponse.Response);
      } else if (safetyResponse) {
        console.error('Error in safety API response:', safetyResponse.Error);
      }

      if (guiderResponse?.Success) {
        this.setInfoIfChanged('guiderInfo', guiderResponse.Response);
      } else if (guiderResponse) {
        console.error('Error in guider API response:', guiderResponse.Error);
      }

      if (flatdeviceResponse?.Success) {
        this.setInfoIfChanged('flatdeviceInfo', flatdeviceResponse.Response);
      } else if (flatdeviceResponse) {
        console.error('Error in flat device API response:', flatdeviceResponse.Error);
      }

      if (domeResponse?.Success) {
        this.setInfoIfChanged('domeInfo', domeResponse.Response);
      } else if (domeResponse) {
        console.error('Error in dome API response:', domeResponse.Error);
      }

      if (weatherResponse?.Success) {
        this.setInfoIfChanged('weatherInfo', weatherResponse.Response);
      } else if (weatherResponse) {
        console.error('Error in weather API response:', weatherResponse.Error);
      }

      if (switchResponse?.Success) {
        this.setInfoIfChanged('switchInfo', switchResponse.Response);
      } else if (switchResponse) {
        console.error('Error in switch API response:', switchResponse.Error);
      }
    },

    // In-place teardown + fresh connect when the backend endpoint changes.
    // Only reached during onboarding now: once setup is complete, every endpoint
    // change reloads the page instead, because enumerating the instance-scoped
    // state of ~43 stores by hand never stayed complete. See
    // settingsStore._applyEndpointChange() and utils/instanceSwitchReload.js.
    // Callers mutate settingsStore.connection first, then invoke this
    // synchronously.
    async switchBackend() {
      // Invalidate every in-flight fetchAllInfos cycle before the first await.
      const myEpoch = ++this.connectionEpoch;
      const wasPolling = !!this._infoPoller?.isRunning();
      const pageSockets = rigConnections.pageSockets();

      this.stopFetchingInfo();
      abortInFlightRequests('instance-switch');
      this.clearAllStates();

      this.connectionIssue = null;

      // Instance-only resets, deliberately NOT in clearAllStates(): that also
      // runs on transient connection losses, where the profile and the last
      // image still belong to the current instance and should survive.
      this.profileInfo = defaultProfileInfo();
      useDeviceProblemStore().reset();
      this.imageSavePath = null;
      useImagetStore().clearImageCache();
      // Thumbnails are keyed by history index, which points at different images on
      // another instance. A transient connection loss keeps them: same instance,
      // same indices.
      useImagetStore().clearThumbnailCache();
      // Another instance may run another plugin version and its own flat run.
      useFlatassistantStore().resetServerRun();

      rigConnections.reopen(pageSockets);

      // Startup (App.vue onMounted) and pause/resume own polling otherwise.
      if (!wasPolling) return;
      await this.fetchAllInfos();
      // Rapid double-switch: a newer switchBackend() owns the restart.
      if (this.connectionEpoch !== myEpoch) return;
      this.startFetchingInfo();
    },

    startFetchingInfo() {
      if (!this._infoPoller) {
        this._infoPoller = createPoller(() => this.fetchAllInfos(), 2000);
      }
      if (!this._infoPoller.isRunning()) {
        this.attemptsToConnect = 0;
        this._infoPoller.start();
        console.log('Started fetching info interval');
      }
    },

    stopFetchingInfo() {
      const wasPolling = !!this._infoPoller?.isRunning();
      rigConnections.pause({ wasPolling });
      if (wasPolling) {
        this.attemptsToConnect = 0;
        this._infoPoller.stop();
        console.log('Stopped fetching info interval');
      }
    },

    async getGuiderInfo() {
      try {
        const response = await apiService.guiderAction('info');
        if (response.Success) {
          this.setInfoIfChanged('guiderInfo', response.Response);
        }
      } catch (error) {
        console.error('Error fetching guider info:', error);
      }
    },

    /** A notification of NINA on PINS as a toast. */
    async showNotification(notification) {
      if (notification.message === 'Not a 10u mount. 10u utilities disabled.') {
        return;
      }

      if (useTppaStore().isShownOnPage(notification.message)) return;

      // NINA checks the location it sent to the mount to 0.001°, which a mount that
      // stores its site rounded fails on every connect although the location arrived.
      if (notification.type === 3 && (await this.isRoundedMountLocation(notification))) {
        console.info('[API Store] Mount stores the location rounded:', notification.message);
        return;
      }

      // Show toast notification
      const toastStore = useToastStore();

      // Determine toast type and autoClose based on notification.type
      // 0 = info, 1 = success, 2 = warning, 3 = error
      let toastType = 'info';
      let autoClose = true;
      let autoCloseDelay = notification.lifetimeMs ? notification.lifetimeMs : 5000;

      if (notification.type === 1) {
        toastType = 'success';
      } else if (notification.type === 2) {
        toastType = 'warning';
        autoCloseDelay = 5000;
      } else if (notification.type === 3) {
        toastType = 'error';
        autoClose = false; // Error toasts stay open
      }

      toastStore.showToast({
        type: toastType,
        title: notification.title || '',
        message: withoutHtmlPage(notification.message),
        autoClose: autoClose,
        autoCloseDelay: autoCloseDelay,
      });
    },

    /**
     * Whether a NINA error notification is "Unable to set mount latitude/longitude" for a
     * mount that took the location but stores it rounded (see profileLocation.js). Reads the
     * mount right away: the notification comes in during the connect, before the next poll.
     */
    async isRoundedMountLocation(notification) {
      const profileCoords = () => {
        const settings = this.profileInfo?.AstrometrySettings;
        return { latitude: settings?.Latitude, longitude: settings?.Longitude };
      };
      if (!isMountLocationSyncError(notification.message, profileCoords())) {
        // The location may have been saved a moment ago, ahead of the profile poll.
        await this.fetchProfilInfos();
        if (!isMountLocationSyncError(notification.message, profileCoords())) return false;
      }
      // The mount info may still be from before the connect for a moment.
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000));
        try {
          const info = (await apiService.mountAction('info'))?.Response;
          if (info?.Connected && info.SiteLatitude != null) {
            return !mountSiteDiffers(profileCoords(), {
              latitude: info.SiteLatitude,
              longitude: info.SiteLongitude,
            });
          }
        } catch {
          // Unknown: show the notification.
        }
      }
      return false;
    },

    /** Whether the profile has to be read again. v3 says when it has changed, whoever did it. */
    isProfileOutdated() {
      const isStale = takeProfileStale();
      if (isStale || this.lastProfileFetch === 0) return true;
      const version = profileVersion();
      if (version) return version !== loadedProfileVersion;
      return Date.now() - this.lastProfileFetch >= PROFILE_REFRESH_INTERVAL_MS;
    },

    async fetchProfilInfos() {
      const epoch = this.connectionEpoch;
      // Before it is read: a change meanwhile only means that it is read once more.
      const version = profileVersion();
      try {
        const profileInfoResponse = await apiService.profileAction('show?active=true');
        // The answer of the instance before a switch must not count as the new one's profile.
        if (epoch !== this.connectionEpoch) return;

        if (profileInfoResponse && profileInfoResponse.Response) {
          this.lastProfileFetch = Date.now();
          loadedProfileVersion = version;
          // imageSavePath and existingEquipmentList are derived purely from the
          // profile, so they only need recomputing when the profile changed.
          if (this.setInfoIfChanged('profileInfo', profileInfoResponse.Response)) {
            this.imageSavePath = this.profileInfo?.ImageFileSettings?.FilePath || null;
            this.getExistingEquipment(this.profileInfo);
            useDeviceProblemStore().syncProfile(this.profileInfo);
          }
          this.profileStatus = 'ready';
        } else {
          console.error('Error in profile API response:', profileInfoResponse?.Error);
          // A profile that was loaded once stays in use; the next cycle asks again either way.
          if (this.profileStatus !== 'ready' && isBackendRefusal(profileInfoResponse)) {
            this.profileStatus = 'error';
          }
        }
      } catch (error) {
        console.error('Error fetching profile information:', error);
        if (this.profileStatus !== 'ready') this.profileStatus = 'error';
      }
    },

    /** Asks for the profile again after it could not be loaded. */
    async reloadProfile() {
      this.profileStatus = 'loading';
      await this.fetchProfilInfos();
    },

    async setImageSavePath(path) {
      try {
        await apiService.profileChangeValue('ImageFileSettings-FilePath', path);

        this.imageSavePath = path;
      } catch (e) {
        console.error('Failed to set image save path', e);
        throw e;
      }
    },

    async setHorizonFilePath(path) {
      try {
        await apiService.profileChangeValue('AstrometrySettings-HorizonFilePath', path);
        if (this.profileInfo?.AstrometrySettings) {
          this.profileInfo.AstrometrySettings.HorizonFilePath = path;
        }
      } catch (e) {
        console.error('Failed to set horizon file path', e);
        throw e;
      }
    },

    async fetchLastImageStats() {
      if (!this.isPINS) return; // Nur abrufen wenn PINS aktiv ist
      try {
        const [statsResult, histResult] = await Promise.all([
          apiService.getCaptureStatisticsFull().catch(() => null),
          apiService.getPreparedImageStatistics().catch(() => null),
        ]);
        const base = histResult?.Response ?? statsResult?.Response ?? null;
        if (!base) {
          if (
            statsResult?.Error === 'No capture processed' ||
            histResult?.Error === 'No capture processed'
          )
            return;
          console.error('[Store] fetchLastImageStats: both calls failed or returned no data');
          return;
        }
        this.lastImageStats = {
          ...base,
          ...(statsResult?.Response ?? {}),
          Histogram: histResult?.Response?.Histogram ?? null,
        };
      } catch (error) {
        console.error('Error fetching last image stats:', error);
      }
    },

    getExistingEquipment(activeProfile) {
      this.existingEquipmentList = [];
      const apiMapping = {
        CameraSettings: 'camera',
        // PINS only; right after the camera so connectAll() connects it next.
        GuideCameraSettings: 'guidecamera',
        DomeSettings: 'dome',
        FilterWheelSettings: 'filter',
        FocuserSettings: 'focuser',
        SwitchSettings: 'switch',
        TelescopeSettings: 'mount',
        SafetyMonitorSettings: 'safety',
        FlatDeviceSettings: 'flatdevice',
        RotatorSettings: 'rotator',
        WeatherDataSettings: 'weather',
        GuiderSettings: 'guider',
      };
      const keysToCheck = Object.keys(apiMapping);

      keysToCheck.forEach((key) => {
        if (activeProfile && activeProfile[key]) {
          const device = activeProfile[key];

          if (key === 'GuiderSettings') {
            if (device.GuiderName && device.GuiderName !== 'No_Guider') {
              this.existingEquipmentList.push({
                type: key,
                id: device.GuiderName,
                apiName: apiMapping[key],
              });
            }
          } else if (device.Id && device.Id !== 'No_Device') {
            this.existingEquipmentList.push({
              type: key,
              id: device.Id,
              apiName: apiMapping[key],
            });
          }
        }
      });
    },

    checkVersionNewerOrEqual(currentVersion, minimumVersion) {
      if (!currentVersion || !minimumVersion) return true;
      const parseVersion = (version) => version.split('.').map(Number);

      //console.log('current', currentVersion, 'minimum', minimumVersion);

      const currentParts = parseVersion(currentVersion);
      const minimumParts = parseVersion(minimumVersion);

      for (let i = 0; i < minimumParts.length; i++) {
        const current = currentParts[i] || 0;
        const minimum = minimumParts[i] || 0;

        if (current > minimum) {
          this.isVersionNewerOrEqual = true;
          return true;
        }
        if (current < minimum) {
          this.isVersionNewerOrEqual = false;
          return false;
        }
      }
      this.isVersionNewerOrEqual = true;
      return true;
    },
    /**
     * Whether v3 delivers everything. The ninaAPI is not asked for anything then, not even whether it
     * is there. If v3 is given up later, it has to be looked for from the beginning.
     */
    setWorksWithoutNinaApi(value) {
      if (value) {
        this.isApiConnected = true;
        this.isApiVersionNewerOrEqual = true;
      } else if (this.worksWithoutNinaApi) {
        this.isApiConnected = false;
        this.isApiVersionNewerOrEqual = false;
        this.isWebSocketConnected = false;
      }
      this.worksWithoutNinaApi = value;
    },

    /** The plugin says itself whether it runs in NINA or PINS, so nobody has to try. */
    takeHost(host) {
      if (!host) return;
      this.isPINS = host.name === 'PINS';
      this.currentPinsVersion = this.isPINS ? host.version : null;
      this.isPinsCheckDone = true;
      this.pinsCheckResolvedOnce = true;
    },

    async checkForPINS() {
      this.takeHost(rigInfo.host);
      if (this.isPinsCheckDone) {
        if (this.isPINS) {
          await this.syncSystemTime();
          return;
        }
        if (rigInfo.host) return;
        // A negative result isn't permanent: re-probe periodically instead of
        // staying silenced for the rest of the session (PINS may come up after
        // NINA, or the earlier negative may have been a transient hiccup).
        if (Date.now() - this.pinsLastNegativeCheckAt < PINS_RECHECK_INTERVAL_MS) {
          return;
        }
        this.isPinsCheckDone = false;
        this.pinsCheckNegativeCount = 0;
      }
      if (!this.isApiVersionNewerOrEqual) {
        return;
      }
      const pinsVersion = await apiService.fetchPinsVersion();
      if (pinsVersion === null) {
        // Timeout / kein Response — Zähler reset, nächster Polling-Cycle retries
        this.pinsCheckNegativeCount = 0;
        return;
      }
      if (pinsVersion?.Response) {
        this.isPINS = true;
        this.currentPinsVersion = pinsVersion.Response;
        this.pinsCheckNegativeCount = 0;
        this.isPinsCheckDone = true;
        this.pinsCheckResolvedOnce = true;
        console.log('[API Store] PINS detected, version:', pinsVersion.Response);
        await this.syncSystemTime();
        return;
      }
      // Negativ-Antwort (z.B. 404 von Standard-NINA) — erst nach 2x cachen
      this.pinsCheckNegativeCount++;
      console.log(`[API Store] PINS check negative (${this.pinsCheckNegativeCount}/2)`);
      if (this.pinsCheckNegativeCount >= 2) {
        this.isPINS = false;
        this.currentPinsVersion = null;
        this.isPinsCheckDone = true;
        this.pinsCheckResolvedOnce = true;
        this.pinsLastNegativeCheckAt = Date.now();
        console.log('[API Store] No PINS endpoint — assuming NINA, rechecking in 15s');
      }
    },

    // Probes once per connection whether the plugin serves /api/sequence/*. A positive
    // answer latches until clearAllStates(); a negative one is repeated rarely.
    async checkSequenceEditorSupport() {
      // PINS always has the editor (sequenceEditorAvailable), no need to probe
      if (this.isPINS) return;
      if (this.sequenceEditorSupported === true) return;
      if (!this.isTnsPluginConnected) return;
      if (
        this.sequenceEditorSupported === false &&
        Date.now() - this.sequenceEditorLastNegativeCheckAt < SEQUENCE_EDITOR_RECHECK_INTERVAL_MS
      ) {
        return;
      }
      const supported = await apiService.probeSequenceEditorSupport();
      if (supported === null) return; // no answer - retry next cycle
      this.sequenceEditorSupported = supported;
      if (!supported) this.sequenceEditorLastNegativeCheckAt = Date.now();
    },

    async syncSystemTime() {
      const pinsStore = usePinsStore();

      if (!pinsStore.timeSyncEnabled) {
        //console.log('[Time Sync] Time sync is disabled in settings.');
        return;
      }

      if (this.isTimeSynced) return;
      if (Date.now() < this.timeSyncRetryAt) return;
      if (timeSyncInFlight) return timeSyncInFlight;

      const generation = timeSyncGeneration;
      const attempt = this.runSystemTimeSync();
      timeSyncInFlight = attempt;
      try {
        const synced = await attempt;
        // A reset while the attempt ran (resume, reconnect) wins over its outcome.
        if (generation !== timeSyncGeneration) return;
        // Marked as synced only when the Pi's clock is known to be right; a failure
        // stays unsynced, so a later poll cycle tries again.
        this.isTimeSynced = synced;
        this.timeSyncRetryAt = synced ? 0 : Date.now() + TIME_SYNC_RETRY_INTERVAL_MS;
      } finally {
        if (timeSyncInFlight === attempt) timeSyncInFlight = null;
      }
    },

    // Forget the last sync result, so the next poll cycle checks the Pi's time again.
    resetTimeSync() {
      timeSyncGeneration++;
      timeSyncInFlight = null;
      this.isTimeSynced = false;
      this.timeSyncRetryAt = 0;
    },

    // One sync attempt: resolves to true when the Pi's clock is right afterwards.
    async runSystemTimeSync() {
      const serverTime = await apiPinsService.fetchSystemTime();
      if (!serverTime) return false;

      const clientTime = new Date();
      const clientTimestamp = clientTime.getTime() / 1000; // Seconds
      const serverTimestamp = parsePinsTimeToSeconds(serverTime);
      if (serverTimestamp === null) {
        console.warn('[Time Sync] Could not parse server time payload:', serverTime);
        return false;
      }
      const serverIso =
        serverTime.iso || serverTime.dateTime || new Date(serverTimestamp * 1000).toISOString();

      console.log(`[Time Sync] Client: ${clientTime.toISOString()} (${clientTimestamp})`);
      console.log(`[Time Sync] Server: ${serverIso} (${serverTimestamp})`);

      const diff = Math.abs(clientTimestamp - serverTimestamp);
      console.log(`[Time Sync] Difference: ${diff.toFixed(3)}s`);

      // If difference is more than 5 seconds, sync it
      if (diff > 5) {
        console.log('[Time Sync] Difference too large, updating server time...');
        const success = await apiPinsService.setSystemTime(getDeviceDateTimePayload(clientTime));
        if (!success) {
          console.error('[Time Sync] Failed to update server time, retrying later.');
          return false;
        }
        console.log('[Time Sync] Server time updated successfully.');
      } else {
        console.log('[Time Sync] Time is synchronized.');
      }
      return true;
    },

    setPageReturnedFromBackground() {
      // The Pi may have rebooted (with a stale clock: it has no RTC) while the app was
      // in the background. When it is back before the first poll after resume, no
      // clearAllStates() runs, so check its time again here.
      this.resetTimeSync();
      this.pageReturnedFromBackground = true;
      this.pageReturnTime = Date.now();
      console.log('[API Store] Page returned from background at:', new Date().toISOString());

      setTimeout(() => {
        this.pageReturnedFromBackground = false;
        this.pageReturnTime = null;
        //console.log('Page background suppression ended');
      }, 10000);
    },

    isPageRecentlyReturnedFromBackground() {
      if (!this.pageReturnedFromBackground || !this.pageReturnTime) {
        return false;
      }

      const timeDiff = Date.now() - this.pageReturnTime;
      const isRecent = timeDiff < 10000;

      return isRecent;
    },

    async handleWebSocketMessage(message) {
      //console.log('Handling WebSocket message:', message);
      const imageStore = useImagetStore();
      // Check if message has the expected structure with Response.Event
      const isImageFromV3 = liveState.sourceOf('images') === 'v3';
      if (message.Response?.Event === 'IMAGE-PREPARED' && !isImageFromV3) {
        console.log('[WS] IMAGE-PREPARED received, isImageFetching =', imageStore.isImageFetching);
        // Verhindere mehrfache gleichzeitige Anfragen
        if (imageStore.isImageFetching) {
          return;
        }
        // A capture this app started always loads: capturePhoto() waits for the fetch to start,
        // and a frame identical to the shown one (e.g. a simulator replaying its file) would
        // otherwise be skipped as "unchanged" and leave that wait hanging forever. The skip is
        // meant for events the backend re-sends after a reconnect or resume.
        if (useCameraStore().isLoadingImage) {
          await imageStore.getImage();
        } else {
          await imageStore.refreshImageIfChanged();
        }
      }

      if (message.Response && message.Response.Event === 'IMAGE-SAVE') {
        const stats = message.Response.ImageStatistics;
        if (!isImageFromV3 && stats && Array.isArray(this.imageHistoryInfo)) {
          this.imageHistoryInfo = [...this.imageHistoryInfo, stats];
        }
      }

      // If a device connection event arrives via WebSocket, fetch event history immediately
      if (message.Response && message.Response.Event) {
        const event = message.Response.Event;
        if (handleFailureEvent(message.Response)) return;
        const deviceEvents = [
          'MOUNT-CONNECTED',
          'MOUNT-DISCONNECTED',
          'CAMERA-CONNECTED',
          'CAMERA-DISCONNECTED',
          'GUIDECAMERA-CONNECTED',
          'GUIDECAMERA-DISCONNECTED',
          'FILTERWHEEL-CONNECTED',
          'FILTERWHEEL-DISCONNECTED',
          'ROTATOR-CONNECTED',
          'ROTATOR-DISCONNECTED',
          'FOCUSER-CONNECTED',
          'FOCUSER-DISCONNECTED',
          'GUIDER-CONNECTED',
          'GUIDER-DISCONNECTED',
          'FLAT-CONNECTED',
          'FLAT-DISCONNECTED',
          'DOME-CONNECTED',
          'DOME-DISCONNECTED',
          'SAFETY-CONNECTED',
          'SAFETY-DISCONNECTED',
          'WEATHER-CONNECTED',
          'WEATHER-DISCONNECTED',
          'SWITCH-CONNECTED',
          'SWITCH-DISCONNECTED',
        ];

        if (deviceEvents.includes(event)) {
          // Fetch event history immediately
          try {
            const eventHistoryResponse = await apiService.getEventHistory();
            this.processEventHistory(eventHistoryResponse);
            this.lastEventHistoryFetch = Date.now();
          } catch (error) {
            console.error('Error fetching event history from WebSocket trigger:', error);
          }
        }

        // Handle autofocus events via WebSocket
        const autofocusEvents = [
          'AUTOFOCUS-STARTING',
          'AUTOFOCUS-POINT-ADDED',
          'AUTOFOCUS-FINISHED',
        ];

        if (autofocusEvents.includes(event) && liveState.sourceOf('autofocus') !== 'v3') {
          // Fetch event history immediately for autofocus
          try {
            const eventHistoryResponse = await apiService.getEventHistory();
            this.processEventHistory(eventHistoryResponse);
            this.lastEventHistoryFetch = Date.now();
          } catch (error) {
            console.error('Error fetching event history from autofocus WebSocket trigger:', error);
          }
        }
      }
    },

    /**
     * v3 says that a device was connected or disconnected: takes that over at once, with the events
     * that tell when. Before the first look at the events that is up to fetchAllInfos().
     */
    refreshConnections() {
      if (!this.eventHistoryBaselineKnown || connectionsRequest) return;
      const epoch = this.connectionEpoch;
      connectionsRequest = apiService
        .getEventHistory()
        .then((answer) => {
          if (epoch !== this.connectionEpoch || !this.processEventHistory(answer)) return;
          this.lastEventHistoryFetch = Date.now();
          liveState.publish();
        })
        .catch((error) => console.error('Error fetching the event history:', error))
        .finally(() => (connectionsRequest = null));
    },

    processEventHistory(eventHistoryResponse) {
      if (!eventHistoryResponse?.Success || !eventHistoryResponse?.Response) {
        console.warn('Invalid event history response');
        return false;
      }

      const events = eventHistoryResponse.Response;
      const deviceMap = {
        MOUNT: 'isMountConnected',
        CAMERA: 'isCameraConnected',
        GUIDECAMERA: 'isGuideCameraConnected',
        FILTERWHEEL: 'isFilterConnected',
        ROTATOR: 'isRotatorConnected',
        FOCUSER: 'isFocuserConnected',
        GUIDER: 'isGuiderConnected',
        FLAT: 'isFlatdeviceConnected',
        DOME: 'isDomeConnected',
        SWITCH: 'isSwitchConnected',
        WEATHER: 'isWeatherConnected',
        SAFETY: 'isSafetyConnected',
      };

      if (!this.eventHistoryBaselineKnown) dropsWithoutEvent.clear();
      const cameraWasConnected = this.isCameraConnected;
      const wasConnected = Object.keys(deviceMap).filter((name) => this[deviceMap[name]]);

      // Initialize all devices as disconnected
      Object.values(deviceMap).forEach((key) => {
        this[key] = false;
      });

      // Sort events by timestamp (newest first)
      const sortedEvents = [...events].sort(
        (a, b) => new Date(b.Time).getTime() - new Date(a.Time).getTime()
      );

      // Find the latest event for each device
      const latestEvents = {};
      for (const event of sortedEvents) {
        const eventString = event.Event || '';
        for (const deviceName of Object.keys(deviceMap)) {
          // If we haven't found this device yet and the event contains this device
          // Use exact matching to avoid partial matches (e.g., FOCUSER matching FOCUSER-*)
          if (!latestEvents[deviceName]) {
            const connectedPattern = `${deviceName}-CONNECTED`;
            const disconnectedPattern = `${deviceName}-DISCONNECTED`;
            if (eventString === connectedPattern || eventString === disconnectedPattern) {
              latestEvents[deviceName] = event;
            }
          }
        }
      }

      // Set connection status based on the latest event
      Object.entries(latestEvents).forEach(([deviceName, event]) => {
        const stateKey = deviceMap[deviceName];
        const isConnected = event.Event.endsWith('-CONNECTED');
        this[stateKey] = isConnected;
        //console.log(`Device ${deviceName}: ${event.Event} -> ${isConnected}`);
      });
      // v3 knows it. Its events begin with the start of the plugin, a device can be connected longer.
      for (const { path, connectedKey } of DEVICE_SLOTS) {
        this[connectedKey] = liveState.isDeviceConnected(path) ?? this[connectedKey];
      }

      // The event history can lack a camera that was connected before it began. When v3 then says so,
      // nobody has just connected it.
      const wasKnownByV3 = isCameraKnownByV3;
      isCameraKnownByV3 = liveState.isDeviceConnected('camera') !== undefined;
      const isSameSource = wasKnownByV3 === isCameraKnownByV3;
      const isNewConnection = isSameSource || latestEvents.CAMERA?.Event === 'CAMERA-CONNECTED';
      if (
        this.eventHistoryBaselineKnown &&
        !cameraWasConnected &&
        this.isCameraConnected &&
        isNewConnection
      ) {
        useCameraStore().armAutoStart();
      }
      this.eventHistoryBaselineKnown = true;
      this.noteDroppedDevices(wasConnected, sortedEvents, latestEvents);

      // Clear data for disconnected devices. Must go through writeInfo:
      // a direct write would leave the cache holding the pre-disconnect payload,
      // and a reconnect returning identical data would then be skipped, leaving
      // the state stuck at the cleared defaults.
      if (!this.isCameraConnected)
        this.writeInfo('cameraInfo', { Connected: false, IsExposing: false });
      if (!this.isGuideCameraConnected)
        this.writeInfo('guideCameraInfo', {
          Connected: false,
          IsExposing: false,
          BinningModes: [],
        });
      if (!this.isMountConnected)
        this.writeInfo('mountInfo', { Connected: false, TrackingMode: null });
      if (!this.isFilterConnected) this.writeInfo('filterInfo', { Connected: false });
      if (!this.isRotatorConnected) this.writeInfo('rotatorInfo', { Connected: false });
      if (!this.isFocuserConnected) {
        this.writeInfo('focuserInfo', { Connected: false });
        this.writeInfo('focuserAfInfo', { Connected: false });
      }
      if (!this.isGuiderConnected) {
        if (this.writeInfo('guiderInfo', { Connected: false })) {
          this.afCurveData = [];
          this.afTimestampLastStart = null;
        }
      }
      if (!this.isFlatdeviceConnected) this.writeInfo('flatdeviceInfo', { Connected: false });
      if (!this.isDomeConnected) this.writeInfo('domeInfo', { Connected: false });
      if (!this.isSafetyConnected)
        this.writeInfo('safetyInfo', { Connected: false, IsSafe: false });
      if (!this.isWeatherConnected) this.writeInfo('weatherInfo', { Connected: false });
      if (!this.isSwitchConnected) this.writeInfo('switchInfo', { Connected: false });

      // Process autofocus events
      if (liveState.sourceOf('autofocus') !== 'v3') {
        useAutofocusStore().processAutofocusEvents(sortedEvents);
      }
      return true;
    },

    /**
     * Hands the devices that were connected at the last look and are disconnected now to the
     * problem store, which sorts out the deliberate ones. Only a real DISCONNECTED event counts:
     * a restarted backend has an empty history, which says nothing about the devices.
     */
    noteDroppedDevices(wasConnected, sortedEvents, latestEvents) {
      const slotOf = (name) => DEVICE_SLOTS.find((slot) => slot.event === name);
      const gone = [...new Set([...wasConnected, ...dropsWithoutEvent])].filter(
        (name) => !this[slotOf(name).connectedKey]
      );
      const hasEvent = (name) => latestEvents[name]?.Event === `${name}-DISCONNECTED`;
      dropsWithoutEvent.clear();
      gone.filter((name) => !hasEvent(name)).forEach((name) => dropsWithoutEvent.add(name));
      const drops = gone.filter(hasEvent).map((name) => ({
        apiAction: slotOf(name).apiAction,
        at: latestEvents[name].Time,
        connectedAt: sortedEvents.find((event) => event.Event === `${name}-CONNECTED`)?.Time,
      }));
      if (drops.length === 0) return;
      useDeviceProblemStore()
        .noteDrops(drops)
        .catch((error) => console.error('Error noting dropped devices:', error));
    },

    // Clears the problem of every device the backend reports as connected and remembers that the
    // device works in this profile.
    noteConnectedDevices() {
      const problemStore = useDeviceProblemStore();
      for (const { apiAction, infoKey, connectedKey } of DEVICE_SLOTS) {
        const info = this[infoKey];
        // Both: the info may be older than a DISCONNECTED event that came in meanwhile.
        if (!this[connectedKey] || info?.Connected !== true) continue;
        expireDisconnectIntent(apiAction);
        problemStore.noteConnected(apiAction, info.DeviceId);
      }
    },
  },
});
