<template>
  <div
    ref="atlasContainer"
    class="celestia-atlas-container"
    :class="containerClasses"
    :style="{
      '--atlas-sky-inset': skyInset + 'px',
      '--atlas-width': atlasWidth + 'px',
      '--atlas-height': atlasHeight + 'px',
    }"
  >
    <div
      ref="viewerContainer"
      class="celestia-atlas-viewer"
      @contextmenu.prevent
      @lostpointercapture.capture="framingGesture.end"
      @pointerdown.capture="onSkyPointerDown"
      @pointermove.capture="onSkyPointerMove"
      @wheel.capture="holdSky"
      @pointerup.capture="
        skyPan.end($event);
        framingGesture.end($event);
      "
      @pointercancel.capture="
        skyPan.end($event);
        framingGesture.end($event);
      "
    />
    <canvas
      ref="secondaryFovCanvas"
      class="celestia-atlas-secondary-fov"
      @contextrestored="restoreSecondaryFrame"
    />

    <svg
      v-if="press"
      class="pointer-events-none fixed size-14 -translate-x-1/2 -translate-y-1/2 text-accent-action"
      :style="{ left: press.x + 'px', top: press.y + 'px' }"
      aria-hidden="true"
    >
      <circle
        cx="28"
        cy="28"
        r="25"
        fill="none"
        stroke="currentColor"
        stroke-width="4"
        pathLength="1"
        stroke-dasharray="1"
      >
        <animate attributeName="stroke-dashoffset" from="1" to="0" dur="600ms" fill="freeze" />
      </circle>
    </svg>
    <template v-if="original">
      <div
        class="celestia-atlas-crosshair pointer-events-none absolute inset-x-0 top-0 grid place-items-center text-accent-action text-2xl"
        aria-hidden="true"
      >
        +
      </div>
      <AtlasFramingEditor
        ref="framingEditor"
        v-model="draftAngle"
        :sequence-target="original.edit ? original.name : null"
        :busy="editBusy"
        :message="editMessage"
        :message-is-error="Boolean(editError)"
        @reset="resetDraft"
        @center="focusPoint(original.target)"
        @move="moveDraft"
        @apply="applyDraft"
        @cancel="cancelDraft"
      />
    </template>
    <button
      v-for="{ panel, x, y } in original ? [] : panelMarkers"
      :key="panel.number"
      :style="{ left: x + 'px', top: y + 'px' }"
      :aria-label="panel.name"
      class="absolute -translate-x-1/2 -translate-y-1/2 min-h-touch min-w-12 grid place-items-center rounded-full"
      @click="selectPlanTarget(panel)"
    >
      <span
        class="rounded-full bg-surface-1 border-2 border-accent-action text-content font-semibold px-2 min-w-8 leading-7"
        >{{ panel.number }}</span
      >
    </button>

    <!-- Header: search and settings. Everything else lives in the toolbar below. -->
    <div v-if="!original && ready" class="celestia-atlas-header">
      <div class="celestia-atlas-search-column">
        <div class="celestia-atlas-search">
          <div class="relative min-w-0 flex-1">
            <MagnifyingGlassIcon class="celestia-atlas-search-icon" aria-hidden="true" />
            <input
              id="atlas-search"
              v-model="searchQuery"
              class="tns-input celestia-atlas-search-input"
              type="search"
              :placeholder="t('components.framing.search.placeholder')"
              @focus="showCoordinates = false"
              @input="runSearch"
            />
          </div>
          <button
            type="button"
            class="celestia-atlas-header-button shrink-0 px-2 text-sm"
            ref="coordinateButton"
            :aria-expanded="showCoordinates"
            aria-controls="atlas-coordinates"
            @click="toggleCoordinates"
          >
            RA/Dec
          </button>
          <ul v-if="!showCoordinates && searchResults.length" class="celestia-atlas-results">
            <li v-for="result in searchResults" :key="result.catalogId || result.id">
              <button
                class="celestia-atlas-result"
                type="button"
                @click="selectSearchResult(result)"
              >
                {{ result.displayName || result.name || result.id }}
              </button>
            </li>
          </ul>
        </div>
        <AtlasCoordinateInput
          ref="coordinateInput"
          id="atlas-coordinates"
          v-show="showCoordinates"
          class="celestia-atlas-coordinates mt-1"
          @keydown.esc.stop.prevent="toggleCoordinates"
          @select="selectSearchResult"
        />
        <AtlasTonightPicks
          v-show="!showCoordinates"
          @select="selectTonightPick"
          @toggle="tonightOpen = $event"
        />
      </div>
      <CelestiaAtlasSettings
        :catalog-object-types="catalogFacets.objectTypes"
        :catalogue-groups="catalogFacets.catalogueGroups"
        :star-catalogue-groups="catalogFacets.starCatalogueGroups"
        :comet-refresh-state="cometRefreshState"
        :comet-refresh-count="cometRefreshCount"
        :comet-refresh-error="cometRefreshError"
        @refresh-comets="refreshCometData"
      />
    </div>

    <!-- One message slot above the toolbar: survey offer / progress, else landscape errors -->
    <div
      v-if="!original && orientationMessage"
      class="celestia-atlas-toast"
      role="status"
      data-testid="atlas-orientation-status"
    >
      {{ orientationMessage }}
    </div>
    <div
      v-else-if="!original && surveyBannerMode"
      class="celestia-atlas-toast"
      role="status"
      data-testid="atlas-survey-offer"
    >
      <template v-if="surveyBannerMode === 'progress'">
        <p class="text-sm text-content">
          {{
            t('components.celestiaAtlas.survey.offer_progress', {
              percent: Math.round(surveyStore.progressFraction * 100),
            })
          }}
        </p>
        <div class="celestia-atlas-survey-progress">
          <div :style="{ width: `${surveyStore.progressFraction * 100}%` }" />
        </div>
      </template>
      <template v-else>
        <p class="text-sm text-content">
          {{
            t(
              surveyStore.legacyFormat
                ? 'components.celestiaAtlas.survey.offer_text_legacy'
                : 'components.celestiaAtlas.survey.offer_text',
              {
                size: formatSurveyBytes(
                  estimateDssSurveyBytes(DSS_SURVEY_MIN_ORDER, DSS_SURVEY_BASE_ORDER)
                ),
              }
            )
          }}
        </p>
        <p v-if="surveyStore.actionError" class="text-xs text-status-danger">
          {{ surveyStore.actionError }}
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            class="tns-btn-primary w-auto! min-h-touch"
            type="button"
            :disabled="surveyStore.busy"
            @click="acceptSurveyOffer"
          >
            {{ t('components.celestiaAtlas.survey.offer_accept') }}
          </button>
          <button
            class="tns-btn-secondary w-auto! min-h-touch"
            type="button"
            @click="dismissSurveyOffer"
          >
            {{ t('components.celestiaAtlas.survey.offer_decline') }}
          </button>
        </div>
      </template>
    </div>
    <div
      v-else-if="!original && landscapeErrorMessage"
      class="celestia-atlas-toast celestia-atlas-toast-warning"
      role="status"
    >
      {{ landscapeErrorMessage }}
    </div>

    <!-- The one sheet: target, time or layers -->
    <AtlasSheet
      v-if="!original && ready"
      :open="activeSheet !== null"
      :title="sheetTitle"
      :peek="rulerScrubbing"
      @close="closeSheet"
    >
      <AtlasTargetPanel
        v-if="activeSheet === 'target'"
        :selection="selectedObjectCommand"
        :get-view-center="getAtlasViewCenter"
        :active="atlasVisible"
        :fov-available="showFovControls"
        :camera-fov="cameraFov"
        :missing-equipment-settings="hasMissingEquipmentSettings"
        :show-preview="surveyStore.installedOrder === null"
        :clock-utc-ms="clockMinuteUtcMs"
        default-target-name="SkyAtlas view"
        @edit="beginDraft()"
        @clear-selection="hideSelectedTargetDetails"
        @scrub="rulerScrubbing = $event"
      />
      <div v-else-if="activeSheet === 'clock'" class="grid gap-3">
        <div class="grid grid-cols-2 gap-2">
          <button class="tns-btn-secondary" type="button" @click="toggleClock">
            <PlayIcon v-if="clockPaused" class="h-5 w-5 shrink-0" />
            <PauseIcon v-else class="h-5 w-5 shrink-0" />
            <span>
              {{
                t(
                  clockPaused
                    ? 'components.celestiaAtlas.datetime.play'
                    : 'components.celestiaAtlas.datetime.pause'
                )
              }}
            </span>
          </button>
          <button class="tns-btn-primary" type="button" @click="resetClockToServer">
            {{ t('components.celestiaAtlas.datetime.now') }}
          </button>
        </div>
        <label class="grid gap-1 text-sm text-content-muted" for="atlas-clock-date">
          {{ t('components.celestiaAtlas.datetime.date') }}
          <input
            id="atlas-clock-date"
            v-model="clockDate"
            class="tns-input"
            type="date"
            @change="applyClockInput"
          />
        </label>
        <label class="grid gap-1 text-sm text-content-muted" for="atlas-clock-time">
          {{ t('components.celestiaAtlas.datetime.time') }}
          <input
            id="atlas-clock-time"
            v-model="clockTime"
            class="tns-input"
            type="time"
            @change="applyClockInput"
          />
        </label>
        <label class="grid gap-1 text-sm text-content-muted" for="atlas-clock-speed">
          <span class="flex justify-between gap-2">
            <span>{{ t('components.celestiaAtlas.datetime.speed') }}</span>
            <output class="font-mono tabular-nums text-content">
              {{ Math.pow(2, clockSpeedPower) }}×
            </output>
          </span>
          <input
            id="atlas-clock-speed"
            v-model.number="clockSpeedPower"
            class="h-11 w-full accent-accent-action"
            type="range"
            min="-10"
            max="10"
            step="1"
          />
        </label>
      </div>
      <AtlasLayersPanel v-else-if="activeSheet === 'layers'" />
    </AtlasSheet>

    <button
      v-if="!original && ready && settingsStore.celestiaAtlas.compassVisible !== false"
      class="celestia-atlas-compass"
      type="button"
      :class="{
        'is-tracking': orientationState === 'ACTIVE',
        'is-requesting': orientationState === 'REQUESTING_PERMISSION',
      }"
      :aria-label="`${t('components.celestiaAtlas.orientation.toggle')}: ${compassHeading}`"
      :aria-pressed="['ACTIVE', 'REQUESTING_PERMISSION', 'SUSPENDED'].includes(orientationState)"
      :aria-busy="orientationState === 'REQUESTING_PERMISSION'"
      :title="t('components.celestiaAtlas.orientation.toggle')"
      @click="toggleSkyOrientation"
      data-testid="atlas-compass"
    >
      <div class="celestia-atlas-compass-dial" aria-hidden="true">
        <span class="compass-n">N</span><span class="compass-e">E</span>
        <span class="compass-s">S</span><span class="compass-w">W</span>
        <span class="compass-needle" :style="{ transform: `rotate(${compassBearing}deg)` }" />
      </div>
      <strong class="celestia-atlas-compass-heading">{{ compassHeading }}</strong>
    </button>

    <AtlasToolbar
      v-if="!original && ready"
      :mount-connected="Boolean(store.mountInfo.Connected)"
      :mount-follow="mountFollow"
      :clock-paused="clockPaused"
      :clock-label="clockLabel"
      :clock-label-short="clockLabelShort"
      :active-sheet="activeSheet"
      :has-selection="selectedObjectCommand !== null"
      @focus-mount="focusMount"
      @toggle-follow="toggleMountFollow"
      @toggle-sheet="toggleSheet"
    />
    <div v-if="errorMessage" class="celestia-atlas-error" role="alert">
      {{ errorMessage }}
    </div>
    <div v-else-if="!ready" class="celestia-atlas-loading">
      {{ t('components.celestiaAtlas.loading') }}
    </div>
  </div>
</template>

<script setup>
import AtlasFramingEditor from '@/components/celestiaAtlas/AtlasFramingEditor.vue';
import { createFramingGesture, pointOnSky } from '@/integrations/celestiaAtlas/framingGesture';
import { useHaptics } from '@/composables/useHaptics';
import { dismissTopModal, isOnTop } from '@/composables/useModalEscape';
import { shallowRef, toRaw, computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  calculateCameraFieldOfView,
  createCelestiaAtlasViewer,
  equatorialToHorizontal,
} from '@acocalypso/celestia-atlas';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { useI18n } from 'vue-i18n';
import { useElementSize } from '@vueuse/core';
import { useOrientation } from '@/composables/useOrientation';
import { createOrientationSensorService } from '@/services/orientationSensorService';
import { createSkyOrientationController } from '@/integrations/celestiaAtlas/skyOrientationController';
import { createSkyObserverResolver } from '@/integrations/celestiaAtlas/skyOrientationLocation';
import { createSkyPanDetector } from '@/integrations/celestiaAtlas/skyOrientationGesture';
import { clockCompassBearing } from '@/integrations/celestiaAtlas/compassBearing';
import { apiStore } from '@/store/store';
import { useFramingStore } from '@/store/framingStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { useStatusBarStore } from '@/store/statusBarStore';
import { useToastStore } from '@/store/toastStore';
import { usePlanTerms } from '@/composables/usePlanTerms';
import { angularSeparationDeg } from '@/utils/astronomy';
import { createAtlasTarget, framingFovDeg } from '@/integrations/celestiaAtlas/handoff';
import {
  atlasSearchResultToTarget,
  ninaMountToAtlas,
  ninaObserverToAtlas,
  toAtlasCoordinates,
  toNinaJ2000Coordinates,
} from '@/integrations/celestiaAtlas/contracts';
import { panelOverview, projectPanels } from '@/integrations/celestiaAtlas/panelOverview';
import { atlasSelectionToCommandModel } from '@/integrations/celestiaAtlas/selectionModel';
import { buildEmbeddedAtlasCatalog } from '@/integrations/celestiaAtlas/catalogLayers';
import {
  buildAtlasCatalogFacets,
  buildAtlasStarFacets,
  normalizeAtlasFacetSelection,
} from '@/integrations/celestiaAtlas/catalogFilters';
import { normalizeAtlasMagnitudeLimit } from '@/integrations/celestiaAtlas/magnitudeFilters';
import { ATLAS_POSITION_ANGLE_CONVENTION } from '@/integrations/celestiaAtlas/positionAngle';
import {
  computeSecondaryFieldOfViewFrame,
  createSecondaryFramePainter,
} from '@/integrations/celestiaAtlas/secondaryFieldOfView';
import {
  CELESTIA_ATLAS_DATA_PATH,
  DSS_SURVEY_BASE_ORDER,
  DSS_SURVEY_MIN_ORDER,
  SKY_SURVEY_IDS,
  createSkySurveySource,
  estimateDssSurveyBytes,
  loadSkySurveyOrder,
  normalizeSkySurveyId,
  resolveCelestiaAtlasDataBaseUrl,
} from '@/integrations/celestiaAtlas/offlineSkySurvey';
import { getUrls } from '@/services/api/core';
import { useCelestiaAtlasSurveyStore } from '@/store/celestiaAtlasSurveyStore';
import { formatSurveyBytes } from '@/utils/formatSurveyBytes';
import { timeSync } from '@/utils/timeSync';
import { useHorizonStore } from '@/plugins/horizon-creator/store/horizonStore';
import { interpolateHorizon } from '@/plugins/horizon-creator/utils/horizon-utils';
import { isAppBackgrounded, useBackgroundAwarePolling } from '@/utils/appLifecycle';
import { resolveLandscapeSource } from '@/store/utils/celestiaAtlasLandscapeSource';
import apiService from '@/services/apiService';
import {
  downloadLiveCometCatalog,
  loadCachedCometCatalog,
  saveCachedCometCatalog,
} from '@/integrations/celestiaAtlas/cometCatalog';
import AtlasLayersPanel from '@/components/celestiaAtlas/AtlasLayersPanel.vue';
import AtlasSheet from '@/components/celestiaAtlas/AtlasSheet.vue';
import AtlasTargetPanel from '@/components/celestiaAtlas/AtlasTargetPanel.vue';
import AtlasCoordinateInput from '@/components/celestiaAtlas/AtlasCoordinateInput.vue';
import AtlasTonightPicks from '@/components/celestiaAtlas/AtlasTonightPicks.vue';
import AtlasToolbar from '@/components/celestiaAtlas/AtlasToolbar.vue';
import CelestiaAtlasSettings from '@/components/celestiaAtlas/CelestiaAtlasSettings.vue';
import { MagnifyingGlassIcon, PauseIcon, PlayIcon } from '@heroicons/vue/24/outline';

const store = apiStore();
const framingStore = useFramingStore();
const settingsStore = useSettingsStore();
const horizonStore = useHorizonStore();
const sequenceV2Store = useSequenceV2Store();
const statusBarStore = useStatusBarStore();
const toastStore = useToastStore();
const { seqT } = usePlanTerms();
// The DSS store drives the first-open offer; the active store is the survey shown as background.
const surveyStore = useCelestiaAtlasSurveyStore('dss');
const activeSurveyId = computed(() =>
  normalizeSkySurveyId(settingsStore.celestiaAtlas.skySurveySource)
);
const activeSurveyStore = computed(() => useCelestiaAtlasSurveyStore(activeSurveyId.value));
const { t } = useI18n();
const { isLandscape, orientation } = useOrientation();
const viewerContainer = ref(null);
const secondaryFovCanvas = ref(null);
const ready = ref(false);
const atlasVisible = ref(false);
const errorMessage = ref('');
const landscapeErrorMessage = ref('');
const ninaHorizonPoints = ref([]);
let ninaHorizonRequest = 0;
const showCoordinates = ref(false);
const tonightOpen = ref(false);
const coordinateButton = ref(null);
const coordinateInput = ref(null);

async function toggleCoordinates() {
  showCoordinates.value = !showCoordinates.value;
  await nextTick();
  if (showCoordinates.value) coordinateInput.value?.focus();
  else coordinateButton.value?.focus();
}

const searchQuery = ref('');
const searchResults = ref([]);
const selectedTarget = ref(null);
const catalogFacets = ref({ objectTypes: [], catalogueGroups: [], starCatalogueGroups: [] });
const mountFollow = ref(false);
const clockPaused = ref(false);
const clockLabel = ref('');
const clockLabelShort = ref('');
const compassBearing = ref(0);
const orientationState = ref('DISABLED');
const orientationMessage = ref('');
let orientationMessageTimer = null;
const skyOrientation = createSkyOrientationController({
  sensor: createOrientationSensorService(),
  getViewer: () => viewer,
  resolveObserver: createSkyObserverResolver(() => store.profileInfo?.AstrometrySettings),
  utcNow: () => timeSync.getServerTime(),
  onDirection: (direction) => {
    compassBearing.value = direction.azimuthDeg;
  },
  onStatus: ({ state, reason, lowAccuracy }) => {
    const previous = orientationState.value;
    orientationState.value = state;
    if (orientationMessageTimer !== null) clearTimeout(orientationMessageTimer);
    orientationMessage.value = '';
    let key = '';
    if (state === 'ACTIVE')
      key = lowAccuracy ? 'low_accuracy' : previous !== 'ACTIVE' ? 'hint' : '';
    if (state === 'UNAVAILABLE') key = 'unavailable';
    if (state === 'ERROR')
      key =
        reason === 'LOCATION_REQUIRED'
          ? 'location_required'
          : reason === 'PERMISSION_DENIED'
            ? 'permission_denied'
            : 'sensor_error';
    if (key) {
      orientationMessage.value = t(`components.celestiaAtlas.orientation.${key}`);
      if (key !== 'low_accuracy')
        orientationMessageTimer = setTimeout(() => {
          orientationMessage.value = '';
        }, 8000);
    }
  },
});
const skyPan = createSkyPanDetector(() => {
  if (orientationState.value !== 'DISABLED') void skyOrientation.disable();
});

// What a running framing edit started from; null while nothing is being framed. With `edit` set it
// changes one target of the sequence (store.skyAtlasPlan.edit), otherwise the atlas' own frame.
const original = shallowRef(null);
// The edit whose change is being written. It belongs to that edit only: a slow answer to one that
// was left meanwhile must not block the next.
const savingDraft = shallowRef(null);
const editBusy = computed(() => savingDraft.value !== null && savingDraft.value === original.value);
const editError = ref('');
const editMessage = computed(() => {
  if (!original.value?.edit) return '';
  if (editError.value) return editError.value;
  return cameraFov.value ? '' : t('components.framing.missingEquipmentSettings');
});
const draftAngle = ref(0);
const frameAngle = computed(() =>
  original.value ? draftAngle.value : Number(framingStore.rotationAngle ?? 0)
);
const press = ref(null);
const { tapLight } = useHaptics();
const framingGesture = createFramingGesture(
  (point) => {
    press.value = point;
  },
  ({ x, y }) => {
    if (!viewer || !atlasVisible.value || editBusy.value) return;
    const center = pointOnSky(
      viewer.getState(),
      viewerContainer.value.getBoundingClientRect(),
      x,
      y
    );
    if (!center) return;
    beginDraft(center);
    void tapLight();
  }
);

// While a change is being written the sky holds still, so that what is shown stays what is saved.
// pointerup still gets through: the viewer has to end a pan that has already begun.
function holdSky(event) {
  if (!editBusy.value) return false;
  event.preventDefault();
  event.stopPropagation();
  return true;
}
function onSkyPointerDown(event) {
  if (holdSky(event)) return;
  skyPan.down(event);
  framingGesture.down(event);
}
function onSkyPointerMove(event) {
  if (holdSky(event)) return;
  skyPan.move(event);
  framingGesture.move(event);
}

function focusPoint(center) {
  if (!viewer || !center || editBusy.value) return;
  viewer.focusTarget(center, viewer.getView().fovDeg);
}

function beginDraft(center) {
  if (!original.value) {
    const view = viewer.getView();
    const selection = toRaw(selectedTarget.value);
    const target = selection?.coordinates ?? view.center;
    original.value = { view, selection, target, sheet: activeSheet.value, angle: frameAngle.value };
    draftAngle.value = original.value.angle;
    stopFollowing();
    activeSheet.value = null;
    selectedTarget.value = null;
  }
  focusPoint(center ?? original.value.target);
}

function moveDraft(dx, dy, pixels) {
  const rect = viewerContainer.value.getBoundingClientRect();
  focusPoint(
    pointOnSky(
      viewer.getState(),
      rect,
      rect.left + rect.width / 2 + dx * pixels,
      rect.top + rect.height / 2 + dy * pixels
    )
  );
}

function resetDraft() {
  if (editBusy.value) return;
  draftAngle.value = original.value.angle;
  if (original.value.edit) viewer.focusTarget(original.value.target, original.value.fovDeg);
  else viewer.setView(original.value.view);
}

// Frames a target of the sequence instead of the atlas' own field. View, selection and sheet of
// the normal atlas come back when the edit ends.
function beginSequenceEdit(plan) {
  editError.value = '';
  original.value = {
    view: viewer.getView(),
    selection: toRaw(selectedTarget.value),
    sheet: activeSheet.value,
    target: plan.coordinates,
    angle: plan.positionAngle ?? 0,
    name: plan.name,
    edit: plan.edit,
    fovDeg: undefined,
  };
  draftAngle.value = original.value.angle;
  stopFollowing();
  activeSheet.value = null;
  selectedTarget.value = null;
  void fitSequenceEdit(plan.coordinates);
}

// Zooms so that the whole camera frame lies between the bars of the editor. Their size depends on
// the screen and the language, so they are measured. On a phone the lower one is much higher and as
// wide as the screen: there the sky ends behind it, which puts its centre between the two.
const framingEditor = ref(null);
const skyInset = ref(0);

async function fitSequenceEdit(center) {
  const draft = original.value;
  viewer.focusTarget(center, draft.fovDeg);
  await nextTick();
  if (original.value !== draft || !framingEditor.value) return;
  const sky = atlasContainer.value.getBoundingClientRect();
  const { top, bottom } = framingEditor.value.freeArea();
  const above = top - sky.top;
  const below = sky.bottom - bottom;
  const lowOrNarrow = sky.width <= 480 || sky.height < TIGHT_HEIGHT;
  skyInset.value = lowOrNarrow ? Math.max(0, below - above) : 0;
  const height = sky.height - skyInset.value;
  draft.fovDeg = framingFovDeg({
    cameraFov: cameraFov.value,
    width: sky.width,
    height,
    free: Math.min(height / 2 - above, sky.height - below - height / 2),
  });
  await nextTick();
  if (original.value !== draft) return;
  viewer.focusTarget(center, draft.fovDeg);
  fittedView = viewer.getView();
}

function cancelDraft() {
  if (!store.skyAtlasPlan?.edit) finishDraft(false);
  else if (!editBusy.value) store.showSkyAtlas = false;
}

// Escape and the Android back button leave the framing like Cancel does, also while the atlas is
// still loading. A dialog, the number pad or the screen lock above the atlas keeps it as it is.
const atlasContainer = ref(null);
let backButton = null;

function cancelFromTop() {
  if (isOnTop(atlasContainer.value)) cancelDraft();
}
function onFramingKeydown(event) {
  // Holding the key down that closed a dialog must not leave the edit below it as well.
  if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return;
  cancelFromTop();
}
// Every listener hears the back button, so it has to find out itself what the user wants to leave.
function onBackButton() {
  if (!dismissTopModal()) cancelFromTop();
}
function listenForLeaving(active) {
  if (active) {
    window.addEventListener('keydown', onFramingKeydown);
    // A registered listener replaces Capacitor's default, which leaves the page below.
    if (Capacitor.getPlatform() === 'android') {
      backButton ??= CapacitorApp.addListener('backButton', onBackButton);
    }
  } else {
    window.removeEventListener('keydown', onFramingKeydown);
    backButton?.then((handle) => handle.remove());
    backButton = null;
  }
}
watch(
  () => store.showSkyAtlas && Boolean(original.value || store.skyAtlasPlan?.edit),
  listenForLeaving,
  { immediate: true }
);

function applyDraft() {
  if (original.value?.edit) return applySequenceEdit();
  finishDraft(true);
}

// Writes position and rotation of the one target the edit was opened for. Nothing is slewed or
// rotated. After a failure the edit stays open, so the framing is not lost.
async function applySequenceEdit() {
  const draft = original.value;
  if (editBusy.value) return;
  const center = getAtlasViewCenter();
  const rotation = draftAngle.value;
  const moved =
    angularSeparationDeg(center.raDeg, center.decDeg, draft.target.raDeg, draft.target.decDeg) >
    1 / 3600;
  if (!moved && rotation === draft.angle) {
    store.showSkyAtlas = false;
    return;
  }

  savingDraft.value = draft;
  framingGesture.reset();
  editError.value = '';
  try {
    // A target that was only rotated keeps its exact coordinates.
    const { raDeg, decDeg } = moved ? center : draft.target;
    const result = await sequenceV2Store.applyDsoTargetEdit(draft.edit, {
      raDeg,
      decDeg,
      rotation,
    });
    const stillOpen = original.value === draft;
    if (result.ok) {
      showEditToast('success', 'saved', { name: draft.name });
      if (stillOpen) store.showSkyAtlas = false;
      return;
    }
    const message = result.locked
      ? seqT('controlsLockedMessage')
      : result.error || t('components.celestiaAtlas.sequenceEdit.unavailable');
    if (stillOpen) editError.value = message;
    // A lost connection has been reported already, see the watcher of the plan.
    else if (store.isBackendReachable) {
      toastStore.showToast({
        type: 'error',
        title: t('components.celestiaAtlas.editor.edit'),
        message,
      });
    }
  } finally {
    if (savingDraft.value === draft) savingDraft.value = null;
  }
}

function showEditToast(type, key, params) {
  toastStore.showToast({
    type,
    title: t('components.celestiaAtlas.editor.edit'),
    message: t(`components.celestiaAtlas.sequenceEdit.${key}`, params),
  });
}

function finishDraft(apply) {
  const before = original.value;
  if (!before) return;
  original.value = null;
  if (skyInset.value) {
    skyInset.value = 0;
    void nextTick(() => drawSecondaryFieldOfView());
  }
  if (apply) {
    framingStore.rotationAngle = draftAngle.value;
    activeSheet.value = 'target';
    queueViewPersistence(viewer.getView());
    // What was framed is the target now, not the object it started from.
    const framed = createAtlasTarget({
      name: atlasSelectionToCommandModel(before.selection)?.names[0],
      ...getAtlasViewCenter(),
    });
    chooseTarget(framed && { Name: framed.name, ...ninaPosition(framed.coordinates) });
  } else {
    viewer.setView(before.view);
    if (before.selection) keepingTarget(() => viewer.select(before.selection));
    selectedTarget.value = before.selection;
    activeSheet.value = before.sheet;
  }
}

// Hands what is picked in the atlas over to the rest of the app as the chosen target. Selecting
// something again that the app has chosen or left already is not a pick, see keepingTarget().
let keepsTarget = false;

function ninaPosition({ raDeg, decDeg }) {
  return { RA: raDeg, Dec: decDeg };
}

function chooseTarget(item) {
  if (keepsTarget) return;
  framingStore.chooseTarget(item);
  // The framing assistant may be the page below. The atlas itself is there already.
  framingStore.framingReloadKey++;
  appliedFramingReloadKey = framingStore.framingReloadKey;
}

function keepingTarget(select) {
  keepsTarget = true;
  try {
    select();
  } finally {
    keepsTarget = false;
  }
}

function toggleSkyOrientation() {
  if (['ACTIVE', 'REQUESTING_PERMISSION', 'SUSPENDED'].includes(orientationState.value)) {
    void skyOrientation.disable();
    return;
  }
  mountFollow.value = false;
  viewer?.setMountFollow(false);
  clockPaused.value = false;
  clockSpeedPower.value = 0;
  void skyOrientation.toggle();
}
const compassHeading = computed(() => {
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return `${directions[Math.round(compassBearing.value / 45) % 8]} ${compassBearing.value.toFixed(1)}°`;
});
// Which sheet is open: 'target' | 'clock' | 'layers' | null. Only one at a time.
const activeSheet = ref(null);
const clockDate = ref('');
const clockTime = ref('');
// Atlas time for the target card, rounded to the minute so the card's altitude
// chart is not redrawn on every one-second tick of the clock display.
const clockMinuteUtcMs = ref(null);
// True while the rotation ruler in the target sheet is being dragged.
const rulerScrubbing = ref(false);
const clockSpeedPower = ref(0);
const cometRefreshState = ref('idle');
const cometRefreshCount = ref(0);
const cometRefreshError = ref('');
let viewer = null;
let viewSaveTimer = null;
let pendingViewState = null;
let clockDisplayTimer = null;
let searchTimer = null;
let secondaryFovTimer = null;
let disposed = false;
const VIEW_STATE_KEY = 'tns.celestia-atlas.view';
const SEARCH_DEBOUNCE_MS = 120;

const { width: atlasWidth, height: atlasHeight } = useElementSize(atlasContainer);

// What opens over the sky needs height on a small screen. The guide graph then shrinks, if need
// be to its header, and comes back when it closes.
const SHEET_ROOM = { high: 430, low: 280 };
const FRAMING_ROOM = { high: 430, low: 230 };
const LOW_SCREEN = 520; // from here on sheets and framing editor are laid out flat
const pageRoom = computed(() => {
  if (!store.showSkyAtlas) return 0;
  const screen = isLandscape.value && orientation.value.height <= LOW_SCREEN ? 'low' : 'high';
  if (original.value) return FRAMING_ROOM[screen];
  const opened =
    activeSheet.value ||
    showCoordinates.value ||
    tonightOpen.value ||
    searchResults.value.length ||
    surveyBannerMode.value === 'offer';
  return opened ? SHEET_ROOM[screen] : 0;
});

const TIGHT_HEIGHT = 300;
const containerClasses = computed(() => ({
  // A status bar panel is open: the sky ends right above it
  'celestia-atlas-docked': statusBarStore.currentPanel !== null,
  'celestia-atlas-tight': atlasHeight.value > 0 && atlasHeight.value < TIGHT_HEIGHT,
  'celestia-atlas-panels': Boolean(store.skyAtlasPlan?.panels),
  'celestia-atlas-portrait': !isLandscape.value,
  'celestia-atlas-landscape': isLandscape.value,
  'celestia-atlas-has-sheet': activeSheet.value !== null,
  'celestia-atlas-has-compass': settingsStore.celestiaAtlas.compassVisible !== false,
}));
const showFovControls = computed(
  () =>
    ready.value &&
    Boolean(store.cameraInfo.Connected) &&
    Boolean(store.profileInfo?.TelescopeSettings?.FocalLength)
);
const selectedObjectCommand = computed(() => atlasSelectionToCommandModel(selectedTarget.value));
const sheetTitle = computed(() => {
  if (activeSheet.value === 'target') return t('components.celestiaAtlas.target.title');
  if (activeSheet.value === 'clock') return t('components.celestiaAtlas.datetime.title');
  if (activeSheet.value === 'layers') return t('components.celestiaAtlas.toolbar.layers');
  return '';
});

function toggleSheet(name) {
  if (activeSheet.value === name) {
    closeSheet();
    return;
  }
  if (name === 'clock') updateClockInputs();
  activeSheet.value = name;
}

// Closing the target sheet also drops the selection; the toolbar dot would otherwise
// promise a target the user has just dismissed.
function closeSheet() {
  if (activeSheet.value === 'target') selectedTarget.value = null;
  activeSheet.value = null;
}

function getAtlasViewCenter() {
  const center = viewer?.getView().center;
  return center ? toNinaJ2000Coordinates(center) : null;
}

function updateObserver() {
  if (!viewer || !store.profileInfo?.AstrometrySettings) return;
  void skyOrientation.disable();
  try {
    viewer.setObserver(ninaObserverToAtlas(store.profileInfo.AstrometrySettings));
  } catch (error) {
    console.warn('[Celestia Atlas] Invalid observer:', error.message);
  }
}

function initialObserver() {
  try {
    return ninaObserverToAtlas(store.profileInfo?.AstrometrySettings);
  } catch {
    // Manual browsing remains available before a profile has loaded. Sky
    // pointing separately requires a validated site or foreground GPS fix.
    return { latitudeDeg: 0, longitudeDeg: 0, elevationM: 0 };
  }
}

// Camera field of view from the active NINA profile; null while the profile
// lacks a usable pixel size / focal length / sensor size.
const cameraFov = computed(() => {
  const profile = store.profileInfo;
  const apertureMm = Number(profile?.TelescopeSettings?.Aperture);
  try {
    return calculateCameraFieldOfView({
      pixelSizeMicrons: Number(profile?.CameraSettings?.PixelSize),
      focalLengthMm: Number(profile?.TelescopeSettings?.FocalLength),
      sensorWidthPx: Number(profile?.FramingAssistantSettings?.CameraWidth),
      sensorHeightPx: Number(profile?.FramingAssistantSettings?.CameraHeight),
      ...(Number.isFinite(apertureMm) && apertureMm > 0 ? { apertureMm } : {}),
    });
  } catch {
    return null;
  }
});

// Same check as FramingPage.vue: without these two values no FOV can be drawn.
const hasMissingEquipmentSettings = computed(() => {
  const focalLength = store.profileInfo?.TelescopeSettings?.FocalLength;
  const pixelSize = store.profileInfo?.CameraSettings?.PixelSize;
  return !focalLength || focalLength <= 0 || !pixelSize || pixelSize <= 0;
});

function updateFieldOfView() {
  if (!viewer) return;
  const fov = cameraFov.value;
  if (!fov) {
    viewer.setFieldOfView(null);
    return;
  }
  viewer.setFieldOfView({
    widthDeg: fov.widthDeg,
    heightDeg: fov.heightDeg,
    rotationDeg: frameAngle.value,
    rotationConvention: ATLAS_POSITION_ANGLE_CONVENTION,
    // A sequence target is a single field, whatever mosaic the atlas is set to.
    mosaic:
      framingStore.isMosaicMode && !original.value?.edit
        ? {
            columns: Number(framingStore.mosaicCols),
            rows: Number(framingStore.mosaicRows),
            overlapPercent: Number(framingStore.mosaicOverlap),
          }
        : undefined,
  });
}

// Draws the "actual" frame from the last plate solve as a second, dashed
// overlay on top of the package's own canvas, concentric with the primary
// frame from updateFieldOfView() — the package itself only supports one FOV
// slot (see docs/features/platesolve-camera-rotation.md, "Open questions").
let paintSecondaryFrame = createSecondaryFramePainter();

function restoreSecondaryFrame() {
  paintSecondaryFrame = createSecondaryFramePainter();
  drawSecondaryFieldOfView();
}

function drawSecondaryFieldOfView(atlasState) {
  const canvas = secondaryFovCanvas.value;
  if (!canvas || !viewer) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const panels = store.skyAtlasPlan?.panels;
  const fov = cameraFov.value;
  if (!panels && !fov) {
    paintSecondaryFrame(canvas, null, false, dpr);
    return;
  }

  const state = atlasState ?? viewer.getState();
  if (panels) {
    panelMarkers.value = projectPanels(
      panels,
      state,
      state.utcMs,
      canvas.clientWidth,
      canvas.clientHeight
    );
  }
  if (!fov) {
    paintSecondaryFrame(canvas, null, false, dpr);
    return;
  }

  const hasSolved = framingStore.hasSolvedRotation;
  const angleDeg = hasSolved ? framingStore.solvedRotationAngle : frameAngle.value;
  const frame = computeSecondaryFieldOfViewFrame({
    view: state.view,
    observer: state.observer,
    coordinateMode: state.coordinateMode,
    utcMs: state.utcMs,
    widthDeg: fov.widthDeg,
    heightDeg: fov.heightDeg,
    angleDeg,
    containerWidth: canvas.clientWidth,
  });
  paintSecondaryFrame(canvas, frame, hasSolved, dpr);
}

function startSecondaryFovTimer() {
  if (secondaryFovTimer !== null) return;
  secondaryFovTimer = setInterval(drawSecondaryFieldOfView, 1000);
}

function stopSecondaryFovTimer() {
  if (secondaryFovTimer === null) return;
  clearInterval(secondaryFovTimer);
  secondaryFovTimer = null;
}

// Targets loaded "into framing" elsewhere (favourites list, FITS plate solve,
// sequence container) bump framingStore.framingReloadKey. The atlas answers by
// centring on the stored coordinates — immediately when visible, otherwise on
// the next time it becomes visible. The store is not persisted, so a key > 0
// on mount means a target was loaded before the atlas was first opened.
let appliedFramingReloadKey = 0;
let framingFocusPending = false;

const panelMarkers = ref([]);

// Zoom that shows the whole camera frame or mosaic of a plan
function planFovDeg(plan) {
  return framingFovDeg({
    cameraFov: cameraFov.value,
    mosaic: plan.mosaic,
    width: viewerContainer.value.clientWidth,
    height: viewerContainer.value.clientHeight,
  });
}

function selectPlanTarget(target, fovDeg) {
  stopFollowing();
  framingStore.rotationAngle = target.positionAngle ?? 0;
  const selection = atlasSearchResultToTarget({
    id: target.name,
    name: target.name,
    coordinates: target.coordinates,
  });
  viewer.focusTarget(selection, fovDeg);
  viewer.select(selection);
}

watch(
  () => [ready.value, store.showSkyAtlas, store.skyAtlasPlan],
  async (_current, [, , previousPlan]) => {
    panelMarkers.value = [];
    const plan = store.skyAtlasPlan;
    // Closed, another target or another connection: whatever ends an edit leaves nothing behind.
    if (original.value?.edit && original.value.edit !== plan?.edit) finishDraft(false);
    if (previousPlan?.edit && !plan && !store.isBackendReachable) {
      showEditToast('warning', 'connectionLost');
    }
    if (!store.showSkyAtlas) {
      if (plan?.edit) {
        finishDraft(false);
        // The page below was hidden, which made the window forget how far it was scrolled. It
        // only takes up its height again once v-show has been applied.
        void nextTick(() => window.scrollTo(0, plan.edit.scrollY));
      } else if (plan) {
        closeSheet();
      }
      store.skyAtlasPlan = null;
      return;
    }
    if (!ready.value || !plan) return;
    // A cached atlas is still hidden until the parent applies v-show.
    await nextTick();
    if (disposed || !store.showSkyAtlas || plan !== store.skyAtlasPlan) return;
    finishDraft(false);
    if (plan.edit) {
      beginSequenceEdit(plan);
      return;
    }
    closeSheet();
    selectedTarget.value = null;
    searchQuery.value = '';
    searchResults.value = [];
    showCoordinates.value = false;
    if (!plan.panels) {
      keepingTarget(() => selectPlanTarget(plan, planFovDeg(plan)));
      return;
    }
    stopFollowing();
    fitAtlasPanels(plan.panels);
  },
  { flush: 'post' }
);

function fitAtlasPanels(panels) {
  const canvas = secondaryFovCanvas.value;
  const { center, fovDeg } = panelOverview(panels, canvas.clientWidth, canvas.clientHeight);
  viewer.focusTarget(center, fovDeg);
  fittedView = viewer.getView();
}

// The mosaic and the camera frame of an edited target have to fit the turned screen as well, and
// what a guide graph leaves of it. Unless the screen was turned, a view the user has zoomed or
// moved since stays: a status bar panel may change its height at any time.
let fittedView = null;
let fittedSideways = null;
const showsFittedZoom = () =>
  Math.abs(viewer.getView().fovDeg / (fittedView?.fovDeg ?? Infinity) - 1) < 0.01;
const showsFittedCenter = () => {
  const { center } = viewer.getView();
  const near = (key) => Math.abs(center[key] - (fittedView?.center[key] ?? Infinity)) < 0.001;
  return near('raDeg') && near('decDeg');
};
watch(
  [atlasWidth, atlasHeight],
  ([width, height]) => {
    if (!width || !height || !ready.value || !store.showSkyAtlas) return;
    const turned = fittedSideways !== null && fittedSideways !== isLandscape.value;
    fittedSideways = isLandscape.value;
    if (original.value?.edit) {
      if (turned || showsFittedZoom()) void fitSequenceEdit(viewer.getView().center);
      return;
    }
    const panels = store.skyAtlasPlan?.panels;
    if (
      panels &&
      !activeSheet.value &&
      !selectedTarget.value &&
      !mountFollow.value &&
      orientationState.value !== 'ACTIVE' &&
      (turned || (showsFittedZoom() && showsFittedCenter()))
    ) {
      fitAtlasPanels(panels);
    }
  },
  { flush: 'post' }
);

function stopFollowing() {
  void skyOrientation.disable();
  if (mountFollow.value) {
    mountFollow.value = false;
    viewer.setMountFollow(false);
  }
}

function focusFramingTarget() {
  if (!viewer) return;
  let center;
  try {
    center = toAtlasCoordinates({
      raDeg: Number(framingStore.RAangle),
      decDeg: Number(framingStore.DECangle),
      frame: 'J2000',
    });
  } catch (error) {
    console.warn('[Celestia Atlas] Ignored invalid framing target:', error.message);
    return;
  }
  stopFollowing();
  // The name belongs to these coordinates only as long as nobody has moved on from them. Without
  // it the panel would go on offering the object that was selected before.
  const item = framingStore.selectedItem;
  if (item?.Name && item.RA === framingStore.RAangle && item.Dec === framingStore.DECangle) {
    const target = atlasSearchResultToTarget({
      id: item.Name,
      name: item.Name,
      coordinates: center,
    });
    viewer.focusTarget(target);
    keepingTarget(() => viewer.select(target));
    return;
  }
  selectedTarget.value = null;
  viewer.focusTarget(center);
}

function applyFramingReload() {
  const key = framingStore.framingReloadKey;
  if (key === appliedFramingReloadKey) return;
  // Comes after the edit of a sequence target, see updateVisibility()
  if (original.value?.edit) {
    framingFocusPending = true;
    return;
  }
  finishDraft(false);
  if (!ready.value || !store.showSkyAtlas) {
    framingFocusPending = true;
    return;
  }
  appliedFramingReloadKey = key;
  framingFocusPending = false;
  focusFramingTarget();
}

function toggleMountFollow() {
  void skyOrientation.disable();
  mountFollow.value = !mountFollow.value;
  viewer?.setMountFollow(mountFollow.value);
}

function focusMount() {
  void skyOrientation.disable();
  viewer?.focusMount();
}

function toggleClock() {
  void skyOrientation.disable();
  clockPaused.value = !clockPaused.value;
  viewer?.setTimeRate(clockPaused.value ? 0 : Math.pow(2, clockSpeedPower.value));
  updateClockLabel();
}

function updateClockInputs() {
  if (!viewer) return;
  const date = new Date(viewer.getTime());
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  clockDate.value = local.toISOString().slice(0, 10);
  clockTime.value = local.toISOString().slice(11, 16);
}

function applyClockInput() {
  if (!viewer || !clockDate.value || !clockTime.value) return;
  void skyOrientation.disable();
  const value = new Date(`${clockDate.value}T${clockTime.value}:00`);
  if (!Number.isNaN(value.getTime())) viewer.setTime(value.getTime());
  updateClockLabel();
}

async function resetClockToServer() {
  await timeSync.ensureSync();
  viewer?.setTime(timeSync.getServerTime());
  updateClockInputs();
  updateClockLabel();
}

function updateClockLabel() {
  if (!viewer) return;
  updateCompass({ clockTick: true });
  const time = new Date(viewer.getTime());
  clockMinuteUtcMs.value = Math.floor(time.getTime() / 60000) * 60000;
  clockLabel.value = time.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  clockLabelShort.value = time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function updateCompass({ clockTick = false } = {}) {
  if (!viewer || settingsStore.celestiaAtlas.compassVisible === false) return;
  const state = viewer.getState();
  const horizontal = equatorialToHorizontal(state.view.center, state.observer, state.utcMs);
  const bearing = ((horizontal.azimuthDeg % 360) + 360) % 360;
  compassBearing.value =
    clockTick && orientationState.value !== 'ACTIVE'
      ? clockCompassBearing(compassBearing.value, bearing)
      : bearing;
  return state;
}

function startClockDisplay() {
  updateClockLabel();
  if (clockDisplayTimer === null) clockDisplayTimer = setInterval(updateClockLabel, 1000);
}

function stopClockDisplay() {
  if (clockDisplayTimer !== null) clearInterval(clockDisplayTimer);
  clockDisplayTimer = null;
}

function queueViewPersistence(viewState) {
  pendingViewState = viewState;
  if (viewSaveTimer !== null) clearTimeout(viewSaveTimer);
  viewSaveTimer = setTimeout(() => {
    sessionStorage.setItem(VIEW_STATE_KEY, JSON.stringify(pendingViewState));
    viewSaveTimer = null;
  }, 200);
}

function updateMount() {
  if (!viewer) return;
  try {
    viewer.setMountPosition(ninaMountToAtlas(store.mountInfo, Date.now()));
  } catch (error) {
    viewer.setMountPosition(null);
    console.warn('[Celestia Atlas] Mount marker omitted:', error.message);
  }
}

function updateDisplayOptions() {
  if (!viewer) return;
  // A plan is often made before its target has risen: while a sequence target is edited, neither
  // the horizon nor the ground hides what is being framed.
  const wholeSky = Boolean(original.value?.edit);
  viewer.setDisplayOptions({
    grid: Boolean(settingsStore.celestiaAtlas.equatorialLinesVisible),
    azimuthalGrid: Boolean(settingsStore.celestiaAtlas.azimuthalLinesVisible),
    meridian: Boolean(settingsStore.celestiaAtlas.meridianLinesVisible),
    ecliptic: Boolean(settingsStore.celestiaAtlas.eclipticLinesVisible),
    atmosphere: Boolean(settingsStore.celestiaAtlas.atmosphereVisible),
    milkyWay: false,
    skySurvey: settingsStore.celestiaAtlas.skySurveyVisible !== false,
    constellations: Boolean(settingsStore.celestiaAtlas.constellationsLinesVisible),
    labels: true,
    cardinals: true,
    starMagnitudeLimit: normalizeAtlasMagnitudeLimit(
      settingsStore.celestiaAtlas.starMagnitudeLimit,
      6.5
    ),
    galaxyMagnitudeLimit: normalizeAtlasMagnitudeLimit(
      settingsStore.celestiaAtlas.galaxyMagnitudeLimit,
      30
    ),
    deepSkyMagnitudeLimit: normalizeAtlasMagnitudeLimit(
      settingsStore.celestiaAtlas.deepSkyMagnitudeLimit,
      30
    ),
    deepSkyObjectTypes: normalizeAtlasFacetSelection(
      settingsStore.celestiaAtlas.deepSkyObjectTypes,
      catalogFacets.value.objectTypes
    ),
    starCatalogueGroups: normalizeAtlasFacetSelection(
      settingsStore.celestiaAtlas.starCatalogueGroups,
      catalogFacets.value.starCatalogueGroups
    ),
    deepSkyCatalogueGroups: normalizeAtlasFacetSelection(
      settingsStore.celestiaAtlas.deepSkyCatalogueGroups,
      catalogFacets.value.catalogueGroups
    ),
    deepSkyObjects: Boolean(settingsStore.celestiaAtlas.dsosVisible),
    horizon: Boolean(settingsStore.celestiaAtlas.landscapesVisible) && !wholeSky,
    hideBelowHorizon: settingsStore.celestiaAtlas.hideBelowHorizon !== false && !wholeSky,
  });
}

function synchronizeCatalogFilterSettings() {
  const mappings = [
    ['deepSkyObjectTypes', catalogFacets.value.objectTypes],
    ['deepSkyCatalogueGroups', catalogFacets.value.catalogueGroups],
    ['starCatalogueGroups', catalogFacets.value.starCatalogueGroups],
  ];

  for (const [setting, facets] of mappings) {
    const current = settingsStore.celestiaAtlas[setting];
    const normalized = normalizeAtlasFacetSelection(current, facets);
    if (JSON.stringify(current) !== JSON.stringify(normalized)) {
      settingsStore.celestiaAtlas[setting] = normalized;
    }
  }
}

// A horizon drawn or imported in the Horizon Creator wins; otherwise the active NINA profile's
// horizon file is shown. The NINA points stay local to this view on purpose: writing them into
// the Horizon Creator store would persist them and hide later changes made in NINA.
function activeHorizonPoints() {
  return horizonStore.points.length >= 2 ? horizonStore.points : ninaHorizonPoints.value;
}

async function loadNinaHorizon() {
  const request = ++ninaHorizonRequest;
  if (horizonStore.points.length >= 2) return;
  try {
    const points = await apiService.getProfileHorizon();
    if (disposed || request !== ninaHorizonRequest) return;
    ninaHorizonPoints.value = points;
  } catch (error) {
    if (disposed || request !== ninaHorizonRequest) return;
    // No backend or no horizon endpoint: fall back to the flat horizon.
    console.warn('[Celestia Atlas] NINA horizon unavailable:', error?.message ?? error);
    ninaHorizonPoints.value = [];
  }
  updateHorizon();
}

function updateHorizon() {
  if (!viewer) return;
  const source = activeHorizonPoints();
  if (source.length < 2) {
    viewer.setHorizon([]);
    return;
  }
  const points = interpolateHorizon(source, 2).map(({ az, alt }) => ({
    azimuthDeg: az,
    altitudeDeg: alt,
  }));
  points.push({ ...points[0], azimuthDeg: 360 });
  viewer.setHorizon(points);
}

function updateLandscape() {
  if (!viewer) return;
  landscapeErrorMessage.value = '';
  const baseUrl = atlasDataBaseUrl();
  const config = resolveLandscapeSource(settingsStore.celestiaAtlas, baseUrl);
  void viewer.setLandscape(config.visible ? config.source : null);
}

function atlasDataBaseUrl() {
  return resolveCelestiaAtlasDataBaseUrl({
    native: Capacitor.isNativePlatform(),
    protocol: settingsStore.backendProtocol || 'http',
    host: settingsStore.connection.ip,
    port: settingsStore.connection.port,
  });
}

// The surveys are plugin-managed data, not a packaged asset: the Vite dev server
// answers /celestia-atlas-data/surveys/<id> with the SPA fallback (no properties, no
// tiles). In dev the layer is therefore fetched from the plugin server, which
// getUrls() already resolves with the 8080 -> 5000 dev port rule.
function surveyDataBaseUrl() {
  if (import.meta.env.DEV && !Capacitor.isNativePlatform()) {
    return `${getUrls().PLUGINSERVER_URL}${CELESTIA_ATLAS_DATA_PATH}`;
  }
  return atlasDataBaseUrl();
}

// The survey layer follows what the plugin server advertises in `properties` for the
// selected survey: the installed order becomes maxOrder, no properties file means no
// photographic layer (also when NSNS is selected but only DSS is installed). A token
// guards against a slow lookup overtaking a newer one after a host or survey switch.
let surveyLookupToken = 0;
async function updateSkySurveySource() {
  if (!viewer) return;
  const token = ++surveyLookupToken;
  const surveyId = activeSurveyId.value;
  const baseUrl = surveyDataBaseUrl();
  const order = await loadSkySurveyOrder(surveyId, baseUrl);
  if (disposed || !viewer || token !== surveyLookupToken) return;
  viewer.setSkySurvey(order === null ? null : createSkySurveySource(surveyId, baseUrl, order));
}

// Every survey is polled: the settings show the download state of the selected one and the
// layer panel offers the switch once more than one is installed. Idle stores refresh only
// every 15 s (see the store), so the extra survey costs next to nothing.
const surveyPollingActive = computed(
  () => ready.value && store.showSkyAtlas && surveyStore.supported !== false
);
useBackgroundAwarePolling(
  () => Promise.all(SKY_SURVEY_IDS.map((id) => useCelestiaAtlasSurveyStore(id).tick())),
  2000,
  surveyPollingActive,
  { immediate: true }
);

// First-open offer: shown until the user declines it or a survey is installed; while
// the accepted download runs it turns into a progress line and disappears once the base
// orders are served. A survey in the legacy WebP format counts as not installed and gets
// the same offer with a different text; the server replaces the old files on download.
const surveyBannerMode = computed(() => {
  if (!ready.value || !surveyStore.loaded || surveyStore.supported !== true) return null;
  if (settingsStore.celestiaAtlas.dssSurveyOfferDismissed) return null;
  // Someone who chose NSNS as background has found the survey settings already.
  if (activeSurveyId.value !== 'dss') return null;
  const installed = surveyStore.installedOrder;
  if (surveyStore.isRunning) {
    return installed !== null && installed >= DSS_SURVEY_BASE_ORDER ? null : 'progress';
  }
  return installed === null ? 'offer' : null;
});

// Only here: the room depends on the survey offer above
watch(pageRoom, (room) => (statusBarStore.pageRoom = room), { immediate: true });

function acceptSurveyOffer() {
  void surveyStore.startDownload(DSS_SURVEY_BASE_ORDER);
}

function dismissSurveyOffer() {
  settingsStore.celestiaAtlas.dssSurveyOfferDismissed = true;
}

function runSearch() {
  if (searchTimer !== null) clearTimeout(searchTimer);
  if (!searchQuery.value.trim()) {
    searchResults.value = [];
    searchTimer = null;
    return;
  }
  searchTimer = setTimeout(() => {
    searchResults.value = viewer?.search(searchQuery.value) ?? [];
    searchTimer = null;
  }, SEARCH_DEBOUNCE_MS);
}

function selectSearchResult(result) {
  showCoordinates.value = false;
  void skyOrientation.disable();
  if (searchTimer !== null) clearTimeout(searchTimer);
  searchTimer = null;
  searchResults.value = [];
  let target;
  try {
    target = atlasSearchResultToTarget(result);
  } catch (error) {
    console.warn('[Celestia Atlas] Ignored invalid search result:', error.message);
    return;
  }
  viewer.focusTarget(target);
  viewer.select(target);
}

// A tonight pick behaves like a search hit: the catalogue entry when the atlas knows it (full
// object card), otherwise a bare target at the pick's coordinates.
function selectTonightPick(pick) {
  const hit = pick.catalog ? viewer?.search(pick.catalog)?.[0] : null;
  if (hit) {
    selectSearchResult(hit);
    return;
  }
  void skyOrientation.disable();
  try {
    const target = atlasSearchResultToTarget({
      id: pick.catalog || pick.name,
      name: pick.name,
      coordinates: {
        raDeg: pick.raDeg,
        decDeg: pick.decDeg,
        frame: 'J2000',
        epochJulianYear: 2000,
      },
    });
    viewer.focusTarget(target);
    viewer.select(target);
  } catch (error) {
    console.warn('[Celestia Atlas] Ignored invalid tonight pick:', error.message);
  }
}

// Dropped by the user, so nothing else in the app may go on slewing to it either.
function hideSelectedTargetDetails() {
  selectedTarget.value = null;
  framingStore.selectedItem = null;
}

async function refreshCometData() {
  if (!viewer || cometRefreshState.value === 'loading') return;
  cometRefreshState.value = 'loading';
  cometRefreshError.value = '';
  try {
    const payload = await downloadLiveCometCatalog(apiService.proxyRequest);
    viewer.setCometElements(payload.objects);
    saveCachedCometCatalog(payload);
    if (searchQuery.value.trim()) searchResults.value = viewer.search(searchQuery.value);
    cometRefreshState.value = 'success';
    cometRefreshCount.value = payload.meta.objectCount;
  } catch (error) {
    cometRefreshState.value = 'error';
    cometRefreshError.value = error instanceof Error ? error.message : String(error);
  }
}

function updateVisibility() {
  if (!viewer) return;
  const visible = store.showSkyAtlas && !document.hidden && !isAppBackgrounded.value;
  atlasVisible.value = visible;
  void skyOrientation.setVisible(visible);
  if (visible) {
    viewer.resume();
    startClockDisplay();
    startSecondaryFovTimer();
    if (framingFocusPending) applyFramingReload();
  } else {
    framingGesture.reset();
    skyPan.reset();
    // Switching to another app must not throw away the edit of a sequence target.
    if (!original.value?.edit || !store.showSkyAtlas) finishDraft(false);
    viewer.pause();
    stopClockDisplay();
    stopSecondaryFovTimer();
  }
}

function handleVisibilityChange() {
  updateVisibility();
}

watch(() => store.profileInfo?.AstrometrySettings, updateObserver, { deep: true });
watch(
  () => [
    store.profileInfo?.CameraSettings?.PixelSize,
    store.profileInfo?.TelescopeSettings?.FocalLength,
    store.profileInfo?.FramingAssistantSettings?.CameraWidth,
    store.profileInfo?.FramingAssistantSettings?.CameraHeight,
    frameAngle.value,
    framingStore.solvedRotationAngle,
    framingStore.isMosaicMode,
    framingStore.mosaicCols,
    framingStore.mosaicRows,
    framingStore.mosaicOverlap,
    Boolean(original.value?.edit),
  ],
  () => {
    updateFieldOfView();
    drawSecondaryFieldOfView();
  }
);
watch(() => framingStore.framingReloadKey, applyFramingReload);
watch(() => store.showSkyAtlas, updateVisibility);
watch(
  () => settingsStore.celestiaAtlas.compassVisible,
  (visible) => {
    if (visible === false) void skyOrientation.disable();
    updateCompass();
  }
);
watch(isAppBackgrounded, updateVisibility);
watch(clockSpeedPower, (value) => {
  if (Number(value) !== 0) void skyOrientation.disable();
  if (!clockPaused.value) viewer?.setTimeRate(Math.pow(2, Number(value)));
});
watch(
  () => (atlasVisible.value ? store.mountInfo : null),
  () => {
    if (atlasVisible.value) updateMount();
  },
  { deep: true }
);
watch(
  () => horizonStore.points,
  () => {
    updateHorizon();
    // Clearing the Horizon Creator falls back to the NINA profile horizon.
    if (horizonStore.points.length < 2) void loadNinaHorizon();
  },
  { deep: true }
);
// Another profile or a new horizon file path in the settings means another horizon.
watch(
  () => [store.profileInfo?.Id, store.profileInfo?.AstrometrySettings?.HorizonFilePath],
  () => void loadNinaHorizon()
);
watch(
  () => [
    settingsStore.celestiaAtlas.landscapesVisible,
    settingsStore.celestiaAtlas.landscapeSourceMode,
    settingsStore.celestiaAtlas.customLandscapeUrl,
    settingsStore.celestiaAtlas.customLandscapeKey,
  ],
  updateLandscape
);
watch(
  () => [settingsStore.backendProtocol, settingsStore.connection.ip, settingsStore.connection.port],
  () => {
    for (const id of SKY_SURVEY_IDS) useCelestiaAtlasSurveyStore(id).reset();
    updateLandscape();
    void updateSkySurveySource();
    void loadNinaHorizon();
  }
);
// A finished download, a delete or another survey choice changes what is served; re-read
// `properties` of the selected survey.
watch(
  () => [activeSurveyId.value, activeSurveyStore.value.installedOrder],
  () => {
    void updateSkySurveySource();
  }
);
watch(
  () => [
    settingsStore.celestiaAtlas.equatorialLinesVisible,
    settingsStore.celestiaAtlas.azimuthalLinesVisible,
    settingsStore.celestiaAtlas.meridianLinesVisible,
    settingsStore.celestiaAtlas.eclipticLinesVisible,
    settingsStore.celestiaAtlas.atmosphereVisible,
    settingsStore.celestiaAtlas.constellationsLinesVisible,
    settingsStore.celestiaAtlas.dsosVisible,
    settingsStore.celestiaAtlas.starMagnitudeLimit,
    settingsStore.celestiaAtlas.starCatalogueGroups,
    settingsStore.celestiaAtlas.galaxyMagnitudeLimit,
    settingsStore.celestiaAtlas.deepSkyMagnitudeLimit,
    settingsStore.celestiaAtlas.deepSkyObjectTypes,
    settingsStore.celestiaAtlas.deepSkyCatalogueGroups,
    settingsStore.celestiaAtlas.landscapesVisible,
    settingsStore.celestiaAtlas.hideBelowHorizon,
    settingsStore.celestiaAtlas.skySurveyVisible,
    Boolean(original.value?.edit),
  ],
  updateDisplayOptions
);

onMounted(async () => {
  try {
    await nextTick();
    void store.fetchProfilInfos().catch(() => {});
    void timeSync
      .ensureSync()
      .then(() => {
        if (!disposed) viewer?.setTime(timeSync.getServerTime());
      })
      .catch(() => {});
    const [
      openNgcModule,
      abellPlanetaryNebulaeModule,
      stellariumSupplementModule,
      brightSkyModule,
      hygStarsModule,
      westernConstellationsModule,
      saoCrossIdsModule,
      wrStarsModule,
      variableStarsModule,
    ] = await Promise.all([
      import('@acocalypso/celestia-atlas/viewer-catalog-data'),
      import('@acocalypso/celestia-atlas/abell-pn-data'),
      import('@acocalypso/celestia-atlas/stellarium-supplement-data'),
      import('@acocalypso/celestia-atlas/bright-sky-data'),
      import('@acocalypso/celestia-atlas/hyg-star-data'),
      import('@acocalypso/celestia-atlas/western-constellation-data'),
      import('@acocalypso/celestia-atlas/sao-star-crossids'),
      import('@acocalypso/celestia-atlas/wr-star-data'),
      import('@acocalypso/celestia-atlas/variable-star-data'),
    ]);
    if (disposed) return;
    const { catalog, stars, constellations } = buildEmbeddedAtlasCatalog({
      openNgc: openNgcModule.default,
      abellPlanetaryNebulae: abellPlanetaryNebulaeModule.default,
      stellariumSupplement: stellariumSupplementModule.default,
      brightSky: brightSkyModule.default,
      hygStars: hygStarsModule.default,
      westernConstellations: westernConstellationsModule.default,
      saoCrossIds: saoCrossIdsModule.default,
      wrStars: wrStarsModule.default,
    });
    catalogFacets.value = {
      ...buildAtlasCatalogFacets(catalog, variableStarsModule.default),
      starCatalogueGroups: buildAtlasStarFacets(stars),
    };
    synchronizeCatalogFilterSettings();
    const cachedCometCatalog = loadCachedCometCatalog();
    viewer = createCelestiaAtlasViewer({
      container: viewerContainer.value,
      observer: initialObserver(),
      utcMs: timeSync.getServerTime(),
      catalog,
      stars,
      variableStars: variableStarsModule.default,
      constellations,
      ...(cachedCometCatalog ? { cometElements: cachedCometCatalog.objects } : {}),
      milkyWayPanoramaUrl: null,
      skySurveySource: null,
      onSelect: (target) => {
        if (original.value) {
          // A stationary pointerup can still hit a catalogue object.
          focusPoint(viewer.getView().center);
          return;
        }
        selectedTarget.value = target;
        activeSheet.value = 'target';
        const command = atlasSelectionToCommandModel(target);
        chooseTarget(
          command?.commandTarget && { ...command.commandTarget, Name: command.names[0] }
        );
      },
      onViewChange: (viewState) => {
        // The engine coalesces touch moves into one callback per painted view.
        // getState() deep-clones the entire viewer state, including survey data.
        const atlasState = updateCompass();
        if (orientationState.value === 'ACTIVE') return;
        if (!original.value) queueViewPersistence(viewState);
        drawSecondaryFieldOfView(atlasState);
      },
      onError: (error) => {
        console.warn('[Celestia Atlas] Landscape unavailable:', error.message);
        landscapeErrorMessage.value = t(
          'components.celestiaAtlas.settings.landscape_list_load_failed'
        );
      },
    });
    viewer.setCoordinateMode('horizontal');
    const savedView = sessionStorage.getItem(VIEW_STATE_KEY);
    if (savedView) {
      try {
        viewer.setView(JSON.parse(savedView));
      } catch (error) {
        sessionStorage.removeItem(VIEW_STATE_KEY);
        console.warn('[Celestia Atlas] Ignored invalid saved view:', error.message);
      }
    }
    updateFieldOfView();
    drawSecondaryFieldOfView();
    updateDisplayOptions();
    updateHorizon();
    void loadNinaHorizon();
    updateLandscape();
    void updateSkySurveySource();
    updateVisibility();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    ready.value = true;
    updateCompass();
    // After the persisted view: a target loaded before the first open wins.
    applyFramingReload();
  } catch (error) {
    if (!disposed) errorMessage.value = error instanceof Error ? error.message : String(error);
  }
});

onBeforeUnmount(() => {
  disposed = true;
  statusBarStore.pageRoom = 0;
  listenForLeaving(false);
  void skyOrientation.destroy();
  skyPan.reset();
  framingGesture.reset();
  if (orientationMessageTimer !== null) clearTimeout(orientationMessageTimer);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  if (viewSaveTimer !== null) clearTimeout(viewSaveTimer);
  if (searchTimer !== null) clearTimeout(searchTimer);
  stopSecondaryFovTimer();
  if (pendingViewState) sessionStorage.setItem(VIEW_STATE_KEY, JSON.stringify(pendingViewState));
  stopClockDisplay();
  viewer?.destroy();
  viewer = null;
});
</script>

<style scoped>
.celestia-atlas-container {
  position: fixed;
  z-index: 1;
  /* Shared geometry for header, sheet and toolbar; see AtlasSheet.vue / AtlasToolbar.vue. */
  --atlas-toolbar-height: 4rem;
  --atlas-toolbar-clearance: calc(var(--above-statusbar) + var(--atlas-toolbar-height) + 0.5rem);
  --atlas-header-clearance: calc(
    0.75rem + env(safe-area-inset-top, 0px) + var(--spacing-touch) + 0.5rem
  );
  /* Landscape: the sheet is a full-height column on the right; header, toolbar and
     toast stop at its left edge. Squeezed between header and toolbar instead, the
     sheet body would be ~70 px tall on a 360 px phone. */
  --atlas-sheet-width: min(22rem, 50%);
  --atlas-side-inset: 0px;
  /* What a camera cutout takes from the atlas itself, not from what stands beside it */
  --atlas-safe-left: env(safe-area-inset-left, 0px);
  --atlas-safe-right: env(safe-area-inset-right, 0px);
  background: #03060d;
}
.celestia-atlas-landscape.celestia-atlas-has-sheet {
  --atlas-side-inset: calc(var(--atlas-sheet-width) + 0.5rem);
}
.celestia-atlas-viewer,
.celestia-atlas-secondary-fov,
.celestia-atlas-crosshair {
  height: calc(100% - var(--atlas-sky-inset));
}
.celestia-atlas-viewer {
  width: 100%;
  background: #03060d;
}
.celestia-atlas-secondary-fov {
  position: absolute;
  inset: 0 0 auto;
  width: 100%;
  pointer-events: none;
}
.celestia-atlas-compass {
  position: absolute;
  z-index: 12;
  left: calc(0.75rem + var(--atlas-safe-left));
  bottom: calc(var(--atlas-toolbar-clearance) + 0.5rem);
  display: flex;
  align-items: center;
  gap: 0.5rem;
  max-width: calc(100% - var(--atlas-side-inset) - 1.5rem);
  padding: 0.4rem 0.65rem;
  color: #e8f4ff;
  background: rgb(10 18 30 / 88%);
  border: 1px solid rgb(112 151 180 / 34%);
  border-radius: 0.875rem;
  pointer-events: auto;
  cursor: pointer;
  text-align: left;
}
.celestia-atlas-compass:focus-visible {
  outline: 2px solid #7bdcff;
  outline-offset: 3px;
}
.celestia-atlas-compass.is-tracking {
  border-color: #7bdcff;
  background: rgb(15 55 65 / 95%);
  box-shadow: 0 0 0 2px rgb(123 220 255 / 18%);
}
.celestia-atlas-compass.is-requesting {
  border-style: dashed;
}
.celestia-atlas-compass-dial {
  position: relative;
  flex: 0 0 4rem;
  width: 4rem;
  height: 4rem;
  border: 1px solid #526378;
  border-radius: 50%;
  font-size: 0.625rem;
  font-weight: 700;
}
.celestia-atlas-compass-dial span:not(.compass-needle) {
  position: absolute;
  line-height: 1;
}
.compass-n {
  top: 0.25rem;
  left: 50%;
  transform: translateX(-50%);
  color: #7bdcff;
}
.compass-e {
  right: 0.25rem;
  top: 50%;
  transform: translateY(-50%);
}
.compass-s {
  bottom: 0.25rem;
  left: 50%;
  transform: translateX(-50%);
}
.compass-w {
  left: 0.25rem;
  top: 50%;
  transform: translateY(-50%);
}
.compass-needle {
  position: absolute;
  inset: 0;
  transition: transform 0.12s linear;
}
.compass-needle::before {
  content: '';
  position: absolute;
  top: 0.9rem;
  left: calc(50% - 0.1875rem);
  width: 0.375rem;
  height: 1.1rem;
  background: #7bdcff;
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
}
.compass-needle::after {
  content: '';
  position: absolute;
  top: calc(50% - 0.1875rem);
  left: calc(50% - 0.1875rem);
  width: 0.375rem;
  height: 0.375rem;
  background: #7bdcff;
  border-radius: 50%;
}
.celestia-atlas-compass-heading {
  min-width: 3.6rem;
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
@media (max-width: 480px) {
  .celestia-atlas-compass {
    gap: 0.375rem;
    padding: 0.25rem 0.45rem;
  }
  .celestia-atlas-compass-dial {
    flex-basis: 3.25rem;
    width: 3.25rem;
    height: 3.25rem;
  }
  .compass-needle::before {
    top: 0.7rem;
    height: 0.9rem;
  }
  .celestia-atlas-compass-heading {
    font-size: 0.75rem;
  }
}
:deep(.celestia-atlas-survey-credit) {
  display: none !important;
}
.celestia-atlas-landscape {
  --atlas-safe-left: 0px; /* part of --nav-width */
  top: 0;
  left: var(--nav-width);
  width: calc(100vw - var(--nav-width));
  height: calc(100dvh - 2rem - env(safe-area-inset-bottom, 0px));
}
.celestia-atlas-portrait {
  top: 5rem;
  left: 0;
  width: 100vw;
  height: calc(100dvh - 6.5rem - env(safe-area-inset-bottom, 0px));
}
/* The sky ends exactly at the open panel, so its own bars need no distance to the status bar. The
   minimum keeps search and toolbar apart when a panel leaves less than both of them need. */
.celestia-atlas-docked {
  --above-statusbar: 0.5rem;
  --atlas-editor-drop: 0rem;
  --atlas-top: 0px;
  height: max(
    8.5rem,
    calc(
      100dvh - var(--atlas-top) - var(--statusbar-height) - env(safe-area-inset-bottom, 0px) -
        var(--status-panel-height)
    )
  );
}
.celestia-atlas-docked.celestia-atlas-portrait {
  --atlas-top: 5rem;
}
.celestia-atlas-docked.celestia-atlas-landscape {
  width: calc(100vw - var(--nav-width));
}
/* Hardly any sky left: the compass goes next to "Visible tonight" */
.celestia-atlas-docked.celestia-atlas-tight {
  --atlas-toolbar-height: 3.5rem;
}
.celestia-atlas-tight .celestia-atlas-compass {
  top: var(--atlas-header-clearance);
  bottom: auto;
  left: auto;
  right: calc(0.75rem + var(--atlas-safe-right));
  padding: 0;
}
.celestia-atlas-tight .celestia-atlas-compass-heading {
  display: none;
}
.celestia-atlas-tight :deep(.atlas-tonight-toggle) {
  max-width: calc(100% - 1rem);
}
.celestia-atlas-loading,
.celestia-atlas-error {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 1rem;
  color: white;
  background: #03060d;
}
.celestia-atlas-error {
  color: #fca5a5;
}

/* Header ------------------------------------------------------------------------ */
.celestia-atlas-header {
  position: absolute;
  z-index: 25;
  top: calc(0.75rem + env(safe-area-inset-top, 0px));
  left: calc(0.75rem + var(--atlas-safe-left));
  right: calc(0.75rem + var(--atlas-safe-right) + var(--atlas-side-inset));
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  pointer-events: none;
}
.celestia-atlas-header > * {
  pointer-events: auto;
}
/* Reserve the centre of a small mosaic view for the numbered buttons. */
@media (max-width: 480px) and (max-height: 740px) {
  .celestia-atlas-panels .celestia-atlas-compass {
    top: var(--atlas-header-clearance);
    bottom: auto;
    left: auto;
    right: 0.75rem;
    padding: 0;
  }
  .celestia-atlas-panels .celestia-atlas-compass-heading {
    display: none;
  }
}
@media (max-height: 480px) {
  .celestia-atlas-panels {
    --atlas-toolbar-height: 3.75rem;
  }
  /* The landscape canvas already ends 2rem above the safe area. */
  .celestia-atlas-panels:not(.celestia-atlas-docked) {
    --above-statusbar: 2rem;
  }
  .celestia-atlas-panels .celestia-atlas-search-column {
    pointer-events: none;
  }
  .celestia-atlas-panels .celestia-atlas-search-column > * {
    pointer-events: auto;
  }
  .celestia-atlas-panels :deep(.atlas-tonight) {
    width: fit-content;
  }
}
.celestia-atlas-search-column {
  flex: 1 1 auto;
  min-width: 0;
  max-width: 24rem;
}
.celestia-atlas-search {
  display: flex;
  gap: 0.25rem;
  position: relative;
  /* The "tonight" toggle below is positioned too and comes later in the DOM, so without
     this it paints over the result list and swallows the taps meant for it. */
  z-index: 1;
}
.celestia-atlas-search-icon {
  position: absolute;
  top: 50%;
  left: 0.75rem;
  width: 1.25rem;
  height: 1.25rem;
  transform: translateY(-50%);
  color: var(--color-content-faint);
  pointer-events: none;
}
.celestia-atlas-search-input {
  padding-left: 2.5rem;
  background: rgb(17 24 39 / 92%);
}
.celestia-atlas-results {
  position: absolute;
  top: calc(100% + 0.25rem);
  left: 0;
  right: 0;
  max-height: min(20rem, calc(var(--atlas-height, 100vh) - var(--atlas-header-clearance) - 0.5rem));
  overflow-y: auto;
  background: rgb(17 24 39 / 96%);
  border: 1px solid var(--color-line-strong);
  border-radius: var(--radius-control);
}
.celestia-atlas-coordinates {
  max-height: calc(var(--atlas-height, 100vh) - var(--atlas-header-clearance) - 0.25rem);
  overflow-y: auto;
}
.celestia-atlas-result {
  display: block;
  width: 100%;
  min-height: var(--spacing-touch);
  padding: 0.5rem 0.75rem;
  text-align: left;
  color: var(--color-content);
}
.celestia-atlas-result:hover {
  background: var(--color-surface-2);
}
:deep(.celestia-atlas-icon-button) {
  display: inline-grid;
  width: var(--spacing-touch);
  height: var(--spacing-touch);
  flex: 0 0 var(--spacing-touch);
  place-items: center;
  padding: 0.5rem;
  color: white;
}
:deep(.celestia-atlas-header-button) {
  color: var(--color-content);
  background: rgb(17 24 39 / 92%);
  border: 1px solid var(--color-line-strong);
  border-radius: var(--radius-control);
}
:deep(.celestia-atlas-header-button.is-active) {
  color: var(--color-accent);
}

/* Message slot above the toolbar ---------------------------------------------- */
.celestia-atlas-toast {
  position: absolute;
  z-index: 15;
  left: calc((100% - var(--atlas-side-inset)) / 2);
  bottom: var(--atlas-toolbar-clearance);
  transform: translateX(-50%);
  display: grid;
  gap: 0.5rem;
  width: min(28rem, calc(100% - 1rem - var(--atlas-side-inset)));
  padding: 0.75rem 1rem;
  border-radius: var(--radius-card);
  background: rgb(3 7 18 / 92%);
  border: 1px solid rgb(8 145 178);
  color: white;
}
.celestia-atlas-has-compass .celestia-atlas-toast {
  bottom: calc(var(--atlas-toolbar-clearance) + 5.5rem);
}
/* The compass has gone to the top */
.celestia-atlas-tight .celestia-atlas-toast {
  bottom: var(--atlas-toolbar-clearance);
}
.celestia-atlas-toast-warning {
  background: rgba(120, 53, 15, 0.92);
  border-color: rgb(180 83 9);
}
.celestia-atlas-survey-progress {
  height: 0.375rem;
  overflow: hidden;
  border-radius: 9999px;
  background: rgb(55 65 81);
}
.celestia-atlas-survey-progress > div {
  height: 100%;
  background: rgb(6 182 212);
  transition: width 0.4s ease;
}
</style>
