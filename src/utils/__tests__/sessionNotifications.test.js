import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceCursor,
  isRelayResponse,
  MAX_RIG_SSIDS,
  mergeSsids,
  notificationKey,
  planDelivery,
  severityAtLeast,
  sinceForCursor,
  ssidsFromWifiStatus,
  summarizeMissedEvents,
  toastTypeForSeverity,
} from '../sessionNotifications.js';

const event = (seq, severity, message = `m${seq}`, title = '') => ({
  seq,
  severity,
  message,
  title,
});

test('severities are ordered info < success < warning < error', () => {
  assert.equal(severityAtLeast('error', 'warning'), true);
  assert.equal(severityAtLeast('warning', 'warning'), true);
  assert.equal(severityAtLeast('success', 'warning'), false);
  assert.equal(severityAtLeast('info', 'info'), true);
  assert.equal(severityAtLeast('bogus', 'warning'), false);
});

test('relay responses are told apart from older daemons and mock error responses', () => {
  assert.equal(isRelayResponse({ bootId: 'b', lastSeq: 3, events: [] }), true);
  assert.equal(isRelayResponse({ Success: false, StatusCode: 404 }), false);
  assert.equal(isRelayResponse(null), false);
  assert.equal(isRelayResponse({ bootId: 'b', lastSeq: '3', events: [] }), false);
});

test('since restarts at 0 for another daemon run or another rig', () => {
  const cursor = { host: '10.42.0.1', bootId: 'a', lastSeq: 12 };
  assert.equal(sinceForCursor(cursor, { bootId: 'a', host: '10.42.0.1' }), 12);
  assert.equal(sinceForCursor(cursor, { bootId: 'b', host: '10.42.0.1' }), 0);
  assert.equal(sinceForCursor(cursor, { bootId: 'a', host: '192.168.1.5' }), 0);
  assert.equal(sinceForCursor(null, { bootId: 'a' }), 0);
});

test('the cursor moves to the newest seen event and never backwards in one run', () => {
  const cursor = { host: 'h', bootId: 'a', lastSeq: 20 };
  assert.deepEqual(advanceCursor(cursor, { bootId: 'a', lastSeq: 5, events: [] }, 'h'), {
    host: 'h',
    bootId: 'a',
    lastSeq: 20,
  });
  assert.deepEqual(
    advanceCursor(
      cursor,
      { bootId: 'b', lastSeq: 2, events: [event(1, 'info'), event(2, 'error')] },
      'h'
    ),
    { host: 'h', bootId: 'b', lastSeq: 2 }
  );
});

test('the summary counts relevant events and shows the worst first, then the newest', () => {
  const events = [
    event(1, 'info'),
    event(2, 'warning', 'Star lost', 'Guider'),
    event(3, 'error', 'Park failed', 'Mount'),
    event(4, 'warning', 'HFR high'),
    event(5, 'warning', 'Clouds'),
  ];
  const summary = summarizeMissedEvents(events, 'warning');
  assert.equal(summary.count, 4);
  assert.equal(summary.worst, 'error');
  assert.deepEqual(
    summary.latest.map((e) => e.seq),
    [3, 5, 4]
  );
  assert.equal(summarizeMissedEvents([event(1, 'info')], 'warning'), null);
  assert.equal(summarizeMissedEvents([], 'info'), null);
});

test('toast types follow the worst severity', () => {
  assert.equal(toastTypeForSeverity('error'), 'error');
  assert.equal(toastTypeForSeverity('warning'), 'warning');
  assert.equal(toastTypeForSeverity('success'), 'info');
});

test('rig SSIDs are merged newest first, trimmed, without duplicates and capped', () => {
  assert.deepEqual(mergeSsids(['pins-rig', 'Home'], [' Home ', 'Garden', '']), [
    'Home',
    'Garden',
    'pins-rig',
  ]);
  const many = Array.from({ length: 15 }, (_, i) => `net${i}`);
  assert.equal(mergeSsids([], many).length, MAX_RIG_SSIDS);
  assert.deepEqual(mergeSsids(null, null), []);
});

test('SSIDs are read from the daemon Wi-Fi status and its connections', () => {
  assert.deepEqual(
    ssidsFromWifiStatus({
      ssid: 'Home',
      connections: [
        { role: 'hotspot', ssid: 'pins-rig' },
        { role: 'client', ssid: null },
      ],
    }),
    ['Home', 'pins-rig']
  );
  assert.deepEqual(ssidsFromWifiStatus({ Success: false }), []);
  assert.deepEqual(ssidsFromWifiStatus(null), []);
});

const pins = (seq, severity, message) => ({ ...event(seq, severity, message), source: 'nina' });
const host = (seq, severity, message) => ({ ...event(seq, severity, message), source: 'system' });
const relay = (events, extra = {}) => ({
  bootId: 'a',
  lastSeq: events.at(-1)?.seq ?? 0,
  events,
  ...extra,
});
const seqs = (plan) => plan.unseen.map((e) => e.seq);
const toast = (message) => ({ key: notificationKey({ message }), at: 0 });

test('only a notification the app really showed as a toast counts as seen', () => {
  const events = [pins(1, 'warning', 'Star lost'), host(2, 'warning', 'Low disk space')];
  const options = { minSeverity: 'warning', since: 0 };

  assert.deepEqual(seqs(planDelivery(relay(events), options)), [1, 2]);
  const plan = planDelivery(relay(events), {
    ...options,
    toasts: [toast(' Star lost '), toast('Low disk space')],
  });
  assert.deepEqual(seqs(plan), [2], 'alerts of the Raspberry Pi never come as a toast');
  assert.equal(plan.openToasts.length, 1);
});

test('one toast accounts for one of several equal notifications', () => {
  const events = [pins(1, 'warning', 'Star lost'), pins(2, 'warning', 'Star lost')];
  const plan = planDelivery(relay(events), {
    minSeverity: 'warning',
    since: 0,
    toasts: [toast('Star lost')],
  });
  assert.deepEqual(seqs(plan), [2]);
});

test('the monitor accounts for what reached the user, not for what it received', () => {
  const events = [3, 4, 5, 6].map((seq) => pins(seq, 'error', `m${seq}`));
  const monitor = { bootId: 'a', coveredFrom: 3, lastSeq: 6, missing: [[6, 6]] };
  const options = { minSeverity: 'warning', since: 2 };

  assert.deepEqual(seqs(planDelivery(relay(events), { ...options, monitor })), [3, 6]);
  assert.deepEqual(
    seqs(planDelivery(relay(events), { ...options, monitor: { ...monitor, bootId: 'b' } })),
    [3, 4, 5, 6],
    'the monitor of another rig says nothing about this one'
  );
});

test('what a connected monitor is about to show stays open', () => {
  const events = [pins(1, 'error'), pins(2, 'error')];
  const monitor = {
    bootId: 'a',
    enabled: true,
    connected: true,
    coveredFrom: 0,
    lastSeq: 1,
  };
  const options = { minSeverity: 'warning', since: 0 };
  const waiting = planDelivery(relay(events), { ...options, monitor });
  assert.deepEqual(seqs(waiting), []);
  assert.equal(waiting.processedSeq, 1);
  const waited = planDelivery(relay(events), { ...options, monitor, waitedFor: 2 });
  assert.deepEqual(seqs(waited), [2], 'the monitor never got it');

  const offline = planDelivery(relay(events), {
    ...options,
    monitor: { ...monitor, connected: false },
  });
  assert.deepEqual(seqs(offline), [2]);
  assert.equal(offline.processedSeq, 2);
});

test('events the relay dropped are reported unless the monitor had shown them', () => {
  const payload = relay([pins(20, 'info')], { truncated: true });
  const options = { minSeverity: 'warning', since: 5 };
  const monitor = { bootId: 'a', coveredFrom: 5, lastSeq: 19 };

  assert.equal(planDelivery(payload, options).incomplete, true);
  assert.equal(planDelivery(payload, { ...options, monitor }).incomplete, false);
  assert.equal(
    planDelivery(payload, { ...options, monitor: { ...monitor, lastSeq: 18 } }).incomplete,
    true
  );
});

test('a gap in what the monitor received is not covered', () => {
  // 11 was an error; the rig had dropped it when the monitor connected again
  const events = Array.from({ length: 500 }, (_, i) => pins(i + 12, 'info'));
  const payload = relay(events, { truncated: true });
  const monitor = { bootId: 'a', coveredFrom: 10, lastSeq: 511, missing: [[11, 11]] };
  const plan = planDelivery(payload, { minSeverity: 'warning', since: 10, monitor });
  assert.equal(plan.incomplete, true);
  assert.deepEqual(seqs(plan), []);
  assert.equal(plan.processedSeq, 511);
});

test('what the queue of the monitor dropped comes from the buffer, once', () => {
  const events = [11, 12, 13, 14].map((seq) => pins(seq, 'error', `m${seq}`));
  const monitor = { bootId: 'a', coveredFrom: 10, lastSeq: 14, missing: [[12, 13]] };
  const plan = planDelivery(relay(events), { minSeverity: 'warning', since: 10, monitor });
  assert.deepEqual(seqs(plan), [12, 13]);
  assert.equal(plan.incomplete, false);
});
