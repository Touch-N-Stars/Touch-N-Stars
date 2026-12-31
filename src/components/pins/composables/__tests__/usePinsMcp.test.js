import test from 'node:test';
import assert from 'node:assert/strict';
import { mcpAddress, mcpCommand, usePinsMcp } from '../usePinsMcp.js';

const READ_ONLY = { Enabled: true, Control: false, HasToken: false, Port: 4782, Path: '/mcp' };

function fakeApi(overrides = {}) {
  const calls = [];
  return {
    calls,
    getMcpSettings: async () => READ_ONLY,
    setMcpSettings: async (changes) => {
      calls.push(changes);
      return { ...READ_ONLY, HasToken: true, ...changes };
    },
    createMcpToken: async () => ({ Token: 'pins-new', Settings: { ...READ_ONLY, HasToken: true } }),
    removeMcpToken: async () => READ_ONLY,
    ...overrides,
  };
}

test('the address and the example command fit the rig', () => {
  assert.equal(mcpAddress('pins.local', READ_ONLY), 'http://pins.local:4782/mcp');
  assert.equal(mcpAddress('fe80::1', null), 'http://[fe80::1]:4782/mcp');
  assert.equal(
    mcpCommand('http://rig:4782/mcp', 'pins-1'),
    'claude mcp add --transport http pins http://rig:4782/mcp --header "Authorization: Bearer pins-1"'
  );
  assert.ok(!mcpCommand('http://rig:4782/mcp', '').includes('--header'));
});

test('an older plugin has no settings, so the card stays hidden', async () => {
  const mcp = usePinsMcp(fakeApi({ getMcpSettings: async () => null }));
  await mcp.load();
  assert.equal(mcp.settings.value, null);
  assert.equal(mcp.canControl.value, false);
});

test('control needs an access code first', async () => {
  const api = fakeApi();
  const mcp = usePinsMcp(api);
  await mcp.load();
  assert.equal(mcp.canControl.value, false);

  await mcp.createToken();
  assert.equal(mcp.token.value, 'pins-new');
  assert.equal(mcp.canControl.value, true);

  await mcp.setControl(true);
  assert.deepEqual(api.calls, [{ Control: true }]);
  assert.equal(mcp.settings.value.Control, true);
});

test('removing the code also forgets the one on screen', async () => {
  const mcp = usePinsMcp(fakeApi());
  await mcp.createToken();
  await mcp.removeToken();
  assert.equal(mcp.token.value, '');
  assert.equal(mcp.canControl.value, false);
});

test('variables on PINS win and lock control', async () => {
  const settings = { ...READ_ONLY, TokenFromEnvironment: true, ControlFromEnvironment: true };
  const mcp = usePinsMcp(fakeApi({ getMcpSettings: async () => settings }));
  await mcp.load();
  assert.equal(mcp.hasToken.value, true);
  assert.equal(mcp.canControl.value, false);
  assert.equal(mcp.fromEnvironment.value, true);
});

test('a refusal shows the reason of PINS and reads the settings again', async () => {
  const mcp = usePinsMcp(
    fakeApi({
      setMcpSettings: async () => {
        throw new Error('Control needs a token');
      },
    })
  );
  await mcp.setControl(true);
  assert.equal(mcp.error.value, 'Control needs a token');
  assert.deepEqual(mcp.settings.value, READ_ONLY);
  assert.equal(mcp.busy.value, false);
});

test('a PINS that stops answering leaves the settings on screen, with the error', async () => {
  let answers = true;
  const fail = async () => {
    answers = false;
    throw new Error('Connection failed: timeout of 10000ms exceeded');
  };
  for (const change of ['setEnabled', 'setControl', 'createToken', 'removeToken']) {
    answers = true;
    const mcp = usePinsMcp(
      fakeApi({
        getMcpSettings: async () => (answers ? READ_ONLY : null),
        setMcpSettings: fail,
        createMcpToken: fail,
        removeMcpToken: fail,
      })
    );
    await mcp.load();
    await mcp[change](true);
    assert.deepEqual(mcp.settings.value, READ_ONLY, change);
    assert.match(mcp.error.value, /timeout/, change);
  }
});

const timeout = async () => {
  throw new Error('Connection failed: timeout of 10000ms exceeded');
};

for (const change of ['createToken', 'removeToken']) {
  test(`${change}: the old code is gone at once and stays away when the answer gets lost`, async () => {
    let settings = { ...READ_ONLY, HasToken: true, TokenCreated: 'a' };
    const api = fakeApi({ getMcpSettings: async () => settings });
    const mcp = usePinsMcp(api);
    await mcp.createToken();
    assert.equal(mcp.token.value, 'pins-new');
    mcp.settings.value = settings;

    const lost = async () => {
      assert.equal(mcp.token.value, '', 'hidden while PINS works on it');
      settings = { ...settings, HasToken: change === 'createToken', TokenCreated: 'b' };
      return timeout();
    };
    api.createMcpToken = lost;
    api.removeMcpToken = lost;
    await mcp[change]();

    assert.equal(mcp.token.value, '');
    assert.equal(mcp.codeUnclear.value, true);
    assert.match(mcp.error.value, /timeout/);
  });
}

test('a change of the code that PINS refused is not unclear', async () => {
  const mcp = usePinsMcp(fakeApi({ createMcpToken: timeout }));
  await mcp.load();
  await mcp.createToken();
  assert.equal(mcp.codeUnclear.value, false);
});

test('a PINS that does not answer at all leaves it unclear, until a new code arrives', async () => {
  const api = fakeApi({ getMcpSettings: async () => null, createMcpToken: timeout });
  const mcp = usePinsMcp(api);
  await mcp.createToken();
  assert.equal(mcp.codeUnclear.value, true);

  api.createMcpToken = fakeApi().createMcpToken;
  await mcp.createToken();
  assert.equal(mcp.codeUnclear.value, false);
  assert.equal(mcp.token.value, 'pins-new');
});

test('a code that arrives while the phone is turned shows up in the new card, of this rig only', async () => {
  let answer;
  const api = fakeApi({ createMcpToken: () => new Promise((done) => (answer = done)) });
  const before = usePinsMcp(api, { rig: 'turned' });
  before.attach();
  const creating = before.createToken();
  before.detach();

  const after = usePinsMcp(api, { rig: 'turned' });
  after.attach();
  assert.equal(after.busy.value, true, 'no second code meanwhile');
  answer({ Token: 'pins-late', Settings: { ...READ_ONLY, HasToken: true } });
  await creating;

  assert.equal(after.token.value, 'pins-late');
  assert.equal(usePinsMcp(api, { rig: 'another' }).token.value, '');
  after.detach();
});

const withCode = (TokenCreated) => ({ ...READ_ONLY, HasToken: true, TokenCreated });

for (const [name, now] of [
  ['renewed', withCode('b')],
  ['removed', READ_ONLY],
  ['replaced by a variable on PINS', { ...withCode(null), TokenFromEnvironment: true }],
]) {
  test(`a code ${name} on another device is gone when the page opens again`, async () => {
    let settings = withCode('a');
    const api = fakeApi({
      getMcpSettings: async () => settings,
      createMcpToken: async () => ({ Token: 'pins-a', Settings: settings }),
    });
    const rig = `second device: ${name}`;
    const before = usePinsMcp(api, { rig });
    before.attach();
    await before.createToken();
    before.detach();

    const turned = usePinsMcp(api, { rig });
    turned.attach();
    await turned.load();
    assert.equal(turned.token.value, 'pins-a', 'the same code survives turning the phone');
    turned.detach();

    settings = now;
    const after = usePinsMcp(api, { rig });
    after.attach();
    await after.load();
    assert.equal(after.token.value, '');
    assert.deepEqual(after.settings.value, now);
    after.detach();
  });
}

test('a code renewed on another device also goes when this one changes a setting', async () => {
  const api = fakeApi({
    createMcpToken: async () => ({ Token: 'pins-a', Settings: withCode('a') }),
    setMcpSettings: async () => withCode('b'),
  });
  const mcp = usePinsMcp(api);
  await mcp.createToken();
  await mcp.setControl(true);
  assert.equal(mcp.token.value, '');
});

test('while PINS does not answer, the code stays', async () => {
  const mcp = usePinsMcp(fakeApi({ getMcpSettings: async () => null }));
  await mcp.createToken();
  await mcp.load();
  assert.equal(mcp.token.value, 'pins-new');
});

test('answers that overtake each other: only the newest question counts', async () => {
  const answers = [];
  const api = fakeApi({
    getMcpSettings: () => new Promise((done) => answers.push(done)),
    createMcpToken: async () => ({ Token: 'pins-b', Settings: withCode('b') }),
  });
  const mcp = usePinsMcp(api);
  const beforeTheChange = mcp.load();
  await mcp.createToken();
  answers[0](withCode('a'));
  await beforeTheChange;
  assert.equal(mcp.token.value, 'pins-b');
  assert.equal(mcp.settings.value.TokenCreated, 'b');

  const first = mcp.load();
  const second = mcp.load();
  answers[2](withCode('c'));
  await second;
  answers[1](withCode('b'));
  await first;
  assert.equal(mcp.settings.value.TokenCreated, 'c');
  assert.equal(mcp.token.value, '');
});

test('a code is forgotten some time after the card is gone', async () => {
  const mcp = usePinsMcp(fakeApi(), { rig: 'left', keepCodeMs: 5 });
  mcp.attach();
  await mcp.createToken();
  await new Promise((done) => setTimeout(done, 30));
  assert.equal(mcp.token.value, 'pins-new', 'not while it is on screen');

  mcp.detach();
  await new Promise((done) => setTimeout(done, 30));
  assert.equal(usePinsMcp(fakeApi(), { rig: 'left' }).token.value, '');
});
