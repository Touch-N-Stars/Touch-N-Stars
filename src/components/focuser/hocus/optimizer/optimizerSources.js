// Keep timestamp and attempt visible on small screens. Preserve custom folder names verbatim.
export function savedRunLabel(path) {
  const match =
    /^(?:(.+)-)?AutoFocus_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})[/\\]attempt(\d+)$/i.exec(
      path
    );
  if (!match) return path;
  const [, prefix, year, month, day, hour, minute, second, attempt] = match;
  return `${year}-${month}-${day} ${hour}:${minute}:${second} · #${attempt}${prefix ? ` · ${prefix}` : ''}`;
}

// RunCount also controls how many sweeps the backend captures in Live mode.
// Clear the extra replay slots before switching modes, even on a resumed session.
export async function setOptimizerProperty(api, state, name, value) {
  if (state.AtomicLiveSwitch) return api.setProperty(name, value, state.Revision);
  if (name === 'SourceMode' && value === 'Live' && state.Values.RunCount > 1) {
    const reset = await api.setProperty('RunCount', 1);
    if (reset?.Values?.RunCount !== 1 || reset.Success === false) return reset;
  }
  return api.setProperty(name, value, state.Revision);
}

export function sourcesReady(state, savedRuns) {
  const { IsLive, IsReplay, RunCount = 1 } = state.Values;
  if (IsLive) return RunCount === 1 && !state.SequenceRunning;

  const paths = state.SourcePaths ?? [];
  return (
    IsReplay &&
    paths.length === RunCount &&
    RunCount > 0 &&
    paths.every((path) => path && savedRuns.includes(path)) &&
    new Set(paths.map((path) => path.toLowerCase())).size === RunCount
  );
}

// Missing stages keep their position. Averaging a subset would compare different runs.
export function meanSigma(rows, key) {
  if (!rows.length || !rows.every((row) => Number.isFinite(row[key]))) return null;
  return rows.reduce((total, row) => total + row[key], 0) / rows.length;
}

export function formatStages(stages, formatter) {
  return stages
    .map((value) => (Number.isFinite(value) ? formatter.format(value) : '—'))
    .join(' → ');
}
