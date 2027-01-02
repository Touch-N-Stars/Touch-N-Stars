// Copying images to a USB drive at the computer of the rig, see "Copying images to a USB drive" in
// docs/rebuild/CONTRACT.md. All of them throw a RigCommandError.
import { cancel, finish, start } from './commandRunner';
import { readRig } from './rigCommands';

// The whole image folder is read for it.
const PENDING_TIMEOUT_MS = 60000;

/** What a copy of all images to this drive would do. */
export const readPending = (drive) =>
  readRig(`storage/drives/${encodeURIComponent(drive)}/pending`, { timeout: PENDING_TIMEOUT_MS });

/**
 * Starts copying. Progress and end are in the storage store.
 * @param {string} drive its id
 * @param {object} [options]
 * @param {string[]} [options.paths] all images without it
 * @param {boolean} [options.fill] without room for all of them the newest ones there is room for
 * @param {boolean} [options.eject] the drive afterwards
 */
export const copyToDrive = (drive, options = {}) => start('storage/copy', { drive, ...options });

export const cancelCopy = () => cancel('storage.copy');

/** Resolves once the drive can be pulled out. */
export const ejectDrive = (drive) => finish('storage/eject', { drive });
