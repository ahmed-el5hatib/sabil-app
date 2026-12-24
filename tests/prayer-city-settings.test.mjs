/**
 * المدينة المحفوظة في الإعدادات لازم تكون مدينة موجودة فعلًا،
 * عشان اللي مكتوب في الإعدادات يطابق اللي بيتحسب.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PRAYER_CITIES, findPrayerCity, isKnownPrayerCityId } from '../src/shared/prayer.ts'
import { normalizeSettings } from '../src/shared/settings.ts'

const DIR = '/tmp/sabil-test'

test('مدينة معروفة بتفضل زي ما هي', () => {
  assert.equal(normalizeSettings({ prayerCityId: 'alexandria' }, DIR).prayerCityId, 'alexandria')
  assert.equal(normalizeSettings({ prayerCityId: 'istanbul' }, DIR).prayerCityId, 'istanbul')
})

test('معرّف مش موجود بيرجع للافتراضي بدل ما يتخزن كأنه صحيح', () => {
  assert.equal(normalizeSettings({ prayerCityId: 'alexandriaa' }, DIR).prayerCityId, 'cairo')
  assert.equal(normalizeSettings({ prayerCityId: 'gps' }, DIR).prayerCityId, 'cairo')
  assert.equal(normalizeSettings({ prayerCityId: '' }, DIR).prayerCityId, 'cairo')
  assert.equal(normalizeSettings({ prayerCityId: '   ' }, DIR).prayerCityId, 'cairo')
  assert.equal(normalizeSettings({}, DIR).prayerCityId, 'cairo')
})

test('كل معرّف في القايمة معروف وفريد، والبحث بترجّع القاهرة للمجهول', () => {
  const ids = PRAYER_CITIES.map((city) => city.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) assert.equal(isKnownPrayerCityId(id), true)
  assert.equal(isKnownPrayerCityId(null), false)
  assert.equal(isKnownPrayerCityId(42), false)
  assert.equal(findPrayerCity('nowhere').id, 'cairo')
})
