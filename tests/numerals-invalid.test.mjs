/**
 * الأرقام غير المنتهية (NaN/Infinity) مابتطلعش «NaN» في الواجهة.
 *
 * كل الأرقام اللي بتتعرض بتمر من هنا، وأي قسمة على صفر أو حقل فاضي كان ممكن
 * تحط «NaN٪» وسط جملة عربية.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { count, countSentence, countWords, hasFive, pageNumber, percentLabel } from '../src/shared/numerals.ts'

const BAD = [NaN, Infinity, -Infinity]

test('NaN وInfinity بيطلعوا صفر بدل نص لاتيني', () => {
  for (const value of BAD) {
    assert.equal(count(value), '٠', `count(${value})`)
    assert.equal(countWords(value), 'صفر', `countWords(${value})`)
    assert.equal(pageNumber(value), '٠', `pageNumber(${value})`)
    assert.equal(hasFive(value), false, `hasFive(${value})`)
    assert.equal(percentLabel(value), '٠٪', `percentLabel(${value})`)
  }
})

test('countSentence بتنضف القيم البايظة في الجملة', () => {
  assert.deepEqual(countSentence([{ value: NaN }, { value: 4 }]), ['٠', '٤'])
})

test('القيم السليمة زي ما هي وقاعدة الخمسة متلمستش', () => {
  assert.equal(count(5), 'خمسة')
  assert.equal(count(25), 'خمسة وعشرون')
  assert.equal(count(4), '٤')
  assert.equal(pageNumber(604), '٦٠٤')
  assert.equal(percentLabel(33.4), '٣٣٪')
  assert.equal(percentLabel(140), '١٠٠٪')
})
