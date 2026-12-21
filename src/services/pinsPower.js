export class PowerBlocked extends Error {}

// Polling and concurrent connection attempts share one measurement per host session.
const pending = new WeakMap();
function readPower(store, epoch) {
  const current = pending.get(store);
  if (current?.epoch === epoch) return current.request;
  // Load lazily: apiPinsService itself imports the shared HTTP client.
  const request = import('./apiPinsService')
    .then(({ default: api }) => api.fetchSystemPowerStatus(true))
    .finally(() => {
      if (pending.get(store)?.request === request) pending.delete(store);
    });
  pending.set(store, { epoch, request });
  return request;
}

// A missing reading cannot clear a previously confirmed fault. Older daemons
// and non-Pi hosts may have no power telemetry at all.
export async function checkPinsPower(store, connecting = false) {
  if (!store.isPINS) return;
  const epoch = store.connectionEpoch;
  const status = await readPower(store, epoch);
  if (!store.isPINS || epoch !== store.connectionEpoch) {
    if (connecting) throw new PowerBlocked();
    return;
  }
  for (const key of ['underVoltage', 'usbOverCurrent']) {
    if (typeof status?.[key] === 'boolean') store.pinsFaults[key] = status[key];
  }
  const blocked = store.pinsFaults.underVoltage || store.pinsFaults.usbOverCurrent;
  store.powerUnconfirmed =
    blocked &&
    Object.keys(store.pinsFaults).some((key) => store.pinsFaults[key] && status?.[key] !== true);
  if (!blocked) store.showPowerFault = false;
  if (connecting && blocked) {
    store.showPowerFault = true;
    throw new PowerBlocked();
  }
  return status;
}
