import { getPluginSocketUrl, isNinaApiForwarded } from '@/services/api/core';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';

/**
 * The address of a socket of the ninaAPI, null while the rig has not said that there is one.
 * @param {'socket'|'tppa'} name
 */
export function ninaSocketUrl(name) {
  if (isNinaApiForwarded()) return getPluginSocketUrl(`/ws/nina/${name}`);
  const port = apiStore().apiPort;
  if (port === null || port === undefined) return null;
  const host = useSettingsStore().connection.ip || window.location.hostname;
  return `ws://${host}:${port}/v2/${name}`;
}
