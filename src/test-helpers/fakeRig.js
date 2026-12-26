// A rig that speaks v3, for the tests of src/services/rig/: answers /info and /state from the
// contract's fixtures and sends events over the fake WebSocket. Test-only code.
import fs from 'node:fs';
import { FakeWebSocket, liveSockets, resetSockets } from './browserEnv.js';

const FIXTURES = new URL('../../docs/rebuild/fixtures/', import.meta.url);
export const fixture = (name) => JSON.parse(fs.readFileSync(new URL(name, FIXTURES), 'utf8'));

/**
 * The state of a rig without the plugins of others: their topics are missing, as with an older
 * plugin. A test that needs one of them adds it.
 */
export function stateOf(platform) {
  const state = fixture(`state.${platform}.json`);
  for (const topic of ['plugins', 'tppa', 'livestack']) delete state.topics[topic];
  return state;
}

const settleOnce = () => new Promise((resolve) => setImmediate(resolve));
export async function settle() {
  for (let i = 0; i < 5; i++) await settleOnce();
}

const httpError = (status) =>
  Object.assign(new Error(status ? `HTTP ${status}` : 'Network Error'), {
    response: status ? { status, data: fixture('errors/request.unknownAddress.json') } : undefined,
  });

export function createFakeRig(t, rawHttp) {
  resetSockets();
  const state = stateOf('nina');
  const heartbeat = fixture('events/heartbeat.json');
  const rig = {
    session: state.session,
    seq: state.seq,
    topics: state.topics,
    info: fixture('info.nina.json'),
    // HTTP status to fail with, 0 for no answer, null to answer
    infoFails: null,
    stateFails: null,
    // Makes /state slow until release(): 'answer' = written at once but late to arrive,
    // 'request' = the rig gets to it late and answers with the state it has then
    hold: null,
    requests: [],
    // Longest time the client is willing to wait, per request
    timeouts: [],
    held: [],

    count: (path) => rig.requests.filter((url) => url.endsWith(path)).length,
    get sockets() {
      return liveSockets().filter((socket) => socket.url.endsWith('/ws/events'));
    },
    get socket() {
      return rig.sockets.at(-1);
    },
    state: () =>
      structuredClone({ ...state, session: rig.session, seq: rig.seq, topics: rig.topics }),
    async release(count = rig.held.length) {
      rig.held.splice(0, count).forEach((answer) => answer());
      await settle();
    },

    send: (message) => rig.socket.emitMessage(JSON.stringify(message)),
    heartbeat: (seq = rig.seq) => rig.send({ ...heartbeat, session: rig.session, seq }),
    /** A change of the camera on the rig; `lost` keeps the event from the client. */
    changeCamera(data, { lost = false } = {}) {
      rig.topics = { ...rig.topics, camera: data };
      rig.seq += 1;
      const event = fixture('events/camera.changed.nina.json');
      if (!lost) rig.send({ ...event, session: rig.session, seq: rig.seq, data });
    },
    /** The plugin's side of a new socket: accept and send the first heartbeat. */
    async accept() {
      if (rig.socket?.readyState !== FakeWebSocket.CONNECTING) {
        throw new Error('no socket is waiting for an answer');
      }
      rig.socket.emitOpen();
      rig.heartbeat();
      await settle();
    },
  };

  t.mock.method(rawHttp, 'get', async (url, config) => {
    rig.requests.push(url);
    rig.timeouts.push(config?.timeout);
    const isInfo = url.endsWith('/info');
    const held = () => new Promise((resolve) => rig.held.push(resolve));
    if (!isInfo && rig.hold === 'request') await held();
    const fails = isInfo ? rig.infoFails : rig.stateFails;
    const data = isInfo ? rig.info : rig.state();
    if (!isInfo && rig.hold === 'answer') await held();
    if (fails !== null) throw httpError(fails);
    return { status: 200, data };
  });
  // The lists the app reads besides the state
  const { request } = rawHttp;
  t.mock.method(rawHttp, 'request', async (config) => {
    if (config.url.endsWith('/images')) return { status: 200, data: { images: [] } };
    return request.call(rawHttp, config);
  });
  return rig;
}
