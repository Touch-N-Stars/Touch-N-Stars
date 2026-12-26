// Plays the framing of a sequence target in the sky atlas through against the simulated rig:
// open, rotate, move, apply, cancel, and everything that may go wrong in between. The rig writes
// down what reaches the sequence, so each step can also tell that nothing else was changed.
// Also covers the way from the mount page into the atlas.
import fs from 'node:fs';
import path from 'node:path';
import { ACTION_VIEWPORTS, READ_REACH, STORE, WAIT, openRigPage } from './mainActionChecks.mjs';
import { planTree, targetText } from './rigFixtures.mjs';

const CHOOSE_TARGET = `document.querySelector('[data-testid="mount-choose-target"]')`;
const EDITOR = `document.querySelector('.editor-actions')`;
const buttonIn = (root, label) =>
  `[...(${root}?.querySelectorAll('button') ?? [])].find((button) => button.offsetParent && button.innerText.trim() === ${JSON.stringify(label)})`;

const TARGETS = [
  { name: 'M 31', ra: 10.683333, dec: 41.268611, rotation: 0 },
  { name: 'LMC', ra: 80.891667, dec: -69.756111, rotation: 90 },
  { name: 'NGC 7814', ra: 359.995833, dec: 16.145556, rotation: 0 },
];

function planWithTargets() {
  const plan = structuredClone(planTree({}));
  const area = plan.find(({ Id }) => Id === 'targets');
  const [template] = area.Items;
  area.Items = TARGETS.map(({ name, ra, dec, rotation }, index) => ({
    ...structuredClone(template),
    Id: `target-${index}`,
    Name: name,
    Target: targetText(ra, dec, rotation),
  }));
  return plan;
}

// Translations are up to twice as long as the English text; these sizes leave them the least room.
const NARROW = ['320x568', '360x740', '844x390'];

// The system font decides whether a label fits: DejaVu Sans on Linux is far wider than Segoe UI on
// Windows. A wide one everywhere finds the same problems on every machine, and leaves room for a
// larger font on a phone.
const WIDE_FONT = `document.head.insertAdjacentHTML(
  'beforeend',
  '<style>* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }</style>'
)`;

// Labels that are cut off or run out of their element, and elements that leave the screen
const READ_OVERFLOW = (root) => `(() => {
  const root = ${root};
  if (!root) return ['missing'];
  const problems = document.documentElement.scrollWidth > innerWidth ? ['page scrolls sideways'] : [];
  for (const element of [root, ...root.querySelectorAll('button, p, label')]) {
    if (!element.offsetParent && element !== root) continue;
    const { left, right } = element.getBoundingClientRect();
    const text = element.innerText.trim().slice(0, 40);
    if (left < 0 || right > innerWidth) problems.push(text + ' leaves the screen');
    if (element.classList.contains('truncate')) continue;
    if (element.scrollWidth > element.clientWidth + 1) problems.push(text + ' is cut off');
  }
  return problems;
})()`;

const near = (value, expected, tolerance) => Math.abs(value - expected) <= tolerance;

// Every language at the sizes with the least room: the way into the edit, the editor with its
// longest message and the target sheet.
async function checkLanguages(options, { languages, screenshotDir, changes, expect }) {
  for (const language of languages) {
    const { components, common, nav } = JSON.parse(
      fs.readFileSync(`src/locales/${language}.json`, 'utf8')
    );
    const { editor, sequenceEdit, openInAtlas } = components.celestiaAtlas;
    const page = await openRigPage(options, {
      scenario: 'plan-ready',
      changes: changes(),
      route: '/sequence',
      simpleMode: false,
      language,
    });
    await page.evaluate(WIDE_FONT);
    const go = (route) =>
      page.evaluate(
        `document.querySelector('#app').__vue_app__.config.globalProperties.$router.push('${route}')`
      );
    const eachSize = async (name, root, labels = []) => {
      for (const size of NARROW) {
        await page.setViewport(ACTION_VIEWPORTS[size]);
        if (name === 'plan') await page.evaluate(`${root}.scrollIntoView({ block: 'center' })`);
        await page.evaluate(WAIT(250));
        const problems = await page.evaluate(READ_OVERFLOW(root));
        for (const label of labels) {
          const [button] = await page.evaluate(
            READ_REACH(`[${buttonIn(root, label)}].filter(Boolean)`)
          );
          if (button?.reach !== 5) problems.push(`"${label}" cannot be reached`);
        }
        if (name === 'editor') {
          const covered = await page.evaluate(
            `${EDITOR}.getBoundingClientRect().bottom > document.querySelector('.editor').getBoundingClientRect().top`
          );
          if (covered) problems.push('the bars overlap');
        }
        await page.screenshot(
          path.join(screenshotDir, 'languages', size, `${name}-${language}.png`)
        );
        expect(problems.length === 0, `${language} ${size} ${name} fits (${problems})`);
      }
    };

    expect(
      nav.skyView === 'SkyAtlas' && openInAtlas.includes('SkyAtlas'),
      `${language} calls it SkyAtlas everywhere`
    );
    await page.evaluate(`${STORE('settings')}.setSequenceViewMode('simple')`);
    await page.waitFor(`!!${buttonIn('document', editor.edit)}`, 'the plan');
    await eachSize(
      'plan',
      `${buttonIn('document', editor.edit)}?.closest('.tns-card, section, li, div')`
    );

    await page.evaluate(`${buttonIn('document', editor.edit)}.click()`);
    await page.waitFor(`!!${buttonIn(EDITOR, sequenceEdit.apply)}`, 'the editor');
    // Changed by someone else in the meantime: the longest message
    options.rig.current().plan.find(({ Id }) => Id === 'targets').Items[0].Target = targetText(
      11,
      41,
      5
    );
    await page.evaluate(
      `[...document.querySelectorAll('.editor button')].find((b) => b.innerText.trim() === '+1°').click()`
    );
    await page.evaluate(`${buttonIn(EDITOR, sequenceEdit.apply)}.click()`);
    await page.waitFor(
      `${EDITOR}.innerText.includes(${JSON.stringify(sequenceEdit.changed)})`,
      'the note'
    );
    await eachSize('editor', EDITOR, [common.cancel, sequenceEdit.apply]);
    await page.evaluate(`${buttonIn(EDITOR, common.cancel)}.click()`);
    await page.waitFor(`!${STORE('store')}.showSkyAtlas`, 'the atlas to close');

    await go('/mount');
    await page.waitFor(`!!${CHOOSE_TARGET}`, 'the mount page');
    await page.evaluate(`Object.assign(${STORE('FramingStore')}, {
      RAangle: 83.822, DECangle: -5.391, selectedItem: { Name: 'M 42' },
    })`);
    await page.setViewport(ACTION_VIEWPORTS['360x740']);
    await page.evaluate(`${CHOOSE_TARGET}.click()`);
    await page.waitFor(
      `/M ?42/.test(document.querySelector('.atlas-sheet')?.innerText)`,
      'the target'
    );
    await page.evaluate(WAIT(500));
    await eachSize('target', `document.querySelector('.atlas-sheet')`);
    await page.evaluate(`${STORE('settings')}.mount.useCenter = true`);
    await eachSize('target-center', `document.querySelector('.atlas-target-lead')`);
    expect(page.exceptions.length === 0, `${language} no exceptions (${page.exceptions})`);
    await page.close();
  }
}

const SKY = `document.querySelector('.celestia-atlas-viewer canvas')`;
// Sends pointer and wheel events to the sky or the ruler, relative to its centre
const SEND = (target, type, dx = 0, dy = 0) => `(() => {
  const element = ${target};
  const { left, top, width, height } = element.getBoundingClientRect();
  const init = {
    bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0,
    clientX: left + width / 2 + ${dx}, clientY: top + height / 2 + ${dy}, deltaY: 300,
  };
  element.dispatchEvent(new (${type === 'wheel' ? 'WheelEvent' : 'PointerEvent'})('${type}', init));
})()`;

const PAGE_ROUTE = (page, route) =>
  page.evaluate(
    `document.querySelector('#app').__vue_app__.config.globalProperties.$router.push('${route}')`
  );

/**
 * Takes the options of checkMainActions() in mainActionChecks.mjs.
 * @param {string[]|null} options.languages checks only the texts in these, null only the behaviour
 */
export async function checkAtlasFraming({ screenshotDir, languages, ...options }) {
  const failures = [];
  const { rig, backend } = options;
  let title = '';
  const expect = (passed, label) => {
    console.log(`${passed ? 'ok  ' : 'FAIL'} ${title}: ${label}`);
    if (!passed) failures.push(`${title}: ${label}`);
  };
  const changes = () => ({ plan: planWithTargets(), optics: true });
  const targets = () => rig.current().plan.find(({ Id }) => Id === 'targets').Items;
  const writes = () => rig.current().targetWrites;

  async function openEditor(page, index) {
    await page.waitFor(
      `[...document.querySelectorAll('button')].filter((b) => b.offsetParent && b.innerText.trim() === 'Edit framing').length === ${targets().length}`,
      'the targets of the plan'
    );
    await page.evaluate(
      `[...document.querySelectorAll('button')].filter((b) => b.innerText.trim() === 'Edit framing')[${index}].click()`
    );
    await page.waitFor(
      `${EDITOR}?.innerText.includes(${JSON.stringify(`Editing ${targets()[index].Name}`)})`,
      'the editor'
    );
    await page.evaluate(WAIT(300));
  }
  const tap = async (page, label) => {
    await page.evaluate(`${buttonIn(EDITOR, label)}.click()`);
    await page.evaluate(WAIT(300));
  };
  const rotate = (page) =>
    page.evaluate(
      `[...document.querySelectorAll('.editor button')].find((b) => b.innerText.trim() === '+1°').click()`
    );
  const move = (page, direction) =>
    page.evaluate(
      `document.querySelector('.editor button[aria-label="${direction}"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))`
    );
  const closed = (page) => page.waitFor(`!${STORE('store')}.showSkyAtlas`, 'the atlas to close');

  // The atlas does not tell its zoom, but a move by a known number of pixels does.
  async function checkFrameSize() {
    title = 'atlas framing zoom';
    // 6248 x 4176 px of 3.76 µm at 600 mm, see profileFor(); half of the diagonal in degrees
    const cornerDeg = Math.hypot(2.2434, 1.4995) / 2;
    for (const [size, viewport] of Object.entries(ACTION_VIEWPORTS)) {
      const page = await openRigPage(options, {
        scenario: 'plan-ready',
        changes: changes(),
        route: '/sequence',
        simpleMode: false,
      });
      await page.setViewport(viewport);
      await page.evaluate(`${STORE('settings')}.setSequenceViewMode('simple')`);
      await openEditor(page, 0);
      const room = await page.evaluate(`(() => {
        const cross = document.querySelector('.celestia-atlas-crosshair').getBoundingClientRect();
        const centre = cross.top + cross.height / 2;
        const sky = ${SKY}.getBoundingClientRect();
        const lower = document.querySelector('.editor').getBoundingClientRect();
        return {
          free: Math.min(
            centre - ${EDITOR}.getBoundingClientRect().bottom,
            lower.top - centre,
            cross.width / 2
          ),
          aligned: Math.abs(sky.top + sky.height / 2 - centre) < 1 &&
            Math.abs(sky.left + sky.width / 2 - cross.left - cross.width / 2) < 1,
          // Nothing but the bar itself hides where the sky ends early
          covered: sky.bottom >= lower.bottom || sky.bottom >= lower.top,
          clear: lower.bottom <= innerHeight - 56,
        };
      })()`);
      await page.evaluate(`${buttonIn("document.querySelector('.editor')", 'Fine')}.click()`);
      for (let steps = 0; steps < 5; steps++) await move(page, 'Move up');
      await page.screenshot(path.join(screenshotDir, size, 'edit-moved.png'));
      await tap(page, 'Apply changes');
      await closed(page);
      const [{ ra, dec }] = writes();
      const cosDec = Math.cos((TARGETS[0].dec * Math.PI) / 180);
      const movedDeg = Math.hypot((ra - TARGETS[0].ra) * cosDec, dec - TARGETS[0].dec);
      const cornerPx = cornerDeg / (movedDeg / 80);
      expect(
        cornerPx <= room.free && cornerPx > 45,
        `${size} the frame fits between the bars at any angle (${cornerPx.toFixed()} of ${room.free.toFixed()} px)`
      );
      expect(
        room.aligned && room.covered && room.clear,
        `${size} cross, sky and bars line up (${JSON.stringify(room)})`
      );
      expect(page.exceptions.length === 0, `${size} no exceptions (${page.exceptions})`);
      await page.close();
    }
  }

  // The sequence is read again before writing; that is when everything has to hold still.
  async function checkSaving() {
    title = 'atlas framing while saving';
    const page = await openRigPage(options, {
      scenario: 'plan-ready',
      changes: changes(),
      route: '/sequence',
      simpleMode: true,
    });
    let release;
    const hold = () => (rig.current().planGate = new Promise((resolve) => (release = resolve)));
    const RULER = `document.querySelector('.editor .ruler-track')`;

    await openEditor(page, 0);
    await rotate(page);
    rig.current().refusesTarget = 'Not now';
    hold();
    // A pan and a long press that began before the tap on "Apply changes"
    await page.evaluate(SEND(SKY, 'pointerdown'));
    await tap(page, 'Apply changes');
    const open = await page.evaluate(
      `[...document.querySelectorAll('.editor-actions button, .editor button')]
        .filter((button) => !button.disabled).map((button) => button.innerText || button.ariaLabel)`
    );
    expect(open.length === 0, `every button is off (${open})`);
    await page.screenshot(path.join(screenshotDir, 'saving.png'));
    await page.evaluate(SEND(SKY, 'pointermove', 60, 40));
    await page.evaluate(WAIT(700));
    await page.evaluate(SEND(SKY, 'pointermove', 90, 40));
    await page.evaluate(SEND(SKY, 'pointerup', 90, 40));
    await page.evaluate(SEND(SKY, 'wheel'));
    await page.evaluate(SEND(SKY, 'pointerdown', 50, -30));
    await page.evaluate(WAIT(700));
    await page.evaluate(SEND(SKY, 'pointermove', -60, 20));
    await page.evaluate(SEND(SKY, 'pointerup', -60, 20));
    await page.evaluate(SEND(RULER, 'pointerdown'));
    await page.evaluate(SEND(RULER, 'pointermove', 60));
    await page.evaluate(SEND(RULER, 'pointerup', 60));
    await page.evaluate(SEND(RULER, 'wheel'));
    await rotate(page);
    await move(page, 'Move up');
    await page.pressEscape();
    expect(await page.evaluate(`!!${EDITOR}`), 'Escape waits for the answer');
    release();
    await page.waitFor(`${EDITOR}?.innerText.includes('Not now')`, 'the error');
    rig.current().refusesTarget = null;
    await tap(page, 'Apply changes');
    await closed(page);
    const [written] = writes();
    expect(
      writes().length === 1 &&
        written.rotation === 1 &&
        near(written.ra, TARGETS[0].ra, 1 / 3600) &&
        near(written.dec, TARGETS[0].dec, 1 / 3600),
      `nothing done meanwhile gets into the framing (${JSON.stringify(writes())})`
    );

    // Left before the sequence was read: too late to write
    await openEditor(page, 1);
    await rotate(page);
    hold();
    await tap(page, 'Apply changes');
    await page.evaluate(`document.querySelector('a[href="/sequence"]').click()`);
    await closed(page);
    // The next edit is not held up by the one that was left
    await page.evaluate(`[...document.querySelectorAll('button')]
      .filter((b) => b.innerText.trim() === 'Edit framing')[2].click()`);
    await page.waitFor(`${EDITOR}?.innerText.includes('Editing NGC 7814')`, 'the next edit');
    expect(
      await page.evaluate(`!${buttonIn(EDITOR, 'Cancel')}.disabled`),
      'the next edit can be used at once'
    );
    release();
    await page.evaluate(WAIT(800));
    expect(
      writes().length === 1 && (await page.evaluate(`!!${EDITOR}`)),
      'an edit that was left writes nothing any more'
    );

    // Keys that are held down or have been used already do not leave the edit
    const key = (init, before = '') =>
      page.evaluate(`(() => {
        const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ${init} });
        ${before}
        document.body.dispatchEvent(event);
      })()`);
    await key('repeat: true');
    await key(
      '',
      'event.preventDefault(); document.body.addEventListener("keydown", (e) => e.preventDefault(), { once: true });'
    );
    await page.evaluate(WAIT(300));
    expect(await page.evaluate(`!!${EDITOR}`), 'a repeated or used Escape keeps the edit');
    await key('');
    await closed(page);
    expect(page.exceptions.length === 0, `no exceptions (${page.exceptions})`);
    await page.close();
  }

  // What is picked in the atlas or the target search is what the rest of the app slews to.
  async function checkChosenTarget() {
    title = 'chosen target';
    const page = await openRigPage(options, {
      scenario: 'target',
      changes: { optics: true },
      route: '/mount',
      simpleMode: false,
    });
    const chosen = () => page.evaluate(`${STORE('FramingStore')}.chosenTarget`);
    const search = async (field, name, results) => {
      await page.evaluate(`(() => {
        const input = ${field};
        input.value = ${JSON.stringify(name)};
        input.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      const hit = `[...document.querySelectorAll('${results}')].find((e) => e.innerText.trim().startsWith(${JSON.stringify(name)}))`;
      await page.waitFor(`!!${hit}`, `the result ${name}`);
      await page.evaluate(`${hit}.click()`);
      await page.evaluate(WAIT(300));
    };

    // PlateSolvePlus with everything ready but a target; the slew it asks for is only written down
    await page.evaluate(`(() => {
      const answers = {
        '/status': { importsReady: true, mountConnected: true, busy: false },
        '/secondary/selection': { progId: 'cam', connected: true },
        '/secondary/drivers': [{ progId: 'cam', name: 'Guide camera' }],
      };
      const realFetch = window.fetch;
      window.fetch = (url, init) => {
        const path = String(url).split('/api/platesolveplus')[1];
        if (path === undefined) return realFetch(url, init);
        return Promise.resolve(new Response(JSON.stringify(answers[path.split('?')[0]] ?? {})));
      };
      window.slews = [];
      const realOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        if (/mount\\/slew\\?/.test(url)) window.slews.push(url);
        return realOpen.call(this, method, url, ...rest);
      };
    })()`);
    await page.evaluate(`${STORE('pluginStore')}.togglePlugin('platesolveplus', true)`);
    const psp = await page.evaluate(
      `${STORE('pluginStore')}.plugins.find(({ id }) => id === 'platesolveplus').pluginPath`
    );
    const SLEW = buttonIn('document', 'Target + Solve');
    const openPsp = async () => {
      await page.evaluate(`${STORE('store')}.showSkyAtlas = false`);
      await PAGE_ROUTE(page, psp);
      await page.waitFor(`!!${SLEW}`, 'PlateSolvePlus');
      await page.evaluate(WAIT(1500));
    };
    await openPsp();
    expect(
      (await chosen()) === null && (await page.evaluate(`${SLEW}.disabled`)),
      'PlateSolvePlus cannot slew without a target'
    );
    await page.evaluate(`${SLEW}.click()`);

    // From the mount page into the atlas: a bright star, then a place given as altitude and azimuth
    await PAGE_ROUTE(page, '/mount');
    await page.waitFor(`!!${CHOOSE_TARGET}`, 'the mount page');
    await page.evaluate(`${CHOOSE_TARGET}.click()`);
    await page.waitFor(`!!document.querySelector('#atlas-search')`, 'the atlas');
    const TONIGHT = `document.querySelector('[data-testid="atlas-tonight-panel"]')`;
    await page.evaluate(`document.querySelector('[data-testid="atlas-tonight-toggle"]').click()`);
    await page.waitFor(`!!${TONIGHT}`, 'the list of tonight');
    await page.evaluate(`${TONIGHT}.querySelectorAll('[role="tab"]')[1].click()`);
    await page.waitFor(`!!${TONIGHT}.querySelector('.atlas-tonight-row')`, 'the bright stars');
    const star = await page.evaluate(`(() => {
      const row = ${TONIGHT}.querySelector('.atlas-tonight-row');
      const name = row.querySelector('.atlas-tonight-name').innerText;
      row.click();
      return name;
    })()`);
    await page.evaluate(WAIT(500));
    expect((await chosen())?.name === star, `a bright star is the target (${star})`);

    await page.evaluate(`document.querySelector('[aria-controls="atlas-coordinates"]').click()`);
    await page.evaluate(WAIT(200));
    await page.evaluate(`document.querySelectorAll('#atlas-coordinates [role="tab"]')[1].click()`);
    await page.evaluate(WAIT(200));
    await page.evaluate(`(async () => {
      for (const [axis, value] of [['alt', '89,9'], ['az', '180']]) {
        const input = document.querySelector('[data-testid="atlas-' + axis + '"]');
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
      document.querySelector('#atlas-coordinates button[type="submit"]').click();
    })()`);
    await page.evaluate(WAIT(500));
    const latitude = await page.evaluate(
      `${STORE('store')}.profileInfo.AstrometrySettings.Latitude`
    );
    expect(
      near((await chosen())?.decDeg, latitude, 0.5),
      `straight up is at the declination of the latitude (${JSON.stringify(await chosen())})`
    );

    // A pick in the atlas takes its place
    await search(`document.querySelector('#atlas-search')`, 'M42', '.celestia-atlas-result');
    const picked = await chosen();
    expect(
      near(picked?.raDeg, 83.82, 0.1) && near(picked?.decDeg, -5.4, 0.1),
      `an object picked in the atlas is the target (${JSON.stringify(picked)})`
    );
    await openPsp();
    const text = await page.evaluate(`document.body.innerText`);
    expect(
      text
        .replace(/\s+/g, ' ')
        .includes(`RA ${picked.raDeg.toFixed(6)}° · Dec ${picked.decDeg.toFixed(6)}°`),
      `PlateSolvePlus shows the picked target (${text.match(/Target \(.*\s.*/)?.[0]})`
    );
    expect(await page.evaluate(`!${SLEW}.disabled`), 'and can slew to it');
    await page.evaluate(`${SLEW}.click()`);
    await page.evaluate(WAIT(500));
    const slews = await page.evaluate('window.slews');
    const asked = slews.map((url) => new URL(url, 'http://x').searchParams);
    expect(
      asked.length === 1 &&
        near(Number(asked[0].get('ra')), picked.raDeg, 1e-9) &&
        near(Number(asked[0].get('dec')), picked.decDeg, 1e-9),
      `the one slew goes exactly there (${slews})`
    );
    for (const request of backend.unhandled) {
      // A star from the search is also shown in NINA's framing assistant, which moves nothing.
      if (/GET .*\/(mount\/slew|framing\/set-(source|coordinates))$/.test(request))
        backend.unhandled.delete(request);
    }

    // Dropping the target in the atlas switches the button off again
    await page.evaluate(`${STORE('store')}.showSkyAtlas = true`);
    await search(`document.querySelector('#atlas-search')`, 'M31', '.celestia-atlas-result');
    await page.evaluate(WAIT(700));
    await page.evaluate(`document.querySelector('.atlas-target-chip-clear').click()`);
    expect((await chosen()) === null, 'a dropped selection is no target any more');
    expect(page.exceptions.length === 0, `no exceptions (${page.exceptions})`);
    await page.close();
  }

  function checkNoCommands() {
    title = 'atlas framing';
    const commands = [...backend.unhandled].filter(
      (request) =>
        /slew|rotat|move|capture|center|track|sync|\/framing\//i.test(request) &&
        // Reads of the mount page
        !/\/info$|\/slew-rates$/.test(request)
    );
    expect(commands.length === 0, `sends no hardware command (${commands})`);
  }

  if (languages) {
    title = 'atlas framing languages';
    await checkLanguages(options, { languages, screenshotDir, changes, expect });
    checkNoCommands();
    rig.useScenario(null);
    return failures;
  }

  for (const simpleMode of [false, true]) {
    title = `atlas framing, ${simpleMode ? 'simple' : 'full'} mode`;
    const page = await openRigPage(options, {
      scenario: 'plan-ready',
      changes: changes(),
      route: '/sequence',
      simpleMode,
    });
    if (!simpleMode) {
      await page.evaluate(`${STORE('settings')}.setSequenceViewMode('simple')`);
      // A mosaic left over in the atlas must not reach the sequence target
      await page.evaluate(
        `Object.assign(${STORE('FramingStore')}, { isMosaicMode: true, mosaicCols: 3, rotationAngle: 12 })`
      );
    }
    const untouched = JSON.stringify(targets().map(({ Items }) => Items));

    // Rotation only: exact coordinates, the right target, back where the user was
    await page.waitFor(`document.body.innerText.includes('NGC 7814')`, 'the plan');
    await page.evaluate(`window.scrollTo(0, 260)`);
    const scrolled = await page.evaluate(`window.scrollY`);
    await openEditor(page, 1);
    expect(
      await page.evaluate(
        `!document.querySelector('#atlas-search') && !${buttonIn('document', 'Start sequence')}`
      ),
      'nothing but the editor is offered'
    );
    if (!simpleMode) {
      for (const [size, viewport] of Object.entries(ACTION_VIEWPORTS)) {
        await page.setViewport(viewport);
        await page.evaluate(WAIT(400));
        for (const label of ['Cancel', 'Apply changes']) {
          const [button] = await page.evaluate(
            READ_REACH(`[${buttonIn(EDITOR, label)}].filter(Boolean)`)
          );
          expect(button?.reach === 5 && button.height >= 48, `${size} "${label}" can be reached`);
        }
        await page.screenshot(path.join(screenshotDir, size, 'edit.png'));
      }
      await page.setViewport(ACTION_VIEWPORTS['390x844']);
      await page.evaluate(WAIT(300));
    }
    await rotate(page);
    await tap(page, 'Apply changes');
    await closed(page);
    const [first] = writes();
    expect(
      writes().length === 1 &&
        first.name === 'LMC' &&
        first.index === 1 &&
        first.rotation === 91 &&
        near(first.ra, TARGETS[1].ra, 1 / 3600) &&
        near(first.dec, TARGETS[1].dec, 1 / 3600),
      `writes the rotation of that one target (${JSON.stringify(writes())})`
    );
    await page.evaluate(WAIT(300));
    expect(
      (await page.evaluate(`location.pathname`)) === '/sequence' &&
        near(await page.evaluate(`window.scrollY`), scrolled, 2),
      `returns to the same place in the sequence (${await page.evaluate(`window.scrollY`)} of ${scrolled})`
    );
    if (!simpleMode) {
      expect(
        await page.evaluate(
          `${STORE('FramingStore')}.isMosaicMode && ${STORE('FramingStore')}.rotationAngle === 12`
        ),
        'leaves the framing of the normal atlas alone'
      );
    }

    // Another target, already open atlas, across RA 0h
    await openEditor(page, 2);
    for (let steps = 0; steps < 3; steps++) await move(page, 'Move left');
    await move(page, 'Move up');
    await tap(page, 'Apply changes');
    await closed(page);
    const second = writes()[1];
    const raShift = second ? ((second.ra - TARGETS[2].ra + 540) % 360) - 180 : 0;
    expect(
      second?.name === 'NGC 7814' &&
        second.index === 2 &&
        second.rotation === 0 &&
        second.ra >= 0 &&
        second.ra < 360 &&
        Math.hypot(raShift, second.dec - TARGETS[2].dec) > 1 / 3600 &&
        Math.hypot(raShift, second.dec - TARGETS[2].dec) < 1,
      `moves another target a little (${JSON.stringify(second)})`
    );

    // Cancel and an unchanged framing write nothing
    await openEditor(page, 0);
    await rotate(page);
    await move(page, 'Move up');
    await tap(page, 'Cancel');
    await closed(page);
    await openEditor(page, 0);
    await tap(page, 'Apply changes');
    await closed(page);
    expect(writes().length === 2, 'cancel and an unchanged framing write nothing');

    // Escape belongs to the dialog on top and only then to the edit below it
    const escape = async () => {
      await page.evaluate(
        `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`
      );
      await page.evaluate(WAIT(300));
    };
    const DIALOG = `!!document.querySelector('[role="dialog"]')`;
    await openEditor(page, 0);
    await rotate(page);
    await page.evaluate(`${STORE('statusBarStore')}.powerDialog = 'choose'`);
    await page.waitFor(DIALOG, 'the dialog');
    await escape();
    expect(
      await page.evaluate(`!${DIALOG.slice(2)} && !!${EDITOR}`),
      'Escape closes the dialog above the edit and keeps the edit'
    );
    await page.evaluate(
      `void ${STORE('toastStore')}.showConfirmation('Question', 'Go on?', 'Yes', 'No')`
    );
    await page.waitFor(DIALOG, 'the question');
    await escape();
    expect(
      await page.evaluate(`${DIALOG} && !!${EDITOR}`),
      'a dialog that wants an answer keeps both'
    );
    await page.evaluate(`${STORE('toastStore')}.cancelAction()`);
    await page.evaluate(WAIT(300));
    await escape();
    await closed(page);
    expect(writes().length === 2, 'Escape leaves the edit without writing');

    // A refused change keeps the framing, the next try succeeds
    await openEditor(page, 0);
    await rotate(page);
    rig.current().refusesTarget = 'Sequence is not editable';
    await tap(page, 'Apply changes');
    await page.waitFor(`${EDITOR}?.innerText.includes('Sequence is not editable')`, 'the error');
    await page.screenshot(
      path.join(screenshotDir, `refused-${simpleMode ? 'simple' : 'full'}.png`)
    );
    rig.current().refusesTarget = null;
    await tap(page, 'Apply changes');
    await closed(page);
    expect(
      writes().length === 3 && writes()[2].name === 'M 31' && writes()[2].rotation === 1,
      'an error keeps the edit open and the next try writes it'
    );
    expect(
      JSON.stringify(targets().map(({ Items }) => Items)) === untouched,
      'leaves exposures and instructions alone'
    );

    // The target disappears while it is being edited: its neighbour moves up and stays as it is
    await openEditor(page, 0);
    await rotate(page);
    const removed = targets().shift();
    await tap(page, 'Apply changes');
    await page.waitFor(`${EDITOR}?.innerText.includes('no longer exists')`, 'the note');
    await tap(page, 'Cancel');
    await closed(page);
    expect(writes().length === 3, 'a deleted target overwrites no other one');
    targets().unshift(removed);
    await page.evaluate(`${STORE('sequenceV2Store')}.refresh()`);

    // The atlas works as before afterwards
    await page.evaluate(`${STORE('store')}.showSkyAtlas = true`);
    await page.waitFor(`!!document.querySelector('#atlas-search')`, 'the normal atlas');
    expect(await page.evaluate(`!${EDITOR}`), 'the normal atlas opens without an edit');
    await page.evaluate(`${STORE('store')}.showSkyAtlas = false`);

    // The connection goes away
    await openEditor(page, 0);
    await rotate(page);
    rig.current().down = true;
    await page.waitFor(`!${STORE('store')}.showSkyAtlas`, 'the edit to end', 60000);
    rig.current().down = false;
    await page.waitFor(`${STORE('store')}.isBackendReachable`, 'the connection', 60000);
    await page.evaluate(WAIT(500));
    expect(
      (await page.evaluate(`!${EDITOR} && !${STORE('store')}.skyAtlasPlan`)) &&
        writes().length === 3,
      'a lost connection ends the edit without writing'
    );
    expect(page.exceptions.length === 0, `no exceptions (${page.exceptions})`);
    await page.close();
  }

  // The entry links to '/', which also is the way to the start page
  async function checkNavigationEntry() {
    title = 'atlas navigation entry';
    const page = await openRigPage(options, {
      scenario: 'target',
      route: '/sequence',
      simpleMode: false,
    });
    for (const areas of [false, true]) {
      const name = areas ? 'four areas' : 'bar';
      await page.evaluate(`${STORE('settings')}.areaNavigation = ${areas}`);
      await page.evaluate(WAIT(300));
      const tapLink = (href) =>
        page.evaluate(`document.querySelector('a[href="${href}"]').click()`);
      const state = () =>
        page.evaluate(`[${STORE('store')}.showSkyAtlas, location.pathname].join(' ')`);
      await tapLink('/');
      await page.evaluate(WAIT(600));
      expect((await state()) === 'true /sequence', `${name}: opens over the current page`);
      await tapLink('/sequence');
      await page.evaluate(WAIT(600));
      expect((await state()) === 'false /sequence', `${name}: the entry of the page closes it`);
    }
    await page.close();
  }

  // A phone and a tablet held sideways: the sheet lies beside the sky, not over its centre
  async function checkTargetInView() {
    title = 'atlas target beside the sheet';
    const page = await openRigPage(options, {
      scenario: 'target',
      changes: { optics: true },
      route: '/overview',
      simpleMode: false,
    });
    await page.evaluate(`${STORE('store')}.showSkyAtlas = true`);
    for (const size of ['844x390', '1024x768']) {
      await page.setViewport(ACTION_VIEWPORTS[size]);
      await page.waitFor(`!!document.querySelector('#atlas-search')`, 'the search');
      await page.evaluate(`(() => {
        const search = document.querySelector('#atlas-search');
        search.value = 'M31';
        search.dispatchEvent(new Event('input'));
      })()`);
      await page.waitFor(`!!document.querySelector('.celestia-atlas-result')`, 'the result');
      await page.evaluate(`document.querySelector('.celestia-atlas-result').click()`);
      await page.waitFor(`!!document.querySelector('.atlas-sheet')`, 'the target card');
      await page.evaluate(WAIT(500));
      const free = await page.evaluate(`(() => {
        const sky = document.querySelector('.celestia-atlas-viewer');
        const { left, top, width, height } = sky.getBoundingClientRect();
        return [-40, 0, 40].every((dx) =>
          sky.contains(document.elementFromPoint(left + width / 2 + dx, top + height / 2)));
      })()`);
      expect(free, `${size} nothing covers the middle of the sky`);
      await page.evaluate(`document.querySelector('.atlas-sheet [aria-label="Close"]').click()`);
      await page.evaluate(WAIT(300));
    }
    await page.close();
  }

  await checkNavigationEntry();
  await checkTargetInView();
  await checkFrameSize();
  await checkSaving();
  await checkChosenTarget();

  title = 'mount page';
  const page = await openRigPage(options, {
    scenario: 'target',
    changes: { optics: true },
    route: '/mount',
    simpleMode: false,
  });
  await page.setViewport(ACTION_VIEWPORTS['390x844']);
  await page.waitFor(`!!${CHOOSE_TARGET}`, 'the mount page');
  await page.evaluate(`Object.assign(${STORE('FramingStore')}, {
    RAangle: 83.822, DECangle: -5.391, rotationAngle: 25, selectedItem: { Name: 'M 42' },
    isMosaicMode: true, mosaicCols: 2, mosaicRows: 1, mosaicOverlap: 15,
  })`);
  await page.evaluate(`${CHOOSE_TARGET}.click()`);
  await page.waitFor(
    `/M ?42/.test(document.querySelector('.atlas-sheet')?.innerText)`,
    'the target'
  );
  await page.evaluate(WAIT(800));
  await page.evaluate(`document.querySelector('[data-testid="atlas-target-details"]').click()`);
  await page.evaluate(WAIT(200));
  const text = await page.evaluate(`document.querySelector('.celestia-atlas-container').innerText`);
  expect(/5:35:17/.test(text) && /-0?5:23:27/.test(text), 'the atlas shows its coordinates');
  expect(
    await page.evaluate(
      `(({ rotationAngle, isMosaicMode, mosaicCols, mosaicRows, mosaicOverlap }) =>
        rotationAngle === 25 && isMosaicMode && mosaicCols === 2 && mosaicRows === 1 && mosaicOverlap === 15
      )(${STORE('FramingStore')})`
    ),
    'rotation and mosaic come along'
  );
  await page.screenshot(path.join(screenshotDir, 'mount-to-atlas.png'));
  // On a phone the entry is in the "More" menu
  await page.evaluate(`document.querySelector('nav button[aria-haspopup="dialog"]').click()`);
  await page.waitFor(`!!document.querySelector('a[href="/mount"]')`, 'the entry of the page');
  await page.evaluate(`document.querySelector('a[href="/mount"]').click()`);
  await page.evaluate(WAIT(300));
  expect(
    await page.evaluate(`!${STORE('store')}.showSkyAtlas && location.pathname === '/mount'`),
    'tapping the entry of the page below leads back to it'
  );
  expect(page.exceptions.length === 0, `no exceptions (${page.exceptions})`);
  await page.close();

  checkNoCommands();
  rig.useScenario(null);
  return failures;
}
