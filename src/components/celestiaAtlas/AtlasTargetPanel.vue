<template>
  <!-- Nothing in the panel is tappable until the arm delay has passed (see disarmActions) -->
  <div
    class="flex flex-col gap-4"
    :class="{ 'pointer-events-none': !actionsArmed }"
    :aria-busy="!actionsArmed"
  >
    <!-- What the actions below refer to: the tapped object (named by the sheet's title), or the
         view centre -->
    <div class="grid grid-cols-[minmax(0,1fr)] gap-2">
      <div class="flex min-h-8 items-center gap-2 text-sm text-content-muted">
        <template v-if="hasSelection">
          <span class="min-w-0 flex-1">{{ subtitle }}</span>
          <button
            class="atlas-target-chip-clear"
            type="button"
            :title="$t('components.celestiaAtlas.target.clear_selection')"
            :aria-label="$t('components.celestiaAtlas.target.clear_selection')"
            @click="emit('clear-selection')"
          >
            <ViewfinderCircleIcon class="h-5 w-5" />
          </button>
        </template>
        <span v-else>{{ $t('components.celestiaAtlas.target.source_view') }}</span>
      </div>
      <div v-if="fieldLabel" class="tns-stat-tile">
        <span class="tns-stat-label">{{ $t('components.celestiaAtlas.target.field') }}</span>
        <span class="tns-stat-value whitespace-nowrap">{{ fieldLabel }}</span>
      </div>
      <p v-if="hasValidCoordinates && !hasSiteLocation" class="text-xs text-content-muted">
        {{ $t('components.celestiaAtlas.selected_object.missing_location') }}
      </p>
      <p v-if="fit" class="text-sm text-content" data-testid="atlas-field-fit">
        {{ $t(`components.celestiaAtlas.target.${fit}`) }}
      </p>
      <SkyChart
        v-if="chartTarget"
        class="mt-1"
        :target="chartTarget"
        :coordinates="siteCoordinates"
        :time="clockUtcMs"
      />
      <img
        v-if="targetPreviewUrl"
        class="mt-1 max-h-48 w-full rounded-md border border-line object-contain"
        :src="targetPreviewUrl"
        :alt="selectionNames[0] || ''"
        @error="clearTargetPreview"
      />
      <button class="tns-btn-secondary" type="button" @click="emit('edit')">
        {{ $t('components.celestiaAtlas.editor.edit') }}
      </button>
    </div>

    <!-- Camera field: rotation and mosaic, only while a FOV can be drawn -->
    <section v-if="fovAvailable" class="atlas-target-section">
      <h4 class="atlas-target-heading">
        {{ $t('components.celestiaAtlas.target.camera_field') }}
      </h4>
      <RotationRuler @scrub="emit('scrub', $event)" />
      <getImageRotation />
      <MosaicControls />
    </section>
    <div
      v-else-if="missingEquipmentSettings"
      role="status"
      class="flex items-start gap-2 rounded-card border border-status-warn/50 bg-status-warn/10 p-3 text-sm text-content"
    >
      <ExclamationTriangleIcon class="mt-0.5 h-5 w-5 shrink-0 text-status-warn" />
      <span>{{ $t('components.framing.missingEquipmentSettings') }}</span>
    </div>

    <!-- Actions on the effective target -->
    <section class="atlas-target-section">
      <h4 class="atlas-target-heading">{{ $t('components.celestiaAtlas.target.actions') }}</h4>
      <input
        id="atlas-target-name"
        v-model="targetName"
        type="text"
        :placeholder="$t('components.celestiaAtlas.camera_panel.target_name_placeholder')"
        class="tns-input"
      />
      <fieldset
        :disabled="!actionsEnabled"
        class="grid min-w-0 gap-2 border-0 p-0 disabled:opacity-50"
      >
        <ButtonSlewCenterRotate
          v-if="planLeads"
          secondary
          :raAngle="raDeg"
          :decAngle="decDeg"
          :name="effectiveTargetName"
          :disabled="!hasMount || !hasValidCoordinates"
        />
        <!-- Simple mode: the plan slews there by itself, slewing now only previews the framing -->
        <p v-if="planLeads" class="text-xs text-content-muted">
          {{ $t('components.simpleMode.slewOptional') }}
        </p>
        <SaveFavTargets
          :name="effectiveTargetName"
          :ra="raDeg"
          :dec="decDeg"
          :ra-string="raString"
          :dec-string="decString"
          :rotation="rotationModel"
          :mosaic-cols="framingStore.isMosaicMode ? framingStore.mosaicCols : null"
          :mosaic-rows="framingStore.isMosaicMode ? framingStore.mosaicRows : null"
          :panels="mosaicPanels"
          :disabled="framingStore.isMosaicMode && !mosaicPanels"
          :show-label="true"
        />
        <ButtomSyncCoordinatesToMount
          v-if="hasSelection"
          :raAngle="raDeg"
          :decAngle="decDeg"
          :disabled="!hasMount || !hasValidCoordinates"
        />
      </fieldset>
    </section>

    <!-- Other ways to pick a target -->
    <section class="atlas-target-section">
      <h4 class="atlas-target-heading">{{ $t('components.celestiaAtlas.target.more') }}</h4>
      <div class="grid grid-cols-2 gap-2 max-[359px]:[&_button]:px-2! short:[&_button]:px-2!">
        <FavTargets variant="button" :showFramning="true" :showSeqTarget="false" />
        <FitsPlateSolve
          v-if="fitsPlateSolveAvailable"
          variant="button"
          :showFraming="false"
          :showSeqTarget="false"
        />
      </div>
    </section>

    <!-- Every fact of the catalogue, for those who look for it -->
    <section class="atlas-target-section">
      <button
        type="button"
        class="flex min-h-touch items-center justify-between gap-2 text-left text-sm font-semibold text-content"
        :aria-expanded="showDetails"
        data-testid="atlas-target-details"
        @click="showDetails = !showDetails"
      >
        {{ $t('components.celestiaAtlas.target.details') }}
        <ChevronDownIcon
          class="h-5 w-5 shrink-0 text-content-muted transition-transform"
          :class="{ 'rotate-180': showDetails }"
        />
      </button>
      <template v-if="showDetails">
        <p v-if="selectionNames.length > 1" class="text-xs leading-snug text-content-muted">
          {{ selectionNames.slice(1).join(' · ') }}
        </p>
        <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-sm tabular-nums">
          <dt class="text-content-muted">
            {{ $t('components.celestiaAtlas.selected_object.ra') }}
          </dt>
          <dd class="font-mono text-content">{{ raString || '—' }}</dd>
          <dt class="text-content-muted">
            {{ $t('components.celestiaAtlas.selected_object.dec') }}
          </dt>
          <dd class="font-mono text-content">{{ decString || '—' }}</dd>
          <!-- Catalogue facts: only rows the catalogue actually knows -->
          <template v-if="typeLabel">
            <dt class="text-content-muted">
              {{ $t('components.celestiaAtlas.selected_object.type') }}
            </dt>
            <dd class="text-content">{{ typeLabel }}</dd>
          </template>
          <template v-if="magnitudeLabel">
            <dt class="text-content-muted">
              {{ $t('components.celestiaAtlas.selected_object.magnitude') }}
            </dt>
            <dd class="text-content">{{ magnitudeLabel }}</dd>
          </template>
          <template v-if="sizeLabel">
            <dt class="text-content-muted">
              {{ $t('components.celestiaAtlas.selected_object.size') }}
            </dt>
            <dd class="text-content">{{ sizeLabel }}</dd>
          </template>
          <template v-if="constellationLabel">
            <dt class="text-content-muted">
              {{ $t('components.celestiaAtlas.selected_object.constellation') }}
            </dt>
            <dd class="text-content">{{ constellationLabel }}</dd>
          </template>
          <!-- Sky position at the atlas time; needs the site location -->
          <template v-if="altAzLabel">
            <dt class="text-content-muted">
              {{ $t('components.celestiaAtlas.selected_object.alt_az') }}
            </dt>
            <dd class="font-mono text-content">{{ altAzLabel }}</dd>
          </template>
          <template v-if="riseTransitSet && riseTransitSet.status !== 'normal'">
            <dt class="text-content-muted">
              {{ $t('components.celestiaAtlas.selected_object.rise_set') }}
            </dt>
            <dd class="text-content">
              {{
                $t(
                  riseTransitSet.status === 'circumpolar'
                    ? 'components.celestiaAtlas.selected_object.circumpolar'
                    : 'components.celestiaAtlas.selected_object.never_rises'
                )
              }}
            </dd>
          </template>
          <template v-if="riseTransitSet?.rise">
            <dt class="text-content-muted">
              {{ $t('components.celestiaAtlas.selected_object.rise') }}
            </dt>
            <dd class="font-mono text-content">{{ formatClock(riseTransitSet.rise) }}</dd>
          </template>
          <template v-if="riseTransitSet?.transit">
            <dt class="text-content-muted">
              {{ $t('components.celestiaAtlas.selected_object.transit') }}
            </dt>
            <dd class="font-mono text-content">{{ formatClock(riseTransitSet.transit) }}</dd>
          </template>
          <template v-if="riseTransitSet?.set">
            <dt class="text-content-muted">
              {{ $t('components.celestiaAtlas.selected_object.set') }}
            </dt>
            <dd class="font-mono text-content">{{ formatClock(riseTransitSet.set) }}</dd>
          </template>
        </dl>
      </template>
    </section>

    <!-- What one picks a target for. It stays at the bottom edge of the sheet: below the facts,
         the sky chart and the camera field it would be out of sight on a phone. -->
    <fieldset class="atlas-target-lead" :disabled="!actionsEnabled">
      <setSequenceTarget
        v-if="planLeads"
        class="w-full"
        :raAngle="raDeg"
        :decAngle="decDeg"
        :name="effectiveTargetName"
        :panels="planPanels"
      />
      <template v-else>
        <div v-if="!store.mountInfo.Connected" class="flex items-center gap-2 pb-2">
          <p class="min-w-0 flex-1 text-xs text-status-warn">
            {{ $t('components.mount.info.notConnected') }}
          </p>
          <ConnectDevice device="mount" compact />
        </div>
        <!-- Side by side only while the longest word of each label fits, otherwise below each other -->
        <div class="flex flex-wrap items-start gap-2 [&_button]:px-2!">
          <setSequenceTarget
            v-if="canPlan"
            class="min-w-min flex-1"
            :raAngle="raDeg"
            :decAngle="decDeg"
            :name="effectiveTargetName"
            :panels="planPanels"
          />
          <!-- Its two lines and the arrow need more of the row -->
          <ButtonSlewCenterRotate
            class="min-w-min flex-1 basis-40"
            :raAngle="raDeg"
            :decAngle="decDeg"
            :name="effectiveTargetName"
            :disabled="!hasMount || !hasValidCoordinates"
          />
        </div>
      </template>
    </fieldset>
  </div>
</template>

<script setup>
import ConnectDevice from '@/components/equipment/ConnectDevice.vue';
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Capacitor } from '@capacitor/core';
import {
  ChevronDownIcon,
  ExclamationTriangleIcon,
  ViewfinderCircleIcon,
} from '@heroicons/vue/24/outline';
import { apiStore } from '@/store/store';
import { useFramingStore } from '@/store/framingStore';
import { fieldFit } from '@/utils/fieldFit';
import { loadTargetPreviewImage } from '@/services/targetPreviewImages';
import { timeSync } from '@/utils/timeSync';
import { degreesToHMS, degreesToDMS } from '@/utils/utils';
import { equatorialToAltAz, getRiseTransitSet } from '@/utils/astronomy';
import { getConstellation, getConstellationName } from '@/utils/constellation';
import { toNinaJ2000Coordinates } from '@/integrations/celestiaAtlas/contracts';
import { atlasObjectTypeI18nKey } from '@/integrations/celestiaAtlas/catalogFilters';
import { computeMosaicPanelCenters } from '@/integrations/celestiaAtlas/mosaicPanels';
import ButtonSlewCenterRotate from '@/components/mount/ButtonSlewCenterRotate.vue';
import ButtomSyncCoordinatesToMount from '@/components/mount/ButtomSyncCoordinatesToMount.vue';
import setSequenceTarget from '@/components/framing/setSequenceTarget.vue';
import SaveFavTargets from '@/components/favTargets/SaveFavTargets.vue';
import FavTargets from '@/components/favTargets/FavTargets.vue';
import FitsPlateSolve from '@/components/fitsPlatesolve/FitsPlateSolve.vue';
import getImageRotation from '@/components/framing/getImageRotation.vue';
import RotationRuler from '@/components/framing/RotationRuler.vue';
import MosaicControls from '@/components/framing/MosaicControls.vue';
import SkyChart from '@/components/framing/SkyChart.vue';
import { usePolling } from '@/composables/usePolling';
import { useSimpleMode } from '@/composables/useSimpleMode';

// The single target panel of the Atlas. Its target is the tapped object while one is
// selected, otherwise the live view centre; every action below works on that one
// J2000 position, so nothing is offered twice.
const props = defineProps({
  // Command model from atlasSelectionToCommandModel(), null without a selection.
  selection: {
    type: Object,
    default: null,
  },
  getViewCenter: {
    type: Function,
    default: null,
  },
  defaultTargetName: {
    type: String,
    default: 'SkyAtlas view',
  },
  // View-centre sampling only runs while the panel is visible and the Atlas is shown.
  active: {
    type: Boolean,
    default: false,
  },
  // False while no camera FOV can be drawn (camera disconnected or profile incomplete).
  fovAvailable: {
    type: Boolean,
    default: false,
  },
  // CameraFieldOfView from the profile (widthDeg/heightDeg), for the mosaic panel centres.
  cameraFov: {
    type: Object,
    default: null,
  },
  missingEquipmentSettings: {
    type: Boolean,
    default: false,
  },
  // The preview image is only worth showing while the Atlas has no photographic
  // survey of its own; with DSS installed the sky behind the panel already shows the field.
  showPreview: {
    type: Boolean,
    default: true,
  },
  // Atlas clock (UTC ms) the sky-position rows and the altitude chart refer to;
  // null falls back to server time.
  clockUtcMs: {
    type: Number,
    default: null,
  },
});
const emit = defineEmits(['clear-selection', 'scrub', 'edit', 'altitude']);

const store = apiStore();
const framingStore = useFramingStore();
const { active: simpleMode } = useSimpleMode();
const { t, te } = useI18n();

const hasSelection = computed(() => props.selection !== null);
const selectionNames = computed(() => props.selection?.names ?? []);
const selectionValid = computed(
  () =>
    hasSelection.value &&
    Number.isFinite(props.selection.raDeg) &&
    props.selection.raDeg >= 0 &&
    props.selection.raDeg < 360 &&
    Number.isFinite(props.selection.decDeg) &&
    props.selection.decDeg >= -90 &&
    props.selection.decDeg <= 90
);

// --- View centre sampling (no selection) ---------------------------------------------
const viewRaDeg = ref(null);
const viewDecDeg = ref(null);
const viewRaString = ref('');
const viewDecString = ref('');
const viewValid = ref(false);
const VIEW_SAMPLE_INTERVAL_MS = 100;

function setCommandCoordinates(value) {
  try {
    const coordinates = toNinaJ2000Coordinates(value ?? {});
    viewRaDeg.value = coordinates.raDeg;
    viewDecDeg.value = coordinates.decDeg;
    viewRaString.value = degreesToHMS(coordinates.raDeg);
    viewDecString.value = degreesToDMS(coordinates.decDeg);
    viewValid.value = true;
  } catch {
    invalidateCoordinates();
  }
}

function invalidateCoordinates() {
  viewRaDeg.value = null;
  viewDecDeg.value = null;
  viewRaString.value = '';
  viewDecString.value = '';
  viewValid.value = false;
}

function sampleView() {
  if (!props.getViewCenter) {
    invalidateCoordinates();
    return;
  }
  try {
    setCommandCoordinates(props.getViewCenter());
  } catch {
    invalidateCoordinates();
  }
}

// Coordinates are sampled at 10 Hz regardless of the display refresh rate.
const viewSampling = usePolling(sampleView, VIEW_SAMPLE_INTERVAL_MS, { autoStart: false });
watch(
  () => props.active && !hasSelection.value,
  (sampling) => (sampling ? viewSampling.start() : viewSampling.stop()),
  { immediate: true }
);

// --- Effective target -------------------------------------------------------------------
const raDeg = computed(() => (hasSelection.value ? props.selection.raDeg : viewRaDeg.value));
const decDeg = computed(() => (hasSelection.value ? props.selection.decDeg : viewDecDeg.value));
const raString = computed(() =>
  hasSelection.value ? props.selection.raString : viewRaString.value
);
const decString = computed(() =>
  hasSelection.value ? props.selection.decString : viewDecString.value
);
const hasValidCoordinates = computed(() =>
  hasSelection.value ? selectionValid.value : viewValid.value
);
const hasMount = computed(() => store.mountInfo.Connected && !store.sequenceRunning);

const targetName = ref('');
const effectiveTargetName = computed(() => {
  if (targetName.value.trim() !== '') return targetName.value.trim();
  if (props.selection?.targetName) return props.selection.targetName;
  if (raString.value && decString.value) return `${raString.value} ${decString.value}`;
  return props.defaultTargetName;
});

// --- Object info and sky position ---------------------------------------------------------
const selectionInfo = computed(() => props.selection?.info ?? null);

const typeLabel = computed(() => {
  const typeKey = selectionInfo.value?.typeKey;
  if (!typeKey) return '';
  const key = atlasObjectTypeI18nKey(typeKey);
  return te(key) ? t(key) : typeKey;
});

const magnitudeLabel = computed(() => {
  const magnitude = selectionInfo.value?.magnitude;
  if (!Number.isFinite(magnitude)) return '';
  return t('components.celestiaAtlas.selected_object.magnitude_fmt', {
    value: magnitude.toFixed(1),
  });
});

function formatArcmin(value) {
  return value < 10 ? value.toFixed(1) : String(Math.round(value));
}

const sizeLabel = computed(() => {
  const size = selectionInfo.value?.sizeArcmin;
  if (!size) return '';
  const major = `${formatArcmin(size.major)}′`;
  return size.minor ? `${major} × ${formatArcmin(size.minor)}′` : major;
});

const showDetails = ref(false);
const subtitle = computed(() =>
  [typeLabel.value, sizeLabel.value, constellationLabel.value].filter(Boolean).join(' · ')
);
const fieldLabel = computed(() => {
  if (!props.cameraFov) return '';
  const { widthDeg, heightDeg } = props.cameraFov;
  return `${widthDeg.toFixed(1)}° × ${heightDeg.toFixed(1)}°`;
});
const fit = computed(() => fieldFit(selectionInfo.value?.sizeArcmin, props.cameraFov));

// Stars carry their IAU abbreviation; everything else is looked up from the
// J2000 position, so the view centre gets a constellation too.
const constellationLabel = computed(() => {
  if (!hasValidCoordinates.value) return '';
  const abbr = selectionInfo.value?.constellation ?? getConstellation(raDeg.value, decDeg.value);
  if (!abbr || abbr === '?') return '';
  const name = getConstellationName(abbr);
  return name !== abbr ? `${name} (${abbr})` : abbr;
});

const siteCoordinates = computed(() => {
  const settings = store.profileInfo?.AstrometrySettings;
  const latitude = Number(settings?.Latitude);
  const longitude = Number(settings?.Longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
});
const hasSiteLocation = computed(() => siteCoordinates.value !== null);

const atlasTime = computed(() =>
  props.clockUtcMs !== null ? new Date(props.clockUtcMs) : new Date(timeSync.getServerTime())
);

const altAzNow = computed(() => {
  if (!hasSiteLocation.value || !hasValidCoordinates.value) return null;
  return equatorialToAltAz(
    raDeg.value,
    decDeg.value,
    atlasTime.value,
    siteCoordinates.value.latitude,
    siteCoordinates.value.longitude
  );
});
// Shown in the header of the sheet, where it does not scroll away.
watch(
  () => altAzNow.value?.altDeg ?? null,
  (altitude) => emit('altitude', altitude),
  { immediate: true }
);
const altAzLabel = computed(() => {
  if (!altAzNow.value) return '';
  const { altDeg, azDeg } = altAzNow.value;
  const sign = altDeg >= 0 ? '+' : '−';
  return `${sign}${Math.abs(altDeg).toFixed(1)}° / ${azDeg.toFixed(1)}°`;
});

// The chart and the rise/set rows follow the coordinates with a short delay:
// while the view centre is being panned they would otherwise recompute one
// whole night of samples on every 100 ms sample.
const chartCoordinates = ref(null);
let chartCoordinatesTimer = null;
watch(
  [raDeg, decDeg, hasValidCoordinates],
  ([ra, dec, valid]) => {
    if (chartCoordinatesTimer !== null) clearTimeout(chartCoordinatesTimer);
    if (!valid) {
      chartCoordinates.value = null;
      return;
    }
    chartCoordinatesTimer = setTimeout(() => {
      chartCoordinates.value = { RA: ra, Dec: dec };
      chartCoordinatesTimer = null;
    }, 250);
  },
  { immediate: true }
);

const chartTarget = computed(() =>
  hasSiteLocation.value && chartCoordinates.value ? chartCoordinates.value : null
);

// Same night window as SkyChart: local noon before the atlas time, 24 h long.
const nightWindowStart = computed(() => {
  const start = new Date(atlasTime.value);
  if (start.getHours() < 12) start.setDate(start.getDate() - 1);
  start.setHours(12, 0, 0, 0);
  return start;
});

// The Moon moves ~13° a day, so rise/set from a fixed RA/Dec would be off by
// the better part of an hour; it gets no rows.
const riseTransitSet = computed(() => {
  if (!chartTarget.value || selectionInfo.value?.typeKey === 'natural satellite') return null;
  return getRiseTransitSet(
    chartTarget.value.RA,
    chartTarget.value.Dec,
    nightWindowStart.value,
    siteCoordinates.value.latitude,
    siteCoordinates.value.longitude
  );
});

function formatClock(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// A tap on the sky that selects an object lands where the sheet appears a moment later;
// hold the whole panel back briefly so the same tap cannot fire a button. The panel is
// mounted in the same flush as the selection, so arming has to start on mount, not only
// when the selection changes later. iOS delivers the synthesized click later than
// Android/desktop, hence the longer delay there (same values the old panel used).
const ARM_DELAY_MS = Capacitor.getPlatform() === 'ios' ? 800 : 500;
const actionsArmed = ref(false);
let armTimer = null;
function disarmActions() {
  if (armTimer !== null) clearTimeout(armTimer);
  actionsArmed.value = false;
  armTimer = setTimeout(() => {
    actionsArmed.value = true;
    armTimer = null;
  }, ARM_DELAY_MS);
}
watch(
  () => props.selection,
  () => {
    targetName.value = '';
    disarmActions();
  },
  { immediate: true }
);
const actionsEnabled = computed(() => actionsArmed.value && hasValidCoordinates.value);
// The panels of a mosaic need the camera field and the sequence editor of the plugin.
const canPlan = computed(
  () => !framingStore.isMosaicMode || (store.sequenceEditorAvailable && mosaicPanels.value !== null)
);
// One panel is a target like any other
const planPanels = computed(() => (mosaicPanels.value?.length > 1 ? mosaicPanels.value : null));
// Simple mode: the plan goes to the target, so adding it is the step.
const planLeads = computed(() => simpleMode.value && canPlan.value);

const rotationModel = computed({
  get: () => Number(framingStore.rotationAngle ?? 0),
  set: (value) => {
    framingStore.rotationAngle = Number(value);
  },
});

// The FITS endpoints need PINS or plugin >= 1.2.7.0.
const fitsPlateSolveAvailable = computed(
  () => store.isPINS || store.checkVersionNewerOrEqual(store.currentTnsPluginVersion, '1.2.7.0')
);

// Panel centres follow the effective target. Null disables saving, because
// without them there are no panels to save.
const mosaicPanels = computed(() => {
  if (!framingStore.isMosaicMode || !props.cameraFov || !hasValidCoordinates.value) return null;
  return computeMosaicPanelCenters({
    centerRaDeg: raDeg.value,
    centerDecDeg: decDeg.value,
    positionAngleDeg: rotationModel.value,
    fovWidthDeg: props.cameraFov.widthDeg,
    fovHeightDeg: props.cameraFov.heightDeg,
    columns: Number(framingStore.mosaicCols),
    rows: Number(framingStore.mosaicRows),
    overlapPercent: Number(framingStore.mosaicOverlap),
  });
});

// --- Preview image: from the online survey, without internet from N.I.N.A.'s cache ----
const PREVIEW_FOV_DEG = 5;
const targetPreviewUrl = ref('');
let targetPreviewRequest = null;

function clearTargetPreview() {
  targetPreviewRequest?.abort();
  targetPreviewRequest = null;
  targetPreviewUrl.value = '';
}

async function loadTargetPreview() {
  clearTargetPreview();
  if (!props.showPreview || !selectionValid.value) return;
  const current = new AbortController();
  targetPreviewRequest = current;
  const url = await loadTargetPreviewImage(
    {
      raDeg: props.selection.raDeg,
      decDeg: props.selection.decDeg,
      fovDeg: PREVIEW_FOV_DEG,
    },
    current.signal
  );
  if (current === targetPreviewRequest) targetPreviewUrl.value = url;
}

watch(
  [() => props.selection?.raDeg, () => props.selection?.decDeg, () => props.showPreview],
  loadTargetPreview,
  { immediate: true }
);

onBeforeUnmount(() => {
  if (chartCoordinatesTimer !== null) clearTimeout(chartCoordinatesTimer);
  clearTargetPreview();
  if (armTimer !== null) clearTimeout(armTimer);
});
</script>

<style scoped>
.atlas-target-chip-clear {
  display: inline-grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: 9999px;
  color: var(--color-content-muted);
}
.atlas-target-chip-clear:hover {
  color: var(--color-content);
  background: var(--color-surface-2);
}
.atlas-target-section {
  display: grid;
  gap: 0.5rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--color-line);
}
/* Over the padding of the sheet, so nothing shows beside or below it, and over the icons of the
   sky chart, which sit on layer 10 */
.atlas-target-lead {
  position: sticky;
  z-index: 11;
  bottom: -1rem;
  min-width: 0;
  margin: 0 -1rem -1rem;
  padding: 0.5rem 1rem;
  background: rgb(17 24 39);
  border: 0;
  border-top: 1px solid var(--color-line);
  border-radius: 0 0 var(--radius-card) var(--radius-card);
}
.atlas-target-heading {
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-content-faint);
}
</style>
