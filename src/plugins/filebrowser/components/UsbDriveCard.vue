<template>
  <section class="tns-card flex flex-col gap-3 p-4" data-usb-drive>
    <div class="flex items-center gap-3">
      <UsbIcon class="h-7 w-7 shrink-0 text-accent" />
      <div class="min-w-0 flex-1">
        <h2 class="break-words text-base font-semibold text-content">
          {{ $t('plugins.filebrowser.usb.title', { name: drive.name }) }}
        </h2>
        <p v-if="drive.totalBytes" class="text-xs text-content-muted">
          {{
            $t('plugins.filebrowser.usb.free', {
              free: size(drive.freeBytes),
              total: size(drive.totalBytes),
            })
          }}
        </p>
      </div>
      <button
        v-if="canEject"
        type="button"
        class="tns-btn-secondary w-auto! shrink-0"
        :disabled="isEjecting || isBusy"
        @click="eject"
      >
        <Spinner v-if="isEjecting" size="sm" />
        {{ $t('plugins.filebrowser.usb.eject') }}
      </button>
    </div>

    <template v-if="progress">
      <p v-if="progress.step === 'copying'" class="text-sm text-content tabular-nums">
        {{
          $t('plugins.filebrowser.usb.progress', {
            files: progress.files,
            totalFiles: progress.totalFiles,
            done: size(progress.bytes),
            total: size(progress.totalBytes),
          })
        }}
      </p>
      <p v-else class="flex items-center gap-2 text-sm text-content">
        <Spinner size="sm" />
        {{
          progress.step === 'ejecting'
            ? $t('plugins.filebrowser.usb.ejecting')
            : $t('plugins.filebrowser.usb.checking')
        }}
      </p>
      <template v-if="progress.step === 'copying'">
        <ProgressLine :done="progress.bytes" :total="progress.totalBytes" />
        <p class="truncate text-xs text-content-faint">{{ progress.name }}</p>
      </template>
      <p class="text-sm text-status-warn">{{ $t('plugins.filebrowser.usb.doNotUnplug') }}</p>
      <button
        v-if="progress.step !== 'ejecting'"
        type="button"
        class="tns-btn-secondary"
        :disabled="isCanceling"
        @click="cancel"
      >
        {{ $t('common.cancel') }}
      </button>
    </template>

    <template v-else>
      <p v-if="last?.state === 'canceled'" class="text-sm text-content-muted">
        {{ $t('plugins.filebrowser.usb.canceled') }}
      </p>
      <p v-else-if="last?.state === 'failed'" class="text-sm text-status-danger">
        {{ rigErrorText(last.error) }}
      </p>
      <div v-else-if="last?.result" class="flex flex-col gap-1 text-sm text-content">
        <p>
          {{
            $t('plugins.filebrowser.usb.done', {
              count: last.result.files,
              size: size(last.result.bytes),
            })
          }}
        </p>
        <p v-if="last.result.noRoom" class="text-status-warn">
          {{ $t('plugins.filebrowser.usb.noRoom', { count: last.result.noRoom }) }}
        </p>
        <p v-if="last.result.failed" class="text-status-warn">
          {{ $t('plugins.filebrowser.usb.failed', { count: last.result.failed }) }}
        </p>
        <p v-if="last.result.tooLarge && drive.state !== 'ready'" class="text-status-warn">
          {{ $t('plugins.filebrowser.usb.tooLarge', { count: last.result.tooLarge }) }}
        </p>
        <p v-if="wantedEject && !last.result.ejected && drive.state === 'ready'">
          {{ $t('plugins.filebrowser.usb.stillInUse') }}
        </p>
      </div>

      <p
        v-if="drive.state === 'ejected'"
        class="flex items-center gap-2 text-base font-semibold text-status-ok"
      >
        <CheckCircleIcon class="h-6 w-6 shrink-0" />
        {{ $t('plugins.filebrowser.usb.ejected') }}
      </p>
      <p v-else-if="drive.state === 'preparing'" class="flex items-center gap-2 text-sm">
        <Spinner size="sm" />
        {{ $t('plugins.filebrowser.usb.preparing') }}
      </p>
      <p v-else-if="drive.state === 'readOnly'" class="text-sm text-status-warn">
        {{ $t('plugins.filebrowser.usb.readOnly') }}
      </p>
      <p v-else-if="drive.state === 'unreadable'" class="text-sm text-status-warn">
        {{ $t('plugins.filebrowser.usb.unreadable') }}
      </p>

      <template v-else>
        <p v-if="isCounting" class="flex items-center gap-2 text-sm text-content-muted">
          <Spinner size="sm" />
          {{ $t('plugins.filebrowser.usb.counting') }}
        </p>
        <div v-else-if="pending" class="flex flex-col gap-1 text-sm text-content">
          <p v-if="!pending.files">
            {{
              pending.present
                ? $t('plugins.filebrowser.usb.allPresent')
                : $t('plugins.filebrowser.usb.noImages')
            }}
          </p>
          <p v-else-if="pending.fits">
            {{ $t('plugins.filebrowser.usb.newImages', amount(pending.files, pending.bytes)) }}
          </p>
          <template v-else>
            <p class="text-status-warn">
              {{ $t('plugins.filebrowser.usb.notAll', amount(pending.files, pending.bytes)) }}
            </p>
            <p>
              {{
                pending.fittingFiles
                  ? $t(
                      'plugins.filebrowser.usb.newestFit',
                      amount(pending.fittingFiles, pending.fittingBytes)
                    )
                  : $t('plugins.filebrowser.usb.full')
              }}
            </p>
          </template>
          <p v-if="pending.tooLarge" class="text-status-warn">
            {{ $t('plugins.filebrowser.usb.tooLarge', { count: pending.tooLarge }) }}
          </p>
        </div>
        <button
          v-if="hasSomething"
          type="button"
          class="tns-btn-primary"
          :disabled="isStarting || isBusy || isEjecting"
          @click="copy"
        >
          <Spinner v-if="isStarting" size="sm" />
          <ArrowDownOnSquareIcon v-else class="h-5 w-5" />
          {{
            isTooMuch
              ? $t('plugins.filebrowser.usb.copyNewest')
              : $t('plugins.filebrowser.usb.copy')
          }}
        </button>
      </template>
      <p v-if="errorText" class="text-sm text-status-danger">{{ errorText }}</p>
    </template>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowDownOnSquareIcon, CheckCircleIcon } from '@heroicons/vue/24/outline';
import Spinner from '@/components/helpers/Spinner.vue';
import { rigErrorText } from '@/services/rig/errorTexts';
import { cancelCopy, copyToDrive, ejectDrive, readPending } from '@/services/rig/storageCommands';
import { useStorageStore } from '@/store/storageStore';
import { formatFileSize } from '../utils/fileSize';
import ProgressLine from './ProgressLine.vue';
import UsbIcon from './UsbIcon.vue';

const props = defineProps({
  drive: { type: Object, required: true },
});

const { locale } = useI18n();
const storageStore = useStorageStore();

const pending = ref(null);
const isCounting = ref(false);
const isStarting = ref(false);
const isEjecting = ref(false);
const isCanceling = ref(false);
const errorText = ref('');
// Of the copy this card has started: only then it is news that the drive could not be ejected
const wantedEject = ref(false);

const size = (bytes) => formatFileSize(bytes, locale.value);
const amount = (count, bytes) => ({ count, size: size(bytes) });

const progress = computed(() => {
  const { copy } = storageStore;
  return copy?.progress?.drive === props.drive.id ? copy.progress : null;
});
const last = computed(() => {
  const { shownCopy, lastCopyDrive } = storageStore;
  return lastCopyDrive === props.drive.id ? shownCopy : null;
});
// Only one thing at a time uses the drives.
const isBusy = computed(() => Boolean(storageStore.copy || storageStore.transfer));
const canEject = computed(
  () => ['ready', 'readOnly'].includes(props.drive.state) && !progress.value
);
const isTooMuch = computed(() => pending.value?.fits === false);
const hasSomething = computed(() => {
  // Not known: the copy itself finds out.
  if (!pending.value) return !isCounting.value;
  return isTooMuch.value ? pending.value.fittingFiles > 0 : pending.value.files > 0;
});

let latest = 0;
async function count() {
  const own = ++latest;
  isCounting.value = true;
  pending.value = null;
  try {
    const answer = await readPending(props.drive.id);
    if (own === latest) pending.value = answer;
  } catch (error) {
    console.warn('[Filebrowser] new images could not be counted:', error.message);
  } finally {
    if (own === latest) isCounting.value = false;
  }
}

watch(
  () => props.drive.state === 'ready' && !isBusy.value,
  (isIdle) => {
    if (isIdle) count();
  },
  { immediate: true }
);

async function tryTo(action, flag) {
  errorText.value = '';
  flag.value = true;
  try {
    await action();
  } catch (error) {
    if (!error.isObsolete && !error.isCanceled) errorText.value = rigErrorText(error);
  } finally {
    flag.value = false;
  }
}

function copy() {
  wantedEject.value = true;
  const options = isTooMuch.value ? { fill: true, eject: true } : { eject: true };
  return tryTo(() => copyToDrive(props.drive.id, options), isStarting);
}

const eject = () => {
  wantedEject.value = false;
  return tryTo(() => ejectDrive(props.drive.id), isEjecting);
};

const cancel = () => tryTo(cancelCopy, isCanceling);
</script>
