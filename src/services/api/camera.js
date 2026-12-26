import axios from 'axios';
import { getUrls, overV3, simpleGetRequest } from './core';

// The imaging camera and PINS' guide camera slot share the same routes under
// /equipment/camera and /equipment/guidecamera: one implementation per call for both slots.
const CAMERA = 'camera';
const GUIDE_CAMERA = 'guidecamera';

function slotAction(slot, action, config) {
  const { BASE_URL } = getUrls();
  return (
    overV3(slot, action, null, config) ??
    simpleGetRequest(`${BASE_URL}/equipment/${slot}/${action}`, config)
  );
}

async function slotGet(slot, path, params, config = {}) {
  const { BASE_URL } = getUrls();
  const response = await axios.get(`${BASE_URL}/equipment/${slot}/${path}`, { params, ...config });
  return response.data;
}

// A command with its values, over v3 or to the address of the same name
const slotCommand = (slot, action, params) =>
  overV3(slot, action, params) ?? slotGet(slot, action, params);

const cool = (slot, temperature, minutes) => slotCommand(slot, 'cool', { temperature, minutes });
const warm = (slot, minutes) => slotCommand(slot, 'warm', { minutes });
const setBinning = (slot, mode) => slotCommand(slot, 'set-binning', { binning: mode });

export default {
  //-------------------------------------  Camera ---------------------------------------
  cameraAction(action, config) {
    return slotAction(CAMERA, action, config);
  },

  cameraCancelConnect() {
    return slotAction(CAMERA, 'cancel-connect');
  },

  async getCaptureStatisticsFull() {
    const v3 = overV3(CAMERA, 'capture-statistics');
    if (v3) return v3;
    const { BASE_URL } = getUrls();
    return simpleGetRequest(`${BASE_URL}/equipment/camera/capture/statistics/full`);
  },

  // Upstream ninaAPI: star detection rerun on the stretched preview PNG of the last capture, so
  // its HFR differs from the raw-image value of getCaptureStatisticsFull() (PINS only).
  async getLastCaptureStatistics() {
    const v3 = overV3(CAMERA, 'capture-statistics');
    if (v3) return v3;
    const { BASE_URL } = getUrls();
    return simpleGetRequest(`${BASE_URL}/equipment/camera/capture/statistics`);
  },

  async getPreparedImageStatistics() {
    const v3 = overV3('images', 'statistics');
    if (v3) return v3;
    const { BASE_URL } = getUrls();
    return simpleGetRequest(`${BASE_URL}/prepared-image/statistics`);
  },

  async startCapture(
    duration,
    gain,
    solve = false,
    omitImage = false,
    save = false,
    targetName = 'Snapshot',
    // Only v3 has to be told; the ninaAPI measures the stars anyway or when it is asked for them.
    detectStars = false
  ) {
    console.log('Zeit:', duration, 'Gain: ', gain);
    const v3 = overV3(CAMERA, 'capture', { duration, gain, solve, save, targetName, detectStars });
    if (v3) return v3;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/camera/capture`, {
        params: {
          duration: duration,
          gain: gain,
          solve: solve,
          omitImage: omitImage,
          save: save,
          targetName: targetName,
        },
      });
      return response.data;
    } catch (error) {
      // console.error('Error starting capture:', error);
      throw error;
    }
  },

  async getPlatesovle(duration, gain) {
    const v3 = overV3(CAMERA, 'capture-solved', { duration, gain });
    if (v3) return v3;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/camera/capture`, {
        params: {
          duration: duration,
          gain: gain,
          solve: true,
          omitImage: true,
          waitForResult: true,
        },
      });
      return response.data;
    } catch (error) {
      // console.error('Error starting capture:', error);
      throw error;
    }
  },

  async getCaptureResult(quality = 80) {
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/camera/capture`, {
        params: {
          getResult: true,
          quality: quality,
          autoPrepare: true,
          stream: true,
        },
        responseType: 'blob',
      });
      return response;
    } catch (error) {
      // console.error('Error retrieving capture result:', error);
      throw error;
    }
  },

  async getImageData() {
    const v3 = overV3(CAMERA, 'capture-result');
    if (v3) return v3;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/camera/capture`, {
        params: {
          getResult: true,
          omitImage: true,
        },
      });
      return response.data;
    } catch (error) {
      // console.error('Error retrieving capture result:', error);
      throw error;
    }
  },

  async getCaptureStatistics() {
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/image-history`, {
        params: { all: true },
      });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  startCameraCooling(temp, minutes) {
    return cool(CAMERA, temp, minutes);
  },

  async stopCameraCooling() {
    const v3 = overV3(CAMERA, 'cool', { cancel: true });
    if (v3) return v3;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/camera/cool`, {
        params: { cancel: true },
      });
      return response.data;
    } catch (error) {
      // console.error('Error retrieving capture result:', error);
      throw error;
    }
  },

  startCameraWarming(minutes) {
    return warm(CAMERA, minutes);
  },

  async stopCameraWarming() {
    const v3 = overV3(CAMERA, 'warm', { cancel: true });
    if (v3) return v3;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/camera/warm`, {
        params: {
          cancel: true,
        },
      });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  async startStoppWarming(cancel, minutes) {
    const v3 = overV3(CAMERA, 'warm', { cancel, minutes });
    if (v3) return v3;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/camera/warm`, {
        params: {
          cancel: cancel,
          minutes: minutes,
        },
      });
      return response.data;
    } catch (error) {
      // console.error('Error retrieving capture result:', error);
      throw error;
    }
  },

  async startStoppDewheater(power) {
    const v3 = overV3(CAMERA, 'dew-heater', { power });
    if (v3) return v3;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/camera/dew-heater`, {
        params: { power: power },
      });
      return response.data;
    } catch (error) {
      // console.error('Error retrieving capture result:', error);
      throw error;
    }
  },

  setBinningMode(mode) {
    return setBinning(CAMERA, mode);
  },

  async setReadoutMode(mode) {
    const v3 = overV3(CAMERA, 'set-readout', { mode });
    if (v3) return v3;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/camera/set-readout`, {
        params: { mode: mode },
      });
      return response.data;
    } catch (error) {
      // console.error('Error retrieving result:', error);
      throw error;
    }
  },

  //eg v2/api/equipment/camera/set-readout/snapshot?mode=1 or /image?mode=0
  async setReadoutModeType(type, mode) {
    const v3 = overV3(CAMERA, `set-readout/${type}`, { mode });
    if (v3) return v3;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/camera/set-readout/${type}`, {
        params: { mode: mode },
      });
      return response.data;
    } catch (error) {
      // console.error('Error retrieving result:', error);
      throw error;
    }
  },

  //eg v2/api/equipment/camera/usb-limit?=7
  async setCamerUsbLimit(limit) {
    const v3 = overV3(CAMERA, 'usb-limit', { limit });
    if (v3) return v3;
    try {
      const { BASE_URL } = getUrls();
      const response = await axios.get(`${BASE_URL}/equipment/camera/set-readout/`, {
        params: { limit: limit },
      });
      return response.data;
    } catch (error) {
      // console.error('Error retrieving result:', error);
      throw error;
    }
  },

  //-------------------------------------  Guide camera (PINS) ---------------------------------------
  // PINS' second camera slot: the camera's calls on /equipment/guidecamera.
  guideCameraAction(action, config) {
    return slotAction(GUIDE_CAMERA, action, config);
  },

  guideCameraCancelConnect() {
    return slotAction(GUIDE_CAMERA, 'cancel-connect');
  },

  // One exposure, returned as an image without going through the imaging pipeline (nothing is saved).
  guideCameraCapture(duration, gain, quality = 80) {
    const params = { duration: duration, quality: quality, resize: true, size: '1280x960' };
    if (gain !== null && gain !== undefined && gain !== '') {
      params.gain = gain;
    }
    return (
      overV3(GUIDE_CAMERA, 'capture-picture', params) ??
      slotGet(GUIDE_CAMERA, 'capture', params, { timeout: (duration + 120) * 1000 })
    );
  },

  guideCameraCool(temp, minutes) {
    return cool(GUIDE_CAMERA, temp, minutes);
  },

  guideCameraWarm(minutes) {
    return warm(GUIDE_CAMERA, minutes);
  },

  guideCameraSetBinning(mode) {
    return setBinning(GUIDE_CAMERA, mode);
  },
};
