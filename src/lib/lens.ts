/**
 * Where a control's lens is for a position between its stops (0 = the first,
 * 1.5 = halfway from the second to the third). It rests exactly on a stop and
 * stretches in between, so it seems to flow from one to the next.
 */
export function lensAt(position: number, stop: number) {
  'worklet';
  const travel = position - Math.floor(position);
  const width = stop * (1 + 0.32 * Math.sin(Math.PI * travel));
  return { left: position * stop + (stop - width) / 2, width };
}
