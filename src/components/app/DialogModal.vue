<template>
  <Modal
    :show="showDialog"
    :zIndex="'z-dialog'"
    @close="handleClose"
    @restore="toggleMinimize"
    :closeOnBackdropClick="false"
    :disableClose="!canLeave"
    :closeBusy="isLocked"
    :isMinimized="isMinimized"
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
      <div v-show="!isMinimized" class="space-y-4">
        <!-- This window covers the stop button above the status bar. On top, so it is in view
             without scrolling. -->
        <SlewStopBar
          v-if="slewStopVisible"
          class="sticky top-0 z-10 bg-surface-1"
          :stopsSequence="slewStopEndsSequence"
          :stopping="slewStopping"
          @stop="stopSlewAndDismiss"
        />

        <!-- TPPA (Polar Alignment) Dialog -->
        <TppaPage v-if="isTPPADialog" @close="handleClose" />

        <!-- PlateSolving Status Dialog -->
        <PlateSolvingSignalRDialog
          v-else-if="isSignalRPlateSolvingDialog"
          :dialog="currentDialog"
        />
        <PlateSolvingDialog
          v-else-if="isPlateSolvingDialog"
          :dialog="currentDialog"
          :slewAndCenterData="dialogStore.slewAndCenterData"
        />

        <!-- Manual Rotator Dialog -->
        <ManualRotatorDialog v-else-if="isManualRotatorDialog" :dialog="currentDialog" />

        <!-- AutoFocus Dialog -->
        <AutoFocusDialog v-else-if="isAutoFocusDialog" />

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
        <div v-if="!isAutoFocusDialog" class="flex flex-col sm:flex-row gap-2 mt-6">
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
import { computed } from 'vue';
import { useDialogStore } from '@/store/dialogStore';
import { apiStore } from '@/store/store';
import Modal from '@/components/helpers/Modal.vue';
import TppaPage from '@/components/tppa/TppaPage.vue';
import PlateSolvingDialog from '@/components/dialogs/PlateSolvingDialog.vue';
import PlateSolvingSignalRDialog from '@/components/dialogs/PlateSolvingSignalRDialog.vue';
import ManualRotatorDialog from '@/components/dialogs/ManualRotatorDialog.vue';
import { isWpfRotatorContent } from '@/utils/manualRotatorContent';
import AutoFocusDialog from '@/components/dialogs/AutoFocusDialog.vue';
import MeridianFlipDialog from '@/components/dialogs/MeridianFlipDialog.vue';
import MeridianFlipSignalRDialog from '@/components/dialogs/MeridianFlipSignalRDialog.vue';
import DefaultDialog from '@/components/dialogs/DefaultDialog.vue';
import { MinusIcon, Square2StackIcon } from '@heroicons/vue/24/outline';
import SlewStopBar from '@/components/mount/SlewStopBar.vue';
import { useSimpleMode } from '@/composables/useSimpleMode';
import { useSlewStop } from '@/composables/useSlewStop';
import { useDialogTaps } from '@/composables/useDialogTaps';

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

// NINA takes several seconds to close its plate solving window after the stop.
async function stopSlewAndDismiss() {
  const seen = isPlateSolvingDialog.value ? currentDialog.value : undefined;
  if ((await stopSlew()) && isPlateSolvingDialog.value) {
    await dialogStore.dismissPlateSolvingDialog(seen);
  }
}

// Which of NINA's open windows the app mirrors. Docked tool windows and notifications are not
// dialogs. In the simple mode NINA's autofocus window stays hidden: the start page and the
// cockpit show the curve themselves. Closing this window cancels an autofocus the app started,
// but not the plan's refocus - there the app would only show it as ended while it goes on.
function isMirroredDialog(dialog) {
  return (
    !dialog.ContentType?.includes('AvalonDock') &&
    !dialog.ContentType?.includes('FloatingWindowContentHost') &&
    dialog.WindowType !== 'NINA.Core.Utility.Notification.NotificationHostWindow' &&
    !(simpleModeActive.value && AUTOFOCUS_DIALOG_TYPES.includes(dialog.ContentType))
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

// Check if using SignalR (for choosing correct plate solving component)
const isSignalRPlateSolvingDialog = computed(
  () => isPlateSolvingDialog.value && hasSignalRShape.value
);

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

  // If clicking Cancel on Plate Solving dialog, use centralized cleanup
  const isCancel = button.isCancel || button.text.toLowerCase().includes('cancel');
  if (isPlateSolvingDialog.value && isCancel) {
    console.log('Cancel button clicked on Plate Solving dialog - triggering cleanup');
    await handleClose();
    return;
  }

  if (dialog.v3) await tap(() => dialogStore.pressButton(dialog, button));
  else await dialogStore.pressButton(dialog, button);
}

async function handleClose() {
  const dialog = currentDialog.value;
  if (dialog?.v3) {
    const isStop = isPlateSolvingDialog.value;
    const isTaken = await tap(() => dialogStore.closeV3Dialog(dialog));
    if (!isTaken && isStop) await dialogStore.stopSlewOfPlateSolving();
    return;
  }

  // Handle Plate Solving Dialog - centralized cleanup
  if (isPlateSolvingDialog.value) {
    await dialogStore.closePlateSolvingDialog();
    return;
  }

  // Handle AutoFocus Dialog - centralized cleanup
  if (isAutoFocusDialog.value) {
    await dialogStore.closeAutoFocusDialog();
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
