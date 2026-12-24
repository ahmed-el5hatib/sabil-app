/**
 * تقرير الأسبوع ما يشاورش على صلاة «مقصّر فيها» من غير بيانات.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeWeeklyReport, emptyWorshipStore } from '../src/shared/worship.ts'

const now = new Date('2026-12-24T12:00:00Z')

test('من غير أي صلاة مسجّلة: مفيش «أكثر صلاة تحتاج عناية»', () => {
  const report = computeWeeklyReport(now, emptyWorshipStore(), { days: {} })
  assert.equal(report.weakestPrayer, null)
  assert.equal(report.advice.includes('لسه مفيش صلوات مسجّلة'), true)
  assert.equal(report.advice.includes('الفجر'), false)
})

test('لما يبقى فيه صلاة مسجّلة، التقرير يشاور على الأقل', () => {
  const store = emptyWorshipStore()
  const day = store.days['2026-12-24'] ?? { fard: {}, sunnah: {}, adhkar: {}, duas: {} }
  store.days['2026-12-24'] = { ...day, fard: { ...day.fard, dhuhr: 'ontime', asr: 'ontime' } }
  const report = computeWeeklyReport(now, store, { days: {} })
  assert.notEqual(report.weakestPrayer, null)
  assert.equal(report.advice.includes('تحتاج منك عناية'), true)
})
