// The five series of the guide graph, in the order of the chart's datasets. The legend and the
// chart both read them from here, so a button always stands for the line it is drawn like.
// `label` is short enough for a narrow phone and reads the same in every language, `labelKey` stands
// for the one that does not; the full name for screen readers and tooltips is
// components.guider.graphPanel.series.<id>.
export const GUIDE_GRAPH_SERIES = [
  { id: 'ra', label: 'RA', mark: 'line', color: 'rgba(70, 130, 180, 1)' },
  { id: 'dec', label: 'Dec', mark: 'line', color: 'rgba(220, 20, 60, 1)' },
  { id: 'raDuration', label: 'RA ms', mark: 'bar', color: 'rgba(70, 130, 180, 0.4)' },
  { id: 'decDuration', label: 'Dec ms', mark: 'bar', color: 'rgba(220, 20, 60, 0.4)' },
  {
    id: 'dither',
    labelKey: 'components.guider.native.graph.markers.dither',
    mark: 'triangle',
    color: 'rgba(255, 165, 0, 1)',
  },
];
