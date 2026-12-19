import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shouldShowSpread, leftPageOf } from '../src/renderer/src/lib/mushaf-spread.ts'

test('صفحتين على شاشة عريضة', () => {
  assert.equal(shouldShowSpread(1120, 780), true)
  assert.equal(shouldShowSpread(1400, 900), true)
})

test('صفحة واحدة على شاشة ضيقة أو عمودية', () => {
  assert.equal(shouldShowSpread(600, 780), false)
  assert.equal(shouldShowSpread(900, 780), false)
  assert.equal(shouldShowSpread(780, 780), false)
})

test('بيتجاهل الأبعاد اللي لسه ما اتقاستش', () => {
  assert.equal(shouldShowSpread(0, 0), false)
  assert.equal(shouldShowSpread(Number.NaN, 780), false)
})

test('الصفحة الشمال هي اللي بعد الحالية', () => {
  assert.equal(leftPageOf(100, 604), 101)
  assert.equal(leftPageOf(604, 604), null)
})
