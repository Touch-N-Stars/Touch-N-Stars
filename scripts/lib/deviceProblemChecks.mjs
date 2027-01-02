// What the app says about a device that does not connect, drops out or is only not known yet, on
// the equipment page and in the simple mode, in English and German and at every screen size. The
// rig of rigFixtures.mjs lets it happen; nothing here is proof of real hardware behavior.
import fs from 'node:fs';
import path from 'node:path';
import { findPageProblems } from './browserChecks.mjs';
import {
  ACTION_VIEWPORTS,
  READ_REACH,
  STORE,
  WAIT,
  checkSizes,
  openRigPage,
} from './mainActionChecks.mjs';
import { EIGHT_DEVICES } from './rigFixtures.mjs';

const START_SIZE = ACTION_VIEWPORTS['390x844'];
const byTestId = (id) => `document.querySelector('[data-testid="${id}"]')`;
const card = (name) => byTestId(`device-problem-${name}`);
const DIALOG = `[...document.querySelectorAll('[role="dialog"]')].at(-1)`;
// The store asks for events and the profile every 15 and 30 s; the next poll does it at once.
const ASK_FOR_EVENTS = `${STORE('store')}.lastEventHistoryFetch = 0`;
const ASK_FOR_PROFILE = `${STORE('store')}.lastProfileFetch = 0`;

// Every toast the app shows from now on, also one that is gone again before a check looks.
const WATCH_TOASTS = `(() => {
  window.shownToasts = [];
  ${STORE('toastStore')}.$onAction(({ name, args }) => {
    if (name === 'showToast') window.shownToasts.push(args[0].title + ': ' + args[0].message);
  });
})()`;
const CLOSE_TOAST = `${STORE('toastStore')}.closeToast()`;

// Notes what the start page shows while the profile loads and after it, every 50 ms.
const WATCH_LOADING = ({ loading, premature }) => `(() => {
  window.loadingSamples = [];
  const visible = (element) => element.getClientRects().length > 0;
  setInterval(() => {
    const text = document.body.innerText;
    const action = document.querySelector('[data-testid="main-action"]');
    const rect = action?.getBoundingClientRect();
    window.loadingSamples.push({
      status: ${STORE('store')}.profileStatus,
      notes: text.split(${JSON.stringify(loading)}).length - 1,
      spinners: [...document.querySelectorAll('.animate-spin')].filter(visible).length,
      premature: ${JSON.stringify(premature)}.filter((label) => text.includes(label)),
      action: action && [action.innerText.trim(), action.disabled].join(),
      place: rect && [rect.x, rect.y, rect.width, rect.height].map(Math.round).join(),
    });
  }, 50);
})()`;

function translator(language) {
  const messages = JSON.parse(fs.readFileSync(`src/locales/${language}.json`, 'utf8'));
  return (key, values = {}) => {
    const text = key.split('.').reduce((node, part) => node[part], messages);
    return text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
  };
}

class DeviceProblemChecks {
  constructor(options, language) {
    this.options = options;
    this.rig = options.rig;
    this.language = language;
    this.t = translator(language);
    this.screenshotDir = path.join(options.screenshotDir, language);
    this.failures = [];
  }

  expect(passed, label) {
    console.log(`${passed ? 'ok  ' : 'FAIL'} ${this.language} device problems: ${label}`);
    if (!passed) this.failures.push(`${this.language} device problems: ${label}`);
  }

  async open(route, target) {
    const { language } = this;
    const simpleMode = route === '/start';
    const page = await openRigPage(this.options, { route, simpleMode, language, ...target });
    await page.evaluate(WATCH_TOASTS);
    return page;
  }

  // The help at the device is the only message: no toast on top of it, not even for a moment.
  async expectNoToast(page, label) {
    const toasts = await page.evaluate('window.shownToasts');
    this.expect(toasts.length === 0, [label, ...toasts].join('; '));
  }

  device(name) {
    return this.t(`components.connectEquipment.${name}.name`);
  }

  // The list of the equipment page; on a phone an open device covers it.
  async showList(page) {
    await page.evaluate(`${byTestId('equipment-back')}?.click()`);
    await page.waitFor(`!!${byTestId('equipment-mount')}`, 'the list of the devices');
  }

  // Opens a device of the list and taps its button: 'device-connect' or 'device-disconnect'.
  async tapDevice(page, name, button) {
    await this.showList(page);
    await page.evaluate(`${byTestId(`equipment-${name}`)}.click()`);
    const element = `${byTestId(`device-setup-${name}`)}?.querySelector('[data-testid="${button}"]')`;
    await page.waitFor(`!!${element} && !${element}.disabled`, `${name} to offer "${button}"`);
    await page.evaluate(`${element}.click()`);
  }

  async tapLabel(page, label) {
    await page.evaluate(
      `[...document.querySelectorAll('button')]
        .find((button) => button.innerText.trim() === ${JSON.stringify(label)}).click()`
    );
  }

  problems(page) {
    return page.evaluate(
      `Object.fromEntries(Object.entries(${STORE('deviceProblems')}.problems)
        .map(([apiAction, problem]) => [apiAction, problem.kind]))`
    );
  }

  // The page at every size: nothing overflows, and every button of `within` can be tapped once
  // it is scrolled into view. Turning the phone builds the page anew, which closes its dialogs;
  // `open` is the button that opens them again.
  async sizes(page, name, within, open = null) {
    const reopen = async () => {
      if (!open || (await page.evaluate(`!!(${within})`))) return;
      await page.waitFor(`!!${open}`, `${name} to be there again`);
      await page.evaluate(`${open}.click()`);
      await page.waitFor(`!!(${within})`, `${name} to open again`);
      await page.evaluate(WAIT(700));
    };
    for (const [size, viewport] of Object.entries(ACTION_VIEWPORTS)) {
      await page.setViewport(viewport);
      await page.evaluate(WAIT(300));
      await reopen();
      const state = await page.evaluate(`({
        text: document.body.innerText,
        scrollWidth: document.documentElement.scrollWidth,
        viewportWidth: innerWidth,
      })`);
      const problems = findPageProblems({ ...state, exceptions: page.exceptions });
      page.exceptions.length = 0;
      const buttons = `[...(${within}).querySelectorAll('button')].filter((b) => b.offsetParent)`;
      const count = await page.evaluate(`${buttons}.length`);
      if (count === 0) problems.push('no buttons');
      for (let index = 0; index < count; index++) {
        await page.evaluate(`${buttons}[${index}].scrollIntoView({ block: 'center' })`);
        await page.evaluate(WAIT(50));
        const [{ reach, width, height }] = await page.evaluate(
          READ_REACH(`[${buttons}[${index}]]`)
        );
        const label = await page.evaluate(
          `${buttons}[${index}].innerText.trim() || ${buttons}[${index}].ariaLabel`
        );
        if (reach < 5) problems.push(`"${label}" cannot be reached (${reach} of 5 points)`);
        // The cross of every dialog is the same small one, see Modal.vue.
        const dialogCross = label === this.t('common.close');
        if (!dialogCross && (width < 40 || height < 40))
          problems.push(`"${label}" is ${width} x ${height}`);
      }
      const clipped = await page.evaluate(`(${within}).scrollWidth > (${within}).clientWidth + 1`);
      if (clipped) problems.push('its content is wider than it is');
      await page.evaluate(`(${within}).scrollIntoView({ block: 'center' })`);
      await page.evaluate(WAIT(100));
      await page.screenshot(path.join(this.screenshotDir, size, `${name}.png`));
      this.expect(problems.length === 0, `${name} at ${size}${problems.map((p) => `; ${p}`)}`);
    }
    await page.setViewport(START_SIZE);
    await page.evaluate(WAIT(300));
    await reopen();
  }

  // "Please connect ..." on the page of a device and in its sheet: the way out stands beside it.
  async connectInPlace() {
    const { rig, t } = this;
    const box = byTestId('connect-device-camera');
    const button = `${box}?.querySelector('[data-testid="connect-device-button"]')`;
    const link = `${box}?.querySelector('a[href="/equipment?device=camera"]')`;

    const page = await this.open('/camera', {
      scenario: 'eight-disconnected',
      changes: { refuses: ['camera'] },
    });
    const state = rig.current();
    await page.waitFor(`!!${button}`, 'the camera page to offer to connect');
    this.expect(await page.evaluate(`!!${link}`), 'a page without its device links to equipment');
    await this.sizes(page, 'connect-in-place', box);

    await page.evaluate(`${button}.click()`);
    await page.waitFor(`!!${card('camera')}`, 'the help on the camera page');
    await this.expectNoToast(page, 'a failed connect on a page shows no toast');
    await this.sizes(page, 'connect-in-place-failed', box);
    state.refuses = [];
    await page.evaluate(`${card('camera')}.querySelector('[data-testid="device-retry"]').click()`);
    await page.waitFor(
      `${STORE('store')}.cameraInfo.Connected && !${box}`,
      'the camera page to go on',
      25000
    );
    this.expect(
      JSON.stringify(state.connected) === JSON.stringify(['camera']),
      'only the device of the page is connected'
    );

    await page.evaluate(`(${STORE('deviceSheetStore')}.open('mount'), 1)`);
    const sheet = byTestId('connect-device-mount');
    await page.waitFor(`!!${sheet}`, 'the sheet to offer to connect');
    await this.sizes(page, 'connect-in-sheet', DIALOG);
    await page.close();

    const empty = await this.open('/dome', { scenario: 'eight-disconnected' });
    const dome = byTestId('connect-device-dome');
    await empty.waitFor(`!!${dome}`, 'the dome page');
    this.expect(
      (await empty.evaluate(`${dome}.innerText.trim()`)) === t('components.connectEquipment.open'),
      'a device the profile does not have is only chosen on the equipment page'
    );
    await empty.close();
  }

  async equipmentPage() {
    const { rig, t } = this;
    const page = await this.open('/equipment', {
      scenario: 'eight-disconnected',
      changes: { refuses: ['camera', 'mount'] },
    });
    const state = rig.current();

    // One device, from its own view
    await this.tapDevice(page, 'mount', 'device-connect');
    await page.waitFor(`!!${card('mount')}`, 'the help at the mount');
    this.expect(
      await page.evaluate(
        `${byTestId('device-setup-mount')}.innerText.includes(${JSON.stringify(t('components.deviceProblem.titles.failed'))})`
      ),
      'a failed single connect is explained at the device'
    );
    await this.expectNoToast(page, 'a failed single connect shows no toast');
    this.expect(
      await page.evaluate(
        `['device-retry', 'serial-port-check', 'device-driver-finder']
          .every((id) => !!${card('mount')}.querySelector('[data-testid="' + id + '"]'))`
      ),
      'it offers retry, the USB check and the driver finder'
    );
    await page.evaluate(
      `${card('mount')}.querySelector('[data-testid="device-problem-more"]').click()`
    );
    this.expect(
      await page.evaluate(`${card('mount')}.innerText.includes('Failed to connect device')`),
      'the answer of the backend stands in the details'
    );
    await this.sizes(page, 'equipment-single', card('mount'));

    const usbCheck = `${card('mount')}?.querySelector('[data-testid="serial-port-check"]')`;
    const driverFinder = `${card('mount')}?.querySelector('[data-testid="device-driver-finder"]')`;

    // The USB check for the mount, while the flat panel has a problem of its own
    await page.evaluate(
      `${card('mount')}.querySelector('[data-testid="serial-port-check"]').click()`
    );
    await page.waitFor(`!!${byTestId('serial-port-others')}`, 'the USB check of the mount');
    const usb = await page.evaluate(`({
      status: ${byTestId('serial-port-focus')}.querySelector('[data-status]').dataset.status,
      focus: ${byTestId('serial-port-focus')}.innerText,
      others: ${byTestId('serial-port-others')}.innerText,
      order: ${byTestId('serial-port-focus')}.compareDocumentPosition(${byTestId('serial-port-others')}),
      name: document.getElementById(${DIALOG}.getAttribute('aria-labelledby')).innerText,
    })`);
    this.expect(usb.status === 'searching', 'the USB check tells how the mount is connected');
    this.expect(usb.name.includes(this.device('mount')), 'the USB check names the mount');
    this.expect(
      !usb.focus.includes('flatdevice-1') && usb.others.includes('flatdevice-1') && usb.order === 4,
      'the problem of the flat panel stands apart, after the mount'
    );
    await this.sizes(page, 'equipment-usb-check', DIALOG, usbCheck);
    await page.pressEscape();
    await page.waitFor(`!document.querySelector('[role="dialog"]')`, 'the USB check to close');

    await page.evaluate(
      `${card('mount')}.querySelector('[data-testid="device-driver-finder"]').click()`
    );
    await page.waitFor(`!!document.querySelector('[role="dialog"]')`, 'the mount driver finder');
    await page.evaluate(WAIT(500));
    await this.sizes(page, 'equipment-driver-finder', DIALOG, driverFinder);
    await page.pressEscape();
    await page.waitFor(`!document.querySelector('[role="dialog"]')`, 'the driver finder to close');

    // All of them, two fail
    const problemBox = byTestId('equipment-problems');
    await this.showList(page);
    await this.tapLabel(page, t('components.connectEquipment.connectAll'));
    await page.waitFor(
      `!!${STORE('deviceProblems')}.problems.cameraAction && ${STORE('store')}.isFlatdeviceConnected`,
      'connect all to finish',
      40000
    );
    await page.waitFor(
      `!${STORE('deviceProblems')}.isAttemptRunning('mountAction')`,
      'the last attempt to end'
    );
    this.expect(
      JSON.stringify(await this.problems(page)) ===
        JSON.stringify({ mountAction: 'failed', cameraAction: 'failed' }),
      'connect all names both devices that failed'
    );
    await this.expectNoToast(page, 'connect all shows no toast for them');
    this.expect(state.connected.length === EIGHT_DEVICES.length - 2, 'the others are connected');
    const summary = await page.evaluate(`${problemBox}.innerText`);
    this.expect(
      summary.includes(this.device('camera')) && summary.includes(this.device('mount')),
      'the summary at the top names them'
    );
    this.expect(
      await page.evaluate(
        `document.querySelectorAll('[data-testid="device-problem-camera"]').length === 1 &&
          !!${byTestId('device-problem-line-mount')} &&
          !${card('camera')}.querySelector('[data-testid="serial-port-check"]')`
      ),
      'one note is open, the other a line, and no USB port check for a camera'
    );
    await this.sizes(page, 'equipment-connect-all', `(${problemBox} ?? ${card('camera')})`);

    // The retry works now and leaves the connected devices alone
    state.refuses = ['camera'];
    state.connectRequests.length = 0;
    await page.waitFor(`!!${byTestId('device-problem-line-mount')}`, 'the line of the mount');
    await page.evaluate(`${byTestId('device-problem-line-mount')}.click()`);
    await page.waitFor(`!!${card('mount')}`, 'the note of the mount to open');
    await page.evaluate(`${card('mount')}.querySelector('[data-testid="device-retry"]').click()`);
    await page.waitFor(`!${card('mount')}`, 'the note to go after the retry');
    this.expect(
      state.connectRequests.join() === 'mount',
      `a retry connects this device only (${state.connectRequests.join()})`
    );
    this.expect(
      (await this.problems(page)).cameraAction === 'failed',
      'the note of the other device stays'
    );
    await this.expectNoToast(page, 'nothing of the failed connect is left after the retry');

    // Something else goes wrong while the camera has a problem
    state.refusesDisconnect = ['focuser'];
    await page.evaluate(ASK_FOR_EVENTS);
    await page.waitFor(`${STORE('store')}.focuserInfo.Connected`, 'the focuser to connect');
    await this.tapDevice(page, 'focuser', 'device-disconnect');
    await page.waitFor(
      `document.body.innerText.includes('Failed to disconnect device')`,
      'the toast of the refused disconnect'
    );
    this.expect(
      await page.evaluate(
        `!!${STORE('deviceProblems')}.problems.cameraAction && window.shownToasts.length === 1`
      ),
      'an unrelated error keeps its toast next to the help'
    );
    state.refusesDisconnect = [];
    await page.evaluate(CLOSE_TOAST);

    // Another profile
    state.profileId = 'another-profile';
    await page.evaluate(ASK_FOR_PROFILE);
    await page.waitFor(
      `!${STORE('deviceProblems')}.problems.cameraAction`,
      'the note to go with the profile'
    );
    this.expect(true, 'another profile clears the errors of the previous one');

    // A device that was connected drops out; another one is disconnected on purpose
    await page.evaluate(ASK_FOR_EVENTS);
    await page.waitFor(`${STORE('store')}.mountInfo.Connected`, 'the mount to show as connected');
    await this.tapDevice(page, 'focuser', 'device-disconnect');
    await page.waitFor(`!${STORE('store')}.focuserInfo.Connected`, 'the focuser to disconnect');
    await page.evaluate(ASK_FOR_EVENTS);
    await page.evaluate(WAIT(3000));
    this.expect(
      !(await page.evaluate(`!!${card('focuser')}`)) && !state.connected.includes('focuser'),
      'a device disconnected on purpose shows no error'
    );
    await this.showList(page);
    rig.setConnected('mount', false);
    await page.evaluate(ASK_FOR_EVENTS);
    await page.waitFor(`!!${card('mount')}`, 'the note about the drop-out');
    this.expect(
      await page.evaluate(
        `${card('mount')}.dataset.problem === 'lost' &&
          !${card('mount')}.querySelector('[data-testid="device-driver-finder"]')`
      ),
      'a drop-out is told as such and offers no driver change at once'
    );
    await page.evaluate(
      `${card('mount')}.querySelector('[data-testid="device-problem-more"]').click()`
    );
    this.expect(
      await page.evaluate(
        `!!${card('mount')}.querySelector('[data-testid="device-driver-finder"]')`
      ),
      'the driver finder stands under "more help"'
    );
    await this.sizes(page, 'equipment-lost', card('mount'));
    await page.close();
  }

  async startPage() {
    const { rig, t } = this;
    const connectAll = t('components.simpleMode.rig.connectAll');
    const page = await this.open('/start', {
      scenario: 'eight-disconnected',
      changes: { refuses: ['camera', 'mount', 'focuser'] },
    });
    const state = rig.current();
    await this.tapLabel(page, connectAll);
    await page.waitFor(
      `Object.keys(${STORE('deviceProblems')}.problems).length === 3 &&
        ${STORE('store')}.isFlatdeviceConnected`,
      'connect everything to finish',
      40000
    );
    await page.waitFor(
      `document.body.innerText.includes(${JSON.stringify(connectAll)})`,
      'the main action to come back'
    );
    this.expect(
      await page.evaluate(
        `!!${card('camera')} && !!${byTestId('device-problem-line-mount')} &&
          !!${byTestId('device-problem-line-focuser')}`
      ),
      'simple mode opens one note and lists the other two'
    );
    await this.expectNoToast(page, 'connect everything shows no toast for the three');
    this.failures.push(
      ...(await checkSizes(page, {
        name: 'start-problems',
        title: `${this.language} /start with three problems`,
        action: connectAll,
        screenshotDir: this.screenshotDir,
      }))
    );
    await page.setViewport(START_SIZE);
    await page.evaluate(WAIT(500));
    await page.evaluate(`${byTestId('device-problem-line-mount')}.click()`);
    await page.waitFor(`!!${card('mount')}`, 'the note of the mount to open');
    this.expect(
      await page.evaluate(`!${card('camera')} && !!${byTestId('device-problem-line-camera')}`),
      'opening one note folds the other'
    );
    await this.sizes(page, 'start-mount', card('mount'), byTestId('device-problem-line-mount'));
    await page.evaluate(
      `${card('mount')}.querySelector('[data-testid="serial-port-check"]').click()`
    );
    await page.waitFor(`!!${byTestId('serial-port-focus')}`, 'the USB check in the simple mode');
    await page.evaluate(WAIT(300));
    await page.screenshot(path.join(this.screenshotDir, '390x844', 'start-usb-check.png'));
    await page.pressEscape();
    await page.waitFor(`!document.querySelector('[role="dialog"]')`, 'the USB check to close');

    state.refuses = [];
    state.connectRequests.length = 0;
    await this.tapLabel(page, connectAll);
    await page.waitFor(
      `Object.keys(${STORE('deviceProblems')}.problems).length === 0`,
      'the second run to clear every note',
      40000
    );
    this.expect(
      [...state.connectRequests].sort().join() === 'camera,focuser,mount',
      `the second run connects only what is missing (${state.connectRequests.join()})`
    );
    await this.expectNoToast(page, 'nothing of the failed run is left after the second one');

    // The connection to the backend breaks: the devices are not at fault, also when they are
    // gone afterwards because the backend started over.
    await page.evaluate(ASK_FOR_EVENTS);
    await page.waitFor(
      `${STORE('store')}.isFocuserConnected && ${STORE('store')}.isCameraConnected`,
      'the devices to show as connected'
    );
    state.down = true;
    await page.waitFor(`!${STORE('store')}.isBackendReachable`, 'the app to notice', 60000);
    state.connected = [];
    state.events = [];
    state.down = false;
    await page.waitFor(
      `${STORE('store')}.isBackendReachable && ${STORE('store')}.profileStatus === 'ready'`,
      'the app to reconnect',
      60000
    );
    await page.evaluate(WAIT(3000));
    this.expect(
      Object.keys(await this.problems(page)).length === 0,
      'an interrupted backend is no drop-out of its devices'
    );
    await page.close();
  }

  // While the profile is on its way the app knows nothing about the devices, and says so.
  async profileStates() {
    const { rig, t } = this;
    const note = byTestId('device-profile-note');
    const connectAllButton = `[...document.querySelectorAll('button')].find((button) =>
      button.innerText.trim() === ${JSON.stringify(t('components.connectEquipment.connectAll'))})`;
    const says = (key) => `document.body.innerText.includes(${JSON.stringify(t(key))})`;

    for (const route of ['/equipment', '/start']) {
      const name = route.slice(1);
      let release;
      const profileGate = new Promise((resolve) => (release = resolve));
      const page = await this.open(route, {
        scenario: 'eight-disconnected',
        changes: { profileGate },
        waitForRig: false,
      });
      const state = rig.current();
      await page.waitFor(says('components.deviceProfile.loading'), 'the loading note');
      await page.evaluate(WAIT(1000));
      const falseAlarms = await page.evaluate(`[
        ${says('components.deviceProfile.empty')},
        ${says('components.simpleMode.rig.empty')},
        ${says('components.simpleMode.rig.openWizard')},
        ${says('components.simpleMode.rig.noMountHint')},
      ].includes(true)`);
      this.expect(!falseAlarms, `${name}: a profile on its way asks for no setup`);
      if (route === '/equipment') {
        this.expect(await page.evaluate(`${connectAllButton}.disabled`), 'nothing to connect yet');
      }
      await page.screenshot(path.join(this.screenshotDir, '390x844', `${name}-loading.png`));
      if (route === '/start') {
        this.failures.push(
          ...(await checkSizes(page, {
            name: 'start-loading',
            title: `${this.language} /start while the profile loads`,
            action: t('components.simpleMode.rig.connectAll'),
            disabled: true,
            screenshotDir: this.screenshotDir,
          }))
        );
        await page.setViewport(START_SIZE);
        await page.evaluate(WAIT(300));
      }

      state.profileFails = true;
      release();
      await page.waitFor(says('components.deviceProfile.failed'), 'the failed note');
      await page.evaluate(WAIT(300));
      await page.screenshot(path.join(this.screenshotDir, '390x844', `${name}-failed.png`));
      this.expect(
        await page.evaluate(`!${says('components.deviceProfile.empty')}`),
        `${name}: a profile that could not be loaded is not an empty one`
      );
      if (route === '/start') {
        const failed = await page.evaluate(`({
          notes: document.body.innerText
            .split(${JSON.stringify(t('components.deviceProfile.failed'))}).length - 1,
          loading: ${says('components.deviceProfile.loading')},
          action: ${byTestId('main-action')}.innerText.trim(),
          disabled: ${byTestId('main-action')}.disabled,
        })`);
        this.expect(
          failed.notes === 1 &&
            !failed.loading &&
            failed.action === t('components.deviceProfile.loadAgain') &&
            !failed.disabled,
          `start: one note says so, and the main action loads again (${JSON.stringify(failed)})`
        );
      }

      state.profileFails = false;
      state.profileGate = null;
      await this.tapLabel(page, t('components.deviceProfile.loadAgain'));
      await page.waitFor(
        `!${says('components.deviceProfile.failed')} &&
          ${STORE('store')}.existingEquipmentList.length === ${EIGHT_DEVICES.length}`,
        'the profile after another try'
      );
      this.expect(await page.evaluate(`!${note}`), `${name}: the note goes with the profile`);
      await page.close();
    }

    await this.slowProfile(3, ACTION_VIEWPORTS['360x740']);
    await this.slowProfile(10, START_SIZE);

    const page = await this.open('/equipment', { scenario: 'no-devices' });
    this.expect(
      await page.evaluate(says('components.deviceProfile.empty')),
      'an empty profile is named as such'
    );
    await page.close();
  }

  // The start page during a slow start of the rig, from the first moment to the loaded profile
  async slowProfile(seconds, viewport) {
    const { t } = this;
    const connectAll = t('components.simpleMode.rig.connectAll');
    const label = `start, profile after ${seconds} s:`;
    let release;
    const page = await this.open('/start', {
      scenario: 'eight-disconnected',
      changes: { profileGate: new Promise((resolve) => (release = resolve)) },
      waitForRig: false,
    });
    await page.setViewport(viewport);
    const loading = t('components.deviceProfile.loading');
    await page.waitFor(
      `document.body.innerText.includes(${JSON.stringify(loading)})`,
      'the loading note'
    );
    await page.evaluate(WAIT(500));
    const summary = (total) =>
      t('components.simpleMode.steps.connect.summary', { connected: 0, total });
    await page.evaluate(
      WATCH_LOADING({
        loading,
        premature: [
          t('components.simpleMode.steps.connect.description'),
          t('components.simpleMode.steps.connect.hint'),
          t('components.simpleMode.live.noCamera'),
          t('components.simpleMode.setupChecks.title'),
          t('components.simpleMode.rig.changeDevices'),
          t('components.simpleMode.rig.empty'),
          t('components.simpleMode.rig.openWizard'),
          t('components.simpleMode.rig.noMountHint'),
          summary(0),
        ],
      })
    );
    await page.evaluate(WAIT(seconds * 1000));
    const size = `${viewport.width}x${viewport.height}`;
    await page.screenshot(path.join(this.screenshotDir, size, `start-loading-${seconds}s.png`));
    release();
    await page.waitFor(
      `document.body.innerText.includes(${JSON.stringify(summary(EIGHT_DEVICES.length))})`,
      'the devices of the profile'
    );
    await page.evaluate(WAIT(1000));
    await page.screenshot(path.join(this.screenshotDir, size, `start-loaded-${seconds}s.png`));

    const samples = await page.evaluate('window.loadingSamples');
    const waiting = samples.filter(({ status }) => status === 'loading');
    const loaded = samples.at(-1);
    const all = (list, key) => [...new Set(list.map((sample) => String(sample[key])))];
    this.expect(
      waiting.length > seconds * 10 &&
        all(waiting, 'notes').join() === '1' &&
        all(waiting, 'spinners').join() === '1',
      `${label} one note and one spinner (${all(waiting, 'notes')} / ${all(waiting, 'spinners')})`
    );
    this.expect(
      all(waiting, 'premature').join('') === '',
      `${label} asks for nothing yet ${all(waiting, 'premature')}`
    );
    this.expect(
      all(waiting, 'action').join() === `${connectAll},true`,
      `${label} the main action waits disabled (${all(waiting, 'action')})`
    );
    this.expect(
      loaded.notes === 0 && loaded.spinners === 0 && loaded.action === `${connectAll},false`,
      `${label} then it can be tapped and the note is gone`
    );
    this.expect(
      all(samples, 'place').length === 1,
      `${label} it never moves (${all(samples, 'place').join(' -> ')})`
    );
    await page.close();
  }
}

/**
 * Takes the options of checkMainActions() in mainActionChecks.mjs.
 * @param {string} options.language
 * @param {'equipment'|'start'} options.area
 */
export async function checkDeviceProblems({ language, area, ...options }) {
  const checks = new DeviceProblemChecks(options, language);
  if (area === 'equipment') {
    await checks.connectInPlace();
    await checks.equipmentPage();
  } else {
    await checks.startPage();
    await checks.profileStates();
  }
  options.rig.useScenario(null);
  return checks.failures;
}
