<template>
  <!-- isolate: the overlays in here stay below dialogs and the "More" menu -->
  <div class="relative isolate" :class="{ compact: compact || stacked, stacked }">
    <!-- Own positioning context for the parked overlay, so it covers the direction pad
         only and leaves the slew rate control below it usable. -->
    <div class="relative">
      <div
        class="grid grid-cols-3 gap-2 sm:gap-4 p-2 sm:p-4 place-items-center w-48 sm:w-64 mx-auto move-axis-grid"
      >
        <!-- Obere Reihe (Nord) -->
        <div></div>
        <button
          :disabled="
            store.mountIsParked || !store.mountInfo?.Connected || !mountStore.wsIsConnected
          "
          type="button"
          :aria-label="$t('luckycapture.mountNorth')"
          @keydown="handleKeyDown($event, 'north')"
          @keyup="handleKeyUp"
          @mousedown="sendCommand('north')"
          @mouseup="sendStop"
          @mouseleave="sendStop"
          @touchstart.prevent="handleTouchStart('north', $event)"
          @touchend.prevent="handleTouchEnd"
          @touchcancel.prevent="handleTouchEnd"
          @blur="handleBlur('north')"
          @contextmenu.prevent
          class="btn"
          :class="buttonClass('north')"
        >
          <ArrowUpCircleIcon
            :class="mountStore.lastDirection === 'north' ? 'text-status-ok' : 'text-content-muted'"
            class="w-8 h-8 sm:w-12 sm:h-12 move-axis-icon"
          />
        </button>
        <div></div>

        <!-- Mittlere Reihe (West, Stop, Ost) -->
        <button
          :disabled="
            store.mountIsParked || !store.mountInfo?.Connected || !mountStore.wsIsConnected
          "
          type="button"
          :aria-label="$t('luckycapture.mountWest')"
          @keydown="handleKeyDown($event, 'west')"
          @keyup="handleKeyUp"
          @mousedown="sendCommand('west')"
          @mouseup="sendStop"
          @mouseleave="sendStop"
          @touchstart.prevent="handleTouchStart('west', $event)"
          @touchend.prevent="handleTouchEnd"
          @touchcancel.prevent="handleTouchEnd"
          @blur="handleBlur('west')"
          @contextmenu.prevent
          class="btn"
          :class="buttonClass('west')"
        >
          <ArrowLeftCircleIcon
            :class="mountStore.lastDirection === 'west' ? 'text-status-ok' : 'text-content-muted'"
            class="w-8 h-8 sm:w-12 sm:h-12 move-axis-icon"
          />
        </button>
        <!-- Deliberately not disabled while parked: an emergency stop must always get through. -->
        <button
          type="button"
          @click="sendStop(true)"
          :aria-label="$t('luckycapture.mountStop')"
          class="btn btn-stop"
          :disabled="!mountStore.wsIsConnected"
        >
          <StopCircleIcon
            class="w-8 h-8 sm:w-12 sm:h-12 move-axis-icon"
            :class="mountStore.lastDirection === '' ? 'text-status-danger' : 'text-content-muted'"
          />
        </button>
        <button
          :disabled="
            store.mountIsParked || !store.mountInfo?.Connected || !mountStore.wsIsConnected
          "
          type="button"
          :aria-label="$t('luckycapture.mountEast')"
          @keydown="handleKeyDown($event, 'east')"
          @keyup="handleKeyUp"
          @mousedown="sendCommand('east')"
          @mouseup="sendStop"
          @mouseleave="sendStop"
          @touchstart.prevent="handleTouchStart('east', $event)"
          @touchend.prevent="handleTouchEnd"
          @touchcancel.prevent="handleTouchEnd"
          @blur="handleBlur('east')"
          @contextmenu.prevent
          class="btn"
          :class="buttonClass('east')"
        >
          <ArrowRightCircleIcon
            :class="mountStore.lastDirection === 'east' ? 'text-status-ok' : 'text-content-muted'"
            class="w-8 h-8 sm:w-12 sm:h-12 move-axis-icon"
          />
        </button>

        <!-- Untere Reihe (Süd) -->
        <div></div>
        <button
          :disabled="
            store.mountIsParked || !store.mountInfo?.Connected || !mountStore.wsIsConnected
          "
          type="button"
          :aria-label="$t('luckycapture.mountSouth')"
          @keydown="handleKeyDown($event, 'south')"
          @keyup="handleKeyUp"
          @mousedown="sendCommand('south')"
          @mouseup="sendStop"
          @mouseleave="sendStop"
          @touchstart.prevent="handleTouchStart('south', $event)"
          @touchend.prevent="handleTouchEnd"
          @touchcancel.prevent="handleTouchEnd"
          @blur="handleBlur('south')"
          @contextmenu.prevent
          class="btn"
          :class="buttonClass('south')"
        >
          <ArrowDownCircleIcon
            :class="mountStore.lastDirection === 'south' ? 'text-status-ok' : 'text-content-muted'"
            class="w-8 h-8 sm:w-12 sm:h-12 move-axis-icon"
          />
        </button>
      </div>
      <!-- Parked Overlay. Only while the socket is up, so it never competes with the
           connecting overlay below, which keeps its z-50 precedence on the outer container. -->
      <div
        v-if="store.mountIsParked && mountStore.wsIsConnected"
        class="absolute inset-0 bg-surface-1/70 backdrop-blur-sm flex items-center justify-center rounded-xl z-40 pointer-events-none"
      >
        <!-- The backdrop stays click-through so the always-enabled stop button below it
             keeps working; the direction buttons underneath are disabled anyway. -->
        <div class="flex flex-col items-center gap-2 text-center px-3 pointer-events-auto">
          <LockClosedIcon class="w-7 h-7 text-status-warn" />
          <p class="text-sm text-content">{{ $t('components.mount.control.parkedShort') }}</p>
          <p class="text-xs text-content-faint">
            {{ $t('components.mount.control.parkedHint') }}
          </p>
          <!-- w-auto! overrides the w-full from the tns-btn base, which would stretch the
               button across the whole pad. -->
          <ButtonUnpark v-if="!hideUnpark" class="w-auto! px-4! py-1.5! text-xs! mt-1" />
        </div>
      </div>
    </div>
    <div
      class="flex flex-col bg-surface-1/80 w-full border border-line-strong p-1 sm:p-2 mt-1 rounded-xl gap-1"
    >
      <SetSlewRate v-if="!store.isPINS" />
      <setSlewRatePins v-else />
    </div>
    <p v-if="commandError" class="command-error" role="alert">{{ commandError }}</p>
    <!-- Loading Overlay -->
    <div
      v-if="!mountStore.wsIsConnected"
      class="absolute inset-0 bg-surface-1/70 backdrop-blur-sm flex items-center justify-center rounded-xl z-50"
    >
      <div class="flex flex-col items-center space-y-3">
        <!-- Spinner -->
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
        <p class="text-content text-sm">{{ $t('luckycapture.mountConnecting') }}</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { mountControl } from '@/services/rig/rigConnections';
import { rigErrorText } from '@/services/rig/errorTexts';
import { useMountStore } from '@/store/mountStore';
import { useKeepAwakeAfter } from '@/composables/useKeepAwake';
import SetSlewRate from './settings/setSlewRate.vue';
import setSlewRatePins from './setSlewRatePins.vue';
import ButtonUnpark from '@/components/mount/ButtonUnpark.vue';
import {
  ArrowRightCircleIcon,
  ArrowLeftCircleIcon,
  ArrowDownCircleIcon,
  ArrowUpCircleIcon,
  StopCircleIcon,
  LockClosedIcon,
} from '@heroicons/vue/24/outline';
import { apiStore } from '@/store/store';

const props = defineProps({
  compact: Boolean,
  // The small pad with the slew rate below instead of beside it, for a narrow column
  stacked: Boolean,
  // Directions to point out to the user, e.g. ['east', 'south'] for a guided move.
  highlight: { type: Array, default: () => [] },
  // The page has its own Unpark button in view
  hideUnpark: { type: Boolean, default: false },
});

function buttonClass(direction) {
  if (mountStore.lastDirection === direction) return 'glow-green';
  return props.highlight.includes(direction) ? 'highlight-move' : '';
}
const { t } = useI18n();
const commandError = ref('');
const mountStore = useMountStore();
const store = apiStore();
// Between two moves the user looks through the eyepiece or at the telescope
const keepAwake = useKeepAwakeAfter(5 * 60 * 1000);
// The pointer that went down last, and the one that holds the press; null for the keyboard
let lastPointer = null;
let pressPointer = null;

const sendCommand = (direction) => {
  if (!mountControl.move(direction)) return;
  pressPointer = lastPointer;
  commandError.value = '';
  keepAwake();
};

// Spezielle Touch-Handler für Android
const handleTouchStart = (direction, event) => {
  console.log('handleTouchStart:', direction);

  // Verhindere alle Standard-Browser-Aktionen
  event.preventDefault();
  event.stopPropagation();

  // Entferne jegliche Text-Selektion
  if (window.getSelection) {
    window.getSelection().removeAllRanges();
  }

  // Starte Bewegung
  sendCommand(direction);
};

const handleTouchEnd = (event) => {
  console.log('handleTouchEnd');

  // Verhindere alle Standard-Browser-Aktionen
  event.preventDefault();
  event.stopPropagation();

  // Stoppe Bewegung
  sendStop();
};

// Only true is the stop button; as an event handler it gets the event.
const sendStop = (force = false) => {
  if (force === true) mountControl.stop();
  else mountControl.release();
};

// Pressing another button moves the focus there after the new press has begun: the button left behind
// may only end a press of its own.
const handleBlur = (direction) => {
  if (mountStore.lastDirection === direction) sendStop();
};

function handleKeyDown(event, direction) {
  if (![' ', 'Enter'].includes(event.key)) return;
  event.preventDefault();
  if (event.repeat) return;
  lastPointer = null;
  sendCommand(direction);
}
function handleKeyUp(event) {
  if (![' ', 'Enter'].includes(event.key)) return;
  event.preventDefault();
  sendStop();
}
const handleGlobalStop = () => sendStop();
const handleEscape = (event) => {
  if (event.key === 'Escape' && !event.repeat) mountControl.escape();
};
const handlePointerDown = (event) => {
  lastPointer = event.pointerId;
};
const handlePointerCancel = (event) => {
  if (event.pointerId === pressPointer) sendStop();
};
watch(
  () => [store.mountInfo?.Connected, store.mountIsParked, mountStore.wsIsConnected],
  () => {
    if (!store.mountInfo?.Connected || store.mountIsParked || !mountStore.wsIsConnected) sendStop();
  }
);

onMounted(() => {
  mountControl.setErrorCallback((error) => {
    commandError.value = rigErrorText(error) || t('luckycapture.mountCommandFailed');
  });
  mountControl.connect().catch(() => {});

  // Globaler Event-Listener für Sicherheit
  document.addEventListener('visibilitychange', handleGlobalStop);
  window.addEventListener('blur', handleGlobalStop);
  window.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('pointercancel', handlePointerCancel);
  window.addEventListener('pagehide', handleGlobalStop);
  window.addEventListener('keydown', handleEscape);
});

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', handleGlobalStop);
  window.removeEventListener('blur', handleGlobalStop);
  window.removeEventListener('pointerdown', handlePointerDown);
  window.removeEventListener('pointercancel', handlePointerCancel);
  window.removeEventListener('pagehide', handleGlobalStop);
  window.removeEventListener('keydown', handleEscape);
  // Sicherheits-Stop beim Unmount
  sendStop();
  mountControl.setErrorCallback(null);
  mountControl.disconnect();
});
</script>

<style scoped>
.command-error {
  grid-column: 1 / -1;
  color: #ffb4aa;
  overflow-wrap: anywhere;
}

.highlight-move {
  box-shadow: 0 0 0 3px var(--color-status-warn);
  animation: highlight-pulse 1.2s ease-in-out infinite;
}

@keyframes highlight-pulse {
  50% {
    /* --color-status-warn at 40%; color-mix() needs iOS 16.2, the app targets iOS 15 */
    box-shadow: 0 0 0 6px rgb(251 191 36 / 0.4);
  }
}

.compact {
  display: grid;
  grid-template-columns: 156px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
}
.compact.stacked {
  grid-template-columns: minmax(0, 1fr);
}
.compact .move-axis-grid {
  width: 156px;
  gap: 4px;
  padding: 0;
}
.compact .btn {
  min-width: 48px;
  min-height: 48px;
  padding: 6px;
  box-shadow: none;
}
.compact .move-axis-icon {
  width: 32px;
  height: 32px;
}
.btn:focus-visible {
  outline: 3px solid #22d3ee;
  outline-offset: 2px;
}

.move-axis-grid {
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}

.btn {
  border-radius: 1rem;
  background-color: #334155;
  padding: 0.5rem;
  box-shadow: 0 2px 15px black;
  border: 1px solid #0a0a0a;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
  min-width: 3rem;
  min-height: 3rem;
}

@media (min-width: 640px) {
  .btn {
    padding: 0.75rem;
    min-width: 4rem;
    min-height: 4rem;
  }
}

/* Landscape-Modus Anpassungen */
@media screen and (orientation: landscape) {
  .move-axis-grid {
    width: 12rem; /* w-48 */
    gap: 0.5rem;
    padding: 0.5rem;
  }

  .move-axis-icon {
    width: 2rem; /* w-8 */
    height: 2rem; /* h-8 */
  }

  .btn {
    padding: 0.375rem;
    min-width: 2.5rem;
    min-height: 2.5rem;
  }
}
.glow-green {
  box-shadow: 0 0 10px #00ff00;
}
.glow-red {
  box-shadow: 0 0 10px rgb(255, 0, 0); /* Roter Schein */
}
</style>
