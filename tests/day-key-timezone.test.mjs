/**
 * «أنهي يوم؟» بيتحدد بساعة المدينة، مش ساعة الجهاز.
 *
 * الحالة اللي بتوجع: آخر الليل في المدينة والـUTC لسه في اليوم اللي قبله (أو
 * العكس)، فالسجل يروح ليوم غلط من غير ما حد ياخد باله. الاختبارات دي مستقلة
 * عن TZ اللي بيتشغّل بيه الملف.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { PRAYER_CITIES, cityDayKey, cityTimeZoneFor } from '../src/shared/prayer.ts'
import { dateKey, dayNumber } from '../src/shared/wird.ts'
import { toHijriDate } from '../src/shared/hijri.ts'
import { computeFastingSummary, computeWeeklyReport, emptyWorshipStore, toggleFastingData } from '../src/shared/worship.ts'
import { defaultSettings } from '../src/shared/settings.ts'

const cairo = PRAYER_CITIES.find((c) => c.id === 'cairo')
const london = PRAYER_CITIES.find((c) => c.id === 'london')
const settingsFor = (city) => ({ ...defaultSettings(''), prayerCityId: city.id, prayerUseGps: false, prayerCustomLocation: null })

test('مدينة متقدمة على UTC: ٢٢:٣٠ UTC = بعد نص الليل في القاهرة', () => {
  const now = new Date('2026-12-24T22:30:00Z') // ٠٠:٣٠ يوم ٢٥ في القاهرة (UTC+2)
  assert.equal(cityDayKey(now, 'Africa/Cairo'), '2026-12-25')
  assert.equal(cityDayKey(now, 'UTC'), '2026-12-24')
  // من غير منطقة زمنية بيرجع لتوقيت الجهاز زي الأول
  const deviceDay = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  assert.equal(cityDayKey(now), deviceDay)
})

test('مدينة متأخرة عن UTC: ٠٢:٠٠ UTC = لسه ليل ٢٤ في نيويورك', () => {
  const now = new Date('2026-12-25T02:00:00Z') // ٢١:٠٠ يوم ٢٤ في نيويورك (UTC-5)
  assert.equal(cityDayKey(now, 'America/New_York'), '2026-12-24')
  assert.equal(cityDayKey(now, 'UTC'), '2026-12-25')
})

test('dateKey وdayNumber بياخدوا توقيت المدينة', () => {
  const now = new Date('2026-12-24T22:30:00Z')
  assert.equal(dateKey(now, 'Africa/Cairo'), '2026-12-25')
  assert.equal(dateKey(now, 'UTC'), '2026-12-24')
  // يوم الورد بيتقلب مع يوم المدينة
  assert.equal(dayNumber(now, 'Africa/Cairo') - dayNumber(now, 'UTC'), 1)
})

test('الصيام بيتسجّل في يوم المدينة مش يوم الجهاز', () => {
  const now = new Date('2026-12-24T22:30:00Z') // ٢٥ ديسمبر في القاهرة
  let store = emptyWorshipStore()
  store = toggleFastingData(store, '2026-12-25')
  const summary = computeFastingSummary(now, store, 'Africa/Cairo')
  assert.equal(summary.fastedToday, true, 'الصيام اتسجّل في يوم القاهرة ومش ظاهر')
  const wrong = computeFastingSummary(now, store, 'UTC')
  assert.equal(wrong.fastedToday, false, 'يوم UTC ماينفعش يشوف صيام يوم القاهرة')
})

test('تقرير الأسبوع بيمشي على أيام المدينة', () => {
  const now = new Date('2026-12-25T02:00:00Z') // ٢١:٠٠ يوم ٢٤ في نيويورك
  const store = emptyWorshipStore()
  const weekly = computeWeeklyReport(now, store, { version: 1, days: {} }, 'America/New_York')
  assert.equal(weekly.days.length, 7)
  assert.equal(weekly.days[weekly.days.length - 1].dateKey, '2026-12-24')
})

test('cityTimeZoneFor بيرجّع منطقة المدينة الفعّالة', () => {
  assert.equal(cityTimeZoneFor(settingsFor(cairo)), 'Africa/Cairo')
  assert.equal(cityTimeZoneFor(settingsFor(london)), 'Europe/London')
})

test('صفحة المصحف اليومية بتتحدد بيوم المدينة', () => {
  // نفس اللحظة: يوم ٢٤ في UTC ويوم ٢٥ في القاهرة — الصفحة لازم تتبع يوم المدينة
  const now = new Date('2026-12-24T22:30:00Z')
  const cairoPage = dayNumber(now, 'Africa/Cairo')
  const utcPage = dayNumber(now, 'UTC')
  assert.equal(cairoPage - utcPage, 1, 'يوم المصحف لازم يتقدّم مع يوم المدينة')
})

test('التاريخ الهجري بيتبع يوم المدينة مش يوم الجهاز', () => {
  // ١٥:٣٠ UTC = ١٧:٣٠ القاهرة (جمعة ١٦ رجب) = ٠٠:٣٠ طوكيو (سبت ١٧ رجب)
  const now = new Date('2026-12-25T15:30:00Z')
  const cairo = toHijriDate(now, 'Africa/Cairo')
  assert.equal(cairo.day, 16, 'هجري القاهرة')
  assert.equal(cairo.weekdayName, 'الجمعة')
  const tokyo = toHijriDate(now, 'Asia/Tokyo')
  assert.equal(tokyo.day, 17, 'هجري طوكيو')
})
