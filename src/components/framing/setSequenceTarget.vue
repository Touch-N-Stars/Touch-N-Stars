<template>
  <div>
    <!-- Simple mode: the plan slews, centers and guides, so this is the main action -->
    <button
      type="button"
      :class="simple ? 'tns-btn-primary' : 'tns-btn-secondary'"
      :disabled="busy || disabled"
      @click="setSequenceTarget"
    >
      <Spinner v-if="busy" size="sm" />
      <span>
        {{
          simple ? $t('components.simpleMode.addToPlan') : $t('components.framing.setSequnceTarget')
        }}
      </span>
    </button>

    <SequenceTargetPickerModal
      :show="showPicker"
      :targets="pickerTargets"
      @close="showPicker = false"
      @confirm="onPickerConfirm"
    />
  </div>
</template>

<script setup>
import { usePlanTerms } from '@/composables/usePlanTerms';
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import apiService from '@/services/apiService';
import Spinner from '@/components/helpers/Spinner.vue';
import { useSimplePlanTargets } from '@/composables/useSimplePlanTargets';
import SequenceTargetPickerModal from '@/components/framing/SequenceTargetPickerModal.vue';
import { useFramingStore } from '@/store/framingStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { apiStore } from '@/store/store';
import { useToastStore } from '@/store/toastStore';
import {
  collectDsoContainers,
  findTargetAreaContainer,
  dsoContainerRaDegrees,
  dsoContainerDecDegrees,
  dsoContainerRaString,
  dsoContainerDecString,
} from '@/utils/sequenceTargets';
import { degreesToHMS, degreesToDMS } from '@/utils/utils';
import { useI18n } from 'vue-i18n';

const { seqT } = usePlanTerms();
const props = defineProps({
  raAngle: Number,
  decAngle: Number,
  name: String,
  disabled: Boolean,
});

const framingStore = useFramingStore();
const sequenceStore = useSequenceStore();
const sequenceV2Store = useSequenceV2Store();
const store = apiStore();
const toastStore = useToastStore();
const { t } = useI18n();
const router = useRouter();
const { active: simple, applyToTarget } = useSimplePlanTargets();
const busy = ref(false);

const showPicker = ref(false);
const pickerTargets = ref([]);
// The framing values captured when the button was tapped. Nothing is sent until the
// dialog is confirmed, so they have to survive until then.
const pendingTarget = ref(null);

const hasSequenceLoaded = computed(
  () =>
    sequenceStore.sequenceIsLoaded &&
    Array.isArray(sequenceStore.sequenceInfo) &&
    sequenceStore.sequenceInfo.length > 0
);

function buildCoordinateName(ra, dec) {
  return `RA ${degreesToHMS(ra)} Dec ${degreesToDMS(dec)}`;
}

function showError(message) {
  toastStore.showToast({
    type: 'error',
    title: seqT('title'),
    message,
  });
}

function showSuccess() {
  toastStore.showToast({
    type: 'success',
    title: seqT('title'),
    message: t('components.fav_target.modal_sequence_ok.message'),
  });
}

// The store actions always reload the sequence before returning, so a failure never
// leaves an optimistically set value behind -- only the toast has to be produced here.
function reportResult(result, fallbackMessage) {
  if (result?.ok) {
    showSuccess();
    // Simple mode: the target is in the plan, the night goes on on the home page
    if (simple.value) {
      store.showSkyAtlas = false;
      router.push('/start');
    }
    return;
  }
  if (result?.locked) {
    showError(seqT('controlsLockedMessage'));
    return;
  }
  showError(result?.error || fallbackMessage);
}

async function setSequenceTarget() {
  // Write the props into the framing store when they were passed in
  if (props.raAngle !== undefined && props.decAngle !== undefined) {
    framingStore.RAangle = props.raAngle;
    framingStore.DECangle = props.decAngle;

    // Build a selectedItem object when a name was passed in
    if (props.name) {
      framingStore.selectedItem = { Name: props.name };
    }
  }

  const name =
    framingStore.selectedItem?.Name ||
    props.name ||
    buildCoordinateName(framingStore.RAangle, framingStore.DECangle);
  const rotation = framingStore.rotationAngle;

  pendingTarget.value = {
    name,
    ra: framingStore.RAangle,
    dec: framingStore.DECangle,
    rotation,
  };

  // Without the plugin's sequence editor there is nothing to pick a target in -- legacy
  // behaviour: the first target of the sequence is overwritten.
  if (!store.sequenceEditorAvailable) {
    if (!hasSequenceLoaded.value) {
      console.error('No sequence loaded');
      showError(t('components.fav_target.modal_sequence_error.message'));
      return;
    }
    try {
      await apiService.sequnceTargetSet(
        name,
        framingStore.RAangle,
        framingStore.DECangle,
        rotation,
        0
      );
      showSuccess();
    } catch (error) {
      console.error('Error setting sequence target:', error);
      showError(
        error?.response?.data?.Message || t('components.fav_target.modal_sequence_error.message')
      );
    }
    return;
  }

  // Read-only: the list must show what the sequence holds right now, not a stale store
  // state, and no target may be changed before the user confirms.
  await sequenceV2Store.loadCurrent();
  const containers = collectDsoContainers(sequenceV2Store.data);

  // Nothing to pick from -- create the sequence's first target without asking. This is also
  // the fresh rig, whose plan is NINA's empty default sequence: the legacy sequence info says
  // "No sequence loaded" there, but the editor's tree has a target area to fill.
  if (containers.length === 0) {
    if (!findTargetAreaContainer(sequenceV2Store.data)) {
      showError(t('components.fav_target.modal_sequence_error.message'));
      return;
    }
    await applyToNewTarget(null);
    return;
  }

  pickerTargets.value = containers.map((container, index) => {
    const raStr = dsoContainerRaString(container);
    const decStr = dsoContainerDecString(container);
    return {
      id: container.Id,
      name:
        container.Name ||
        (raStr && `RA ${raStr} Dec ${decStr}`) ||
        t('components.framing.sequenceTargetPicker.unnamed', { index: index + 1 }),
      raStr,
      decStr,
      // N.I.N.A. creates a target at exactly 0/0
      unset: dsoContainerRaDegrees(container) === 0 && dsoContainerDecDegrees(container) === 0,
    };
  });
  showPicker.value = true;
}

async function onPickerConfirm(choice) {
  showPicker.value = false;
  if (choice.mode === 'replace') {
    await applyToExistingTarget(choice.id);
  } else if (choice.mode === 'copy') {
    await applyToCopiedTarget(choice.sourceId);
  } else {
    await applyToNewTarget(choice.afterId);
  }
}

async function applyToExistingTarget(id) {
  const target = pendingTarget.value;
  if (!target) return;
  busy.value = true;
  try {
    let result = await sequenceV2Store.setDsoTarget(
      id,
      target.name,
      target.ra,
      target.dec,
      target.rotation
    );
    // Simple mode: the plan slews to the target, centers it and starts guiding there
    if (result.ok && simple.value) result = await applyToTarget(id, { addExposure: true });
    reportResult(result, t('components.fav_target.modal_sequence_error.message'));
  } finally {
    busy.value = false;
  }
}

async function applyToNewTarget(afterId) {
  const target = pendingTarget.value;
  if (!target) return;
  const added = await sequenceV2Store.addDsoTarget(afterId);
  if (!added.ok) {
    reportResult(added, t('components.framing.sequenceTargetPicker.addFailed'));
    return;
  }
  await applyToExistingTarget(added.id);
}

// Copies an existing target with all its exposures and gives the copy the framing target.
async function applyToCopiedTarget(sourceId) {
  const target = pendingTarget.value;
  if (!target) return;
  const copied = await sequenceV2Store.copyDsoTarget(sourceId);
  if (!copied.ok) {
    reportResult(copied, t('components.sequence.simple.copyFailed'));
    return;
  }
  await applyToExistingTarget(copied.id);
}
</script>
