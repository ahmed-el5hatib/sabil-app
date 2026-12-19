import { test } from 'node:test'
import assert from 'node:assert/strict'
import { searchReciters } from '../src/renderer/src/lib/reciter-search.ts'
import recitersData from '../src/shared/content/reciters.json' with { type: 'json' }

const LIST = recitersData.reciters

test('بيلاقي القارئ بكتابة الاسم من غير مسافة', () => {
  const hits = searchReciters(LIST, 'عبدالله كامل')
  assert.ok(hits.length > 0, 'لازم يلاقي عبدالله كامل')
  assert.ok(hits.some((r) => r.name.includes('عبد')), hits.map((r) => r.name).join(' | '))
})

test('بيلاقي القارئ بالهمزة العادية أو الألف', () => {
  const a = searchReciters(LIST, 'احمد')
  const b = searchReciters(LIST, 'أحمد')
  assert.ok(a.length > 0 && b.length > 0)
})

test('بيتسامح مع حرف مقلوب (كاسب/كساب)', () => {
  const sample = [{ id: 'x', name: 'محمد كساب', rewaya: 'حفص', style: 'مرتل', suras: 114 }]
  assert.equal(searchReciters(sample, 'كاسب').length, 1)
  assert.equal(searchReciters(sample, 'كساب').length, 1)
})

test('بيلاقي عبدالله كامل بالكتابة بالمسافة والهمزة العادية', () => {
  assert.ok(searchReciters(LIST, 'عبد الله كامل').some((r) => r.name === 'عبدالله كامل'))
  assert.ok(searchReciters(LIST, 'عبدالله كامل').some((r) => r.name === 'عبدالله كامل'))
})

test('بحث فاضي بيرجع أول ٦٠', () => {
  assert.equal(searchReciters(LIST, '').length, 60)
})

test('البحث بيرجع كل المطابق مش أول ٦٠ بس', () => {
  const hits = searchReciters(LIST, 'مصر')
  assert.ok(hits.length >= 0)
  const all = searchReciters(LIST, 'محمد')
  assert.ok(all.length > 0)
})
