// Shared infrastructure for all API domain modules:
// URL building, PINS daemon auth and small request helpers.
import axios from 'axios';
import { checkPinsPower } from '../pinsPower';
import { getActivePinia } from 'pinia';
import { PINS_PORT, DEFAULT_PINS_DAEMON_API_TOKEN } from '../pinsConfig';
import { getHttpAbortSignal } from '@/utils/httpLifecycle';
import { noteEquipmentRequest } from './disconnectIntents';
import { connectionMode } from '@/services/rig/connectionMode';
import { limitLongRequest } from '@/services/rig/longRequests';
import { noteMountMove } from '@/services/rig/mountMoves';
import { rigInfo } from '@/services/rig/rigInfo';

// Perihelion's own standalone server (see PerihelionApiServer.DefaultPort on the plugin side) --
// a separate port from ninaAPI's /v2/api, since Quick Track deliberately bypasses the sequencer
// entirely rather than going through ninaAPI. Keep these two values in sync.
const PERIHELION_PORT = 1899;

let settingsStore;
let store;

export const DEFAULT_TIMEOUT = 10000;

const initializeStore = () => {
  if (!settingsStore || !store) {
    const pinia = getActivePinia();
    if (!pinia) {
      throw new Error('Pinia store not initialized');
    }
    settingsStore = pinia._s.get('settings');
    store = pinia._s.get('store');

    // Watch for connection changes
    settingsStore.$onAction(({ name }) => {
      if (name === 'setConnection') {
        // Connection changed - URLs will be regenerated on next request
      }
    });
  }
};

/**
 * Whether the plugin forwards to the ninaAPI, so that the app needs no other address. The one place
 * that decides it, asked for every request and every dial. The answer "no" needs no stores.
 */
export const isNinaApiForwarded = () => {
  if (rigInfo.capabilities?.ninaApi !== true) return false;
  initializeStore();
  return connectionMode(settingsStore.rigConnectionMode) === 'v3';
};

const getBaseUrl = () => {
  initializeStore();
  const protocol = settingsStore.backendProtocol || 'http';
  const host = settingsStore.connection.ip || window.location.hostname;
  let port = settingsStore.connection.port || window.location.port || 80;
  const apiPort = store.apiPort;

  //devport auf 5000 umleiten
  const isDev = import.meta.env.DEV;
  if (isDev && port == 8080) {
    port = 5000;
  }

  return {
    base: isNinaApiForwarded()
      ? `${protocol}://${host}:${port}/api/nina`
      : `${protocol}://${host}:${apiPort}/v2/api`,
    api: `${protocol}://${host}:${port}/api/`,
    targetpic: `${protocol}://${host}:${port}/api/targetpic`,
    pluginServer: `${protocol}://${host}:${port}`,
    pinsDaemon: `${protocol}://${host}:${PINS_PORT}`,
    perihelion: `${protocol}://${host}:${PERIHELION_PORT}/perihelion/api`,
  };
};

export const getUrls = () => {
  const urls = getBaseUrl();
  return {
    BASE_URL: urls.base,
    API_URL: urls.api,
    TARGETPIC_URL: urls.targetpic,
    PLUGINSERVER_URL: urls.pluginServer,
    PINSDAEMON_URL: urls.pinsDaemon,
    PERIHELION_URL: urls.perihelion,
  };
};

/** The address of a socket of the plugin server, e.g. '/ws/events'. */
export const getPluginSocketUrl = (path) =>
  `${getUrls().PLUGINSERVER_URL.replace(/^http/, 'ws')}${path}`;

/** For request interceptors, see longRequests.js. Only with the one address something has to wait. */
export const beforeSending = (config) => {
  noteMountMove(config);
  return isNinaApiForwarded() && config.url?.startsWith(getUrls().PLUGINSERVER_URL)
    ? limitLongRequest(config)
    : config;
};

export const resolvePinsDaemonApiToken = () => {
  initializeStore();

  const selectedInstance = settingsStore?.connection?.instances?.find(
    (instance) => instance.id === settingsStore?.selectedInstanceId
  );

  const tokenCandidates = [
    selectedInstance?.apiToken,
    settingsStore?.apiToken,
    settingsStore?.connection?.apiToken,
    localStorage.getItem('PINS_API_TOKEN'),
    localStorage.getItem('pinsApiToken'),
    localStorage.getItem('API_TOKEN'),
    localStorage.getItem('apiToken'),
    DEFAULT_PINS_DAEMON_API_TOKEN,
  ];

  const token = tokenCandidates.find(
    (candidate) => typeof candidate === 'string' && candidate.trim().length > 0
  );

  return token ? token.trim() : '';
};

export const getPinsDaemonAuthHeaders = () => {
  const token = resolvePinsDaemonApiToken();
  if (!token) {
    throw new Error('Missing API token for file endpoints');
  }
  return {
    Authorization: `Bearer ${token}`,
  };
};

// Set by src/services/rig/deviceCommands.js, which cannot be imported here: it needs the stores,
// and they need apiService.
let sendOverV3 = () => null;
export const setDeviceCommands = (send) => {
  sendOverV3 = send;
};

/**
 * Sends a device command over the v3 contract if the rig takes it that way.
 * @returns {Promise<object>|null} the answer in the shape of the ninaAPI, null for the old way
 */
export const overV3 = (topic, action, params, config) => sendOverV3(topic, action, params, config);

// The global axios interceptors (errorHandler.js) resolve every failed request into a mock
// { Success: false, StatusCode } response, which hides the HTTP status and body. Feature
// detection has to tell an unknown route (HTML 404) from a JSON error of an existing
// endpoint, so those calls use this instance: no response interceptors, real rejections.
// The app-wide resume abort signal is attached by hand (see httpLifecycle.js).
export const rawHttp = axios.create();
rawHttp.interceptors.request.use((config) => {
  if (!config.signal) {
    config.signal = getHttpAbortSignal();
  }
  return beforeSending(config);
});

// `config` is the axios config of this one request, e.g. { suppressErrorToast: true }
// (see errorHandler.js) where the caller shows the failure itself.
export const simpleGetRequest = async (url, config) => {
  if (store?.isPINS && /\/equipment\/[a-z]+\/connect(?:\?|$)/i.test(url)) {
    await checkPinsPower(store, true);
    if (config?.connectCancelled?.()) return { Success: false, StatusCode: 499 };
  }
  const request = axios
    .get(url, config)
    .then((response) => response.data)
    .catch((error) => {
      throw error;
    });
  noteEquipmentRequest(url, request);
  return request;
};

export const getWithParams = (url, params) => {
  return axios
    .get(url, { params })
    .then((response) => response.data)
    .catch((error) => {
      throw error;
    });
};
