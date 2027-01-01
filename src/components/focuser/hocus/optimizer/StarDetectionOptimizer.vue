<template>
  <Modal :show="show" maxWidth="max-w-3xl" :closeOnBackdropClick="false" @close="onDismiss">
    <template #header>
      <h2 class="text-xl font-bold text-content">{{ L('title') }}</h2>
    </template>
    <template #body>
      <div class="flex w-full flex-col gap-4">
        <!-- Request errors, the wizard's own validation message, and command failures -->
        <p
          v-if="errorText"
          class="rounded-control border border-status-danger/30 bg-status-danger/10 p-3 text-sm text-status-danger"
        >
          {{ errorText }}
        </p>

        <p
          v-if="notice"
          class="rounded-control border border-status-warn/40 bg-status-warn/10 p-3 text-sm text-status-warn"
        >
          {{ notice }}
        </p>

        <p v-if="!state" class="py-6 text-center text-content-muted">{{ L('starting') }}</p>

        <template v-else-if="state.Active">
          <fieldset v-if="step === 'SelectSource'" class="min-w-0" :disabled="locked || busy">
            <!-- Restore native selects to the last confirmed values after a refused edit. -->
            <OptimizerSourceStep
              :key="editReset"
              :state="state"
              :saved-runs="savedRuns"
              :loading-runs="loadingRuns"
              :run-list-failed="runListFailed"
              @retry="loadSavedRuns"
              @set="setProperty"
              @source="setSource"
            />
          </fieldset>
          <OptimizerProgressStep
            v-else-if="step === 'Acquire' || step === 'Optimize'"
            :state="state"
          />
          <fieldset v-else-if="step === 'Summary'" class="min-w-0" :disabled="locked || busy">
            <OptimizerSummaryStep
              :key="editReset"
              :state="state"
              @set="setProperty"
              @command="runCommand"
            />
          </fieldset>
          <p v-else class="text-sm text-content-muted">{{ L('reviewDesktopOnly') }}</p>

          <!-- Actions for the current step -->
          <div
            class="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-line bg-surface-1 pt-3"
          >
            <template v-if="step === 'SelectSource'">
              <button
                class="tns-btn-secondary w-auto px-4"
                :disabled="locked || busy"
                @click="endSession"
              >
                {{ L('close') }}
              </button>
              <button
                class="tns-btn-primary w-auto px-4"
                :disabled="!canStart"
                @click="runCommand('StartCommand')"
              >
                {{ L('start') }}
              </button>
            </template>
            <template v-else-if="step === 'Acquire' || step === 'Optimize'">
              <button class="tns-btn-secondary w-auto px-4" @click="emit('close')">
                {{ L('hide') }}
              </button>
              <button
                class="tns-btn-danger w-auto px-4"
                :disabled="!canRun('CancelCommand')"
                @click="runCommand('CancelCommand')"
              >
                {{ L('cancel') }}
              </button>
            </template>
            <template v-else-if="step === 'Summary'">
              <button
                class="tns-btn-secondary w-auto px-4"
                :disabled="!canRun('BackCommand')"
                @click="runCommand('BackCommand')"
              >
                {{ L('back') }}
              </button>
              <button
                v-if="state.Values?.CanContinueOptimization"
                class="tns-btn-secondary w-auto px-4"
                :disabled="!canRun('ContinueOptimizationCommand')"
                :title="H('continue')"
                @click="runCommand('ContinueOptimizationCommand')"
              >
                {{ L('continueOptimizing') }}
              </button>
              <button
                class="tns-btn-secondary w-auto px-4"
                :disabled="locked || busy"
                @click="runCommand('CloseCommand')"
              >
                {{ L('close') }}
              </button>
              <button
                class="tns-btn-primary w-auto px-4"
                :disabled="!canRun('AcceptCommand')"
                @click="runCommand('AcceptCommand')"
              >
                {{ L('accept') }}
              </button>
            </template>
            <button
              v-else
              class="tns-btn-secondary w-auto px-4"
              :disabled="locked || busy"
              @click="endSession"
            >
              {{ L('close') }}
            </button>
          </div>
        </template>
      </div>
    </template>
  </Modal>

  <!-- One of the wizard's confirmations, relayed from the backend; it waits there until answered -->
  <Modal
    :show="show && !!pending"
    maxWidth="max-w-md"
    zIndex="z-modal-raised"
    :disableClose="true"
    :closeOnBackdropClick="false"
  >
    <template #header>
      <h2 class="text-xl font-bold text-content">{{ pending?.Title }}</h2>
    </template>
    <template #body>
      <div class="flex w-full flex-col gap-6">
        <p class="whitespace-pre-line text-sm text-content">{{ pending?.Message }}</p>
        <div class="flex justify-end gap-3">
          <button class="tns-btn-secondary w-auto px-4" :disabled="locked" @click="answer(false)">
            {{ L('no') }}
          </button>
          <button class="tns-btn-primary w-auto px-4" :disabled="locked" @click="answer(true)">
            {{ L('yes') }}
          </button>
        </div>
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import apiService from '@/services/apiService';
import Modal from '@/components/helpers/Modal.vue';
import OptimizerSourceStep from './OptimizerSourceStep.vue';
import OptimizerProgressStep from './OptimizerProgressStep.vue';
import OptimizerSummaryStep from './OptimizerSummaryStep.vue';
import { useOptimizerSession } from './useOptimizerSession';

const props = defineProps({
  show: { type: Boolean, default: false },
});

const emit = defineEmits(['close', 'accepted']);

const { t } = useI18n();
const L = (key) => t(`components.focuser.hocus.optimizer.${key}`);
const H = (key) => t(`components.focuser.hocus.optimizer.help.${key}`);
const {
  state,
  step,
  busy,
  pending,
  locked,
  editReset,
  savedRuns,
  loadingRuns,
  runListFailed,
  loadSavedRuns,
  canStart,
  canRun,
  notice,
  errorText,
  setProperty,
  setSource,
  runCommand,
  endSession,
  answer,
  onDismiss,
} = useOptimizerSession(toRef(props, 'show'), apiService.hocusfocus, emit, L);
</script>
