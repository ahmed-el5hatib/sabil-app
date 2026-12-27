/**
 * «إحنا في أنهي ساعة؟ وأنهي يوم؟» بيتسأل بساعة المدينة مش ساعة الجهاز.
 *
 * اليوم في التطبيق بيتقلب على نص ليل المدينة (dateKey)، فلازم كل حاجة بتقول
 * «صباح ولا مساء» أو «أنهي يوم» تستخدم نفس الساعة. جهاز على UTC ومستخدم في
 * القاهرة كان بيفتح أذكار المساء في الضهر، وسجل العبادة بيبدأ من يوم الجهاز.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { buildHistory } from '../src/shared/history.ts'
import { cityWallDate } from '../src/shared/prayer.ts'
import { dateKey } from '../src/shared/wird.ts'

const COMPONENTS = new URL('../src/renderer/src/components/', import.meta.url)

test('مفيش قراءة لساعة الجهاز في الشاشات', () => {
  const offenders = []
  for (const file of readdirSync(COMPONENTS)) {
    if (!file.endsWith('.tsx')) continue
    const lines = readFileSync(new URL(file, COMPONENTS), 'utf8').split('\n')
    lines.forEach((line, index) => {
      if (/\.getHours\(\)/.test(line) && !/cityWallDate/.test(line)) {
        offenders.push(`${file}:${index + 1} ${line.trim().slice(0, 90)}`)
      }
    })
  }
  assert.deepEqual(offenders, [], `ساعة الجهاز:\n${offenders.join('\n')}`)
})

test('سجل العبادة بيبدأ من يوم المدينة', () => {
  // ١٢:٣٠ ص في القاهرة يوم ٢٧، و٢٢:٣٠ يوم ٢٦ بتوقيت UTC.
  const instant = new Date('2026-12-26T22:30:00.000Z')
  const tz = 'Africa/Cairo'
  const key = dateKey(instant, tz)
  assert.equal(key, '2026-12-27')
  const days = buildHistory({ days: {} }, { days: {} }, { [key]: ['verse'] }, cityWallDate(instant, tz), 3)
  assert.equal(days[0]?.dateKey, key)
})
