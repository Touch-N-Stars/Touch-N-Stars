// "Connect everything" as the simple mode shows it (see SimpleActionButton.vue), shared by the
// main action of the start page and the equipment card.
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { CheckCircleIcon } from '@heroicons/vue/24/outline';
import { apiStore } from '@/store/store';
import { useSettingsStore } from '@/store/settingsStore';
import { useEquipmentConnection } from '@/composables/useEquipmentConnection';

export function useConnectAction() {
  const { t } = useI18n();
  const store = apiStore();
  const settingsStore = useSettingsStore();
  const { isConnecting, allConnected, equipmentToConnect, connectAll } = useEquipmentConnection();

  return computed(() => {
    // An empty list says nothing before the profile is there. SimpleRigCard tells that it is
    // loading; the button only keeps its place.
    if (store.profileStatus === 'loading') {
      return { label: t('components.simpleMode.rig.connectAll'), disabled: true };
    }
    if (store.profileStatus === 'error') {
      return { label: t('components.deviceProfile.loadAgain'), run: () => store.reloadProfile() };
    }
    // No device in the profile: nothing to connect, the setup assistant is the way in
    if (equipmentToConnect.value.length === 0) {
      return {
        label: t('components.simpleMode.rig.openWizard'),
        run: () => settingsStore.resetSetupWizard(),
      };
    }
    if (isConnecting.value) {
      return { label: t('components.simpleMode.rig.connecting'), busy: true };
    }
    if (allConnected.value) {
      return {
        label: t('components.simpleMode.rig.allConnected'),
        icon: CheckCircleIcon,
        disabled: true,
      };
    }
    return { label: t('components.simpleMode.rig.connectAll'), run: connectAll };
  });
}
