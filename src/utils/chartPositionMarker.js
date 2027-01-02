// Chart.js plugin: a dashed line where the focuser stands. Set `chart.$position` to a number, or
// null for no line.
export const positionMarker = {
  id: 'positionMarker',
  beforeDatasetsDraw(chart) {
    const { ctx, chartArea, scales } = chart;
    if (chart.$position == null || !scales.x) return;
    const x = scales.x.getPixelForValue(chart.$position);
    if (x < chartArea.left || x > chartArea.right) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.7)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.restore();
  },
};
