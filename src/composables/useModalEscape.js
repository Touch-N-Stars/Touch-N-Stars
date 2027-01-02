import { onBeforeUnmount, watch } from 'vue';
import { addBackHandler } from '@/composables/useBackButton';

const TEXT_ENTRY =
  'input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable]';

// Overlay element -> dismiss callback of every Modal currently on screen.
const openModals = new Map();
let removeBackHandler = null;

// Ask the browser what is on top instead of keeping a stack: the number picker, the setup
// wizard and the screen lock are overlays too, and teleported Modals of equal z-index paint
// in mount order, not in the order they were opened.
export function isOnTop(element) {
  return Boolean(
    element?.contains(document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2))
  );
}

// If anything else covers the screen, no Modal is dismissed.
function topModalDismiss() {
  for (const [overlay, dismiss] of openModals) if (isOnTop(overlay)) return dismiss;
  return null;
}

// For the Android back button, which has no key event. Returns whether a Modal was on top; one
// that must not be closed by a backdrop tap stays open, but it still was the one addressed.
export function dismissTopModal() {
  const dismiss = topModalDismiss();
  dismiss?.();
  return dismiss !== null;
}

function onKeydown(event) {
  if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return;
  // Inline rename fields and native dropdowns use Escape for their own cancel.
  if (event.target.closest?.(TEXT_ENTRY)) return;

  // Deferred past this event: closing can unmount moveAxis, whose own Escape listener on
  // window has to send the mount stop first. Do not stop propagation here for the same
  // reason.
  const dismiss = topModalDismiss();
  if (dismiss) setTimeout(dismiss);
}

function release(overlay) {
  openModals.delete(overlay);
  if (openModals.size > 0) return;
  document.removeEventListener('keydown', onKeydown);
  removeBackHandler?.();
  removeBackHandler = null;
}

// Calls dismiss on Escape and on the Android back button while the overlay ref holds an element and that overlay is on top.
export function useModalEscape(overlay, dismiss) {
  watch(overlay, (element, previous) => {
    if (previous) release(previous);
    if (element) {
      openModals.set(element, dismiss);
      document.addEventListener('keydown', onKeydown);
      removeBackHandler ??= addBackHandler(dismissTopModal);
    }
  });

  onBeforeUnmount(() => {
    if (overlay.value) release(overlay.value);
  });
}
