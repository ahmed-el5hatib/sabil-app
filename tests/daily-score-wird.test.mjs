/**
 * نقاط الورد في تقرير اليوم بتتحسب من عدد عناصر الورد نفسه.
 *
 * كانت `wirdDone / 3` مكتوبة برقم ثابت، فلو عدد العناصر اتغيّر النسبة تبقى
 * غلط من غير ما حد ياخد باله. الاختبار بيثبت إن الورد الكامل = ١٥ نقطة،
 * والجزء منه بنسبة صحيحة.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeDailyReport } from '../src/shared/worship.ts'
import { WIRD_ITEMS } from '../src/shared/wird.ts'

const DAY = '2026-12-20'

function worshipStore() {
  return {
    version: 1,
    prefs: {},
    days: {},
    qadaQueue: []
  }
}

function activityStore() {
  return { version: 1, dailyPageGoal: 4, days: {} }
}

function report(wird) {
  return computeDailyReport(DAY, worshipStore(), activityStore(), { [DAY]: wird })
}

test('ورد كامل = ١٥ نقطة', () => {
  const out = report([...WIRD_ITEMS])
  assert.equal(out.wirdDone, WIRD_ITEMS.length)
  assert.equal(out.scorePercent, 15)
})

test('كل عنصر بيدّي جزء من الـ١٥ بنسبة صحيحة', () => {
  for (let done = 1; done <= WIRD_ITEMS.length; done += 1) {
    const part = report(WIRD_ITEMS.slice(0, done))
    assert.equal(part.scorePercent, Math.round((done / WIRD_ITEMS.length) * 15), `done=${done}`)
  }
})

test('مفيش ورد = صفر من الورد', () => {
  assert.equal(report([]).scorePercent, 0)
})
