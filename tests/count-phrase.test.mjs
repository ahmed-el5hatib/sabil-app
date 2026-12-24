/**
 * عدد + اسم بصيغة عربية سليمة.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countPhrase } from '../src/shared/numerals.ts'

const PAGES = { one: 'صفحة واحدة', two: 'صفحتان', few: 'صفحات', many: 'صفحة' }
const LESSONS = { one: 'درس واحد', two: 'درسان', few: 'دروس', many: 'درسًا' }

test('الواحد والاتنين ليهم صيغة خاصة', () => {
  assert.equal(countPhrase(1, PAGES), 'صفحة واحدة')
  assert.equal(countPhrase(2, PAGES), 'صفحتان')
  assert.equal(countPhrase(1, LESSONS), 'درس واحد')
  assert.equal(countPhrase(2, LESSONS), 'درسان')
})

test('من ٣ لـ١٠ جمع والرقم بيتغيّر مع الاسم', () => {
  assert.equal(countPhrase(3, PAGES), '٣ صفحات')
  assert.equal(countPhrase(5, PAGES), 'خمس صفحات')
  assert.equal(countPhrase(7, LESSONS), '٧ دروس')
})

test('١١ وأكتر مفرد منصوب', () => {
  assert.equal(countPhrase(11, PAGES), '١١ صفحة')
  assert.equal(countPhrase(20, PAGES), '٢٠ صفحة')
  assert.equal(countPhrase(120, LESSONS), '١٢٠ درسًا')
  // الرقم اللي فيه خمسة بيتكتب بالحروف زي باقي التطبيق.
  assert.equal(countPhrase(15, PAGES), 'خمسة عشر صفحة')
})

test('الصفر والقيم البايظة', () => {
  assert.equal(countPhrase(0, PAGES), 'لا صفحة')
  assert.equal(countPhrase(NaN, PAGES), 'لا صفحة')
})
