<template>
  <Modal
    :show="showDialog"
    :zIndex="'z-dialog'"
    @close="handleClose"
    @restore="toggleMinimize"
    :closeOnBackdropClick="false"
    :disableClose="!canLeave || (isMinimized && runGoesOn)"
    :closeBusy="isLocked"
    :isMinimized="isMinimized"
    :bodyMaxHeight="isRunDialog ? 'max-h-[70vh] short:max-h-full' : undefined"
    :title="currentDialog?.Title || 'Dialog'"
  >
    <template #header>
      <div class="flex justify-between items-center w-full">
        <h2 class="text-xl font-bold text-white">
          {{ currentDialog?.Title || 'Dialog' }}
        </h2>
        <button
          @click="toggleMinimize"
          class="w-8 h-8 flex items-center justify-center hover:bg-surface-3 rounded transition-colors ml-2 text-content"
          :title="isMinimized ? 'Restore' : 'Minimize'"
        >
          <MinusIcon v-if="!isMinimized" class="w-5 h-5" />
          <Square2StackIcon v-else class="w-5 h-5" />
        </button>
      </div>
    </template>
    <template #body>
      <div
        v-show="!isMinimized"
        class="space-y-4"
        :class="{ 'w-full': isRunDialog || isTPPADialog }"
      >
        <!-- This window covers the stop button above the status bar. On top, so it is in view
             without scrolling. The centering has its own in place of its cancel button. -->
        <SlewStopBar
          v-if="slewStopVisible && !isPlateSolvingDialog"
          class="sticky top-0 z-10 bg-surface-1"
          :stopsSequence="slewStopEndsSequence"
          :stopping="slewStopping"
          @stop="stopSlew"
        />

        <!-- TPPA (Polar Alignment) Dialog -->
        <TppaPage v-if="isTPPADialog" inDialog @close="handleClose" />

        <!-- Slew with centering, or a plate solve of the sequence -->
        <CenteringDialog v-else-if="isPlateSolvingDialog" :run="centering" @close="handleClose" />

        <!-- Manual Rotator Dialog -->
        <ManualRotatorDialog v-else-if="isManualRotatorDialog" :dialog="currentDialog" />

        <!-- AutoFocus Dialog -->
        <AutoFocusDialog
          v-else-if="isAutoFocusDialog"
          @close="handleClose"
          @phase="autofocusPhase = $event"
        />

        <!-- Meridian Flip Dialog -->
        <MeridianFlipSignalRDialog
          v-else-if="isSignalRMeridianFlipDialog"
          :dialog="currentDialog"
        />
        <MeridianFlipDialog
          v-else-if="isMeridianFlipDialog"
          :dialog="currentDialog"
          :meridianFlipData="dialogStore.meridianFlipData"
        />

        <!-- Default Dialog -->
        <DefaultDialog v-else :dialog="currentDialog" />

        <!-- Buttons (responsiv: untereinander auf schmalen Bildschirmen, nebeneinander sonst) -->
        <div v-if="!isRunDialog" class="flex flex-col sm:flex-row gap-2 mt-6">
          <button
            v-for="(button, index) in visibleCommands"
            :key="index"
            @click="handleButtonClick(button)"
            :disabled="isLocked"
            class="tns-btn-secondary flex-1 px-4 py-3 rounded-lg font-medium transition-all"
          >
            {{ button.displayText }}
          </button>
        </div>
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { useAutofocusStore } from '@/store/autofocusStore';
import { useDialogStore } from '@/store/dialogStore';
import { apiStore } from '@/store/store';
import Modal from '@/components/helpers/Modal.vue';
import TppaPage from '@/components/tppa/TppaPage.vue';
import CenteringDialog from '@/components/dialogs/CenteringDialog.vue';
import ManualRotatorDialog from '@/components/dialogs/ManualRotatorDialog.vue';
import { isWpfRotatorContent } from '@/utils/manualRotatorContent';
import AutoFocusDialog from '@/components/dialogs/AutoFocusDialog.vue';
import MeridianFlipDialog from '@/components/dialogs/MeridianFlipDialog.vue';
import MeridianFlipSignalRDialog from '@/components/dialogs/MeridianFlipSignalRDialog.vue';
import DefaultDialog from '@/components/dialogs/DefaultDialog.vue';
import { MinusIcon, Square2StackIcon } from '@heroicons/vue/24/outline';
import SlewStopBar from '@/components/mount/SlewStopBar.vue';
import { useCenteringRun } from '@/composables/useCenteringRun';
import { useSimpleMode } from '@/composables/useSimpleMode';
import { useSlewStop } from '@/composables/useSlewStop';
import { useDialogTaps } from '@/composables/useDialogTaps';

const autofocusStore = useAutofocusStore();
const dialogStore = useDialogStore();
const store = apiStore();

const AUTOFOCUS_DIALOG_TYPES = [
  'NINA.Joko.Plugins.HocusFocus.AutoFocus.HocusFocusVM',
  'NINA.WPF.Base.ViewModel.AutoFocus.AutoFocusVM',
];

const { active: simpleModeActive } = useSimpleMode();
const {
  visible: slewStopVisible,
  stopsSequence: slewStopEndsSequence,
  stopping: slewStopping,
  stop: stopSlew,
} = useSlewStop();

// Which of NINA's open windows the app mirrors. Docked tool windows and notifications are not
// dialogs. In the simple mode NINA's autofocus window stays hidden: the start page and the
// cockpit show the curve themselves, and so does the focus page. Closing this window cancels an autofocus the app started,
// but not the plan's refocus - there the app would only show it as ended while it goes on.
function isMirroredDialog(dialog) {
  return (
    !dialog.ContentType?.includes('AvalonDock') &&
    !dialog.ContentType?.includes('FloatingWindowContentHost') &&
    dialog.WindowType !== 'NINA.Core.Utility.Notification.NotificationHostWindow' &&
    !(
      (simpleModeActive.value || autofocusStore.inlineViews > 0) &&
      AUTOFOCUS_DIALOG_TYPES.includes(dialog.ContentType)
    )
  );
}

const showDialog = computed(() => {
  if (!dialogStore.dialogs || dialogStore.dialogs.length === 0) return false;
  return dialogStore.dialogs.some(isMirroredDialog);
});

const currentDialog = computed(() => {
  if (!dialogStore.dialogs || dialogStore.dialogs.length === 0) return null;

  // The newest mirrored window
  for (let i = dialogStore.dialogs.length - 1; i >= 0; i--) {
    const dialog = dialogStore.dialogs[i];
    if (isMirroredDialog(dialog)) {
      return dialog;
    }
  }

  // Kein Dialog gefunden
  return null;
});

// TPPA (Polar Alignment) Dialog Detection
const isTPPADialog = computed(() => {
  return currentDialog.value?.ContentType === 'NINA.Plugins.PolarAlignment.TPAPAVM';
});

// PlateSolving Dialog Detection
const isPlateSolvingDialog = computed(() => {
  return currentDialog.value?.ContentType === 'NINA.WPF.Base.ViewModel.PlateSolvingStatusVM';
});

// Here and not in the window's content, which is gone while the window is minimized
const centering = reactive(
  useCenteringRun(computed(() => (isPlateSolvingDialog.value ? currentDialog.value : null)))
);
const { isAnswered, tap } = useDialogTaps(currentDialog);

// Closing the plate solving window also stops the slew, and that must always be possible.
const isLocked = computed(() => isAnswered.value && !isPlateSolvingDialog.value);

// Without a way out there is no X. On plate solving and autofocus it does more than closing.
const canLeave = computed(() => {
  const { canClose, buttons } = currentDialog.value?.v3 ?? { canClose: true };
  return (
    canClose ||
    buttons.length === 1 ||
    isPlateSolvingDialog.value ||
    AUTOFOCUS_DIALOG_TYPES.includes(currentDialog.value.ContentType)
  );
});

// The components for PINS also show what v3 delivers, on NINA too (oldShapes.js).
const hasSignalRShape = computed(() => store.isPINS || Boolean(currentDialog.value?.v3));

// Manual Rotator Dialog Detection
const isManualRotatorDialog = computed(() => {
  return currentDialog.value?.ContentType === 'NINA.Equipment.Equipment.MyRotator.ManualRotator';
});

// SignalR rotator dialog (PINS, no Text1-Text9): its "cancel" button is labelled "ok".
// ManualRotatorDialog itself handles both content shapes.
const isSignalRRotatorDialog = computed(() => {
  if (!isManualRotatorDialog.value) return false;
  return store.isPINS && !isWpfRotatorContent(currentDialog.value?.Content);
});

// AutoFocus Dialog Detection
const isAutoFocusDialog = computed(() => {
  return AUTOFOCUS_DIALOG_TYPES.includes(currentDialog.value?.ContentType);
});

// Whoever leaves the focus page during a run has seen it: only the small button follows. The next
// run opens its window again.
watch(
  () => autofocusStore.inlineViews > 0,
  (inline) => {
    if (!inline && isAutoFocusDialog.value) dialogStore.minimizeDialog(dialogId.value);
  }
);
watch(isAutoFocusDialog, (open) => {
  if (!open) AUTOFOCUS_DIALOG_TYPES.forEach((type) => dialogStore.restoreDialog(type));
});

const autofocusPhase = ref('running');
// Windows that show a run with its progress and bring their own buttons
const isRunDialog = computed(() => isAutoFocusDialog.value || isPlateSolvingDialog.value);
const runGoesOn = computed(
  () =>
    (isAutoFocusDialog.value && autofocusPhase.value === 'running') ||
    (isPlateSolvingDialog.value && centering.phase === 'running')
);

// Meridian Flip Dialog Detection
const isMeridianFlipDialog = computed(() => {
  return currentDialog.value?.ContentType === 'NINA.WPF.Base.ViewModel.MeridianFlipVM';
});

// Check if using SignalR (for choosing correct meridian flip component)
const isSignalRMeridianFlipDialog = computed(
  () => isMeridianFlipDialog.value && hasSignalRShape.value
);

// Filtere PART_* und UnnamedButton Commands heraus
const realCommands = computed(() =>
  (currentDialog.value?.AvailableCommands ?? [])
    .filter((cmd) => !cmd.startsWith('PART_') && cmd !== 'UnnamedButton')
    .map((text) => ({ text }))
);

const visibleCommands = computed(() => {
  // v3 names its buttons by id and delivers only real ones
  const buttons = currentDialog.value?.v3?.buttons ?? realCommands.value;
  return buttons.map((button) => {
    // Map display text: show "ok" for "cancel" on SignalR rotator dialogs
    const isOk = isSignalRRotatorDialog.value && button.text.toLowerCase() === 'cancel';
    return { ...button, displayText: isOk ? 'ok' : button.text };
  });
});

// Dialog ID for minimize state tracking
const dialogId = computed(() => {
  return currentDialog.value?.ContentType || currentDialog.value?.Title || 'dialog';
});

// Check if dialog is minimized
const isMinimized = computed(() => {
  return dialogStore.isDialogMinimized(dialogId.value);
});

// Toggle minimize state
function toggleMinimize() {
  dialogStore.toggleMinimizedDialog(dialogId.value);
}

async function handleButtonClick(button) {
  const dialog = currentDialog.value;
  // Answered elsewhere in this moment
  if (!dialog) return;
  console.log('Clicking button:', button.text, 'Window Title:', dialog.Title);

  if (dialog.v3) await tap(() => dialogStore.pressButton(dialog, button));
  else await dialogStore.pressButton(dialog, button);
}

async function handleClose() {
  // Closing the window must not end a run by accident, the window has a button for that
  if (runGoesOn.value) {
    toggleMinimize();
    return;
  }

  const dialog = currentDialog.value;
  if (dialog?.v3) {
    await tap(() => dialogStore.closeV3Dialog(dialog, { stop: false }));
    return;
  }

  // The run is over, only N.I.N.A.'s window is left
  if (isPlateSolvingDialog.value) {
    await dialogStore.dismissPlateSolvingDialog();
    return;
  }

  // Handle AutoFocus Dialog - centralized cleanup
  if (isAutoFocusDialog.value) {
    await dialogStore.closeAutoFocusDialog({ stop: false });
    return;
  }

  // Handle Manual Rotator Dialog - centralized cleanup
  if (isManualRotatorDialog.value) {
    await dialogStore.closeManualRotatorDialog();
    return;
  }

  // Handle Meridian Flip Dialog - centralized cleanup
  if (isMeridianFlipDialog.value) {
    await dialogStore.closeMeridianFlipDialog();
    return;
  }

  // Handle TPPA Dialog - centralized cleanup (no special cleanup needed)
  if (isTPPADialog.value) {
    await dialogStore.closeDialog(currentDialog.value?.ContentType);
    return;
  }

  // Default close logic for any other dialogs
  const windowTitle = currentDialog.value?.Title;

  // If exactly one real button exists, click it
  if (realCommands.value.length === 1) {
    const buttonName = realCommands.value[0].text;
    console.log('Closing dialog with single button:', buttonName, 'Window Title:', windowTitle);
    await dialogStore.clickButton(buttonName, windowTitle);
  } else {
    // Otherwise use PART_CloseButton (default)
    console.log('Closing dialog with PART_CloseButton, Window Title:', windowTitle);
    await dialogStore.clickButton('PART_CloseButton', windowTitle);
  }
}
</script>
