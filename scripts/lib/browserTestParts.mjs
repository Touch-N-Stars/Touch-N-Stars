// Splits the browser tests into parts that share nothing: each runs in a process of its own, with
// its own Chrome and fake backend. They mostly wait for the app, so running them side by side
// takes about as long as the longest one.
import { spawn } from 'node:child_process';
import os from 'node:os';

const MAIN_ACTION_SHARDS = 5;
const LANGUAGE_SHARDS = 3;

/** Deals the names out in turns, so that slow neighbours in the list end up in different shards. */
export function shard(names, count) {
  const shards = Array.from({ length: Math.min(count, names.length) }, () => []);
  names.forEach((name, index) => shards[index % shards.length].push(name));
  return shards;
}

/**
 * The names of the parts, `group:detail`, the longest first.
 * @param {object} selection
 * @param {string[]} selection.groups any of pages, tppa, main-actions, device-problems, atlas-framing
 * @param {string[]} selection.viewports
 * @param {string[]} selection.mainActions names for checkMainActions()
 * @param {string[]} selection.languages those of the app
 */
export function listParts({ groups, viewports, mainActions, languages }) {
  const partsOf = {
    'atlas-framing': () => ['atlas-framing:framing'],
    pages: () => viewports.map((name) => `pages:${name}`),
    tppa: () => viewports.map((name) => `tppa:${name}`),
    'main-actions': () =>
      shard(mainActions, MAIN_ACTION_SHARDS).map((names) => `main-actions:${names.join(',')}`),
    'device-problems': () =>
      ['en', 'de'].flatMap((language) =>
        ['equipment', 'start'].map((area) => `device-problems:${language},${area}`)
      ),
    'atlas-languages': () =>
      shard(languages, LANGUAGE_SHARDS).map((names) => `atlas-framing:${names.join(',')}`),
  };
  return Object.keys(partsOf)
    .filter((group) => groups.includes(group === 'atlas-languages' ? 'atlas-framing' : group))
    .flatMap((group) => partsOf[group]());
}

function runPart(script, part, extraArgs) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = spawn(process.execPath, [script, `--part=${part}`, ...extraArgs], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const collect = (chunk) => (output += chunk);
    child.stdout.setEncoding('utf8').on('data', collect);
    child.stderr.setEncoding('utf8').on('data', collect);
    child.once('error', (error) => collect(`${error.stack}\n`));
    child.once('close', (code) =>
      resolve({ part, code, output, seconds: Math.round((Date.now() - startedAt) / 1000) })
    );
  });
}

/** Runs the parts side by side and returns the failed ones. The output of a part stays together. */
export async function runParts(script, parts, { jobs, extraArgs = [] }) {
  const queue = [...parts];
  const failed = [];
  const worker = async () => {
    while (queue.length > 0) {
      const result = await runPart(script, queue.shift(), extraArgs);
      console.log(`\n=== ${result.part} (${result.seconds} s)\n${result.output.trimEnd()}`);
      if (result.code !== 0) failed.push(result);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, parts.length) }, worker));
  return failed;
}

// Leaves room for other work: on a busy machine the layout settles later than the checks expect
export const defaultJobs = () => Math.max(2, Math.floor((os.availableParallelism() * 2) / 3));
