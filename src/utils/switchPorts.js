// How the ports of a switch device are shown. No Vue, no stores.

const MAX_DECIMALS = 3;

/** A port that is only on or off, as N.I.N.A. tells them apart; anything else takes a value. */
export const isOnOffPort = ({ Minimum = 0, Maximum, StepSize = 1 }) =>
  Minimum === 0 && Maximum === 1 && StepSize === 1;

/** The step of a port; some drivers report none. */
export const portStep = ({ StepSize }) => (StepSize > 0 ? StepSize : 1);

/** Decimals a port can be set to; at least two for a port that reports no step. */
export function portDecimals({ StepSize }) {
  if (!(StepSize > 0)) return 2;
  const decimals = String(Number(StepSize.toFixed(MAX_DECIMALS))).split('.')[1]?.length ?? 0;
  return Math.min(decimals, MAX_DECIMALS);
}

/** A measured value without the noise of its binary fraction: 12.300000190734863 is 12.3. */
export const formatReading = (value) =>
  Number.isFinite(value) ? String(Number(value.toFixed(2))) : '–';
