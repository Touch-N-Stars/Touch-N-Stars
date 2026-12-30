<template>
  <!-- "Then comes": a short piece of the flow line with an arrowhead, between two entries of a
       sequential block (and between the areas). Sits on the line the step dots use (x = 14px),
       so the steps read as one path from top to bottom. -->
  <div class="relative h-4 shrink-0" aria-hidden="true">
    <span class="absolute left-[13px] top-0 bottom-1 w-0.5 bg-line-strong" />
    <ChevronDownIcon
      class="absolute left-[6px] -bottom-0.5 w-4 h-4 stroke-[3] text-content-faint"
    />
  </div>
</template>

<script setup>
import { ChevronDownIcon } from '@heroicons/vue/24/outline';
</script>
