import { computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { apiStore } from '@/store/store';
import { usePinsStore } from '@/store/pinsStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { useToastStore } from '@/store/toastStore';
import { availableUpdatePackages, checkUpdatesIfDue } from './usePinsUpdates';

// Between two tries of a rig that has no internet
const RETRY_MS = 60 * 60 * 1000;

/**
 * Looks for PINS updates by itself, never during a sequence. What it finds shows in the
 * navigation and on the start pages; only after an update of the app it speaks up once.
 */
export function usePinsUpdateReminder({ t }) {
  const store = apiStore();
  const pinsStore = usePinsStore();
  const sequenceStore = useSequenceStore();
  const toastStore = useToastStore();
  const router = useRouter();

  let lastTry = 0;
  // An upgrade that just ended makes the known list wrong
  let upgraded = false;
  watch(
    () => pinsStore.shouldShowUpgradeOverlay,
    (running) => (upgraded ||= !running)
  );

  const ready = computed(
    () =>
      store.isPINS &&
      store.isBackendReachable &&
      !sequenceStore.sequenceRunning &&
      !pinsStore.shouldShowUpgradeOverlay
  );
  return watch(
    ready,
    async (isReady) => {
      if (!isReady || (!upgraded && Date.now() - lastTry < RETRY_MS)) return;
      lastTry = Date.now();
      const { checked, appUpdated } = await checkUpdatesIfDue({ force: upgraded });
      if (!checked) return;
      upgraded = false;
      const count = availableUpdatePackages.value.length;
      if (!appUpdated || !count) return;
      toastStore.showToast({
        type: 'info',
        title: t('updates.pinsNoticeTitle'),
        message: t('updates.pinsNotice', { count }),
        autoCloseDelay: 15000,
        actionText: t('updates.show'),
        onAction: () => router.push('/settings?tab=upgrade'),
      });
    },
    { immediate: true }
  );
}
