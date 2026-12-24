/**
 * تعليم الكلمة المطابقة في نتيجة البحث.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { excerptAround, highlightSegments } from '../src/shared/library-core.ts'

const joined = (parts) => parts.map((part) => part.text).join('')
const marked = (parts) => parts.filter((part) => part.match).map((part) => part.text)

test('النص بيرجع كامل زي ما هو، مقسّم على المطابقة', () => {
  const parts = highlightSegments('وكان النبي صلى الله عليه وسلم يذكر الله', 'النبي')
  assert.equal(joined(parts), 'وكان النبي صلى الله عليه وسلم يذكر الله')
  assert.deepEqual(marked(parts), ['النبي'])
})

test('المطابقة بتتجاهل التشكيل والهمزات', () => {
  const parts = highlightSegments('إِنَّ اللَّهَ مَعَ الصَّابِرِينَ', 'ان الله')
  assert.equal(joined(parts), 'إِنَّ اللَّهَ مَعَ الصَّابِرِينَ')
  assert.deepEqual(marked(parts), ['إِنَّ اللَّهَ'])
})

test('كل التكرارات بتتعلم', () => {
  const parts = highlightSegments('الصبر ثم الصبر ثم الصبر', 'الصبر')
  assert.equal(marked(parts).length, 3)
})

test('مفيش مطابقة يعني جزء واحد من غير تعليم', () => {
  const parts = highlightSegments('نص عادي', 'ززز')
  assert.equal(parts.length, 1)
  assert.equal(parts[0].match, false)
  assert.equal(joined(highlightSegments('نص عادي', '')), 'نص عادي')
})

// مقتطف نتايج البحث جوه الكتب: لازم يبدأ من مكان الكلمة.
test('المقتطف بيبدأ من المطابقة مش من أول الصفحة', () => {
  const page = 'مقدمة طويلة عن الكتاب '.repeat(12) + 'وفيها الكلمة المطلوبة هنا ' + 'وبعدها كلام كتير '.repeat(12)
  const excerpt = excerptAround(page, 'الكلمة المطلوبة', 140)
  assert.ok(excerpt.includes('الكلمة المطلوبة'), excerpt)
  assert.ok(excerpt.startsWith('…'), excerpt)
  assert.ok(excerpt.length <= 150, String(excerpt.length))
})

test('النص القصير بيرجع زي ما هو', () => {
  assert.equal(excerptAround('نص قصير', 'نص'), 'نص قصير')
})
