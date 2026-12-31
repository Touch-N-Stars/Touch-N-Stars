/**
 * Pure helpers for the session notification feature (#1492): the pinsdaemon notify
 * relay buffers rig events with a sequence number (`seq`) per daemon run (`bootId`).
 * The app keeps a cursor { bootId, lastSeq } so it can tell which events the user
 * has not seen yet, both for the Android background monitor and for the catch-up
 * summary after a resume.
 *
 * Received is not the same as seen. An event counts as seen when the app got it over the
 * PINS notification hub (that shows a toast) or when the background monitor says that it
 * reached the user. Alerts of the Raspberry Pi only come over the relay.
 */

export const SEVERITIES = ['info', 'success', 'warning', 'error'];

export function severityRank(severity) {
  const index = SEVERITIES.indexOf(severity);
  return index === -1 ? 0 : index;
}

export function severityAtLeast(severity, minimum) {
  return severityRank(severity) >= severityRank(minimum);
}

/** True when the payload comes from a daemon that has the notify relay. */
export function isRelayResponse(payload) {
  return (
    !!payload &&
    typeof payload.bootId === 'string' &&
    Number.isFinite(payload.lastSeq) &&
    Array.isArray(payload.events)
  );
}

/**
 * The `since` to ask the daemon for: the cursor's seq when it belongs to the daemon
 * run (and rig) we talk to, otherwise 0 - after a daemon restart every buffered
 * event is new.
 */
export function sinceForCursor(cursor, { bootId, host } = {}) {
  if (!cursor || !Number.isFinite(cursor.lastSeq)) return 0;
  if (host && cursor.host && cursor.host !== host) return 0;
  if (bootId && cursor.bootId && cursor.bootId !== bootId) return 0;
  return Math.max(0, cursor.lastSeq);
}

/** What a PINS notification is recognised by: the hub sends no sequence number. */
export function notificationKey({ title, message } = {}) {
  return `${title || ''}\n${String(message || '').trim()}`;
}

/**
 * Splits a /notifications response into what the user still has to be shown.
 *
 * @param {object} payload - response of the relay
 * @param {object} options
 * @param {string} options.minSeverity
 * @param {number} options.since - the `since` the response was asked with
 * @param {object|null} [options.monitor] - status of the background monitor
 * @param {number} [options.waitedFor] - events up to here were left to the monitor before,
 *   and it had its time
 * @param {{ key: string }[]} [options.toasts] - toasts the app showed, by notificationKey()
 * @returns {{ unseen: object[], processedSeq: number, incomplete: boolean, openToasts: object[] }}
 *   the events to show, how far the response is dealt with then, whether the relay had
 *   already dropped older events nobody saw, and the toasts it does not contain yet
 */
export function planDelivery(
  payload,
  { minSeverity, since, monitor = null, waitedFor = 0, toasts = [] }
) {
  const watched = monitor?.bootId === payload.bootId ? monitor : null;
  const coveredFrom = watched?.coveredFrom || 0;
  const coveredTo = watched?.lastSeq || 0;
  // What the monitor could not show, and what it never got: the rig drops events from its
  // buffer in a long interruption and from the queue of a slow connection.
  const missing = watched?.missing || [];
  const anyMissing = (from, to) => missing.some(([first, last]) => first <= to && from <= last);
  // Connected, but not there yet: the monitor shows these itself in a moment. Not for ever: it
  // does not notice a dropped event before the next one arrives.
  const monitorTakes = (seq) =>
    Boolean(watched?.enabled && watched.connected) && seq > coveredTo && seq > waitedFor;

  // The same message can come several times; each toast accounts for one of them.
  const openToasts = [...toasts];
  const shownAsToast = (event) => {
    if (event.source !== 'nina') return false;
    const key = notificationKey(event);
    const index = openToasts.findIndex((toast) => toast.key === key);
    if (index === -1) return false;
    openToasts.splice(index, 1);
    return true;
  };

  const unseen = [];
  let processedSeq = payload.lastSeq;
  for (const event of payload.events) {
    if (monitorTakes(event.seq)) {
      processedSeq = event.seq - 1;
      break;
    }
    const covered =
      event.seq > coveredFrom && event.seq <= coveredTo && !anyMissing(event.seq, event.seq);
    const toasted = shownAsToast(event);
    if (!covered && !toasted && severityAtLeast(event.severity, minSeverity)) unseen.push(event);
  }

  const oldest = payload.events[0]?.seq ?? payload.lastSeq + 1;
  const gapCovered =
    coveredFrom <= since && coveredTo >= oldest - 1 && !anyMissing(since + 1, oldest - 1);
  return {
    unseen,
    processedSeq,
    incomplete: Boolean(payload.truncated) && !gapCovered,
    openToasts,
  };
}

/** Cursor after a /notifications response was consumed. */
export function advanceCursor(cursor, payload, host) {
  const events = payload?.events || [];
  const newest = events.reduce((max, event) => Math.max(max, event.seq || 0), 0);
  const sameRun = cursor?.bootId === payload.bootId && cursor?.host === host;
  return {
    host,
    bootId: payload.bootId,
    lastSeq: Math.max(newest, payload.lastSeq ?? 0, sameRun ? cursor.lastSeq || 0 : 0),
  };
}

/**
 * Summary of what happened while the user was away. Returns null when nothing at or
 * above `minSeverity` arrived. `worst` decides the toast type.
 */
export function summarizeMissedEvents(events, minSeverity = 'warning') {
  const relevant = (events || []).filter((event) => severityAtLeast(event.severity, minSeverity));
  if (relevant.length === 0) return null;
  const worst = relevant.reduce(
    (current, event) =>
      severityRank(event.severity) > severityRank(current) ? event.severity : current,
    relevant[0].severity
  );
  return {
    count: relevant.length,
    worst,
    // A handful is enough for a toast: the worst first, then the newest. An error must not
    // disappear behind three later warnings.
    latest: [...relevant]
      .sort((a, b) => severityRank(b.severity) - severityRank(a.severity) || b.seq - a.seq)
      .slice(0, 3),
  };
}

export function toastTypeForSeverity(severity) {
  return severity === 'error' ? 'error' : severity === 'warning' ? 'warning' : 'info';
}

/** iOS only runs the background provider on these Wi-Fi networks (NEAppPushManager.matchSSIDs). */
export const MAX_RIG_SSIDS = 10;

/**
 * Wi-Fi networks this rig was reached on: the stored ones plus newly seen ones, newest
 * first, without duplicates or empty names.
 */
export function mergeSsids(stored, found) {
  const result = [];
  for (const ssid of [...(found || []), ...(stored || [])]) {
    const name = typeof ssid === 'string' ? ssid.trim() : '';
    if (name && !result.includes(name)) result.push(name);
  }
  return result.slice(0, MAX_RIG_SSIDS);
}

/** SSIDs the PINS daemon reports in GET /wifi/status (client Wi-Fi and its own hotspot). */
export function ssidsFromWifiStatus(status) {
  if (!status || typeof status !== 'object') return [];
  const names = [status.ssid, ...(status.connections || []).map((entry) => entry?.ssid)];
  return names.filter((name) => typeof name === 'string' && name.trim());
}
