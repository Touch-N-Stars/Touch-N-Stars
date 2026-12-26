// Runs the real App.vue, the progress panel and single pages in Node against simulated rigs, to
// test what opens and closes which connection when. Only the templates are left out: a component is
// mounted with its real <script setup> and renders nothing. Import it before any application
// module. Test-only code.
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import axios from 'axios';
import { createRenderer, h, nextTick, shallowRef, watch } from 'vue';
import { compileScript, parse } from 'vue/compiler-sfc';
import { createHead } from '@unhead/vue/server';
import { createMemoryHistory, createRouter } from 'vue-router';
import {
  installBrowserGlobals,
  freshPinia,
  FakeWebSocket,
} from '../../../test-helpers/browserEnv.js';
import { stateOf } from '../../../test-helpers/fakeRig.js';
import { HubConnectionBuilder, HubConnectionState } from '../../../test-helpers/fakeSignalR.js';

export const fixture = (name) =>
  JSON.parse(
    fs.readFileSync(new URL(`../../../../docs/rebuild/fixtures/${name}`, import.meta.url))
  );

// --- Browser ----------------------------------------------------------------

class FakeElement extends EventTarget {
  style = { setProperty() {}, removeProperty() {} };
  classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
  dataset = {};
  setAttribute() {}
  appendChild() {}
}
globalThis.window = Object.assign(new EventTarget(), {
  location: { hostname: 'app.local', port: '8080', protocol: 'http:' },
  innerWidth: 400,
  innerHeight: 800,
});
globalThis.document = Object.assign(new FakeElement(), {
  hidden: false,
  documentElement: new FakeElement(),
  head: new FakeElement(),
  body: new FakeElement(),
  createElement: () => new FakeElement(),
  getElementById: () => null,
  querySelector: () => null,
});
installBrowserGlobals();

// --- Components -------------------------------------------------------------

const SCRIPT_ONLY = '?script';
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.endsWith(SCRIPT_ONLY)) return nextResolve(specifier, context);
    const url = new URL(specifier.replace('@/', '../../../'), import.meta.url).href;
    return { url, shortCircuit: true };
  },
  load(url, context, nextLoad) {
    const asModule = (source) => ({ format: 'module', source, shortCircuit: true });
    if (url.endsWith('/package.json')) {
      return asModule(`export default ${fs.readFileSync(fileURLToPath(url), 'utf8')}`);
    }
    if (!url.endsWith(SCRIPT_ONLY)) return nextLoad(url, context);
    const filename = fileURLToPath(url.slice(0, -SCRIPT_ONLY.length));
    const { descriptor } = parse(fs.readFileSync(filename, 'utf8'), { filename });
    return asModule(compileScript(descriptor, { id: 'test' }).content);
  },
});
/** The component behind e.g. '@/App.vue' without its template. */
export async function loadComponent(path) {
  const { default: component } = await import(`${path}${SCRIPT_ONLY}`);
  return { ...component, render: () => null };
}

// --- Rigs and network -------------------------------------------------------

// Which connection a path belongs to
const TOPICS = {
  '/v2/socket': 'events',
  '/v2/mount': 'mount',
  '/ws/mount-control': 'mount',
  '/ws/mount': 'mount',
  '/v2/tppa': 'tppa',
  '/ws/nina/socket': 'events',
  '/ws/nina/tppa': 'tppa',
  '/ws/internal-guider': 'nativeGuider',
  '/ws/events': 'v3',
  '/hubs/notifications': 'notifications',
  '/hubs/progress': 'progress',
  '/hubs/dialogs': 'dialogs',
  '/hubs/messageboxes': 'messageboxes',
};
// SignalR notices a silent server after this time (serverTimeoutInMilliseconds)
const HUB_TIMEOUT_MS = 30000;

let sessions = 0;
/** The v3 side of a plugin. Every rig has one, only the modes 'compare' and 'v3' use it. */
function createV3(rig) {
  const platform = rig.pins ? 'pins' : 'nina';
  const { session, seq, topics } = stateOf(platform);
  const v3 = {
    // Without it, the plugin is an older one
    isThere: true,
    // Of its own: the app remembers the last one beyond a test
    session: `${session}-${++sessions}`,
    seq,
    topics,
    // HTTP status by path while it cannot be read: { info: 500, state: 500 }
    fails: {},
    // What the app sent, as { path, body }
    commands: [],
    /** Answers a command with { status, data }, or null to stay silent about it (no network). */
    onCommand: () => ({ status: 200, data: {} }),

    /** The topic has a new content; undefined takes it out, as in a plugin that does not know it. */
    change(topic, data) {
      v3.topics = { ...v3.topics, [topic]: data };
      v3.seq += 1;
      v3.send({ topic, type: 'changed', data });
    },
    restart(changes = {}) {
      v3.session += '-next';
      v3.seq = 0;
      v3.topics = { ...v3.topics, ...changes };
    },
    send: (message) =>
      connections
        .findLast(({ topic, host }) => topic === 'v3' && host === rig.host)
        ?.send({ session: v3.session, seq: v3.seq, ...message }),
    answer(path) {
      if (!v3.isThere || v3.fails[path]) return null;
      if (path === 'info') return fixture(`info.${platform}.json`);
      if (path !== 'state') return null;
      return structuredClone({ session: v3.session, seq: v3.seq, topics: v3.topics });
    },
  };
  return v3;
}

/** The plugin's side of /ws/mount, as far as a client sees it. */
function createSteering() {
  // Who holds a press: { connection, press, direction }
  let held = null;
  const steering = {
    // false: it reads, but says nothing any more
    isAnswering: true,
    // Code of the error every move gets instead
    refuses: null,
    stateFor: (connection) =>
      held
        ? {
            state: 'moving',
            direction: held.direction,
            yours: held.connection === connection,
            press: held.connection === connection ? held.press : undefined,
          }
        : { state: 'idle', yours: false },
    say: (connection, message) => connection.send({ type: 'state', ...message }),
    receive(connection, { type, press, direction }) {
      if (type === 'move' && steering.refuses) {
        connection.send({ type: 'error', code: steering.refuses, message: 'no', press });
      } else if (type === 'move') {
        held = { connection, press, direction };
      } else if (type === 'stop' || (type === 'release' && held?.connection === connection)) {
        held = null;
      }
      if (steering.isAnswering) steering.say(connection, steering.stateFor(connection));
    },
    /** Another client steers. */
    pressElsewhere: (direction) => (held = { direction }),
  };
  return steering;
}

let log = [];
let rigs = new Map();
// Every socket and hub of the running test, closed ones included
let connections = [];

/**
 * @param {string} host
 * @param {object} [options]
 * @param {boolean} [options.pins] PINS or NINA
 * @param {object[]} [options.events] its event history
 * @param {string} [options.guiderId]
 */
export function addRig(host, { pins = false, events = [], guiderId = 'PHD2_Single' } = {}) {
  const held = new Map();
  const rig = {
    host,
    pins,
    events,
    guiderId,
    // 'up', 'refusing' (NINA is closed) or 'silent' (no network: nothing answers, nothing closes)
    state: 'up',
    // Topics whose connections are refused although the rig is up
    refuses: [],
    // Topics it neither accepts nor refuses
    ignores: [],
    // Hubs whose start fails only this long after they were stopped, as with a dead network
    stopDelay: 0,
    /** Called with the topic right after the rig has accepted a connection. */
    onAccepted: () => {},
    // What /api/dialogs/list says
    oldDialogs: { Dialogs: [], Count: 0 },
    // More answers by path, or others than those of answerOf()
    answers: {},
    // Every request as "METHOD path". What the plugin forwards to the ninaAPI is listed under its
    // path there, so a test need not care about the way; forwarded and direct tell it.
    requests: [],
    forwarded: 0,
    direct: 0,
    // What the plugin answers instead of forwarding: { status, data }
    noNinaApi: null,
    steering: createSteering(),
    held,
    /** The answers of this path wait until release(). */
    hold: (path) => held.set(path, []),
    release(path) {
      const waiting = held.get(path);
      held.delete(path);
      waiting.forEach((answer) => answer());
    },
  };
  rig.v3 = createV3(rig);
  rigs.set(host, rig);
  return rig;
}

const STARTED = '2026-12-25T20:00:00Z';

function answerOf(rig, path, query = new URLSearchParams()) {
  const ok = (Response) => ({ Success: true, StatusCode: 200, Response });
  const answers = {
    '/api/version': () => ({ version: '9.0.0.0' }),
    '/api/get-api-port': () => 1888,
    '/api/v3/info': () => rig.v3.answer('info'),
    '/api/v3/state': () => rig.v3.answer('state'),
    '/api/v3/application': () => ({ startedAt: STARTED, time: new Date().toISOString() }),
    '/api/v3/application/events': () => ({
      session: rig.v3.session,
      events: rig.events
        .map((event, i) => ({ id: i + 1, ...event }))
        .filter(({ id }) => id > Number(query.get('after') ?? 0)),
    }),
    '/api/v3/profile': () => ({ Id: rig.host }),
    '/api/v3/images': () => ({ images: [] }),
    '/api/dialogs/list': () => ok(rig.oldDialogs),
    '/api/dialogs/click-button': () => ok({}),
    '/v2/api/version': () => ok('9.0.0.0'),
    '/v2/api/version/pins': () => (rig.pins ? ok('3.3.0') : null),
    '/v2/api/event-history': () => ok(rig.events),
    '/v2/api/image-history': () => ok([]),
    '/v2/api/profile/show': () => ok({ Id: rig.host }),
    '/v2/api/equipment/guider/info': () => ok({ Connected: true, DeviceId: rig.guiderId }),
    '/v2/api/equipment/mount/info': () => ok({ Connected: true, AtPark: false }),
    '/v2/api/dialogs/list': () => ok({ Dialogs: [], Count: 0 }),
    '/api/logs': () => [],
    '/system/time': () => ({ iso: new Date().toISOString() }),
  };
  return (rig.answers[path] ?? answers[path])?.() ?? null;
}

// Set before any application module creates an axios instance of its own
axios.defaults.adapter = (config) =>
  new Promise((resolve, reject) => {
    const fail = (message, code, response) =>
      reject(Object.assign(new Error(message), { code, config, response }));
    const url = new URL(config.url, 'http://app.local');
    const { hostname } = url;
    const isForwarded = url.pathname.startsWith('/api/nina/');
    const pathname = url.pathname.replace(/^\/api\/nina\//, '/v2/api/');
    const rig = rigs.get(hostname);
    const cancel = () => fail('canceled', 'ERR_CANCELED');
    if (config.signal?.aborted) return cancel();
    config.signal?.addEventListener('abort', cancel);
    if (config.timeout) setTimeout(() => fail('timeout', 'ECONNABORTED'), config.timeout);
    if (rig?.state === 'silent') return;
    if (rig?.state !== 'up') return fail('refused', 'ERR_NETWORK');
    const method = config.method.toUpperCase();
    rig.requests.push(`${method} ${pathname}`);
    if (isForwarded) rig.forwarded++;
    else if (pathname.startsWith('/v2/')) rig.direct++;
    let status = 200;
    let data;
    if (isForwarded && rig.noNinaApi) {
      ({ status, data } = rig.noNinaApi);
    } else if (method === 'POST' && pathname.startsWith('/api/v3/')) {
      const command = { path: pathname, body: JSON.parse(config.data) };
      rig.v3.commands.push(command);
      const result = rig.v3.onCommand(command);
      if (!result) return fail('no answer', 'ERR_NETWORK');
      ({ status, data } = result);
    } else {
      data = answerOf(rig, pathname, url.searchParams);
      if (data === null) status = rig.v3.fails[pathname.replace('/api/v3/', '')] ?? 404;
    }
    const response = { status, data, headers: {}, config };
    const answer = () =>
      status >= 400 ? fail(`HTTP ${status}`, 'ERR_BAD_REQUEST', response) : resolve(response);
    if (rig.held.has(pathname)) rig.held.get(pathname).push(answer);
    else answer();
  });
globalThis.fetch = async () => {
  throw new TypeError('no fetch in this test');
};

function track(connection, url) {
  const { hostname, pathname } = new URL(url);
  Object.assign(connection, {
    topic: TOPICS[pathname] ?? pathname,
    host: hostname,
    path: pathname,
  });
  connections.push(connection);
  log.push(`open ${connection.topic} ${hostname}`);
}

globalThis.WebSocket = class extends FakeWebSocket {
  constructor(url) {
    super(url);
    this.connection = {
      isPending: () => this.readyState === FakeWebSocket.CONNECTING,
      isOpen: () => this.readyState === FakeWebSocket.OPEN,
      accept: () => this.emitOpen(),
      drop: () => this.emitClose(),
      send: (message) => this.emitMessage(JSON.stringify(message)),
      sent: this.sent,
      unread: [],
    };
    track(this.connection, url);
  }

  send(data) {
    super.send(data);
    if (this.connection.path === '/ws/mount') this.connection.unread.push(JSON.parse(data));
  }

  close() {
    if (this.readyState !== FakeWebSocket.CLOSED) {
      log.push(`close ${this.connection.topic} ${this.connection.host}`);
    }
    super.close();
  }

  // A browser delivers nothing once close() was called
  emitMessage(data) {
    if (this.readyState === FakeWebSocket.OPEN) super.emitMessage(data);
  }
};

const buildHub = HubConnectionBuilder.prototype.build;
HubConnectionBuilder.prototype.build = function () {
  const hub = buildHub.call(this);
  const { start, stop } = hub;
  const isReconnecting = () => hub.state === HubConnectionState.Reconnecting;
  let retryTimer = null;

  // As withAutomaticReconnect() does it: the hub stays, onclose comes only after the last attempt
  const retry = (attempt) => {
    if (attempt === hub.reconnectDelays.length) return hub.emitClose();
    retryTimer = setTimeout(() => {
      if (rigs.get(connection.host).state === 'up') hub.emitReconnected();
      else retry(attempt + 1);
    }, hub.reconnectDelays[attempt]);
  };
  const connection = {
    isPending: () => hub.state === HubConnectionState.Connecting,
    isOpen: () => hub.state === HubConnectionState.Connected,
    isReconnecting,
    invocations: hub.invocations,
    accept: () => hub.resolveStart(),
    drop() {
      if (connection.isPending()) return hub.rejectStart();
      hub.emitReconnecting();
      retry(0);
    },
    // The library drops its handlers in stop(), so nothing arrives after it
    send: (method, ...args) => connection.isOpen() && hub.emitEvent(method, ...args),
  };
  hub.start = () => {
    track(connection, hub.baseUrl);
    return start.call(hub);
  };
  hub.stop = async () => {
    const wasStarted = connection.isOpen() || isReconnecting();
    if (wasStarted || connection.isPending()) {
      log.push(`close ${connection.topic} ${connection.host}`);
    }
    clearTimeout(retryTimer);
    await stop.call(hub);
    const fail = () => hub.rejectStart(new Error('stopped before the handshake'));
    const { stopDelay = 0 } = rigs.get(connection.host) ?? {};
    if (stopDelay) setTimeout(fail, stopDelay);
    else fail();
    if (wasStarted) hub.emitClose();
  };
  return hub;
};

function serveConnections() {
  for (const connection of connections) {
    const rig = rigs.get(connection.host);
    const isRefused = rig.state === 'refusing' || rig.refuses.includes(connection.topic);
    if (rig.state === 'silent') {
      const { isOpen, isReconnecting, drop } = connection;
      if (isReconnecting && isOpen() && !connection.silenceTimer) {
        connection.silenceTimer = setTimeout(() => {
          connection.silenceTimer = null;
          if (rig.state === 'silent' && isOpen()) drop();
        }, HUB_TIMEOUT_MS);
      }
    } else if (isRefused) {
      if (connection.isPending() || connection.isOpen()) connection.drop();
    } else if (rig.ignores.includes(connection.topic)) {
      continue;
    } else if (connection.isPending()) {
      connection.accept();
      rig.onAccepted(connection.topic);
      if (connection.path === '/ws/mount' && rig.steering.isAnswering) {
        rig.steering.say(connection, rig.steering.stateFor(connection));
      }
    } else if (connection.path === '/ws/mount') {
      connection.unread.splice(0).forEach((message) => rig.steering.receive(connection, message));
    } else if (connection.topic === 'v3') {
      connection.send({
        ...fixture('events/heartbeat.json'),
        session: rig.v3.session,
        seq: rig.v3.seq,
      });
    } else if (connection.topic === 'nativeGuider') {
      connection.send({ type: 'heartbeat' });
    }
  }
}

async function settle() {
  for (let i = 0; i < 8; i++) {
    await new Promise((resolve) => setImmediate(resolve));
    serveConnections();
  }
}

// --- App --------------------------------------------------------------------

// One Pinia for the file: core.js keeps the first one it sees.
const pinia = freshPinia();
const App = await loadComponent('@/App.vue');
const ProgressPanel = await loadComponent('@/components/status/infoProgress.vue');
const { default: i18n } = await import('@/i18n');
const { setupErrorHandler } = await import('@/utils/errorHandler');
const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { useDialogStore } = await import('@/store/dialogStore');
const { useMessageboxStore } = await import('@/store/messageboxStore');
const { useMountStore } = await import('@/store/mountStore');
const { useTppaStore } = await import('@/store/tppaStore');
const { useProgressStore } = await import('@/store/progressStore');
const { useToastStore } = await import('@/store/toastStore');
const { useSequenceStore } = await import('@/store/sequenceStore');
const { useSequenceV2Store } = await import('@/store/sequenceV2Store');
const { useAutofocusStore } = await import('@/store/autofocusStore');
const { useFlatassistantStore } = await import('@/store/flatassistantStore');
const { useImagetStore } = await import('@/store/imageStore');
const { useNativeGuiderStore } = await import('@/store/nativeGuiderStore');
setupErrorHandler();

export const stores = {
  api: apiStore(),
  settings: useSettingsStore(),
  dialogs: useDialogStore(),
  messageboxes: useMessageboxStore(),
  mount: useMountStore(),
  tppa: useTppaStore(),
  progress: useProgressStore(),
  toasts: useToastStore(),
  sequence: useSequenceStore(),
  tree: useSequenceV2Store(),
  autofocus: useAutofocusStore(),
  flats: useFlatassistantStore(),
  images: useImagetStore(),
};

// Store fields that say something about the connections; every write to them is recorded
const RECORDED = {
  reachable: () => stores.api.isBackendReachable,
  eventsConnected: () => stores.api.isWebSocketConnected,
  mountConnected: () => stores.mount.wsIsConnected,
  tppaConnected: () => stores.tppa.isConnected,
  dialogsConnected: () => stores.dialogs.isConnectedToSignalR,
  messageboxesConnected: () => stores.messageboxes.isConnectedToSignalR,
  dialogPolling: () => stores.dialogs.isPolling,
};

// The least a renderer needs: Vue walks the siblings when it removes something
const createNode = () => ({ parent: null, children: [] });
function removeNode(node) {
  node.parent?.children.splice(node.parent.children.indexOf(node), 1);
  node.parent = null;
}
const { createApp } = createRenderer({
  createElement: createNode,
  createText: createNode,
  createComment: createNode,
  parentNode: (node) => node.parent,
  nextSibling: (node) => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  insert(node, parent, anchor) {
    removeNode(node);
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : Infinity, 0, node);
    node.parent = parent;
  },
  remove: removeNode,
  patchProp() {},
  setText() {},
  setElementText() {},
});

// Every test has a day of its own: the app remembers beyond a test when something happened.
const DAY_MS = 86400000;
let startTime = 1800000000000;

/**
 * Opens the app, connected to `rig`. It is closed again after the test. Only the first app of a file
 * is a freshly loaded one: the connections are singletons and keep what earlier tests left behind.
 * @returns the user's and the system's side of the running app
 */
export async function openApp(t, rig, { mode = 'legacy' } = {}) {
  for (const method of ['log', 'info', 'warn', 'error']) t.mock.method(console, method, () => {});
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: (startTime += DAY_MS) });
  log = [];
  Object.assign(stores.settings.connection, { ip: rig.host, port: 5000 });
  stores.settings.rigConnectionMode = mode;
  stores.settings.setupCompleted = true;
  stores.settings.setupWizard.completed = true;
  stores.settings.tutorial.completed = true;
  document.hidden = false;

  const page = shallowRef(null);
  let vueApp = null;
  let shownPage = null;
  const stopRecording = Object.entries(RECORDED).map(([name, read]) =>
    watch(read, (value) => log.push(`${name}=${value}`), { flush: 'sync' })
  );
  const setHidden = async (hidden) => {
    document.hidden = hidden;
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
  };

  const app = {
    async open() {
      let main = null;
      // As the templates of App.vue and StatusBar.vue do it
      const showsSplash = () => main?.component?.setupState.shouldShowConnectionSplash;
      vueApp = createApp({
        render: () => [
          (main = h(App)),
          stores.api.isPINS ? h(ProgressPanel) : null,
          h({
            render: () => (page.value && !showsSplash() ? (shownPage = h(page.value)) : null),
          }),
        ],
      });
      const routes = [{ path: '/:page(.*)', component: { render: () => null } }];
      const router = createRouter({ history: createMemoryHistory('/'), routes });
      vueApp.use(pinia).use(createHead()).use(i18n).use(router);
      vueApp.mount(createNode());
      await settle();
    },
    async close() {
      page.value = null;
      await nextTick();
      vueApp?.unmount();
      vueApp = null;
      await settle();
    },
    async wait(ms, step = 250) {
      for (let passed = 0; passed < ms; passed += step) {
        t.mock.timers.tick(step);
        await settle();
      }
    },
    async show(component) {
      page.value = component;
      await settle();
    },
    /** What the shown page's <script setup> declares, e.g. its button handlers. */
    pageState: () => shownPage.component.setupState,
    background: () => setHidden(true),
    foreground: () => setHidden(false),
    settle,
    /** What was recorded since the last call. */
    takeLog: () => log.splice(0),
    /** What is open or being opened, as "topic host", reconnecting hubs included. */
    openConnections: () =>
      connections
        .filter((c) => c.isPending() || c.isOpen() || c.isReconnecting?.())
        .map(({ topic, host }) => `${topic} ${host}`)
        .sort(),
    connection: (topic) => connections.findLast((c) => c.topic === topic),
  };
  t.after(async () => {
    await app.close();
    useNativeGuiderStore().stopFeed();
    // The stores and services outlive the app
    Object.values(stores).forEach((store) => store.$reset());
    stores.api.clearAllStates();
    stopRecording.forEach((stop) => stop());
    rigs = new Map();
    connections = [];
    log = [];
  });
  await app.open();
  return app;
}
