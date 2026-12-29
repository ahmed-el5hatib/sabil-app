import { toHijriDate } from '../../../shared/hijri'
import { cityTimeZoneFor, cityWallDate, computePrayerScheduleForDate, formatPrayerClock } from '../../../shared/prayer'
import type { Settings } from '../../../shared/types'
import { cityDayStartInstant, emptyDayRecord, FARD_PRAYERS, type WorshipStore } from '../../../shared/worship'

export interface WidgetSummary {
  dayKey: string
  city: string
  hijri: string
  prayersDone: number
  items: Array<{ key: string; name: string; clock: string; atMs: number }>
}

/**
 * بيانات ودجت الأندرويد: يوم المدينة وصلواته وتاريخه الهجري، مش يوم الجهاز.
 *
 * بدايات اليوم جاية من `cityDayStartInstant` في shared عشان نص ليل المدينة في يوم
 * تغيير التوقيت يطلع صح، ومابنجمعش ٢٤ ساعة على اليوم عشان نجيب بكرة.
 */
export function buildWidgetSummary(
  now: Date,
  settings: Settings | null | undefined,
  worship: WorshipStore
): WidgetSummary {
  const timeZone = cityTimeZoneFor(settings)
  const { dayKey, dayStartMs, nextDayStartMs } = cityDayStartInstant(now, timeZone)
  const wallToday = cityWallDate(now, timeZone)
  const wallTomorrow = new Date(wallToday.getFullYear(), wallToday.getMonth(), wallToday.getDate() + 1)
  const sched = computePrayerScheduleForDate(wallToday, settings)
  const tomorrowSched = computePrayerScheduleForDate(wallTomorrow, settings)
  const rec = worship.days[dayKey] ?? emptyDayRecord()
  const prayersDone = FARD_PRAYERS.filter((p) => {
    const st = rec.fard[p.key]
    return st === 'jamaah' || st === 'ontime' || st === 'late'
  }).length
  const items = [
    ...FARD_PRAYERS.map((p) => ({
      key: p.key,
      name: p.name,
      clock: formatPrayerClock(sched[p.key]),
      atMs: dayStartMs + sched[p.key] * 60_000
    })),
    {
      key: 'fajr',
      name: 'الفجر',
      clock: formatPrayerClock(tomorrowSched.fajr),
      atMs: nextDayStartMs + tomorrowSched.fajr * 60_000
    }
  ]
  return {
    dayKey,
    city: sched.city.name,
    // الهجري بيتقلب على نص ليل المدينة، فبنسأل بتوقيت المدينة مباشرة.
    hijri: toHijriDate(now, timeZone).shortFormatted,
    prayersDone,
    items
  }
}

