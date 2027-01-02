// Offers to copy the images when a USB drive is plugged in at the computer of the rig, and says when
// a copy has ended, on whatever page the user is. Used once, in App.vue.
import { watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { usePluginStore } from '@/store/pluginStore';
import { useStorageStore } from '@/store/storageStore';
import { useToastStore } from '@/store/toastStore';

// The ids of the drives it was said about, so nobody is asked again at the next start of the app
const STORAGE_KEY = 'tns-usb-drives-hinted';
const KEPT_IDS = 20;

function readHinted() {
  try {
    const ids = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

export function useUsbDriveHint() {
  const { t } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const pluginStore = usePluginStore();
  const storageStore = useStorageStore();
  const toastStore = useToastStore();

  const pagePath = () =>
    pluginStore.plugins.find(({ id, enabled }) => id === 'filebrowser' && enabled)?.pluginPath;

  function show(toast) {
    toastStore.showToast({
      type: 'info',
      actionText: t('plugins.filebrowser.usb.hintAction'),
      onAction: () => router.push(pagePath()),
      ...toast,
    });
  }

  watch(
    () => storageStore.readyDrives.map(({ id }) => id).join(),
    () => {
      const path = pagePath();
      if (!path) return;
      const hinted = readHinted();
      const fresh = storageStore.readyDrives.filter(({ id }) => !hinted.includes(id));
      if (fresh.length === 0) return;
      const ids = [...hinted, ...fresh.map(({ id }) => id)].slice(-KEPT_IDS);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
      if (route.path === path || storageStore.copy) return;
      show({
        title: t('plugins.filebrowser.usb.hintTitle', { name: fresh.at(-1).name }),
        message: t('plugins.filebrowser.usb.hintText'),
        autoCloseDelay: 15000,
      });
    },
    { immediate: true }
  );

  // A failure is told by rigJobs.js.
  watch(
    () => storageStore.copy?.id,
    (id, before) => {
      const { lastCopy } = storageStore;
      if (id || !before || lastCopy?.id !== before || lastCopy.state !== 'succeeded') return;
      const path = pagePath();
      if (!path || route.path === path) return;
      const { ejected, ...counts } = lastCopy.result ?? {};
      const leftOut = ['noRoom', 'failed', 'tooLarge'].filter((reason) => counts[reason] > 0);
      const lines = leftOut.map((reason) =>
        t(`plugins.filebrowser.usb.${reason}`, { count: counts[reason] })
      );
      if (ejected) lines.push(t('plugins.filebrowser.usb.ejected'));
      show({
        type: leftOut.length ? 'warning' : 'success',
        title: leftOut.length
          ? t('plugins.filebrowser.transfer.failedTitle')
          : t('plugins.filebrowser.usb.finishedTitle'),
        message: lines.join(' · '),
        autoClose: false,
      });
    }
  );
}
