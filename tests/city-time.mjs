/**
 * Build a Date for a wall-clock time in a city's timezone.
 *
 * Prayer times are computed in the city's timezone, so tests that compare
 * «now» against a schedule must build «now» the same way — otherwise the test
 * passes only on a machine whose clock is already set to the city.
 */
import { cityOffsetHours } from '../src/shared/prayer.ts'

export function zoned(year, monthIndex, day, hour, minute = 0, timeZone = 'Africa/Cairo') {
  const wall = Date.UTC(year, monthIndex, day, hour, minute)
  let utc = wall
  for (let i = 0; i < 4; i += 1) {
    const next = wall - cityOffsetHours(timeZone, new Date(utc)) * 3600000
    if (next === utc) break
    utc = next
  }
  return new Date(utc)
}
