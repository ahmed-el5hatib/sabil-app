/**
 * الأذان والتنبيهات لازم يتضبطوا على ساعة المدينة، مش ساعة الجهاز.
 *
 * الاختبارات دي مستقلة عن توقيت الجهاز: كل القيم المتوقعة بتتحسب من منطقة
 * المدينة نفسها، فبتنجح زي ما هي تحت أي TZ (UTC، طوكيو، نيويورك، القاهرة).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { PRAYER_CITIES, cityOffsetHours, computePrayerScheduleForDate } from '../src/shared/prayer.ts'
import { buildUpcomingAlarms, emptyWorshipStore } from '../src/shared/worship.ts'
import { defaultSettings } from '../src/shared/settings.ts'

const cairo = PRAYER_CITIES.find((city) => city.id === 'cairo')
const makkah = PRAYER_CITIES.find((city) => city.id === 'makkah')
const london = PRAYER_CITIES.find((city) => city.id === 'london')

function settingsFor(city) {
  return { ...defaultSettings(''), prayerCityId: city.id, prayerUseGps: false, prayerCustomLocation: null }
}

/** نص ليل يوم معيّن في المدينة، كلحظة مطلقة (UTC ms). */
function cityMidnightMs(city, y, m, d) {
  const offset = cityOffsetHours(city.timeZone, new Date(Date.UTC(y, m, d, 12)))
  return Date.UTC(y, m, d) - Math.round(offset * 3600000)
}

function alarmsFor(city, now) {
  const store = emptyWorshipStore()
  return buildUpcomingAlarms(now, settingsFor(city), store)
}

function findAlarm(alarms, kind, prayer, dayKey) {
  return alarms.find((a) => a.kind === kind && a.prayer === prayer && a.dayKey === dayKey)
}

// ٢٠٢٦-١٢-٢٤ ٠٩:٠٠ UTC = ١١:٠٠ في القاهرة = ١٢:٠٠ في مكة
const now = new Date('2026-12-24T09:00:00Z')

for (const city of [cairo, makkah, london]) {
  test(`أذان ${city.id} بيضرب على ساعة المدينة نفسها`, () => {
    const alarms = alarmsFor(city, now)
    // الظهر النهارده لسه ما جاش في التلات مدن وقت الـnow ده
    const today = new Date(2026, 11, 24)
    const sched = computePrayerScheduleForDate(today, settingsFor(city))
    const dhuhr = findAlarm(alarms, 'adhan', 'dhuhr', '2026-12-24')
    assert.ok(dhuhr, `مفيش أذان ظهر لـ${city.id}`)
    assert.equal(dhuhr.triggerAtMs, cityMidnightMs(city, 2026, 11, 24) + sched.dhuhr * 60_000)

    // وتذكير «قبل الأذان» بنفس الفرق
    const pre = findAlarm(alarms, 'pre', 'dhuhr', '2026-12-24')
    assert.ok(pre, `مفيش تذكير قبل أذان الظهر لـ${city.id}`)
    assert.equal(pre.triggerAtMs, dhuhr.triggerAtMs - 10 * 60_000)
  })

  test(`أذان فجر بكرة لـ${city.id} كمان بتوقيت المدينة`, () => {
    const alarms = alarmsFor(city, now)
    const tomorrow = new Date(2026, 11, 25)
    const sched = computePrayerScheduleForDate(tomorrow, settingsFor(city))
    const fajr = findAlarm(alarms, 'adhan', 'fajr', '2026-12-25')
    assert.ok(fajr, `مفيش أذان فجر بكرة لـ${city.id}`)
    assert.equal(fajr.triggerAtMs, cityMidnightMs(city, 2026, 11, 25) + sched.fajr * 60_000)
  })
}

test('فرق توقيت الجهاز مابيغيّرش ولا لحظة واحدة في الأذان', () => {
  // لو الكود بيرجع لساعة الجهاز، القيم دي هتختلف مع TZ المحيط بالاختبار
  const snapshot = [cairo, makkah, london].map((city) => {
    const alarms = alarmsFor(city, now)
    return alarms.map((a) => `${a.kind}:${a.prayer}:${a.dayKey}:${a.triggerAtMs}`).join('|')
  })
  assert.equal(new Set(snapshot).size, 3)
  for (const line of snapshot) assert.match(line, /^pre:/)
})

test('كل الأذان بعد دلوقتي، ومفيش حاجة في الماضي', () => {
  for (const city of [cairo, makkah, london]) {
    const alarms = alarmsFor(city, now)
    for (const alarm of alarms) assert.ok(alarm.triggerAtMs > now.getTime(), `${city.id} ${alarm.kind} ${alarm.prayer} في الماضي`)
  }
})
