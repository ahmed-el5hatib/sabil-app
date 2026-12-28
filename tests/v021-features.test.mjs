import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { dailyIbadahNudges, toHijriDate } from '../src/shared/hijri.ts'
import {
  addLessonNoteData,
  deleteLessonNoteData,
  formatNotesForCopy,
  searchLessonNotes
} from '../src/shared/lesson-notes.ts'
import { computeNightThirds, computePrayerTimes, computeQibla, findPrayerCity } from '../src/shared/prayer.ts'
import { zoned } from './city-time.mjs'
import {
  computeWorshipSummary,
  emptyActivityStore,
  recordListenSecondsData,
  recordPageReadData,
  recordTasbihTickData
} from '../src/shared/stats.ts'

test('toHijriDate produces valid Arabic-Indic Hijri date and weekday', () => {
  const d = new Date(2026, 2, 1) // 1 March 2026 (Ramadan 1447)
  const h = toHijriDate(d)
  assert.ok(h.year >= 1447 && h.year <= 1448)
  assert.ok(h.month >= 1 && h.month <= 12)
  assert.ok(h.day >= 1 && h.day <= 30)
  assert.ok(h.formatted.includes('هـ'))
  assert.match(h.shortFormatted, /[٠-٩]/)
})

test('dailyIbadahNudges surfaces Friday Al-Kahf (page 293) and Night Al-Mulk (page 562)', () => {
  const cairo = findPrayerCity('cairo')
  const fridayNight = zoned(2026, 11, 18, 22, 30) // Friday 18 Dec 2026, 22:30 Cairo
  const sched = computePrayerTimes(fridayNight, cairo, { tzOffsetHours: 2 })
  const nudges = dailyIbadahNudges(fridayNight, sched)
  assert.ok(nudges.length >= 1)
  const kahf = nudges.find((n) => n.id === 'friday-kahf')
  assert.ok(kahf, 'Friday should include Surah Al-Kahf nudge')
  assert.equal(kahf.action?.kind, 'mushaf')
  assert.equal(kahf.action?.page, 293)

  const mulk = nudges.find((n) => n.id === 'night-mulk')
  assert.ok(mulk, 'Night after Isha should include Surah Al-Mulk nudge')
  assert.equal(mulk.action?.kind, 'mushaf')
  assert.equal(mulk.action?.page, 562)
})

test('computeQibla and computeNightThirds compute accurate offline astronomy for Cairo', () => {
  const cairo = findPrayerCity('cairo')
  const q = computeQibla(cairo)
  assert.ok(q.bearingDeg >= 132 && q.bearingDeg <= 140, `Expected Cairo Qibla ~136°, got ${q.bearingDeg}`)
  assert.equal(q.directionLabel, 'جنوب شرق')
  assert.ok(q.distanceKm >= 1200 && q.distanceKm <= 1350)

  const sched = computePrayerTimes(new Date(2026, 11, 17), cairo, { tzOffsetHours: 2 })
  const thirds = computeNightThirds(sched)
  assert.match(thirds.midnightLabel, /[٠-٩]+:[٠-٩]{2}/)
  assert.match(thirds.lastThirdLabel, /[٠-٩]+:[٠-٩]{2}/)
})

test('Worship activity tracker aggregates pages, tasbih, listening minutes, and 28-day heatmap', () => {
  const now = new Date(2026, 11, 17, 12, 0)
  const today = '2026-12-17'
  let store = emptyActivityStore()
  store = recordPageReadData(store, 1, today)
  store = recordPageReadData(store, 2, today)
  store = recordPageReadData(store, 2, today) // duplicate ignored
  store = recordTasbihTickData(store, 33, today)
  store = recordListenSecondsData(store, 600, today)

  // التوقيت صريح: undefined = يوم الجهاز، وده اللي التست ده بيقيسه (now محلي).
  const summary = computeWorshipSummary(store, { [today]: ['verse', 'dhikr', 'dua'] }, undefined, now)
  assert.equal(summary.pagesToday, 2)
  assert.equal(summary.pagesTotal, 2)
  assert.equal(summary.tasbihTotal, 33)
  assert.equal(summary.listenMinutesTotal, 10)
  assert.equal(summary.heatmap.length, 28)
  assert.equal(summary.activeDays28, 1)
  assert.equal(summary.heatmap[27].level, 4)
})

test('Timestamped lesson notes CRUD, Arabic search, and formatted copy', () => {
  let notes = []
  notes = addLessonNoteData(notes, {
    videoId: 'abc12345678',
    title: 'تفسير سورة البقرة',
    channel: 'الشعراوي',
    seconds: 872,
    text: 'فائدة عظيمة عن الإخلاص والتوكل'
  })
  assert.equal(notes.length, 1)
  assert.equal(searchLessonNotes(notes, 'اخلاص').length, 1)
  assert.equal(searchLessonNotes(notes, 'غير موجود').length, 0)

  const formatted = formatNotesForCopy(notes)
  assert.ok(formatted.includes('١٤:٣٢'))
  assert.ok(formatted.includes('الإخلاص'))

  notes = deleteLessonNoteData(notes, notes[0].id)
  assert.equal(notes.length, 0)
})

test('names99.json contains all 99 vocalized Names of Allah in order 1..99', () => {
  const raw = JSON.parse(readFileSync(new URL('../src/shared/content/names99.json', import.meta.url), 'utf8'))
  assert.equal(raw.names.length, 99)
  assert.equal(raw.names[0].n, 1)
  assert.equal(raw.names[98].n, 99)
  assert.ok(raw.names[0].name.includes('الر'))
  assert.ok(raw.names[98].name.includes('الص'))
  for (let i = 0; i < 99; i++) {
    assert.equal(raw.names[i].n, i + 1)
    assert.ok(raw.names[i].name.trim().length > 0)
    assert.ok(raw.names[i].meaning.trim().length > 5)
  }
})
