import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { installBrowserGlobals, freshPinia } from '../../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { getUrls } = await import('@/services/api/core');
const { useSettingsStore } = await import('@/store/settingsStore');
const { apiStore } = await import('@/store/store');
const { CONNECTION_MODES, connectionMode, setAppVersion, settingFor } =
  await import('../connectionMode.js');
const { rigConnectionMode } = await import('../liveState.js');
const { rigInfo } = await import('../rigInfo.js');

afterEach(() => {
  setAppVersion('');
  rigInfo.capabilities = null;
});

test('v3 is the default from version 7 on, pre-releases included', () => {
  const expected = {
    '': 'legacy',
    '6.8.0-beta9': 'legacy',
    '6.99.0': 'legacy',
    '7.0.0-beta1': 'v3',
    '7.0.0': 'v3',
    '10.1.0': 'v3',
  };
  for (const [version, mode] of Object.entries(expected)) {
    setAppVersion(version);
    for (const unset of [undefined, null, 'nonsense']) {
      assert.equal(connectionMode(unset), mode, `${version} ${unset}`);
    }
  }
});

test('the developer switch wins over the version', () => {
  for (const version of ['6.8.0', '7.0.0']) {
    setAppVersion(version);
    for (const mode of CONNECTION_MODES) assert.equal(connectionMode(mode), mode);
  }
});

test('a chosen mode is stored, the normal case is not: it goes on following the version', () => {
  setAppVersion('7.0.0');
  assert.deepEqual(CONNECTION_MODES.map(settingFor), ['legacy', 'compare', null]);
  setAppVersion('6.8.0');
  assert.deepEqual(CONNECTION_MODES.map(settingFor), [null, 'compare', 'v3']);
});

test('state and addresses follow the version while the switch is not set', () => {
  freshPinia();
  const settings = useSettingsStore();
  Object.assign(settings.connection, { ip: '10.0.0.5', port: 5000 });
  apiStore().apiPort = 1888;
  rigInfo.capabilities = { ninaApi: true };

  setAppVersion('6.8.0');
  assert.equal(rigConnectionMode(), 'legacy');
  assert.equal(getUrls().BASE_URL, 'http://10.0.0.5:1888/v2/api');

  setAppVersion('7.0.0');
  assert.equal(rigConnectionMode(), 'v3');
  assert.equal(getUrls().BASE_URL, 'http://10.0.0.5:5000/api/nina');
});
