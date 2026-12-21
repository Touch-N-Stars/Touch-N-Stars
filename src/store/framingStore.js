import { defineStore } from 'pinia';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { degreesToDMS, degreesToHMS, raDecToAltAz, wait } from '@/utils/utils';

// Advanced API ids for /equipment/mount/tracking. Custom cannot be set there, so a mount
// tracking at a custom rate falls back to sidereal.
const TRACKING_MODE_IDS = { Sidereal: 0, Lunar: 1, Solar: 2, King: 3 };
// Time for the mount to report the effect of the abort before tracking is checked.
const TRACKING_SETTLE_MS = 1500;

async function restoreTracking(mode) {
  await wait(TRACKING_SETTLE_MS);
  const info = await apiService.mountAction('info');
  if (!info?.Response?.Connected || info.Response.AtPark || info.Response.TrackingEnabled) return;
  console.log('Tracking ended by the slew abort, switching it back on');
  await apiService.setTrackingMode(mode);
}

function isSkyPosition(raDeg, decDeg) {
  return (
    Number.isFinite(raDeg) &&
    raDeg >= 0 &&
    raDeg <= 360 &&
    Number.isFinite(decDeg) &&
    Math.abs(decDeg) <= 90
  );
}

// Where the store starts: at the pole, which nobody has chosen.
const START_RA = 0;
const START_DEC = 90;

function applyPosition(framingStore, raDeg, decDeg) {
  framingStore.RAangle = raDeg;
  framingStore.DECangle = decDeg;
  framingStore.RAangleString = degreesToHMS(raDeg);
  framingStore.DECangleString = degreesToDMS(decDeg);

  const site = apiStore().profileInfo?.AstrometrySettings;
  const { altitude, azimuth } = raDecToAltAz(
    raDeg,
    decDeg,
    site?.Latitude ?? 0,
    site?.Longitude ?? 0
  );
  framingStore.ALTangle = altitude;
  framingStore.AZangle = azimuth;
  framingStore.ALTangleString = altitude.toFixed(3);
  framingStore.AZangleString = azimuth.toFixed(3);
}

export const useFramingStore = defineStore('FramingStore', {
  state: () => ({
    framingInfo: [],
    searchQuery: '',
    targetSearchResult: [],
    selectedItem: null,
    RAangle: START_RA,
    DECangle: START_DEC,
    // RAangle/DECangle were typed in (or given as Alt/Az), see setManualPosition()
    positionTyped: false,
    RAangleString: '',
    DECangleString: '',
    ALTangle: 0,
    AZangle: 0,
    ALTangleString: '',
    AZangleString: '',
    useNinaCache: true,
    fov: 5,
    camWidth: 100,
    camHeight: 100,
    containerSize: 500,
    containerWidth: 500,
    containerHeight: 500,
    rotationAngle: 0,
    // The target of the last slew from the app ({ name, ra, dec, atMs }), so a new plan target
    // can start with what the mount was just sent to instead of 00:00:00 / +00°.
    lastTarget: null,
    // How the last slew ended ({ ok, centered, name, atMs }), for "target centered" feedback.
    lastSlewResult: null,
    // Sky position angle of the last plate solve and the timestamp of the log
    // line it came from. rotationAngle stays the target value (the one sent to
    // the hardware); these two are the measured value. Fed by logStore.
    solvedRotationAngle: null,
    solvedRotationTime: null,
    framingReloadKey: 0,
    cameraX: 0, // Kamera-Position X (absolut in Pixeln)
    cameraY: 0, // Kamera-Position Y (absolut in Pixeln)
    cameraRelativeX: 0.5, // Kamera-Position relativ zum Container (0-1)
    cameraRelativeY: 0.5, // Kamera-Position relativ zum Container (0-1)
    initialFovSet: false, // Flag um zu verhindern, dass FOV mehrfach angepasst wird
    isSlewing: false,
    isSlewingAndCentering: false,
    isRotating: false,
    width: 200,
    height: 200,
    slewIsStopt: false,
    // Set by cancelSlewAndCenter until the next slew starts, so the answer of the cancelled
    // request ("Slew cancelled") is not reported as a failure.
    slewCancelled: false,
    // Counts every stop or cancel sent from the app. NINA may report a stopped slew as finished,
    // so whoever goes on after a slew compares it with the value from before.
    slewStops: 0,
    isMosaicMode: false,
    mosaicCols: 2,
    mosaicRows: 2,
    mosaicOverlap: 10,
    mosaicPreserveAlignment: true,
    // Sky-Koordinaten der einzelnen Mosaik-Panels, berechnet aus den tatsächlich
    // gerenderten Pixelpositionen (inkl. Rotation + Drag). Quelle der Wahrheit
    // beim Speichern als Favorit, damit gespeicherte Panels exakt dem Overlay
    // entsprechen. Format: [{ label, ra, dec, rotation }]
    mosaicPanelCoords: [],
  }),
  getters: {
    // Single definition of "a solve has arrived", so the framing overlay and
    // the rotator page can never disagree about it.
    hasSolvedRotation: (state) =>
      typeof state.solvedRotationAngle === 'number' && Number.isFinite(state.solvedRotationAngle),

    // The target the user has chosen ({ name, raDeg, decDeg }, J2000), or null. Anything that
    // slews to "the target" has to use this: RAangle/DECangle alone start at the pole, and
    // selectedItem.RA/Dec stay at the object while its framing is moved.
    chosenTarget: ({ selectedItem, RAangle, DECangle }) =>
      selectedItem && isSkyPosition(RAangle, DECangle)
        ? { name: selectedItem.Name || '', raDeg: RAangle, decDeg: DECangle }
        : null,

    // Whether RAangle/DECangle are a position someone gave: a target, the centre of a moved
    // frame or typed coordinates, not the values the store starts with.
    hasPosition: ({ selectedItem, positionTyped, RAangle, DECangle }) =>
      isSkyPosition(RAangle, DECangle) &&
      (Boolean(selectedItem) || positionTyped || RAangle !== START_RA || DECangle !== START_DEC),
  },
  actions: {
    // Makes an object ({ Name, RA, Dec } in J2000 degrees) the target. Without a usable position
    // there is no target afterwards, so the one before is never mistaken for it.
    chooseTarget(item) {
      if (!isSkyPosition(item?.RA, item?.Dec)) {
        this.selectedItem = null;
        return;
      }
      this.selectedItem = item;
      this.positionTyped = false;
      applyPosition(this, item.RA, item.Dec);
    },

    // Like chooseTarget(), for an object that was just looked up: rotation and mosaic belong to
    // the target before it.
    chooseNewTarget(item) {
      this.rotationAngle = 0;
      this.isMosaicMode = false;
      this.chooseTarget(item);
    },

    // Coordinates given by hand (J2000 degrees). They are another place than the object chosen
    // before, so that one is dropped together with its rotation and mosaic. There is no
    // chosenTarget until they are opened in the atlas.
    setManualPosition(raDeg, decDeg) {
      this.clearTarget();
      if (!isSkyPosition(raDeg, decDeg)) return;
      this.positionTyped = true;
      applyPosition(this, raDeg, decDeg);
    },

    // Back to no target and no position, e.g. while coordinates are only half typed in.
    clearTarget() {
      if (this.selectedItem) {
        this.selectedItem = null;
        this.rotationAngle = 0;
        this.isMosaicMode = false;
      }
      this.positionTyped = false;
      this.RAangle = START_RA;
      this.DECangle = START_DEC;
      this.RAangleString = '';
      this.DECangleString = '';
      this.ALTangleString = '';
      this.AZangleString = '';
    },

    // "Last value wins": a new solve overwrites the target angle too, so the
    // frame shows reality. A solve that was already applied is recognised by
    // its timestamp and never applied a second time.
    applySolvedRotation(angle, timestamp) {
      if (typeof angle !== 'number' || !Number.isFinite(angle)) return false;
      const time = new Date(timestamp).getTime();
      if (!Number.isFinite(time)) return false;
      const knownTime = this.solvedRotationTime
        ? new Date(this.solvedRotationTime).getTime()
        : null;
      if (knownTime !== null && time <= knownTime) return false;

      this.solvedRotationAngle = angle;
      this.solvedRotationTime = timestamp;
      this.rotationAngle = angle;
      return true;
    },

    resetSolvedRotation() {
      this.solvedRotationAngle = null;
      this.solvedRotationTime = null;
    },

    async slew(RAangle, DECangle) {
      this.slewIsStopt = false;
      this.slewCancelled = false;
      console.log('SlewAndCenter', RAangle, DECangle);
      this.isSlewing = true;
      try {
        const response = await apiService.slewAndCenter(RAangle, DECangle, false);
        console.log('SlewAndCenter', response);
        if (!response.Success) return;
      } catch (error) {
        console.error('SlewAndCenter Error', error);
      } finally {
        this.isSlewing = false;
      }
    },
    async slewAndCenter(RAangle, DECangle) {
      console.log('SlewAndCenter', RAangle, DECangle);
      this.isSlewingAndCentering = true;
      try {
        await apiService.slewAndCenter(RAangle, DECangle, true);
      } catch (error) {
        console.error('SlewAndCenter Error', error);
      } finally {
        this.isSlewingAndCentering = false;
      }
    },
    // Resolves to the backend's answer (null on a request error). The request waits for the
    // result, so Success says whether the slew - and the centering, if asked for - worked.
    async slewAndCenterRotate(RAangle, DECangle, center, rotate, name = '') {
      this.slewIsStopt = false;
      this.slewCancelled = false;
      console.log('SlewAndCenterRotate', RAangle, DECangle);
      this.isSlewingAndCentering = true;
      this.lastTarget = { name: name || '', ra: RAangle, dec: DECangle, atMs: Date.now() };
      let response = null;
      try {
        response = await apiService.slewAndCenter(
          RAangle,
          DECangle,
          center,
          rotate,
          this.rotationAngle
        );
      } catch (error) {
        console.error('SlewAndCenter Error', error);
      } finally {
        this.isSlewingAndCentering = false;
      }
      this.lastSlewResult = {
        ok: response?.Success === true,
        centered: Boolean(center),
        name: name || '',
        atMs: Date.now(),
      };
      return response;
    },
    async slewStop() {
      console.log('slewStop');
      this.slewIsStopt = true;
      this.slewStops++;
      try {
        const response = await apiService.slewStop();
        console.log('slewStop', response);
      } catch (error) {
        console.error('SlewAndCenter Error', error);
      } finally {
        this.isSlewing = false;
        this.isSlewingAndCentering = false;
        this.isRotating = false;
        this.slewIsStopt = false;
      }
    },
    // Aborts a slew or slew-and-center started from the app, also while the mount stands still
    // and NINA is exposing, solving or waiting for the next attempt. Only the Advanced API's
    // slew/stop cancels that centering - closing NINA's plate solving window does not. slew/stop
    // also aborts the mount, which ends tracking on INDI mounts, so tracking is switched back
    // on when it was running before.
    async cancelSlewAndCenter() {
      const store = apiStore();
      const wasTracking = Boolean(store.mountInfo.TrackingEnabled);
      const trackingMode = TRACKING_MODE_IDS[store.mountInfo.TrackingMode] ?? 0;
      this.slewIsStopt = true;
      this.slewCancelled = true;
      this.slewStops++;
      try {
        await apiService.slewStop();
        if (wasTracking) await restoreTracking(trackingMode);
      } catch (error) {
        console.error('Cancel SlewAndCenter Error', error);
      } finally {
        this.isSlewing = false;
        this.isSlewingAndCentering = false;
        this.isRotating = false;
        this.slewIsStopt = false;
      }
    },
    async cameraRotate() {
      console.log('cameraRotate', this.rotationAngle);
      this.isRotating = true;
      try {
        await apiService.framingRotate(this.rotationAngle);
      } catch (error) {
        console.error('cameraRotate Error', error);
      } finally {
        this.isRotating = false;
      }
    },
  },
});
