import axios from 'axios';
import { DEFAULT_TIMEOUT, getUrls, getWithParams, overV3, simpleGetRequest } from './core';

export default {
  //-------------------------------------  Filterwheel ---------------------------------------
  filterAction(action, config) {
    const { BASE_URL } = getUrls();
    return (
      overV3('filterwheel', action, null, config) ??
      simpleGetRequest(`${BASE_URL}/equipment/filterwheel/${action}`, config)
    );
  },

  filterCancelConnect() {
    const { BASE_URL } = getUrls();
    return (
      overV3('filterwheel', 'cancel-connect') ??
      simpleGetRequest(`${BASE_URL}/equipment/filterwheel/cancel-connect`)
    );
  },

  async changeFilter(filterId) {
    const sent = overV3('filterwheel', 'change-filter', { filterId });
    if (sent) return sent;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/filterwheel/change-filter`, {
        params: { filterId: filterId },
      });
      return response.data;
    } catch (error) {
      // console.error('Error changing filter:', error);
      throw error;
    }
  },

  async removeFilter(filterNr) {
    const sent = overV3('filterwheel', 'remove-filter', { filterId: filterNr });
    if (sent) return sent;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/filterwheel/remove-filter`, {
        params: { filterId: filterNr },
      });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  //-------------------------------------  Rotator ---------------------------------------
  rotatorAction(action, config) {
    const { BASE_URL } = getUrls();
    return (
      overV3('rotator', action, null, config) ??
      simpleGetRequest(`${BASE_URL}/equipment/rotator/${action}`, config)
    );
  },

  rotatorCancelConnect() {
    const { BASE_URL } = getUrls();
    return (
      overV3('rotator', 'cancel-connect') ??
      simpleGetRequest(`${BASE_URL}/equipment/rotator/cancel-connect`)
    );
  },

  async moveRotator(position) {
    const sent = overV3('rotator', 'move', { position });
    if (sent) return sent;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/rotator/move`, {
        params: { position: position },
      });
      return response.data;
    } catch (error) {
      // console.error('Error moving Rotator:', error);
      throw error;
    }
  },

  async moveMechanicalRotator(position) {
    const sent = overV3('rotator', 'move-mechanical', { position });
    if (sent) return sent;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/rotator/move-mechanical`, {
        params: { position: position },
      });
      return response.data;
    } catch (error) {
      // console.error('Error moving mechanical Rotator:', error);
      throw error;
    }
  },

  async getRotatorBacklash() {
    const sent = overV3('rotator', 'get-backlash');
    if (sent) return sent;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/rotator/get-backlash`);
      return response.data;
    } catch (error) {
      // console.error('Error getting rotator backlash:', error);
      throw error;
    }
  },

  async setRotatorBacklash(angle) {
    const sent = overV3('rotator', 'set-backlash', { angle });
    if (sent) return sent;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/rotator/set-backlash`, {
        params: { angle: angle },
      });
      return response.data;
    } catch (error) {
      // console.error('Error setting rotator backlash:', error);
      throw error;
    }
  },

  //-------------------------------------  dome ---------------------------------------
  domeAction(action, config) {
    const { BASE_URL } = getUrls();
    return (
      overV3('dome', action, null, config) ??
      simpleGetRequest(`${BASE_URL}/equipment/dome/${action}`, config)
    );
  },

  domeCancelConnect() {
    const { BASE_URL } = getUrls();
    return (
      overV3('dome', 'cancel-connect') ??
      simpleGetRequest(`${BASE_URL}/equipment/dome/cancel-connect`)
    );
  },

  //-------------------------------------  focuser ---------------------------------------
  focusAction(action, config) {
    const { BASE_URL } = getUrls();
    return (
      overV3('focuser', action, null, config) ??
      simpleGetRequest(`${BASE_URL}/equipment/focuser/${action}`, config)
    );
  },

  focusCancelConnect() {
    const { BASE_URL } = getUrls();
    return (
      overV3('focuser', 'cancel-connect') ??
      simpleGetRequest(`${BASE_URL}/equipment/focuser/cancel-connect`)
    );
  },

  focuserAfAction(action) {
    const { API_URL } = getUrls();
    return (
      overV3('focuser', `autofocus-${action}`) ?? simpleGetRequest(`${API_URL}autofocus/${action}`)
    );
  },

  focuserLastAf() {
    const { BASE_URL } = getUrls();
    return (
      overV3('focuser', 'last-af') ?? simpleGetRequest(`${BASE_URL}/equipment/focuser/last-af`)
    );
  },

  async moveFocuser(position) {
    const sent = overV3('focuser', 'move', { position });
    if (sent) return sent;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/focuser/move`, {
        params: { position },
      });
      return response.data;
    } catch (error) {
      // console.error('Error moving focuser:', error);
      throw error;
    }
  },

  //-------------------------------------  Switch ----------------------------------------
  switchAction(action, config) {
    const { BASE_URL } = getUrls();
    return (
      overV3('switch', action, null, config) ??
      simpleGetRequest(`${BASE_URL}/equipment/switch/${action}`, config)
    );
  },

  switchCancelConnect() {
    const { BASE_URL } = getUrls();
    return (
      overV3('switch', 'cancel-connect') ??
      simpleGetRequest(`${BASE_URL}/equipment/switch/cancel-connect`)
    );
  },

  async setSwitch(id, value) {
    const sent = overV3('switch', 'set', { index: id, value });
    if (sent) return sent;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/switch/set`, {
        params: {
          index: id,
          value: value,
        },
      });
      return response.data;
    } catch (error) {
      // console.error('Error setSwitch:', error);
      throw error;
    }
  },

  //-------------------------------------  Weather ----------------------------------------
  weatherAction(action, config) {
    const { BASE_URL } = getUrls();
    return (
      overV3('weather', action, null, config) ??
      simpleGetRequest(`${BASE_URL}/equipment/weather/${action}`, config)
    );
  },

  weatherCancelConnect() {
    const { BASE_URL } = getUrls();
    return (
      overV3('weather', 'cancel-connect') ??
      simpleGetRequest(`${BASE_URL}/equipment/weather/cancel-connect`)
    );
  },

  //------------------------------------- AlpacaDirect ----------------------------------------
  async getAlpacaDirectSettings(deviceType) {
    const { API_URL } = getUrls();
    return simpleGetRequest(`${API_URL}alpaca-direct/${deviceType}/settings`);
  },

  async setAlpacaDirectSettings(deviceType, body) {
    const { API_URL } = getUrls();
    const response = await axios.put(`${API_URL}alpaca-direct/${deviceType}/settings`, body, {
      timeout: DEFAULT_TIMEOUT,
    });
    return response.data;
  },

  //-------------------------------------  guider ---------------------------------------
  /* commands:
      - info
      - clear-calibration
      - graph
      - graph/clear           */

  guiderAction(action, config) {
    const { BASE_URL } = getUrls();
    return (
      overV3('guider', action, null, config) ??
      simpleGetRequest(`${BASE_URL}/equipment/guider/${action}`, config)
    );
  },

  guiderCancelConnect() {
    const { BASE_URL } = getUrls();
    return (
      overV3('guider', 'cancel-connect') ??
      simpleGetRequest(`${BASE_URL}/equipment/guider/cancel-connect`)
    );
  },

  // PINS only. Every guide step since the API started; `after` is the Id of the last known step.
  guiderHistory(after = null) {
    const v3 = overV3('guider', 'history', { after });
    if (v3) return v3;
    const { BASE_URL } = getUrls();
    const url = `${BASE_URL}/equipment/guider/history`;
    return after ? getWithParams(url, { after }) : simpleGetRequest(url);
  },

  // PINS only: not available in the official ninaAPI build.
  guiderClearGraph() {
    const v3 = overV3('guider', 'clear-graph');
    if (v3) return v3;
    const { BASE_URL } = getUrls();
    return simpleGetRequest(`${BASE_URL}/equipment/guider/graph/clear`);
  },

  async guiderStart(calibrate) {
    //calibrate = true or false
    const v3 = overV3('guider', 'start', { calibrate });
    if (v3) return v3;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/guider/start`, {
        params: { calibrate },
      });
      return response.data;
    } catch (error) {
      // console.error('Error retrieving logs result:', error);
      throw error;
    }
  },

  //-------------------------------------  safety ---------------------------------------
  safetyAction(action, config) {
    const { BASE_URL } = getUrls();
    return (
      overV3('safetymonitor', action, null, config) ??
      simpleGetRequest(`${BASE_URL}/equipment/safetymonitor/${action}`, config)
    );
  },

  safetyCancelConnect() {
    const { BASE_URL } = getUrls();
    return (
      overV3('safetymonitor', 'cancel-connect') ??
      simpleGetRequest(`${BASE_URL}/equipment/safetymonitor/cancel-connect`)
    );
  },
};
