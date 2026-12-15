/** The winter layer's window (#723): December 1 through January 6, in the
 * local time of whoever asks. The root layout asks on the server, so on a
 * station that is the station's own calendar. The window wraps the year,
 * which is the one thing here worth a test. */
export function isWinterSeason(d: Date): boolean {
  const month = d.getMonth();
  return month === 11 || (month === 0 && d.getDate() <= 6);
}
