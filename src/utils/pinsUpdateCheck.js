// When the app looks for PINS updates by itself, and what it remembers of the last time.
// Pure helpers, no Vue, no stores.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whether a remembered check still describes this rig with the PINS it runs now. */
export const isSameRig = (record, { host, pinsVersion }) =>
  record?.host === host && record?.pinsVersion === pinsVersion;

/**
 * Once a day, and at once with another rig, another PINS or a new version of the app: after an
 * app update everybody takes the rest for up to date too.
 * @param {{ host, pinsVersion, appVersion, at }|null} record of the last successful check
 */
export function isUpdateCheckDue(record, { host, pinsVersion, appVersion, now }) {
  if (!isSameRig(record, { host, pinsVersion }) || record.appVersion !== appVersion) return true;
  const age = now - record.at;
  // A clock set back must not postpone the check
  return !(age >= 0 && age < DAY_MS);
}

/** Names what is pending, so that "Later" holds until something newer appears. */
export const pendingKey = (packages) =>
  packages
    .map(({ name, latestVersion }) => `${name}@${latestVersion ?? ''}`)
    .sort()
    .join();
