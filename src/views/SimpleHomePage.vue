<template>
  <div class="max-w-2xl mx-auto flex flex-col gap-4 pb-8">
    <!-- The mode only exists on PINS -->
    <div v-if="!available" class="tns-card flex flex-col gap-3">
      <h1 class="text-xl font-bold text-content">{{ $t('components.simpleMode.title') }}</h1>
      <p class="text-sm text-content-muted">{{ $t('components.simpleMode.pinsOnly') }}</p>
      <router-link to="/equipment" class="tns-btn-secondary">
        {{ $t('components.simpleMode.more.equipment') }}
      </router-link>
    </div>

    <!-- While the plan runs the page is the picture: the imaging cockpit fills the stage
         window like the camera page and brings the verdict, the details and the stop. -->
    <SimpleImagingCockpit
      v-else-if="phase === 'imaging'"
      :planSummary="planSummary"
      :remaining="plan.remainingSeconds > 0 ? plan.remaining : ''"
      :doneAt="plan.doneAt"
      :darkAt="planTimes.notBeforeMs ? formatClock(planTimes.notBeforeMs) : ''"
      :missingDevices="missingDevices"
      :stopping="busy.capture"
      :moreLinks="moreLinks"
      @stop="stopCapture"
    />

    <!-- Preparing, and after the plan: the start page is the camera. The newest picture fills
         the stage like in the cockpit, the panel floats on it: folded, the test picture and the
         step to do now (or, after the plan, the night's summary); opened, everything else. -->
    <SimpleLivePanel
      v-else
      ref="stage"
      testPicture
      :hold="manualFocus.moving"
      :manualFocus="manualFocus.active ? manualFocus : null"
      :details="panelOpen"
      :tall="panelOpen"
      placeholderKey="components.simpleMode.live.firstPicture"
      :placeholderHintKey="
        store.cameraInfo.Connected || !profileReady ? '' : 'components.simpleMode.live.noCamera'
      "
    >
      <template v-if="!manualFocus.active" #overlay-top="{ caption, ago, numbers }">
        <div class="min-w-0">
          <span class="block text-base font-bold leading-tight truncate">{{ stageTitle }}</span>
          <span v-if="caption || numbers || ago" class="block text-xs text-content-muted truncate">
            {{ [caption, numbers, ago].filter(Boolean).join(' · ') }}
          </span>
        </div>
        <span class="shrink-0 text-xs text-content-muted tabular-nums">
          {{ $t('components.simpleMode.night.progress', { done: doneCount, total: steps.length }) }}
        </span>
      </template>
      <template v-if="stageActivity && !manualFocus.active" #overlay-bottom>
        <Spinner size="sm" class="text-accent" />
        <span class="flex-1 min-w-0 truncate text-xs">{{ stageActivity }}</span>
      </template>

      <template v-if="manualFocus.active" #test-picture-end>
        <button
          type="button"
          class="tns-btn-secondary w-auto! shrink-0 px-3!"
          :disabled="manualFocus.moving || manualFocus.ending"
          :aria-label="$t('components.simpleMode.manualFocus.close')"
          :title="$t('components.simpleMode.manualFocus.close')"
          @click="manualFocus.close"
        >
          <XMarkIcon class="w-5 h-5" />
        </button>
      </template>

      <!-- Opened, the way back sits on top and stays there while the list scrolls -->
      <template v-if="panelOpen" #header>
        <button
          type="button"
          class="tns-btn-ghost w-full! justify-between! text-content-muted"
          :aria-expanded="true"
          data-haptic="none"
          @click="panelToggled = false"
        >
          <span>{{ $t('components.simpleMode.stage.showLess') }}</span>
          <ChevronUpIcon class="w-4 h-4 shrink-0 rotate-180" />
        </button>
      </template>

      <!-- Reached /start with the mode switched off (e.g. by a bookmark) -->
      <div v-if="!enabled" class="flex flex-col gap-2 rounded-control border border-accent/40 p-3">
        <p class="text-sm text-content">{{ $t('components.simpleMode.offHint') }}</p>
        <button type="button" class="tns-btn-secondary" @click="switchMode(true)">
          {{ $t('components.simpleMode.turnOn') }}
        </button>
      </div>

      <SimpleSetupChecks
        v-if="phase === 'prepare' && !profileLoading && !manualFocus.active"
        :key="`checks-${panelOpen}`"
        :folded="!panelOpen"
      />
      <!-- After the plan the flats are what comes next, so they stand before the summary: what
           they need (light source, filters) has to be seen before they are started -->
      <SimpleStepCard
        v-if="showFlatsCard"
        :number="stepNumber('flats')"
        :status="flatsStep.status"
        :current="true"
        :title="$t('components.simpleMode.steps.flats.title')"
        :description="$t('components.simpleMode.steps.flats.description')"
        :summary="summaries.flats || ''"
        :skippable="true"
        :hasMark="Boolean(marks.flats)"
        @mark="setMark('flats', $event)"
      >
        <SimpleFlatsStep :ref="setFlatsStepEl" :night="night" hideAction />
      </SimpleStepCard>
      <SimpleNightSummary
        v-if="phase === 'finished' || phase === 'ended'"
        :phase="phase"
        :night="night"
        :warming="cameraWarming"
        :flatsPending="showFlatsCard"
        :cutOff="cutOffTonight ? planProgress : null"
        @resume="setMark('end', null)"
      >
        <!-- While the flats are still to do they lead; ending the night stays one tap away -->
        <SimpleActionButton
          v-if="mainStepId !== 'end' && phase === 'finished'"
          :action="endAction"
        />
      </SimpleNightSummary>
      <!-- After the preparation the equipment only matters when a device dropped out -->
      <SimpleRigCard
        v-if="phase !== 'prepare' && missingDevices > 0"
        :hideAction="mainAction === connectAction"
      />
      <SimpleCoachHint v-if="phase === 'prepare' && panelOpen" />

      <!-- Alone in the panel, so the picture and the buttons share the screen of a phone -->
      <SimpleManualFocus
        v-if="manualFocus.active"
        :position="manualFocus.position"
        :steps="manualFocus.steps"
        :moving="manualFocus.moving"
        :ending="manualFocus.ending"
        :stopping="manualFocus.stopping"
        @move="manualFocus.move"
        @stop="manualFocus.stop"
      />

      <SimpleStepCard
        v-for="step in shownSteps"
        :key="step.id"
        :number="stepNumber(step.id)"
        :status="step.status"
        :current="step.id === leadId"
        :title="$t(`components.simpleMode.steps.${step.id}.title`)"
        :description="
          step.id === 'connect' && !profileReady
            ? ''
            : $t(`components.simpleMode.steps.${step.id}.description`)
        "
        :summary="summaries[step.id] || ''"
        :markable="MARKABLE_STEPS.includes(step.id) && !markIsMain(step.id)"
        :skippable="SKIPPABLE_STEPS.includes(step.id)"
        :hasMark="Boolean(marks[step.id])"
        @mark="setMark(step.id, $event)"
      >
        <!-- Every step shows what it needs; its action comes from stepActions and stands at the
             end of the card - or, for the step that leads, at the bottom of the panel -->
        <!-- Connect -->
        <template v-if="step.id === 'connect'">
          <SimpleRigCard embedded hideAction />
          <p
            v-if="
              step.status !== 'done' && equipmentToConnect.length && problemDevices.length === 0
            "
            class="text-xs text-content-faint"
          >
            {{ $t('components.simpleMode.steps.connect.hint') }}
          </p>
        </template>

        <!-- Cool the camera -->
        <template v-else-if="step.id === 'cool'">
          <DeviceNotConnected
            v-if="!store.cameraInfo.Connected"
            messageKey="components.simpleMode.needsCamera"
          />
          <SimpleCoolingSetup
            v-else-if="step.status !== 'done' && coolingSetupMissing"
            :ref="setCoolingSetupEl"
            @chosen="settingsStore.markCoolingSetUp(store.profileInfo?.Id)"
          />
          <NumberInputPicker
            v-else-if="step.status !== 'done'"
            :modelValue="coolTemp"
            labelKey="components.simpleMode.steps.cool.targetTemp"
            :label="$t('components.simpleMode.steps.cool.targetTemp')"
            inputId="simple-mode-cool-temp"
            :min="-40"
            :max="20"
            :step="1"
            :decimalPlaces="0"
            :useDefaultSentinel="false"
            labelPosition="top"
            wrapperClass="w-full"
            @update:modelValue="settingsStore.setSimpleModeCoolTemp($event)"
          />
        </template>

        <!-- Mount ready -->
        <template v-else-if="step.id === 'mount'">
          <p
            v-if="store.mountInfo.Connected && step.status !== 'done' && tppaStore.stoppedAfterRun"
            class="text-xs text-status-warn"
          >
            {{ $t('components.simpleMode.steps.mount.trackingOffAfterPolar') }}
          </p>
        </template>

        <!-- Polar alignment -->
        <template v-else-if="step.id === 'polar'">
          <p v-if="!focusSettled" class="text-xs text-status-warn">
            {{ $t('components.simpleMode.focusFirst') }}
          </p>
          <!-- While something is missing for it the main action is to fix that -->
          <SimpleActionButton v-if="isMain('polar') && setupFix" :action="polarAction" />
        </template>

        <!-- Target: picked in the sky atlas and put into the plan, which slews there,
               centers it and starts guiding on its own -->
        <template v-else-if="step.id === 'target'">
          <p v-if="databaseMissing" class="text-xs text-status-warn">
            {{ $t('components.simpleMode.setupChecks.blockedTarget') }}
          </p>
          <SimpleUsedUpPlan
            v-if="usedUp"
            :busy="busy.plan"
            :disabled="sequenceStore.sequenceControlsLocked"
            @repeat="repeatPlan"
          />
          <ul v-else-if="planTargetNames.length" class="flex flex-col gap-1 text-sm text-content">
            <li v-for="(name, index) in planTargetNames" :key="index" class="truncate">
              {{ name }}
            </li>
          </ul>
          <!-- The atlas' own button label, so the hint matches in every language -->
          <p v-else class="text-xs text-content-muted">
            {{
              $t('components.simpleMode.steps.target.how', {
                button: $t('components.simpleMode.addToPlan'),
              })
            }}
          </p>
          <p v-if="calibrationRiskKey" class="text-xs text-status-warn">
            {{ $t(`components.simpleMode.steps.target.calibrationRisk.${calibrationRiskKey}`) }}
          </p>
        </template>

        <!-- Focus -->
        <template v-else-if="step.id === 'focus'">
          <!-- Autofocus needs a one-time setup per telescope (step size, exposure,
               star detection); unset, a run tends to fail. Hocus Focus brings the
               assistant for it, which then is the step's action. -->
          <template v-if="afSetupNeeded && !store.focuserAfInfo?.autofocus_running">
            <p class="text-sm text-content">
              {{ $t('components.simpleMode.steps.focus.setupFirst') }}
            </p>
            <SimpleActionButton :action="autofocusAction" />
          </template>
          <!-- The running curve: NINA's autofocus window is hidden in the simple mode -->
          <div
            v-if="store.focuserAfInfo?.autofocus_running"
            class="simple-af-graph overflow-hidden"
          >
            <AfShowGraph />
          </div>
          <!-- Focus needs stars in the picture; the target step comes later, so the way
               to point the telescope somewhere is offered here too. -->
          <button
            v-else-if="store.mountInfo.Connected"
            type="button"
            class="tns-btn-secondary"
            @click="openAtlas"
          >
            {{ $t('components.simpleMode.steps.focus.pointAtStars') }}
          </button>
          <template v-if="store.focuserInfo.Connected">
            <p v-if="store.afCancelled" class="text-xs text-content-muted">
              {{ $t('components.simpleMode.steps.focus.cancelled') }}
            </p>
            <!-- Far out of focus the autofocus finds no stars -->
            <button
              v-if="phase === 'prepare' && manualFocus.available"
              type="button"
              class="tns-btn-secondary"
              @click="startManualFocus"
            >
              {{ $t('components.simpleMode.steps.focus.manual') }}
            </button>
            <router-link to="/autofocus" class="tns-btn-secondary">
              {{ $t('components.simpleMode.steps.focus.watch') }}
            </router-link>
          </template>
          <!-- No motor focuser: pictures in a loop on the stage while turning the knob -->
          <p v-else-if="store.cameraInfo.Connected" class="text-xs text-content-muted">
            {{ $t('components.simpleMode.steps.focus.liveHint') }}
          </p>
        </template>

        <!-- Guiding: the guider built into PINS, chosen and calibrated once -->
        <template v-else-if="step.id === 'guide'">
          <!-- Which guider is set up is only known with the profile -->
          <p v-if="profileFailed" class="text-sm text-content-muted">
            {{ $t('components.deviceProfile.failed') }}
          </p>
          <!-- The connect step tells that it is loading -->
          <template v-else-if="profileLoading"></template>
          <template v-else-if="!usesNativeGuider">
            <p class="text-sm text-content">
              {{ $t('components.simpleMode.steps.guide.useNativeHint') }}
            </p>
            <p v-if="nativeGuiderOffered === false" class="text-xs text-status-warn">
              {{ $t('components.simpleMode.steps.guide.nativeMissing') }}
              <b>{{ $t('components.simpleMode.more.system') }}</b>
            </p>
          </template>
          <SimpleGuideCameraSelect
            v-else-if="!guideCameraChosen && !isMain('guide')"
            :cameras="guideCameras"
            :busy="busy.guide"
            @choose="chooseGuideCamera"
          />
          <!-- Calibrated once, the plan guides at every target by itself -->
          <template v-else-if="store.guiderInfo.Connected">
            <p v-if="calibrating" class="text-sm text-content">
              {{
                nativeGuiderStore.summary.calibrationSlew
                  ? $t('components.simpleMode.steps.guide.slewingToCalibration')
                  : $t('components.simpleMode.steps.guide.calibrating')
              }}
            </p>
            <p v-else class="text-xs text-content-muted">
              {{
                nativeGuiderStore.isCalibrated
                  ? $t('components.simpleMode.steps.guide.calibratedHint')
                  : $t('components.simpleMode.steps.guide.calibrateHint')
              }}
            </p>
          </template>
          <DeviceNotConnected
            v-else-if="guideCameraChosen"
            messageKey="components.simpleMode.needsGuider"
          />
          <router-link
            v-if="usesNativeGuider && stepActions.guide?.to !== '/guider'"
            to="/guider"
            class="tns-btn-secondary"
          >
            {{ $t('components.simpleMode.steps.guide.details') }}
          </router-link>
        </template>

        <!-- Capture. What to check comes before the numbers: the start is always in reach, so a
             warning at the end of the card could be passed over -->
        <template v-else-if="step.id === 'capture'">
          <p v-if="plan.targets === 0" class="text-xs text-content-faint">
            {{ $t('components.simpleMode.steps.capture.noPlan') }}
          </p>
          <p v-else-if="plan.totalSeconds === 0" class="text-xs text-status-warn">
            {{ $t('components.simpleMode.steps.capture.noExposures') }}
          </p>
          <SimpleUsedUpPlan
            v-if="usedUp"
            :busy="busy.plan"
            :disabled="sequenceStore.sequenceControlsLocked"
            @repeat="repeatPlan"
          />
          <div
            v-for="warning in planWarnings"
            :key="warning.key"
            class="flex flex-col gap-2 rounded-control border border-status-warn/40 p-3"
          >
            <p class="text-sm text-content">{{ warning.text }}</p>
            <button
              type="button"
              class="tns-btn-secondary"
              :disabled="busy.plan || sequenceStore.sequenceControlsLocked"
              @click="warning.fix"
            >
              <Spinner v-if="busy.plan" size="sm" />
              {{ warning.fixLabel }}
            </button>
          </div>
          <div v-if="plan.targets > 0" class="grid grid-cols-2 gap-2">
            <div class="tns-stat-tile">
              <span class="tns-stat-label">{{
                $t('components.simpleMode.steps.capture.targets')
              }}</span>
              <span class="tns-stat-value">{{ plan.targets }}</span>
            </div>
            <div class="tns-stat-tile">
              <span class="tns-stat-label">{{
                $t('components.simpleMode.steps.capture.remaining')
              }}</span>
              <span class="tns-stat-value">{{ plan.remaining }}</span>
            </div>
          </div>
          <SimpleNightWindow
            v-if="!sequenceStore.sequenceRunning"
            :planSummary="planSummary"
            :planTimes="planTimes"
          />
          <SimpleFlipForecast v-if="!flipTriggerMissing" :planSummary="planSummary" />
          <router-link
            v-if="stepActions.capture.to !== '/sequence'"
            to="/sequence"
            class="tns-btn-secondary"
          >
            {{ $t('components.simpleMode.steps.capture.editPlan') }}
          </router-link>
          <!-- Only after "End the night" with the plan still running: else the cockpit stands here -->
          <router-link
            v-if="sequenceStore.sequenceRunning"
            to="/overview?tab=history"
            class="tns-btn-secondary"
          >
            {{ $t('components.simpleMode.steps.capture.watch') }}
          </router-link>
        </template>

        <!-- Flats: the component knows its own action, it depends on what is picked in it -->
        <SimpleFlatsStep v-else-if="step.id === 'flats'" :night="night" />

        <SimpleActionButton
          v-if="stepActions[step.id] && !isMain(step.id)"
          :action="stepActions[step.id]"
        />
      </SimpleStepCard>

      <button
        v-if="!panelOpen && !manualFocus.active"
        type="button"
        class="tns-btn-ghost w-full! justify-between! text-content-muted"
        :aria-expanded="false"
        data-haptic="none"
        @click="panelToggled = true"
      >
        <span>{{ $t('components.simpleMode.stage.showAll') }}</span>
        <ChevronUpIcon class="w-4 h-4 shrink-0" />
      </button>

      <!-- The one thing to do now. Always on the screen, whatever the panel shows above it. -->
      <template v-if="mainAction || chooseCameraIsMain" #footer>
        <SimpleGuideCameraSelect
          v-if="chooseCameraIsMain"
          :cameras="guideCameras"
          :busy="busy.guide"
          lead
          @choose="chooseGuideCamera"
        />
        <SimpleActionButton v-else lead :action="mainAction" />
      </template>

      <!-- Everything else, one tap away -->
      <template v-if="panelOpen" #actions>
        <h2 class="tns-section-title">{{ $t('components.simpleMode.more.title') }}</h2>
        <div class="grid grid-cols-2 gap-2">
          <router-link
            v-for="link in moreLinks"
            :key="link.to"
            :to="link.to"
            class="tns-btn-secondary"
          >
            {{ $t(link.labelKey) }}
          </router-link>
          <!-- Logs for the team: the plugin navigation is hidden in the simple mode -->
          <button
            v-if="logCollectorAvailable"
            type="button"
            class="tns-btn-secondary"
            @click="openLogCollector"
          >
            {{ $t('components.simpleMode.more.sendLogs') }}
          </button>
        </div>
        <button
          v-if="enabled"
          type="button"
          class="tns-btn-ghost w-full! text-content-muted"
          @click="switchMode(false)"
        >
          {{ $t('components.simpleMode.showAll') }}
        </button>
      </template>
    </SimpleLivePanel>

    <HfSetupAssistant
      v-if="hfStore.available"
      :show="showAfSetup"
      @finished="settingsStore.markAutofocusSetUp(store.profileInfo?.Id)"
      @close="showAfSetup = false"
    />

    <SequencePreflightDialog :warnings="preflightWarnings" @answer="answerPreflight" />

    <SimpleEndNightModal
      :show="showEndNight"
      @close="showEndNight = false"
      @finished="(ok) => ok && setMark('end', 'done')"
      @shutdown="shutDown"
    />
  </div>
</template>

<script setup>
import { usePlanTerms } from '@/composables/usePlanTerms';
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { useSettingsStore } from '@/store/settingsStore';
import { useCameraStore } from '@/store/cameraStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { useTppaStore } from '@/store/tppaStore';
import { useToastStore } from '@/store/toastStore';
import { useStatusBarStore } from '@/store/statusBarStore';
import { useNativeGuiderStore } from '@/store/nativeGuiderStore';
import { useEquipmentStore } from '@/store/equipmentStore';
import { NATIVE_GUIDER_ID, isNativeGuiderInUse } from '@/utils/nativeGuider';
import { setProfileDevice } from '@/utils/equipmentDevices';
import { useSimpleMode } from '@/composables/useSimpleMode';
import { useLogCollector } from '@/composables/useLogCollector';
import { useConnectAction } from '@/composables/useConnectAction';
import { useEquipmentConnection } from '@/composables/useEquipmentConnection';
import { usePolling } from '@/composables/usePolling';
import { waitForState } from '@/utils/waitForState';
import Spinner from '@/components/helpers/Spinner.vue';
import DeviceNotConnected from '@/components/helpers/DeviceNotConnected.vue';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import SimpleRigCard from '@/components/simpleMode/SimpleRigCard.vue';
import SimpleLivePanel from '@/components/simpleMode/SimpleLivePanel.vue';
import SimpleActionButton from '@/components/simpleMode/SimpleActionButton.vue';
import SimpleGuideCameraSelect from '@/components/simpleMode/SimpleGuideCameraSelect.vue';
import SimpleStepCard from '@/components/simpleMode/SimpleStepCard.vue';
import SimpleEndNightModal from '@/components/simpleMode/SimpleEndNightModal.vue';
import SimpleFlatsStep from '@/components/simpleMode/SimpleFlatsStep.vue';
import { useFlatassistantStore } from '@/store/flatassistantStore';
import { flatsRunState } from '@/utils/simpleFlats';
import SimpleSetupChecks from '@/components/simpleMode/SimpleSetupChecks.vue';
import SimpleImagingCockpit from '@/components/simpleMode/SimpleImagingCockpit.vue';
import SimpleNightSummary from '@/components/simpleMode/SimpleNightSummary.vue';
import SimpleCoachHint from '@/components/simpleMode/SimpleCoachHint.vue';
import SimpleUsedUpPlan from '@/components/simpleMode/SimpleUsedUpPlan.vue';
import SimpleNightWindow from '@/components/simpleMode/SimpleNightWindow.vue';
import SimpleFlipForecast from '@/components/simpleMode/SimpleFlipForecast.vue';
import SimpleCoolingSetup from '@/components/simpleMode/SimpleCoolingSetup.vue';
import { CUSTOM_COOLING_ID, matchCoolingPreset } from '@/utils/coolingPresets';
import { usePlanSummary } from '@/composables/usePlanSummary';
import { useSimplePlanTargets } from '@/composables/useSimplePlanTargets';
import { raDecToAltAz } from '@/utils/utils';
import {
  dsoContainerDecDegrees,
  dsoContainerHasTarget,
  dsoContainerName,
  dsoContainerRaDegrees,
} from '@/utils/sequenceTargets';
import { ChevronUpIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import HfSetupAssistant from '@/components/focuser/hocus/HfSetupAssistant.vue';
import { useHocusFocusStore } from '@/store/hocusFocusStore';
import { useSimpleSetupChecks } from '@/composables/useSimpleSetupChecks';
import {
  MARKABLE_STEPS,
  SKIPPABLE_STEPS,
  calibrationRisk,
  isInNight,
  isWarmingUp,
  leadStepId,
  marksForNight,
  nightKey,
  nightPhase,
  nightSteps,
  planPicturesTaken,
  planUsedUp,
  planStartSteps,
  refocusInterval,
  targetsMissingSteps,
} from '@/utils/simpleMode';
import { PARK_SCOPE_TYPE, endOfPlan, formatClock, formatDuration } from '@/utils/sequenceSimple';
import {
  autofocusStartRefusal,
  autofocusStopRefusal,
  isBackendRefusal,
  reportBackendRefusal,
  toastBackendError,
} from '@/utils/backendErrors';
import { localDecimal } from '@/utils/localeNumber';
import AfShowGraph from '@/components/focuser/AfShowGraph.vue';
import SequencePreflightDialog from '@/components/sequence/SequencePreflightDialog.vue';
import { useManualFocusStore } from '@/store/manualFocusStore';
import SimpleManualFocus from '@/components/simpleMode/SimpleManualFocus.vue';
import { useSequencePreflight } from '@/composables/useSequencePreflight';

const { seqT } = usePlanTerms();
const { t } = useI18n();
const router = useRouter();
const store = apiStore();
const settingsStore = useSettingsStore();
const cameraStore = useCameraStore();
const sequenceStore = useSequenceStore();
const sequenceV2Store = useSequenceV2Store();
const tppaStore = useTppaStore();
const toastStore = useToastStore();
const nativeGuiderStore = useNativeGuiderStore();
const equipmentStore = useEquipmentStore();
const hfStore = useHocusFocusStore();
const { available, enabled } = useSimpleMode();
const { available: logCollectorAvailable, openLogCollector } = useLogCollector();
const { preflightWarnings, answerPreflight, confirmPreflight } = useSequencePreflight();
const { allConnected, equipmentToConnect, problemDevices, isDeviceConnected } =
  useEquipmentConnection();
// Until the profile is there, missing devices and settings are only not known yet.
const profileReady = computed(() => store.profileStatus === 'ready');
const profileLoading = computed(() => store.profileStatus === 'loading');
const profileFailed = computed(() => store.profileStatus === 'error');
const { locationMissing, databaseMissing } = useSimpleSetupChecks();
const {
  wantedSteps,
  applyToTargets,
  refocus,
  flipTriggerMissing,
  addFlipTrigger,
  endStepsMissing,
  addEndSteps,
} = useSimplePlanTargets();
// Which closing steps the warning names: 'park', 'warm' or 'both'.
const endStepsMissingKey = computed(() => {
  const park = endStepsMissing.value.includes(PARK_SCOPE_TYPE);
  if (park && endStepsMissing.value.length > 1) return 'both';
  return park ? 'park' : 'warm';
});

// --- Night and clock -------------------------------------------------------------------
// A local clock, not a backend poll: it rolls the night over at noon and moves the
// plan's "done at" forward while the page is open.
const nowMs = ref(Date.now());
usePolling(() => (nowMs.value = Date.now()), 60000, { immediate: false });
const night = computed(() => nightKey(new Date(nowMs.value)));
const marks = computed(() => marksForNight(settingsStore.simpleMode?.steps, night.value));

function setMark(stepId, mark) {
  settingsStore.setSimpleModeStepMark(night.value, stepId, mark);
}

const coolTemp = computed(() => {
  const value = Number(settingsStore.simpleMode?.coolTemp);
  return Number.isFinite(value) ? value : -10;
});

// --- Last autofocus --------------------------------------------------------------------
// Read from the backend, so an autofocus run from the focus page or by the sequence counts too.
const lastAfTimestamp = ref(null);
async function refreshLastAutofocus() {
  if (!store.focuserInfo.Connected) return;
  try {
    const response = await apiService.focuserLastAf();
    lastAfTimestamp.value = response?.Success ? (response.Response?.Timestamp ?? null) : null;
  } catch {
    lastAfTimestamp.value = null;
  }
}
watch(
  () => store.focuserAfInfo?.autofocus_running,
  (running, wasRunning) => {
    if (wasRunning && !running) refreshLastAutofocus();
  }
);
watch(() => store.focuserInfo.Connected, refreshLastAutofocus);

// --- Autofocus setup ---------------------------------------------------------------------
// Offered until the assistant was finished for this profile on this device. Only with Hocus
// Focus, which brings the assistant; same availability probe as the focus page.
const showAfSetup = ref(false);
watch(
  () => [store.isPINS, store.connectionEpoch],
  () => hfStore.checkAvailability(),
  { immediate: true }
);
const afSetupNeeded = computed(
  () =>
    hfStore.available === true &&
    store.focuserInfo.Connected &&
    !settingsStore.simpleMode?.afSetupProfiles?.includes(store.profileInfo?.Id)
);

// The last-af report carries no outcome: a failed run is written too (seen with Hocus Focus).
// The plugin's autofocus info knows how the last run ended. A run the user cancelled counts as
// an error there, but it writes no report: the last report and its focus still hold.
const lastAfFailed = computed(() => store.focuserAfInfo?.afError === true && !store.afCancelled);
const lastAfSucceededTonight = computed(
  () => isInNight(lastAfTimestamp.value, night.value) && !lastAfFailed.value
);

// --- Plan ------------------------------------------------------------------------------
const { planSummary, planTimes, cutOff } = usePlanSummary(nowMs);
// A plan ends at dawn between two ticks of the clock
watch(
  () => sequenceStore.sequenceRunning,
  () => (nowMs.value = Date.now())
);
// Pictures taken and planned over all targets, for the summary of a plan that dawn ended.
const planProgress = computed(() => {
  const rows = planSummary.value.targets.flatMap((target) => target.rows);
  const sum = (key) => rows.reduce((total, row) => total + (row.enabled ? row[key] : 0), 0);
  return { taken: sum('completed'), planned: sum('iterations') };
});
const plan = computed(() => {
  const summary = planSummary.value;
  return {
    targets: summary.targets.length,
    totalSeconds: summary.totalSeconds,
    remainingSeconds: summary.remainingSeconds,
    remaining: formatDuration(summary.remainingSeconds),
    doneAt: summary.remainingSeconds > 0 ? formatClock(summary.endMs) : '',
  };
});
// Targets that were given an object or coordinates (a fresh one still says RA 0 / Dec 0).
const planTargets = computed(() =>
  planSummary.value.targets.filter((target) => dsoContainerHasTarget(target.container))
);
const planTargetNames = computed(() =>
  planTargets.value.map(
    ({ container }) =>
      dsoContainerName(container) ||
      t('components.simpleMode.steps.target.coordinates', {
        ra: Number(dsoContainerRaDegrees(container)).toFixed(2),
        dec: Number(dsoContainerDecDegrees(container)).toFixed(2),
      })
  )
);
// Targets the plan would not slew to or not guide; the capture step offers to fix them.
const missingSteps = computed(() =>
  targetsMissingSteps(planSummary.value, {
    guiding: wantedSteps.value.startGuiding,
    afOnFilterChange: wantedSteps.value.afOnFilterChange,
  })
);
// What the plan should do at every target, in words: "go there, guide, refocus after …".
const wantedStepNames = computed(() =>
  ['slew', wantedSteps.value.startGuiding && 'guide', wantedSteps.value.afOnFilterChange && 'focus']
    .filter(Boolean)
    .map((part) => t(`components.simpleMode.steps.capture.missingStepParts.${part}`))
    .join(', ')
);

// --- Steps -----------------------------------------------------------------------------
// --- Guiding: the guider built into PINS ------------------------------------------------
// The simple mode guides with PINS' own guider (no PHD2): one device, one guide camera slot,
// calibration on the first start. Older PINS builds do not offer it; then the step says so.
const usesNativeGuider = computed(() => isNativeGuiderInUse(store));
// null = not asked yet, true/false = whether PINS lists the built-in guider as a device.
const nativeGuiderOffered = ref(null);
async function refreshGuiderOptions() {
  try {
    const response = await apiService.guiderAction('list-devices');
    const list = Array.isArray(response?.Response) ? response.Response : null;
    nativeGuiderOffered.value = list ? list.some((d) => d?.Id === NATIVE_GUIDER_ID) : null;
  } catch {
    nativeGuiderOffered.value = null;
  }
}
const guideCameraChosen = computed(() => {
  const id = store.profileInfo?.GuideCameraSettings?.Id;
  return Boolean(id) && id !== 'No_Device';
});

// Guide cameras PINS can see, without the "no camera" entry and the imaging camera (one
// device cannot serve both slots).
const guideCameras = ref([]);
async function refreshGuideCameras() {
  try {
    const response = await apiService.guideCameraAction('list-devices');
    const list = Array.isArray(response?.Response) ? response.Response : [];
    const imagingId = store.profileInfo?.CameraSettings?.Id;
    guideCameras.value = list
      .filter((d) => d?.Id && d.Id !== 'No_Device' && d.Id !== imagingId)
      .map((d) => ({ id: d.Id, name: d.DisplayName || d.Name || d.Id }));
  } catch {
    guideCameras.value = [];
  }
}
function chooseGuideCamera(id) {
  if (!id) return;
  return withBusy('guide', async () => {
    await selectProfileDevice('guideCameraAction', id);
  });
}
watch(
  () => usesNativeGuider.value && !guideCameraChosen.value,
  (needed) => {
    if (needed) refreshGuideCameras();
  },
  { immediate: true }
);
// The guider's own state when it is the built-in one: it knows more states than ninaAPI.
const guiderState = computed(() =>
  usesNativeGuider.value && store.guiderInfo.Connected
    ? nativeGuiderStore.state
    : (store.guiderInfo.State ?? '')
);
const guiderCalibrated = computed(
  () => usesNativeGuider.value && store.guiderInfo.Connected && nativeGuiderStore.isCalibrated
);
// Calibrating, or on the way to the calibration position.
const calibrating = computed(
  () => guiderState.value === 'Calibrating' || nativeGuiderStore.summary.calibrationSlew === true
);
// Why the calibration cannot slew to its position now (locale key), or null.
const calibrationBlocker = computed(() => {
  if (!store.mountInfo.Connected) return 'components.simpleMode.needsMount';
  if (store.mountInfo.AtPark) return 'components.simpleMode.steps.guide.unparkFirst';
  return null;
});
watch(
  () => [usesNativeGuider.value, store.guiderInfo.Connected],
  ([native, connected]) => {
    if (native && connected) nativeGuiderStore.refreshStatus();
  },
  { immediate: true }
);

// --- Flats ------------------------------------------------------------------------------
const flatsStore = useFlatassistantStore();
const flatsRun = computed(() => flatsRunState(flatsStore.status, night.value));

const takenTonight = computed(() => planPicturesTaken(store.imageHistoryInfo, night.value));
const cutOffTonight = computed(() => cutOff.value && takenTonight.value === true);
const sequenceState = computed(() => ({
  running: sequenceStore.sequenceRunning,
  targets: plan.value.targets,
  targetSet: planTargets.value.length > 0,
  totalSeconds: plan.value.totalSeconds,
  remainingSeconds: plan.value.remainingSeconds,
  takenTonight: takenTonight.value,
  cutOff: cutOff.value,
}));
// The plan of an earlier night is still loaded, with nothing left to take
const usedUp = computed(() => planUsedUp(sequenceState.value));

const steps = computed(() =>
  nightSteps({
    hasEquipment: equipmentToConnect.value.length > 0,
    allConnected: allConnected.value,
    camera: {
      connected: store.cameraInfo.Connected,
      canCool: Boolean(store.cameraInfo.Connected && store.cameraInfo.CanSetTemperature),
      coolerOn: ['cooling', 'holding'].includes(cameraStore.coolingState),
      warming: cameraWarming.value,
      ramping: cameraStore.coolingState === 'cooling',
      setPoint: store.cameraInfo.TemperatureSetPoint,
      temperature: store.cameraInfo.Temperature,
      targetTemp: coolingTarget.value,
    },
    mount: {
      connected: store.mountInfo.Connected,
      parked: store.mountIsParked,
      tracking: Boolean(store.mountInfo.TrackingEnabled),
      slewing: store.mountIsSlewing,
    },
    focuser: {
      connected: store.focuserInfo.Connected,
      afRunning: Boolean(store.focuserAfInfo?.autofocus_running),
      afDoneTonight: lastAfSucceededTonight.value,
    },
    // Always offered on PINS: the built-in guider needs no extra software, only a guide camera.
    guider: {
      inProfile: true,
      // The slew to the calibration position belongs to the calibration
      state: calibrating.value ? 'Calibrating' : guiderState.value,
      ready: usesNativeGuider.value && guideCameraChosen.value,
      calibrated: guiderCalibrated.value,
    },
    sequence: sequenceState.value,
    tppaRunning: tppaStore.isRunning,
    flats: flatsRun.value,
    marks: marks.value,
  })
);
const leadId = computed(() => leadStepId(steps.value));
// Plate solving (polar alignment, centering) needs sharp stars: those steps remind of focus
// until it is done or deliberately skipped.
const focusSettled = computed(() =>
  ['done', 'skipped'].includes(steps.value.find((step) => step.id === 'focus')?.status)
);
const doneCount = computed(
  () => steps.value.filter((step) => ['done', 'skipped'].includes(step.status)).length
);

// Without a calibration the plan calibrates at the first target. Near the pole or low in the
// sky that goes wrong, so the target step asks for the one-time calibration first.
const calibrationRiskKey = computed(() => {
  const guide = steps.value.find((step) => step.id === 'guide')?.status;
  if (guide === 'done' || guide === 'skipped') return null;
  const next = planTargets.value.find((target) => target.remainingSeconds > 0)?.container;
  if (!next) return null;
  const ra = dsoContainerRaDegrees(next);
  const dec = dsoContainerDecDegrees(next);
  const location = store.profileInfo?.AstrometrySettings;
  const altitude =
    ra !== null && dec !== null && location
      ? raDecToAltAz(ra, dec, location.Latitude ?? 0, location.Longitude ?? 0).altitude
      : null;
  return calibrationRisk({ decDeg: dec, altitudeDeg: altitude });
});

// What the camera was last told to cool to; the profile's temperature before the first run.
const coolingTarget = computed(() => store.cameraInfo.TargetTemp ?? cameraStore.targetTemp);
const cameraWarming = computed(
  () =>
    Boolean(store.cameraInfo.Connected) &&
    isWarmingUp({
      coolingState: cameraStore.coolingState,
      setPoint: store.cameraInfo.TemperatureSetPoint,
      temperature: store.cameraInfo.Temperature,
      targetTemp: coolingTarget.value,
    })
);

// --- Phase of the night: what leads the page ---------------------------------------------
const phase = computed(() => nightPhase(steps.value));

const flatsStep = computed(() => steps.value.find((step) => step.id === 'flats'));
// After the plan the flats are the next thing to do, before "End the night".
const showFlatsCard = computed(
  () => phase.value === 'finished' && ['open', 'running'].includes(flatsStep.value?.status)
);
const stepNumber = (id) => steps.value.findIndex((step) => step.id === id) + 1;

// --- The panel on the stage ------------------------------------------------------------------
// Folded it holds what to do now, so the picture keeps the stage: while preparing the current
// step, after the plan the summary. Opened, every step and everything else. A new phase starts
// folded again; with nothing to do now it starts open.
const stage = ref(null);
const panelToggled = ref(null);
watch(phase, () => (panelToggled.value = null));
const leadStep = computed(() =>
  phase.value === 'prepare' ? (steps.value.find((step) => step.id === leadId.value) ?? null) : null
);
// Rough focusing with the motor focuser takes the folded panel for itself.
const manualFocus = useManualFocusStore();
onMounted(() => manualFocus.attach(() => stage.value?.takeTestPicture({ loop: true })));
onUnmounted(() => manualFocus.detach());
watch(phase, () => manualFocus.active && manualFocus.close());
function startManualFocus() {
  panelToggled.value = null;
  manualFocus.start();
}
const panelOpen = computed(
  () =>
    !manualFocus.active && (panelToggled.value ?? (phase.value === 'prepare' && !leadStep.value))
);
// Another step leads, or the panel opened or closed: show its top, not the old scroll spot.
watch([() => leadStep.value?.id, panelOpen], () => nextTick(() => stage.value?.scrollPanelToTop()));
const shownSteps = computed(() => {
  if (manualFocus.active) return [];
  // The flats have a card of their own after the plan
  if (panelOpen.value) {
    return steps.value.filter((step) => step.id !== 'flats' || !showFlatsCard.value);
  }
  return leadStep.value ? [leadStep.value] : [];
});

// The state of the night in the chip: what the steps are for, or that they are through.
const stageTitle = computed(() => {
  if (phase.value === 'ended') return t('components.simpleMode.summary.ended.title');
  if (phase.value === 'finished') {
    return cutOffTonight.value
      ? t('components.simpleMode.summary.finished.cutOffTitle')
      : t('components.simpleMode.summary.finished.title');
  }
  return t('components.simpleMode.title');
});

const missingDevices = computed(
  () => equipmentToConnect.value.filter((d) => !isDeviceConnected(d.apiName)).length
);

// What the rig does right now, for the second line of the chip on the stage.
const stageActivity = computed(() => {
  const A = 'components.simpleMode.cockpit.activity';
  if (store.focuserAfInfo?.autofocus_running) return t(`${A}.autofocus`);
  if (calibrating.value) return t(`${A}.calibrating`);
  if (tppaStore.isRunning) return t('components.simpleMode.stage.polarRunning');
  if (store.mountIsSlewing) return t(`${A}.slewing`);
  // The loop stays named between its pictures, so the line does not flicker
  if (cameraStore.isLooping) return t('components.simpleMode.stage.looping');
  if (store.cameraInfo.IsExposing) return t(`${A}.exposing`);
  if (cameraStore.coolingState === 'cooling') {
    return t('components.simpleMode.stage.cooling', { temp: coolingTarget.value });
  }
  if (cameraWarming.value) return t('components.simpleMode.stage.warming');
  return '';
});

function formatTemp(value) {
  return Number.isFinite(value) ? `${localDecimal(value, 1)} °C` : '–';
}

const summaries = computed(() => {
  const connected = equipmentToConnect.value.filter((d) => isDeviceConnected(d.apiName)).length;
  const lastAf = lastAfTimestamp.value ? new Date(lastAfTimestamp.value).getTime() : null;
  return {
    // Until then SimpleRigCard in the step tells what is going on
    connect: profileReady.value
      ? t('components.simpleMode.steps.connect.summary', {
          connected,
          total: equipmentToConnect.value.length,
        })
      : '',
    cool: !store.cameraInfo.Connected
      ? ''
      : cameraWarming.value
        ? t('components.simpleMode.steps.cool.warmingSummary', {
            temp: formatTemp(store.cameraInfo.Temperature),
          })
        : `${formatTemp(store.cameraInfo.Temperature)} → ${formatTemp(
            cameraStore.coolingState === 'off' ? coolTemp.value : coolingTarget.value
          )}`,
    mount: !store.mountInfo.Connected
      ? ''
      : store.mountIsParked
        ? t('components.simpleMode.rig.parked')
        : store.mountInfo.TrackingEnabled
          ? t('components.simpleMode.rig.tracking')
          : t('components.simpleMode.rig.notTracking'),
    flats: flatsRun.value.running
      ? t('components.simpleMode.steps.flats.runningSummary')
      : flatsRun.value.succeededTonight
        ? t('components.simpleMode.steps.flats.doneSummary')
        : '',
    target: usedUp.value
      ? ''
      : planTargetNames.value.length > 1
        ? t('components.simpleMode.steps.target.summaryMany', {
            name: planTargetNames.value[0],
            count: planTargetNames.value.length - 1,
          })
        : (planTargetNames.value[0] ?? ''),
    focus:
      lastAf && isInNight(lastAfTimestamp.value, night.value)
        ? t(
            lastAfFailed.value
              ? 'components.simpleMode.steps.focus.lastFailed'
              : 'components.simpleMode.steps.focus.lastRun',
            { time: formatClock(lastAf) }
          )
        : '',
    guide: guiderCalibrated.value
      ? t('components.simpleMode.steps.guide.calibratedSummary')
      : store.guiderInfo.Connected
        ? t(`components.simpleMode.guiderState.${guiderStateKey(guiderState.value)}`)
        : '',
    capture: captureSummary(),
  };
});

function captureSummary() {
  const { targets, totalSeconds, doneAt } = plan.value;
  if (targets === 0) return '';
  if (totalSeconds === 0) {
    return t('components.simpleMode.steps.capture.summaryEmpty', { targets }, targets);
  }
  if (cutOffTonight.value) {
    return t('components.simpleMode.steps.capture.summaryCutOff', planProgress.value);
  }
  if (doneAt) {
    return t('components.simpleMode.steps.capture.summary', { targets, time: doneAt }, targets);
  }
  return t('components.simpleMode.steps.capture.summaryDone', { targets }, targets);
}

function guiderStateKey(state) {
  return ['Guiding', 'Calibrating', 'Looping', 'LostLock', 'Paused', 'Reacquiring'].includes(state)
    ? state
    : 'Idle';
}

// --- Actions ---------------------------------------------------------------------------
// One busy flag per step, so a slow backend cannot be triggered twice by an impatient tap.
const busy = reactive({
  cool: false,
  mount: false,
  focus: false,
  guide: false,
  plan: false,
  capture: false,
});
const showEndNight = ref(false);
const statusBarStore = useStatusBarStore();

function shutDown() {
  showEndNight.value = false;
  statusBarStore.openPowerDialog('shutdown');
}

async function withBusy(key, action) {
  if (busy[key]) return;
  busy[key] = true;
  try {
    await action();
  } catch (error) {
    console.error(`[Simple mode] ${key} failed`, error);
  } finally {
    busy[key] = false;
  }
}

// How fast the camera may cool is asked once per profile (see utils/coolingPresets.js). It
// counts as chosen once picked or kept here, or when the profile holds one of the presets.
const coolingSetupMissing = computed(() => {
  const profile = store.profileInfo;
  if (!profile?.Id || !profile.CameraSettings) return false;
  if (settingsStore.simpleMode?.coolSetupProfiles?.includes(profile.Id)) return false;
  return matchCoolingPreset(profile.CameraSettings) === CUSTOM_COOLING_ID;
});

function startCooling() {
  return withBusy('cool', async () => {
    // The profile's ramp, like the auto-cool on connect and the camera page.
    const response = await cameraStore.startCooling(
      coolTemp.value,
      store.profileInfo?.CameraSettings?.CoolingDuration
    );
    if (isBackendRefusal(response)) {
      toastBackendError(response, 'components.simpleMode.steps.cool.failed');
    }
  });
}

const UNPARK_TIMEOUT_MS = 60000;
// Two device polls plus slack.
const TRACKING_TIMEOUT_MS = 8000;

function makeMountReady() {
  return withBusy('mount', async () => {
    if (store.mountInfo.AtPark) {
      const response = await apiService.mountAction('unpark');
      if (reportBackendRefusal(response, 'components.backendErrors.mountUnpark')) return;
      // Unpark runs in the background; a tracking command sent meanwhile is lost (seen with
      // the Alpaca simulator, which ends the unpark with tracking stopped).
      if (!(await waitForState(() => !store.mountInfo.AtPark, UNPARK_TIMEOUT_MS))) return;
    }
    if (!store.mountInfo.TrackingEnabled) {
      // 0 = sidereal tracking
      const response = await apiService.setTrackingMode(0);
      // ninaAPI answers "Tracking mode changed" with Success: false although tracking starts
      // (every time with the Alpaca simulator), so the flag alone would report a failure next
      // to a step that turns "Done". The mount's own state decides; the answer only supplies
      // the reason when tracking really stays off.
      if (await waitForState(() => store.mountInfo.TrackingEnabled, TRACKING_TIMEOUT_MS)) return;
      toastBackendError(
        isBackendRefusal(response) ? response : null,
        'components.simpleMode.steps.mount.trackingFailed'
      );
    }
  });
}

// --- Test pictures on the stage ---------------------------------------------------------------
// Focusing by hand: pictures in a loop on the stage while the knob is turned.
function startLiveFocus() {
  stage.value?.takeTestPicture({ loop: true });
}

// Test pictures share the camera with polar alignment, autofocus and the plan: they end first.
async function endTestPictures() {
  if (manualFocus.active) return manualFocus.finish();
  if (!cameraStore.isLooping && !cameraStore.loading) return true;
  // Cleared first, so no further picture starts while the abort is on its way
  cameraStore.isLooping = false;
  return cameraStore.abortExposure(apiService);
}

async function openPolarAlignment() {
  if (!(await endTestPictures())) return;
  store.mount.currentTab = 'showTppa';
  router.push('/mount');
}

function openAtlas() {
  store.showSkyAtlas = true;
}

async function openAfSetup() {
  if (!(await endTestPictures())) return;
  showAfSetup.value = true;
}

function startAutofocus() {
  return withBusy('focus', async () => {
    if (!(await endTestPictures())) return;
    const response = await apiService.focuserAfAction('start');
    const refusal = autofocusStartRefusal(response);
    if (refusal !== null) {
      toastBackendError({ Error: refusal }, 'components.backendErrors.autofocusStart');
      return;
    }
    store.afTimestampLastStart = Date.now();
    store.afCurveData = [];
    store.afCancelled = false;
  });
}

const AF_CANCEL_TIMEOUT_MS = 15000;

// Only for a run started by the app: the plan's own autofocus ignores this request (NINA holds
// another cancellation token for it), and the cockpit stands here while the plan runs.
function cancelAutofocus() {
  return withBusy('focus', async () => {
    const response = await apiService.focuserAfAction('stopp');
    const refusal = autofocusStopRefusal(response);
    if (refusal !== null) {
      toastBackendError({ Error: refusal }, 'components.backendErrors.autofocusStop');
      return;
    }
    store.afCancelled = true;
    // The focuser drives back to where it started; a new run must not begin meanwhile.
    await waitForState(
      () => !store.focuserAfInfo?.autofocus_running && !store.focuserInfo.IsMoving,
      AF_CANCEL_TIMEOUT_MS
    );
  });
}

// Writes the device into the profile and lets NINA re-read its device list. "Connect
// everything" connects without ?to=, i.e. with the device NINA's chooser holds; without the
// rescan the chooser keeps the previous pick (seen: OfflineDevice instead of the built-in
// guider, and the old "No camera" written back over the new guide camera).
async function selectProfileDevice(apiAction, deviceId) {
  await setProfileDevice(apiAction, deviceId);
  await apiService[apiAction]('rescan');
  equipmentStore.triggerReload();
}

async function switchToNativeGuider() {
  return withBusy('guide', async () => {
    // The profile must not change under a connected guider.
    if (store.guiderInfo.Connected) await apiService.guiderAction('disconnect');
    await selectProfileDevice('guiderAction', NATIVE_GUIDER_ID);
  });
}

// One-time calibration the calibration assistant's way: slew to the best spot on the mount's
// current side (celestial equator, 5° from the meridian; no flip), calibrate there, then stop
// guiding again - guiding is the plan's job, at the target. PINS keeps the calibration and
// adapts it to every later pointing.
let calibrationRun = null;
function calibrateGuider() {
  return withBusy('guide', async () => {
    const confirmed = await toastStore.showConfirmation(
      t('components.simpleMode.steps.guide.confirmCalibrateTitle'),
      t('components.simpleMode.steps.guide.confirmCalibrateMessage'),
      t('components.simpleMode.steps.guide.calibrate'),
      t('common.cancel')
    );
    if (!confirmed) return;
    const started = await nativeGuiderStore.runAction(
      'start-guiding',
      { calibrate: true, slew: 'stay' },
      { title: t('components.backendErrors.guidingStart') }
    );
    if (started) calibrationRun = { sawCalibrating: false };
  });
}
watch(
  () => [guiderState.value, nativeGuiderStore.isCalibrated, calibrating.value],
  ([state, calibrated, busyCalibrating]) => {
    if (!calibrationRun) return;
    if (state === 'Calibrating') calibrationRun.sawCalibrating = true;
    if (!calibrationRun.sawCalibrating) {
      if (state === 'Failed') calibrationRun = null;
      return;
    }
    if (calibrated && ['Guiding', 'Settling'].includes(state)) {
      calibrationRun = null;
      nativeGuiderStore.runAction('stop');
    } else if (!busyCalibrating && ['Stopped', 'Failed'].includes(state)) {
      // Stopped or failed on the way: nothing left to stop
      calibrationRun = null;
    }
  }
);

// Older plans, or a step switched off: the plan gets the simple mode's steps for every target.
function fixMissingSteps() {
  return withBusy('plan', async () => {
    const result = await applyToTargets(missingSteps.value);
    if (result.locked) {
      toastStore.showToast({
        type: 'error',
        title: t('components.sequence.editFailed'),
        message: seqT('controlsLockedMessage'),
        autoClose: true,
      });
    }
  });
}

function fixFlipTrigger() {
  return withBusy('plan', async () => {
    await addFlipTrigger();
  });
}

function fixEndSteps() {
  return withBusy('plan', async () => {
    await addEndSteps();
  });
}

// The last sentence of the start confirmation: what happens once the last picture is taken.
function endOfPlanSentence() {
  const { park, warm } = endOfPlan(sequenceV2Store.data);
  const key = park && warm ? 'both' : park ? 'park' : warm ? 'warm' : 'none';
  return t(`components.simpleMode.steps.capture.confirmStartEnd.${key}`);
}

function refocusSentence() {
  if (!refocus.value.active || refocus.value.minutes === null) return '';
  const { unit, count } = refocusInterval(refocus.value.minutes);
  const interval = t(`components.sequence.simple.refocus.every.${unit}`, { count }, count);
  return t('components.simpleMode.steps.capture.confirmStartRefocus', { interval });
}

// Started before dusk the plan first stands still; unannounced that looks like a failed start.
function waitSentence() {
  const { notBeforeMs } = planTimes.value;
  if (!notBeforeMs) return '';
  return t('components.simpleMode.steps.capture.confirmStartWait', {
    time: formatClock(notBeforeMs),
  });
}

// What the plan does, from its steps and not from what the simple mode would set up: every one of
// them can be switched off in the plan.
function startMessage() {
  const S = 'components.simpleMode.steps.capture';
  const { targets, approach, guiding, focus } = planStartSteps(planSummary.value);
  return [
    t(`${S}.confirmStartPlan`, { targets, remaining: plan.value.remaining }, targets),
    t(`${S}.confirmStartApproach.${approach}`, targets),
    t(`${S}.confirmStartGuiding.${guiding}`),
    focus && t(`${S}.confirmStartFocus`),
    refocusSentence(),
    waitSentence(),
    endOfPlanSentence(),
    // The start no longer stands below this warning, so nobody has to scroll past it
    plan.value.remainingSeconds > 0 && flipTriggerMissing.value && t(`${S}.flipMissing`),
  ]
    .filter(Boolean)
    .join(' ');
}

function startCapture() {
  return withBusy('capture', async () => {
    const confirmed = await toastStore.showConfirmation(
      t('components.simpleMode.steps.capture.confirmStartTitle'),
      startMessage(),
      t('components.simpleMode.steps.capture.start'),
      t('common.cancel')
    );
    if (!confirmed) return;
    // The same rig check as on the plan page (unsafe, parked, warm, disk full, ...)
    if (!(await confirmPreflight(sequenceV2Store.data))) return;
    if (!(await endTestPictures())) return;
    if (!(await sequenceV2Store.rearmPlan())) {
      toastBackendError(null, 'components.backendErrors.sequenceStart');
      return;
    }
    sequenceStore.setSequenceRunning(true);
    const response = await apiService.sequenceAction('start');
    if (reportBackendRefusal(response, 'components.backendErrors.sequenceStart')) {
      sequenceStore.setSequenceRunning(false);
      return;
    }
    // Stopped before it ran, or nobody knows
    if (response?.Success === false) sequenceStore.setSequenceRunning(false);
    await sequenceStore.getSequenceInfo();
  });
}

// Takes the used-up plan's pictures once more: every target starts from zero.
function repeatPlan() {
  return withBusy('plan', async () => {
    const response = await apiService.sequenceAction('reset');
    if (response?.Success !== true) {
      toastBackendError(response, 'components.simpleMode.steps.capture.repeatFailed');
      return;
    }
    await sequenceV2Store.loadCurrent();
  });
}

function stopCapture() {
  return withBusy('capture', async () => {
    const confirmed = await toastStore.showConfirmation(
      t('components.simpleMode.steps.capture.confirmStopTitle'),
      t('components.simpleMode.steps.capture.confirmStopMessage'),
      t('components.simpleMode.steps.capture.stop'),
      t('common.cancel')
    );
    if (!confirmed) return;
    const response = await apiService.sequenceAction('stop');
    if (response?.Success) {
      await sequenceStore.getSequenceInfo();
      sequenceStore.setSequenceRunning(false);
    }
  });
}

// --- What each step lets the user do ---------------------------------------------------------
// One description per step (see SimpleActionButton.vue). The step that leads shows it at the
// bottom of the panel, where it never scrolls away; any other step at the end of its card.
const STEPS = 'components.simpleMode.steps';
const connectAction = useConnectAction();
// Set through functions: inside the v-for a plain template ref would be an array.
const coolingSetupEl = shallowRef(null);
const setCoolingSetupEl = (el) => (coolingSetupEl.value = el);
const flatsStepEl = shallowRef(null);
const setFlatsStepEl = (el) => (flatsStepEl.value = el);

const stepDone = (id) => steps.value.find((step) => step.id === id)?.status === 'done';

// A step whose device is not there (not in the profile, or it dropped out).
const changeDevices = (warningKey) => ({
  label: t('components.simpleMode.rig.changeDevices'),
  to: '/equipment',
  warning: t(warningKey),
});

// What has to be set up before polar alignment can work, see SimpleSetupChecks.vue.
const setupFix = computed(() => {
  const C = 'components.simpleMode.setupChecks';
  const fix = (key, tab) => ({
    label: t(`${C}.${key}`),
    to: { path: '/settings', query: { tab } },
    warning: t(`${C}.blockedPolar`),
  });
  if (locationMissing.value) return fix('locationAction', 'connection');
  if (databaseMissing.value) return fix('databaseAction', 'plateSolver');
  return null;
});

const coolAction = computed(() => {
  if (stepDone('cool') || !store.cameraInfo.Connected) return null;
  if (coolingSetupMissing.value) return coolingSetupEl.value?.action ?? null;
  return {
    label: t(`${STEPS}.cool.start`, { temp: coolTemp.value }),
    run: startCooling,
    busy: busy.cool,
    disabled: cameraStore.coolingState === 'cooling',
  };
});

const mountAction = computed(() => {
  if (!store.mountInfo.Connected) return changeDevices('components.simpleMode.needsMount');
  if (stepDone('mount')) return null;
  return {
    label: t(`${STEPS}.mount.action`),
    run: makeMountReady,
    busy: busy.mount,
    disabled: store.mountIsSlewing,
  };
});

const polarAction = computed(() => {
  const ready = store.mountInfo.Connected && store.cameraInfo.Connected;
  return {
    label: t(`${STEPS}.polar.action`),
    run: openPolarAlignment,
    disabled: !ready,
    warning: ready ? '' : t('components.simpleMode.needsCameraAndMount'),
  };
});

const autofocusAction = computed(() => ({
  label: t(`${STEPS}.focus.autofocus`),
  run: startAutofocus,
  busy: busy.focus,
  disabled: !store.cameraInfo.Connected || manualFocus.moving || manualFocus.ending,
  warning: store.cameraInfo.Connected ? '' : t('components.simpleMode.needsCamera'),
}));

// By hand the pictures run and the knob is turned - what is left is to say when it is sharp.
// Stopping them stands at the top of the panel, with the test picture.
const focusingByHand = computed(
  () => !store.focuserInfo.Connected && store.cameraInfo.Connected && cameraStore.isLooping
);
const focusAction = computed(() => {
  if (store.focuserAfInfo?.autofocus_running) {
    return {
      label: t('components.focuser.cancel_autofocus'),
      run: cancelAutofocus,
      busy: busy.focus,
      danger: true,
    };
  }
  if (store.focuserInfo.Connected) {
    return afSetupNeeded.value
      ? {
          label: t(`${STEPS}.focus.setup`),
          run: openAfSetup,
          disabled: manualFocus.moving || manualFocus.ending,
        }
      : autofocusAction.value;
  }
  if (!store.cameraInfo.Connected) return changeDevices('components.simpleMode.needsCamera');
  if (!focusingByHand.value) return { label: t(`${STEPS}.focus.live`), run: startLiveFocus };
  // Outside the lead the card has its own button to mark the step
  return isMain('focus')
    ? { label: t('components.simpleMode.markDone'), run: () => setMark('focus', 'done') }
    : null;
});
const markIsMain = (stepId) => stepId === 'focus' && isMain('focus') && focusingByHand.value;

const guideAction = computed(() => {
  if (!profileReady.value) return null;
  if (!usesNativeGuider.value) {
    if (nativeGuiderOffered.value) {
      return { label: t(`${STEPS}.guide.useNative`), run: switchToNativeGuider, busy: busy.guide };
    }
    return nativeGuiderOffered.value === false
      ? { label: t(`${STEPS}.guide.openUpdates`), to: '/pins' }
      : null;
  }
  if (!guideCameraChosen.value) return null;
  if (!store.guiderInfo.Connected) {
    return isMain('guide') && missingDevices.value > 0 ? connectAction.value : null;
  }
  if (calibrating.value) {
    return { label: t(`${STEPS}.guide.details`), to: '/guider', secondary: true };
  }
  if (nativeGuiderStore.isCalibrated) return null;
  return {
    label: t(`${STEPS}.guide.calibrate`),
    run: calibrateGuider,
    busy: busy.guide,
    disabled: Boolean(calibrationBlocker.value),
    warning: calibrationBlocker.value
      ? t(calibrationBlocker.value, { step: t(`${STEPS}.mount.title`) })
      : '',
  };
});
const chooseCameraIsMain = computed(
  () => isMain('guide') && usesNativeGuider.value && !guideCameraChosen.value
);

const targetAction = computed(() => ({
  label: t(`${STEPS}.target.${stepDone('target') ? 'another' : 'action'}`),
  run: openAtlas,
}));

// What the plan would not do by itself, each with the button that adds it.
const planWarnings = computed(() => {
  if (sequenceStore.sequenceRunning) return [];
  const C = `${STEPS}.capture`;
  const list = [];
  // Without NINA's flip trigger the plan tracks on into the tripod
  if (plan.value.remainingSeconds > 0 && flipTriggerMissing.value) {
    list.push({
      key: 'flip',
      text: t(`${C}.flipMissing`),
      fixLabel: t(`${C}.addFlip`),
      fix: fixFlipTrigger,
    });
  }
  // A plan left alone overnight has to park and warm up by itself
  if (plan.value.remainingSeconds > 0 && endStepsMissing.value.length) {
    list.push({
      key: 'end',
      text: t(`${C}.endMissing.${endStepsMissingKey.value}`),
      fixLabel: t(`${C}.addEnd.${endStepsMissingKey.value}`),
      fix: fixEndSteps,
    });
  }
  // A plan from before the simple mode, or a step switched off in the plan
  const count = missingSteps.value.length;
  if (count) {
    list.push({
      key: 'steps',
      text: t(`${C}.missingSteps`, { count, steps: wantedStepNames.value }, count),
      fixLabel: t(`${C}.fixSteps`),
      fix: fixMissingSteps,
    });
  }
  return list;
});

const captureAction = computed(() => {
  if (sequenceStore.sequenceRunning) {
    return {
      label: t(`${STEPS}.capture.stop`),
      run: stopCapture,
      disabled: busy.capture,
      danger: true,
    };
  }
  if (plan.value.targets === 0 || plan.value.totalSeconds === 0) {
    const key = plan.value.targets === 0 ? 'createPlan' : 'editPlan';
    return { label: t(`${STEPS}.capture.${key}`), to: '/sequence' };
  }
  let warning = '';
  if (sequenceStore.sequenceControlsLocked) warning = seqT('controlsLockedMessage');
  else if (planWarnings.value.length) warning = t(`${STEPS}.capture.checkNotes`);
  return {
    label: t(`${STEPS}.capture.start`),
    run: startCapture,
    busy: busy.capture,
    disabled:
      plan.value.remainingSeconds === 0 ||
      planTargets.value.length === 0 ||
      sequenceStore.sequenceControlsLocked,
    warning,
  };
});

const endAction = computed(() => ({
  label: t(`${STEPS}.end.action`),
  run: () => (showEndNight.value = true),
  // Once the plan is through it is what comes next, before that it cuts the night short
  danger: phase.value === 'prepare',
  disabled: flatsRun.value.running,
  warning: flatsRun.value.running ? t(`${STEPS}.flats.endBlocked`) : '',
}));

// Pulling the plug on a running box can damage its SD card, so this is where the night really
// ends. The dialog asks once more and warns when the rig is not secured.
const shutdownAction = computed(() => {
  const secured = !cameraWarming.value && (!store.mountInfo.Connected || store.mountIsParked);
  return {
    label: t('components.simpleMode.summary.ended.shutdown'),
    run: shutDown,
    danger: true,
    disabled: flatsRun.value.running,
    note: secured ? '' : t('components.simpleMode.summary.ended.shutdownWait'),
  };
});

// No entry for the flats: SimpleFlatsStep shows its own button unless it leads.
const stepActions = computed(() => ({
  connect: connectAction.value,
  cool: coolAction.value,
  mount: mountAction.value,
  focus: focusAction.value,
  polar: polarAction.value,
  guide: guideAction.value,
  target: targetAction.value,
  capture: captureAction.value,
  end: endAction.value,
}));

const mainStepId = computed(() => {
  if (phase.value === 'prepare') return leadId.value;
  if (phase.value === 'finished') return showFlatsCard.value ? 'flats' : 'end';
  return null;
});
const isMain = (stepId) => mainStepId.value === stepId;

const mainAction = computed(() => {
  if (manualFocus.active) return focusAction.value;
  if (phase.value === 'ended') return shutdownAction.value;
  if (mainStepId.value === 'flats') {
    // The camera dropped out after the plan: no flats without it
    const cameraMissing = !store.cameraInfo.Connected && !flatsRun.value.running;
    if (cameraMissing && missingDevices.value > 0) return connectAction.value;
    return flatsStepEl.value?.action ?? null;
  }
  if (mainStepId.value === 'polar' && setupFix.value) return setupFix.value;
  return stepActions.value[mainStepId.value] ?? null;
});

function switchMode(on) {
  settingsStore.setSimpleModeEnabled(on);
  if (!on) router.push('/equipment');
}

const moreLinks = [
  { to: '/overview?tab=images', labelKey: 'components.simpleMode.more.pictures' },
  { to: '/equipment', labelKey: 'components.simpleMode.more.equipment' },
  { to: '/mount', labelKey: 'components.simpleMode.more.mount' },
  { to: '/autofocus', labelKey: 'components.simpleMode.more.focus' },
  { to: '/guider', labelKey: 'components.simpleMode.more.guider' },
  { to: '/pins', labelKey: 'components.simpleMode.more.system' },
  { to: '/settings', labelKey: 'components.simpleMode.more.settings' },
];

// --- Lifecycle -------------------------------------------------------------------------
// Same ownership as the sequence editor: this page polls the tree while it is open and
// restarts the poller when the backend comes back (a connection loss stops it).
watch(
  () => store.isBackendReachable,
  (reachable) => {
    if (reachable && !sequenceV2Store.isFetching()) sequenceV2Store.startPolling();
  }
);

onMounted(() => {
  sequenceV2Store.startPolling();
  refreshGuiderOptions();
  refreshLastAutofocus();
});

onUnmounted(() => sequenceV2Store.stopPolling());
</script>

<style scoped>
/* The same compact height as in NINA's autofocus dialog */
.simple-af-graph :deep(.h-72) {
  height: 12rem !important;
}
</style>
