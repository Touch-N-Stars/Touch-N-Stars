<template>
  <!-- Moving by hand: steps out and in, and the position between them to type one in -->
  <div class="rounded-card border border-line bg-surface-1 p-2" data-testid="focuser-manual">
    <ButtonsFastChangePositon>
      <button
        v-if="moving"
        type="button"
        class="tns-btn-danger min-w-0 flex-[1.8] px-1!"
        data-testid="focuser-stop"
        @click="stop"
      >
        <StopIcon class="h-5 w-5 shrink-0" />
        <span class="truncate">{{ t('components.focuser.stop') }}</span>
      </button>
      <button
        v-else
        type="button"
        class="tns-btn-secondary min-w-0 flex-[1.8] flex-col gap-0! bg-ground! px-1!"
        :aria-expanded="settingsStore.touchOptimized ? undefined : typing"
        data-testid="focuser-goto"
        @click="enterPosition"
      >
        <span class="text-base leading-tight tabular-nums">{{ store.focuserInfo.Position }}</span>
        <span class="max-w-full truncate text-xs font-normal leading-tight text-content-muted">
          {{ t('components.focuser.goTo') }}
        </span>
      </button>
    </ButtonsFastChangePositon>
    <MoveFocuser v-if="typing" class="mt-2" @moved="typing = false" />
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { StopIcon } from '@heroicons/vue/24/outline';
import ButtonsFastChangePositon from './ButtonsFastChangePositon.vue';
import MoveFocuser from './MoveFocuser.vue';
import { useFocuserMove } from '@/composables/useFocuserMove';
import { useNumberPicker } from '@/composables/useNumberPicker';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';

const { t } = useI18n();
const store = apiStore();
const settingsStore = useSettingsStore();
const { openPicker } = useNumberPicker();
const { max, moving, moveTo, stop } = useFocuserMove();
const typing = ref(false);

// The touch keypad has a button to confirm, which starts the move. Without it there is a field.
function enterPosition() {
  if (!settingsStore.touchOptimized) {
    typing.value = !typing.value;
    return;
  }
  const label = 'components.focuser.new_position';
  openPicker(label, 0, max.value, 1, store.focuserInfo.Position, moveTo, 0);
}
</script>
