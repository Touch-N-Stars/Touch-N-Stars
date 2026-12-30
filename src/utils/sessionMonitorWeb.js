const UNAVAILABLE = {
  available: false,
  enabled: false,
  running: false,
  connected: false,
  streamUrl: null,
  rigId: null,
  rigName: null,
  stoppedByUser: false,
  bootId: null,
  lastSeq: 0,
  coveredFrom: 0,
  deliveredSeq: 0,
  lastEventAt: null,
  notificationsGranted: false,
  ignoringBatteryOptimizations: false,
};

export class SessionMonitorWeb {
  async start() {
    return { ...UNAVAILABLE };
  }

  async stop() {
    return { ...UNAVAILABLE };
  }

  async getStatus() {
    return { ...UNAVAILABLE };
  }

  async allowStart() {
    return { ...UNAVAILABLE };
  }

  async setToastsShown() {}

  async acknowledge() {}

  async openBatterySettings() {}
}
