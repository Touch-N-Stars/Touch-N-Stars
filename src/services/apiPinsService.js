import axios from 'axios';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';
import { getDeviceDateTimePayload } from '@/utils/pinsTimeUtils';
import { PINS_PORT, DEFAULT_PINS_DAEMON_API_TOKEN as PINS_TOKEN } from '@/services/pinsConfig';
import { getPinsDaemonAuthHeaders } from '@/services/api/core';
import { pinsDaemonHttp } from '@/services/pinsDaemonHttp';

// The card shows a refusal itself.
const MCP_CHANGE = { timeout: 10000, suppressErrorToast: true };

// The global axios interceptor resolves a failed request too, with Success: false and no Response.
const mcpResponse = ({ data }) => {
  if (!data?.Success) throw new Error(data?.Error || 'No answer from PINS');
  return data.Response;
};

const getBaseUrl = () => {
  const settingsStore = useSettingsStore();
  const store = apiStore();
  const protocol = settingsStore.backendProtocol || 'http';
  const host = settingsStore.connection.ip || window.location.hostname;
  let port = settingsStore.connection.port || window.location.port || 80;
  const apiPort = store.apiPort;

  // devport auf 5000 umleiten
  const isDev = import.meta.env.DEV;
  if (isDev && port === 8080) {
    port = 5000;
  }

  return {
    base: `${protocol}://${host}:${apiPort}/v2/api`,
    api: `${protocol}://${host}:${port}/api/`,
    targetpic: `${protocol}://${host}:${port}/api/targetpic`,
    pluginServer: `${protocol}://${host}:${port}`,
    pinsSystem: `${protocol}://${host}:${PINS_PORT}`,
    pinsDaemon: `${protocol}://${host}:8000`,
  };
};

const getUrls = () => {
  const urls = getBaseUrl();
  return {
    BASE_URL: urls.base,
    API_URL: urls.api,
    TARGETPIC_URL: urls.targetpic,
    PLUGINSERVER_URL: urls.pluginServer,
    PINS_SYSTEM_URL: urls.pinsSystem,
    PINSDAEMON_URL: urls.pinsDaemon,
  };
};

// The global axios interceptor (utils/errorHandler.js) resolves failed requests with
// an error envelope ({ Success: false, StatusCode }) instead of rejecting, so a
// request that did not throw has not necessarily succeeded.
function isDaemonSuccess(response) {
  const status = response?.status;
  return status >= 200 && status < 300 && response?.data?.Success !== false;
}

export default {
  //-------------------System Time Sync------------------------
  async fetchSystemTime() {
    const { PINS_SYSTEM_URL } = getUrls();
    try {
      const response = await axios.get(`${PINS_SYSTEM_URL}/system/time`, {
        headers: {
          Authorization: `Bearer ${PINS_TOKEN}`,
        },
        timeout: 5000,
      });
      // The global interceptor turns a failed request into a resolved error envelope
      return isDaemonSuccess(response) ? response.data : null;
    } catch (error) {
      console.error('Failed to fetch system time:', error);
      return null;
    }
  },

  // Resolves to false when the daemon did not set the time. Never throws.
  async setSystemTime(timestamp) {
    const { PINS_SYSTEM_URL } = getUrls();
    try {
      const payload =
        typeof timestamp === 'number'
          ? getDeviceDateTimePayload(new Date(timestamp * 1000))
          : timestamp;

      const response = await axios.post(`${PINS_SYSTEM_URL}/system/time`, payload, {
        headers: {
          Authorization: `Bearer ${PINS_TOKEN}`,
          'Content-Type': 'application/json',
        },
        timeout: 5000,
      });
      if (!isDaemonSuccess(response)) {
        console.error('Failed to set system time:', response?.status, response?.data?.Error);
        return false;
      }
      return true;
    } catch (error) {
      console.error('Failed to set system time:', error);
      return false;
    }
  },

  async fetchSystemTemperature() {
    const { PINS_SYSTEM_URL } = getUrls();
    try {
      const response = await axios.get(`${PINS_SYSTEM_URL}/system/temperature`, {
        headers: {
          Authorization: `Bearer ${PINS_TOKEN}`,
        },
        timeout: 5000,
      });
      return response.data;
    } catch (error) {
      console.error('Failed to fetch system temperature:', error);
      return null;
    }
  },

  async fetchSystemPowerStatus(fresh = false) {
    const { PINS_SYSTEM_URL } = getUrls();
    try {
      const response = await axios.get(`${PINS_SYSTEM_URL}/system/power-status`, {
        params: fresh ? { fresh: true } : undefined,
        suppressErrorToast: true,
        headers: getPinsDaemonAuthHeaders(),
        timeout: 5000,
      });
      return response.data;
    } catch (error) {
      console.error('Failed to fetch system power status:', error);
      return null;
    }
  },

  //-------------------INDI------------------------
  //query the list of available INDI devices for a given type
  //(focuser, filterwheel, rotator, telescope, weather switches, flatpanel.)
  //With all=true a plugin with PINS' driver catalogue lists every driver it knows, whatever its
  //type and also when it cannot be started; an older plugin ignores the parameter.
  getINDIDeviceList(device, { all = false } = {}) {
    const { API_URL } = getUrls();
    // A driver dropdown waits for several of these lists; a stalled one must not block it.
    return axios
      .get(`${API_URL}indi/${device}${all ? '?all=true' : ''}`, { timeout: 10000 })
      .then((response) => response.data);
  },

  // What keeps INDI from working on this PINS. null when unknown, e.g. on an older plugin.
  async getINDISetup() {
    const { API_URL } = getUrls();
    try {
      const { data } = await axios.get(`${API_URL}indi/setup`, {
        timeout: 10000,
        suppressErrorToast: true,
      });
      return data?.Success ? data.Response : null;
    } catch {
      return null;
    }
  },

  // Search for installed INDI drivers again and start an INDI server that could not start
  // before. False on an older plugin, which reads its list with every request anyway.
  async rescanINDIDrivers() {
    const { API_URL } = getUrls();
    try {
      const { data } = await axios.post(
        `${API_URL}indi/drivers/rescan`,
        {},
        { timeout: 60000, suppressErrorToast: true }
      );
      return Boolean(data?.Success);
    } catch {
      return false;
    }
  },

  //-------------------MCP server for AI clients------------------------
  // null when this PINS or its plugin has no MCP settings.
  async getMcpSettings() {
    const { API_URL } = getUrls();
    try {
      const { data } = await axios.get(`${API_URL}mcp/settings`, {
        timeout: 10000,
        suppressErrorToast: true,
      });
      return data?.Success ? data.Response : null;
    } catch {
      return null;
    }
  },

  // `changes`: { Enabled, Control }, each optional. These three throw when PINS refuses.
  async setMcpSettings(changes) {
    const { API_URL } = getUrls();
    return mcpResponse(await axios.put(`${API_URL}mcp/settings`, changes, MCP_CHANGE));
  },

  // { Token, Settings }. PINS keeps only a hash, so this answer is the only one with the token.
  async createMcpToken() {
    const { API_URL } = getUrls();
    return mcpResponse(await axios.post(`${API_URL}mcp/token`, {}, MCP_CHANGE));
  },

  async removeMcpToken() {
    const { API_URL } = getUrls();
    return mcpResponse(await axios.delete(`${API_URL}mcp/token`, MCP_CHANGE));
  },

  //-------------------INDI Control Panel------------------------
  // List INDI devices currently live on the embedded indiserver (loaded drivers only).
  getINDIActiveDevices() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}indi/devices`);
  },

  // Full property tree for all devices, or a single device when `device` is provided.
  getINDIProperties(device) {
    const { API_URL } = getUrls();
    const url = device
      ? `${API_URL}indi/properties?device=${encodeURIComponent(device)}`
      : `${API_URL}indi/properties`;
    return this._simpleGetRequest(url);
  },

  // Ask the server to re-send property definitions for all devices, or a single device.
  refreshINDIProperties(device) {
    const { API_URL } = getUrls();
    const url = device
      ? `${API_URL}indi/properties/refresh?device=${encodeURIComponent(device)}`
      : `${API_URL}indi/properties/refresh`;
    return this._simplePostRequest(url, {});
  },

  // Write a writable property. `elements` is a map of element name -> value
  // (number, string, or boolean for switches).
  setINDIProperty(device, property, elements) {
    const { API_URL } = getUrls();
    return this._simplePostRequest(`${API_URL}indi/properties/set`, {
      device,
      property,
      elements,
    });
  },

  // Recent human-readable INDI messages (driver/server log lines), oldest first.
  getINDIMessages(limit = 200) {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}indi/messages?limit=${encodeURIComponent(limit)}`);
  },

  //-------------------Focuser------------------------
  focuserAction(action) {
    const { BASE_URL } = getUrls();
    return this._simpleGetRequest(`${BASE_URL}/equipment/focuser/${action}`);
  },

  //-------------------PHD2------------------------

  getPHD2CameraList() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/camera/list`);
  },

  getPHD2SelectedCamera() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/camera/selected`);
  },

  getPHD2SelectedMount() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/mount/selected`);
  },

  getPHD2Focallength() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/calibration/focal-length`);
  },

  setPHD2Focallength(focalLength) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/calibration/focal-length`, { focalLength });
  },

  getPHD2CalibrationStep() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/calibration/step`);
  },

  setPHD2CalibrationStep(calibrationStep) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/calibration/step`, { calibrationStep });
  },

  getPHD2CalibrationDistance() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/calibration/distance`);
  },

  setPHD2CalibrationDistance(calibrationDistance) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/calibration/distance`, { calibrationDistance });
  },

  getPHD2ReverseDecAfterFlip() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/reverse-dec-after-flip`);
  },

  setPHD2ReverseDecAfterFlip(enabled) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/reverse-dec-after-flip`, { enabled });
  },

  getPHD2FastRecenter() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/fast-recenter`);
  },

  setPHD2FastRecenter(enabled) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/fast-recenter`, { enabled });
  },

  getPHD2MountGuideOutput() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/mount-guide-output`);
  },

  setPHD2MountGuideOutput(enabled) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/mount-guide-output`, { enabled });
  },

  getPHD2DitherMode() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/guide/dither-mode`);
  },

  setPHD2DitherMode(mode) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/guide/dither-mode`, { mode });
  },

  getPHD2DitherRaOnly() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/guide/dither-ra-only`);
  },

  setPHD2DitherRaOnly(raOnly) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/guide/dither-ra-only`, { ra_only: raOnly });
  },

  getPHD2DitherScale() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/guide/dither-scale`);
  },

  setPHD2DitherScale(scale) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/guide/dither-scale`, { scale });
  },

  getPHD2UseMultipleStars() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/tracking/multistar`);
  },

  setPHD2UseMultipleStars(enabled) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/tracking/multistar`, { enabled });
  },

  getPHD2GuideAlgorithmRA() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/guide/algorithm-ra`);
  },

  setPHD2GuideAlgorithmRA(algorithm) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/guide/algorithm-ra`, { algorithm });
  },

  getPHD2GuideAlgorithmDEC() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/guide/algorithm-dec`);
  },

  setPHD2GuideAlgorithmDEC(algorithm) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/guide/algorithm-dec`, { algorithm });
  },

  getAlgoParamNames(axis) {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(
      `${API_URL}phd2/get-algo-param-names?axis=${encodeURIComponent(axis)}`
    );
  },

  getAlgoParam(axis, name) {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(
      `${API_URL}phd2/get-algo-param?axis=${encodeURIComponent(axis)}&name=${encodeURIComponent(name)}`
    );
  },

  getDecGuideMode() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/get-dec-guide-mode`);
  },

  setDecGuideMode(mode) {
    const { API_URL } = getUrls();
    return this._simplePostRequest(`${API_URL}phd2/set-dec-guide-mode`, { mode });
  },

  getMaxRaDuration() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/get-max-ra-duration`);
  },

  setMaxRaDuration(ms) {
    const { API_URL } = getUrls();
    return this._simplePostRequest(`${API_URL}phd2/set-max-ra-duration`, { ms });
  },

  getMaxDecDuration() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/get-max-dec-duration`);
  },

  setMaxDecDuration(ms) {
    const { API_URL } = getUrls();
    return this._simplePostRequest(`${API_URL}phd2/set-max-dec-duration`, { ms });
  },

  setPHD2SelectedProfile(id) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/profile/select`, { id });
  },

  renamePHD2Profile(name) {
    const { API_URL } = getUrls();
    return this._simplePostRequest(`${API_URL}phd2/profile/rename`, { name });
  },

  deletePHD2Profile(name) {
    const { API_URL } = getUrls();
    return this._simplePostRequest(`${API_URL}phd2/profile/delete`, { name });
  },

  createPHD2Profile(name) {
    const { API_URL } = getUrls();
    return this._simplePostRequest(`${API_URL}phd2/profile/create`, { name });
  },

  getGuideCam() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/camera/ids`);
  },

  getPHD2CameraGain() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/camera/gain`);
  },

  setPHD2CameraGain(gain) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/camera/gain`, { gain });
  },

  getPHD2CameraBinning() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/camera/binning`);
  },

  setPHD2CameraBinning(binning) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/camera/binning`, { binning });
  },

  getPHD2CameraInfo() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/camera/info`);
  },

  // PHD2's own image scale in arcsec/px, derived from its focal length, pixel
  // size and binning. Useful as a cross-check against a locally computed scale.
  getPHD2PixelScale() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/pixel-scale`);
  },

  getPHD2RestoreCalibration() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/calibration/auto-restore`);
  },

  setPHD2RestoreCalibration(enabled) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/calibration/auto-restore`, { enabled });
  },

  getPHD2AssumeDecOrthogonal() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/calibration/assume-dec-orthogonal`);
  },

  setPHD2AssumeDecOrthogonal(enabled) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/calibration/assume-dec-orthogonal`, { enabled });
  },

  getPHD2UseDecCompensation() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/calibration/use-dec-compensation`);
  },

  setPHD2UseDecCompensation(enabled) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/calibration/use-dec-compensation`, { enabled });
  },

  //-------------------PHD2 Star Detection------------------------

  getPHD2SearchRegion() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/tracking/search-region`);
  },

  setPHD2SearchRegion(pixels) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/tracking/search-region`, { pixels });
  },

  getPHD2MinStarHFD() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/tracking/min-star-hfr`);
  },

  setPHD2MinStarHFD(hfd) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/tracking/min-star-hfr`, { hfr: hfd });
  },

  getPHD2MaxStarHFD() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/tracking/max-star-hfr`);
  },

  setPHD2MaxStarHFD(hfd) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/tracking/max-star-hfr`, { hfr: hfd });
  },

  getPHD2MassChangeEnabled() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/tracking/star-mass-detection`);
  },

  setPHD2MassChangeEnabled(enabled) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/tracking/star-mass-detection`, { enabled });
  },

  getPHD2MassChangeThreshold() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/tracking/star-mass-detection/threshold`);
  },

  setPHD2MassChangeThreshold(threshold) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/tracking/star-mass-detection/threshold`, {
      threshold,
    });
  },

  getPHD2BacklashComp() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/backlash/comp`);
  },

  setPHD2BacklashEnabled(enabled) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/backlash/comp`, { enabled });
  },

  setPHD2BacklashPulseWidth(pulseWidth) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/backlash/comp`, { pulseWidth });
  },

  setPHD2BacklashFloor(floor) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/backlash/comp`, { floor });
  },

  setPHD2BacklashCeiling(ceiling) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/backlash/comp`, { ceiling });
  },

  getPHD2MinStarSNR() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/tracking/min-star-snr`);
  },

  setPHD2MinStarSNR(snr) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/tracking/min-star-snr`, { snr });
  },

  getPHD2AutoSelectDownsample() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/tracking/downsample`);
  },

  setPHD2AutoSelectDownsample(value) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/tracking/downsample`, { value });
  },

  getPHD2SaturationByADU() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/camera/saturation-by-adu`);
  },

  setPHD2SaturationByADU(byAdu) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/camera/saturation-by-adu`, { by_adu: byAdu });
  },

  getPHD2SaturationADUValue() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/camera/saturation-adu-value`);
  },

  setPHD2SaturationADUValue(aduValue) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/camera/saturation-adu-value`, {
      adu_value: aduValue,
    });
  },

  getPHD2BeepForLostStar() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/tracking/beep-for-lost-star`);
  },

  setPHD2BeepForLostStar(enabled) {
    const { API_URL } = getUrls();
    return this._simplePutRequest(`${API_URL}phd2/tracking/beep-for-lost-star`, { enabled });
  },

  //-------------------PHD2 Dark Library------------------------

  getPHD2DarkLibraryInfo() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/dark-library/info`);
  },

  loadPHD2DarkLibrary() {
    const { API_URL } = getUrls();
    return this._simplePostRequest(`${API_URL}phd2/dark-library/load`, {});
  },

  unloadPHD2DarkLibrary() {
    const { API_URL } = getUrls();
    return this._simplePostRequest(`${API_URL}phd2/dark-library/unload`, {});
  },

  deletePHD2DarkLibrary() {
    const { API_URL } = getUrls();
    return this._simpleDeleteRequest(`${API_URL}phd2/dark-library`);
  },

  buildPHD2DarkLibrary(expTimesMs, frameCount) {
    const { API_URL } = getUrls();
    return this._simplePostRequest(`${API_URL}phd2/dark-library/build`, {
      expTimesMs,
      frameCount,
    });
  },

  cancelPHD2DarkLibraryBuild() {
    const { API_URL } = getUrls();
    return this._simplePostRequest(`${API_URL}phd2/dark-library/cancel-build`, {});
  },

  getPHD2DarkLibraryBuildStatus() {
    const { API_URL } = getUrls();
    return this._simpleGetRequest(`${API_URL}phd2/dark-library/build-status`);
  },

  //-------------------PINS Daemon ASTAP------------------------

  getAstapStarDatabases({ onlyNotInstalled = true, q } = {}) {
    const { PINSDAEMON_URL } = getUrls();
    const params = {
      onlyNotInstalled,
      ...(q?.trim() ? { q: q.trim() } : {}),
    };

    return this._pinsDaemonGetRequest('/packages/astap/stardatabases', {
      baseUrl: PINSDAEMON_URL,
      params,
      timeout: 15000,
    });
  },

  installAstapStarDatabase(databaseId) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPostRequest(
      '/packages/astap/stardatabases/install',
      {
        databaseId,
      },
      {
        baseUrl: PINSDAEMON_URL,
        timeout: 30000,
      }
    );
  },

  getPinsDaemonJob(jobId) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest(`/jobs/${jobId}`, {
      baseUrl: PINSDAEMON_URL,
      timeout: 8000,
    });
  },

  getPinsDaemonLatestJob() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/jobs/latest', {
      baseUrl: PINSDAEMON_URL,
      timeout: 8000,
    });
  },

  getPinsIndi3rdpartyPackages({ onlyNotInstalled = true, q } = {}) {
    const { PINSDAEMON_URL } = getUrls();
    const params = {
      onlyNotInstalled,
      ...(q?.trim() ? { q: q.trim() } : {}),
    };

    return this._pinsDaemonGetRequest('/packages/indi3rdparty', {
      baseUrl: PINSDAEMON_URL,
      params,
      timeout: 15000,
    });
  },

  installPinsIndi3rdparty(payload) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPostRequest('/packages/indi3rdparty/install', payload, {
      baseUrl: PINSDAEMON_URL,
      timeout: 30000,
    });
  },

  getPinsIndi3rdpartyRegistry() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/packages/indi3rdparty/registry', {
      baseUrl: PINSDAEMON_URL,
      timeout: 15000,
    });
  },

  updatePinsIndi3rdpartyRegistryEntry(entryName, payload) {
    const { PINSDAEMON_URL } = getUrls();
    const normalizedEntryName = String(entryName || '').trim();
    if (!normalizedEntryName) {
      throw new Error('entryName is required to update INDI registry entry.');
    }

    return this._pinsDaemonPatchRequest(
      `/packages/indi3rdparty/registry/${encodeURIComponent(normalizedEntryName)}`,
      payload,
      {
        baseUrl: PINSDAEMON_URL,
        timeout: 15000,
      }
    );
  },

  getPinsRepository() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/repository', {
      baseUrl: PINSDAEMON_URL,
      timeout: 15000,
    });
  },

  setPinsRepository(channel) {
    if (!['trixie', 'unstable'].includes(channel)) {
      throw new Error('Repository channel must be trixie or unstable.');
    }
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPostRequest(
      '/repository',
      { channel },
      {
        baseUrl: PINSDAEMON_URL,
        timeout: 15000,
      }
    );
  },

  getPinsPlugins() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/plugins', {
      baseUrl: PINSDAEMON_URL,
      timeout: 15000,
    });
  },

  runPinsPluginAction(action, packageName) {
    const normalizedAction = String(action || '').toLowerCase();
    if (normalizedAction !== 'install' && normalizedAction !== 'uninstall') {
      throw new Error(`Unsupported plugin action: ${action}`);
    }

    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPostRequest(
      `/plugins/${normalizedAction}`,
      { packageName },
      {
        baseUrl: PINSDAEMON_URL,
        timeout: 15000,
      }
    );
  },

  getPinsUpdatesCheck() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/updates/check', {
      baseUrl: PINSDAEMON_URL,
      timeout: 10000,
    });
  },

  getPinsSambaStatus() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/samba', {
      baseUrl: PINSDAEMON_URL,
      timeout: 5000,
    });
  },

  setPinsSambaStatus(enable) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPostRequest(
      '/samba',
      { enable },
      {
        baseUrl: PINSDAEMON_URL,
        timeout: 5000,
      }
    );
  },

  getPinsPhd2Status() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/phd2', {
      baseUrl: PINSDAEMON_URL,
      timeout: 5000,
    });
  },

  setPinsPhd2Status(enable) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPostRequest(
      '/phd2',
      { enable },
      {
        baseUrl: PINSDAEMON_URL,
        timeout: 10000,
      }
    );
  },

  getPinsDhcpClients() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/wifi/clients', {
      baseUrl: PINSDAEMON_URL,
      timeout: 5000,
    });
  },

  getPinsWifiStatus() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/wifi/status', {
      baseUrl: PINSDAEMON_URL,
      timeout: 5000,
    });
  },

  getPinsSystemLocalization() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/system/localization', {
      baseUrl: PINSDAEMON_URL,
      timeout: 10000,
    });
  },

  getPinsSystemSwap() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/system/swap', {
      baseUrl: PINSDAEMON_URL,
      timeout: 15000,
    });
  },

  updatePinsSystemSwap(sizeGb) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPutRequest(
      '/system/swap',
      { sizeGb },
      {
        baseUrl: PINSDAEMON_URL,
        timeout: 15000,
      }
    );
  },

  getPinsSystemLocalizationOptions() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/system/localization/options', {
      baseUrl: PINSDAEMON_URL,
      timeout: 15000,
    });
  },

  updatePinsSystemLocalization(payload) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPutRequest('/system/localization', payload, {
      baseUrl: PINSDAEMON_URL,
      timeout: 15000,
    });
  },

  getPinsHealthAt(host, { timeout = 2200, signal } = {}) {
    const normalizedHost = String(host || '').trim();
    if (!normalizedHost) {
      return Promise.reject(new Error('PINS host is required'));
    }
    return axios
      .get(`http://${normalizedHost}:8000/health`, {
        timeout,
        signal,
        headers: { Accept: 'application/json' },
        withCredentials: false,
      })
      .then((response) => response.data);
  },

  getPinsWifiMode() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/wifi/mode', {
      baseUrl: PINSDAEMON_URL,
      timeout: 5000,
    });
  },

  setPinsWifiMode(desiredMode) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPutRequest(
      '/wifi/mode',
      { desiredMode },
      {
        baseUrl: PINSDAEMON_URL,
        timeout: 10000,
      }
    );
  },

  scanPinsWifi() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/wifi/scan', {
      baseUrl: PINSDAEMON_URL,
      timeout: 15000,
    });
  },

  connectPinsWifi(payload) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPostRequest('/wifi/connect', payload, {
      baseUrl: PINSDAEMON_URL,
      timeout: 30000,
    });
  },

  getPinsSavedWifiNetworks() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/wifi/networks', {
      baseUrl: PINSDAEMON_URL,
      timeout: 30000,
    });
  },

  updatePinsSavedWifiNetwork(uuid, payload) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPutRequest(`/wifi/networks/${encodeURIComponent(uuid)}`, payload, {
      baseUrl: PINSDAEMON_URL,
      timeout: 15000,
    });
  },

  forgetPinsSavedWifiNetwork(uuid) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonDeleteRequest(`/wifi/networks/${encodeURIComponent(uuid)}`, {
      baseUrl: PINSDAEMON_URL,
      timeout: 15000,
    });
  },

  connectPinsSavedWifiNetwork(uuid) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPostRequest(
      `/wifi/networks/${encodeURIComponent(uuid)}/connect`,
      {},
      {
        baseUrl: PINSDAEMON_URL,
        timeout: 30000,
      }
    );
  },

  disablePinsWifi() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPostRequest('/wifi/disable', null, {
      baseUrl: PINSDAEMON_URL,
      timeout: 30000,
    });
  },

  startPinsUpgrade({ dryRun = false } = {}) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPostRequest(
      '/upgrade',
      { dryRun },
      {
        baseUrl: PINSDAEMON_URL,
        timeout: 5000,
      }
    );
  },

  getPinsWifiAdapters() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/wifi/adapters', {
      baseUrl: PINSDAEMON_URL,
      timeout: 10000,
    });
  },

  getPinsWifiInterfaces() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/wifi/interfaces', {
      baseUrl: PINSDAEMON_URL,
      timeout: 10000,
    });
  },

  setPinsWifiInterfaces({ clientInterface = null, hotspotInterface = null } = {}) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPostRequest(
      '/wifi/interfaces',
      {
        client_interface: clientInterface,
        hotspot_interface: hotspotInterface,
      },
      {
        baseUrl: PINSDAEMON_URL,
        timeout: 10000,
      }
    );
  },

  getPinsHotspotSettings() {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonGetRequest('/wifi/hotspot/settings', {
      baseUrl: PINSDAEMON_URL,
      timeout: 8000,
    });
  },

  setPinsHotspotSettings(payload) {
    const { PINSDAEMON_URL } = getUrls();
    return this._pinsDaemonPostRequest('/wifi/hotspot/settings', payload, {
      baseUrl: PINSDAEMON_URL,
      timeout: 30000,
    });
  },

  // Private method for simple GET requests
  _simpleGetRequest(url) {
    return axios
      .get(url)
      .then((response) => response.data)
      .catch((error) => {
        throw error;
      });
  },

  // Private method for simple PUT requests
  _simplePutRequest(url, data) {
    return axios
      .put(url, data)
      .then((response) => response.data)
      .catch((error) => {
        throw error;
      });
  },

  // Private method for simple POST requests
  _simplePostRequest(url, data) {
    return axios
      .post(url, data)
      .then((response) => response.data)
      .catch((error) => {
        throw error;
      });
  },

  // Private method for simple DELETE requests
  _simpleDeleteRequest(url) {
    return axios
      .delete(url)
      .then((response) => response.data)
      .catch((error) => {
        throw error;
      });
  },

  // Daemon requests reject on failure (pinsDaemonHttp), unlike the global axios. Callers
  // see the real HTTP status in error.response and the daemon's reason in error.message.
  _pinsDaemonGetRequest(path, { baseUrl, params, timeout = 10000 } = {}) {
    return pinsDaemonHttp
      .get(`${baseUrl}${path}`, {
        headers: getPinsDaemonAuthHeaders(),
        params,
        timeout,
      })
      .then((response) => response.data);
  },

  _pinsDaemonDeleteRequest(path, { baseUrl, timeout = 10000 } = {}) {
    return pinsDaemonHttp
      .delete(`${baseUrl}${path}`, { headers: getPinsDaemonAuthHeaders(), timeout })
      .then((response) => response.data);
  },

  _pinsDaemonPostRequest(path, data, { baseUrl, timeout = 10000 } = {}) {
    return pinsDaemonHttp
      .post(`${baseUrl}${path}`, data, {
        headers: {
          ...getPinsDaemonAuthHeaders(),
          'Content-Type': 'application/json',
        },
        timeout,
      })
      .then((response) => response.data);
  },

  _pinsDaemonPutRequest(path, data, { baseUrl, timeout = 10000 } = {}) {
    return pinsDaemonHttp
      .put(`${baseUrl}${path}`, data, {
        headers: {
          ...getPinsDaemonAuthHeaders(),
          'Content-Type': 'application/json',
        },
        timeout,
      })
      .then((response) => response.data);
  },

  _pinsDaemonPatchRequest(path, data, { baseUrl, timeout = 10000 } = {}) {
    return pinsDaemonHttp
      .patch(`${baseUrl}${path}`, data, {
        headers: {
          ...getPinsDaemonAuthHeaders(),
          'Content-Type': 'application/json',
        },
        timeout,
      })
      .then((response) => response.data);
  },
};
