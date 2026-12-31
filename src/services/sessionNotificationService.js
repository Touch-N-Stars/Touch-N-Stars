/**
 * Rig notifications while Touch-N-Stars is in the background or closed (#1492).
 *
 * PINS sends its notifications over SignalR only to clients connected at that
 * moment, and the app disconnects every transport when it goes to the background.
 * The pinsdaemon notify relay keeps them in a buffer with a sequence number. Two
 * consumers here:
 *
 * - Background monitor (SessionMonitor plugin), local network only, so it works on
 *   the PINS hotspot without internet:
 *   - Android: a foreground service keeps the daemon's notification stream open and
 *     posts phone notifications.
 *   - iOS: Local Push Connectivity. iOS runs the PushProvider extension while the
 *     phone is on one of the rig's Wi-Fi networks, also when the app is closed. The
 *     app collects those network names (matchSSIDs) whenever it reaches the rig.
 * - Catch-up (all platforms): on resume or cold start, a toast summarises what
 *   happened since this device last looked.
 *
 * While the app is open it shows the PINS notifications from the hub as toasts. Alerts of
 * the Raspberry Pi do not go over that hub, so a check every minute shows those that the
 * background monitor did not already show.
 */
import { reactive, watch } from 'vue';
import { Capacitor } from '@capacitor/core';
import i18n from '@/i18n';
import { apiStore } from '@/store/store';
import { useSettingsStore } from '@/store/settingsStore';
import { useToastStore } from '@/store/toastStore';
import apiPinsService from '@/services/apiPinsService';
import signalRNotificationService from '@/services/signalRNotificationService';
import { resolvePinsDaemonApiToken } from '@/services/api/core';
import { isAppBackgrounded } from '@/utils/appLifecycle';
import { createPoller } from '@/utils/poller';
import { SessionMonitor } from '@/utils/sessionMonitor';
import { WifiSignal } from '@/utils/wifiSignal';
import { readStoredJson, writeStoredJson } from '@/utils/safeStorage';
import {
  advanceCursor,
  isRelayResponse,
  mergeSsids,
  notificationKey,
  planDelivery,
  sinceForCursor,
  ssidsFromWifiStatus,
  summarizeMissedEvents,
  toastTypeForSeverity,
} from '@/utils/sessionNotifications';

const CURSOR_KEY = 'tns.sessionNotifications.cursor.v1';
// `since` beyond any real sequence number: returns the head (bootId, lastSeq) only.
const HEAD_SINCE = 2147483647;
// A cursor older than this is from another night; skip the summary, just resync.
const STALE_CURSOR_MS = 18 * 60 * 60 * 1000;
const RESUME_WAIT_MS = 30000;
// The whole buffer of the relay. A smaller limit drops the oldest events without a word.
const RELAY_BUFFER = 500;
const FOREGROUND_CHECK_MS = 60 * 1000;
// The hub and the relay deliver the same notification within moments. A toast without its
// relay event after this time stands for nothing any more.
const TOAST_MATCH_MS = 2 * 60 * 1000;
// How long the app waits for the monitor to show an event the relay already has.
const MONITOR_TURN_MS = 30 * 1000;

export const sessionNotificationState = reactive({
  // null: unknown yet, false: the daemon has no notify relay (update pinsdaemon)
  relayAvailable: null,
  monitor: null,
  error: '',
});

let initialized = false;
let deliveryRunning = false;
// The rig whose missed events were brought up; before that the summary has to come first.
let caughtUpHost = '';
// Hub notifications this app showed ({ key, at }) that the relay has not confirmed yet.
let toasts = [];
// Events left to the monitor, up to `seq`, because it was about to show them: { bootId, seq, at }
let leftToMonitor = null;
// Bumped when the user switches the monitor on, so an older status cannot switch it off again.
let userStarts = 0;
let monitorChange = Promise.resolve();

export function isBackgroundMonitorSupported() {
  const platform = Capacitor.getPlatform();
  return platform === 'android' || platform === 'ios';
}

const isIos = () => Capacitor.getPlatform() === 'ios';

/**
 * iOS: the Wi-Fi networks this rig was reached on (the phone's current network and what
 * the daemon reports), remembered per rig so the list survives a night on the hotspot.
 */
async function collectRigSsids(settingsStore) {
  const host = settingsStore.connection.ip;
  const found = [];
  try {
    const current = await WifiSignal.getCurrent();
    if (current?.ssid) found.push(current.ssid);
  } catch {
    // no Wi-Fi info entitlement or not on Wi-Fi
  }
  try {
    found.push(...ssidsFromWifiStatus(await apiPinsService.getPinsWifiStatus()));
  } catch {
    // older daemon or unreachable; keep what is stored
  }
  const stored = settingsStore.sessionNotifications.ssidsByHost?.[host] || [];
  const merged = mergeSsids(stored, found);
  if (merged.join('\n') !== stored.join('\n')) {
    settingsStore.setSessionNotifications({
      ssidsByHost: { ...(settingsStore.sessionNotifications.ssidsByHost || {}), [host]: merged },
    });
  }
  return merged;
}

/** Forgets the Wi-Fi networks of the current rig (iOS) and collects them again. */
export async function resetRigSsids() {
  const settingsStore = useSettingsStore();
  const host = settingsStore.connection.ip;
  const ssidsByHost = { ...(settingsStore.sessionNotifications.ssidsByHost || {}) };
  delete ssidsByHost[host];
  settingsStore.setSessionNotifications({ ssidsByHost });
  await applyBackgroundMonitor();
}

export function loadCursor() {
  return readStoredJson(CURSOR_KEY, null);
}

function saveCursor(cursor) {
  writeStoredJson(CURSOR_KEY, { ...cursor, savedAt: Date.now() });
}

async function fetchNotifications(since, limit) {
  try {
    const payload = await apiPinsService.getPinsNotifications(since, limit);
    const available = isRelayResponse(payload);
    sessionNotificationState.relayAvailable = available;
    return available ? payload : null;
  } catch (error) {
    if (error?.response?.status === 404) sessionNotificationState.relayAvailable = false;
    return null;
  }
}

function monitorLabels() {
  const t = i18n.global.t;
  const key = (name) => `components.settings.sessionNotifications.native.${name}`;
  return {
    channelService: t(key('channelService')),
    channelAlerts: t(key('channelAlerts')),
    channelEvents: t(key('channelEvents')),
    ongoingTitle: t(key('ongoingTitle')),
    // {rig} is replaced natively; vue-i18n would otherwise try to interpolate it.
    ongoingConnected: t(key('ongoingConnected'), { rig: '{rig}' }),
    ongoingReconnecting: t(key('ongoingReconnecting'), { rig: '{rig}' }),
    stop: t(key('stop')),
    defaultTitle: t(key('defaultTitle')),
  };
}

function rigName(settingsStore) {
  const instance = settingsStore.connection.instances?.find(
    (entry) => entry.id === settingsStore.selectedInstanceId
  );
  return instance?.name || settingsStore.connection.ip || 'PINS';
}

/** The selected rig, independent of the address it is currently reached at. */
function currentRigId(settingsStore) {
  const { ip, instances } = settingsStore.connection;
  const selected = instances?.find((entry) => entry.id === settingsStore.selectedInstanceId);
  return selected && selected.ip === ip ? selected.id : ip || '';
}

export async function refreshMonitorStatus() {
  if (!isBackgroundMonitorSupported()) return null;
  try {
    const startsBefore = userStarts;
    const status = await SessionMonitor.getStatus();
    sessionNotificationState.monitor = status;
    // Stopped in the Android notification: that is the user's decision, also for the app.
    const settingsStore = useSettingsStore();
    if (
      status?.stoppedByUser &&
      startsBefore === userStarts &&
      settingsStore.sessionNotifications.background
    ) {
      settingsStore.setSessionNotifications({ background: false });
    }
  } catch (error) {
    sessionNotificationState.monitor = null;
    console.warn('[SessionNotifications] status failed:', error?.message || error);
  }
  return sessionNotificationState.monitor;
}

/** The user switches the monitor on or off; the only way back after a Stop on the phone. */
export async function setBackgroundMonitor(enabled) {
  if (enabled && isBackgroundMonitorSupported()) {
    userStarts += 1;
    await SessionMonitor.allowStart();
    userStarts += 1;
  }
  useSettingsStore().setSessionNotifications({ background: enabled });
  await applyBackgroundMonitor();
}

/**
 * Starts, restarts or stops the background monitor to match the settings and the selected
 * rig. It watches one rig, the selected one: choosing another one stops it right away,
 * whether or not the new rig can be watched. A lost connection stops nothing: `isPINS` drops
 * while the app reconnects, and the monitor is supposed to cover exactly those moments.
 */
export function applyBackgroundMonitor() {
  if (!isBackgroundMonitorSupported()) return Promise.resolve();
  // One after the other: a start for the previous rig must not overtake a stop.
  monitorChange = monitorChange.then(matchMonitorToSettings).catch((error) => {
    console.warn('[SessionNotifications] monitor change failed:', error?.message || error);
  });
  return monitorChange;
}

/** Connected and checked: standard N.I.N.A., not a PINS that is still being recognised. */
function answersWithoutPins(store) {
  return store.isBackendReachable && store.pinsCheckResolvedOnce && !store.isPINS;
}

async function stopMonitor() {
  sessionNotificationState.monitor = await SessionMonitor.stop();
}

async function matchMonitorToSettings() {
  const settingsStore = useSettingsStore();
  const store = apiStore();
  sessionNotificationState.error = '';

  const status = await refreshMonitorStatus();
  const rigId = currentRigId(settingsStore);
  if (!settingsStore.sessionNotifications.background) {
    if (status?.enabled) await stopMonitor();
    return;
  }
  if (status?.enabled && status.rigId !== rigId) await stopMonitor();
  if (!settingsStore.connection.ip) return;

  const head = store.isPINS ? await fetchNotifications(HEAD_SINCE, 1) : null;
  if (!head) {
    // The address of this rig was edited and leads to one that cannot be watched: it
    // answered, as standard N.I.N.A. or with a daemon without the relay.
    const cannotBeWatched = store.isPINS
      ? sessionNotificationState.relayAvailable === false
      : answersWithoutPins(store);
    const active = sessionNotificationState.monitor;
    if (
      cannotBeWatched &&
      active?.enabled &&
      active.streamUrl !== apiPinsService.getPinsNotificationStreamUrl()
    ) {
      await stopMonitor();
    }
    return;
  }
  // Decided while the rig was asked: the next run in the queue takes care of it.
  if (!settingsStore.sessionNotifications.background || rigId !== currentRigId(settingsStore)) {
    return;
  }
  const ssids = isIos() ? await collectRigSsids(settingsStore) : undefined;
  try {
    sessionNotificationState.monitor = await SessionMonitor.start({
      ssids,
      streamUrl: apiPinsService.getPinsNotificationStreamUrl(),
      token: resolvePinsDaemonApiToken(),
      minSeverity: settingsStore.sessionNotifications.minSeverity,
      rigId,
      rigName: rigName(settingsStore),
      bootId: head.bootId,
      since: head.lastSeq,
      labels: monitorLabels(),
    });
  } catch (error) {
    if (error?.code === 'STOPPED_BY_USER') {
      await refreshMonitorStatus();
      return;
    }
    const t = i18n.global.t;
    sessionNotificationState.error =
      error?.code === 'PERMISSION_DENIED'
        ? t(
            isIos()
              ? 'components.settings.sessionNotifications.permissionDeniedIos'
              : 'components.settings.sessionNotifications.permissionDenied'
          )
        : error?.code === 'NO_SSID'
          ? t('components.settings.sessionNotifications.noSsid')
          : error?.message || String(error);
    if (error?.code === 'PERMISSION_DENIED') {
      settingsStore.setSessionNotifications({ background: false });
    }
  }
}

function waitForBackend(store, timeoutMs) {
  if (store.isBackendReachable && store.isPINS) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      stop();
      resolve(false);
    }, timeoutMs);
    const stop = watch(
      () => store.isBackendReachable && store.isPINS,
      (ready) => {
        if (!ready) return;
        clearTimeout(timer);
        stop();
        resolve(true);
      }
    );
  });
}

function showEvents(summary, { title, intro = [], incomplete = false }) {
  const t = i18n.global.t;
  const lines = (summary?.latest || []).map((event) =>
    event.title ? `${event.title}: ${event.message}` : event.message
  );
  const hint = incomplete ? [t('components.settings.sessionNotifications.catchUpIncomplete')] : [];
  // Events of unknown severity are missing: never less than a warning.
  const type = toastTypeForSeverity(summary?.worst);
  useToastStore().showToast({
    type: incomplete && type === 'info' ? 'warning' : type,
    title,
    message: [...intro, ...lines, ...hint].join('\n'),
    autoClose: type !== 'error',
    autoCloseDelay: 12000,
  });
}

/**
 * Fetches everything after the cursor and shows what did not reach the user yet. The cursor
 * moves only after that: a failed request or a crash in between shows it again.
 *
 * @param {(summary: object|null, incomplete: boolean) => void} show
 */
async function deliverMissed(host, cursor, show) {
  const settingsStore = useSettingsStore();
  const { minSeverity } = settingsStore.sessionNotifications;
  // By bootId alone: the same rig may be reached at another address now.
  let since = sinceForCursor(cursor);
  // Before the request: events that arrive meanwhile then belong to the monitor.
  const monitor = await refreshMonitorStatus();
  let payload = await fetchNotifications(since, RELAY_BUFFER);
  if (payload && since > 0 && payload.bootId !== cursor.bootId) {
    // The daemon restarted and counts from 1 again.
    since = 0;
    payload = await fetchNotifications(since, RELAY_BUFFER);
  }
  if (!payload || settingsStore.connection.ip !== host) return false;

  if (leftToMonitor?.bootId !== payload.bootId) leftToMonitor = null;
  const waited = leftToMonitor && Date.now() - leftToMonitor.at >= MONITOR_TURN_MS;
  const { unseen, processedSeq, incomplete, openToasts } = planDelivery(payload, {
    minSeverity,
    since,
    monitor,
    waitedFor: waited ? leftToMonitor.seq : 0,
    toasts,
  });
  if (processedSeq >= (leftToMonitor?.seq ?? 0)) leftToMonitor = null;
  if (processedSeq < payload.lastSeq && !leftToMonitor) {
    leftToMonitor = { bootId: payload.bootId, seq: payload.lastSeq, at: Date.now() };
  }
  const summary = summarizeMissedEvents(unseen, minSeverity);
  if (summary || incomplete) show(summary, incomplete);

  const seen = { bootId: payload.bootId, lastSeq: processedSeq, events: [] };
  saveCursor(advanceCursor(cursor, seen, host));
  toasts = openToasts.filter((toast) => Date.now() - toast.at < TOAST_MATCH_MS);
  const openForMonitor =
    processedSeq > (monitor?.lastSeq || 0) ||
    monitor?.missing?.some(([first]) => first <= processedSeq);
  if (monitor?.bootId === payload.bootId && openForMonitor) {
    // Otherwise the monitor would post what was just shown here.
    await SessionMonitor.acknowledge({ bootId: payload.bootId, seq: processedSeq });
  }
  return true;
}

/** Shows a toast with what happened since this device last looked. */
export async function runCatchUp() {
  const settingsStore = useSettingsStore();
  const store = apiStore();
  if (deliveryRunning || !store.isPINS) return;
  deliveryRunning = true;
  try {
    const host = settingsStore.connection.ip;
    const cursor = loadCursor();
    const stale = !cursor?.savedAt || Date.now() - cursor.savedAt > STALE_CURSOR_MS;

    if (!settingsStore.sessionNotifications.catchUp || stale) {
      const head = await fetchNotifications(HEAD_SINCE, 1);
      if (!head) return;
      saveCursor(advanceCursor(cursor, head, host));
      caughtUpHost = host;
      return;
    }

    const t = i18n.global.t;
    const done = await deliverMissed(host, cursor, (summary, incomplete) =>
      showEvents(summary, {
        title: t('components.settings.sessionNotifications.catchUpTitle'),
        intro: summary
          ? [t('components.settings.sessionNotifications.catchUpMessage', { count: summary.count })]
          : [],
        incomplete,
      })
    );
    if (done) caughtUpHost = host;
  } finally {
    deliveryRunning = false;
  }
}

/** While the app is open: alerts that neither a toast nor the background monitor showed. */
export async function checkInForeground() {
  const settingsStore = useSettingsStore();
  const store = apiStore();
  const host = settingsStore.connection.ip;
  if (deliveryRunning || isAppBackgrounded.value || !store.isPINS || !store.isBackendReachable) {
    return;
  }
  if (sessionNotificationState.relayAvailable === false) return;
  if (caughtUpHost !== host) {
    await runCatchUp();
    return;
  }
  deliveryRunning = true;
  try {
    const t = i18n.global.t;
    await deliverMissed(host, loadCursor(), (summary, incomplete) =>
      showEvents(summary, {
        title: t('components.settings.sessionNotifications.title'),
        incomplete,
      })
    );
  } finally {
    deliveryRunning = false;
  }
}

/**
 * Tells the background monitor whose notifications the app shows as toasts right now, so the
 * phone does not repeat them. Only with a working connection to the notification hub.
 */
export function updateToastsShown() {
  if (!isBackgroundMonitorSupported()) return;
  const shown =
    !isAppBackgrounded.value &&
    apiStore().isPINS &&
    Boolean(signalRNotificationService.isSignalRConnected());
  const streamUrl = shown ? apiPinsService.getPinsNotificationStreamUrl() : null;
  void SessionMonitor.setToastsShown({ streamUrl }).catch((error) => {
    console.warn('[SessionNotifications] toast state failed:', error?.message || error);
  });
}

export function initSessionNotifications() {
  if (initialized) return;
  initialized = true;
  const settingsStore = useSettingsStore();
  const store = apiStore();

  watch(
    () => [
      settingsStore.sessionNotifications.background,
      settingsStore.sessionNotifications.minSeverity,
      store.isPINS,
      answersWithoutPins(store),
      settingsStore.connection.ip,
      settingsStore.selectedInstanceId,
      settingsStore.language,
    ],
    () => {
      void applyBackgroundMonitor();
    },
    { immediate: true }
  );

  signalRNotificationService.addListener({
    onStatus: updateToastsShown,
    onNotification: (notification) => {
      toasts.push({ key: notificationKey(notification), at: Date.now() });
      if (toasts.length > RELAY_BUFFER) toasts.shift();
    },
  });
  // Another rig without a reload (setup wizard), or the same one at another address.
  watch(
    () => settingsStore.connection.ip,
    () => {
      sessionNotificationState.relayAvailable = null;
      updateToastsShown();
    },
    { flush: 'sync' }
  );
  watch(
    () => currentRigId(settingsStore),
    () => {
      toasts = [];
    }
  );
  watch([() => store.isPINS, isAppBackgrounded], updateToastsShown, { immediate: true });

  // Cold start: the app may have been closed while things happened on the rig.
  void waitForBackend(store, 5 * 60 * 1000).then((ready) => {
    if (ready) void runCatchUp();
  });
  createPoller(checkInForeground, FOREGROUND_CHECK_MS).start({ immediate: false });

  watch(isAppBackgrounded, async (backgrounded) => {
    if (backgrounded) {
      // The cursor stays where it is: what arrives from now on is not seen by anybody.
      caughtUpHost = '';
      return;
    }
    if (!(await waitForBackend(store, RESUME_WAIT_MS))) return;
    void runCatchUp();
    // iOS: the phone may be on a Wi-Fi network of the rig that is not in matchSSIDs yet.
    if (isIos() && settingsStore.sessionNotifications.background) void applyBackgroundMonitor();
  });
}
