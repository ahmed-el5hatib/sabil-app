/**
 * اليوم اللي بتتكتب فيه التسبيحة هو نفسه اليوم اللي بتقراه الشاشات التلاتة.
 *
 * السيناريو: ١٢:٣٠ ص في القاهرة يوم ٢٩، والجهاز على نيويورك لسه ٥:٣٠ م يوم ٢٨.
 * قبل الإصلاح كانت الكتابة بتحسب يوم الجهاز (٢٨) والقراءة بتقرا يوم المدينة (٢٩)،
 * فالرقم كان يختفي من «النهارده» ومن خريطة الأيام ويظهر في سجل يوم تاني.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyActivityStore, recordTasbihTickData, computeWorshipSummary } from '../src/shared/stats.ts'
import { buildHistory } from '../src/shared/history.ts'
import { cityWallDate } from '../src/shared/prayer.ts'
import { dateKey } from '../src/shared/wird.ts'

const TZ = 'Africa/Cairo'
// ٢٢:٣٠ UTC = ١٢:٣٠ ص بالقاهرة يوم ٢٩
const INSTANT = new Date('2026-12-28T22:30:00.000Z')

test('الكتابة والقراءة التلاتة على نفس يوم المدينة', () => {
  const cityKey = dateKey(INSTANT, TZ)
  assert.equal(cityKey, '2026-12-29')

  const store = recordTasbihTickData(emptyActivityStore(), 1, cityKey)
  assert.deepEqual(Object.keys(store.days), [cityKey])

  // ١) الرئيسية: «صفحات النهارده» وخريطة الـ٢٨ يوم
  const summary = computeWorshipSummary(store, {}, TZ, INSTANT)
  const lastCell = summary.heatmap[summary.heatmap.length - 1]
  assert.equal(lastCell.dateKey, cityKey)
  assert.equal(lastCell.tasbih, 1)

  // ٢) سجل العبادة
  const log = buildHistory(emptyActivityStore(), store, {}, cityWallDate(INSTANT, TZ), 3)
  assert.equal(log[0]?.dateKey, cityKey)
  assert.equal(log[0]?.tasbih, 1)
})

test('يوم الجهاز لو كان مختلف مايتكتبش فيه حاجة', () => {
  const cityKey = dateKey(INSTANT, TZ)
  const deviceKey = dateKey(INSTANT)
  if (deviceKey === cityKey) return // الجهاز على توقيت المدينة: السيناريو مش مطروح
  const store = recordTasbihTickData(emptyActivityStore(), 1, cityKey)
  assert.equal(store.days[deviceKey], undefined)
})
