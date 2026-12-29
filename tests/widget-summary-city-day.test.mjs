/**
 * ودجت الأندرويد بيوصله يوم المدينة، مش يوم الجهاز.
 *
 * السيناريو: ١٢:٣٠ ص في القاهرة يوم ٢٩، والجهاز على نيويورك لسه ٥:٣٠ م يوم ٢٨.
 * قبل الإصلاح كان الويدجت بياخد يوم الجهاز، فعداد الصلوات والتاريخ الهجري
 * ومواعيد الصلوات كلهم بتوع يوم تاني.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildWidgetSummary } from '../src/renderer/src/lib/widget-summary.ts'
import { emptyDayRecord } from '../src/shared/worship.ts'
import { cityDayStartInstant } from '../src/shared/worship.ts'
import { cityTimeZoneFor, computePrayerScheduleForDate, cityWallDate } from '../src/shared/prayer.ts'
import { toHijriDate } from '../src/shared/hijri.ts'
import { dateKey } from '../src/shared/wird.ts'

const TZ = 'Africa/Cairo'
const INSTANT = new Date('2026-12-28T22:30:00.000Z') // ١٢:٣٠ ص بالقاهرة يوم ٢٩
const SETTINGS = { prayerCityId: 'cairo' }

function day(fard = {}) {
  const base = emptyDayRecord()
  return { ...base, fard: { ...base.fard, ...fard } }
}

test('يوم الويدجت وصلواته وهجريه بيوم المدينة', () => {
  const tz = cityTimeZoneFor(SETTINGS)
  assert.equal(tz, TZ)
  const cityKey = cityDayStartInstant(INSTANT, tz).dayKey
  assert.equal(cityKey, '2026-12-29')

  // الجهاز فاكر إن النهارده ٢٨ وفيه كل الصلوات؛ المدينة يوم ٢٩ وفيه فجر بس.
  const worship = {
    days: {
      '2026-12-28': day({ fajr: 'jamaah', dhuhr: 'jamaah', asr: 'jamaah', maghrib: 'jamaah', isha: 'jamaah' }),
      '2026-12-29': day({ fajr: 'ontime' })
    }
  }

  const widget = buildWidgetSummary(INSTANT, SETTINGS, worship)
  assert.equal(widget.dayKey, cityKey)
  assert.equal(widget.prayersDone, 1)
  assert.equal(widget.hijri, toHijriDate(INSTANT, tz).shortFormatted)
})

test('مواعيد الويدجت بتبدأ من نص ليل المدينة', () => {
  const tz = cityTimeZoneFor(SETTINGS)
  const { dayStartMs, nextDayStartMs } = cityDayStartInstant(INSTANT, tz)
  const wall = cityWallDate(INSTANT, tz)
  const tomorrow = new Date(wall.getFullYear(), wall.getMonth(), wall.getDate() + 1)
  const today = computePrayerScheduleForDate(wall, SETTINGS)
  const tomorrowSched = computePrayerScheduleForDate(tomorrow, SETTINGS)

  const widget = buildWidgetSummary(INSTANT, SETTINGS, { days: {} })
  const fajr = widget.items.find((i) => i.key === 'fajr' && i.atMs < nextDayStartMs)
  assert.ok(fajr, 'مفيش فجر النهارده في الويدجت')
  assert.equal(fajr.atMs, dayStartMs + today.fajr * 60_000)
  const tomorrowFajr = widget.items[widget.items.length - 1]
  assert.equal(tomorrowFajr.key, 'fajr')
  assert.equal(tomorrowFajr.atMs, nextDayStartMs + tomorrowSched.fajr * 60_000)
})

test('يوم الجهاز لو كان مختلف مايتكتبش في الويدجت', () => {
  const tz = cityTimeZoneFor(SETTINGS)
  const deviceKey = dateKey(INSTANT)
  if (deviceKey === dateKey(INSTANT, tz)) return // الجهاز على توقيت المدينة
  const widget = buildWidgetSummary(INSTANT, SETTINGS, { days: {} })
  assert.notEqual(widget.dayKey, deviceKey)
})
