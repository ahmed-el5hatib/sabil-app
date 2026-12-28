/**
 * يوم الكتابة في سجل العبادة لازم يكون يوم المدينة، مش يوم الجهاز.
 *
 * كل القراءات (سجل العبادة، الورد، الأذكار) بتتحسب بـ dateKey(الآن، توقيت المدينة).
 * الكتابة كانت بتاخد `dateKey()` من غير توقيت، يعني يوم الجهاز: جهاز على توقيت
 * تاني بيكتب تسبيحة أو صفحة بعد نص ليل المدينة على اليوم اللي فات، والرقم يختفي
 * من يوم المدينة ويرجع تاني. التست ده بيثبت إن الكتابة بقت على يوم المدينة، وإن
 * المتصل ما يقدرش يسيبه فاضي فيرجع ليوم الجهاز في صمت.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dateKey } from '../src/shared/wird.ts'
import {
  emptyActivityStore,
  recordAdhkarTickData,
  recordListenSecondsData,
  recordPageReadData,
  recordTasbihTickData,
  recordAdhkarCompleted,
  recordListenSeconds,
  recordPageRead,
  recordTasbihTick
} from '../src/shared/stats.ts'

// لحظة بعد نص ليل القاهرة بدقيقتين: ٢٩ ديسمبر ٠٠:٣٠ في القاهرة، و٢٨ ديسمبر ١٢:٣٠
// في هونولولو. الجهاز متظبط على هونولولو، والمستخدم في القاهرة.
const INSTANT = new Date('2026-12-28T22:30:00Z')
const CITY = 'Africa/Cairo'
const DEVICE = 'Pacific/Honolulu'
const CITY_DAY = dateKey(INSTANT, CITY)
const DEVICE_DAY = dateKey(INSTANT, DEVICE)

test('اللحظة دي بتفرّق بين يوم المدينة ويوم الجهاز', () => {
  assert.equal(CITY_DAY, '2026-12-29')
  assert.equal(DEVICE_DAY, '2026-12-28')
  assert.notEqual(CITY_DAY, DEVICE_DAY)
})

test('التسبيحة بتتكتب على يوم المدينة مش يوم الجهاز', () => {
  const store = recordTasbihTickData(emptyActivityStore(), 33, CITY_DAY)
  assert.equal(store.days[CITY_DAY]?.tasbih, 33)
  assert.equal(store.days[DEVICE_DAY], undefined)
})

test('الصفحة والأذكار والاستماع كلهم على يوم المدينة', () => {
  let store = emptyActivityStore()
  store = recordPageReadData(store, 446, CITY_DAY)
  store = recordAdhkarTickData(store, 1, CITY_DAY)
  store = recordListenSecondsData(store, 600, CITY_DAY)
  assert.deepEqual(store.days[CITY_DAY].pages, [446])
  assert.equal(store.days[CITY_DAY].adhkarDone, 1)
  assert.equal(store.days[CITY_DAY].listenSeconds, 600)
  assert.equal(store.days[DEVICE_DAY], undefined)
  assert.deepEqual(Object.keys(store.days), [CITY_DAY])
})

test('المتصل ما يقدرش يسيب اليوم فاضي — مفيش default بيرجع ليوم الجهاز', () => {
  // لو رجع default، طول الدالة كان بيبقى ٠ (أو ١ في اللي بعدها باراميتر).
  assert.equal(recordTasbihTick.length, 1)
  assert.equal(recordAdhkarCompleted.length, 1)
  assert.equal(recordPageRead.length, 2)
  assert.equal(recordListenSeconds.length, 2)
  assert.equal(recordTasbihTickData.length, 3)
  assert.equal(recordPageReadData.length, 3)
})

test('يوم غلط بيرمي بدل ما يكتب في يوم غلط في صمت', () => {
  const store = emptyActivityStore()
  assert.throws(() => recordTasbihTickData(store, 1, undefined), /يوم غير صالح/)
  assert.throws(() => recordTasbihTickData(store, 1, ''), /يوم غير صالح/)
  assert.throws(() => recordPageReadData(store, 1, '29/12/2026'), /يوم غير صالح/)
  assert.throws(() => recordListenSecondsData(store, 60, '2026-12-29T00:30:00Z'), /يوم غير صالح/)
})

test('مفيش dateKey() من غير توقيت جوّه كود stats.ts', () => {
  const raw = readFileSync(new URL('../src/shared/stats.ts', import.meta.url), 'utf8')
  // الكود من غير التعليقات: التعليق نفسه بيشرح العيب وبيذكر dateKey() بالنص.
  const code = raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n')
  assert.equal(/dateKey\(\s*\)/.test(code), false, 'dateKey() من غير توقيت معناها يوم الجهاز')
  assert.equal(/day\s*=\s*dateKey\(/.test(code), false, 'default بـ dateKey معناه يوم الجهاز')
  // القراءة كمان: dateKey(now) أو dateKey(dt) من غير توقيت = يوم الجهاز.
  assert.equal(/dateKey\(\s*(now|dt)\s*\)/.test(code), false, 'قراءة يوم من غير توقيت')
})

// ---- الملخص والخريطة: نفس اليوم، مش يوم الجهاز ----
import { computeWorshipSummary } from '../src/shared/stats.ts'

test('«صفحات النهارده» والخريطة بيوم المدينة مش يوم الجهاز', () => {
  let store = emptyActivityStore()
  store = recordPageReadData(store, 446, CITY_DAY)
  store = recordTasbihTickData(store, 33, CITY_DAY)

  const city = computeWorshipSummary(store, {}, CITY, INSTANT)
  assert.equal(city.pagesToday, 1, 'صفحة النهارده لازم تكون على يوم المدينة')
  const cityCells = city.heatmap.map((c) => c.dateKey)
  assert.equal(cityCells[cityCells.length - 1], CITY_DAY)
  assert.equal(city.heatmap[27].pages, 1)
  assert.equal(city.heatmap[27].tasbih, 33)

  // نفس اللحظة بس بتوقيت الجهاز: الخانة الأخيرة تبقى يوم الجهاز، يعني الباراميتر بيفرق.
  const device = computeWorshipSummary(store, {}, DEVICE, INSTANT)
  const deviceCells = device.heatmap.map((c) => c.dateKey)
  assert.equal(deviceCells[deviceCells.length - 1], DEVICE_DAY)
  assert.equal(device.pagesToday, 0, 'يوم الجهاز مفيهوش صفحات في المتجر')
})

test('خريطة ٢٨ يوم متسلسلة على تقويم المدينة من غير فجوات', () => {
  const summary = computeWorshipSummary(emptyActivityStore(), {}, CITY, INSTANT)
  assert.equal(summary.heatmap.length, 28)
  const days = summary.heatmap.map((c) => c.dateKey)
  assert.equal(new Set(days).size, 28)
  for (let i = 1; i < days.length; i++) {
    const prev = new Date(`${days[i - 1]}T00:00:00Z`).getTime()
    const cur = new Date(`${days[i]}T00:00:00Z`).getTime()
    assert.equal(cur - prev, 86_400_000, `فجوة بين ${days[i - 1]} و${days[i]}`)
  }
})
