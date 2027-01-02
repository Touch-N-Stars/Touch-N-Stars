import { createRouter, createWebHistory } from 'vue-router';
import { useSettingsStore } from '@/store/settingsStore';

const EquipmentPage = () => import('@/views/EquipmentPage.vue');
const CameraPage = () => import('@/views/CameraPage.vue');
const MountPage = () => import('@/views/MountPage.vue');
const GuidingPage = () => import('@/views/GuidingPage.vue');
const DomePage = () => import('@/views/DomePage.vue');
const SettingsPage = () => import('@/views/SettingsPage.vue');
const FlatdevicePage = () => import('@/views/FlatdevicePage.vue');
const SwitchPage = () => import('@/views/SwitchPage.vue');
const FilterwheelPage = () => import('@/views/FilterwheelPage.vue');
const FilterOffsetsPage = () => import('@/views/FilterOffsetsPage.vue');
const RotatorPage = () => import('@/views/RotatorPage.vue');
const Flatassistant = () => import('@/views/FlatassistantPage.vue');
const FocusPage = () => import('@/views/FocusPage.vue');
const SequencePage = () => import('@/views/SequencePage.vue');
const OverviewPage = () => import('@/views/OverviewPage.vue');
const PolarAlignmentPage = () => import('@/views/PolarAlignmentPage.vue');
const RigPage = () => import('@/views/RigPage.vue');
const SimpleHomePage = () => import('@/views/SimpleHomePage.vue');

const routes = [
  // The guard below sends it on to the start page the user picked
  { path: '/', component: EquipmentPage },
  { path: '/overview', component: OverviewPage },
  { path: '/rig', component: RigPage },
  {
    path: '/equipment',
    component: EquipmentPage,
    props: ({ query }) => ({ device: query.device }),
  },
  { path: '/camera', component: CameraPage },
  { path: '/mount', component: MountPage },
  { path: '/polar-alignment', component: PolarAlignmentPage },
  { path: '/autofocus', component: FocusPage },
  { path: '/guider', component: GuidingPage },
  { path: '/dome', component: DomePage },
  { path: '/settings', component: SettingsPage, props: ({ query }) => ({ tab: query.tab }) },
  { path: '/flat', component: FlatdevicePage },
  // The former monitor page is part of the overview
  {
    path: '/seq-mon',
    redirect: ({ query }) => ({ path: '/overview', query: { tab: query.tab ?? 'history' } }),
  },
  { path: '/switch', component: SwitchPage },
  { path: '/filterwheel', component: FilterwheelPage },
  { path: '/filterwheel/offsets', component: FilterOffsetsPage },
  { path: '/rotator', component: RotatorPage },
  { path: '/flats', component: Flatassistant },
  { path: '/sequence', component: SequencePage },
  // The former framing assistant; targets are framed in the SkyAtlas
  { path: '/framing', redirect: '/' },
  // The settings, at the block of the PINS device
  {
    path: '/pins',
    component: SettingsPage,
    props: ({ query }) => ({ block: 'pins', tab: query.tab }),
  },
  // Home page of the PINS simple mode. Reachable directly as well; it explains itself when
  // the mode is off or the backend is not PINS.
  { path: '/start', component: SimpleHomePage },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  // Without this, Vue Router leaves scroll position exactly where it was on every navigation --
  // switching pages/plugins on a long, scrolled-down page landed the next page scrolled down too,
  // not at its own top.
  scrollBehavior() {
    return { top: 0 };
  },
});

const NAV_ITEM_ROUTES = {
  overview: '/overview',
  equipment: '/equipment',
  camera: '/camera',
  autofocus: '/autofocus',
  mount: '/mount',
  polar: '/polar-alignment',
  dome: '/dome',
  flat: '/flat',
  switch: '/switch',
  filter: '/filterwheel',
  rotator: '/rotator',
  guider: '/guider',
  sequence: '/sequence',
  flats: '/flats',
  settings: '/settings',
};

function getFirstVisibleRoute(settingsStore, hidden) {
  const order = settingsStore.navbar?.itemOrder ?? Object.keys(NAV_ITEM_ROUTES);
  for (const id of order) {
    if (!hidden.includes(id) && NAV_ITEM_ROUTES[id]) {
      return NAV_ITEM_ROUTES[id];
    }
  }
  return '/settings';
}

// First-run setup no longer gates routing: the setup wizard is a cancellable
// overlay owned by App.vue, so every route stays reachable even before an
// instance is configured (the connection splash takes over in that case).
router.beforeEach((to, from, next) => {
  const settingsStore = useSettingsStore();

  // Hidden entries belong to the classic navigation; the four areas show all of theirs. Hiding
  // only decides where the app starts: a link to a hidden page still has to lead there.
  const hidden = settingsStore.areaNavigation ? [] : (settingsStore.navbar?.hiddenItems ?? []);

  if (to.path === '/' && from.matched.length > 0) {
    // Within the app only the SkyAtlas entry links here. The atlas opens over the current page;
    // going on to the start page would close it again.
    next(false);
  } else if (to.path === '/') {
    const start = settingsStore.startPage === 'equipment' ? 'equipment' : 'overview';
    next(
      hidden.includes(start) ? getFirstVisibleRoute(settingsStore, hidden) : NAV_ITEM_ROUTES[start]
    );
  } else {
    next();
  }
});

export default router;
