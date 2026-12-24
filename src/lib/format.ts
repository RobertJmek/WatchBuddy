/** "2,661 episodes", "1 movie". */
export const plural = (n: number, noun: string) =>
  `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`;

/** Time watched in its largest whole unit: "58 days", "5 hours", "40 minutes". */
export function watchTime(minutes: number) {
  if (minutes >= 1440) return plural(Math.floor(minutes / 1440), 'day');
  if (minutes >= 60) return plural(Math.floor(minutes / 60), 'hour');
  return plural(minutes, 'minute');
}
