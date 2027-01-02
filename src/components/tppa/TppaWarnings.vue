<template>
  <div v-if="warnings.length" class="flex flex-col gap-2">
    <div
      v-for="{ key, title, body, danger } in warnings"
      :key="key"
      class="rounded-card border bg-surface-2 p-3 text-sm text-content"
      :class="danger ? 'border-status-danger/50' : 'border-status-warn/50'"
    >
      <p class="font-bold" :class="danger ? 'text-status-danger' : 'text-status-warn'">
        {{ title }}
      </p>
      <p>{{ body }}</p>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useTppaStore } from '@/store/tppaStore';

const { t } = useI18n();
const tppaStore = useTppaStore();

const warnings = computed(() => {
  const { errorHuge, errorLarge, declinationSpread, eastWestDistance } = tppaStore.warnings;
  const list = [];
  const add = (key, params = {}, danger = false) =>
    list.push({
      key,
      danger,
      title: t(`components.tppa.warn_${key}_title`, params),
      body: t(`components.tppa.warn_${key}_body`, params),
    });
  if (errorHuge) add('huge', {}, true);
  else if (errorLarge) add('large');
  if (Number.isFinite(declinationSpread)) {
    add('dec_spread', { arcsec: declinationSpread.toFixed(2) });
  }
  if (eastWestDistance !== null && eastWestDistance !== undefined) {
    add('east_west', {
      deg: Number.isFinite(eastWestDistance) ? eastWestDistance.toFixed(1) : eastWestDistance,
    });
  }
  return list;
});
</script>
