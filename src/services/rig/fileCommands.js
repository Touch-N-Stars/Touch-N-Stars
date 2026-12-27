// Files and folders of the computer of the rig, see "Files" in docs/rebuild/CONTRACT.md. Whether a
// rig offers this: offersFiles in the storage store.
import { getUrls } from '@/services/api/core';
import { cancelJob, finish } from './commandRunner';

/**
 * Copies or moves files and folders into another folder.
 * @param {string[]} paths
 * @param {string} target
 * @param {boolean} move
 * @returns {Promise<{ done: number, failed: number }>} once it is over
 * @throws {RigCommandError}
 */
export const transferFiles = (paths, target, move) =>
  finish(move ? 'files/move' : 'files/copy', { paths, target });

export const cancelTransfer = (job) => cancelJob(job.id);

/** The address of a small picture of a FITS or XISF file. */
export function thumbnailUrl({ path, lastModified, size }) {
  const params = new URLSearchParams({ path, version: `${lastModified} ${size}` });
  return `${getUrls().API_URL}v3/files/thumbnail?${params}`;
}
