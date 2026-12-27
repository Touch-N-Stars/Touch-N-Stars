<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-transform duration-150 ease-out"
      enter-from-class="translate-y-full"
      leave-active-class="transition-transform duration-150 ease-in"
      leave-to-class="translate-y-full"
    >
      <div
        v-if="selectionCount > 0 || downloadProgress.active || transfer"
        class="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface-1/95 pb-[env(safe-area-inset-bottom)]"
      >
        <div v-if="transfer" class="px-4 pt-3 pb-2">
          <div class="flex items-center gap-3 text-xs text-content-muted">
            <span class="shrink-0">
              {{
                transfer.type === 'files.move'
                  ? $t('plugins.filebrowser.transfer.moving')
                  : $t('plugins.filebrowser.transfer.copying')
              }}
            </span>
            <span class="min-w-0 flex-1 truncate">{{ transfer.progress?.name }}</span>
            <button
              type="button"
              class="min-h-touch shrink-0 px-2 text-sm text-status-danger"
              @click="$emit('cancel-transfer')"
            >
              {{ $t('common.cancel') }}
            </button>
          </div>
          <ProgressLine :done="transfer.progress?.bytes" :total="transfer.progress?.totalBytes" />
        </div>

        <div v-if="downloadProgress.active" class="px-4 pt-3 pb-2">
          <div class="flex items-center gap-3 text-xs text-content-muted">
            <span class="shrink-0">
              {{
                $t('plugins.filebrowser.download.progress', {
                  current: downloadProgress.currentIndex,
                  total: downloadProgress.total,
                })
              }}
            </span>
            <span class="min-w-0 flex-1 truncate">{{ downloadProgress.currentName }}</span>
            <button
              type="button"
              class="min-h-touch shrink-0 px-2 text-sm text-status-danger"
              @click="$emit('cancel')"
            >
              {{ $t('common.cancel') }}
            </button>
          </div>
          <ProgressLine :done="downloadProgress.percent" :total="100" />
        </div>

        <div v-if="selectionCount > 0" class="mx-auto max-w-6xl px-3 pb-2">
          <div class="flex items-center justify-between">
            <span class="text-sm font-semibold text-content tabular-nums">
              {{ $t('plugins.filebrowser.selectedCount', { count: selectionCount }) }}
            </span>
            <button
              type="button"
              class="flex min-h-touch min-w-touch items-center justify-center text-content-muted"
              :aria-label="$t('plugins.filebrowser.clearSelection')"
              @click="$emit('clear')"
            >
              <XMarkIcon class="h-5 w-5" />
            </button>
          </div>
          <div class="flex gap-1.5 overflow-x-auto scrollbar-thin">
            <button
              v-for="action in actions"
              :key="action.event"
              type="button"
              class="h-14 w-auto! min-w-16 shrink-0 grow flex-col gap-1! px-1.5! text-xs!"
              :class="action.event === 'delete' ? 'tns-btn-danger' : 'tns-btn-secondary'"
              :disabled="action.isDisabled"
              @click="$emit(action.event)"
            >
              <component :is="action.icon" class="h-5 w-5" />
              {{ $t(action.labelKey) }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed } from 'vue';
import {
  ArrowDownTrayIcon,
  ArrowTopRightOnSquareIcon,
  DocumentDuplicateIcon,
  FolderArrowDownIcon,
  PencilSquareIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/vue/24/outline';
import ProgressLine from './ProgressLine.vue';
import UsbIcon from './UsbIcon.vue';

const props = defineProps({
  selectionCount: { type: Number, default: 0 },
  canOpen: { type: Boolean, default: false },
  canRename: { type: Boolean, default: false },
  canDownload: { type: Boolean, default: false },
  canCopyToUsb: { type: Boolean, default: false },
  canTransfer: { type: Boolean, default: false },
  // To a USB drive or between folders: only one of them at a time
  isRigCopying: { type: Boolean, default: false },
  transfer: { type: Object, default: null },
  downloadProgress: { type: Object, required: true },
});

defineEmits([
  'open',
  'to-usb',
  'copy',
  'move',
  'download',
  'rename',
  'delete',
  'clear',
  'cancel',
  'cancel-transfer',
]);

// Only what can be done with this selection
const actions = computed(() => {
  const isBusy = props.downloadProgress.active;
  const isBlocked = isBusy || props.isRigCopying;
  return [
    {
      event: 'to-usb',
      icon: UsbIcon,
      labelKey: 'plugins.filebrowser.toUsb',
      isShown: props.canCopyToUsb,
      isDisabled: isBlocked,
    },
    {
      event: 'open',
      icon: ArrowTopRightOnSquareIcon,
      labelKey: 'plugins.filebrowser.openFolder',
      isShown: props.canOpen,
      isDisabled: isBusy,
    },
    {
      event: 'download',
      icon: ArrowDownTrayIcon,
      labelKey: 'general.save',
      isShown: props.canDownload,
      isDisabled: isBusy,
    },
    {
      event: 'copy',
      icon: DocumentDuplicateIcon,
      labelKey: 'plugins.filebrowser.copyTo',
      isShown: props.canTransfer,
      isDisabled: isBlocked,
    },
    {
      event: 'move',
      icon: FolderArrowDownIcon,
      labelKey: 'plugins.filebrowser.moveTo',
      isShown: props.canTransfer,
      isDisabled: isBlocked,
    },
    {
      event: 'rename',
      icon: PencilSquareIcon,
      labelKey: 'plugins.filebrowser.rename',
      isShown: props.canRename,
      isDisabled: isBlocked,
    },
    {
      event: 'delete',
      icon: TrashIcon,
      labelKey: 'common.delete',
      isShown: true,
      isDisabled: isBlocked,
    },
  ].filter(({ isShown }) => isShown);
});
</script>
