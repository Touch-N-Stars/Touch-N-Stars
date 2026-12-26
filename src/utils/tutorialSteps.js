// The tour of the app, in the order of a night. Pure helper, no Vue, no stores.
const T = 'components.tutorial.steps';

const step = (id, icon, text = id) => ({
  id,
  icon,
  titleKey: `${T}.${id}.title`,
  textKey: `${T}.${text}.text`,
});

/**
 * The steps that fit the navigation the user sees. `icon` is the id of a navigation entry, or
 * null for the status bar, which has none.
 */
export function tutorialSteps({ simpleMode = false, areaNavigation = false } = {}) {
  if (simpleMode) {
    return [
      step('home', 'home'),
      step('atlas', 'skyview'),
      step('plan', 'sequence'),
      step('statusBar', null),
      step('settings', 'settings'),
    ];
  }
  return [
    step('overview', 'overview'),
    areaNavigation ? step('rig', 'rig') : step('navigation', 'more'),
    step('equipment', 'equipment', areaNavigation ? 'equipmentRig' : 'equipment'),
    step('atlas', 'skyview'),
    step('sequence', 'sequence'),
    step('statusBar', null),
    step('settings', 'settings', areaNavigation ? 'settingsRig' : 'settings'),
  ];
}
