/**
 * توقيت الصلاة بيتبع المدينة اللي المستخدم اختارها، مش توقيت الجهاز.
 *
 * قبل كده كان بياخد فرق توقيت الجهاز، فاللي لابتوبه على UTC (أو مسافر) كان
 * بيشوف صلوات القاهرة متأخرة ساعتين.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PRAYER_CITIES, cityNowMinutes, cityOffsetHours, computePrayerTimes, nextPrayerInfo, postPrayerWindow } from '../src/shared/prayer.ts'

const cairo = PRAYER_CITIES.find((city) => city.id === 'cairo')
const makkah = PRAYER_CITIES.find((city) => city.id === 'makkah')
const winter = new Date('2026-12-24T09:00:00Z')
const summer = new Date('2026-07-15T09:00:00Z')

test('فرق توقيت المدينة بيتحسب من منطقتها، ومعاه التوقيت الصيفي', () => {
  assert.equal(cityOffsetHours('Asia/Riyadh', winter), 3)
  assert.equal(cityOffsetHours('Africa/Cairo', winter), 2)
  assert.equal(cityOffsetHours('Africa/Cairo', summer), 3) // مصر رجّعت التوقيت الصيفي
  assert.equal(cityOffsetHours('Europe/London', winter), 0)
  assert.equal(cityOffsetHours('Europe/London', summer), 1)
})

test('كل مدينة في القايمة ليها منطقة زمنية', () => {
  for (const city of PRAYER_CITIES) assert.ok(city.timeZone, `${city.id} مفيهوش timeZone`)
})

test('صلوات مكة بتتحسب بتوقيت مكة مش توقيت الجهاز', () => {
  const byCity = computePrayerTimes(winter, makkah)
  const byOffset = computePrayerTimes(winter, makkah, { tzOffsetHours: 3 })
  assert.deepEqual(
    { fajr: byCity.fajr, dhuhr: byCity.dhuhr, asr: byCity.asr, maghrib: byCity.maghrib, isha: byCity.isha },
    { fajr: byOffset.fajr, dhuhr: byOffset.dhuhr, asr: byOffset.asr, maghrib: byOffset.maghrib, isha: byOffset.isha }
  )
})

test('صلوات القاهرة بتتحسب بتوقيت القاهرة في الشتا والصيف', () => {
  for (const [date, offset] of [
    [winter, 2],
    [summer, 3]
  ]) {
    const byCity = computePrayerTimes(date, cairo)
    const byOffset = computePrayerTimes(date, cairo, { tzOffsetHours: offset })
    assert.equal(byCity.dhuhr, byOffset.dhuhr)
    assert.equal(byCity.fajr, byOffset.fajr)
  }
})

test('توقيت القاهرة الشتوي زي المعروف: الظهر ١١:٥٦ والعصر ٢:٤٢', () => {
  const schedule = computePrayerTimes(winter, cairo)
  assert.equal(schedule.dhuhr, 11 * 60 + 56)
  assert.equal(schedule.asr, 14 * 60 + 42)
})

test('عدّاد الصلاة بيتحسب بتوقيت المدينة مش بتوقيت الجهاز', () => {
  // ١١:٢٥ UTC = ١٣:٢٥ بتوقيت القاهرة (UTC+2).
  const now = new Date('2026-12-25T11:25:00Z')
  const schedule = computePrayerTimes(now, cairo)

  assert.equal(cityNowMinutes(now, 'Africa/Cairo'), 13 * 60 + 25)

  const next = nextPrayerInfo(now, schedule)
  assert.equal(next.key, 'asr')
  // الباقي محسوب من ١٣:٢٥ القاهرة، مهما كان توقيت الجهاز اللي بيشغّل الاختبار.
  assert.equal(next.remainingMinutes, schedule.asr - (13 * 60 + 25))
})

test('نافذة أذكار ما بعد الصلاة بتفتح بتوقيت المدينة برضه', () => {
  const now = new Date('2026-12-25T11:25:00Z')
  const schedule = computePrayerTimes(now, cairo)
  const minutesToAsr = schedule.asr - (13 * 60 + 25)
  // بعد العصر بعشر دقايق بتوقيت القاهرة.
  const afterAsr = new Date(now.getTime() + (minutesToAsr + 10) * 60000)
  assert.equal(postPrayerWindow(afterAsr, schedule)?.key, 'asr')
})
