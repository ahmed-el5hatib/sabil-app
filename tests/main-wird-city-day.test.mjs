/**
 * الورد في العمليات الرئيسية بيتحسب بيوم المدينة، مش يوم الجهاز.
 *
 * الورد بيتقلب على نص ليل المدينة (dateKey)، وسجل الورد بيتسجّل بنفس اليوم،
 * فلو الاتنين اختلفوا يبقى «ورد اليوم» وسجلّه بيلفّوا على يومين مختلفين.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { wirdFor } from '../src/shared/wird.ts'
import { cityWallDate } from '../src/shared/prayer.ts'
import { dateKey } from '../src/shared/wird.ts'

const SRC = readFileSync(new URL('../src/main/index.ts', import.meta.url), 'utf8')

test('العمليات الرئيسية مابتستخدمش يوم الجهاز في الورد', () => {
  assert.equal(/streak\(data, dateKey\(\)\)/.test(SRC), false, 'streak لسه بيوم الجهاز')
  assert.match(SRC, /streak\(data, dateKey\(new Date\(\), cityTimeZoneFor\(settings\(\)\)\)\)/)
  assert.equal(/wirdFor\(wirdContent\)/.test(SRC), false, 'ورد اليوم لسه بيوم الجهاز')
  assert.match(SRC, /wirdFor\(wirdContent, cityWallDate\(new Date\(\), cityTimeZoneFor\(settings\(\)\)\)\)/)
})

test('ورد اليوم في القاهرة بيتقلب على نص ليل المدينة', () => {
  const tz = 'Africa/Cairo'
  // ٢٢:٣٠Z = ١٢:٣٠ ص بالقاهرة يوم ٢٩ = ٥:٣٠ م بنيويورك يوم ٢٨
  const instant = new Date('2026-12-28T22:30:00.000Z')
  const content = { verses: [], adhkar: [], duas: [] }
  const cityDay = wirdFor(content, cityWallDate(instant, tz)).dateKey
  const deviceDay = wirdFor(content, instant).dateKey
  assert.equal(cityDay, '2026-12-29')
  assert.equal(deviceDay, dateKey(instant))
  if (deviceDay !== cityDay) assert.notEqual(cityDay, deviceDay)
})
