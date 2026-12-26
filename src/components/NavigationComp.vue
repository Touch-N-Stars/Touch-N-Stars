<template>
  <div
    ref="navContainerRef"
    class="navigation-container overflow-hidden"
    :class="[activeInstanceColor, orientationClasses]"
  >
    <!-- Scroll Fade Indicators -->
    <div
      v-if="canScrollStart"
      class="scroll-fade scroll-fade-start"
      :class="isLandscape ? 'scroll-fade-top' : 'scroll-fade-left'"
    >
      <div class="scroll-arrow" :class="isLandscape ? 'arrow-up' : 'arrow-left'">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path
            :d="isLandscape ? 'M18 15l-6-6-6 6' : 'M15 18l-6-6 6-6'"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </div>
    </div>
    <div
      v-if="canScrollEnd"
      class="scroll-fade scroll-fade-end"
      :class="isLandscape ? 'scroll-fade-bottom' : 'scroll-fade-right'"
    >
      <div class="scroll-arrow" :class="isLandscape ? 'arrow-down' : 'arrow-right'">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path
            :d="isLandscape ? 'M6 9l6 6 6-6' : 'M9 18l6-6-6-6'"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </div>
    </div>

    <div
      ref="navContentRef"
      class="nav-content items-center scrollbar-hide"
      :class="contentClasses"
      @scroll="updateScrollIndicators"
    >
      <div class="nav-items-wrapper" :class="wrapperClasses">
        <div v-for="item in barItems" :key="item.id" class="nav-item">
          <!-- Active by hand: the atlas lies over the page below and must not light both up -->
          <component
            :is="item.to ? RouterLink : 'button'"
            v-bind="
              item.to ? { to: item.to, activeClass: '', exactActiveClass: '' } : { type: 'button' }
            "
            class="nav-button"
            :class="{ 'active-nav-button': item.id === activeId }"
            :title="item.label"
            @click="selectItem(item)"
          >
            <NavIcon :id="item.id" :pluginIcon="item.icon" :disconnected="item.disconnected" />
            <span class="nav-label">{{ item.labelKey ? t(item.labelKey) : item.label }}</span>
          </component>
        </div>

        <div v-if="moreItems.length" class="nav-item">
          <button
            type="button"
            class="nav-button"
            :class="{
              'active-nav-button': showMore || moreItems.some(({ id }) => id === activeId),
            }"
            aria-haspopup="dialog"
            :aria-expanded="showMore"
            @click="showMore = true"
          >
            <span class="relative">
              <Squares2X2Icon class="w-6 h-6 lg:w-7 lg:h-7" />
              <span
                v-if="updatesInMore"
                role="img"
                :aria-label="t('updates.title')"
                class="tns-dot absolute -top-1 -right-1 bg-accent"
              ></span>
            </span>
            <span class="nav-label">{{ t('nav.more') }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>

  <exposureCountdown />
  <NavMoreMenu
    :show="showMore"
    :items="moreItems"
    :activeId="activeId"
    @close="showMore = false"
    @select="selectItem"
  />
  <!-- About modal -->
  <AboutModal v-if="showAboutModal" :version="appVersion" @close="showAboutModal = false" />
</template>

<script setup>
import { Squares2X2Icon } from '@heroicons/vue/24/outline';
import { watch, computed, ref, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  isNavigationFailure,
  NavigationFailureType,
  RouterLink,
  useRoute,
  useRouter,
} from 'vue-router';
import { apiStore } from '@/store/store';
import exposureCountdown from '@/components/helpers/ExposureCountdown.vue';
import AboutModal from './status/AboutModal.vue';
import version from '@/version';
import { useOrientation } from '@/composables/useOrientation';
import { useNavItems } from '@/composables/useNavItems';
import { areaOfPath } from '@/utils/navAreas';
import { isNavItemActive } from '@/utils/navItems';
import { availableUpdatePackages } from '@/components/pins/composables/usePinsUpdates';
import NavIcon from './navigation/NavIcon.vue';
import NavMoreMenu from './navigation/NavMoreMenu.vue';

const { t } = useI18n();
const store = apiStore();
const route = useRoute();
const router = useRouter();
const appVersion = ref(version);
const showAboutModal = ref(false);
const showMore = ref(false);

// Orientierung tracking
const { isLandscape } = useOrientation();

// The bar animates into its new layout (duration-300); measured earlier it seems to overflow.
const LAYOUT_SETTLE_MS = 350;

// Scroll indicator states
const navContainerRef = ref(null);
const navContentRef = ref(null);
const canScrollStart = ref(false);
const canScrollEnd = ref(false);

// The scroll fade gradients must match the actual nav background, which is an
// instance color class picked at runtime. Read the computed color off the
// container and expose it as a CSS variable the gradients build on — a
// hardcoded gradient color produced visible seams at the SubNav/StatusBar edges.
function updateNavFadeColor() {
  nextTick(() => {
    const el = navContainerRef.value;
    if (!el) return;
    const bg = getComputedStyle(el).backgroundColor;
    if (bg) {
      el.style.setProperty('--nav-fade-color', bg);
    }
  });
}

// Force icons visibility after mount
const iconsLoaded = ref(false);

// Fixed frame surface color, independent of the selected instance.
const activeInstanceColor = 'bg-surface-1/95';

// Orientierung-spezifische CSS-Klassen
const orientationClasses = computed(() => ({
  'nav-portrait': !isLandscape.value,
  'nav-landscape': isLandscape.value,
}));

const contentClasses = computed(() => ({
  'flex mx-auto justify-start overflow-x-auto overflow-y-hidden': !isLandscape.value,
  'flex flex-col mx-auto justify-start overflow-y-auto overflow-x-hidden': isLandscape.value,
}));

const wrapperClasses = computed(() => ({
  'flex px-2': !isLandscape.value,
  // The simple mode keeps its few entries together
  'space-x-2': !isLandscape.value && simpleModeActive.value,
  'nav-items-even': !simpleModeActive.value,
  'flex flex-col px-2': isLandscape.value,
}));

const { barItems, moreItems, simpleModeActive, areaNavigation } = useNavItems();

const updatesInMore = computed(
  () =>
    availableUpdatePackages.value.length > 0 && moreItems.value.some(({ id }) => id === 'settings')
);

const activeId = computed(() => {
  if (areaNavigation.value) return store.showSkyAtlas ? 'skyview' : areaOfPath(route.path);
  return (
    [...barItems.value, ...moreItems.value].find((item) =>
      isNavItemActive(item, route.path, store.showSkyAtlas)
    )?.id ?? null
  );
});

function selectItem(item) {
  showMore.value = false;
  if (item.id === 'about') showAboutModal.value = true;
  // The link itself opens the page; the atlas is an overlay on top of it.
  else store.showSkyAtlas = item.id === 'skyview';
}

// Android workaround: icons occasionally render invisible in the WebView.
// Kept together with the .force-visible / !important CSS hacks until this can be
// re-tested on a real Android device; removal is a separate change.
function forceIconVisibility() {
  nextTick(() => {
    const icons = document.querySelectorAll('.icon');
    icons.forEach((icon) => {
      icon.style.opacity = '1';
      icon.style.visibility = 'visible';
      icon.style.display = 'block';
    });
    iconsLoaded.value = true;
  });
}

function handleOrientationChange() {
  setTimeout(() => {
    // Force icon visibility after orientation change
    forceIconVisibility();
    // Update scroll indicators after orientation change
    updateScrollIndicators();
  }, LAYOUT_SETTLE_MS);
}

// Update scroll fade indicators based on scroll position
function updateScrollIndicators() {
  const el = navContentRef.value;
  if (!el) return;

  if (isLandscape.value) {
    // Vertical scrolling in landscape
    const scrollTop = el.scrollTop;
    const scrollHeight = el.scrollHeight;
    const clientHeight = el.clientHeight;
    const threshold = 5;

    canScrollStart.value = scrollTop > threshold;
    canScrollEnd.value = scrollTop + clientHeight < scrollHeight - threshold;
  } else {
    // Horizontal scrolling in portrait
    const scrollLeft = el.scrollLeft;
    const scrollWidth = el.scrollWidth;
    const clientWidth = el.clientWidth;
    const threshold = 5;

    canScrollStart.value = scrollLeft > threshold;
    canScrollEnd.value = scrollLeft + clientWidth < scrollWidth - threshold;
  }
}

// Lifecycle
onMounted(() => {
  window.addEventListener('orientationchange', handleOrientationChange);
  window.addEventListener('resize', handleOrientationChange);

  // Force icon visibility on mount
  forceIconVisibility();
  updateNavFadeColor();

  // Additional force after a short delay for Android
  setTimeout(() => {
    forceIconVisibility();
    // Initial scroll indicator check
    updateScrollIndicators();
  }, 500);
});

// The atlas is an overlay on its own route: '/' normally, the home page in simple mode.
const atlasPath = computed(() => (simpleModeActive.value ? '/start' : '/'));

// Other pages open the atlas over themselves. Tapping the entry of that page navigates nowhere,
// so the route watcher below stays silent, but the user wants the page back.
const removeNavigationHook = router.afterEach((to, _from, failure) => {
  if (
    isNavigationFailure(failure, NavigationFailureType.duplicated) &&
    to.path !== atlasPath.value
  ) {
    store.showSkyAtlas = false;
  }
});

onBeforeUnmount(() => {
  removeNavigationHook();
  window.removeEventListener('orientationchange', handleOrientationChange);
  window.removeEventListener('resize', handleOrientationChange);
});

watch(
  () => route.path,
  (newPath) => {
    if (newPath !== atlasPath.value) {
      store.showSkyAtlas = false;
    } else if (store.skyAtlasPlan?.edit) {
      // Editing a sequence target ends with leaving the page it was opened from.
      store.skyAtlasPlan = null;
    }
    // Force icon visibility after route change
    nextTick(() => {
      forceIconVisibility();
    });
  },
  { immediate: true }
);

// The icons and the scroll indicators depend on which entries are there
watch([() => barItems.value.map(({ id }) => id).join(), isLandscape], () => {
  nextTick(() => {
    forceIconVisibility();
    setTimeout(() => updateScrollIndicators(), LAYOUT_SETTLE_MS);
  });
});
</script>

<style scoped>
@reference '../assets/tailwind.css';
/* Base Navigation Container */
.navigation-container {
  @apply flex justify-center h-20 top-0 z-50 transition-all duration-300 ease-in-out;
}

/* Portrait Mode - Navigation oben */
.nav-portrait {
  @apply fixed top-0 left-0 right-0 w-full h-20;
}

/* Landscape Mode - Navigation links */
.nav-landscape {
  @apply fixed left-0 top-0 bottom-0 h-full w-(--nav-width) flex-col justify-start;
  height: 100vh !important;
  /* Clear a landscape camera cutout only on devices that actually have one;
     collapses to zero elsewhere (needs viewport-fit=cover). --nav-width already
     includes this inset, so the buttons keep their full 6rem column. */
  padding-left: env(safe-area-inset-left, 0px);
}

/* Content Area Anpassungen */
.nav-content {
  @apply transition-all duration-300 ease-in-out;
  -ms-overflow-style: none;
  scrollbar-width: none;
  scroll-snap-type: x mandatory;
}

.nav-content::-webkit-scrollbar {
  display: none;
}

/* Portrait Mode Content */
.nav-portrait .nav-content {
  @apply flex mx-auto items-center justify-start overflow-x-auto overflow-y-hidden;
  scroll-snap-type: x mandatory;
}

/* Landscape Mode Content */
.nav-landscape .nav-content {
  @apply flex flex-col mx-auto items-stretch justify-start overflow-y-auto overflow-x-hidden h-full;
  scroll-snap-type: none;
}

/* Navigation Items Wrapper */
.nav-items-wrapper {
  scroll-snap-align: start;
  @apply transition-all duration-300 ease-in-out;
}

/* Portrait Mode Wrapper */
.nav-portrait .nav-items-wrapper {
  @apply flex px-2;
}

/* Landscape Mode Wrapper */
.nav-landscape .nav-items-wrapper {
  @apply flex flex-col px-2 pt-1 h-full;
}

/* Fixed slots of equal size, see navSlots() in utils/navItems.js */
.nav-portrait .nav-content:has(.nav-items-even) {
  width: 100%;
}
.nav-portrait .nav-items-even {
  width: 100%;
  padding-inline: 0;
}
.nav-portrait .nav-items-even .nav-item {
  flex: 1 1 0;
  display: flex;
  justify-content: center;
}

/* Navigation Buttons - Base Styles with improved rendering */
.nav-button {
  @apply w-10 h-10 lg:w-12 lg:h-12 
    border border-line-strong/30 
    bg-surface-2/40 
    text-content 
    rounded-full 
    hover:bg-surface-3/60
    hover:border-line-strong/50
    hover:text-white
    backdrop-blur-sm
    transition-all
    duration-200
    ease-out
    focus:outline-none 
    focus:ring-2 
    focus:ring-accent/40;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 4px;
  flex-shrink: 0;
  /* Containing block for the absolutely positioned .nav-label */
  position: relative;
  /* iOS touch improvements */
  -webkit-tap-highlight-color: transparent;
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
  /* Minimum touch target size */
  min-width: 44px;
  min-height: 44px;
  /* Prevent scroll momentum interference */
  touch-action: manipulation;
  /* Force hardware acceleration for better rendering */
  transform: translateZ(0);
  will-change: transform;
}

/* Active Navigation Button Styles */
.active-nav-button {
  @apply bg-accent-action/80 
    border-accent/60 
    text-white 
    shadow-lg
    shadow-accent/25;
}

.active-nav-button:hover {
  @apply bg-accent/90 
    border-accent/70 
    shadow-xl
    shadow-accent/30;
}

/* Portrait Mode Button Adjustments */
.nav-portrait .nav-button {
  @apply w-12 h-12 lg:w-14 lg:h-14;
  margin: 4px;
  /* Ensure minimum touch target on mobile */
  min-width: 48px;
  min-height: 48px;
}

/* Landscape Mode Button Adjustments */
.nav-landscape .nav-button {
  @apply w-12 h-12 lg:w-14 lg:h-14;
  margin: 4px 0;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  /* Ensure minimum touch target on mobile */
  min-width: 48px;
  min-height: 48px;
}

/* Smooth transitions for all states */
.nav-button {
  @apply transition-all duration-200 ease-out;
}

/* Android specific fixes */
@media screen and (-webkit-min-device-pixel-ratio: 0) {
  .nav-button {
    /* Force repaint on Android */
    backface-visibility: hidden;
    perspective: 1000px;
  }
}

/* Webkit specific fixes */
@supports (-webkit-touch-callout: none) {
  .nav-button {
    /* Prevent iOS button styling */
    -webkit-appearance: none;
    border-radius: 50%;
    /* Ensure buttons are properly positioned */
    position: relative;
    z-index: 1;
  }

  /* Fix for iOS Safari button tap delays */
  .nav-button {
    cursor: pointer;
  }

  /* Prevent iOS zoom on double tap */
  .navigation-container {
    touch-action: manipulation;
  }
}

/* Fix for buttons that might be covered by other elements */
.nav-button {
  isolation: isolate;
  z-index: 10;
}

/* Ensure buttons are properly clickable on all devices */
.nav-button:not(:disabled) {
  cursor: pointer;
}

/* Ensure SVG icons don't interfere with touch events */
.nav-button svg {
  pointer-events: none;
  display: block;
  opacity: 1 !important;
  visibility: visible !important;
}

/* Fix for potential z-index issues */
.nav-items-wrapper > div {
  position: relative;
  z-index: 1;
}

/* Additional mobile-specific improvements */
@media (max-width: 768px) {
  .nav-button {
    min-width: 50px;
    min-height: 50px;
  }
}

/* Prevent button bounce effect */
.nav-button:active {
  transform: none;
}

/* Ensure proper button spacing in portrait mode */
.nav-portrait .nav-button {
  margin: 2px 4px;
}

/* Improve landscape mode spacing */
.nav-landscape .nav-button {
  margin: 6px auto;
  width: 50px;
  height: 50px;
}

/* Ensure all buttons are properly aligned */
.nav-button {
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  box-sizing: border-box;
}

/* Fix potential overflow issues */
.navigation-container {
  overflow: visible;
}

.nav-content {
  overflow-x: auto;
  overflow-y: hidden;
}

.nav-landscape .nav-content {
  overflow-x: hidden;
  overflow-y: auto;
}

/* Additional fixes for button interaction */
.nav-button:focus-visible {
  outline: 2px solid #06b6d4;
  outline-offset: 2px;
}

/* Prevent text selection in navigation */
.navigation-container {
  -webkit-user-select: none;
  -moz-user-select: none;
  user-select: none;
}

/* Scroll Fade Indicators */
.scroll-fade {
  position: absolute;
  pointer-events: none;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* Fade gradients build on --nav-fade-color, which updateNavFadeColor() sets to
   the container's real computed background at runtime (instance colors vary).
   Fallback matches the default bg-surface-1/95 nav background. */
.scroll-fade {
  --fade: var(--nav-fade-color, rgba(17, 24, 39, 0.95));
}

/* Portrait Mode - Horizontal Fades (Left/Right) */
.scroll-fade-left {
  top: 0;
  left: 0;
  bottom: 0;
  width: 60px;
  background: linear-gradient(
    to right,
    var(--fade) 0%,
    color-mix(in srgb, var(--fade) 80%, transparent) 40%,
    transparent 100%
  );
}

.scroll-fade-right {
  top: 0;
  right: 0;
  bottom: 0;
  width: 60px;
  background: linear-gradient(
    to left,
    var(--fade) 0%,
    color-mix(in srgb, var(--fade) 80%, transparent) 40%,
    transparent 100%
  );
}

/* Landscape Mode - Vertical Fades (Top/Bottom) */
.scroll-fade-top {
  top: 0;
  left: 0;
  right: 0;
  height: 60px;
  background: linear-gradient(
    to bottom,
    var(--fade) 0%,
    color-mix(in srgb, var(--fade) 80%, transparent) 40%,
    transparent 100%
  );
}

.scroll-fade-bottom {
  bottom: 0;
  left: 0;
  right: 0;
  height: 60px;
  background: linear-gradient(
    to top,
    var(--fade) 0%,
    color-mix(in srgb, var(--fade) 80%, transparent) 40%,
    transparent 100%
  );
}

/* Scroll Arrow Indicators */
.scroll-arrow {
  width: 20px;
  height: 20px;
  color: rgba(255, 255, 255, 0.35);
}

.scroll-arrow svg {
  width: 100%;
  height: 100%;
}

/* Arrow positioning - at the edge */
.arrow-left {
  position: absolute;
  left: 4px;
}

.arrow-right {
  position: absolute;
  right: 4px;
}

.arrow-up {
  position: absolute;
  top: 4px;
}

.arrow-down {
  position: absolute;
  bottom: 4px;
}

/* Adjust for safe area in landscape — match the sidebar's left padding */
.nav-landscape .scroll-fade-top {
  left: env(safe-area-inset-left, 0px);
}

.nav-landscape .scroll-fade-bottom {
  left: env(safe-area-inset-left, 0px);
}

/* Nav item labels – permanently visible below the icon circle.
   The label lives inside the router-link, so it is part of the touch target.
   It is positioned absolutely; .nav-item reserves the space via padding-bottom
   so that neighbouring items never overlap and nothing gets clipped. */
.nav-item {
  padding-bottom: 14px;
}

.nav-label {
  position: absolute;
  top: calc(100% + 1px);
  left: 50%;
  transform: translateX(-50%);
  max-width: 72px;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.2;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--color-content-faint);
  transition: color 0.2s ease-out;
  z-index: 20;
}

.active-nav-button .nav-label {
  color: var(--color-accent);
}
</style>
