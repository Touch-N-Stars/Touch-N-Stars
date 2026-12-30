// Fakes for a failed request, shaped exactly like the app sees them. Test-only code.
//
// The global axios interceptor (src/utils/errorHandler.js) does not reject: an apiService method
// built on it RESOLVES with the object below when the backend answers with an error or is
// unreachable. A test that mocks such a method with `throw` or `Promise.reject` exercises a path
// the real app never takes - the bug stays hidden behind a green test.
//
//   t.mock.method(apiService, 'cameraAction', async () => apiFailure(500, { Error: 'busy' }));
//
// Only the methods listed in src/services/__tests__/apiServiceErrorContract.snapshot.json reject
// for real; mock those with a rejection.
import { failedRequestData } from '@/utils/errorHandler';

/** What a failed request on the global axios instance resolves to (the response's data). */
export function apiFailure(status, body) {
  return failedRequestData({ status, body });
}

/** What an unreachable backend resolves to on the global axios instance. */
export function apiNetworkFailure(message = 'Network Error') {
  return failedRequestData({ networkMessage: message });
}
