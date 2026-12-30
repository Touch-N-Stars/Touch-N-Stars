// Regenerates the snapshot of apiService methods that reject on a failed request, used by
// src/services/__tests__/apiServiceErrorContract.test.js and by the lint rule
// tns/no-dead-axios-catch (eslint.config.js). Run after moving a method to or from a rejecting
// client such as rawHttp:
//   node --import ./scripts/test-loader.mjs scripts/dump-api-error-contract.mjs
import { writeFileSync } from 'node:fs';
import { probeApiServiceFailures } from '../src/test-helpers/apiErrorContract.js';

const { rejecting, probed } = await probeApiServiceFailures();
const target = new URL(
  '../src/services/__tests__/apiServiceErrorContract.snapshot.json',
  import.meta.url
);
writeFileSync(target, JSON.stringify({ rejectsOnFailedRequest: rejecting }, null, 2) + '\n');
console.log(`Error contract written: ${rejecting.length} of ${probed} methods reject`);
process.exit(0);
