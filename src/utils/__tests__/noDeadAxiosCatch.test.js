import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import vueParser from 'vue-eslint-parser';
import rule from '../../../scripts/lib/eslint/noDeadAxiosCatch.mjs';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
});

const API = "import apiService from '@/services/apiService';\n";
const AXIOS = "import axios from 'axios';\n";
const options = [{ rejectingApiServiceMethods: ['fetchSequenceStatus', 'hocusfocus.tilter'] }];
const error = { messageId: 'deadResponse' };

ruleTester.run('no-dead-axios-catch', rule, {
  valid: [
    // The resolved value is checked: the intended pattern.
    {
      code: `${API}async function f() { const r = await apiService.cameraAction('info'); if (!r.Success) show(r.Error); }`,
      options,
    },
    // A catch that does not read the response (sync errors, logging) is fine.
    {
      code: `${API}async function f() { try { await apiService.cameraAction('x'); } catch (e) { console.error(e.message); } }`,
      options,
    },
    // Methods listed as rejecting really carry a response.
    {
      code: `${API}async function f() { try { await apiService.fetchSequenceStatus(); } catch (e) { return e.response?.status; } }`,
      options,
    },
    {
      code: `${API}async function f() { try { await apiService.hocusfocus.tilter(); } catch (e) { return e.response; } }`,
      options,
    },
    // An awaited call of unknown origin may reject through rawHttp: stay quiet.
    {
      code: `${API}async function f() { try { await apiService.cameraAction('x'); await store.load(); } catch (e) { return e.response; } }`,
      options,
    },
    // rawHttp and other instances reject.
    {
      code: `import { rawHttp } from './core';\nasync function f() { try { await rawHttp.get('/x'); } catch (e) { return e.response?.status; } }`,
      options,
    },
    {
      code: `${AXIOS}const http = axios.create();\nasync function f() { try { await http.get('/x'); } catch (e) { return e.response; } }`,
      options,
    },
    // Rethrowing a caught value inside the try may forward a real response.
    {
      code: `${API}async function f(prev) { try { await apiService.cameraAction('x'); throw prev; } catch (e) { return e.response; } }`,
      options,
    },
    // A local variable named like the facade, not imported from it.
    {
      code: `async function f(apiService) { try { await apiService.cameraAction('x'); } catch (e) { return e.response; } }`,
      options,
    },
    // .catch on a rejecting method.
    {
      code: `${API}apiService.fetchSequenceStatus().catch((e) => e.response);`,
      options,
    },
  ],

  invalid: [
    {
      code: `${API}async function f() { try { await apiService.cameraAction('x'); } catch (err) { show(err?.response?.data?.Error); } }`,
      options,
      errors: [error],
    },
    {
      code: `${AXIOS}async function f(url) { try { const r = await axios.get(url); return r.data; } catch (e) { if (e.response.status === 404) return null; } }`,
      options,
      errors: [error],
    },
    {
      code: `${AXIOS}async function f(url) { try { await axios({ url }); } catch (e) { const { response } = e; return response; } }`,
      options,
      errors: [error],
    },
    {
      code: `${API}async function f() { try { await apiService.cameraAction('x'); } catch ({ response }) { return response; } }`,
      options,
      errors: [error],
    },
    // Several envelope calls, a sleep in between and a fresh error thrown on Success: false.
    {
      code: `${API}async function f() { try { const r = await apiService.guiderStart(); await new Promise((ok) => setTimeout(ok, 10)); await apiService.guiderAction('stop'); if (!r.Success) throw new Error(r.Error); } catch (e) { return e.response?.status; } }`,
      options,
      errors: [error],
    },
    {
      code: `${API}async function f() { try { await Promise.all([apiService.a(), apiService.b()]); } catch (e) { return e.response; } }`,
      options,
      errors: [error],
    },
    {
      code: `${API}async function f() { try { await apiService.nightsummary.getReport(); } catch (e) { return e.response; } }`,
      options,
      errors: [error],
    },
    {
      code: `import { simpleGetRequest } from './core';\nasync function f(url) { try { return await simpleGetRequest(url); } catch (e) { return e.response?.data; } }`,
      options,
      errors: [error],
    },
    {
      code: `${API}apiService.cameraAction('x').then((r) => r.data).catch((e) => console.error(e.response));`,
      options,
      errors: [error],
    },
    {
      code: `<script setup>\n${API}async function f() { try { await apiService.cameraAction('x'); } catch (e) { msg.value = e.response?.data?.Error; } }\n</script>`,
      options,
      filename: 'Test.vue',
      languageOptions: { parser: vueParser },
      errors: [error],
    },
  ],
});
