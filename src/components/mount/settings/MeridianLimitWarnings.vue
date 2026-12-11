<template>
  <p v-if="show !== 'pierSide' && limitTooSmall" :class="WARNING_CLASS">
    {{
      t('components.mount.meridianLimits.tooSmall', {
        limit: limitMinutes,
        max: flipMaxMinutes,
        suggested: suggested,
      })
    }}
  </p>
  <p v-if="show !== 'limits' && pierSideBlocks" :class="WARNING_CLASS">
    {{ t('components.mount.meridianLimits.pierSideBest') }}
  </p>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiStore } from '@/store/store';
import {
  meridianLimitMinutes,
  meridianLimitTooSmall,
  pierSideBlocksFlip,
  suggestedMeridianLimit,
} from '@/utils/meridianLimits';

// Warns when the mount's own meridian limits or preferred pier side keep NINA's flip from
// working. The pier side is judged together with the limits; `show` picks which warning a
// section displays, so a page can place each one next to its own setting.
const props = defineProps({
  east: { type: Number, default: null },
  west: { type: Number, default: null },
  pierSide: { type: String, default: null },
  show: { type: String, default: 'both' }, // 'both' | 'limits' | 'pierSide'
});

const WARNING_CLASS =
  'text-xs text-status-warn bg-status-warn/10 border border-status-warn/40 rounded-sm p-2';

const { t } = useI18n();
const store = apiStore();

const flipSettings = computed(() => store.profileInfo?.MeridianFlipSettings ?? {});
const flipMaxMinutes = computed(() => Number(flipSettings.value.MaxMinutesAfterMeridian) || 0);
const suggested = computed(() => suggestedMeridianLimit(flipSettings.value));
const limitTooSmall = computed(() =>
  meridianLimitTooSmall(props.east, props.west, flipSettings.value)
);
const limitMinutes = computed(() => meridianLimitMinutes(props.east, props.west));
const pierSideBlocks = computed(() =>
  pierSideBlocksFlip(props.pierSide, props.east, props.west, flipSettings.value)
);
</script>
