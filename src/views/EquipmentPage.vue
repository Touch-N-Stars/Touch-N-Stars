<template>
  <div class="flex flex-col items-center w-full px-4">
    <div class="flex flex-col w-full max-w-lg landscape:max-w-3xl items-center justify-center">
      <h5 class="text-xl font-bold text-content mb-4">{{ $t('pages.equipment.title') }}</h5>
      <div class="flex flex-col w-full items-center justify-center">
        <div class="tns-card flex items-center justify-center mb-4 w-full">
          <profilSelect />
        </div>
        <!-- INDI drivers are set up from each device's own dropdown (PINS) -->
        <div class="tns-card mb-24 w-full">
          <connectEquipment />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import profilSelect from '@/components/profil/profilSelect.vue';
import connectEquipment from '@/components/equipment/connectEquipment.vue';
</script>

<style scoped></style>
