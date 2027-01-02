import { defineStore } from 'pinia';

// Which device is open as a sheet over the page (DeviceSheet.vue), by the id of its navigation
// entry, e.g. 'mount'. Not persisted.
export const useDeviceSheetStore = defineStore('deviceSheetStore', {
  state: () => ({ deviceId: null }),
  actions: {
    open(id) {
      this.deviceId = id;
    },
    close() {
      this.deviceId = null;
    },
  },
});
