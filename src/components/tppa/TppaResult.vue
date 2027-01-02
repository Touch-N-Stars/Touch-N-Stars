<template>
  <div class="flex flex-col gap-3" data-testid="tppa-result">
    <div
      class="tns-card flex flex-col items-center gap-1 border-2 p-4 text-center short:py-2"
      :class="good ? 'border-status-ok/60!' : 'border-status-warn/60!'"
    >
      <component
        :is="good ? CheckCircleIcon : ExclamationCircleIcon"
        class="size-14 short:size-9"
        :class="good ? 'text-status-ok' : 'text-status-warn'"
        aria-hidden="true"
      />
      <p class="text-xl font-bold text-content">
        {{ t(good ? 'components.tppa.result.good' : 'components.tppa.result.notGood') }}
      </p>
      <p
        class="text-5xl font-bold tabular-nums"
        :class="good ? 'text-status-ok' : 'text-status-warn'"
      >
        {{ readoutValue(result.totalDeg) }}
      </p>
      <p
        v-if="result.finishedBelow"
        class="text-sm text-content-muted"
        data-testid="tppa-finished-below"
      >
        {{ t('components.tppa.result.finishedBelow', { limit: result.finishedBelow }) }}
      </p>
      <p v-if="!good" class="text-sm text-content-muted">
        {{ t('components.tppa.result.notGoodHint') }}
      </p>
    </div>
    <dl class="tns-card grid grid-cols-3 gap-2 p-3">
      <div v-for="{ label, value } in values" :key="label">
        <dt class="tns-label">{{ label }}</dt>
        <dd class="whitespace-nowrap font-semibold tabular-nums text-content">
          {{ readoutValue(value) }}
        </dd>
      </div>
    </dl>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { CheckCircleIcon, ExclamationCircleIcon } from '@heroicons/vue/24/outline';
import { isGoodError, readoutValue } from '@/utils/tppaReadout';

const props = defineProps({ result: { type: Object, required: true } });

const { t } = useI18n();
const good = computed(() => isGoodError(props.result.totalDeg));
const values = computed(() => [
  { label: t('components.tppa.result.before'), value: props.result.startDeg },
  { label: t('components.tppa.altitude'), value: props.result.altitudeDeg },
  { label: t('components.tppa.azimuth'), value: props.result.azimuthDeg },
]);
</script>
