<template>
  <div class="flex w-full items-center gap-2">
    <NumberInputPicker
      v-model="position"
      :label="$t('components.focuser.new_position')"
      labelKey="components.focuser.new_position"
      :min="0"
      :max="max"
      :step="1"
      :decimalPlaces="0"
      placeholder="1"
      inputId="focuser-position"
      wrapperClass="flex-1"
      @change="edited = true"
    />
    <button
      type="button"
      class="w-auto! shrink-0"
      :class="moving ? 'tns-btn-danger' : 'tns-btn-secondary'"
      :disabled="blocked"
      :aria-label="moving ? $t('components.focuser.stop') : undefined"
      @click="moving ? stop() : move()"
    >
      <StopIcon v-if="moving" class="h-5 w-5" />
      <span v-else>{{ $t('components.focuser.move') }}</span>
    </button>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { StopIcon } from '@heroicons/vue/24/outline';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import { useFocuserMove } from '@/composables/useFocuserMove';
import { apiStore } from '@/store/store';

const emit = defineEmits(['moved']);

const store = apiStore();
const { max, moving, blocked, moveTo, stop } = useFocuserMove();
const position = ref(store.focuserInfo.Position || 0);
// Follows the focuser until a position is typed in
const edited = ref(false);

async function move() {
  if (!(await moveTo(position.value))) return;
  edited.value = false;
  emit('moved');
}

watch(
  () => store.focuserInfo.Position,
  (current) => {
    if (!edited.value) position.value = current;
  }
);
</script>
