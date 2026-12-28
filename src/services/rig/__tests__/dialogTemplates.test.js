// What the user sees of a dialog from v3: the real templates, rendered to HTML. What they do is
// tested in v3Lists.test.js, which leaves the templates out.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { computed, createSSRApp } from 'vue';
import { compileScript, parse } from 'vue/compiler-sfc';
import { renderToString } from 'vue/server-renderer';
import { installBrowserGlobals, freshPinia } from '../../../test-helpers/browserEnv.js';
import { fixture } from '../../../test-helpers/fakeRig.js';

// All others stay the empty stubs of scripts/test-loader.mjs.
const RENDERED =
  /\/(DialogModal|MessageBoxModal|Modal|DefaultDialog|ManualRotatorDialog|CenteringDialog|CenteringRun|MeridianFlipSignalRDialog)\.vue$/;
registerHooks({
  load(url, context, nextLoad) {
    if (!RENDERED.test(url)) return nextLoad(url, context);
    const filename = fileURLToPath(url);
    const { descriptor } = parse(fs.readFileSync(filename, 'utf8'), { filename });
    const { content } = compileScript(descriptor, { id: 'test', inlineTemplate: true });
    return { format: 'module', source: content, shortCircuit: true };
  },
});
installBrowserGlobals();

const { default: i18n } = await import('@/i18n');
const { default: DialogModal } = await import('@/components/app/DialogModal.vue');
const { default: MessageBoxModal } = await import('@/components/app/MessageBoxModal.vue');
const { useDialogTaps } = await import('@/composables/useDialogTaps');
const { useDialogStore } = await import('@/store/dialogStore');
const { useMessageboxStore } = await import('@/store/messageboxStore');
const { apiStore } = await import('@/store/store');
const { toDialog, toMessageBox } = await import('../oldShapes.js');

const pinia = freshPinia();
const NINA = fixture('topics/dialogs.open.nina.json');
const PINS = fixture('topics/dialogs.open.pins.json');

/** @returns the HTML, and its buttons by their label as { [label]: isDisabled } */
async function render(component) {
  const context = {};
  await renderToString(createSSRApp(component).use(pinia).use(i18n), context);
  const html = context.teleports.body;
  const buttons = {};
  for (const [, attributes, content] of html.matchAll(/<button([^>]*)>(.*?)<\/button>/gs)) {
    const label = attributes.match(/(?:aria-label|title)="([^"]*)"/)?.[1] ?? content.trim();
    buttons[label] = / disabled( |$)/.test(attributes);
  }
  return { html, buttons };
}
function renderDialog(dialog, isPINS) {
  apiStore().isPINS = isPINS;
  useDialogStore().dialogs = [dialog.v3 ? dialog : toDialog(dialog, isPINS)];
  return render(DialogModal);
}
/** The user has tapped, and nothing is known yet about what became of it. */
function tapOn(shown) {
  let finish;
  useDialogTaps(computed(() => shown)).tap(() => new Promise((resolve) => (finish = resolve)));
  return () => finish(false);
}

test('the buttons and the X are disabled while a dialog is being answered', async (t) => {
  t.mock.method(console, 'warn', () => {});
  for (const [[solving, flip, rotator], isPINS] of [
    [NINA, false],
    [PINS, true],
  ]) {
    for (const dialog of [flip, rotator]) {
      const shown = toDialog(dialog, isPINS);
      const before = await renderDialog(shown, isPINS);
      assert.ok(before.html.includes(dialog.title));
      const labels = Object.keys(before.buttons);
      assert.ok(labels.includes('Close') && labels.includes('Minimize'));
      assert.deepEqual(Object.values(before.buttons).filter(Boolean), []);

      const finish = tapOn(shown);
      const during = await renderDialog(shown, isPINS);
      assert.deepEqual(Object.keys(during.buttons), labels, 'nothing moves');
      for (const label of labels) {
        assert.equal(during.buttons[label], label !== 'Minimize', label);
      }
      finish();
      await new Promise((resolve) => setImmediate(resolve));
      assert.deepEqual((await renderDialog(shown, isPINS)).buttons, before.buttons);
    }

    // Its Cancel and its X stop the slew.
    const shown = toDialog(solving, isPINS);
    const finish = tapOn(shown);
    const { buttons } = await renderDialog(shown, isPINS);
    assert.deepEqual(Object.values(buttons).filter(Boolean), []);
    finish();
  }
});

test('the X is gone when there is nothing it could do', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const [, flip, , box] = NINA;
  assert.ok(!('Close' in (await renderDialog(box, false)).buttons));
  const oneButton = { ...box, buttons: box.buttons.slice(0, 1) };
  assert.ok('Close' in (await renderDialog(oneButton, false)).buttons);
  assert.ok('Close' in (await renderDialog({ ...flip, canClose: true }, false)).buttons);
  // The old way knows nothing about it
  const old = { ContentType: 'x', Title: 'Old', AvailableCommands: ['Yes', 'No'], v3: undefined };
  apiStore().isPINS = false;
  useDialogStore().dialogs = [old];
  assert.deepEqual((await render(DialogModal)).buttons, {
    Minimize: false,
    Close: false,
    Yes: false,
    No: false,
  });
});

test('a message box of PINS disables its buttons as well', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const shown = toMessageBox(PINS[3]);
  useMessageboxStore().messageboxes = [shown];
  const labels = shown.v3.buttons.map(({ text }) => text);
  const all = (isDisabled) => Object.fromEntries(labels.map((label) => [label, isDisabled]));
  assert.deepEqual((await render(MessageBoxModal)).buttons, all(false));
  const finish = tapOn(shown);
  assert.deepEqual((await render(MessageBoxModal)).buttons, all(true));
  finish();
});

test('plate solving: what is not known yet shows no number', async (t) => {
  t.mock.method(console, 'warn', () => {});
  for (const [[solving], isPINS] of [
    [NINA, false],
    [PINS, true],
  ]) {
    const solve = { time: '2026-12-25T21:30:00Z', success: false, rotation: 'NaN' };
    for (const solves of [[], [solve], [{ ...solve, rotation: undefined }]]) {
      const { html } = await renderDialog({ ...solving, plateSolving: { solves } }, isPINS);
      assert.ok(!html.includes('NaN') && !html.includes('0°'), html);
    }
    const known = { ...solve, success: true, rotation: 12.4 };
    const { html } = await renderDialog({ ...solving, plateSolving: { solves: [known] } }, isPINS);
    assert.ok(html.includes('12°'));
  }
});

test('the meridian flip shows the time left on both, over v3 and from the dialog hub of PINS', async () => {
  const waiting = { steps: [{ id: 'PassMeridian', title: 'Pass meridian', isCurrent: true }] };
  for (const [[, flip], isPINS] of [
    [NINA, false],
    [PINS, true],
  ]) {
    const meridianFlip = { ...flip.meridianFlip, ...waiting, remainingSeconds: 3723 };
    assert.match((await renderDialog({ ...flip, meridianFlip }, isPINS)).html, /01:02:03/);
  }
  const old = {
    ContentType: PINS[1].type,
    Title: 'Flip',
    parameters: { RemainingTime: '00:04:05.6780000' },
    meridianFlip: waiting,
  };
  apiStore().isPINS = true;
  useDialogStore().dialogs = [old];
  assert.match((await render(DialogModal)).html, /00:04:05/);
});

test('manual rotator: the arc follows the reverse setting and has its arrow in every language', async () => {
  const store = apiStore();
  const before = store.rotatorInfo;
  const manualRotator = { ...PINS[2].manualRotator, direction: 'Linksdrehend' };
  try {
    for (const [dialog, isPINS] of [
      [{ ...NINA[2], manualRotator }, false],
      [{ ...PINS[2], manualRotator }, true],
    ]) {
      for (const Reverse of [false, true]) {
        store.rotatorInfo = { Connected: true, Reverse };
        const { html } = await renderDialog(toDialog(dialog, isPINS), isPINS);
        assert.match(html, Reverse ? / A 50 50 0 0 0 / : / A 50 50 0 0 1 /);
        assert.match(html, /marker-end="url\(#arrowhead\)"/);
      }
    }
  } finally {
    store.rotatorInfo = before;
  }
});
