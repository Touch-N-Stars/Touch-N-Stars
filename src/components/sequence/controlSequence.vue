<template>
  <!-- A solid strip behind the buttons: without it the plan scrolled through the gaps between
       them and half-covered lines ("This sequence has no targets yet") were hard to read. -->
  <div
    ref="stripRef"
    data-sequence-controls
    :class="[
      'fixed flex gap-1.5 z-10 transition-[bottom] duration-300 p-1.5 rounded-card bg-ground/90 backdrop-blur-sm shadow-lg',
      isLandscape ? 'left-(--nav-offset) w-86' : 'left-3 right-3 max-w-md',
    ]"
    style="bottom: calc(var(--above-statusbar) + var(--status-panel-height))"
  >
    <!-- One row of four: what the night needs. Everything else sits behind "More". -->
    <template v-if="sequenceStore.sequenceRunning">
      <button
        type="button"
        class="tns-btn-secondary"
        :class="STRIP_BUTTON"
        @click="sequenceStore.stopSequence()"
      >
        <PauseIcon class="h-6 w-6 shrink-0" />
        <span :class="STRIP_LABEL">{{ $t('components.sequence.pauseSequence') }}</span>
      </button>
      <button
        type="button"
        class="tns-btn-secondary"
        :class="STRIP_BUTTON"
        :title="$t('components.sequence.skipCurrentItem')"
        @click="skipCurrentItem"
      >
        <ForwardIcon class="h-6 w-6 shrink-0" />
        <span :class="STRIP_LABEL">{{ $t('components.sequence.skipShort') }}</span>
      </button>
    </template>
    <template v-else>
      <button
        type="button"
        class="tns-btn-primary"
        :class="STRIP_BUTTON"
        :disabled="starting"
        :aria-busy="starting"
        @click="startSequence"
      >
        <Spinner v-if="starting" size="sm" class="m-1" />
        <PlayIcon v-else class="h-6 w-6 shrink-0" />
        <span :class="STRIP_LABEL">{{ seqT('startSequence') }}</span>
      </button>
      <button
        v-if="store.sequenceEditorAvailable"
        type="button"
        class="tns-btn-secondary"
        :class="STRIP_BUTTON"
        :title="seqT('manageSequences')"
        @click="openFileManager"
      >
        <FolderOpenIcon class="h-6 w-6 shrink-0" />
        <span :class="STRIP_LABEL">{{ $t('components.sequence.filesShort') }}</span>
      </button>
    </template>

    <button
      type="button"
      :class="[
        STRIP_BUTTON,
        sequenceStore.sequenceControlsLocked ? 'tns-btn-danger' : 'tns-btn-secondary border-accent',
      ]"
      @click="toggleControlsLock"
    >
      <LockClosedIcon v-if="sequenceStore.sequenceControlsLocked" class="h-6 w-6 shrink-0" />
      <LockOpenIcon v-else class="h-6 w-6 shrink-0" />
      <span :class="STRIP_LABEL">{{
        sequenceStore.sequenceControlsLocked
          ? $t('components.sequence.unlockControls')
          : $t('components.sequence.lockControls')
      }}</span>
    </button>

    <button
      type="button"
      class="tns-btn-secondary"
      :class="STRIP_BUTTON"
      aria-haspopup="dialog"
      data-testid="sequence-more"
      @click="showMore = true"
    >
      <EllipsisHorizontalIcon class="h-6 w-6 shrink-0" />
      <span :class="STRIP_LABEL" class="min-w-11">{{ $t('components.sequence.more') }}</span>
    </button>

    <Modal
      :show="showMore"
      sheet
      max-width="max-w-md"
      :title="$t('components.sequence.more')"
      @close="showMore = false"
    >
      <template #header>
        <h2 class="text-lg font-bold">{{ $t('components.sequence.more') }}</h2>
      </template>
      <template #body>
        <div class="w-full flex flex-col gap-2">
          <button
            v-for="action in moreActions"
            :key="action.key"
            type="button"
            class="justify-start!"
            :class="action.danger ? 'tns-btn-danger' : 'tns-btn-secondary'"
            :disabled="action.disabled"
            @click="runMoreAction(action)"
          >
            <component :is="action.icon" class="h-5 w-5 shrink-0" />
            {{ action.label }}
          </button>
        </div>
      </template>
    </Modal>

    <!-- File Manager Modal -->
    <Modal :show="showFileManager" max-width="max-w-lg" @close="showFileManager = false">
      <template #header>
        <h2 class="text-xl font-bold text-accent">
          {{ seqT('manageSequences') }}
        </h2>
      </template>
      <template #body>
        <div class="w-full flex flex-col gap-4">
          <!-- Sequence folder -->
          <div class="flex flex-col gap-2">
            <label class="tns-label">{{ seqT('sequenceFolder') }}</label>
            <div class="flex items-center gap-2 min-w-0">
              <div
                class="flex-1 flex items-center min-h-touch overflow-x-auto scrollbar-thin px-3 py-2 rounded-lg border border-line bg-surface-2 min-w-0"
                :class="folderGlowClass"
              >
                <span
                  class="text-sm font-mono whitespace-nowrap"
                  :class="sequenceFolder ? 'text-content' : 'text-content-faint italic'"
                  >{{ sequenceFolder || $t('components.sequence.sequenceFolderNotSet') }}</span
                >
              </div>
              <button
                class="tns-btn-secondary w-auto! shrink-0"
                :disabled="folderSaving"
                :title="$t('components.sequence.sequenceFolderChange')"
                :aria-label="$t('components.sequence.sequenceFolderChange')"
                @click="showFolderBrowser = true"
              >
                <FolderIcon class="h-5 w-5" />
              </button>
            </div>
            <p v-if="isRelativeFolder(sequenceFolder)" class="text-xs text-status-warn">
              {{ $t('components.sequence.sequenceFolderRelative') }}
            </p>
          </div>

          <!-- File list -->
          <div class="flex flex-col gap-1 max-h-64 overflow-y-auto">
            <div v-if="filesLoading" class="text-content-muted text-sm text-center py-4">
              {{ $t('components.sequence.sequenceLoading') }}
            </div>
            <div
              v-else-if="sequenceFiles.length === 0"
              class="text-content-faint text-sm text-center py-4"
            >
              {{ $t('components.sequence.sequenceNoFiles') }}
            </div>
            <div
              v-for="file in sequenceFiles"
              :key="file.FilePath"
              class="flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-surface-3"
            >
              <span class="text-sm text-content truncate">{{ file.FileName }}</span>
              <div class="flex gap-1 shrink-0">
                <button
                  v-if="!sequenceStore.sequenceRunning"
                  class="text-xs text-accent px-2 py-1 rounded hover:bg-accent/10 transition-colors"
                  @click="loadFile(file.FilePath)"
                >
                  {{ $t('components.sequence.sequenceLoad') }}
                </button>
                <button
                  class="text-xs text-accent px-2 py-1 rounded hover:bg-accent/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  :disabled="saveLoading"
                  :title="$t('components.sequence.sequenceSave')"
                  @click="overwriteFile(file.FilePath, file.FileName)"
                >
                  <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                    <path
                      d="M5 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7.414L16.586 3H5zm9 0v5H8V3h6zm-6 9h8v7H8v-7zm2 1v5h4v-5h-4z"
                    />
                  </svg>
                </button>
                <button
                  class="text-xs text-status-danger px-2 py-1 rounded hover:bg-status-danger/10 transition-colors"
                  @click="deleteFile(file.FilePath, file.FileName)"
                >
                  <TrashIcon class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <!-- Save section -->
          <div class="border-t border-line pt-3 flex flex-col gap-2">
            <label class="tns-label">{{ seqT('saveSequenceAs') }}</label>
            <div class="flex gap-2">
              <input
                v-model="saveFileName"
                type="text"
                :placeholder="$t('components.sequence.sequenceFileName')"
                class="tns-input flex-1 text-sm"
                @keydown.enter="saveFile"
              />
              <button
                class="text-xs text-accent px-3 py-1.5 rounded border border-accent/40 hover:bg-accent/10 shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                :disabled="!saveFileName.trim() || saveLoading"
                @click="saveFile"
              >
                {{ saveLoading ? '...' : $t('components.sequence.sequenceSave') }}
              </button>
            </div>
          </div>
        </div>
      </template>
    </Modal>

    <FileBrowser
      v-model="showFolderBrowser"
      mode="directory"
      :initial-path="sequenceFolder"
      :title="seqT('sequenceFolder')"
      @select="onFolderSelected"
    />

    <!-- Delete Confirmation Dialog -->
    <Modal
      :show="showDeleteConfirmation"
      max-width="max-w-md"
      @close="showDeleteConfirmation = false"
    >
      <template #header>
        <h2 class="text-xl font-bold">{{ $t('components.sequence.deleteConfirmationTitle') }}</h2>
      </template>
      <template #body>
        <div class="w-full flex flex-col gap-6">
          <p>
            {{ $t('components.sequence.deleteConfirmationMessage') }}
            <span class="text-content font-medium">{{ fileToDelete?.name }}</span
            >?
          </p>
          <div class="flex justify-end space-x-4">
            <button class="tns-btn-secondary" @click="showDeleteConfirmation = false">
              {{ $t('general.cancel') }}
            </button>
            <button class="tns-btn-danger" @click="confirmDeleteFile">
              {{ $t('general.confirm') }}
            </button>
          </div>
        </div>
      </template>
    </Modal>

    <!-- Overwrite Confirmation Dialog -->
    <Modal
      :show="showOverwriteConfirmation"
      max-width="max-w-md"
      @close="showOverwriteConfirmation = false"
    >
      <template #header>
        <h2 class="text-xl font-bold">
          {{ $t('components.sequence.overwriteConfirmationTitle') }}
        </h2>
      </template>
      <template #body>
        <div class="w-full flex flex-col gap-6">
          <p>
            {{ $t('components.sequence.overwriteConfirmationMessage') }}
            <span class="text-content font-medium">{{ fileToOverwrite?.name }}</span
            >?
          </p>
          <div class="flex justify-end space-x-4">
            <button class="tns-btn-secondary" @click="showOverwriteConfirmation = false">
              {{ $t('general.cancel') }}
            </button>
            <button class="tns-btn-primary" @click="confirmOverwriteFile">
              {{ $t('general.confirm') }}
            </button>
          </div>
        </div>
      </template>
    </Modal>

    <SequencePreflightDialog :warnings="preflightWarnings" @answer="answerPreflight" />

    <!-- Reset Confirmation Dialog -->
    <Modal
      :show="showResetConfirmation"
      max-width="max-w-md"
      @close="showResetConfirmation = false"
    >
      <template #header>
        <h2 class="text-xl font-bold">{{ $t('components.sequence.resetConfirmationTitle') }}</h2>
      </template>
      <template #body>
        <div class="w-full flex flex-col gap-6">
          <p>{{ seqT('resetConfirmationMessage') }}</p>
          <div class="flex justify-end space-x-4">
            <button class="tns-btn-secondary" @click="showResetConfirmation = false">
              {{ $t('general.cancel') }}
            </button>
            <button class="tns-btn-danger" @click="confirmReset">
              {{ $t('general.confirm') }}
            </button>
          </div>
        </div>
      </template>
    </Modal>
  </div>
</template>

<script setup>
import { usePlanTerms } from '@/composables/usePlanTerms';
import { ref, computed, watchEffect, onBeforeUnmount } from 'vue';
import { useElementSize } from '@vueuse/core';
import apiService from '@/services/apiService';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { useControlsClearance } from '@/composables/useControlsClearance';
import { useOrientation } from '@/composables/useOrientation';
import { apiStore } from '@/store/store';
import { useToastStore } from '@/store/toastStore';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { useSequenceStart } from '@/composables/useSequenceStart';
import { useI18n } from 'vue-i18n';
import { useProfileSetting } from '@/composables/useProfileSetting';
import { joinSequenceFilePath, isRelativeFolder } from '@/utils/sequenceFilePath';
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  EllipsisHorizontalIcon,
  FolderIcon,
  FolderOpenIcon,
  FlagIcon,
  ForwardIcon,
  LockClosedIcon,
  LockOpenIcon,
  PauseIcon,
  PlayIcon,
  TrashIcon,
} from '@heroicons/vue/24/outline';
import Modal from '@/components/helpers/Modal.vue';
import FileBrowser from '@/components/helpers/fileBrowser.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import SequencePreflightDialog from '@/components/sequence/SequencePreflightDialog.vue';

const { seqT } = usePlanTerms();
const sequenceStore = useSequenceStore();
const sequenceV2Store = useSequenceV2Store();
const store = apiStore();

// tns-btn brings w-full and px-4; the four buttons share the strip's width instead, a long
// label getting more of it and none getting narrower than its longest word.
const STRIP_BUTTON = 'flex-auto w-auto! min-w-min h-14 flex-col gap-0.5 px-0.5!';
const STRIP_LABEL = 'max-w-full text-xs leading-tight font-medium text-center wrap-break-word';

// Publish the strip's real height so overlays docked above it (the flow view's folded sheet
// bar, the jump to the running step) never cover the buttons.
const stripRef = ref(null);
const { height: stripHeight } = useElementSize(stripRef, undefined, { box: 'border-box' });
watchEffect(() => {
  document.documentElement.style.setProperty('--seq-controls-height', `${stripHeight.value}px`);
});
onBeforeUnmount(() => document.documentElement.style.removeProperty('--seq-controls-height'));
const toastStore = useToastStore();
const { t } = useI18n();
const showResetConfirmation = ref(false);
const isLoading = computed(() => sequenceStore.sequenceRunning);
const { isLandscape } = useOrientation();
// Upright the strip spans a phone's width; sideways it stands at the left, out of the way
useControlsClearance(
  computed(() => (isLandscape.value ? null : stripRef.value)),
  ref(false)
);
const { preflightWarnings, answerPreflight, starting, startSequence } = useSequenceStart();

const showMore = ref(false);
const moreActions = computed(() => {
  const running = sequenceStore.sequenceRunning;
  const editor = store.sequenceEditorAvailable;
  return [
    editor &&
      sequenceStore.lastSequenceFilePath && {
        key: 'save',
        icon: ArrowDownTrayIcon,
        label: t('components.sequence.sequenceSave'),
        disabled: saveLoading.value,
        run: saveCurrentFile,
      },
    running &&
      editor && {
        key: 'files',
        icon: FolderOpenIcon,
        label: seqT('manageSequences'),
        run: openFileManager,
      },
    !running && {
      key: 'reset',
      icon: ArrowPathIcon,
      label: seqT('resetSequence'),
      run: () => (showResetConfirmation.value = true),
    },
    running && {
      key: 'skipToEnd',
      icon: FlagIcon,
      label: t('components.sequence.skipToEnd'),
      danger: true,
      run: skipToEnd,
    },
    !running &&
      editor && {
        key: 'clear',
        icon: TrashIcon,
        label: t('components.sequence.clearSequence'),
        danger: true,
        run: clearSequence,
      },
  ].filter(Boolean);
});

function runMoreAction(action) {
  showMore.value = false;
  action.run();
}

// File manager state
const showFileManager = ref(false);
const sequenceFiles = ref([]);
const filesLoading = ref(false);
const saveFileName = ref('');
const saveLoading = ref(false);
const showDeleteConfirmation = ref(false);
const fileToDelete = ref(null);
const showOverwriteConfirmation = ref(false);
const fileToOverwrite = ref(null);
const showFolderBrowser = ref(false);

// Read through the composable rather than profileInfo, so a folder change applies to the
// file list right away instead of after the next profile poll.
const {
  value: sequenceFolder,
  save: saveSequenceFolder,
  saving: folderSaving,
  glowClass: folderGlowClass,
} = useProfileSetting('SequenceSettings-DefaultSequenceFolder', { fallback: '' });

async function refreshFiles() {
  const result = await apiService.sequenceFetchFiles(sequenceFolder.value || undefined);
  sequenceFiles.value = result?.Sequences ?? [];
}

async function onFolderSelected(path) {
  if (!path || path === sequenceFolder.value) return;
  const ok = await saveSequenceFolder(path);
  if (!ok) {
    toastStore.showToast({
      type: 'error',
      title: seqT('sequenceFolder'),
      message: seqT('sequenceFolderSaveError'),
    });
    return;
  }
  filesLoading.value = true;
  try {
    await refreshFiles();
  } catch (e) {
    sequenceFiles.value = [];
  } finally {
    filesLoading.value = false;
  }
}

async function skipToEnd() {
  // Drops every remaining step.
  const confirmed = await toastStore.showConfirmation(
    t('components.sequence.skipToEnd'),
    t('components.sequence.skipToEndConfirmation'),
    t('components.sequence.skipToEnd'),
    t('general.cancel')
  );
  if (!confirmed) return;

  const response = await apiService.sequenceSkipToEnd();
  reportBackendRefusal(response, 'components.backendErrors.sequenceSkip');
}

async function skipCurrentItem() {
  try {
    await apiService.sequenceSkipCurrentItem();
  } catch (e) {
    console.error('Error skipping current item:', e);
  }
}

function toggleControlsLock() {
  sequenceStore.setSequenceControlsLocked(!sequenceStore.sequenceControlsLocked);
}

async function openFileManager() {
  // pre-fill save name from last known file
  if (sequenceStore.lastSequenceFilePath && !saveFileName.value) {
    const parts = sequenceStore.lastSequenceFilePath.replace(/\\/g, '/').split('/');
    saveFileName.value = parts.at(-1)?.replace(/\.json$/i, '') ?? '';
  }
  showFileManager.value = true;
  filesLoading.value = true;
  try {
    await refreshFiles();
  } catch (e) {
    sequenceFiles.value = [];
  } finally {
    filesLoading.value = false;
  }
}

function deleteFile(filePath, fileName) {
  fileToDelete.value = { path: filePath, name: fileName };
  showDeleteConfirmation.value = true;
}

async function confirmDeleteFile() {
  if (!fileToDelete.value) return;
  showDeleteConfirmation.value = false;
  try {
    await apiService.sequenceDeleteFile(fileToDelete.value.path);
    await refreshFiles();
  } catch (e) {
    console.error('Error deleting sequence file:', e);
  } finally {
    fileToDelete.value = null;
  }
}

function overwriteFile(filePath, fileName) {
  fileToOverwrite.value = { path: filePath, name: fileName };
  showOverwriteConfirmation.value = true;
}

async function confirmOverwriteFile() {
  if (!fileToOverwrite.value) return;
  const { path, name } = fileToOverwrite.value;
  showOverwriteConfirmation.value = false;
  fileToOverwrite.value = null;
  saveLoading.value = true;
  try {
    await apiService.sequenceSaveFile(path);
    sequenceStore.setLastSequenceFilePath(path);
    toastStore.showToast({
      type: 'success',
      title: t('components.sequence.sequenceSave'),
      message: name,
    });
  } catch (e) {
    console.error('Error overwriting sequence file:', e);
    toastStore.showToast({
      type: 'error',
      title: t('components.sequence.sequenceSave'),
      message: String(e),
    });
  } finally {
    saveLoading.value = false;
  }
}

async function loadFile(filePath) {
  // Close the dialog right away and show the overlay instead — loading a sequence
  // (load + getSequenceInfo) can take several seconds.
  showFileManager.value = false;
  sequenceStore.setSequenceLoading(true);
  try {
    await apiService.sequenceLoadFile(filePath);
    sequenceStore.setLastSequenceFilePath(filePath);
    await sequenceStore.getSequenceInfo();
  } catch (e) {
    console.error('Error loading sequence file:', e);
    toastStore.showToast({
      type: 'error',
      title: t('components.sequence.error_loading_sequence'),
      message: String(e),
    });
  } finally {
    sequenceStore.setSequenceLoading(false);
  }
}

async function saveFile() {
  if (!saveFileName.value.trim()) return;
  saveLoading.value = true;
  try {
    const filePath = joinSequenceFilePath(
      sequenceFolder.value,
      saveFileName.value.trim(),
      store.isPINS
    );
    await apiService.sequenceSaveFile(filePath);
    sequenceStore.setLastSequenceFilePath(filePath);
    saveFileName.value = '';
    await refreshFiles();
  } catch (e) {
    console.error('Error saving sequence file:', e);
  } finally {
    saveLoading.value = false;
  }
}

async function saveCurrentFile() {
  if (!sequenceStore.lastSequenceFilePath) return;
  saveLoading.value = true;
  try {
    await apiService.sequenceSaveFile(sequenceStore.lastSequenceFilePath);
    const fileName = sequenceStore.lastSequenceFilePath.replace(/\\/g, '/').split('/').at(-1);
    toastStore.showToast({
      type: 'success',
      title: t('components.sequence.sequenceSave'),
      message: fileName,
    });
  } catch (e) {
    console.error('Error saving sequence file:', e);
    toastStore.showToast({
      type: 'error',
      title: t('components.sequence.sequenceSave'),
      message: String(e),
    });
  } finally {
    saveLoading.value = false;
  }
}

async function confirmReset() {
  isLoading.value = true;
  showResetConfirmation.value = false;
  try {
    const success = await sequenceStore.resetSequence();

    if (success) {
      await sequenceStore.getSequenceInfo();
      // The V2 poll only reloads the tree on a Status change. Items that were already
      // CREATED keep their status, so their reset loop counters would stay stale.
      if (sequenceV2Store.loaded) await sequenceV2Store.loadCurrent();
      isLoading.value = false;
    } else {
      console.error('Failed to reset sequence');
      isLoading.value = false;
    }
  } catch (error) {
    console.log('Error:', error);
    isLoading.value = false;
  }
}

async function clearSequence() {
  // Clearing removes every item from the sequence and cannot be undone.
  const confirmed = await toastStore.showConfirmation(
    t('components.sequence.clearConfirmationTitle'),
    seqT('clearConfirmationMessage'),
    t('components.sequence.clearSequence'),
    t('general.cancel')
  );
  if (!confirmed) return;

  try {
    const response = await apiService.sequenceClear();
    if (response) {
      await sequenceStore.getSequenceInfo();
    } else {
      console.error('Failed to clear sequence');
    }
  } catch (error) {
    console.error('Error clearing sequence:', error);
  }
}
</script>
