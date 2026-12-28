// Installs the 3rd party package that brings an INDI driver, for the driver finders.
import apiPinsService from '@/services/apiPinsService';
import { findPackageAsset } from '@/utils/mountDriverCatalog';
import { buildIndiInstallPayload, parseIndiInstallJobId } from './indiInstallUtils';
import { pollJobUntilFinished } from './pinsJobPolling';

// The pinsdaemon answers 502 when it cannot reach the release server - in practice: PINS has
// no internet. Daemon requests reject on failure, so this takes the caught error.
export function isNoInternet(error) {
  return Number(error?.response?.status) === 502;
}

/**
 * Runs a daemon request and maps "PINS has no internet" to the string 'noInternet'.
 * Every other failure is thrown on.
 */
async function withoutInternetAsResult(request) {
  try {
    return await request();
  } catch (error) {
    if (isNoInternet(error)) return 'noInternet';
    throw error;
  }
}

/**
 * @param {{ packageName: string, type?: string, label?: string }} driver  type and label go into
 *   PINS' driver registry; leave both out when PINS finds its drivers itself
 * @returns {Promise<'installed'|'noInternet'|'packageMissing'>} anything else throws
 */
export async function installIndiDriver({ packageName, type, label }) {
  const list = await withoutInternetAsResult(() =>
    apiPinsService.getPinsIndi3rdpartyPackages({
      onlyNotInstalled: false,
      q: packageName,
    })
  );
  if (list === 'noInternet') return 'noInternet';
  if (!Array.isArray(list?.packages)) {
    throw new Error(list?.detail || 'no package list');
  }
  const asset = findPackageAsset(packageName, list.packages);
  if (!asset) return 'packageMissing';

  // Already installed but not in the driver list (an older install without registry entry) -
  // installing again rewrites the registry entry, which is what is missing.
  const started = await withoutInternetAsResult(() =>
    apiPinsService.installPinsIndi3rdparty(
      buildIndiInstallPayload(asset, type || label ? { type, label } : null)
    )
  );
  if (started === 'noInternet') return 'noInternet';
  const jobId = parseIndiInstallJobId(started);
  if (jobId) {
    const result = await pollJobUntilFinished(jobId);
    if (!result.success) throw new Error(result.result?.status || 'install failed');
  }
  await apiPinsService.rescanINDIDrivers();
  return 'installed';
}
