/**
 * حالة إتمام الختمة: المستخدم لازم يعرف إنه خلّص، مش يشوف شريط ١٠٠٪ وبس.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createKhatmaData, khatmaProgress } from '../src/shared/khatma.ts'

const empty = { version: 1, khatmas: [] }

test('ختمة جديدة: مفيش قراءة ومش مكتملة', () => {
  const data = createKhatmaData(empty, 'ختمة', 30, [])
  const state = khatmaProgress(data.khatmas[0])
  assert.equal(state.read, 0)
  assert.equal(state.total, 604)
  assert.equal(state.percent, 0)
  assert.equal(state.complete, false)
})

test('آخر صفحة بتعلّم الختمة كاملة', () => {
  const data = createKhatmaData(empty, 'ختمة', 30, [])
  const khatma = data.khatmas[0]
  for (const part of khatma.parts) {
    part.read = Array.from({ length: part.toPage - part.fromPage + 1 }, (_, i) => part.fromPage + i)
  }
  const state = khatmaProgress(khatma)
  assert.equal(state.read, 604)
  assert.equal(state.percent, 100)
  assert.equal(state.complete, true)
})

test('ختمة ناقصة صفحة واحدة مش مكتملة', () => {
  const data = createKhatmaData(empty, 'ختمة', 4, [])
  const khatma = data.khatmas[0]
  for (const part of khatma.parts) {
    part.read = Array.from({ length: part.toPage - part.fromPage }, (_, i) => part.fromPage + i)
  }
  const state = khatmaProgress(khatma)
  assert.equal(state.read, 600)
  assert.equal(state.complete, false)
  assert.equal(state.percent, 99)
})

test('بيانات بايظة مابتكسرش العرض', () => {
  assert.equal(khatmaProgress({ totalPages: 0, parts: [] }).complete, false)
  assert.equal(khatmaProgress({ totalPages: 10, parts: [{ read: [], fromPage: 1, toPage: 10 }] }).percent, 0)
})
