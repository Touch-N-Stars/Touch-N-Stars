import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useToastStore } = await import('@/store/toastStore');
const {
  autofocusStartRefusal,
  autofocusStopRefusal,
  describeFailureEvent,
  isBackendRefusal,
  reportBackendRefusal,
} = await import('@/utils/backendErrors');

test('a park failure event raises an error toast that stays until dismissed', async () => {
  freshPinia();
  const toastStore = useToastStore();

  await apiStore().handleWebSocketMessage({
    Response: { Event: 'MOUNT-PARK-FAILED', Error: 'Mount did not reach park' },
  });

  assert.equal(toastStore.newMessage, true);
  assert.equal(toastStore.type, 'error');
  assert.equal(toastStore.title, 'Parking failed');
  assert.equal(toastStore.message, 'Mount did not reach park');
  assert.equal(toastStore.autoClose, false);
});

test('only the listed background failures map to a toast', () => {
  assert.equal(describeFailureEvent({ Event: 'PLATESOLVE-FAILED' }), null);
  assert.equal(describeFailureEvent({ Event: 'MOUNT-PARKED' }), null);
  assert.deepEqual(describeFailureEvent({ Event: 'FOCUSER-MOVE-FAILED' }), {
    titleKey: 'components.backendErrors.focuserMove',
    persistent: false,
  });
});

test('a slew or centering that fails without waitForResult maps to a toast', () => {
  assert.equal(
    describeFailureEvent({ Event: 'MOUNT-SLEW-FAILED' }).titleKey,
    'components.backendErrors.mountSlew'
  );
  assert.equal(
    describeFailureEvent({ Event: 'MOUNT-CENTER-FAILED' }).titleKey,
    'components.backendErrors.mountCenter'
  );
});

test('the dome shutter failure names the direction', () => {
  assert.equal(
    describeFailureEvent({ Event: 'DOME-SHUTTER-FAILED', Action: 'closing' }).titleKey,
    'components.backendErrors.domeClose'
  );
  assert.equal(
    describeFailureEvent({ Event: 'DOME-SHUTTER-FAILED' }).titleKey,
    'components.backendErrors.domeShutter'
  );
});

test('a request canceled on resume is no refusal', () => {
  assert.equal(isBackendRefusal({ Success: false, StatusCode: 499 }), false);
  assert.equal(isBackendRefusal({ Success: true }), false);
  assert.equal(isBackendRefusal(undefined), false);
  assert.equal(isBackendRefusal({ Success: false, StatusCode: 409, Error: 'busy' }), true);
});

test('reportBackendRefusal toasts the server reason', () => {
  freshPinia();
  const toastStore = useToastStore();
  const refused = reportBackendRefusal(
    { Success: false, StatusCode: 409, Error: 'Camera is exposing' },
    'components.backendErrors.binning'
  );
  assert.equal(refused, true);
  assert.equal(toastStore.title, 'Binning could not be changed');
  assert.equal(toastStore.message, 'Camera is exposing');
});

test('a reason inside Response is shown, as the PHD2 routes of the plugin send it', () => {
  freshPinia();
  const refused = {
    Success: false,
    StatusCode: 400,
    Response: { GuidingStopped: false, Error: 'PHD2 is not connected' },
  };
  assert.equal(reportBackendRefusal(refused, 'components.backendErrors.guidingStop'), true);
  assert.equal(useToastStore().title, 'Guiding could not be stopped');
  assert.equal(useToastStore().message, 'PHD2 is not connected');
});

test('the plugin autofocus start refusal is read from its message', () => {
  assert.equal(autofocusStartRefusal({ message: 'Autofokus gestartet' }), null);
  assert.equal(
    autofocusStartRefusal({
      message: 'Fehler beim Starten des Autofokus: Autofocus already running',
    }),
    'Autofocus already running'
  );
  assert.equal(
    autofocusStartRefusal({ Success: false, StatusCode: 500, Error: 'GET request failed' }),
    'GET request failed'
  );
  // Current plugins flag the refusal themselves, whatever the message says
  assert.equal(
    autofocusStartRefusal({
      message: 'Fehler beim Starten des Autofokus: Autofocus already running',
      Success: false,
      Error: 'Autofocus already running',
    }),
    'Autofocus already running'
  );
  assert.equal(autofocusStartRefusal({ message: 'Autofokus gestartet', Success: true }), null);
});

test('a refused autofocus cancel is told apart from a stopped one', () => {
  assert.equal(autofocusStopRefusal({ message: 'Autofokus gestoppt' }), null);
  assert.equal(
    autofocusStopRefusal({ message: 'Fehler beim Stoppen des Autofokus: Focuser not connected' }),
    'Focuser not connected'
  );
  assert.equal(
    autofocusStopRefusal({ Success: false, StatusCode: 500, Error: 'GET request failed' }),
    'GET request failed'
  );
});
