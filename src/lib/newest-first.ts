/** Compare ISO times, newest first; a missing or invalid time sorts last. */
export const newestFirst = (a?: string, b?: string) =>
  (b ? Date.parse(b) || 0 : 0) - (a ? Date.parse(a) || 0 : 0);

/** A sorted copy, newest first; items without a time go last. */
export function sortNewestFirst<T>(
  items: readonly T[],
  timeOf: (item: T) => string | undefined,
) {
  return [...items].sort((a, b) => newestFirst(timeOf(a), timeOf(b)));
}
