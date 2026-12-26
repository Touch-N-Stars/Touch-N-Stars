<template>
  <div class="flex flex-col h-full min-h-0">
    <!-- Not the Perihelion NINA plugin's own tracking failing -- the whole HTTP server it's
         supposed to be talking to isn't reachable at all, so nothing below would work anyway.
         Windows NINA is a genuinely different case from "PINS user forgot to install it":
         Perihelion is compiled against PINS' own forked/retargeted NINA assemblies, not the
         officially published NINA SDK, so it isn't just "not yet built for Windows" -- it can
         never be installed there as-is. "Install the plugin" would be actively misleading for
         those users, same reasoning already established for isPINS-gated messaging elsewhere
         (see logfile-collector.vue/nightsummary.vue for the precedent). -->
    <div v-if="pluginInstalled === false" class="p-4">
      <div class="tns-card text-center">
        <p v-if="!store.isPINS" class="text-sm text-content-faint">
          {{ t('perihelion.notSupportedOnNina') }}
        </p>
        <p v-else class="text-sm text-content-faint">{{ t('perihelion.notDetected') }}</p>
      </div>
    </div>
    <template v-else-if="pluginInstalled === true">
      <SubNav :items="tabItems" v-model:activeItem="activeTab" />

      <div class="flex-1 overflow-y-auto p-4 space-y-4 min-h-0">
        <!-- Blocks every tab except Settings until a working token is entered -- Settings has
             to stay reachable so there's a way to fix it. -->
        <div
          v-if="apiUnauthorized && activeTab !== 'settings'"
          class="tns-card text-center flex flex-col gap-3 items-center"
        >
          <p class="text-sm text-content-faint">{{ t('perihelion.settings.apiTokenRequired') }}</p>
          <button class="tns-btn-primary" @click="activeTab = 'settings'">
            {{ t('perihelion.tabs.settings') }}
          </button>
        </div>
        <!-- ===================== BROWSE ===================== -->
        <template v-else-if="activeTab === 'browse'">
          <div class="flex items-center gap-3">
            <div
              class="w-11 h-11 rounded-chip bg-violet-400/15 flex items-center justify-center shrink-0"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#a78bfa"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path
                  d="M20.341 6.484A10 10 0 0 1 10.266 21.85m-6.607-4.334A10 10 0 0 1 13.74 2.152"
                />
                <circle cx="12" cy="12" r="3" />
                <circle cx="19" cy="5" r="2" />
                <circle cx="5" cy="19" r="2" />
              </svg>
            </div>
            <div class="min-w-0 flex-1">
              <h1 class="text-lg font-bold text-content leading-tight">
                {{ t('perihelion.title') }}
              </h1>
              <p class="text-[11px] text-content-muted leading-snug">
                {{ t('perihelion.subtitle') }}
              </p>
            </div>
            <PerihelionAbout />
          </div>

          <div class="flex items-center gap-2">
            <span
              class="w-6 h-6 rounded-full border-2 border-accent flex items-center justify-center text-xs font-bold text-accent shrink-0"
              >1</span
            >
            <span class="text-xs font-semibold text-content">{{
              t('perihelion.browse.step')
            }}</span>
          </div>

          <input
            v-model="searchQuery"
            type="text"
            :placeholder="t('perihelion.browse.searchPlaceholder')"
            class="tns-input"
          />

          <div class="flex items-center gap-2">
            <button
              v-for="f in filterOptions"
              :key="f.value"
              class="shrink-0 px-3 py-1.5 rounded-chip text-xs font-semibold cursor-pointer transition-colors"
              :class="
                filter === f.value
                  ? 'bg-accent/10 border border-accent/40 text-accent'
                  : 'bg-transparent border border-line text-content-muted hover:bg-surface-2'
              "
              @click="filter = f.value"
            >
              {{ t(f.labelKey) }}
            </button>
            <span class="flex-1"></span>
            <label class="flex items-center gap-1.5 text-[11px] text-content-faint shrink-0">
              {{ t('perihelion.browse.sortBy') }}
              <select
                v-model="sortMode"
                class="bg-transparent border border-line rounded-chip text-content-muted px-1.5 py-1 cursor-pointer focus:outline-none focus:ring-1 focus:ring-accent/50"
              >
                <option value="brightness">{{ t('perihelion.browse.sortBrightness') }}</option>
                <option value="name">{{ t('perihelion.browse.sortName') }}</option>
              </select>
            </label>
          </div>

          <!-- Row 1: count + sync status for whatever's currently relevant -- combined counts
               only (no single sync time) for All, since comets/asteroids sync independently and
               could be different ages. -->
          <div class="flex items-center gap-2 text-[11px] text-content-faint">
            <span v-if="filter === 'all'">
              {{
                t('perihelion.browse.datasetCounts', {
                  comets: cometCount,
                  asteroids: asteroidCount,
                })
              }}
            </span>
            <span v-else-if="filter === 'Comet' && syncStatusLoaded">
              {{
                t('perihelion.browse.cometCountSynced', {
                  count: cometCount,
                  status: syncStatusLabel,
                })
              }}
            </span>
            <span v-else-if="filter === 'Asteroid' && syncStatusLoaded">
              {{
                t('perihelion.browse.asteroidCountSynced', {
                  count: asteroidCount,
                  status: asteroidSyncStatusLabel,
                })
              }}
            </span>
            <span class="flex-1"></span>
            <!-- Context-aware: All syncs both together (a single-type button here used to only
                 ever sync comets, silently, while viewing All), Comet/Asteroid sync just their
                 own type. -->
            <button
              class="shrink-0 px-2 py-1 rounded-chip font-semibold text-accent border border-accent/30 hover:bg-accent/10 disabled:opacity-50 cursor-pointer"
              :disabled="
                filter === 'all' ? syncingAll : filter === 'Comet' ? syncing : syncingAsteroids
              "
              @click="
                filter === 'all'
                  ? onSyncAll()
                  : filter === 'Comet'
                    ? onSyncComets()
                    : onSyncAsteroids()
              "
            >
              {{
                (filter === 'all' ? syncingAll : filter === 'Comet' ? syncing : syncingAsteroids)
                  ? t('perihelion.browse.syncing')
                  : t('perihelion.browse.syncNow')
              }}
            </button>
          </div>
          <p
            v-if="filter === 'Comet' && syncMessage"
            class="text-[11px]"
            :class="syncMessage.ok ? 'text-status-ok' : 'text-status-danger'"
          >
            {{ syncMessage.text }}
          </p>
          <p
            v-if="filter === 'all' && allSyncMessage"
            class="text-[11px]"
            :class="allSyncMessage.ok ? 'text-status-ok' : 'text-status-danger'"
          >
            {{ allSyncMessage.text }}
          </p>
          <p
            v-if="filter === 'Asteroid' && asteroidSyncMessage"
            class="text-[11px]"
            :class="asteroidSyncMessage.ok ? 'text-status-ok' : 'text-status-danger'"
          >
            {{ asteroidSyncMessage.text }}
          </p>

          <!-- Row 2: COBS -- comet-only, so hidden entirely on the Asteroid filter. -->
          <div
            v-if="filter !== 'Asteroid'"
            class="flex items-center gap-2 text-[11px] text-content-faint"
          >
            <span v-if="syncStatusLoaded">{{ cobsStatusLabel }}</span>
            <span class="flex-1"></span>
            <button
              class="text-content-faint hover:text-content-muted shrink-0"
              :aria-label="t('perihelion.browse.observedTooltip')"
              @click="showObservedMagLegend = true"
            >
              <InformationCircleIcon class="w-4 h-4" />
            </button>
            <button
              class="shrink-0 px-2 py-1 rounded-chip font-semibold text-content-muted border border-line hover:bg-surface-2 disabled:opacity-50 cursor-pointer"
              :disabled="refreshingCobs"
              @click="onRefreshCobs"
            >
              {{
                refreshingCobs
                  ? t('perihelion.browse.refreshingCobs')
                  : t('perihelion.browse.refreshCobs')
              }}
            </button>
          </div>
          <p
            v-if="filter !== 'Asteroid' && cobsRefreshMessage"
            class="text-[11px]"
            :class="cobsRefreshMessage.ok ? 'text-status-ok' : 'text-status-danger'"
          >
            {{ cobsRefreshMessage.text }}
          </p>

          <p v-if="objectsLoading" class="text-sm text-content-muted">
            {{ t('perihelion.browse.loading') }}
          </p>
          <p v-else-if="objectsError" class="text-sm text-status-danger">{{ objectsError }}</p>
          <p v-else-if="filteredObjects.length === 0" class="text-sm text-content-faint italic">
            {{ t('perihelion.browse.noMatch') }}
          </p>

          <div class="space-y-2">
            <template v-for="o in filteredObjects" :key="o.id">
              <button
                class="tns-card w-full flex items-center gap-3 text-left cursor-pointer transition-colors"
                :class="o.id === selectedId ? 'border-accent/40 bg-accent/5' : 'hover:bg-surface-2'"
                @click="selectedId = o.id"
              >
                <div
                  class="w-9 h-9 rounded-chip flex items-center justify-center shrink-0"
                  :class="o.objectType === 'Comet' ? 'bg-violet-400/15' : 'bg-surface-3'"
                >
                  <CometIcon v-if="o.objectType === 'Comet'" :id="o.id" />
                  <AsteroidIcon v-else />
                </div>
                <div class="flex flex-col gap-0.5 min-w-0 flex-1">
                  <span class="flex items-center gap-1 min-w-0">
                    <span class="text-sm font-bold text-content truncate">{{ o.name }}</span>
                    <!-- Epoch-staleness badge -- see fetchBrowseObjects.js's own isEpochStale
                       comment. A shared modal (not per-row text) keeps a dense list from getting
                       cluttered; tap-to-open rather than a native title tooltip, same reasoning
                       as the ObservedMag legend above. A <span role="button">, not an actual
                       <button> -- this whole row is already a <button>, and nesting one inside
                       another is invalid HTML. -->
                    <span
                      v-if="o.isEpochStale"
                      role="button"
                      tabindex="0"
                      class="text-status-warn shrink-0 cursor-pointer"
                      :aria-label="t('perihelion.browse.epochStaleTooltip')"
                      @click.stop="showEpochStaleLegend = true"
                      @keydown.enter.stop="showEpochStaleLegend = true"
                    >
                      <ExclamationTriangleIcon class="w-3.5 h-3.5" />
                    </span>
                  </span>
                  <span class="text-[11px] text-content-muted">{{ o.objectType }}</span>
                </div>
                <div class="flex flex-col items-end gap-0.5 shrink-0">
                  <span class="text-[15px] font-bold tabular-nums text-content">
                    {{ o.magnitude != null ? o.magnitude.toFixed(1) : '—' }}
                  </span>
                  <span class="text-[9px] font-bold uppercase tracking-wide text-content-faint">{{
                    t('perihelion.browse.mag')
                  }}</span>
                  <span
                    v-if="o.observedMagnitude != null"
                    class="flex items-center gap-0.5 text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-full border"
                    :class="magDiffColorClass(o.magnitude, o.observedMagnitude)"
                  >
                    <EyeIcon class="w-3 h-3" />
                    {{ o.observedMagnitude.toFixed(1) }}
                  </span>
                </div>
              </button>
              <Transition
                enter-active-class="transition-all duration-200 ease-out"
                enter-from-class="opacity-0 -translate-y-1 scale-95"
                enter-to-class="opacity-100 translate-y-0 scale-100"
                leave-active-class="transition-all duration-150 ease-in"
                leave-from-class="opacity-100"
                leave-to-class="opacity-0"
              >
                <div
                  v-if="o.id === selectedId"
                  class="flex items-center gap-3 p-3 rounded-chip bg-accent/10 border border-accent/30"
                >
                  <CheckCircleIcon class="w-5 h-5 text-accent shrink-0" />
                  <span class="flex-1 text-sm text-content-muted">{{
                    t('perihelion.browse.selectedPrompt')
                  }}</span>
                  <button
                    class="tns-btn-primary w-auto! shrink-0 px-4"
                    @click="goToPositionFromBrowse"
                  >
                    {{ t('perihelion.browse.goToPositionPath') }}
                  </button>
                </div>
              </Transition>
            </template>
          </div>
        </template>

        <!-- ===================== POSITION & PATH ===================== -->
        <template v-else-if="activeTab === 'position'">
          <p v-if="!selected" class="text-sm text-content-faint italic">
            {{ t('perihelion.position.pickFirst') }}
          </p>
          <template v-else>
            <div class="flex items-center gap-2">
              <span
                class="w-6 h-6 rounded-full border-2 border-accent flex items-center justify-center text-xs font-bold text-accent shrink-0"
                >2</span
              >
              <span class="text-xs font-semibold text-content">{{
                t('perihelion.position.step')
              }}</span>
            </div>

            <div class="flex items-center gap-3">
              <div
                class="w-10 h-10 rounded-card flex items-center justify-center shrink-0"
                :class="selected.objectType === 'Comet' ? 'bg-violet-400/15' : 'bg-surface-3'"
              >
                <CometIcon
                  v-if="selected.objectType === 'Comet'"
                  :size="20"
                  :id="'selected-' + selected.id"
                />
                <AsteroidIcon v-else :size="20" />
              </div>
              <div class="flex flex-col gap-0.5 min-w-0">
                <span class="text-base font-bold text-content truncate">{{ selected.name }}</span>
                <span class="text-[11px] text-content-muted">{{ selected.objectType }}</span>
              </div>
            </div>

            <div class="grid grid-cols-3 gap-2">
              <div class="bg-surface-2 rounded-chip px-3 py-2 flex flex-col justify-center gap-0.5">
                <span class="tns-stat-label">{{ t('perihelion.position.ra') }}</span>
                <span class="text-[15px] font-bold tabular-nums text-content">{{
                  formatRaHours(selected.raHours)
                }}</span>
              </div>
              <div class="bg-surface-2 rounded-chip px-3 py-2 flex flex-col justify-center gap-0.5">
                <span class="tns-stat-label">{{ t('perihelion.position.dec') }}</span>
                <span class="text-[15px] font-bold tabular-nums text-content">{{
                  formatDecDeg(selected.decDeg)
                }}</span>
              </div>
              <div class="bg-surface-2 rounded-chip px-3 py-2 flex flex-col justify-center gap-0.5">
                <span class="tns-stat-label">{{ t('perihelion.position.mag') }}</span>
                <span class="text-[15px] font-bold tabular-nums text-content">
                  {{ selected.magnitude != null ? selected.magnitude.toFixed(1) : '—' }}
                </span>
              </div>
            </div>

            <!-- Promoted out of "More Details" and always visible -- Alt, Rate and Max Exposure
                 are actionable "should I image this right now / for how long" facts, not
                 occasional reference lookups like Sun/Earth distance or constellation below --
                 worth the extra screen space. Az rides along
                 with Alt since they're the same fetch and a natural pair; Rate rides along with
                 Max Exposure for the same reason (and because seeing the raw rate next to the
                 derived ceiling makes where that number came from legible). -->
            <div v-if="hasLocation" class="grid grid-cols-2 gap-2">
              <div class="bg-surface-2 rounded-chip px-3 py-2 flex flex-col justify-center gap-0.5">
                <span class="tns-stat-label">{{ t('perihelion.position.alt') }}</span>
                <span class="text-[15px] font-bold tabular-nums text-content">{{
                  altAz ? `${altAz.altitude.toFixed(0)}°` : '—'
                }}</span>
              </div>
              <div class="bg-surface-2 rounded-chip px-3 py-2 flex flex-col justify-center gap-0.5">
                <span class="tns-stat-label">{{ t('perihelion.position.az') }}</span>
                <span class="text-[15px] font-bold tabular-nums text-content">{{
                  altAz ? `${altAz.azimuth.toFixed(0)}°` : '—'
                }}</span>
              </div>
            </div>
            <!-- Rate/max exposure, from GET /objects/rate (loadRate()). -->
            <div v-if="rate" class="grid grid-cols-2 gap-2">
              <div class="bg-surface-2 rounded-chip px-3 py-2 flex flex-col justify-center gap-0.5">
                <span class="tns-stat-label flex items-center gap-1">
                  {{ t('perihelion.position.maxExposure') }}
                  <!-- Max Exposure is a TRACKING ceiling only -- no idea about sky
                       background, light pollution, or the filter, so it's very often NOT the
                       actual limit on sub length (e.g. a broadband UV/IR-cut filter at a
                       light-polluted site will usually cap sub length well before this number
                       does). Modal, not a tooltip or inline caveat text -- a
                       native title tooltip doesn't work on touch, matching the InformationCircleIcon
                       + Modal pattern already used above for observedTooltip. -->
                  <button
                    class="text-content-faint hover:text-content-muted shrink-0"
                    :aria-label="t('perihelion.position.maxExposureTooltip')"
                    @click="showMaxExposureLegend = true"
                  >
                    <InformationCircleIcon class="w-3.5 h-3.5" />
                  </button>
                </span>
                <span class="text-[15px] font-bold tabular-nums text-content">{{
                  rate.maxExposureSeconds != null ? `${rate.maxExposureSeconds.toFixed(1)} s` : '—'
                }}</span>
              </div>
              <div class="bg-surface-2 rounded-chip px-3 py-2 flex flex-col justify-center gap-0.5">
                <span class="tns-stat-label">{{ t('perihelion.position.rate') }}</span>
                <span class="text-[13px] font-bold tabular-nums text-content"
                  >{{ rate.raArcsecPerSec.toFixed(4) }}″/s /
                  {{ rate.decArcsecPerSec.toFixed(4) }}″/s</span
                >
              </div>
            </div>
            <p
              v-if="rate && rate.maxExposureSeconds == null"
              class="text-[11px] text-content-faint px-1"
            >
              {{ t('perihelion.position.rateUnavailable') }}
            </p>
            <!-- Distinct from rateUnavailable above -- that's an expected, informational state
                 (camera/telescope not configured); this is an actual fetch failure, so it needs
                 its own visible line rather than just letting the whole rate block disappear
                 indistinguishably from "still loading". -->
            <p v-if="!rate && rateError" class="text-xs text-status-warn px-1">
              {{ t('perihelion.position.rateError', { error: rateError }) }}
            </p>

            <!-- Lower-priority facts a user might still want alongside the above -- collapsed
                 by default so they don't add permanent scroll weight to an already-busy tab.
                 Sun/Earth distance, solar elongation and constellation are free from the object's
                 own already-computed geocentric position (see OrbitalTracking.BrowseObject's own
                 comments), so those always show regardless of location. Perihelion date is
                 comet-only. -->
            <div class="rounded-chip bg-surface-2/60 border border-line-strong/50 overflow-hidden">
              <button
                class="flex items-center gap-2 w-full px-3 py-2 text-left cursor-pointer"
                @click="showMoreDetails = !showMoreDetails"
              >
                <span class="tns-stat-label flex-1">{{
                  t('perihelion.position.moreDetails')
                }}</span>
                <ChevronUpIcon v-if="showMoreDetails" class="w-4 h-4 shrink-0 text-content-faint" />
                <ChevronDownIcon v-else class="w-4 h-4 shrink-0 text-content-faint" />
              </button>
              <div v-if="showMoreDetails" class="p-3 pt-0 flex flex-col gap-2">
                <div class="grid grid-cols-3 gap-2">
                  <div
                    class="bg-surface-2 rounded-chip px-3 py-2 flex flex-col justify-center gap-0.5"
                  >
                    <span class="tns-stat-label">{{ t('perihelion.position.sunDistance') }}</span>
                    <span class="text-[15px] font-bold tabular-nums text-content"
                      >{{ selected.sunDistanceAu.toFixed(2) }} au</span
                    >
                  </div>
                  <div
                    class="bg-surface-2 rounded-chip px-3 py-2 flex flex-col justify-center gap-0.5"
                  >
                    <span class="tns-stat-label">{{ t('perihelion.position.earthDistance') }}</span>
                    <span class="text-[15px] font-bold tabular-nums text-content"
                      >{{ selected.earthDistanceAu.toFixed(2) }} au</span
                    >
                  </div>
                  <div
                    class="bg-surface-2 rounded-chip px-3 py-2 flex flex-col justify-center gap-0.5"
                  >
                    <span class="tns-stat-label">{{
                      t('perihelion.position.solarElongation')
                    }}</span>
                    <span class="text-[15px] font-bold tabular-nums text-content"
                      >{{ selected.solarElongationDeg.toFixed(0) }}°</span
                    >
                  </div>
                </div>
                <div class="grid gap-2" :class="selected.perihelionDateUtc ? 'grid-cols-2' : ''">
                  <div
                    class="bg-surface-2 rounded-chip px-3 py-2 flex flex-col justify-center gap-0.5"
                  >
                    <span class="tns-stat-label">{{ t('perihelion.position.constellation') }}</span>
                    <span class="text-[15px] font-bold text-content">{{
                      selected.constellationName
                    }}</span>
                  </div>
                  <div
                    v-if="selected.perihelionDateUtc"
                    class="bg-surface-2 rounded-chip px-3 py-2 flex flex-col justify-center gap-0.5"
                  >
                    <span class="tns-stat-label">{{
                      t('perihelion.position.perihelionDate')
                    }}</span>
                    <span class="text-[15px] font-bold tabular-nums text-content">{{
                      formatPerihelionDate(selected.perihelionDateUtc)
                    }}</span>
                  </div>
                </div>
              </div>
            </div>

            <div v-if="cometActivity" class="tns-card">
              <div class="flex items-center gap-2 mb-1">
                <span class="tns-stat-label flex-1">{{
                  t('perihelion.position.observedBrightness')
                }}</span>
                <button
                  class="text-content-faint hover:text-content-muted shrink-0"
                  :aria-label="t('perihelion.browse.observedTooltip')"
                  @click="showObservedMagLegend = true"
                >
                  <InformationCircleIcon class="w-4 h-4" />
                </button>
                <span
                  class="text-xs font-bold tabular-nums"
                  :class="magDiffTextClass(selected.magnitude, cometActivity.mostRecentMagnitude)"
                  >{{
                    t('perihelion.position.observedLatest', {
                      mag: cometActivity.mostRecentMagnitude.toFixed(1),
                    })
                  }}</span
                >
                <span
                  class="text-xs font-bold tabular-nums"
                  :class="
                    magDiffTextClass(selected.magnitude, cometActivity.recentAverageMagnitude)
                  "
                  >{{
                    t('perihelion.position.observedAverage', {
                      mag: cometActivity.recentAverageMagnitude.toFixed(1),
                    })
                  }}</span
                >
              </div>
              <p class="text-[11px] leading-relaxed text-content-muted">
                {{
                  t('perihelion.position.observedBrightnessDescription', {
                    count: Math.min(cometActivity.observationCount, 5),
                    predicted: selected.magnitude != null ? selected.magnitude.toFixed(1) : '—',
                    when: relativeTime(cometActivity.mostRecentDateUtc),
                  })
                }}
              </p>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div class="tns-card">
                <div class="flex items-center gap-2 mb-1">
                  <span class="tns-stat-label flex-1">{{
                    t('perihelion.position.altitudeTitle')
                  }}</span>
                </div>
                <div
                  v-if="altAz"
                  class="flex flex-wrap items-baseline gap-x-1 text-xs font-bold mb-2"
                >
                  <span :class="altitudeColorClass(altAz.altitude)">
                    {{ altAz.altitude.toFixed(0) }}°
                    {{
                      altAz.altitude >= 0
                        ? t('perihelion.position.aboveHorizon')
                        : t('perihelion.position.belowHorizon')
                    }}
                  </span>
                  <span class="text-content-faint">·</span>
                  <span
                    v-if="tonightsPeakAltitude"
                    :class="altitudeColorClass(tonightsPeakAltitude.altitude)"
                    >{{
                      t('perihelion.position.altitudePeak', {
                        deg: tonightsPeakAltitude.altitude.toFixed(0),
                        time: tonightsPeakAltitude.label,
                      })
                    }}</span
                  >
                  <span v-else class="text-status-danger">{{
                    t('perihelion.position.noPeakInDarkWindow')
                  }}</span>
                </div>
                <p v-if="!hasLocation" class="text-xs text-content-faint">
                  {{ t('perihelion.position.noLocation') }}
                </p>
                <!-- Night-centering and the moon overlay are now built into SkyChart itself
                     (upstream's own skychart-midnight-and-moon work) -- no props needed here
                     anymore. Tonight's Peak Altitude and Rise/Set below are computed
                     independently in this view (see updatePositionDerivedState), not from
                     SkyChart emits: that rewrite removed SkyChart's derived-value emits
                     entirely in favor of callers computing what they need directly from the
                     shared astronomy.js primitives (the same pattern observationplaner already
                     uses) -- see this repo's PR description for the fuller reasoning. -->
                <SkyChart
                  v-else
                  :target="{ RA: selected.raHours * 15, Dec: selected.decDeg }"
                  :coordinates="{
                    latitude: store.profileInfo.AstrometrySettings.Latitude,
                    longitude: store.profileInfo.AstrometrySettings.Longitude,
                  }"
                />
                <p v-if="riseSetLabel" class="text-[11px] text-content-faint mt-2">
                  {{ riseSetLabel }}
                </p>
                <p v-if="hasLocation" class="text-[11px] leading-relaxed text-content-faint mt-2">
                  {{ t('perihelion.position.altitudeDescription', { name: selected.name }) }}
                </p>
              </div>

              <div class="tns-card">
                <div class="flex items-center gap-3 mb-2">
                  <span class="tns-stat-label flex-1">{{
                    t('perihelion.position.pathTitle')
                  }}</span>
                  <span class="flex items-center gap-1 text-[11px] text-content-muted">
                    <span class="w-1.5 h-1.5 rounded-full bg-violet-400"></span
                    >{{ t('perihelion.position.pathLegendPath') }}
                  </span>
                  <span class="flex items-center gap-1 text-[11px] text-content-muted">
                    <span class="w-1.5 h-1.5 rounded-full bg-accent"></span
                    >{{ t('perihelion.position.pathLegendTonight') }}
                  </span>
                </div>
                <p v-if="pathLoading" class="text-xs text-content-muted">
                  {{ t('perihelion.browse.loading') }}
                </p>
                <p v-else-if="pathError" class="text-xs text-status-danger">{{ pathError }}</p>
                <OrbitalPathChart v-else-if="path.length" :points="path" />
                <p class="text-[11px] leading-relaxed text-content-muted mt-2">
                  {{ t('perihelion.position.pathDescription', { name: selected.name }) }}
                </p>
              </div>
            </div>

            <div class="tns-card">
              <div class="flex items-center gap-2 mb-2">
                <span class="tns-stat-label flex-1">{{
                  t('perihelion.position.framingTitle')
                }}</span>
                <span
                  v-if="framingOffset"
                  class="px-2 py-0.5 rounded-full text-[11px] font-semibold border border-accent/40 bg-accent/10 text-accent"
                  >{{ t('perihelion.position.offsetSet') }}</span
                >
              </div>
              <FramingOffsetView
                :key="selected.id"
                :ra-hours="selected.raHours"
                :dec-deg="selected.decDeg"
                :target-name="selected.name"
                :object-type="selected.objectType"
                :initial-offset="framingOffset"
                @offset="onFramingOffset"
              >
                <template #after-actions>
                  <Transition
                    enter-active-class="transition-all duration-200 ease-out"
                    enter-from-class="opacity-0 -translate-y-1 scale-95"
                    enter-to-class="opacity-100 translate-y-0 scale-100"
                    leave-active-class="transition-all duration-150 ease-in"
                    leave-from-class="opacity-100"
                    leave-to-class="opacity-0"
                  >
                    <div
                      v-if="showFramingCapturedPrompt"
                      class="flex items-center gap-3 p-3 rounded-chip bg-accent/10 border border-accent/30"
                    >
                      <CheckCircleIcon class="w-5 h-5 text-accent shrink-0" />
                      <span class="flex-1 text-sm text-content-muted">{{
                        t('perihelion.position.framingCapturedPrompt')
                      }}</span>
                      <button
                        class="tns-btn-primary w-auto! shrink-0 px-4"
                        @click="goToTrackFromFraming"
                      >
                        {{ t('perihelion.position.goToTrack') }}
                      </button>
                    </div>
                  </Transition>
                </template>
              </FramingOffsetView>
            </div>
          </template>
        </template>

        <!-- ===================== TRACK ===================== -->
        <template v-else-if="activeTab === 'track'">
          <p v-if="!selected" class="text-sm text-content-faint italic">
            {{ t('perihelion.track.pickFirst') }}
          </p>
          <template v-else>
            <div class="flex items-center gap-2">
              <span
                class="w-6 h-6 rounded-full border-2 border-accent flex items-center justify-center text-xs font-bold text-accent shrink-0"
                >3</span
              >
              <span class="text-xs font-semibold text-content">{{
                t('perihelion.track.step')
              }}</span>
            </div>

            <!-- A genuine safety concern, not a generic error toast: Quick Track has no sequence of
                 its own, so this is currently the ONLY thing that stops it before a GEM mount's
                 OTA/counterweight swings into the tripod or pier past the meridian. Deliberately
                 not folded into the quieter actionStatus/lastError text elsewhere on this tab --
                 stays visible until dismissed, independent of whatever tab/state the user is on
                 when it happens. -->
            <div
              v-if="quickTrackStoppedReason"
              class="flex items-start gap-2 p-3 rounded-chip bg-status-danger/10 border border-status-danger/40"
            >
              <ExclamationTriangleIcon class="w-5 h-5 text-status-danger shrink-0 mt-0.5" />
              <span class="flex-1 text-sm text-content">{{ quickTrackStoppedReason }}</span>
              <button
                class="shrink-0 text-content-faint hover:text-content-muted cursor-pointer"
                :aria-label="t('perihelion.track.dismiss')"
                @click="quickTrackStoppedReason = null"
              >
                <XMarkIcon class="w-4 h-4" />
              </button>
            </div>

            <div class="tns-card flex flex-col gap-2">
              <span class="tns-stat-label">{{ t('perihelion.track.status') }}</span>
              <div class="flex items-center gap-2">
                <span
                  class="tns-dot"
                  :class="trackingMode !== 'idle' ? 'bg-status-ok' : 'bg-content-faint'"
                ></span>
                <span
                  class="text-xl font-bold"
                  :class="trackingMode !== 'idle' ? 'text-status-ok' : 'text-content-muted'"
                >
                  {{ statusLabel }}
                </span>
              </div>
              <span v-if="trackingMode !== 'idle'" class="text-xs text-content-muted">
                {{ selected.name }} · {{ selected.objectType }}
              </span>
            </div>

            <!-- Which action the rest of this tab is currently configured for -- gates the
                 warnings, toggles, Imaging Plan card, and button row below so only what's
                 actually relevant to the chosen action shows, rather than every option for
                 both actions being visible together (the earlier layout, which needed "for
                 Quick Track only"/"for Add to Sequence only" qualifiers scattered throughout
                 just to compensate). Only meaningful while idle -- once something is actually
                 running, trackingMode's own state drives the view instead. -->
            <div
              v-if="trackingMode === 'idle'"
              class="flex gap-2 p-1 rounded-control bg-surface-2 border border-line-strong"
            >
              <button
                class="flex-1 min-h-touch rounded-chip text-sm font-semibold cursor-pointer transition-colors"
                :class="
                  actionMode === 'quick'
                    ? 'bg-accent/15 border border-accent/40 text-accent'
                    : 'border border-transparent text-content-muted hover:bg-surface-3'
                "
                @click="actionMode = 'quick'"
              >
                {{ t('perihelion.track.quickTrack') }}
              </button>
              <button
                class="flex-1 min-h-touch rounded-chip text-sm font-semibold cursor-pointer transition-colors"
                :class="
                  actionMode === 'sequence'
                    ? 'bg-accent/15 border border-accent/40 text-accent'
                    : 'border border-transparent text-content-muted hover:bg-surface-3'
                "
                @click="actionMode = 'sequence'"
              >
                {{ t('perihelion.track.addToSequence') }}
              </button>
            </div>

            <div
              v-if="trackingMode === 'quick' && quickTrackStatus"
              class="tns-card flex flex-col gap-1.5"
            >
              <div class="flex items-center justify-between">
                <span class="tns-stat-label">{{ t('perihelion.track.liveStatus') }}</span>
                <span class="text-[10px] text-content-faint">{{
                  t('perihelion.track.liveStatusSubtitle')
                }}</span>
              </div>
              <!-- The mount's driver can't take a custom base tracking rate at all -- Perihelion
                   fell back to guiding-only shift tracking instead. Not an error (it's a working,
                   deliberate fallback), so warn-colored rather than status-danger. -->
              <p v-if="quickTrackStatus.guidingOnlyFallback" class="text-xs text-status-warn">
                {{ t('perihelion.track.guidingOnlyFallback') }}
              </p>
              <p
                v-if="quickTrackStatus.lastRaArcsecPerSec != null"
                class="text-xs text-content-muted tabular-nums"
              >
                {{
                  t('perihelion.track.appliedRate', {
                    ra: quickTrackStatus.lastRaArcsecPerSec.toFixed(4),
                    dec: quickTrackStatus.lastDecArcsecPerSec.toFixed(4),
                  })
                }}
              </p>
              <p class="text-xs text-content-muted">
                <span v-if="elapsedSinceStarted != null">{{
                  t('perihelion.track.trackingFor', { duration: elapsedSinceStarted })
                }}</span
                ><span v-if="elapsedSinceApplied != null"
                  >&nbsp;{{
                    t('perihelion.track.appliedAgo', { duration: elapsedSinceApplied })
                  }}</span
                >
              </p>
              <p
                v-if="quickTrackStatus.autoReapplySeconds && nextReapplyIn != null"
                class="text-xs text-content-muted"
              >
                {{ t('perihelion.track.nextReapply', { duration: nextReapplyIn }) }}
              </p>
              <p class="text-xs text-content-muted">
                {{ t('perihelion.track.guiderShift') }}
                <span :class="quickTrackStatus.guiding ? 'text-status-ok' : 'text-content-faint'">{{
                  quickTrackStatus.guiding ? t('perihelion.track.on') : t('perihelion.track.off')
                }}</span>
              </p>
              <!-- Only when the Browse/Position tab's own selection still matches what Quick
                   Track is actually tracking -- quickTrackStatus.targetName is the authoritative
                   tracked object and can outlive the user navigating to a different one, so altAz
                   (computed from `selected`, not from the tracked target) would otherwise show a
                   DIFFERENT object's altitude under "Live Status" without anything saying so. -->
              <p
                v-if="altAz && selected?.name === quickTrackStatus.targetName"
                class="text-xs text-content-muted"
              >
                {{ t('perihelion.track.currentAltitude') }}
                <span :class="altitudeColorClass(altAz.altitude)"
                  >{{ altAz.altitude.toFixed(0) }}°
                  {{
                    altAz.altitude >= 0
                      ? t('perihelion.position.aboveHorizon')
                      : t('perihelion.position.belowHorizon')
                  }}</span
                >
              </p>
              <p
                v-if="!quickTrackStatus.lastApplySucceeded && quickTrackStatus.lastError"
                class="text-xs text-status-danger"
              >
                {{ t('perihelion.track.lastAttemptFailed', { error: quickTrackStatus.lastError }) }}
              </p>
              <!-- Deliberately a separate, warn-colored line rather than folding into
                   lastAttemptFailed above -- guidingError is independent of whether the mount's
                   own tracking rate was applied (it usually was, even when this is set), so
                   showing it in the same red "attempt failed" styling would misreport a working
                   Quick Track session as broken. -->
              <p v-if="quickTrackStatus.guidingError" class="text-xs text-status-warn">
                {{ t('perihelion.track.guidingFailed', { error: quickTrackStatus.guidingError }) }}
              </p>
            </div>

            <div
              v-if="actionStatus"
              class="tns-card"
              :class="actionStatus.ok ? 'border-status-ok/40' : 'border-status-danger/40'"
            >
              <p class="text-xs" :class="actionStatus.ok ? 'text-status-ok' : 'text-status-danger'">
                {{ actionStatus.message }}
              </p>
            </div>

            <div v-if="trackingMode === 'idle'" class="flex flex-col gap-3">
              <!-- Advisory, not blocking -- only relevant to Quick Track (Add to Sequence is
                   fine planning ahead for something that rises later tonight, or that isn't up
                   yet). No qualifier label needed here the way an earlier version needed one --
                   the mode selector above already establishes that this warning is scoped to
                   Quick Track, since it only renders while that mode is selected. -->
              <div
                v-if="
                  actionMode === 'quick' &&
                  ((altAz && altAz.altitude < 0) || isCurrentlyDark === false)
                "
                class="flex items-start gap-2 p-2.5 rounded-chip bg-status-warn/5 border border-status-warn/20"
              >
                <ExclamationTriangleIcon class="w-4 h-4 text-status-warn shrink-0 mt-0.5" />
                <div class="flex flex-col gap-1">
                  <p v-if="altAz && altAz.altitude < 0" class="text-xs text-content-muted">
                    {{ t('perihelion.track.belowHorizonWarning', { name: selected.name }) }}
                  </p>
                  <p v-if="isCurrentlyDark === false" class="text-xs text-content-muted">
                    {{ t('perihelion.track.daytimeWarning') }}
                  </p>
                </div>
              </div>

              <div v-if="actionMode === 'sequence'" class="tns-card flex flex-col gap-2">
                <span class="tns-stat-label">{{ t('perihelion.track.imagingPlan') }}</span>
                <label class="block">
                  <span class="block text-[10px] text-content-faint mb-1">{{
                    t('perihelion.track.filterLabel')
                  }}</span>
                  <select v-model="exposureFilter" class="tns-select">
                    <option value="">{{ t('perihelion.track.dontChangeFilter') }}</option>
                    <option
                      v-for="f in store.filterInfo?.AvailableFilters ?? []"
                      :key="f.Name"
                      :value="f.Name"
                    >
                      {{ f.Name }}
                    </option>
                  </select>
                </label>
                <div class="flex gap-2">
                  <div class="flex-1">
                    <span class="block text-[10px] text-content-faint mb-1">{{
                      t('perihelion.track.exposureLabel')
                    }}</span>
                    <NumberInputPicker
                      v-model="exposureSeconds"
                      :label="``"
                      labelKey="perihelion.track.exposureLabel"
                      wrapperClass="w-full"
                      :min="1"
                      :max="3600"
                      :step="1"
                      :useDefaultSentinel="false"
                    />
                  </div>
                  <div class="flex-1">
                    <span class="block text-[10px] text-content-faint mb-1">{{
                      t('perihelion.track.framesLabel')
                    }}</span>
                    <NumberInputPicker
                      v-model="frameCount"
                      :label="``"
                      labelKey="perihelion.track.framesLabel"
                      wrapperClass="w-full"
                      :min="1"
                      :max="10000"
                      :step="1"
                      :useDefaultSentinel="false"
                    />
                  </div>
                </div>
              </div>

              <div class="tns-card flex flex-col">
                <span class="tns-stat-label mb-2">{{ t('perihelion.track.beforeYouStart') }}</span>
                <button
                  class="flex items-center justify-between gap-3 py-2 cursor-pointer text-left"
                  @click="guiding = !guiding"
                >
                  <div class="flex flex-col gap-0.5 min-w-0 flex-1">
                    <span class="text-sm font-semibold text-content">{{
                      t('perihelion.track.guidingToggleTitle')
                    }}</span>
                    <span class="text-[11px] text-content-muted leading-tight">
                      {{ t('perihelion.track.guidingToggleDescription') }}
                    </span>
                  </div>
                  <span
                    class="relative inline-flex h-[22px] w-10 shrink-0 items-center rounded-full transition-colors"
                    :class="guiding ? 'bg-accent/35' : 'bg-surface-3'"
                  >
                    <span
                      class="inline-block h-[18px] w-[18px] transform rounded-full transition-transform"
                      :class="
                        guiding ? 'translate-x-5 bg-accent' : 'translate-x-0.5 bg-content-muted'
                      "
                    ></span>
                  </span>
                </button>

                <!-- Not collapsed like "Mount Compatibility" below -- missing this one silently
                     mistracks in RA by ~15x for anyone on EQMOD, unlike How This Works/reapply
                     interval, where missing them costs nothing. likelyEqmodMount surfaces a
                     direct suggestion from the connected mount's own driver name rather than
                     relying on the user already knowing to look for this. -->
                <button
                  class="flex items-center justify-between gap-3 py-2 cursor-pointer text-left"
                  @click="onToggleEqmodCorrection"
                >
                  <div class="flex flex-col gap-0.5 min-w-0 flex-1">
                    <span class="text-sm font-semibold text-content">{{
                      t('perihelion.track.eqmodToggleTitle')
                    }}</span>
                    <span class="text-[11px] text-content-muted leading-tight">
                      {{ t('perihelion.track.eqmodToggleDescription') }}
                    </span>
                    <span
                      v-if="likelyEqmodMount && !eqmodRaRateCorrection"
                      class="text-[11px] text-status-warn leading-tight mt-0.5"
                    >
                      {{ t('perihelion.track.eqmodDetectedHint', { name: store.mountInfo.Name }) }}
                    </span>
                  </div>
                  <span
                    class="relative inline-flex h-[22px] w-10 shrink-0 items-center rounded-full transition-colors"
                    :class="eqmodRaRateCorrection ? 'bg-accent/35' : 'bg-surface-3'"
                  >
                    <span
                      class="inline-block h-[18px] w-[18px] transform rounded-full transition-transform"
                      :class="
                        eqmodRaRateCorrection
                          ? 'translate-x-5 bg-accent'
                          : 'translate-x-0.5 bg-content-muted'
                      "
                    ></span>
                  </span>
                </button>

                <button
                  v-if="actionMode === 'quick'"
                  class="flex items-center justify-between gap-3 py-2 cursor-pointer text-left"
                  @click="autoReapply = !autoReapply"
                >
                  <div class="flex flex-col gap-0.5 min-w-0 flex-1">
                    <span class="text-sm font-semibold text-content">{{
                      autoReapplyToggleTitle
                    }}</span>
                    <span class="text-[11px] text-content-muted leading-tight">
                      {{ t('perihelion.track.autoReapplyToggleDescription') }}
                    </span>
                  </div>
                  <span
                    class="relative inline-flex h-[22px] w-10 shrink-0 items-center rounded-full transition-colors"
                    :class="autoReapply ? 'bg-accent/35' : 'bg-surface-3'"
                  >
                    <span
                      class="inline-block h-[18px] w-[18px] transform rounded-full transition-transform"
                      :class="
                        autoReapply ? 'translate-x-5 bg-accent' : 'translate-x-0.5 bg-content-muted'
                      "
                    ></span>
                  </span>
                </button>

                <button
                  v-if="actionMode === 'sequence'"
                  class="flex items-center justify-between gap-3 py-2 cursor-pointer text-left"
                  @click="meridianFlip = !meridianFlip"
                >
                  <div class="flex flex-col gap-0.5 min-w-0 flex-1">
                    <span class="text-sm font-semibold text-content">{{
                      t('perihelion.track.meridianFlipToggleTitle')
                    }}</span>
                    <span class="text-[11px] text-content-muted leading-tight">
                      {{ t('perihelion.track.meridianFlipToggleDescription') }}
                    </span>
                  </div>
                  <span
                    class="relative inline-flex h-[22px] w-10 shrink-0 items-center rounded-full transition-colors"
                    :class="meridianFlip ? 'bg-accent/35' : 'bg-surface-3'"
                  >
                    <span
                      class="inline-block h-[18px] w-[18px] transform rounded-full transition-transform"
                      :class="
                        meridianFlip
                          ? 'translate-x-5 bg-accent'
                          : 'translate-x-0.5 bg-content-muted'
                      "
                    ></span>
                  </span>
                </button>

                <button
                  v-if="actionMode === 'sequence'"
                  class="flex items-center justify-between gap-3 py-2 cursor-pointer text-left"
                  @click="autofocus = !autofocus"
                >
                  <div class="flex flex-col gap-0.5 min-w-0 flex-1">
                    <span class="text-sm font-semibold text-content">{{
                      t('perihelion.track.autofocusToggleTitle')
                    }}</span>
                    <span class="text-[11px] text-content-muted leading-tight">
                      {{ t('perihelion.track.autofocusToggleDescription') }}
                    </span>
                  </div>
                  <span
                    class="relative inline-flex h-[22px] w-10 shrink-0 items-center rounded-full transition-colors"
                    :class="autofocus ? 'bg-accent/35' : 'bg-surface-3'"
                  >
                    <span
                      class="inline-block h-[18px] w-[18px] transform rounded-full transition-transform"
                      :class="
                        autofocus ? 'translate-x-5 bg-accent' : 'translate-x-0.5 bg-content-muted'
                      "
                    ></span>
                  </span>
                </button>
                <div v-if="actionMode === 'sequence' && autofocus" class="pb-1">
                  <span class="block text-[10px] text-content-faint mb-1">{{
                    t('perihelion.track.autofocusEveryLabel')
                  }}</span>
                  <NumberInputPicker
                    v-model="autofocusMinutes"
                    :label="``"
                    labelKey="perihelion.track.autofocusEveryLabel"
                    wrapperClass="w-full"
                    :min="1"
                    :max="600"
                    :step="1"
                    :useDefaultSentinel="false"
                  />
                </div>
              </div>

              <div v-if="actionMode === 'sequence'" class="flex gap-2">
                <button
                  class="tns-btn-primary flex-1"
                  :disabled="actionBusy"
                  @click="onAddToSequence"
                >
                  {{
                    actionBusy ? t('perihelion.track.working') : t('perihelion.track.addToSequence')
                  }}
                </button>
                <button
                  class="shrink-0 min-h-touch min-w-touch flex items-center justify-center rounded-full border border-line-strong text-content-muted hover:bg-surface-2 hover:text-content disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-150"
                  :disabled="actionBusy"
                  :title="t('perihelion.track.downloadSequence')"
                  @click="onDownloadSequence"
                >
                  <ArrowDownTrayIcon class="w-5 h-5" />
                </button>
              </div>
              <div v-if="actionMode === 'quick'" class="flex gap-2">
                <!-- flex-[3]/flex-[2] (not flex-1 each) -- "Slew & Center" plus its gear button
                     needs more room than "Quick Track" alone to fit its own label on one line at
                     typical mobile widths; an even 50/50 split wrapped it to two lines. -->
                <div
                  class="flex-[3] flex items-stretch border border-line-strong rounded-control overflow-hidden"
                >
                  <button
                    class="flex-1 min-h-touch px-3 text-sm font-semibold text-content bg-surface-3 hover:bg-surface-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-surface-3 transition-colors duration-150"
                    :disabled="actionBusy"
                    @click="onSlewAndCenter"
                  >
                    {{
                      actionBusy
                        ? t('perihelion.track.working')
                        : t('perihelion.track.slewAndCenter')
                    }}
                  </button>
                  <button
                    class="px-3 min-w-touch flex items-center justify-center border-l border-line-strong bg-surface-3 hover:bg-surface-2 text-content-muted hover:text-content disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-150"
                    :disabled="actionBusy"
                    :title="t('components.settings.title')"
                    @click="showSlewSettingsModal = true"
                  >
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                      />
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                    </svg>
                  </button>
                </div>
                <button
                  class="tns-btn-secondary flex-[2]"
                  :disabled="actionBusy"
                  @click="onQuickTrack"
                >
                  {{
                    actionBusy ? t('perihelion.track.working') : t('perihelion.track.quickTrack')
                  }}
                </button>
              </div>

              <Modal
                :show="showSlewSettingsModal"
                @close="showSlewSettingsModal = false"
                :zIndex="'z-[60]'"
              >
                <template #header>
                  <h2 class="text-xl font-bold">{{ t('components.settings.title') }}</h2>
                </template>
                <template #body>
                  <div class="space-y-4">
                    <div
                      class="flex items-center justify-between p-3 bg-gray-700/30 rounded-lg border border-gray-600/30"
                    >
                      <div class="flex items-center gap-3">
                        <div class="w-2 h-2 rounded-full bg-cyan-400"></div>
                        <span class="text-sm font-medium">{{
                          t('components.framing.useCenter')
                        }}</span>
                      </div>
                      <div class="ml-6">
                        <toggleButton
                          @click="toggleUseCenter"
                          :status-value="settingsStore.mount.useCenter"
                        />
                      </div>
                    </div>

                    <div
                      class="flex items-center justify-between p-3 bg-gray-700/30 rounded-lg border border-gray-600/30"
                    >
                      <div class="flex items-center gap-3">
                        <div class="w-2 h-2 rounded-full bg-purple-400"></div>
                        <span class="text-sm font-medium">{{
                          t('components.framing.useRotate')
                        }}</span>
                      </div>
                      <div class="ml-6">
                        <toggleButton
                          @click="toggleUseRotate"
                          :status-value="settingsStore.mount.useRotate"
                          :disabled="!store.rotatorInfo.Connected"
                        />
                      </div>
                    </div>

                    <div class="border-t border-gray-600/30 pt-4">
                      <SettingInput
                        labelKey="components.mount.settings.telescope_settle_time"
                        settingKey="TelescopeSettings-SettleTime"
                        :modelValue="store.profileInfo.TelescopeSettings.SettleTime"
                        :max="600"
                      />
                    </div>
                  </div>
                </template>
              </Modal>
              <Modal
                :show="showMountMismatchModal"
                @close="showMountMismatchModal = false"
                :zIndex="'z-[60]'"
              >
                <template #header>
                  <h2 class="text-xl font-bold">{{ t('perihelion.track.mountMismatchTitle') }}</h2>
                </template>
                <template #body>
                  <div v-if="mountMismatchInfo" class="space-y-4 w-full">
                    <p class="text-sm text-content-muted">
                      {{
                        t('perihelion.track.mountMismatchBody', {
                          name: mountMismatchInfo.name,
                          deg: mountMismatchInfo.deg,
                        })
                      }}
                    </p>
                    <div class="flex flex-col gap-2">
                      <button class="tns-btn-primary" @click="onMountMismatchSlewThenTrack">
                        {{ t('perihelion.track.slewThenTrack') }}
                      </button>
                      <button class="tns-btn-secondary" @click="onMountMismatchContinueAnyway">
                        {{ t('perihelion.track.continueAnyway') }}
                      </button>
                      <button class="tns-btn-secondary" @click="showMountMismatchModal = false">
                        {{ t('common.cancel') }}
                      </button>
                    </div>
                  </div>
                </template>
              </Modal>
              <!-- Collapsed by default -- same disclosure pattern as Position & Path's own More
                   Details card. This used to be four always-visible paragraphs permanently
                   taking up space at the bottom of the tab, reading as clutter for anyone past
                   their first few uses. -->
              <div
                class="rounded-chip bg-surface-2/60 border border-line-strong/50 overflow-hidden"
              >
                <button
                  class="flex items-center gap-2 w-full px-3 py-2 text-left cursor-pointer"
                  @click="showHowItWorks = !showHowItWorks"
                >
                  <span class="tns-stat-label flex-1">{{ t('perihelion.track.howItWorks') }}</span>
                  <ChevronUpIcon
                    v-if="showHowItWorks"
                    class="w-4 h-4 shrink-0 text-content-faint"
                  />
                  <ChevronDownIcon v-else class="w-4 h-4 shrink-0 text-content-faint" />
                </button>
                <div v-if="showHowItWorks" class="p-3 pt-0 flex flex-col gap-2">
                  <p class="text-[11px] leading-relaxed text-content-faint">
                    <strong class="text-content-muted">{{
                      t('perihelion.track.addToSequence')
                    }}</strong>
                    {{ t('perihelion.track.addToSequenceDescriptionRest') }}
                  </p>
                  <p class="text-[11px] leading-relaxed text-content-faint">
                    <strong class="text-content-muted">{{
                      t('perihelion.track.downloadSequence')
                    }}</strong>
                    {{ t('perihelion.track.downloadSequenceDescriptionRest') }}
                  </p>
                  <p class="text-[11px] leading-relaxed text-content-faint">
                    <strong class="text-content-muted">{{
                      t('perihelion.track.slewAndCenter')
                    }}</strong>
                    {{ t('perihelion.track.slewAndCenterDescriptionRest') }}
                  </p>
                  <p class="text-[11px] leading-relaxed text-content-faint">
                    <strong class="text-content-muted">{{
                      t('perihelion.track.quickTrack')
                    }}</strong>
                    {{ t('perihelion.track.quickTrackDescriptionRest') }}
                  </p>
                </div>
              </div>
            </div>

            <button v-else class="tns-btn-danger" :disabled="actionBusy" @click="onStop">
              {{ actionBusy ? t('perihelion.track.working') : stopButtonLabel }}
            </button>
            <p
              v-if="trackingMode === 'quick' && autoReapply"
              class="text-[11px] text-content-faint text-center"
            >
              {{ autoReapplyingFooter }}
            </p>

            <p class="text-[11px] leading-relaxed text-content-faint text-center">
              {{ t('perihelion.track.footer') }}
            </p>
          </template>
        </template>

        <!-- ===================== SETTINGS ===================== -->
        <template v-else-if="activeTab === 'settings'">
          <div class="tns-card flex flex-col gap-2">
            <span class="tns-stat-label">{{ t('perihelion.settings.connectionSection') }}</span>
            <span class="text-[11px] text-content-muted leading-tight">
              {{ t('perihelion.settings.apiTokenHint') }}
            </span>
            <input
              v-model="apiTokenInput"
              type="password"
              autocomplete="off"
              class="tns-input w-full text-sm"
              @change="onSaveApiToken"
            />
          </div>

          <div class="tns-card flex flex-col gap-3">
            <span class="tns-stat-label">{{ t('perihelion.settings.trackingSection') }}</span>

            <!-- Duplicated from Track's "Before You Start" -- kept visible there too since
                 missing it mistracks RA ~15x on EQMOD mounts. -->
            <button
              class="flex items-center justify-between gap-3 py-2 cursor-pointer text-left"
              @click="onToggleEqmodCorrection"
            >
              <div class="flex flex-col gap-0.5 min-w-0 flex-1">
                <span class="text-sm font-semibold text-content">{{
                  t('perihelion.track.eqmodToggleTitle')
                }}</span>
                <span class="text-[11px] text-content-muted leading-tight">
                  {{ t('perihelion.track.eqmodToggleDescription') }}
                </span>
                <span
                  v-if="likelyEqmodMount && !eqmodRaRateCorrection"
                  class="text-[11px] text-status-warn leading-tight mt-0.5"
                >
                  {{ t('perihelion.track.eqmodDetectedHint', { name: store.mountInfo.Name }) }}
                </span>
              </div>
              <span
                class="relative inline-flex h-[22px] w-10 shrink-0 items-center rounded-full transition-colors"
                :class="eqmodRaRateCorrection ? 'bg-accent/35' : 'bg-surface-3'"
              >
                <span
                  class="inline-block h-[18px] w-[18px] transform rounded-full transition-transform"
                  :class="
                    eqmodRaRateCorrection
                      ? 'translate-x-5 bg-accent'
                      : 'translate-x-0.5 bg-content-muted'
                  "
                ></span>
              </span>
            </button>

            <div class="flex flex-col gap-1 pt-2 border-t border-line-strong/50">
              <span class="text-sm font-semibold text-content">{{
                t('perihelion.track.reapplyIntervalTitle')
              }}</span>
              <span class="text-[11px] text-content-muted leading-tight">
                {{ t('perihelion.track.reapplyIntervalDescription') }}
              </span>
              <div class="flex items-center gap-2 mt-1">
                <div class="w-40">
                  <NumberInputPicker
                    v-model="reapplyIntervalSecondsInput"
                    :label="``"
                    labelKey="perihelion.track.reapplyIntervalTitle"
                    wrapperClass="w-full"
                    :min="5"
                    :max="7200"
                    :step="1"
                    :useDefaultSentinel="false"
                    @change="onSaveReapplyInterval"
                    @blur="onSaveReapplyInterval"
                  />
                </div>
                <span class="text-xs text-content-muted">{{
                  t('perihelion.track.secondsUnit')
                }}</span>
              </div>
            </div>
          </div>

          <div class="tns-card flex flex-col gap-3">
            <span class="tns-stat-label">{{ t('perihelion.settings.dataSection') }}</span>

            <div class="grid grid-cols-2 gap-3 items-end">
              <div class="flex flex-col gap-1">
                <span class="text-[11px] text-content-muted">{{
                  t('perihelion.settings.cometMagnitudeThreshold')
                }}</span>
                <NumberInputPicker
                  v-model="cometMagnitudeThresholdInput"
                  :label="``"
                  labelKey="perihelion.settings.cometMagnitudeThreshold"
                  wrapperClass="w-full"
                  :min="0"
                  :max="25"
                  :step="0.1"
                  :useDefaultSentinel="false"
                  @change="onSaveDataSettings"
                  @blur="onSaveDataSettings"
                />
              </div>
              <div class="flex flex-col gap-1">
                <span class="text-[11px] text-content-muted">{{
                  t('perihelion.settings.maxComets')
                }}</span>
                <NumberInputPicker
                  v-model="maxCometsInput"
                  :label="``"
                  labelKey="perihelion.settings.maxComets"
                  wrapperClass="w-full"
                  :min="1"
                  :max="200"
                  :step="1"
                  :useDefaultSentinel="false"
                  @change="onSaveDataSettings"
                  @blur="onSaveDataSettings"
                />
              </div>
              <div class="flex flex-col gap-1">
                <span class="text-[11px] text-content-muted">{{
                  t('perihelion.settings.asteroidMagnitudeThreshold')
                }}</span>
                <NumberInputPicker
                  v-model="asteroidMagnitudeThresholdInput"
                  :label="``"
                  labelKey="perihelion.settings.asteroidMagnitudeThreshold"
                  wrapperClass="w-full"
                  :min="0"
                  :max="25"
                  :step="0.1"
                  :useDefaultSentinel="false"
                  @change="onSaveDataSettings"
                  @blur="onSaveDataSettings"
                />
              </div>
              <div class="flex flex-col gap-1">
                <span class="text-[11px] text-content-muted">{{
                  t('perihelion.settings.maxAsteroids')
                }}</span>
                <NumberInputPicker
                  v-model="maxAsteroidsInput"
                  :label="``"
                  labelKey="perihelion.settings.maxAsteroids"
                  wrapperClass="w-full"
                  :min="1"
                  :max="200"
                  :useDefaultSentinel="false"
                  :step="1"
                  @change="onSaveDataSettings"
                  @blur="onSaveDataSettings"
                />
              </div>
            </div>

            <div class="flex flex-col gap-2 pt-2 border-t border-line-strong/50">
              <span class="text-sm font-semibold text-content">{{
                t('perihelion.settings.cometsData')
              }}</span>
              <span v-if="syncStatusLoaded" class="text-[11px] text-content-faint">
                {{
                  t('perihelion.browse.cometCountSynced', {
                    count: cometsCachedCount,
                    status: syncStatusLabel,
                  })
                }}
              </span>
              <div class="flex gap-2">
                <button class="tns-btn-primary flex-1" @click="cometFileInput?.click()">
                  {{ t('perihelion.settings.import') }}
                </button>
                <input
                  ref="cometFileInput"
                  type="file"
                  accept=".txt"
                  class="hidden"
                  @change="onImportComets"
                />
                <button class="tns-btn-secondary flex-1" @click="onExportComets">
                  {{ t('perihelion.settings.export') }}
                </button>
                <button class="tns-btn-danger flex-1" @click="onClearComets">
                  {{ t('perihelion.settings.clear') }}
                </button>
              </div>
            </div>

            <div class="flex flex-col gap-2">
              <span class="text-sm font-semibold text-content">{{
                t('perihelion.settings.asteroidsData')
              }}</span>
              <span v-if="syncStatusLoaded" class="text-[11px] text-content-faint">
                {{
                  t('perihelion.browse.asteroidCountSynced', {
                    count: asteroidsCachedCount,
                    status: asteroidSyncStatusLabel,
                  })
                }}
              </span>
              <div class="flex gap-2">
                <button class="tns-btn-primary flex-1" @click="asteroidFileInput?.click()">
                  {{ t('perihelion.settings.import') }}
                </button>
                <input
                  ref="asteroidFileInput"
                  type="file"
                  accept=".json"
                  class="hidden"
                  @change="onImportAsteroids"
                />
                <button class="tns-btn-secondary flex-1" @click="onExportAsteroids">
                  {{ t('perihelion.settings.export') }}
                </button>
                <button class="tns-btn-danger flex-1" @click="onClearAsteroids">
                  {{ t('perihelion.settings.clear') }}
                </button>
              </div>
            </div>

            <!-- Clear only, no Import/Export -- COBS is a live per-comet observation cache, not
                 a distributable elements dataset, so that story doesn't fit it. Clear still
                 covers "reset a corrupt cache" (Refresh COBS in Browse already covers the
                 common per-comet staleness case with a live re-fetch). -->
            <div class="flex flex-col gap-2 pt-2 border-t border-line-strong/50">
              <span class="text-sm font-semibold text-content">{{
                t('perihelion.settings.cobsData')
              }}</span>
              <span v-if="syncStatusLoaded" class="text-[11px] text-content-faint">
                {{
                  t('perihelion.settings.cobsCountSynced', {
                    count: cobsCachedCount,
                    status: cobsStatusShort,
                  })
                }}
              </span>
              <button class="tns-btn-danger w-auto! self-start px-4" @click="onClearCobs">
                {{ t('perihelion.settings.clear') }}
              </button>
            </div>

            <p v-if="dataSettingsStatus" class="text-xs text-content-muted">
              {{ dataSettingsStatus }}
            </p>
          </div>
        </template>
      </div>

      <!-- Shared across Browse and Position & Path -- a native title tooltip doesn't work on
           touch, so this is a tap-to-open explanation instead, matching the InformationCircleIcon
           + Modal pattern already used elsewhere in the app (e.g. PatternEditorCore.vue). -->
      <Modal
        :show="showObservedMagLegend"
        @close="showObservedMagLegend = false"
        :zIndex="'z-[60]'"
      >
        <template #header>
          <h2 class="text-xl font-bold">{{ t('perihelion.browse.observedLegendTitle') }}</h2>
        </template>
        <template #body>
          <div class="space-y-2 text-sm">
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full bg-status-ok shrink-0"></span>
              <span>{{ t('perihelion.browse.observedLegendBrighter') }}</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full bg-accent shrink-0"></span>
              <span>{{ t('perihelion.browse.observedLegendNormal') }}</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full bg-status-warn shrink-0"></span>
              <span>{{ t('perihelion.browse.observedLegendFainter') }}</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full bg-status-danger shrink-0"></span>
              <span>{{ t('perihelion.browse.observedLegendMuchFainter') }}</span>
            </div>
          </div>
        </template>
      </Modal>

      <Modal
        :show="showMaxExposureLegend"
        @close="showMaxExposureLegend = false"
        :zIndex="'z-[60]'"
      >
        <template #header>
          <h2 class="text-xl font-bold">{{ t('perihelion.position.maxExposureTitle') }}</h2>
        </template>
        <template #body>
          <div class="space-y-3 text-sm">
            <p>{{ t('perihelion.position.maxExposureExplanation') }}</p>
            <p class="text-content-muted">{{ t('perihelion.position.maxExposureCaveat') }}</p>
          </div>
        </template>
      </Modal>

      <Modal :show="showEpochStaleLegend" @close="showEpochStaleLegend = false" :zIndex="'z-[60]'">
        <template #header>
          <h2 class="text-xl font-bold">{{ t('perihelion.browse.epochStaleLegendTitle') }}</h2>
        </template>
        <template #body>
          <div class="space-y-3 text-sm">
            <p>{{ t('perihelion.browse.epochStaleLegendExplanation') }}</p>
            <p class="text-content-muted">{{ t('perihelion.browse.epochStaleLegendCaveat') }}</p>
          </div>
        </template>
      </Modal>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch, h } from 'vue';
import { useI18n } from 'vue-i18n';
import { useToastStore } from '@/store/toastStore';
import { storeToRefs } from 'pinia';
import SubNav from '@/components/SubNav.vue';
import { apiStore } from '@/store/store';
import apiService from '@/services/apiService';
import { isBackendRefusal } from '@/utils/backendErrors';
import { raDecToAltAz, wait } from '@/utils/utils';
import { timeSync } from '@/utils/timeSync';
import { useBackgroundAwarePolling } from '@/utils/appLifecycle';
import { equatorialToAltAz, getSunAltitudeDeg, angularSeparationDeg } from '@/utils/astronomy';
import { fetchBrowseObjects, refreshCobs } from '../utils/fetchBrowseObjects';
import { fetchPath } from '../utils/fetchPath';
import { fetchRate } from '../utils/fetchRate';
import { fetchSyncStatus, syncComets, syncAsteroids } from '../utils/syncComets';
import { fetchSettings, saveSettings } from '../utils/fetchSettings';
import {
  importComets,
  importAsteroids,
  exportComets,
  exportAsteroids,
  clearComets,
  clearAsteroids,
  clearCobs,
} from '../utils/fetchImportExport';
import { fetchCometActivity } from '../utils/fetchCometActivity';
import { addTargetToSequence } from '../utils/addTargetToSequence';
import { buildPerihelionSequence } from '../utils/buildPerihelionSequence';
import { startQuickTrack, stopQuickTrack } from '../utils/quickTrack';
import { fetchQuickTrackStatus } from '../utils/fetchQuickTrackStatus';
import { getPerihelionToken, setPerihelionToken } from '../utils/perihelionAuth';
import { attemptPairing } from '../utils/perihelionPairing';
import { downloadBlob } from '@/utils/blobDownloader';
import { usePerihelionStore } from '../store/perihelionStore';
import { useFramingStore } from '@/store/framingStore';
import { useSettingsStore } from '@/store/settingsStore';
import OrbitalPathChart from '../components/OrbitalPathChart.vue';
import FramingOffsetView from '../components/FramingOffsetView.vue';
import PerihelionAbout from '../components/PerihelionAbout.vue';
import SkyChart from '@/components/framing/SkyChart.vue';
// Same Center/Rotate toggle + settle-time modal as ButtonSlewCenterRotate.vue's own gear icon
// (the app-wide Slew & Center control) -- reusing the pieces rather than that whole component,
// since it calls framingStore.slewAndCenterRotate() which only console.errors on failure; this
// view's own onSlewAndCenter() keeps calling apiService.slewAndCenter() directly so a
// failure still surfaces in actionStatus like every other Track-tab action here.
import Modal from '@/components/helpers/Modal.vue';
import toggleButton from '@/components/helpers/toggleButton.vue';
import SettingInput from '@/components/helpers/settings/UpdateProfileNumber.vue';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import {
  EyeIcon,
  InformationCircleIcon,
  CheckCircleIcon,
  ArrowDownTrayIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ExclamationTriangleIcon,
  XMarkIcon,
} from '@heroicons/vue/24/outline';

// Matches OryxAstro's own comet category glyph (AstroCategoryIcon.vue) exactly -- same
// tapered-tail-into-glowing-coma shape, not an independent redesign. That component uses
// stop-color="currentColor" resolved from the CSS `color` property, but this file's icons set
// an explicit stroke="#hex" instead (see AsteroidIcon below) rather than relying on inherited
// `color` -- so the hex is baked directly into the gradient stops here instead of copying
// currentColor verbatim, which would have silently resolved to whatever text color happens to
// be inherited rather than violet. `id` must be unique per rendered instance (a comet's own
// list-row id works well) since two instances sharing one gradient id is invalid SVG, same
// concern OryxAstro's own component solves with Vue's useId().
const CometIcon = {
  props: { size: { type: Number, default: 16 }, id: { type: String, default: 'default' } },
  render() {
    const uid = this.id;
    return h(
      'svg',
      {
        width: this.size,
        height: this.size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: '#a78bfa',
        'stroke-width': 2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      [
        h('defs', {}, [
          h(
            'linearGradient',
            {
              id: `comet-tail-${uid}`,
              x1: 17,
              y1: 7,
              x2: 4,
              y2: 17,
              gradientUnits: 'userSpaceOnUse',
            },
            [
              h('stop', { offset: '0%', 'stop-color': '#a78bfa', 'stop-opacity': '0.9' }),
              h('stop', { offset: '100%', 'stop-color': '#a78bfa', 'stop-opacity': '0' }),
            ]
          ),
          h('radialGradient', { id: `comet-coma-${uid}` }, [
            h('stop', { offset: '0%', 'stop-color': '#a78bfa', 'stop-opacity': '1' }),
            h('stop', { offset: '100%', 'stop-color': '#a78bfa', 'stop-opacity': '0' }),
          ]),
        ]),
        h('path', {
          stroke: `url(#comet-tail-${uid})`,
          d: 'M17 7 C13 11, 8 14, 4 16.5',
          'stroke-width': 4.5,
        }),
        h('circle', { cx: 17, cy: 7, r: 6, fill: `url(#comet-coma-${uid})`, stroke: 'none' }),
        h('circle', { cx: 17, cy: 7, r: 2.5, fill: '#a78bfa', stroke: 'none' }),
      ]
    );
  },
};
const AsteroidIcon = {
  props: { size: { type: Number, default: 16 } },
  render() {
    return h(
      'svg',
      {
        width: this.size,
        height: this.size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: '#8fa3bf',
        'stroke-width': 1.8,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      [h('path', { d: 'M9 3.5l6 1.3 4 4.6-1 6.4-5.2 4.7-6.4-1.6L4 13z' })]
    );
  },
};

const { t } = useI18n();
const toastStore = useToastStore();
const store = apiStore();
const framingStore = useFramingStore();
const perihelionStore = usePerihelionStore();
const settingsStore = useSettingsStore();
const showSlewSettingsModal = ref(false);
// Persisted across leaving/re-entering this tab (see perihelionStore.js's own doc comment for
// why plain local refs don't survive that) -- everything else below stays a local ref, since
// it's either re-fetched cheaply (objects, path) or purely transient UI feedback (actionStatus,
// actionBusy).
const {
  activeTab,
  selectedId,
  filter,
  sortMode,
  searchQuery,
  exposureFilter,
  exposureSeconds,
  frameCount,
  guiding,
  meridianFlip,
  autofocus,
  autofocusMinutes,
  autoReapply,
  trackingMode,
  actionMode,
  framingOffset,
  pluginInstalled,
  apiUnauthorized,
} = storeToRefs(perihelionStore);

// Persisted on the plugin side via PluginOptionsAccessor, reachable here since PINS has no
// settings UI of its own.
const eqmodRaRateCorrection = ref(false);
const reapplyIntervalSeconds = ref(900);
const reapplyIntervalSecondsInput = ref(900);

// Always seconds -- matches the Windows Options page, no minutes conversion.
const autoReapplyToggleTitle = computed(() =>
  t('perihelion.track.autoReapplyToggleTitleSeconds', { seconds: reapplyIntervalSeconds.value })
);
const autoReapplyingFooter = computed(() =>
  t('perihelion.track.autoReapplyingFooterSeconds', { seconds: reapplyIntervalSeconds.value })
);

// EQMOD's driver name contains "EQMOD" (e.g. "EQMOD ASCOM HEQ5/6") -- checked across
// Name/Description/DriverInfo since which field carries it varies by ASCOM/INDI bridge.
const likelyEqmodMount = computed(() => {
  const info = store.mountInfo;
  if (!info?.Connected) return false;
  const haystack = `${info.Name ?? ''} ${info.Description ?? ''} ${info.DriverInfo ?? ''}`;
  return /eqmod/i.test(haystack);
});

const apiTokenInput = ref(getPerihelionToken());

async function onSaveApiToken() {
  setPerihelionToken(apiTokenInput.value);
  await checkPluginInstalled();
}

const cometMagnitudeThresholdInput = ref(16);
const maxCometsInput = ref(30);
const asteroidMagnitudeThresholdInput = ref(9);
const maxAsteroidsInput = ref(30);

async function loadMountSettings() {
  try {
    const settings = await fetchSettings();
    eqmodRaRateCorrection.value = settings.eqmodRaRateCorrection;
    reapplyIntervalSeconds.value = settings.quickTrackReapplyIntervalSeconds;
    reapplyIntervalSecondsInput.value = settings.quickTrackReapplyIntervalSeconds;
    cometMagnitudeThresholdInput.value = settings.cometMagnitudeThreshold;
    maxCometsInput.value = settings.maxComets;
    asteroidMagnitudeThresholdInput.value = settings.asteroidMagnitudeThreshold;
    maxAsteroidsInput.value = settings.maxAsteroids;
  } catch {
    // Keep the defaults -- don't block the rest of the panel over one failed fetch.
  }
}

async function onToggleEqmodCorrection() {
  const next = !eqmodRaRateCorrection.value;
  eqmodRaRateCorrection.value = next; // optimistic -- plain on/off, not worth a spinner
  const ok = await saveSettings({ eqmodRaRateCorrection: next });
  if (!ok) eqmodRaRateCorrection.value = !next; // revert on failure
}

async function onSaveReapplyInterval() {
  // 5s floor matches the backend's own minimum.
  const seconds = Math.max(5, Math.round(reapplyIntervalSecondsInput.value) || 900);
  reapplyIntervalSecondsInput.value = seconds;
  const ok = await saveSettings({ quickTrackReapplyIntervalSeconds: seconds });
  if (ok) reapplyIntervalSeconds.value = seconds;
  else reapplyIntervalSecondsInput.value = reapplyIntervalSeconds.value; // revert on failure
}

const dataSettingsStatus = ref('');

async function onSaveDataSettings() {
  // Resolve fallbacks into the inputs themselves, not just the save payload -- otherwise a
  // cleared field keeps showing empty/0 until the component remounts and re-fetches settings,
  // even though the backend already has the correct default.
  cometMagnitudeThresholdInput.value = cometMagnitudeThresholdInput.value || 16;
  maxCometsInput.value = Math.max(1, Math.round(maxCometsInput.value) || 30);
  asteroidMagnitudeThresholdInput.value = asteroidMagnitudeThresholdInput.value || 9;
  maxAsteroidsInput.value = Math.max(1, Math.round(maxAsteroidsInput.value) || 30);

  const ok = await saveSettings({
    cometMagnitudeThreshold: cometMagnitudeThresholdInput.value,
    maxComets: maxCometsInput.value,
    asteroidMagnitudeThreshold: asteroidMagnitudeThresholdInput.value,
    maxAsteroids: maxAsteroidsInput.value,
  });
  dataSettingsStatus.value = ok
    ? t('perihelion.settings.saved')
    : t('perihelion.settings.saveFailed');
}

const cometFileInput = ref(null);
const asteroidFileInput = ref(null);

async function onImportComets(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  const result = await importComets(await file.text());
  dataSettingsStatus.value = result.ok
    ? t('perihelion.settings.importedComets', { count: result.count })
    : result.message;
  if (result.ok) {
    loadObjects();
    loadSyncStatus();
  }
}

async function onImportAsteroids(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  const result = await importAsteroids(await file.text());
  dataSettingsStatus.value = result.ok
    ? t('perihelion.settings.importedAsteroids', { count: result.count })
    : result.message;
  if (result.ok) {
    loadObjects();
    loadSyncStatus();
  }
}

async function onExportComets() {
  const result = await exportComets();
  if (!result.ok) {
    dataSettingsStatus.value = result.message;
    return;
  }
  if (!result.text) {
    dataSettingsStatus.value = t('perihelion.settings.nothingToExport');
    return;
  }
  const blob = new Blob([result.text], { type: 'text/plain' });
  await downloadBlob(blob, 'CometEls.txt', { fallbackFilename: 'CometEls.txt' });
}

async function onExportAsteroids() {
  const result = await exportAsteroids();
  if (!result.ok) {
    dataSettingsStatus.value = result.message;
    return;
  }
  if (!result.text) {
    dataSettingsStatus.value = t('perihelion.settings.nothingToExport');
    return;
  }
  const blob = new Blob([result.text], { type: 'application/json' });
  await downloadBlob(blob, 'perihelion-asteroid-elements.json', {
    fallbackFilename: 'perihelion-asteroid-elements.json',
  });
}

function confirmClear(messageKey) {
  return toastStore.showConfirmation(
    t('common.confirm'),
    t(messageKey),
    t('common.delete'),
    t('common.cancel')
  );
}

async function onClearComets() {
  if (!(await confirmClear('perihelion.settings.confirmClearComets'))) return;
  const result = await clearComets();
  dataSettingsStatus.value = result.message;
  if (result.ok) {
    // Not loadObjects() -- GET /objects auto-refetches live data for whichever cache is
    // currently empty (by design, for the normal case), which would immediately undo the
    // clear. Remove this type's rows from the already-loaded list locally instead.
    objects.value = objects.value.filter((o) => o.objectType !== 'Comet');
    loadSyncStatus();
  }
}

async function onClearAsteroids() {
  if (!(await confirmClear('perihelion.settings.confirmClearAsteroids'))) return;
  const result = await clearAsteroids();
  dataSettingsStatus.value = result.message;
  if (result.ok) {
    objects.value = objects.value.filter((o) => o.objectType !== 'Asteroid');
    loadSyncStatus();
  }
}

async function onClearCobs() {
  if (!(await confirmClear('perihelion.settings.confirmClearCobs'))) return;
  const result = await clearCobs();
  dataSettingsStatus.value = result.message;
  if (result.ok) {
    // Null the badges locally rather than refetching -- same reasoning as Clear
    // Comets/Asteroids: a refetch would immediately repopulate what was just cleared.
    for (const o of objects.value) {
      o.observedMagnitude = null;
      o.observedAverageMagnitude = null;
    }
    loadSyncStatus();
  }
}

// Perihelion's own backend is a separate standalone HTTP server, not something ninaAPI knows
// about -- GET /status happens to already exist (it also backs the Live Status card), so it
// doubles as the simplest possible "is this actually installed and reachable" probe: any
// response at all (even Active: false, meaning nothing is currently tracking) proves the server
// exists; a network failure means it doesn't, same as nightsummaryStore.js's own
// checkPluginStatus() treats a thrown request as "not installed".
async function checkPluginInstalled() {
  try {
    await fetchQuickTrackStatus();
    pluginInstalled.value = true;
    apiUnauthorized.value = false;
  } catch (error) {
    if (error?.response?.status === 401) {
      // The server answered -- it's installed, just rejecting this request's token.
      pluginInstalled.value = true;
      apiUnauthorized.value = true;
    } else {
      pluginInstalled.value = false;
      apiUnauthorized.value = false;
    }
  }
}

// computed, not a plain array -- SubNav renders item.name directly with no i18n resolution of
// its own, so this has to stay reactive to a locale switch itself.
const tabItems = computed(() => [
  { name: t('perihelion.tabs.browse'), value: 'browse' },
  { name: t('perihelion.tabs.position'), value: 'position' },
  { name: t('perihelion.tabs.track'), value: 'track' },
  { name: t('perihelion.tabs.settings'), value: 'settings' },
]);

// --- Browse ---
const objects = ref([]);
const objectsLoading = ref(false);
const objectsError = ref(null);
// Stores the key, not the resolved string -- t(f.labelKey) is called in the template itself
// (unlike SubNav's tabItems, which bakes the resolved string into the array and so needs that
// array to be a computed instead), so a plain array here already reacts to a locale switch.
const filterOptions = [
  { labelKey: 'perihelion.browse.filterAll', value: 'all' },
  { labelKey: 'perihelion.browse.filterComets', value: 'Comet' },
  { labelKey: 'perihelion.browse.filterAsteroids', value: 'Asteroid' },
];

async function loadObjects() {
  objectsLoading.value = true;
  objectsError.value = null;
  try {
    objects.value = await fetchBrowseObjects();
    fillCobsInBackground();
  } catch (error) {
    objectsError.value = error?.message ?? 'Could not load objects from Perihelion';
  } finally {
    objectsLoading.value = false;
  }
}

// Waiting on COBS before the Browse list could render at all was felt as "the page is slow"
// even when the per-comet cache was warm, and much worse cold (14-16s measured for 14 comets).
// /objects now returns predicted-magnitude-only data instantly (see
// OrbitalTracking.ListBrowseObjectsAsync's own includeCobs doc comment); this
// fills in observed-brightness badges afterward, one comet at a time, mutating the same
// reactive objects already in objects.value so each badge just pops in as its own request
// resolves rather than blocking the whole list. cobsFillToken guards against a stale sweep (from
// a previous loadObjects()/tab switch) writing into whatever's currently displayed after a newer
// load has already replaced objects.value with a new array.
let cobsFillToken = 0;
async function fillCobsInBackground() {
  const token = ++cobsFillToken;
  const comets = objects.value.filter((o) => o.objectType === 'Comet');
  const concurrency = 6;
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < comets.length) {
      if (cobsFillToken !== token) return;
      const comet = comets[nextIndex++];
      try {
        const activity = await fetchCometActivity(comet.name);
        if (cobsFillToken !== token) return;
        if (activity.available) {
          comet.observedMagnitude = activity.mostRecentMagnitude;
          comet.observedAverageMagnitude = activity.recentAverageMagnitude;
        }
      } catch {
        // Leave predicted-only -- same "no cross-check available" fallback as before.
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
}
// --- Comet/asteroid data sync (on-disk caches on the plugin side, see CometOrbits.cs and
// AsteroidOrbits.cs) ---
const cometsLastSyncedUtc = ref(null);
const asteroidsLastSyncedUtc = ref(null);
const cobsLastRefreshedUtc = ref(null);
const cometsCachedCount = ref(0);
const asteroidsCachedCount = ref(0);
const cobsCachedCount = ref(0);
const syncStatusLoaded = ref(false);
const syncing = ref(false);
const syncMessage = ref(null);
const syncingAsteroids = ref(false);
const asteroidSyncMessage = ref(null);

async function loadSyncStatus() {
  try {
    const status = await fetchSyncStatus();
    cometsLastSyncedUtc.value = status.cometsLastSyncedUtc;
    asteroidsLastSyncedUtc.value = status.asteroidsLastSyncedUtc;
    cobsLastRefreshedUtc.value = status.cobsLastRefreshedUtc;
    cometsCachedCount.value = status.cometsCachedCount;
    asteroidsCachedCount.value = status.asteroidsCachedCount;
    cobsCachedCount.value = status.cobsCachedCount;
  } catch {
    // Not worth surfacing an error just for the status line -- the Sync Now/Refresh COBS
    // buttons and any comet-fetch error elsewhere in the panel already cover the cases that
    // actually matter.
  } finally {
    // Without this, the pre-fetch null defaults render as "never synced" even when sync
    // history exists.
    syncStatusLoaded.value = true;
  }
}

// A plain browser refresh (not just leaving/re-entering the tab within
// the app, which perihelionStore's own trackingMode already survives fine) wiped the whole
// Pinia store back to its initial state, including trackingMode -- so a genuinely still-running
// Quick Track session (the backend timer keeps going regardless of any browser tab, by design)
// looked completely stopped after a reload even though the mount was still being driven. The
// backend's own GET /status is already the authoritative source of truth for this; the frontend
// just never checked it on load. Looks up the tracked object by name in the just-loaded list so
// selectedId/currentAltitude line up too, not just the bare "Quick Tracking" label -- and jumps
// straight to the Track tab, since that's what a "wait, is this still running?" reload wants.
async function restoreActiveQuickTrackSession() {
  try {
    const status = await fetchQuickTrackStatus();
    if (!status.active) return;
    const match = objects.value.find((o) => o.name === status.targetName);
    if (match) selectedId.value = match.id;
    trackingMode.value = 'quick';
    // So the mode selector already reads "Quick Track" (rather than whatever was last
    // selected before a page reload) once trackingMode reverts to idle after Stop.
    actionMode.value = 'quick';
    activeTab.value = 'track';
  } catch {
    // No worse than before this fix existed -- Quick Track just won't visibly restore itself
    // this one time, same as every reload used to behave.
  }
}

// checkPluginInstalled() has to resolve first -- a single combined onMounted rather than two
// separate ones, since otherwise loadObjects/loadSyncStatus could fire (and needlessly fail)
// before pluginInstalled is known, or run right alongside the "not detected" check instead of
// being skipped by it.
onMounted(async () => {
  await attemptPairing();
  // apiTokenInput was seeded at setup time, before pairing could have stored anything --
  // re-read it now so a freshly-paired token actually shows up in Settings.
  apiTokenInput.value = getPerihelionToken();
  await checkPluginInstalled();
  if (pluginInstalled.value && !apiUnauthorized.value) {
    await loadObjects();
    loadSyncStatus();
    loadMountSettings();
    await restoreActiveQuickTrackSession();
  }
  updatePositionDerivedState();
  positionDerivedStateHandle = setInterval(updatePositionDerivedState, 60000);
});

const syncStatusLabel = computed(() =>
  cometsLastSyncedUtc.value
    ? t('perihelion.browse.syncedAgo', { when: relativeTime(cometsLastSyncedUtc.value) })
    : t('perihelion.browse.neverSynced')
);

const cobsStatusLabel = computed(() =>
  cobsLastRefreshedUtc.value
    ? t('perihelion.browse.cobsRefreshedAgo', { when: relativeTime(cobsLastRefreshedUtc.value) })
    : t('perihelion.browse.cobsNeverRefreshed')
);

// Same underlying timestamp as cobsStatusLabel, but without "COBS" baked into the string --
// used under a "COBS" section header in Settings, where repeating the label would be redundant.
const cobsStatusShort = computed(() =>
  cobsLastRefreshedUtc.value
    ? t('perihelion.settings.refreshedAgo', { when: relativeTime(cobsLastRefreshedUtc.value) })
    : t('perihelion.settings.neverRefreshed')
);

async function onSyncComets() {
  syncing.value = true;
  syncMessage.value = null;
  const result = await syncComets();
  syncMessage.value = { ok: result.ok, text: result.message };
  syncing.value = false;
  if (result.ok) {
    await loadObjects();
    // loadSyncStatus() re-reads CachedCount from the backend -- the sync response itself
    // doesn't include a count, only a timestamp, so this is the only way the Settings tab's
    // "N comets cached" text actually reflects what just synced.
    loadSyncStatus();
  }
}

const asteroidSyncStatusLabel = computed(() =>
  asteroidsLastSyncedUtc.value
    ? t('perihelion.browse.syncedAgo', { when: relativeTime(asteroidsLastSyncedUtc.value) })
    : t('perihelion.browse.neverSynced')
);

async function onSyncAsteroids() {
  syncingAsteroids.value = true;
  asteroidSyncMessage.value = null;
  const result = await syncAsteroids();
  asteroidSyncMessage.value = { ok: result.ok, text: result.message };
  syncingAsteroids.value = false;
  if (result.ok) {
    await loadObjects();
    loadSyncStatus();
  }
}

// "Sync Now" under the combined "All" filter -- syncs both data sources together rather than
// only comets, which is what the single onSyncComets button used to do here silently.
const syncingAll = ref(false);
const allSyncMessage = ref(null);

async function onSyncAll() {
  syncingAll.value = true;
  allSyncMessage.value = null;
  const [cometResult, asteroidResult] = await Promise.all([syncComets(), syncAsteroids()]);
  const ok = cometResult.ok && asteroidResult.ok;
  allSyncMessage.value = {
    ok,
    text: ok
      ? t('perihelion.browse.allSynced')
      : [
          cometResult.ok ? null : cometResult.message,
          asteroidResult.ok ? null : asteroidResult.message,
        ]
          .filter(Boolean)
          .join(' · '),
  };
  syncingAll.value = false;
  if (cometResult.ok || asteroidResult.ok) {
    await loadObjects();
    loadSyncStatus();
  }
}

// --- COBS refresh -- deliberately separate from Sync Now (comet elements), see
// fetchBrowseObjects.js's own refreshCobs() doc comment for why. Replaces objects.value
// directly from the response rather than re-calling loadObjects(), since the plugin already
// returns the full, freshly-refreshed list -- no need for a second round trip.
const refreshingCobs = ref(false);
const cobsRefreshMessage = ref(null);

async function onRefreshCobs() {
  refreshingCobs.value = true;
  cobsRefreshMessage.value = null;
  // Invalidate any in-flight ambient background fill (fillCobsInBackground) -- its per-comet
  // requests are for the OLD cache state and could otherwise land after this explicit refresh
  // and stomp its fresher results with stale ones.
  cobsFillToken++;
  try {
    objects.value = await refreshCobs();
    cobsRefreshMessage.value = { ok: true, text: t('perihelion.browse.cobsRefreshed') };
    await loadSyncStatus();
  } catch (error) {
    cobsRefreshMessage.value = {
      ok: false,
      text: error?.message ?? t('perihelion.status.syncFailed'),
    };
  } finally {
    refreshingCobs.value = false;
  }
}

// A 1+ magnitude gap between predicted and observed is exactly the "predicted model doesn't
// know about an outburst" case this badge exists to surface (10P/Tempel and 220P/McNaught
// are verified examples several magnitudes off) -- flagged in the warning color rather
// than the same quiet accent used when the two roughly agree, so a genuinely surprising comet
// stands out in the list without needing to open it first.
const showObservedMagLegend = ref(false);
const showMaxExposureLegend = ref(false);
const showEpochStaleLegend = ref(false);

// Collapsed by default -- Alt/Az, Sun/Earth distance, elongation, constellation, and perihelion
// date are facts someone might want, but stacking them onto an already-busy tab as
// permanently-visible rows was worse than tucking them behind one disclosure.
const showMoreDetails = ref(false);

// Collapsed by default, same reasoning as showMoreDetails above -- what each Track tab button
// actually does is worth explaining, but not as four paragraphs permanently sitting below them
// on every visit.
const showHowItWorks = ref(false);

// Magnitude is a reverse scale (lower number = brighter), so "observed differs from predicted"
// isn't one kind of surprise -- it's two opposite ones. Brighter-than-predicted (diff very
// negative) is a genuinely exciting outburst, worth flagging as good news, not a warning;
// fainter-than-predicted (diff positive) means the comet is underperforming the model, which is
// the "something to be aware of" direction amber/red are actually for. 10P/Tempel's own case
// (predicted 13.3, observed 7.9, diff -5.4) should read as a bright-green highlight, not amber.
// Shared by the Browse list badge and the Position & Path card's Latest/Avg values, each of
// which compares its own observed number against the same predicted magnitude independently --
// Latest and Avg can legitimately land in different tiers.
function magDiffTier(predictedMag, observedMag) {
  if (predictedMag == null || observedMag == null) return 'accent';
  const diff = observedMag - predictedMag; // negative = brighter than predicted
  if (diff <= -1) return 'ok';
  if (diff >= 3) return 'danger';
  if (diff >= 1) return 'warn';
  return 'accent';
}
// Full literal class strings per tier -- NOT built via template-literal interpolation (e.g.
// `bg-status-${tier}/10`), which Tailwind's JIT scanner can't see since it only picks up
// complete, literal class names actually present in the source, not runtime-assembled ones.
const PILL_CLASS_BY_TIER = {
  accent: 'bg-accent/10 border-accent/30 text-accent',
  ok: 'bg-status-ok/10 border-status-ok/40 text-status-ok',
  warn: 'bg-status-warn/10 border-status-warn/40 text-status-warn',
  danger: 'bg-status-danger/10 border-status-danger/40 text-status-danger',
};
const TEXT_CLASS_BY_TIER = {
  accent: 'text-accent',
  ok: 'text-status-ok',
  warn: 'text-status-warn',
  danger: 'text-status-danger',
};
// Full pill styling for the Browse list's compact badge.
function magDiffColorClass(predictedMag, observedMag) {
  return PILL_CLASS_BY_TIER[magDiffTier(predictedMag, observedMag)];
}
// Plain text color for the Position & Path card's inline Latest/Avg values (no pill there).
function magDiffTextClass(predictedMag, observedMag) {
  return TEXT_CLASS_BY_TIER[magDiffTier(predictedMag, observedMag)];
}

// Below horizon or very low (under the atmosphere/local-obstruction danger zone) -> red; a
// usable but not great altitude -> amber; comfortably clear of the horizon -> green. 15deg
// matches the altitude limit amateur setups commonly use as a cutoff for atmospheric extinction
// and local obstructions (trees, buildings); 30deg is a common "comfortably imageable" line.
// Both are reasonable defaults, not a value read from the profile's own horizon settings.
function altitudeColorClass(altitudeDeg) {
  if (altitudeDeg < 15) return TEXT_CLASS_BY_TIER.danger;
  if (altitudeDeg < 30) return TEXT_CLASS_BY_TIER.warn;
  return TEXT_CLASS_BY_TIER.ok;
}

// A genuine gap: Quick Track just applies a tracking RATE, it never slews -- if the mount is
// actually pointed somewhere else entirely (Slew & Center skipped, a bad sync, GoTo to the
// wrong thing), the session runs "successfully" the whole time while silently tracking empty
// sky at the correct rate for the wrong patch. 2deg is comfortably larger than any imaging FOV or
// normal pointing-model residual, so it only fires when the mount clearly isn't on this target
// at all, not for ordinary plate-solve-scale error.
const MOUNT_MISMATCH_THRESHOLD_DEG = 2;

function sortObjects(list) {
  const arr = [...list];
  if (sortMode.value === 'name') {
    arr.sort((a, b) => a.name.localeCompare(b.name));
  } else {
    // Nulls (no magnitude available) sort last regardless of direction.
    arr.sort((a, b) => {
      if (a.magnitude == null) return b.magnitude == null ? 0 : 1;
      if (b.magnitude == null) return -1;
      return a.magnitude - b.magnitude;
    });
  }
  return arr;
}

const filteredObjects = computed(() => {
  let list = objects.value;
  if (filter.value !== 'all') list = list.filter((o) => o.objectType === filter.value);
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.trim().toLowerCase();
    list = list.filter((o) => o.name.toLowerCase().includes(q));
  }
  // On the combined "all" view, comets are grouped before asteroids rather than interleaved by
  // raw magnitude -- a comet's magnitude is a TOTAL brightness over its whole diffuse coma, not
  // a point source the way an asteroid's is, so a straight numeric sort across both overstates
  // how directly comparable they really are. Grouping avoids that false precision, and comets
  // first also matches that most people using this panel are after comets specifically.
  if (filter.value === 'all') {
    return [
      ...sortObjects(list.filter((o) => o.objectType === 'Comet')),
      ...sortObjects(list.filter((o) => o.objectType === 'Asteroid')),
    ];
  }
  return sortObjects(list);
});

const cometCount = computed(() => objects.value.filter((o) => o.objectType === 'Comet').length);
const asteroidCount = computed(
  () => objects.value.filter((o) => o.objectType === 'Asteroid').length
);

const selected = computed(() => objects.value.find((o) => o.id === selectedId.value) ?? null);

function formatRaHours(raHours) {
  const h = Math.floor(raHours);
  const m = (raHours - h) * 60;
  return `${h}h ${m.toFixed(1)}m`;
}
function formatDecDeg(decDeg) {
  const sign = decDeg < 0 ? '-' : '+';
  const abs = Math.abs(decDeg);
  const d = Math.floor(abs);
  const m = (abs - d) * 60;
  return `${sign}${d}° ${m.toFixed(0)}′`;
}

// Absolute, not relative (relativeTime() below reads oddly for a date that can be months in the
// future or the past for a long-period comet) -- yyyy-MM-dd, same convention the 10-Night Path
// chart's own date labels already use.
function formatPerihelionDate(date) {
  return date.toISOString().slice(0, 10);
}

/** "3h ago" / "just now" -- shared by the comet-sync status line and the COBS activity note. */
function relativeTime(date) {
  const seconds = (Date.now() - date.getTime()) / 1000;
  if (seconds < 60) return t('perihelion.relativeTime.justNow');
  if (seconds < 3600)
    return t('perihelion.relativeTime.minutesAgo', { n: Math.floor(seconds / 60) });
  if (seconds < 86400)
    return t('perihelion.relativeTime.hoursAgo', { n: Math.floor(seconds / 3600) });
  return t('perihelion.relativeTime.daysAgo', { n: Math.floor(seconds / 86400) });
}

// --- Position & Path ---
const hasLocation = computed(() => {
  const s = store.profileInfo?.AstrometrySettings;
  return s?.Latitude != null && s?.Longitude != null;
});
const altAz = computed(() => {
  if (!selected.value || !hasLocation.value) return null;
  const s = store.profileInfo.AstrometrySettings;
  // raDecToAltAz (src/utils/utils.js) expects RA in degrees; Perihelion returns decimal hours.
  return raDecToAltAz(selected.value.raHours * 15, selected.value.decDeg, s.Latitude, s.Longitude);
});
// Whether it's currently astronomically dark (sun below -18deg) at the configured site --
// its own independent, always-running check rather than depending on SkyChart, since that
// component only exists while the Position & Path tab is mounted (v-if/v-else-if between tabs)
// and would go stale the moment the user switches to Track for a long Quick Track session.
// null until the first tick or if location is unknown.
const isCurrentlyDark = ref(null);
// { altitude, label } | null -- "currently low" and "climbing to a good altitude tonight"
// aren't indistinguishable in the same red/amber badge without this.
const tonightsPeakAltitude = ref(null);
// { circumpolar, neverRises, rise, set } | null.
const riseSetInfo = ref(null);
let positionDerivedStateHandle = null;

// Observatory apps (and SkyChart's own pre-rewrite peakAltitudePoint/riseSetPoint, which
// this ports from -- see PR description for why SkyChart itself no longer exposes these as
// emits) need a rolling 24h-from-now window here, not the chart's own fixed display range: a
// window anchored to a fixed clock time can straddle last night's already-over dark period, or
// fail to reach deep enough into the coming night depending what time of day "now" happens to
// be, and either way ends up reporting a peak/rise-set that isn't actually the next one.
const SEARCH_STEPS = 96; // 24h from now, in 15-minute steps
const SEARCH_STEP_MS = 15 * 60 * 1000;

function timeLabel(date) {
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}

// Constrained to astronomical night (sun below -18deg) and genuinely above the horizon -- a
// "peak" reached at noon isn't reachable at all. Returns null if nothing in the window
// qualifies (never rises during any dark period in range, or there's no astronomical night at
// all in this +/-24h span, e.g. far-north summer).
function computeTonightsPeak(now, raDeg, decDeg, latDeg, lonDeg) {
  let best = null;
  for (let i = 0; i <= SEARCH_STEPS; i++) {
    const time = new Date(now.getTime() + i * SEARCH_STEP_MS);
    if (getSunAltitudeDeg(time, latDeg, lonDeg) >= -18) continue;
    const altDeg = equatorialToAltAz(raDeg, decDeg, time, latDeg, lonDeg).altDeg;
    if (altDeg < 0) continue;
    if (!best || altDeg > best.altitude) {
      best = { altitude: altDeg, label: timeLabel(time) };
    }
  }
  return best;
}

// Circumpolar/never-rises are reported explicitly rather than as null rise+set, since "no
// crossing found" is ambiguous between those two very different cases otherwise.
// Already-above-horizon deliberately doesn't look for the rise that already happened -- only
// the next set -- rather than chasing a second rise later in the same 24h window, which would
// be more than a simple status line needs.
function computeRiseSet(now, raDeg, decDeg, latDeg, lonDeg) {
  function altAt(i) {
    const time = new Date(now.getTime() + i * SEARCH_STEP_MS);
    return equatorialToAltAz(raDeg, decDeg, time, latDeg, lonDeg).altDeg;
  }
  function labelAt(fractionalStep) {
    return timeLabel(new Date(now.getTime() + fractionalStep * SEARCH_STEP_MS));
  }

  const alts = [];
  for (let i = 0; i <= SEARCH_STEPS; i++) alts.push(altAt(i));

  if (alts.every((a) => a >= 0))
    return { circumpolar: true, neverRises: false, rise: null, set: null };
  if (alts.every((a) => a < 0))
    return { circumpolar: false, neverRises: true, rise: null, set: null };

  const alreadyUp = alts[0] >= 0;
  let rise = null;
  let set = null;
  for (let i = 1; i <= SEARCH_STEPS; i++) {
    const prev = alts[i - 1];
    const curr = alts[i];
    if (!alreadyUp && rise == null && prev < 0 && curr >= 0) {
      // Linear-interpolate the actual crossing point between these two samples, rather than
      // just labeling whichever 15-minute sample happened to land on the right side of zero.
      const frac = -prev / (curr - prev);
      rise = labelAt(i - 1 + frac);
    }
    if ((alreadyUp || rise != null) && set == null && prev >= 0 && curr < 0) {
      const frac = prev / (prev - curr);
      set = labelAt(i - 1 + frac);
    }
    if (set != null && (alreadyUp || rise != null)) break;
  }
  return { circumpolar: false, neverRises: false, rise, set };
}

function updatePositionDerivedState() {
  if (!hasLocation.value) {
    isCurrentlyDark.value = null;
    tonightsPeakAltitude.value = null;
    riseSetInfo.value = null;
    return;
  }
  const s = store.profileInfo.AstrometrySettings;
  const now = new Date(timeSync.getServerTime());
  isCurrentlyDark.value = getSunAltitudeDeg(now, s.Latitude, s.Longitude) < -18;
  if (!selected.value) {
    tonightsPeakAltitude.value = null;
    riseSetInfo.value = null;
    return;
  }
  const raDeg = selected.value.raHours * 15;
  const decDeg = selected.value.decDeg;
  tonightsPeakAltitude.value = computeTonightsPeak(now, raDeg, decDeg, s.Latitude, s.Longitude);
  riseSetInfo.value = computeRiseSet(now, raDeg, decDeg, s.Latitude, s.Longitude);
}
// A single combined string, not several adjacent template <span>s -- Vue's whitespace-condense
// mode collapses whitespace-only text nodes BETWEEN elements (the same bug class already found
// and fixed once elsewhere, in the Quick Track status card's "Tracking for X· Applied Y ago"),
// so multiple sibling spans here rendered as "Rises 22:46·Sets 12:16" with no spaces around the
// dot at all. Building the whole string in script sidesteps that class of bug entirely.
const riseSetLabel = computed(() => {
  const r = riseSetInfo.value;
  if (!r) return null;
  if (r.circumpolar) return t('perihelion.position.circumpolar');
  if (r.neverRises) return t('perihelion.position.doesNotRise');
  const parts = [];
  if (r.rise) parts.push(t('perihelion.position.risesAt', { time: r.rise }));
  if (r.set) parts.push(t('perihelion.position.setsAt', { time: r.set }));
  return parts.length ? parts.join(' · ') : null;
});

const path = ref([]);
const pathLoading = ref(false);
const pathError = ref(null);
async function loadPath() {
  if (!selected.value) return;
  pathLoading.value = true;
  pathError.value = null;
  try {
    path.value = await fetchPath({
      objectType: selected.value.objectType,
      targetName: selected.value.name,
    });
  } catch (error) {
    pathError.value = error?.response?.data?.Message ?? error?.message ?? 'Could not load path';
  } finally {
    pathLoading.value = false;
  }
}
watch([activeTab, selected], ([tab]) => {
  if (tab === 'position' && selected.value) loadPath();
});

// Browse/Position & Path/Track are tabs within this one component, not
// separate routes, so the router-level scrollBehavior fix (src/router/index.js) never fires for
// switching between them -- a scrolled-down Browse list left Position & Path (or Track) opening
// already scrolled down too. Reset explicitly on every tab switch instead.
watch(activeTab, () => {
  window.scrollTo({ top: 0 });
});

// --- Observed brightness (COBS) -- comet-only cross-check against the predicted magnitude ---
const cometActivity = ref(null);
// Guards against a stale response overwriting a newer one: navigating away from the Position &
// Path tab and back (or switching comets) before an in-flight fetch resolves used to let that
// older response land last and silently replace the correct, more recent one -- looked exactly
// like the observed-brightness value randomly changing or disagreeing with cobs.si, when it was
// really just showing a response for an earlier moment/selection.
let cometActivityRequestId = 0;
async function loadCometActivity() {
  if (!selected.value || selected.value.objectType !== 'Comet') {
    cometActivity.value = null;
    return;
  }
  const requestId = ++cometActivityRequestId;
  const targetName = selected.value.name;
  try {
    const result = await fetchCometActivity(targetName);
    if (requestId !== cometActivityRequestId) return; // a newer request has since started
    cometActivity.value = result.available ? result : null;
  } catch {
    if (requestId !== cometActivityRequestId) return;
    cometActivity.value = null;
  }
}
// --- Rate / max exposure -- same request-id guard as loadCometActivity above, for the same
// reason (switching comets or leaving/re-entering this tab before an in-flight fetch resolves).
const rate = ref(null);
const rateError = ref(null);
let rateRequestId = 0;
async function loadRate() {
  if (!selected.value) {
    rate.value = null;
    return;
  }
  const requestId = ++rateRequestId;
  rateError.value = null;
  try {
    const result = await fetchRate({
      objectType: selected.value.objectType,
      targetName: selected.value.name,
    });
    if (requestId !== rateRequestId) return; // a newer request has since started
    rate.value = result;
  } catch (error) {
    if (requestId !== rateRequestId) return;
    rate.value = null;
    rateError.value = error?.response?.data?.Message ?? error?.message ?? 'Could not load rate';
  }
}
watch([activeTab, selected], ([tab]) => {
  if (tab !== 'position' || !selected.value) return;
  loadCometActivity();
  loadRate();
});

// --- Framing offset -- see FramingOffsetView.vue's own doc comment for the mechanism.
// null means "no offset, center exactly on the object's true position" (the default).
// framingOffset itself now lives in perihelionStore (see its own comment) so it survives
// leaving and re-entering this tab, same as guiding/autoReapply/etc. already did.
watch(selected, (newVal, oldVal) => {
  // Only a genuine re-selection (a different object while one was already selected) should
  // drop the offset -- an offset captured for one object has no meaning for a different one.
  // Plain `watch(selected, ...)` without this guard also fired on the very same object simply
  // *reappearing*: objects.value starts empty on every fresh mount of this view (no
  // <KeepAlive> on the app's router-view, so navigating away and back tears this component
  // down entirely), so `selected` goes null -> (same, persisted) object the instant
  // loadObjects() resolves -- indistinguishable from a genuine change without checking ids, and
  // this watcher's callback runs before FramingOffsetView (freshly mounting at the same
  // moment) ever gets to read its restored initialOffset prop, silently discarding it on every
  // single return to this tab.
  if (oldVal && newVal && oldVal.id !== newVal.id) {
    framingOffset.value = null;
    showFramingCapturedPrompt.value = false;
    // Recompute immediately for the new object rather than resetting to null and waiting for
    // the next periodic tick (up to 60s) -- there's no external emit to wait on any more, this
    // view already has everything it needs to do it synchronously right here.
    updatePositionDerivedState();
  }
});

// Confirmation shown after "Use this Framing" instead of forcibly navigating to Track --
// captures the offset like before, but leaves the choice of when to move on to the user (they
// may still want to check Tonight's Altitude / 10-Night Path on this same tab first).
const showFramingCapturedPrompt = ref(false);
function onFramingOffset(offset) {
  framingOffset.value = offset;
  showFramingCapturedPrompt.value = offset != null;
}
function goToTrackFromFraming() {
  showFramingCapturedPrompt.value = false;
  activeTab.value = 'track';
}

function goToPositionFromBrowse() {
  activeTab.value = 'position';
}

// --- Track ---
// trackingMode: 'idle' | 'quick' | 'sequence' -- lives in perihelionStore, see above.
const actionBusy = ref(false);
const actionStatus = ref(null);

const statusLabel = computed(() => {
  if (trackingMode.value === 'sequence') return t('perihelion.track.statusSequence');
  if (trackingMode.value === 'quick') return t('perihelion.track.statusQuick');
  return t('perihelion.track.statusIdle');
});
const stopButtonLabel = computed(() =>
  trackingMode.value === 'sequence'
    ? t('perihelion.track.stopSequence')
    : t('perihelion.track.stopQuickTrack')
);

// --- Live Quick Track status -- polls Perihelion's own /status route rather than trusting
// stale local state, so e.g. a silently-failing auto-reapply tick is actually visible.
const quickTrackStatus = ref(null);
const now = ref(Date.now());

// Survives independently of quickTrackStatus/trackingMode being reset below -- a genuine safety
// concern: Quick Track has no sequence of its own, so nothing else stops it from tracking a
// German Equatorial Mount past the meridian (see the Perihelion repo's QuickTrackReapply.
// CheckMeridian for the actual mechanics/why this stops rather than auto-flips). Without
// capturing the reason into its own ref first, the trackingMode watcher below would wipe
// quickTrackStatus (and the reason with it) the same tick this detects the stop, and the user
// would just see the session silently end with no explanation.
const quickTrackStoppedReason = ref(null);

async function pollQuickTrackStatus() {
  try {
    const status = await fetchQuickTrackStatus();
    if (quickTrackStatus.value?.active && !status.active && status.stopReason) {
      quickTrackStoppedReason.value = status.stopReason;
      trackingMode.value = 'idle';
    }
    quickTrackStatus.value = status;
  } catch {
    // Leave the last known value in place on a transient fetch error -- clearing it would make
    // a one-off network blip look identical to tracking actually having stopped.
  }
  now.value = Date.now();
}

// immediateOnResume: a meridian stop that happened in the background has to show up right away.
// perihelionApi has no response interceptors, so a failed tick lands in the catch above.
useBackgroundAwarePolling(
  pollQuickTrackStatus,
  10000,
  computed(() => trackingMode.value === 'quick'),
  { immediate: true, immediateOnResume: true }
);
watch(
  trackingMode,
  (mode) => {
    if (mode !== 'quick') quickTrackStatus.value = null;
  },
  { immediate: true }
);
onUnmounted(() => {
  if (positionDerivedStateHandle) clearInterval(positionDerivedStateHandle);
});

/** Duration ("45s", "3m 50s", "1h 05m") without a directional suffix -- caller supplies
 * "for"/"in ~". Sub-minute shown in seconds, not rounded into a misleading "under a minute" --
 * matters now that the reapply interval itself can genuinely be under a minute. The 60s-3600s
 * range now includes the remaining seconds too, not just whole minutes -- the previous
 * Math.floor(seconds / 60)-only version truncated 230s down to "3m", silently dropping the
 * remaining 50 seconds instead of showing "3m 50s". */
function formatDuration(ms) {
  const seconds = Math.max(0, ms) / 1000;
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) {
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }
  return `${Math.floor(seconds / 3600)}h ${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}m`;
}

const elapsedSinceStarted = computed(() => {
  const startedUtc = quickTrackStatus.value?.startedUtc;
  if (!startedUtc) return null;
  return formatDuration(now.value - new Date(startedUtc).getTime());
});
const elapsedSinceApplied = computed(() => {
  const lastAppliedUtc = quickTrackStatus.value?.lastAppliedUtc;
  if (!lastAppliedUtc) return null;
  return relativeTime(new Date(lastAppliedUtc));
});
const nextReapplyIn = computed(() => {
  const s = quickTrackStatus.value;
  if (!s?.autoReapplySeconds || !s.lastAppliedUtc) return null;
  const nextAtMs = new Date(s.lastAppliedUtc).getTime() + s.autoReapplySeconds * 1000;
  // Always raw seconds, not formatDuration's minutes/hours breakdown -- this counts down within
  // a bound the reapply interval itself sets, and that interval is always seconds now (no /60
  // conversion anywhere else in this feature), so the countdown shouldn't introduce one either.
  return `${Math.max(0, Math.round((nextAtMs - now.value) / 1000))}s`;
});

// Shared by onAddToSequence (appends it live into NINA's loaded sequence) and
// onDownloadSequence (saves an equivalent full-sequence JSON as a file) -- keeps both actions'
// target shape in one place.
function buildSequenceTarget() {
  return {
    objectType: selected.value.objectType.toLowerCase(),
    targetName: selected.value.name,
    raHours: selected.value.raHours,
    decDeg: selected.value.decDeg,
    guiding: guiding.value,
    meridianFlip: meridianFlip.value,
    autofocusMinutes: autofocus.value ? autofocusMinutes.value : null,
    frameOffset: framingOffset.value,
    // null (not just 0) when no rotator is connected -- CenterAndRotate fails validation and
    // blocks the whole sequence without one, so this can't be sent unconditionally.
    rotationAngle: store.rotatorInfo?.Connected ? framingStore.rotationAngle : null,
    exposure: {
      filterName: exposureFilter.value || null,
      exposureSeconds: exposureSeconds.value,
      frameCount: frameCount.value,
    },
  };
}

async function onAddToSequence() {
  if (!selected.value) return;
  actionBusy.value = true;
  actionStatus.value = null;
  const result = await addTargetToSequence(buildSequenceTarget());
  actionStatus.value = result;
  actionBusy.value = false;
  // Deliberately stays 'idle' even on success -- this appends the target, it doesn't start
  // the sequence, so there's nothing here for a "Stop Sequence" button to stop yet.
}

// Lighter-weight alternative to Add to Sequence for someone who doesn't want it loaded straight
// into NINA -- same buildPerihelionSequence() JSON, saved as a file instead of POSTed. Carries
// the exact same "today's position baked in" property Add to Sequence already has, so no new
// staleness risk versus that existing action. Comet/asteroid names can contain "/" (e.g.
// "220P/McNaught"), which would otherwise be read as a path separator in the filename.
async function onDownloadSequence() {
  if (!selected.value) return;
  const root = buildPerihelionSequence(buildSequenceTarget());
  const safeName = selected.value.name.replace(/[/\\?%*:|"<>]/g, '-');
  const blob = new Blob([JSON.stringify(root, null, 2)], { type: 'application/json' });
  await downloadBlob(blob, `${safeName}-sequence.json`, {
    fallbackFilename: 'perihelion-sequence.json',
  });
}

// Deliberately calls apiService.slewAndCenter() directly rather than framingStore's own
// slewAndCenterRotate() wrapper -- that wrapper only console.errors on failure and surfaces
// nothing to the caller, which doesn't match how every other Track-tab action here reports
// actionStatus. Reuses ninaAPI's existing GET /equipment/mount/slew route (already proven
// by observationplaner's own Slew/Slew+Center buttons) -- no new backend code needed at all,
// and reuses framingStore.rotationAngle so it also applies whatever rotation was set or
// determined-from-camera on the Position & Path tab's own Framing card.
function toggleUseCenter() {
  settingsStore.mount.useCenter = !settingsStore.mount.useCenter;
  settingsStore.saveMountSettings();
}

function toggleUseRotate() {
  settingsStore.mount.useRotate = !settingsStore.mount.useRotate;
  settingsStore.saveMountSettings();
}

// On an OnStep mount (and ASCOM/INDI mounts generally), a parked mount
// refuses to slew at all -- Slew and Center did nothing with no clear explanation. Same
// check-then-unpark-then-settle pattern as the app-wide ButtonSlewCenterRotate.vue's own
// unparkMount(), not reused directly since that component swallows failures into a console.log
// with nothing surfaced to the caller (same reason onSlewAndCenter below doesn't call
// framingStore.slewAndCenterRotate() either -- see its own doc comment). The 2s wait gives the
// mount time to physically release its park position before the slew command follows.
async function unparkMountIfNeeded() {
  if (!store.mountInfo.AtPark) return;
  const response = await apiService.mountAction('unpark');
  if (!response?.Success) {
    throw new Error(t('components.mount.control.errors.unpark'));
  }
  await wait(2000);
}

async function onSlewAndCenter() {
  if (!selected.value) return;
  actionBusy.value = true;
  actionStatus.value = null;
  try {
    await unparkMountIfNeeded();
    const response = await apiService.slewAndCenter(
      selected.value.raHours * 15,
      selected.value.decDeg,
      settingsStore.mount.useCenter,
      settingsStore.mount.useRotate && store.rotatorInfo.Connected,
      framingStore.rotationAngle
    );
    // A failed, cancelled or refused slew (409 camera/rotator not connected) also answers 200.
    // Only one that has arrived may be followed by the tracking, a stopped one is no success.
    actionStatus.value =
      response?.Success === false
        ? {
            ok: false,
            message:
              (isBackendRefusal(response) && response.Error) ||
              response.Response ||
              t('perihelion.track.slewAndCenterFailed'),
          }
        : {
            ok: true,
            message: response?.Response ?? t('perihelion.track.slewAndCenterDone'),
          };
  } catch (error) {
    actionStatus.value = {
      ok: false,
      message:
        error?.response?.data?.Error ?? error?.message ?? t('perihelion.track.slewAndCenterFailed'),
    };
  }
  actionBusy.value = false;
  // Only consumed by the mount-mismatch dialog's own "Slew & Center, then track" action below --
  // every existing caller (the plain button) already ignores a function's return value, so this
  // is a safe addition, not a behavior change for them.
  return actionStatus.value?.ok ?? false;
}

// A genuine gap: Quick Track only applies a tracking RATE, it never slews -- if the mount is
// pointed somewhere else entirely (Slew & Center skipped, a bad sync, GoTo to the wrong thing), the
// session runs "successfully" the whole time while silently tracking empty sky at the correct
// rate for the wrong patch of it. Split from onQuickTrack itself so the mount-mismatch dialog's
// "Continue anyway" and "Slew & Center, then track" actions can both reach the actual tracking
// call without duplicating it.
const showMountMismatchModal = ref(false);
const mountMismatchInfo = ref(null); // { name, deg } | null

async function startQuickTrackNow() {
  actionBusy.value = true;
  actionStatus.value = null;
  quickTrackStoppedReason.value = null;
  const result = await startQuickTrack({
    objectType: selected.value.objectType.toLowerCase(),
    targetName: selected.value.name,
    guiding: guiding.value,
    autoReapplyIntervalSeconds: autoReapply.value ? reapplyIntervalSeconds.value : null,
  });
  actionStatus.value = result;
  actionBusy.value = false;
  if (result.ok) trackingMode.value = 'quick';
}

async function onQuickTrack() {
  if (!selected.value) return;
  // Only checkable when the mount is actually connected and reporting a position -- skips
  // silently otherwise rather than blocking on something Quick Track can't verify either way.
  if (store.mountInfo.Connected) {
    const separationDeg = angularSeparationDeg(
      store.mountInfo.RightAscension * 15,
      store.mountInfo.Declination,
      selected.value.raHours * 15,
      selected.value.decDeg
    );
    if (separationDeg > MOUNT_MISMATCH_THRESHOLD_DEG) {
      mountMismatchInfo.value = { name: selected.value.name, deg: separationDeg.toFixed(1) };
      showMountMismatchModal.value = true;
      return;
    }
  }
  await startQuickTrackNow();
}

function onMountMismatchContinueAnyway() {
  showMountMismatchModal.value = false;
  startQuickTrackNow();
}

async function onMountMismatchSlewThenTrack() {
  showMountMismatchModal.value = false;
  const slewOk = await onSlewAndCenter();
  // A failed slew already left its own reason in actionStatus (onSlewAndCenter's own catch
  // block sets it) -- surfacing that as-is and NOT starting Quick Track on top of a slew that
  // didn't actually happen is the whole point of chaining these rather than firing both blindly.
  if (slewOk) await startQuickTrackNow();
}

async function onStop() {
  actionBusy.value = true;
  actionStatus.value = null;
  const result =
    trackingMode.value === 'sequence'
      ? await apiService.sequenceAction('stop')
      : await stopQuickTrack();
  actionStatus.value = {
    ok: !!(result?.Success ?? result?.ok),
    message: result?.Message ?? result?.message ?? 'Stopped',
  };
  actionBusy.value = false;
  trackingMode.value = 'idle';
}
</script>
