export function atlasTarget(target) {
  const name = target?.name?.trim() || target?.label?.trim();
  if (!name) return null;
  const { ra, dec } = target?.coordinates ?? {};
  if (!Number.isFinite(ra) || ra < 0 || ra >= 24 || !Number.isFinite(dec) || Math.abs(dec) > 90)
    return null;
  return {
    name,
    coordinates: { raDeg: ra * 15, decDeg: dec, frame: 'J2000' },
    positionAngle: Number.isFinite(target.positionAngle) ? target.positionAngle : null,
  };
}

// A list may mix objects and multiple mosaics. Never infer a grid from row order.
export function completeMosaics(objects = []) {
  const groups = new Map();
  for (const object of objects) {
    const match = /^(.+?)\s+-\s+pane\s+(\d+)\s+of\s+(\d+)$/i.exec(object.label || object.name);
    if (!match) continue;
    const [, name, number, total] = match;
    if (!groups.has(name)) groups.set(name, { name, total: Number(total), panels: [] });
    const group = groups.get(name);
    const target = atlasTarget(object);
    if (!target || group.total !== Number(total)) group.invalid = true;
    else
      group.panels.push({ ...target, name: object.label || target.name, number: Number(number) });
  }
  return [...groups.values()].filter(({ invalid, total, panels }) => {
    if (invalid || total < 2 || panels.length !== total) return false;
    panels.sort((a, b) => a.number - b.number);
    return panels.every((panel, i) => panel.number === i + 1);
  });
}
