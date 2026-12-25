import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import test from 'node:test'
import {
  computePrayerScheduleForDate,
  distanceBetweenKm,
  inferMethodForLocation,
  resolveEffectiveLocation
} from '../src/shared/prayer.ts'
import { RADIO_STATIONS } from '../src/shared/radio.ts'
import { zoned } from './city-time.mjs'
import { defaultSettings, normalizeSettings, THEME_OPTIONS } from '../src/shared/settings.ts'
import { emptyActivityStore, recordPageReadData, recordTasbihTickData } from '../src/shared/stats.ts'
import {
  buildUpcomingAlarms,
  completeQadaData,
  computeActiveIqama,
  computeDailyReport,
  computeFastingSummary,
  computeWeeklyReport,
  detectPendingMissedPrayers,
  emptyWorshipStore,
  setPrayerStatusData,
  toggleFastingData,
  toggleSunnahData,
  updateAdhanPrefsData
} from '../src/shared/worship.ts'

test('GPS coordinate inference, Haversine travel distance, and minute offsets work accurately', () => {
  assert.equal(inferMethodForLocation(21.42, 39.82), 'makkah')
  assert.equal(inferMethodForLocation(30.04, 31.23), 'egypt')
  assert.equal(inferMethodForLocation(51.5, -0.12), 'mwl')

  const cairoToAlex = distanceBetweenKm(30.0444, 31.2357, 31.2001, 29.9187)
  assert.ok(cairoToAlex >= 160 && cairoToAlex <= 200, `Cairo->Alex ~179km, got ${cairoToAlex}`)

  const settings = {
    ...defaultSettings(''),
    prayerUseGps: true,
    prayerCustomLocation: { lat: 21.4225, lng: 39.8262, label: 'مكة المكرمة' },
    prayerOffsets: { fajr: 2, maghrib: -1 }
  }
  const loc = resolveEffectiveLocation(settings)
  assert.equal(loc.isGps, true)
  assert.equal(loc.method, 'makkah')

  const base = computePrayerScheduleForDate(new Date(2026, 11, 17), { ...settings, prayerOffsets: {} })
  const shifted = computePrayerScheduleForDate(new Date(2026, 11, 17), settings)
  assert.equal((shifted.fajr - base.fajr + 1440) % 1440, 2)
  assert.equal((base.maghrib - shifted.maghrib + 1440) % 1440, 1)
})

test('Worship tracker manages prayer states, Qada queue round-trip, and Sunnah toggles', () => {
  let store = emptyWorshipStore()
  const day = '2026-12-17'

  store = setPrayerStatusData(store, day, 'fajr', 'missed')
  assert.equal(store.qadaQueue.length, 1)
  assert.equal(store.qadaQueue[0].prayer, 'fajr')

  store = setPrayerStatusData(store, day, 'dhuhr', 'jamaah')
  store = setPrayerStatusData(store, day, 'asr', 'ontime')
  store = toggleSunnahData(store, day, 'duha')
  assert.deepEqual(store.days[day].sunnah, ['duha'])

  // Complete Qada -> removes from queue and marks day's Fajr as 'late' (قضاء)
  store = completeQadaData(store, store.qadaQueue[0].id)
  assert.equal(store.qadaQueue.length, 0)
  assert.equal(store.days[day].fard.fajr, 'late')
})

test('Missed/expiring prayer detection, active Iqama, daily report, weekly report, and 48h alarms work', () => {
  const settings = defaultSettings('')
  const now = zoned(2026, 11, 17, 15, 0) // 3:00 PM Cairo
  const sched = computePrayerScheduleForDate(now, settings)
  let store = emptyWorshipStore()
  const day = '2026-12-17'
  store = setPrayerStatusData(store, day, 'fajr', 'jamaah')
  // Leave dhuhr unmarked -> should be detected as passed (since Asr is ~2:39 PM in Dec Cairo)
  const nudges = detectPendingMissedPrayers(now, sched, store.days[day], 25)
  assert.ok(nudges.some((n) => n.prayer === 'dhuhr' && n.kind === 'passed'))

  // Active Iqama 5 minutes after Dhuhr
  const dhuhrTime = zoned(2026, 11, 17, Math.floor(sched.dhuhr / 60), (sched.dhuhr % 60) + 5)
  const iq = computeActiveIqama(dhuhrTime, sched, store.prefs)
  assert.ok(iq && iq.prayer === 'dhuhr' && iq.remainingMin === 10)

  // Daily + Weekly reports
  let act = emptyActivityStore()
  act = recordPageReadData(act, 1, day)
  act = recordPageReadData(act, 2, day)
  act = recordTasbihTickData(act, 66, day)
  const daily = computeDailyReport(day, store, act, { [day]: ['verse', 'dhikr', 'dua'] })
  assert.equal(daily.prayersDone, 1)
  assert.equal(daily.jamaahCount, 1)
  assert.equal(daily.pagesRead, 2)
  assert.ok(daily.scorePercent > 0 && daily.scorePercent <= 100)

  const weekly = computeWeeklyReport(now, store, act)
  assert.equal(weekly.days.length, 7)
  assert.ok(weekly.weakestPrayer !== null)

  // 48-hour alarm schedule contains pre, adhan, missed, and eod alarms
  store = updateAdhanPrefsData(store, { enabled: true, preReminderMin: 10, missedReminderMin: 20, eodEnabled: true })
  const alarms = buildUpcomingAlarms(new Date(2026, 11, 17, 4, 0), settings, store)
  assert.ok(alarms.some((a) => a.kind === 'adhan' && a.sound === 'basrawi.mp3'))
  assert.ok(alarms.some((a) => a.kind === 'pre'))
  assert.ok(alarms.some((a) => a.kind === 'missed'))
  assert.ok(alarms.some((a) => a.kind === 'eod'))
})

test('Bundled offline Adhan MP3 assets exist and are valid non-empty files', () => {
  // takbir.mp3 اتشال: مفيش صاحب ولا مصدر موثّق للتنبيه ده.
  for (const name of ['basrawi.mp3', 'khouj.mp3', 'zaubaidi.mp3', 'rais.mp3']) {
    const p = new URL(`../src/renderer/src/assets/adhan/${name}`, import.meta.url)
    assert.ok(existsSync(p), `Missing Adhan audio asset: ${name}`)
    assert.ok(statSync(p).size > 20_000, `Adhan asset too small: ${name}`)
  }
})

test('All 6 Islamic themes + system normalize cleanly, Fasting tracker and Adhkar/Friday alarms work', () => {
  assert.equal(THEME_OPTIONS.length, 7)
  for (const t of ['cream', 'dark', 'emerald', 'andalus', 'oled', 'sepia', 'system']) {
    const s = normalizeSettings({ theme: t }, '')
    assert.equal(s.theme, t)
  }

  let store = emptyWorshipStore()
  // لحظة مطلقة تكون جمعة ١٨ ديسمبر في القاهرة وفي توقيت الجهاز مع بعض،
  // عشان الاختبار مايبقاش معتمد على TZ اللي بيشغّل بيه
  const fri = new Date('2026-12-18T05:00:00Z') // 07:00 القاهرة · جمعة
  const dk = '2026-12-18'
  store = toggleFastingData(store, dk)
  const fast = computeFastingSummary(fri, store)
  assert.equal(fast.fastedToday, true)
  assert.equal(fast.fastedThisMonth, 1)

  store = updateAdhanPrefsData(store, {
    enabled: true,
    fadeIn: true,
    volumeButtonStop: true,
    flipToSilence: true,
    morningAdhkarReminder: true,
    eveningAdhkarReminder: true,
    fridayKahfReminder: true
  })
  const alarms = buildUpcomingAlarms(fri, defaultSettings(''), store)
  const firstAdhan = alarms.find((a) => a.kind === 'adhan')
  assert.ok(firstAdhan?.fadeIn === true)
  assert.ok(firstAdhan?.volumeButtonStop === true)
  assert.ok(firstAdhan?.flipToSilence === true)
  assert.ok(alarms.some((a) => a.kind === 'adhkar-morning'))
  assert.ok(alarms.some((a) => a.kind === 'adhkar-evening'))
  assert.ok(alarms.some((a) => a.kind === 'friday-kahf'))
})

test('Quran Radio catalog features Cairo Quran Radio and valid HTTPS live streams', () => {
  assert.ok(RADIO_STATIONS.length >= 20)
  const cairo = RADIO_STATIONS[0]
  assert.equal(cairo.id, 'cairo-quran')
  assert.match(cairo.name, /القاهرة/)
  assert.equal(cairo.url, 'https://stream.radiojar.com/8s5u5tpdtwzuv')
  for (const st of RADIO_STATIONS) {
    assert.ok(st.url.startsWith('https://'), `Radio ${st.id} must use HTTPS`)
    assert.ok(st.name.trim().length > 3, `Radio ${st.id} missing Arabic name`)
  }
})

test('the wird reminder is its own alarm and only fires while the wird is unfinished', async () => {
  const { buildUpcomingAlarms, defaultAdhanPrefs, emptyWorshipStore } = await import('../src/shared/worship.ts')
  const store = emptyWorshipStore ? emptyWorshipStore() : { version: 1, prefs: defaultAdhanPrefs(), days: {}, qadaQueue: [] }
  store.prefs = { ...defaultAdhanPrefs(), enabled: false, wirdReminder: true, wirdReminderTime: '20:00' }
  const now = new Date(2026, 11, 18, 12, 0, 0)
  const dayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

  // The builder covers 48 hours, so an unfinished wird yields today's and tomorrow's nudge.
  const unfinished = buildUpcomingAlarms(now, null, store, { [dayKey]: 1 })
  const wird = unfinished.filter((alarm) => alarm.kind === 'wird')
  assert.equal(wird.length, 2)
  assert.equal(wird[0].sound, 'silent')
  // ساعة المدينة مش ساعة الجهاز: من غير settings المكان الافتراضي هو القاهرة،
  // فالتنبيه لازم يقع ٢٠:٠٠ بتوقيت القاهرة مهما كان توقيت الجهاز.
  const cairoHour = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    hour12: false
  }).format(new Date(wird[0].triggerAtMs))
  assert.equal(cairoHour, '20')

  const tomorrowKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate() + 1).padStart(2, '0')}`
  const finished = buildUpcomingAlarms(now, null, store, { [dayKey]: 3, [tomorrowKey]: 3 })
  assert.equal(finished.filter((alarm) => alarm.kind === 'wird').length, 0)
})
