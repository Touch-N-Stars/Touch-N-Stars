<template>
  <!-- Above the navigation, but below the backend dialogs: those cannot wait for a tour -->
  <Modal show zIndex="z-overlay" maxWidth="max-w-lg" @close="emit('close')">
    <template #header>
      <div class="flex items-center gap-3 min-w-0">
        <span class="shrink-0 text-accent">
          <Squares2X2Icon v-if="step.icon === 'more'" class="w-7 h-7" />
          <NavIcon v-else-if="step.icon" :id="step.icon" />
          <SignalIcon v-else class="w-7 h-7" />
        </span>
        <h2 class="text-xl font-bold min-w-0">{{ $t(step.titleKey) }}</h2>
      </div>
    </template>
    <template #body>
      <div class="w-full flex flex-col gap-5" data-testid="tutorial">
        <!-- All texts share one cell, so the buttons stay under the finger from step to step -->
        <div class="grid">
          <p
            v-for="(entry, position) in steps"
            :key="entry.id"
            class="col-start-1 row-start-1 text-content leading-relaxed"
            :class="{ invisible: position !== index }"
            :aria-hidden="position !== index"
          >
            {{ $t(entry.textKey) }}
          </p>
        </div>

        <div
          class="flex justify-center gap-2"
          role="progressbar"
          aria-valuemin="1"
          :aria-valuemax="steps.length"
          :aria-valuenow="index + 1"
          :aria-label="$t('components.settings.showTutorial')"
        >
          <span
            v-for="(entry, position) in steps"
            :key="entry.id"
            class="h-2 rounded-full transition-all"
            :class="position === index ? 'w-6 bg-accent' : 'w-2 bg-content-faint'"
          ></span>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <button v-if="index === 0" type="button" class="tns-btn-secondary" @click="emit('close')">
            {{ $t('components.tutorial.skip') }}
          </button>
          <button v-else type="button" class="tns-btn-secondary" @click="index--">
            {{ $t('components.tutorial.previous') }}
          </button>
          <button type="button" class="tns-btn-primary" @click="next">
            {{ $t(isLast ? 'components.tutorial.done' : 'components.tutorial.next') }}
          </button>
        </div>
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { computed, ref } from 'vue';
import { SignalIcon, Squares2X2Icon } from '@heroicons/vue/24/outline';
import Modal from '@/components/helpers/Modal.vue';
import NavIcon from '@/components/navigation/NavIcon.vue';
import { useAreaNavigation } from '@/composables/useAreaNavigation';
import { useSimpleMode } from '@/composables/useSimpleMode';
import { tutorialSteps } from '@/utils/tutorialSteps';

const emit = defineEmits(['close']);

const { active: simpleMode } = useSimpleMode();
const { active: areaNavigation } = useAreaNavigation();

// Fixed when it opens: the mode can flip while the backend reconnects, and the tour would jump
const steps = tutorialSteps({
  simpleMode: simpleMode.value,
  areaNavigation: areaNavigation.value,
});
const index = ref(0);
const step = computed(() => steps[index.value]);
const isLast = computed(() => index.value === steps.length - 1);

function next() {
  if (isLast.value) emit('close');
  else index.value++;
}
</script>
