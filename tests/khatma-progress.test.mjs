/**
 * تقدّم الختمة اللي بييجي من جهاز تاني: بيتضاف من غير ما يمسح اللي عندنا،
 * ومن غير تكرار، وبيتجاهل الأجزاء اللي مقاسها مختلف.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyPartProgressData, createKhatmaData, progressOf, splitPages } from '../src/shared/khatma.ts'

function makeKhatma(parts = 3) {
  const data = createKhatmaData({ version: 1, khatmas: [] }, 'ختمة', parts, [], 604)
  return data
}

test('التقدّم الجاي من بره بيتضاف من غير تكرار ومرتّب', () => {
  const data = makeKhatma(3)
  const khatma = data.khatmas[0]
  const part = khatma.parts[0]
  const incoming = { khatma: khatma.name, name: part.name, fromPage: part.fromPage, toPage: part.toPage, read: [part.fromPage + 2, part.fromPage, part.fromPage + 2] }
  const next = applyPartProgressData(data, khatma.id, incoming)
  const read = next.khatmas[0].parts[0].read
  assert.deepEqual(read, [part.fromPage, part.fromPage + 2])
  assert.equal(progressOf(next.khatmas[0].parts[0]).read, 2)
})

test('اللي عندنا مش بيتمسح لما ييجي تقدّم أقل', () => {
  const data = makeKhatma(3)
  const khatma = data.khatmas[0]
  const part = khatma.parts[0]
  const mine = { ...khatma, parts: khatma.parts.map((p, i) => (i === 0 ? { ...p, read: [p.fromPage, p.fromPage + 1, p.fromPage + 2] } : p)) }
  const withMine = { version: 1, khatmas: [mine] }
  const next = applyPartProgressData(withMine, khatma.id, {
    khatma: khatma.name,
    name: part.name,
    fromPage: part.fromPage,
    toPage: part.toPage,
    read: [part.fromPage + 5]
  })
  assert.deepEqual(next.khatmas[0].parts[0].read, [part.fromPage, part.fromPage + 1, part.fromPage + 2, part.fromPage + 5])
})

test('الجزء بمقاس مختلف بيتجاهل بدل ما يخرب', () => {
  const data = makeKhatma(3)
  const khatma = data.khatmas[0]
  const next = applyPartProgressData(data, khatma.id, { khatma: 'ختمة', name: 'جزء', fromPage: 1, toPage: 604, read: [1, 2, 3] })
  assert.deepEqual(next.khatmas[0].parts.map((p) => p.read), [[], [], []])
})

test('تقسيم ٦٠٤ على ٣ أجزاء بيدّي ٢٠٢ و٢٠١ و٢٠١', () => {
  const ranges = splitPages(604, 3)
  assert.deepEqual(ranges.map((r) => r.toPage - r.fromPage + 1), [202, 201, 201])
})
