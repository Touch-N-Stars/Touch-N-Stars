// The icon of a step, trigger or condition by its type, for the sequence and the add picker.
import {
  AdjustmentsHorizontalIcon,
  AdjustmentsVerticalIcon,
  ArrowPathIcon,
  ArrowPathRoundedSquareIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  BellAlertIcon,
  BoltIcon,
  CameraIcon,
  ChartBarIcon,
  ChatBubbleLeftIcon,
  ClockIcon,
  CodeBracketIcon,
  CommandLineIcon,
  FunnelIcon,
  GlobeAltIcon,
  HomeIcon,
  LinkIcon,
  MoonIcon,
  PhotoIcon,
  QueueListIcon,
  RectangleGroupIcon,
  ShieldCheckIcon,
  SparklesIcon,
  StarIcon,
  SunIcon,
  ViewColumnsIcon,
  ViewfinderCircleIcon,
} from '@heroicons/vue/24/outline';

// The icon color tells the item categories apart at a glance, so it stays outside the
// design tokens. Neutral entries use the muted text token.
const ICON_MAP = [
  // Containers
  ['NINA.Sequencer.Container.DeepSkyObjectContainer', StarIcon, 'text-violet-400'],
  ['NINA.Sequencer.Container.SequentialContainer', QueueListIcon, 'text-blue-400'],
  ['NINA.Sequencer.Container.ParallelContainer', ViewColumnsIcon, 'text-indigo-400'],
  ['NINA.Sequencer.Container', RectangleGroupIcon, 'text-blue-400'],
  // Imaging
  ['SequenceItem.Imaging', CameraIcon, 'text-cyan-400'],
  // Autofocus
  ['SequenceItem.Autofocus', AdjustmentsHorizontalIcon, 'text-green-400'],
  ['Trigger.Autofocus', AdjustmentsHorizontalIcon, 'text-green-400'],
  // FilterWheel
  ['FilterWheel', FunnelIcon, 'text-purple-400'],
  // Platesolving
  ['Platesolving', ViewfinderCircleIcon, 'text-cyan-300'],
  // Telescope
  ['SequenceItem.Telescope', GlobeAltIcon, 'text-blue-300'],
  // Guider
  ['SequenceItem.Guider', ArrowsPointingInIcon, 'text-teal-400'],
  ['Trigger.Guider', ArrowsPointingInIcon, 'text-teal-400'],
  // FlatDevice
  ['FlatDevice', SunIcon, 'text-yellow-400'],
  // Camera equipment
  ['SequenceItem.Camera', BoltIcon, 'text-sky-400'],
  // Safety Monitor
  ['SafetyMonitor', ShieldCheckIcon, 'text-emerald-400'],
  ['Conditions.SafetyMonitor', ShieldCheckIcon, 'text-emerald-400'],
  // Switch
  ['SequenceItem.Switch', AdjustmentsVerticalIcon, 'text-orange-400'],
  // Rotator
  ['Rotator', ArrowPathIcon, 'text-indigo-400'],
  // Dome
  ['Dome', HomeIcon, 'text-content-muted'],
  // Connect / Profile
  ['Connect', LinkIcon, 'text-content-muted'],
  ['SwitchProfile', LinkIcon, 'text-content-muted'],
  // Utility – Wait items
  ['Utility.Wait', ClockIcon, 'text-amber-400'],
  ['Utility.WaitFor', ClockIcon, 'text-amber-400'],
  // Utility – Annotation / MessageBox
  ['Utility.Annotation', ChatBubbleLeftIcon, 'text-content-muted'],
  ['Utility.MessageBox', ChatBubbleLeftIcon, 'text-content-muted'],
  ['Utility.ExternalScript', CommandLineIcon, 'text-content-muted'],
  // Expressions / Variables
  ['Expressions', CodeBracketIcon, 'text-pink-400'],
  // Conditions
  ['Conditions.Moon', MoonIcon, 'text-content-muted'],
  ['Conditions.Sun', SunIcon, 'text-yellow-300'],
  ['Conditions.Altitude', ChartBarIcon, 'text-amber-300'],
  ['Conditions.AboveHorizon', ChartBarIcon, 'text-amber-300'],
  ['Conditions.Time', ClockIcon, 'text-amber-400'],
  ['Conditions.Loop', ArrowPathRoundedSquareIcon, 'text-amber-400'],
  ['Conditions', ArrowPathRoundedSquareIcon, 'text-amber-400'],
  // Triggers
  ['Trigger.Platesolving', ViewfinderCircleIcon, 'text-cyan-300'],
  ['Trigger.MeridianFlip', ArrowPathIcon, 'text-orange-300'],
  ['Trigger.Connect', LinkIcon, 'text-content-muted'],
  ['Trigger.Dome', HomeIcon, 'text-content-muted'],
  ['ninaAPI', BoltIcon, 'text-red-400'],
  // Polar Alignment
  ['PolarAlignment', ArrowsPointingOutIcon, 'text-blue-300'],
  // PHD2
  ['phd2', SparklesIcon, 'text-cyan-400'],
  ['Phd2', SparklesIcon, 'text-cyan-400'],
  ['RMS', SparklesIcon, 'text-cyan-400'],
  // Livestack
  ['Livestack', PhotoIcon, 'text-violet-300'],
  // Ground Station
  ['DaleGhent.NINA.GroundStation', BellAlertIcon, 'text-rose-400'],
];

/** { icon, color } of a type, or null for one without an icon. The first fitting part decides. */
export function typeIcon(fullTypeName) {
  const entry = ICON_MAP.find(([part]) => (fullTypeName ?? '').includes(part));
  return entry ? { icon: entry[1], color: entry[2] } : null;
}
