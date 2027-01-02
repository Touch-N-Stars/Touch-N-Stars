import { matchesQuery } from '@/utils/textSearch';

const S = 'components.settings';
const SOLVER = `${S}.plate_solver`;
const FLIP = 'components.mount.settings.meridian_flip';
const PINS = 'plugins.pins';

/**
 * The areas of the settings page, in the order of the overview. `search` names the texts of the
 * settings inside, so that the search finds them: add the label of a new setting here.
 * `backend`: only with a connection. `expert`: left out in the simple mode. The PINS areas are
 * the tabs of components/pins/tabs (`pinsTab`); `pinsPart` has one below its own content.
 */
export const SETTINGS_AREAS = [
  {
    id: 'interface',
    block: 'app',
    title: `${S}.areas.interface`,
    search: [
      `${S}.language`,
      'components.simpleMode.settings.title',
      `${S}.redLight.title`,
      `${S}.keepAwake.title`,
      `${S}.input.title`,
      `${S}.haptics.title`,
      `${S}.startPage.title`,
    ],
  },
  {
    id: 'navigation',
    block: 'app',
    title: `${S}.areas.navigation`,
    search: [
      `${S}.areaNavigation.title`,
      `${S}.navbarCustomization.title`,
      `${S}.statusBarCustomization.title`,
    ],
  },
  {
    id: 'connection',
    block: 'app',
    title: `${S}.areas.connection`,
    search: [
      `${S}.instances.discovery`,
      `${S}.instances.add`,
      `${S}.instances.configured`,
      `${S}.wifiBinding.title`,
    ],
  },
  {
    id: 'plugins',
    block: 'app',
    title: `${S}.areas.plugins`,
    backend: true,
    expert: true,
    search: [],
  },
  {
    id: 'upgrade',
    block: 'app',
    title: `${S}.areas.updates`,
    // Of the app and of PINS on one page: many do not know that these are two
    pinsPart: true,
    search: ['updates.checkNow', 'updates.installedVersion', `${S}.beta.title`],
  },
  {
    id: 'help',
    block: 'app',
    title: `${S}.areas.help`,
    search: [
      `${S}.backupRestore.title`,
      `${S}.showTutorial`,
      'components.setupWizard.restart',
      `${S}.debug.title`,
      `${S}.debug.logLevel`,
    ],
  },
  {
    id: 'location',
    block: 'rig',
    title: `${S}.areas.location`,
    backend: true,
    search: [`${S}.coordinates`, `${S}.horizonFilePath.title`],
  },
  {
    id: 'equipment',
    block: 'rig',
    title: `${S}.equipment.title`,
    backend: true,
    search: [
      'components.camera.chip_settings.title',
      'components.camera.chip_settings.pixel_size',
      'components.camera.chip_settings.bit_depth',
      'components.camera.chip_settings.focal_length',
      `${S}.telescope.titel`,
      `${S}.telescope.name`,
      `${S}.telescope.focal_ratio`,
      `${S}.mount.max_slew_rate`,
      'components.mount.settings.telescope_settle_time',
      'components.filterwheel.settings.title',
      'components.filterwheel.settings.FilterWheelFilters.FocusOffset',
      'components.focuser.settings.UseFilterWheelOffsets',
      'components.focuser.settings.AutoFocusFilter',
    ],
  },
  {
    id: 'image',
    block: 'rig',
    title: `${S}.areas.image`,
    backend: true,
    expert: true,
    search: [
      `${S}.image.quality`,
      `${S}.image.maxDimension`,
      `${S}.image.strech_factor`,
      `${S}.image.black_clipping`,
      `${S}.image.debayern`,
      `${S}.image.DebayeredHFR`,
      `${S}.image.UnlinkedStretch`,
      `${S}.image.fileType`,
      `${S}.imageSavePath.title`,
      `${S}.imageFile.title`,
    ],
  },
  {
    id: 'plateSolver',
    block: 'rig',
    title: `${SOLVER}.title`,
    backend: true,
    expert: true,
    search: [
      `${SOLVER}.ExposureTime`,
      `${SOLVER}.Gain`,
      `${SOLVER}.Binning`,
      `${SOLVER}.Filter`,
      `${SOLVER}.ASTAPLocation`,
      `${SOLVER}.astapDatabaseTitle`,
      `${SOLVER}.SearchRadius`,
      `${SOLVER}.Threshold`,
      `${SOLVER}.RotationTolerance`,
      `${SOLVER}.MaxObjects`,
      `${SOLVER}.NumberOfAttempts`,
      `${SOLVER}.ReattemptDelay`,
      `${SOLVER}.BlindFailoverEnabled`,
    ],
  },
  {
    id: 'meridianFlip',
    block: 'rig',
    title: 'components.mount.settings.meridian_flip_settings',
    backend: true,
    search: [`${FLIP}.dayTest.title`],
  },
  {
    id: 'network',
    block: 'pins',
    title: `${PINS}.tabs.network`,
    pinsTab: true,
    search: [`${PINS}.wifiTitle`, `${PINS}.wifiAdaptersTitle`],
  },
  {
    id: 'services',
    block: 'pins',
    title: `${PINS}.tabs.services`,
    // Without the PHD2 service only the share for the pictures is left in here
    simpleTitle: `${PINS}.tabs.pictures`,
    pinsTab: true,
    search: [`${PINS}.sambaTitle`, `${PINS}.phd2Title`],
  },
  {
    id: 'device',
    block: 'pins',
    title: `${S}.areas.device`,
    pinsTab: true,
    search: [`${S}.timeSync.title`, `${S}.localization.title`, `${S}.swap.title`],
  },
  {
    id: 'indi',
    block: 'pins',
    title: `${S}.areas.indi`,
    pinsTab: true,
    expert: true,
    search: [`${PINS}.indi3rdpartyTitle`],
  },
  {
    id: 'software',
    block: 'pins',
    title: `${S}.areas.software`,
    pinsTab: true,
    expert: true,
    search: [`${PINS}.repositoryTitle`, `${PINS}.pluginsTitle`],
  },
  {
    id: 'power',
    block: 'power',
    title: `${S}.areas.power`,
    backend: true,
    search: [`${S}.system.restart`, `${S}.system.shutdown`],
  },
];

export const findArea = (id) => SETTINGS_AREAS.find((area) => area.id === id);

/** The areas to list. `openId` stays listed: another page may have linked to an expert area. */
export function listedAreas({ connected, pins, simple, openId = null }) {
  return SETTINGS_AREAS.filter(
    (area) =>
      (!area.backend || connected) &&
      (!area.pinsTab || pins) &&
      (!area.expert || !simple || area.id === openId)
  );
}

/**
 * What a search finds in the areas: [{ area, label }], label null for the area itself.
 * `extra` holds names that are no translation keys, by area id (the plugins).
 */
export function searchAreas(t, areas, query, extra = {}) {
  return areas.flatMap((area) => {
    const title = t(area.title);
    const labels = [...area.search.map((key) => t(key)), ...(extra[area.id] ?? [])];
    const found = [...new Set(labels)].filter((label) => matchesQuery(query, [label]));
    const own = matchesQuery(query, [title]) ? [{ area, label: null }] : [];
    return [...own, ...found.map((label) => ({ area, label }))];
  });
}
