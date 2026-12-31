import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import apiPinsService from '@/services/apiPinsService';
import { sessionNotificationState } from '@/services/sessionNotificationService';

const k = 'components.settings.sessionNotifications';
// Time to lock the phone, to see that the notification also arrives then.
export const TEST_DELAY_SECONDS = 10;

// pinsDaemonHttp puts the reason of the daemon into the message.
function messageFrom(error) {
  return error?.message || String(error);
}

function isRigSettings(settings) {
  return !!settings?.ntfy && typeof settings.ntfy === 'object';
}

/** The notification settings of the pinsdaemon: load, save and send a test notification. */
export function usePinsNotificationSettings() {
  const { t } = useI18n();
  const rig = ref(null);
  const ntfyToken = ref('');
  const loading = ref(false);
  const saving = ref(false);
  const testing = ref(false);
  const saved = ref(false);
  const testSent = ref(false);
  const errorMessage = ref('');

  async function load() {
    loading.value = true;
    errorMessage.value = '';
    try {
      const settings = await apiPinsService.getPinsNotificationSettings();
      sessionNotificationState.relayAvailable = isRigSettings(settings);
      if (isRigSettings(settings)) rig.value = settings;
    } catch (error) {
      if (error?.response?.status === 404) {
        sessionNotificationState.relayAvailable = false;
      } else {
        errorMessage.value = t(`${k}.loadError`, { message: messageFrom(error) });
      }
    } finally {
      loading.value = false;
    }
  }

  async function save() {
    if (!rig.value) return;
    saving.value = true;
    saved.value = false;
    errorMessage.value = '';
    try {
      // hasToken is read-only; an empty token field keeps the stored token.
      const ntfy = {
        enabled: rig.value.ntfy.enabled,
        url: rig.value.ntfy.url,
        minSeverity: rig.value.ntfy.minSeverity,
        ...(ntfyToken.value ? { token: ntfyToken.value } : {}),
      };
      const stored = await apiPinsService.updatePinsNotificationSettings({
        includeSystem: rig.value.includeSystem,
        temperatureThresholdC: rig.value.temperatureThresholdC,
        diskFreeThresholdGb: rig.value.diskFreeThresholdGb,
        ntfy,
      });
      // Whatever else answered: the entries on screen stay as they are.
      if (!isRigSettings(stored)) throw new Error('invalid response');
      rig.value = stored;
      ntfyToken.value = '';
      saved.value = true;
    } catch (error) {
      errorMessage.value = t(`${k}.saveError`, { message: messageFrom(error) });
    } finally {
      saving.value = false;
    }
  }

  async function sendTest() {
    testing.value = true;
    testSent.value = false;
    errorMessage.value = '';
    try {
      const answer = await apiPinsService.sendPinsTestNotification({
        severity: 'warning',
        message: t(`${k}.testMessage`),
        delaySeconds: TEST_DELAY_SECONDS,
      });
      if (!Number.isFinite(answer?.delaySeconds)) throw new Error('invalid response');
      testSent.value = true;
    } catch (error) {
      errorMessage.value = messageFrom(error);
    } finally {
      testing.value = false;
    }
  }

  return {
    rig,
    ntfyToken,
    loading,
    saving,
    testing,
    saved,
    testSent,
    errorMessage,
    load,
    save,
    sendTest,
  };
}
