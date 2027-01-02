import { onBeforeUnmount, ref, watch } from 'vue';
import apiService from '@/services/apiService';
import { useEquipmentStore } from '@/store/equipmentStore';
import { apiStore } from '@/store/store';
import { isAppBackgrounded } from '@/utils/appLifecycle';
import { slotForApiName } from '@/utils/deviceSlots';

const RETRY_MS = 10000;

/**
 * The names of the devices the profile holds. It knows only their Ids (a GUID for Alpaca), so the
 * names come from the device lists. A connected device names itself, no list is read for it.
 */
export function useProfileDeviceNames() {
  const store = apiStore();
  const equipmentStore = useEquipmentStore();
  const names = ref({});
  let generation = 0;
  let retryTimer = null;

  const keyOf = ({ apiName, id }) => `${apiName}|${id}`;

  async function readName(device) {
    const { apiAction } = slotForApiName(device.apiName);
    const response = await apiService[apiAction]('list-devices');
    const list = Array.isArray(response?.Response) ? response.Response : [];
    return list.find(({ Id }) => String(Id) === String(device.id))?.DisplayName ?? '';
  }

  async function load() {
    const current = ++generation;
    clearTimeout(retryTimer);
    if (!store.isApiConnected) return;
    if (store.isBackendReachable && !isAppBackgrounded.value) {
      const missing = store.existingEquipmentList.filter(
        (device) =>
          !names.value[keyOf(device)] && !store[slotForApiName(device.apiName).infoKey].Connected
      );
      if (!missing.length) return;
      const found = await Promise.all(
        missing.map(async (device) => [keyOf(device), await readName(device)])
      );
      if (current !== generation) return;
      names.value = { ...names.value, ...Object.fromEntries(found.filter(([, name]) => name)) };
      if (found.every(([, name]) => name)) return;
    }
    // The backend may still be looking for its devices
    retryTimer = setTimeout(load, RETRY_MS);
  }

  watch(
    [
      () => store.existingEquipmentList.map(keyOf).join(),
      () => store.isApiConnected,
      () => store.isBackendReachable,
    ],
    load,
    { immediate: true }
  );
  // A restarted driver may name its device anew
  watch(
    () => equipmentStore.reloadTrigger,
    () => {
      names.value = {};
      load();
    }
  );
  onBeforeUnmount(() => {
    generation++;
    clearTimeout(retryTimer);
  });

  /** '' while it is not known */
  function nameOf(apiName) {
    const { Connected, Name, DisplayName } = store[slotForApiName(apiName).infoKey];
    if (Connected && (Name || DisplayName)) return Name || DisplayName;
    const device = store.existingEquipmentList.find((entry) => entry.apiName === apiName);
    return (device && names.value[keyOf(device)]) || '';
  }

  return { nameOf };
}
