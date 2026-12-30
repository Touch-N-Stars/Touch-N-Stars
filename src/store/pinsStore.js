import { defineStore } from 'pinia';

export const usePinsStore = defineStore('pins', {
  state: () => ({
    timeSyncEnabled: false,
    // Set once the user switches automatic time sync on or off by hand. Until then a new
    // PINS profile switches it on (see enableTimeSyncForNewProfile).
    timeSyncChosen: false,
    suppressTimeWarning: false,
    stationaryMode: false,
    wifiList: [],
    selectedSsid: '',
    wifiPassword: '',
    selectedBand: 'auto',
    autoConnect: false,
    isScanning: false,
    wifiConnected: false,
    terminalLogs: [],
    terminalStatus: 'Idle',
    activeOperation: null,
    currentJobId: null,
  }),
  getters: {
    isUpgradeRunning(state) {
      return state.activeOperation === 'upgrade' && state.terminalStatus === 'Running';
    },
    isUpgradeWaitingForBackend(state) {
      return state.activeOperation === 'upgrade' && state.terminalStatus === 'Success';
    },
    shouldShowUpgradeOverlay() {
      return this.isUpgradeRunning || this.isUpgradeWaitingForBackend;
    },
    shouldSuppressConnectionToasts() {
      return this.shouldShowUpgradeOverlay;
    },
  },
  actions: {
    setTimeSync(enabled) {
      this.timeSyncEnabled = enabled;
      this.timeSyncChosen = true;
    },
    // The Pi has no real-time clock, so PINS comes up with a wrong time after every power-up
    // and the time warning would greet the user on each start. A new profile gets automatic
    // sync instead; profiles set up before keep whatever the user runs with.
    // Returns whether it switched sync on.
    enableTimeSyncForNewProfile() {
      if (this.timeSyncChosen || this.timeSyncEnabled) return false;
      this.timeSyncEnabled = true;
      return true;
    },
    setSuppressTimeWarning(value) {
      this.suppressTimeWarning = value;
    },
    clearTerminalLogs() {
      this.terminalLogs = [];
    },
    appendTerminalLog(message) {
      this.terminalLogs.push(message);
      // Keep memory bounded for long-running sessions.
      if (this.terminalLogs.length > 1000) {
        this.terminalLogs.splice(0, this.terminalLogs.length - 1000);
      }
    },
    setTerminalStatus(status) {
      this.terminalStatus = status;
    },
    setActiveOperation(operation) {
      this.activeOperation = operation;
    },
    setCurrentJobId(jobId) {
      this.currentJobId = jobId;
    },
    finalizeUpgradeRecovery() {
      if (!this.isUpgradeWaitingForBackend) {
        return;
      }

      this.activeOperation = null;
      this.currentJobId = null;
      this.terminalStatus = 'Idle';
    },
    resetUpgradeOverlay() {
      this.activeOperation = null;
      this.currentJobId = null;
      this.terminalStatus = 'Idle';
    },
  },
  // pinia-plugin-persistedstate v4: the key defaults to the store id ('pins'), where the
  // user's values have always been stored. Only the settings are kept. Run state
  // (upgrade, Wi-Fi scan, terminal) must not survive a restart: a restored 'Running'
  // brought back the blocking upgrade overlay and a restored scan locked the rescan
  // button. An upgrade that outlives a restart is resumed by the upgrade tracker from
  // its own saved job instead (App.vue).
  persist: {
    pick: ['timeSyncEnabled', 'timeSyncChosen', 'suppressTimeWarning'],
  },
});
