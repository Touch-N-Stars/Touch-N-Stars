// Compare the visible history only. IDs alone miss corrections to existing steps.
export function sameGuidePlot(previous, next) {
  if (
    !previous ||
    previous.HistorySize !== next.HistorySize ||
    previous.MinY !== next.MinY ||
    previous.MaxY !== next.MaxY
  )
    return false;

  const a = previous.GuideSteps;
  const b = next.GuideSteps;
  const count = Math.min(a.length, next.HistorySize);
  if (count !== Math.min(b.length, next.HistorySize)) return false;
  for (let offset = 1; offset <= count; offset++) {
    const x = a[a.length - offset];
    const y = b[b.length - offset];
    if (
      x.Id !== y.Id ||
      x.RADuration !== y.RADuration ||
      x.DECDuration !== y.DECDuration ||
      x.RADistanceRawDisplay !== y.RADistanceRawDisplay ||
      x.DECDistanceRawDisplay !== y.DECDistanceRawDisplay ||
      x.Dither !== y.Dither
    )
      return false;
  }
  return true;
}
