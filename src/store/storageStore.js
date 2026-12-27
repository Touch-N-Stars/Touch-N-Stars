// The USB drives at the computer of the rig and the copy that runs there. Written by
// services/rig/listTopics.js; the commands are in services/rig/storageCommands.js.
import { defineStore } from 'pinia';

const COPY = 'storage.copy';
const TRANSFERS = ['files.copy', 'files.move'];

export const useStorageStore = defineStore('storageStore', {
  state: () => ({
    // null: this rig cannot tell, or not right now
    drives: null,
    // The job that runs, whoever started it
    copy: null,
    // The one that ended last
    lastCopy: null,
    dismissedId: null,
    // Of the last job that ran: one that failed does not say which drive it was about
    copyDrive: { job: null, drive: null },
    // The job that copies or moves files between folders
    transfer: null,
  }),

  getters: {
    // The same plugins that know USB drives copy and move files and make thumbnails.
    offersFiles: ({ drives }) => drives !== null,
    lastCopyDrive: ({ lastCopy, copyDrive }) =>
      lastCopy?.result?.drive ?? (lastCopy?.id === copyDrive.job ? copyDrive.drive : null),
    readyDrives: ({ drives }) => (drives ?? []).filter(({ state }) => state === 'ready'),
    // Null once the user has read it
    shownCopy: ({ lastCopy, dismissedId }) => (lastCopy?.id === dismissedId ? null : lastCopy),
    // The app was closed when it failed, so it is not known which drive it was about
    unassignedFailure() {
      const isUnassigned = this.shownCopy?.state === 'failed' && !this.lastCopyDrive;
      return isUnassigned && !this.copy ? this.shownCopy : null;
    },
    // Windows takes an ejected drive off the list at once. With another drive in use it could be taken for that one.
    isDoneWithoutDrive({ drives, copy }) {
      const result = this.shownCopy?.result;
      const inUse = ['ready', 'preparing', 'readOnly'];
      return (
        Boolean(result?.ejected) &&
        !copy &&
        !(drives ?? []).some(({ id, state }) => id === result.drive || inUse.includes(state))
      );
    },
  },

  actions: {
    showDrives({ drives }) {
      const isListed = (id) => drives.some((drive) => drive.id === id);
      const pulled = (this.drives ?? []).find(
        ({ id, state }) => state === 'ejected' && !isListed(id)
      );
      // What it says is about a drive that is no longer there.
      if (pulled && pulled.id === this.lastCopy?.result?.drive) this.dismissCopy();
      this.drives = drives;
    },

    showJobs(jobs) {
      const copies = jobs.filter(({ type }) => type === COPY);
      this.copy = copies.find(({ state }) => state === 'running') ?? null;
      if (this.copy?.progress) {
        this.copyDrive = { job: this.copy.id, drive: this.copy.progress.drive };
      }
      this.transfer =
        jobs.find(({ type, state }) => TRANSFERS.includes(type) && state === 'running') ?? null;
      this.lastCopy = copies.filter(({ state }) => state !== 'running').at(-1) ?? null;
    },

    dismissCopy() {
      this.dismissedId = this.lastCopy?.id ?? null;
    },

    forgetDrives() {
      this.drives = null;
    },

    forgetJobs() {
      this.copy = null;
      this.lastCopy = null;
      this.transfer = null;
    },
  },

  // What the user has read stays read when the app is opened again.
  persist: { pick: ['dismissedId'] },
});
