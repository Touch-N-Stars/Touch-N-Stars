<template>
  <section class="tns-card py-2!">
    <div class="tns-field-row min-h-touch">
      <span class="text-sm text-content">{{ $t('components.dome.control.follow') }}</span>
      <!-- Switching off is always offered: a newer server may allow what this page expects refused -->
      <toggleButton
        :label="$t('components.dome.control.follow')"
        :status-value="shown"
        :pending="toggles.isPending('follow')"
        :disabled="Boolean(blocker) && !shown"
        data-testid="dome-follow"
        @update:status-value="toggle"
      />
    </div>
    <p v-if="hint" class="text-xs text-content-muted" data-testid="dome-follow-hint">{{ hint }}</p>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import toggleButton from '@/components/helpers/toggleButton.vue';
import apiService from '@/services/apiService';
import { useDeviceToggles } from '@/composables/useDeviceToggles';
import { apiStore } from '@/store/store';
import { followBlocker } from '@/utils/domeState';

const { t } = useI18n();
const store = apiStore();
const toggles = useDeviceToggles('dome', 'components.dome.control.errors.follow');

const shown = computed(() => toggles.shown('follow', store.domeInfo.IsFollowing));
const blocker = computed(() =>
  followBlocker(store.domeInfo, store.mountInfo, store.profileInfo?.DomeSettings)
);
const hint = computed(() => {
  if (blocker.value && shown.value) return t('components.dome.follow_ends_with_stop');
  if (blocker.value === 'shutter') return t('components.dome.follow_needs_shutter');
  if (blocker.value === 'mount') return t('components.dome.follow_needs_mount');
  if (blocker.value === 'radius') return t('components.dome.follow_needs_radius');
  if (!shown.value) return '';
  return store.domeInfo.IsSynchronized
    ? t('components.dome.follow_aligned')
    : t('components.dome.follow_not_aligned');
});

function toggle() {
  return toggles.toggle(
    'follow',
    () => store.domeInfo.IsFollowing,
    (on) => apiService.domeAction(`set-follow?enabled=${on}`)
  );
}
</script>
