import { readFileSync } from 'node:fs';
import { defineConfig, globalIgnores } from 'eslint/config';
import vue from 'eslint-plugin-vue';
import vueParser from 'vue-eslint-parser';
import noDeadAxiosCatch from './scripts/lib/eslint/noDeadAxiosCatch.mjs';

// apiService methods that really reject on a failed request; verified against the methods by
// src/services/__tests__/apiServiceErrorContract.test.js.
const { rejectsOnFailedRequest } = JSON.parse(
  readFileSync(
    new URL('./src/services/__tests__/apiServiceErrorContract.snapshot.json', import.meta.url),
    'utf8'
  )
);

// The connections to the rig have one owner (docs/rebuild/GUIDELINES.md). New sockets and hubs are
// counted by the ratchet (directConnections); this keeps everyone else away from their parts.
const RIG_CONNECTIONS = [
  {
    group: ['**/rig/legacy/*', '@microsoft/signalr'],
    message: 'Use the topics of src/services/rig/rigConnections.js.',
  },
  {
    group: ['**/rig/rigCommands', '**/rig/rigJobs', '**/rig/deviceCommands'],
    message:
      'Use the methods of apiService: src/services/rig/deviceCommands.js decides where a command goes.',
  },
];
// no-restricted-imports does not see import().
const RIG_CONNECTIONS_DYNAMIC = {
  selector: String.raw`ImportExpression[source.value=/\u002Frig\u002Flegacy\u002F|^@microsoft\u002Fsignalr/]`,
  message: RIG_CONNECTIONS[0].message,
};
const BACKEND_URLS = {
  group: ['**/services/api/core', '**/services/api/core.js'],
  importNames: ['getUrls'],
  message: 'Backend URLs stay in src/services/: add the call to apiService.',
};

// What the browser brings along, for no-undef. On purpose only the names in use: a full list holds
// `name`, `event`, `status` and the like, and would hide a forgotten import or variable.
const BROWSER_GLOBALS = [
  'AbortController',
  'atob',
  'Blob',
  'btoa',
  'cancelAnimationFrame',
  'clearInterval',
  'clearTimeout',
  'console',
  'crypto',
  'CSS',
  'CustomEvent',
  'document',
  'DOMParser',
  'Event',
  'EventSource',
  'EventTarget',
  'fetch',
  'FileReader',
  'FormData',
  'getComputedStyle',
  'Image',
  'ImageData',
  'indexedDB',
  'IntersectionObserver',
  'localStorage',
  'location',
  'navigator',
  'OffscreenCanvas',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'ResizeObserver',
  'Response',
  'self',
  'sessionStorage',
  'setInterval',
  'setTimeout',
  'structuredClone',
  'TextDecoder',
  'TextEncoder',
  'URL',
  'URLSearchParams',
  'WebSocket',
  'window',
  'Worker',
];
const readonly = (names) => Object.fromEntries(names.map((name) => [name, 'readonly']));

export default defineConfig([
  globalIgnores([
    '**/node_modules/**',
    '**/.cache/**',
    '**/dist/**',
    '**/public/**',
    '**/.github/**',
    '**/android/**',
    '**/Logo/**',
    '**/resources/**',
    '**/scripts/**',
  ]),

  {
    files: ['**/*.vue', '**/*.js'],
    languageOptions: {
      parser: vueParser,
      parserOptions: {
        parser: 'espree',
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
      globals: {
        ...readonly(BROWSER_GLOBALS),
        defineProps: 'readonly',
        defineEmits: 'readonly',
        defineExpose: 'readonly',
        withDefaults: 'readonly',
      },
    },
    plugins: {
      vue,
      tns: { rules: { 'no-dead-axios-catch': noDeadAxiosCatch } },
    },
    rules: {
      // The global axios interceptor never rejects, so `catch (e) { e.response }` around its
      // calls is dead code. Existing hits are frozen in eslint-suppressions.json; fixing one
      // means pruning it there (npm run lint:prune).
      'tns/no-dead-axios-catch': ['error', { rejectingApiServiceMethods: rejectsOnFailedRequest }],
      // The build does not notice a name that exists nowhere; it only fails when the line runs.
      'no-undef': 'error',
      'no-console': process.env.NODE_ENV === 'production' ? 'warn' : 'off',
      'no-debugger': process.env.NODE_ENV === 'production' ? 'warn' : 'off',
      'no-alert': 'error',
      'no-unused-vars': [
        'warn',
        {
          vars: 'all',
          args: 'after-used',
          ignoreRestSiblings: false,
          caughtErrors: 'none', // <- HIER
        },
      ],
      'no-restricted-imports': ['error', { patterns: [...RIG_CONNECTIONS, BACKEND_URLS] }],
      'no-restricted-syntax': ['error', RIG_CONNECTIONS_DYNAMIC],
      'no-restricted-properties': [
        'error',
        {
          object: 'apiService',
          property: 'profileChangeValue',
          message:
            'Use useProfileSetting (src/composables/useProfileSetting.js) for profile values. Direct writes are reserved for the exceptions listed in eslint.config.js.',
        },
      ],
    },
  },

  // Run by Node.
  {
    files: ['*.config.js', '**/__tests__/**', 'src/test-helpers/**'],
    languageOptions: { globals: readonly(['process', 'setImmediate']) },
  },
  // Run by PocketBase, which brings its own names.
  {
    files: ['src/plugins/hardware-db/server/pb_hooks/**'],
    languageOptions: {
      globals: readonly(['$app', '$http', '$os', 'onRecordAfterCreateSuccess']),
    },
  },

  {
    files: ['src/services/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: RIG_CONNECTIONS }] },
  },
  {
    files: ['src/services/rig/**', '**/__tests__/**'],
    rules: { 'no-restricted-imports': 'off', 'no-restricted-syntax': 'off' },
  },
  // Frozen: they build backend URLs themselves until their area is migrated. Do not add files.
  {
    files: [
      // Plugins that bring their own requests (areas 13 and 14 in docs/rebuild/STATUS.md).
      'src/plugins/cone-error/api.js',
      'src/plugins/luckycapture/services/luckycapture.js',
      'src/plugins/mlastro-rpa/api.js',
      'src/plugins/perihelion/utils/addTargetToSequence.js',
      'src/plugins/perihelion/utils/fetchBrowseObjects.js',
      'src/plugins/perihelion/utils/fetchCometActivity.js',
      'src/plugins/perihelion/utils/fetchImportExport.js',
      'src/plugins/perihelion/utils/fetchPath.js',
      'src/plugins/perihelion/utils/fetchQuickTrackStatus.js',
      'src/plugins/perihelion/utils/fetchRate.js',
      'src/plugins/perihelion/utils/fetchSettings.js',
      'src/plugins/perihelion/utils/perihelionPairing.js',
      'src/plugins/perihelion/utils/quickTrack.js',
      'src/plugins/perihelion/utils/syncComets.js',

      // The job log of the PINS daemon, a socket of its own.
      'src/store/ninaPluginInstallStore.js',

      // Hands the address to the embedded renderer, which loads its data itself.
      'src/views/CelestiaAtlasView.vue',
    ],
    rules: { 'no-restricted-imports': ['error', { patterns: RIG_CONNECTIONS }] },
  },

  // Deliberate exceptions to the useProfileSetting rule. Adding a file here should be a
  // visible decision in review, so every group states why the helper does not fit.
  {
    files: [
      // The helper itself and its tests.
      'src/composables/useProfileSetting.js',
      '**/__tests__/**',

      // The value goes to the connected device first, the profile write follows it.
      'src/components/camera/setBinning.vue',
      'src/components/camera/setCameraUsbLimit.vue',
      'src/components/camera/setReadoutMode.vue',
      'src/components/camera/settingsPins/pinsSetCameraUsbLimit.vue',
      'src/components/camera/settingsPins/pinsSetFanSpeed.vue',
      'src/components/camera/settingsPins/pinsSetReadoutMode.vue',
      'src/components/focuser/settings/setFocuserReverse.vue',
      'src/components/guider/GuideCameraSettings.vue',
      'src/components/guider/PHD2/selectGuiderCam.vue',

      // Many values of many filters: one queue, so copying them to all filters does not send dozens
      // of writes at once.
      'src/composables/useFlatSetup.js',
      // Swapping two filters is many writes that count only together, or are taken back.
      'src/composables/useFilterList.js',

      // Values bound to a store instead of the profile snapshot.
      'src/components/camera/settingsCamera.vue',
      'src/store/hocusFocusStore.js',
      'src/store/store.js',

      // Equipment profile traps: driver/port writes with ordering rules (see the equipment skill).
      'src/components/equipment/SettingsOnStepXConnection.vue',
      'src/components/equipment/SettingsSerialConnection.vue',
      'src/components/equipment/selectIndi.vue',
      'src/components/setupWizard/IndiDriverSelect.vue',
      'src/utils/equipmentDevices.js',

      // One action writes several keys at once.
      'src/components/focuser/settings/setFocuserUseFilterOffset.vue',
      'src/components/mount/settings/MeridianFlipPresetPicker.vue',
      'src/components/mount/settings/MeridianFlipSettings.vue',
      'src/components/settings/image/FilePatternBuilder.vue',
      'src/utils/location.js',
      'src/utils/locationSyncUtils.js',

      // Actions and wizard steps that apply a computed value, not a bound setting.
      'src/components/focuser/hocus/HfSetupAssistant.vue',
      'src/components/mount/ButtonSetLocationSyncToMount.vue',
      'src/components/pins/system/TimeSyncSettings.vue',
      'src/components/profil/ProfilManagementModal.vue',
      'src/components/setupWizard/CameraSensorSettings.vue',
      'src/components/setupWizard/GuiderDitherCalculator.vue',
      'src/components/setupWizard/steps/WizardSlewRateStep.vue',
      'src/views/CameraPage.vue',
    ],
    rules: {
      'no-restricted-properties': 'off',
    },
  },
]);
