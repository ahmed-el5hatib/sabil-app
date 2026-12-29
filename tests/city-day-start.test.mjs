/**
 * نص ليل المدينة كلحظة مطلقة: التوقيت اللي بيمشى عليه الأذان والودجت.
 *
 * الجهاز على توقيت تاني كان بيحسب اليوم من ساعة الجهاز، فالودجت بيوري صلوات يوم
 * غلط وتاريخ هجري غلط. الدالتين دول بيدّوا بداية يوم المدينة من لحظة عادية، ومن
 * غير ما المتصل يعيد كتابة عكس cityWallDate.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cityDayStartInstant, cityDayStartMs } from '../src/shared/worship.ts'
import { cityWallDate } from '../src/shared/prayer.ts'

// ٢٩ ديسمبر ٠٠:٣٠ في القاهرة، و٢٨ ديسمبر ١٢:٣٠ في هونولولو.
const INSTANT = new Date('2026-12-28T22:30:00Z')

test('بداية يوم المدينة من لحظة: القاهرة بعد نص الليل، الجهاز لسه قبلها', () => {
  const city = cityDayStartInstant(INSTANT, 'Africa/Cairo')
  assert.equal(city.dayKey, '2026-12-29')
  assert.equal(city.dayStartMs, Date.UTC(2026, 11, 29) - 2 * 3600_000)
  assert.equal(city.nextDayStartMs, Date.UTC(2026, 11, 30) - 2 * 3600_000)
  assert.equal(city.nextDayStartMs - city.dayStartMs, 86_400_000)

  const device = cityDayStartInstant(INSTANT, 'Pacific/Honolulu')
  assert.equal(device.dayKey, '2026-12-28')
  assert.equal(device.dayStartMs, Date.UTC(2026, 11, 28) + 10 * 3600_000)
  assert.notEqual(device.dayStartMs, city.dayStartMs)
})

test('يوم التوقيت الصيفي ٢٣ ساعة: «اللي بعده» مش +٢٤ ساعة', () => {
  // لندن: التوقيت الصيفي بيبدأ آخر أحد في مارس ٢٠٢٧ = ٢٨ مارس.
  const spring = new Date('2027-03-28T12:00:00Z')
  const london = cityDayStartInstant(spring, 'Europe/London')
  assert.equal(london.dayKey, '2027-03-28')
  assert.equal(london.dayStartMs, Date.UTC(2027, 2, 28))
  assert.equal(london.nextDayStartMs, Date.UTC(2027, 2, 28) + 23 * 3600_000)
  assert.equal(london.nextDayStartMs - london.dayStartMs, 23 * 3600_000)
})

test('cityDayStartMs بياخد يوم مدينة (ناتج cityWallDate) مش لحظة', () => {
  const wall = cityWallDate(INSTANT, 'Africa/Cairo')
  assert.equal(cityDayStartMs(wall, 'Africa/Cairo'), Date.UTC(2026, 11, 29) - 2 * 3600_000)
  // من غير توقيت: نص ليل محلي على مكوّنات اليوم اللي في الإيد.
  assert.equal(cityDayStartMs(new Date(2026, 11, 29), undefined), new Date(2026, 11, 29).getTime())
})
