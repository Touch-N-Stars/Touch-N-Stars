import { onBeforeUnmount, watch } from 'vue';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';

// One native listener for the whole app: with several, each of them hears every press, and one
// press closes the image and the sheet below it.
const handlers = [];
let nativeListener = null;

function onPress() {
  // The one opened last goes first. A handler returns false to pass the press on.
  for (const handler of [...handlers].reverse()) if (handler() !== false) return;
}

function sync() {
  if (handlers.length > 0) {
    // A registered listener replaces Capacitor's default, which leaves the page below.
    if (Capacitor.getPlatform() === 'android') {
      nativeListener ??= CapacitorApp.addListener('backButton', onPress);
    }
    return;
  }
  nativeListener?.then((handle) => handle.remove());
  nativeListener = null;
}

/** Calls handler on the Android back button until the returned function is called. */
export function addBackHandler(handler) {
  handlers.push(handler);
  sync();
  return () => {
    const index = handlers.indexOf(handler);
    if (index !== -1) handlers.splice(index, 1);
    sync();
  };
}

/** Calls handler on the Android back button while active. Modal does this by itself. */
export function useBackButton(active, handler) {
  let remove = null;
  function listen(on) {
    if (on) {
      remove ??= addBackHandler(handler);
      return;
    }
    remove?.();
    remove = null;
  }
  watch(active, listen, { immediate: true });
  onBeforeUnmount(() => listen(false));
}
