<template>
  <!-- One page for the night: how it stands now, how it went, and its pictures. The tab is part of
       the address (?tab=), so links and the back button lead to the right one. -->
  <div>
    <SubNav
      :items="[
        { name: $t('components.overview.tabs.now'), value: 'now' },
        { name: $t('components.overview.tabs.history'), value: 'history' },
        { name: $t('components.overview.tabs.images'), value: 'images' },
      ]"
      v-model:activeItem="tab"
    />
    <OverviewHistory v-if="tab === 'history'" />
    <OverviewImages v-else-if="tab === 'images'" />
    <OverviewNow v-else />
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import SubNav from '@/components/SubNav.vue';
import OverviewNow from '@/components/overview/OverviewNow.vue';

// The charts and the picture grid only load when they are opened: this is the start page
const OverviewHistory = defineAsyncComponent(
  () => import('@/components/overview/OverviewHistory.vue')
);
const OverviewImages = defineAsyncComponent(
  () => import('@/components/overview/OverviewImages.vue')
);

const route = useRoute();
const router = useRouter();
const tab = computed({
  get: () => (['history', 'images'].includes(route.query.tab) ? route.query.tab : 'now'),
  set: (value) =>
    router.replace({ path: '/overview', query: value === 'now' ? {} : { tab: value } }),
});
</script>
