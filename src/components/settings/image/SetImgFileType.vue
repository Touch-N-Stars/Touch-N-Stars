<template>
  <div class="flex items-center justify-between gap-3">
    <label class="text-xs text-content md:text-sm">{{
      $t('components.settings.image.fileType')
    }}</label>
    <select
      v-model="fileType"
      @change="updateSetting"
      :class="[statusClass]"
      class="tns-select w-36! shrink-0 md:w-40!"
    >
      <option v-for="type in fileTypes" :key="type" :value="type">{{ type }}</option>
    </select>
  </div>
</template>

<script setup>
import { useProfileSetting } from '@/composables/useProfileSetting';

const fileTypes = ['TIFF', 'FITS', 'XISF'];

const {
  value: fileType,
  save: updateSetting,
  glowClass: statusClass,
} = useProfileSetting('ImageFileSettings-FileType');
</script>
